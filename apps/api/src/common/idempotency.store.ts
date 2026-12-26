import { Inject, Injectable, OnModuleInit, Optional } from "@nestjs/common";
import { createHash } from "node:crypto";
import { DomainError } from "./errors";
import { enqueuePgWrite, flushPgWrites } from "./persistence/pg-write-queue";
import { PgPoolService } from "./persistence/postgres";
import { ResettableForTest } from "./resettable";

type IdempotencyRow = {
  cache_key: string;
  body_hash: string;
  result_json: unknown;
}

/**
 * Idempotency-Key 저장소 (docs/api/internal-contracts.md §5).
 *
 * - PERSISTENCE_MODE=memory(기본): 인메모리 Map으로 동작하며 DB 커넥션을 열지 않는다.
 * - PERSISTENCE_MODE=postgres: 기동 시 idempotency_keys 테이블을 hydrate하고,
 *   저장 시 write-through 및 네이티브 async 원자적 멱등 메서드를 제공한다.
 */
@Injectable()
export class IdempotencyStore implements OnModuleInit, ResettableForTest {
  private cache = new Map<string, { bodyHash: string; result: unknown }>();

  constructor(
    @Optional()
    @Inject(PgPoolService)
    private readonly pool?: PgPoolService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (this.pool?.isEnabled()) {
      await this.hydrate();
    }
  }

  private hashBody(body: unknown): string {
    return createHash("sha256").update(JSON.stringify(body)).digest("hex");
  }

  private buildCacheKey(userId: string, action: string, key: string): string {
    return `${userId}:${action}:${key}`;
  }

  async hydrate(): Promise<void> {
    if (!this.pool?.isEnabled()) return;
    const { rows } = await this.pool.query<IdempotencyRow>(
      `SELECT cache_key, body_hash, result_json
         FROM idempotency_keys
        WHERE expires_at > now()`,
    );
    this.cache.clear();
    for (const row of rows) {
      this.cache.set(row.cache_key, {
        bodyHash: row.body_hash,
        result: row.result_json,
      });
    }
  }

  async waitForPendingWrites(): Promise<void> {
    if (!this.pool?.isEnabled()) return;
    await flushPgWrites(this.pool);
  }

  async flush(): Promise<void> {
    await this.waitForPendingWrites();
  }

  /**
   * 이미 처리된 요청이면 캐시된 결과를 반환하고, 다른 본문으로 같은 키가 재사용되면
   * DomainError(IDEMPOTENCY_KEY_CONFLICT)를 던진다. 처음 보는 키면 null을 반환한다.
   */
  checkExisting(userId: string, action: string, key: string, body: unknown): unknown | null {
    const cacheKey = this.buildCacheKey(userId, action, key);
    const bodyHash = this.hashBody(body);
    const existing = this.cache.get(cacheKey);

    if (!existing) return null;
    if (existing.bodyHash !== bodyHash) {
      throw new DomainError(
        "IDEMPOTENCY_KEY_CONFLICT",
        "같은 Idempotency-Key로 다른 요청 본문이 전달되었습니다.",
      );
    }
    return existing.result;
  }

  resetForTest(): void {
    this.cache.clear();
    if (this.pool?.isEnabled() && (process.env.APP_ENV ?? "local") === "local") {
      const pool = this.pool;
      enqueuePgWrite(pool, async () => {
        await pool.query("DELETE FROM idempotency_keys");
      });
    }
  }

  save(userId: string, action: string, key: string, body: unknown, result: unknown): void {
    const cacheKey = this.buildCacheKey(userId, action, key);
    const bodyHash = this.hashBody(body);
    this.cache.set(cacheKey, { bodyHash, result });

    if (this.pool?.isEnabled()) {
      const pool = this.pool;
      const serialized = JSON.stringify(result);
      enqueuePgWrite(pool, async () => {
        await pool.query(
          `INSERT INTO idempotency_keys (cache_key, user_id, action, idem_key, body_hash, result_json)
           VALUES ($1, $2, $3, $4, $5, $6::jsonb)
           ON CONFLICT (cache_key) DO NOTHING`,
          [cacheKey, userId, action, key, bodyHash, serialized],
        );
      });
    }
  }

  /** 네이티브 async PostgreSQL 멱등 조회. */
  async checkExistingAsync(
    userId: string,
    action: string,
    key: string,
    body: unknown,
  ): Promise<unknown | null> {
    if (!this.pool?.isEnabled()) {
      return this.checkExisting(userId, action, key, body);
    }
    const cacheKey = this.buildCacheKey(userId, action, key);
    const bodyHash = this.hashBody(body);
    const { rows } = await this.pool.query<IdempotencyRow>(
      `SELECT cache_key, body_hash, result_json
         FROM idempotency_keys
        WHERE cache_key = $1 AND expires_at > now()`,
      [cacheKey],
    );
    const existing = rows[0];
    if (!existing) return null;
    if (existing.body_hash !== bodyHash) {
      throw new DomainError(
        "IDEMPOTENCY_KEY_CONFLICT",
        "같은 Idempotency-Key로 다른 요청 본문이 전달되었습니다.",
      );
    }
    this.cache.set(cacheKey, { bodyHash: existing.body_hash, result: existing.result_json });
    return existing.result_json;
  }

  /** 네이티브 async PostgreSQL 원자적 멱등 저장 (동시 요청 시 최초 1건만 기록). */
  async saveAsync(
    userId: string,
    action: string,
    key: string,
    body: unknown,
    result: unknown,
  ): Promise<{ inserted: boolean; result: unknown }> {
    if (!this.pool?.isEnabled()) {
      const existing = this.checkExisting(userId, action, key, body);
      if (existing !== null) return { inserted: false, result: existing };
      this.save(userId, action, key, body, result);
      return { inserted: true, result };
    }

    const cacheKey = this.buildCacheKey(userId, action, key);
    const bodyHash = this.hashBody(body);
    const serialized = JSON.stringify(result);

    const inserted = await this.pool.query<IdempotencyRow>(
      `INSERT INTO idempotency_keys (cache_key, user_id, action, idem_key, body_hash, result_json)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)
       ON CONFLICT (cache_key) DO NOTHING
       RETURNING cache_key, body_hash, result_json`,
      [cacheKey, userId, action, key, bodyHash, serialized],
    );

    if (inserted.rows[0]) {
      this.cache.set(cacheKey, { bodyHash, result: inserted.rows[0].result_json });
      return { inserted: true, result: inserted.rows[0].result_json };
    }

    const existing = await this.checkExistingAsync(userId, action, key, body);
    return { inserted: false, result: existing };
  }
}

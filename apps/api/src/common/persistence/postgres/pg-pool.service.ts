import { Inject, Injectable, OnModuleDestroy, Optional } from "@nestjs/common";
import { AsyncLocalStorage } from "node:async_hooks";
import { createRequire } from "node:module";
import { isPostgresPersistence } from "../repository-mode";
import { assertPostgresPersistenceConfig, PG_POOL_CONFIG } from "./pg-tokens";
import {
  PgPoolClientLike,
  PgPoolConfig,
  PgPoolLike,
  PgQueryable,
  PgQueryResult,
  PgQueryRow,
} from "./pg-types";

interface PgModuleLike {
  Pool: new (config: PgPoolConfig) => PgPoolLike;
}

function loadPgModule(): PgModuleLike {
  const nodeRequire = createRequire(__filename);
  const loaded = nodeRequire("pg") as Partial<PgModuleLike> | undefined;
  if (!loaded || typeof loaded.Pool !== "function") {
    throw new Error(
      "PostgreSQL driver 'pg' could not be loaded. Ensure 'pg' is installed in the runtime environment.",
    );
  }
  return { Pool: loaded.Pool };
}

/**
 * 공용 PostgreSQL 커넥션 풀 및 트랜잭션 경계 서비스.
 *
 * - PERSISTENCE_MODE=memory(기본)에서는 풀을 생성하지 않으며 DATABASE_URL이 없어도 안전하게 기동한다.
 * - PERSISTENCE_MODE=postgres일 때 최초 query/withTransaction/ping 시점에 lazy하게 풀을 생성한다.
 * - withTransaction()은 AsyncLocalStorage로 현재 트랜잭션 클라이언트를 전파하므로,
 *   내부에서 호출되는 모든 query()가 동일한 DB 트랜잭션 커넥션을 공유한다.
 */
@Injectable()
export class PgPoolService implements PgQueryable, OnModuleDestroy {
  private pool: PgPoolLike | null = null;
  private readonly txStorage = new AsyncLocalStorage<PgPoolClientLike>();

  constructor(
    @Optional()
    @Inject(PG_POOL_CONFIG)
    private readonly config?: PgPoolConfig,
  ) {}

  isEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
    return isPostgresPersistence(env);
  }

  getCurrentClient(): PgPoolClientLike | undefined {
    return this.txStorage.getStore();
  }

  getPool(): PgPoolLike {
    if (!this.isEnabled()) {
      throw new Error(
        "PgPoolService.getPool() cannot be used when PERSISTENCE_MODE is not 'postgres'.",
      );
    }

    if (!this.pool) {
      const connectionString =
        this.config?.connectionString?.trim() || assertPostgresPersistenceConfig();
      const { Pool } = loadPgModule();
      this.pool = new Pool({
        connectionString,
        max: this.config?.max ?? 10,
        idleTimeoutMillis: this.config?.idleTimeoutMillis ?? 30_000,
        connectionTimeoutMillis: this.config?.connectionTimeoutMillis ?? 5_000,
      });
    }

    return this.pool;
  }

  async query<T extends PgQueryRow = PgQueryRow>(
    text: string,
    values?: readonly unknown[],
  ): Promise<PgQueryResult<T>> {
    const txClient = this.txStorage.getStore();
    if (txClient) {
      return txClient.query<T>(text, values);
    }
    return this.getPool().query<T>(text, values);
  }

  async withTransaction<T>(fn: (client: PgPoolClientLike) => Promise<T>): Promise<T> {
    const existingClient = this.txStorage.getStore();
    if (existingClient) {
      return fn(existingClient);
    }

    const client = await this.getPool().connect();
    try {
      await client.query("BEGIN");
      const result = await this.txStorage.run(client, () => fn(client));
      await client.query("COMMIT");
      return result;
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // 원본 오류를 가리지 않기 위해 ROLLBACK 보조 오류는 무시한다.
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async ping(): Promise<boolean> {
    if (!this.isEnabled()) {
      return false;
    }
    const result = await this.query<{ ok: number }>("SELECT 1 AS ok");
    return result.rows[0]?.ok === 1;
  }

  async onModuleDestroy(): Promise<void> {
    if (this.pool) {
      const activePool = this.pool;
      this.pool = null;
      await activePool.end();
    }
  }
}

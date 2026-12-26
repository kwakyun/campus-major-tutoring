import { Injectable, OnModuleInit } from "@nestjs/common";
import { isUuid, toIsoString, toPgUuid } from "../../common/persistence/pg-id.util";
import { enqueuePgWrite, flushPgWrites } from "../../common/persistence/pg-write-queue";
import { PgPoolService } from "../../common/persistence/postgres";
import type { ResettableForTest } from "../../common/resettable";
import type {
  TutorCareerItem,
  TutorProfileRecord,
  TutorProfileRepositoryPort,
  UpsertTutorProfileRecordInput,
} from "./tutor-profile.repository.port";

type TutorProfileRow = {
  user_id: string;
  self_reported_school: string | null;
  self_reported_major: string | null;
  self_reported_career_json: unknown;
  updated_at: Date | string;
}

function parseCareer(raw: unknown): TutorCareerItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is TutorCareerItem => typeof item === "object" && item !== null && "label" in item)
    .map((item) => ({
      label: String(item.label),
      ...(item.verified !== undefined ? { verified: Boolean(item.verified) } : {}),
    }));
}

function rowToRecord(row: TutorProfileRow): TutorProfileRecord {
  return {
    userId: row.user_id,
    selfReportedSchool: row.self_reported_school,
    selfReportedMajor: row.self_reported_major,
    selfReportedCareer: parseCareer(row.self_reported_career_json),
    updatedAt: toIsoString(row.updated_at),
  };
}

/**
 * 교육자 자기기재 프로필(tutor_profiles) PostgreSQL 어댑터.
 * 동기 포트 호환(hydrate + write-through)과 네이티브 async PG 메서드를 함께 제공한다.
 */
@Injectable()
export class PgTutorProfileRepository
  implements TutorProfileRepositoryPort, OnModuleInit, ResettableForTest
{
  private readonly cache = new Map<string, TutorProfileRecord>();

  constructor(private readonly pool: PgPoolService) {}

  async onModuleInit(): Promise<void> {
    if (this.pool.isEnabled()) {
      await this.hydrate();
    }
  }

  async hydrate(): Promise<void> {
    if (!this.pool.isEnabled()) return;
    const { rows } = await this.pool.query<TutorProfileRow>(
      `SELECT user_id, self_reported_school, self_reported_major,
              self_reported_career_json, updated_at
         FROM tutor_profiles`,
    );
    this.cache.clear();
    for (const row of rows) {
      const record = rowToRecord(row);
      this.cache.set(record.userId, record);
    }
  }

  async waitForPendingWrites(): Promise<void> {
    await flushPgWrites(this.pool);
  }

  async flush(): Promise<void> {
    await this.waitForPendingWrites();
  }

  resetForTest(): void {
    this.cache.clear();
  }

  upsert(userId: string, input: UpsertTutorProfileRecordInput): TutorProfileRecord {
    const existing = this.cache.get(userId);
    const record: TutorProfileRecord = {
      userId,
      selfReportedSchool: input.selfReportedSchool ?? existing?.selfReportedSchool ?? null,
      selfReportedMajor: input.selfReportedMajor ?? existing?.selfReportedMajor ?? null,
      selfReportedCareer: input.selfReportedCareer
        ? input.selfReportedCareer.map((c) => ({ ...c }))
        : existing?.selfReportedCareer.map((c) => ({ ...c })) ?? [],
      updatedAt: new Date().toISOString(),
    };
    this.cache.set(userId, record);

    enqueuePgWrite(this.pool, async () => {
      await this.persistUpsert(record);
    });

    return record;
  }

  findByUserId(userId: string): TutorProfileRecord | undefined {
    return this.cache.get(userId);
  }

  private async persistUpsert(record: TutorProfileRecord): Promise<void> {
    await this.pool.query(
      `INSERT INTO tutor_profiles
         (user_id, self_reported_school, self_reported_major, self_reported_career_json, updated_at)
       VALUES ($1, $2, $3, $4::jsonb, $5)
       ON CONFLICT (user_id)
       DO UPDATE SET
         self_reported_school = EXCLUDED.self_reported_school,
         self_reported_major = EXCLUDED.self_reported_major,
         self_reported_career_json = EXCLUDED.self_reported_career_json,
         updated_at = EXCLUDED.updated_at`,
      [
        toPgUuid(record.userId),
        record.selfReportedSchool,
        record.selfReportedMajor,
        JSON.stringify(record.selfReportedCareer),
        record.updatedAt,
      ],
    );
  }

  async upsertAsync(
    userId: string,
    input: UpsertTutorProfileRecordInput,
  ): Promise<TutorProfileRecord> {
    const existing = await this.findByUserIdAsync(userId);
    const record: TutorProfileRecord = {
      userId,
      selfReportedSchool: input.selfReportedSchool ?? existing?.selfReportedSchool ?? null,
      selfReportedMajor: input.selfReportedMajor ?? existing?.selfReportedMajor ?? null,
      selfReportedCareer: input.selfReportedCareer
        ? input.selfReportedCareer.map((c) => ({ ...c }))
        : existing?.selfReportedCareer.map((c) => ({ ...c })) ?? [],
      updatedAt: new Date().toISOString(),
    };
    await this.persistUpsert(record);
    this.cache.set(userId, record);
    return record;
  }

  async findByUserIdAsync(userId: string): Promise<TutorProfileRecord | undefined> {
    if (!isUuid(userId)) {
      return this.cache.get(userId);
    }
    const { rows } = await this.pool.query<TutorProfileRow>(
      `SELECT user_id, self_reported_school, self_reported_major,
              self_reported_career_json, updated_at
         FROM tutor_profiles
        WHERE user_id = $1
        LIMIT 1`,
      [userId],
    );
    const row = rows[0];
    if (!row) return undefined;
    const record = rowToRecord(row);
    this.cache.set(record.userId, record);
    return record;
  }
}

import { Injectable, OnModuleInit } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { DomainError } from "../../common/errors";
import { isPgErrorCode, isUuid, toIsoOrNull, toIsoString, toPgUuid } from "../../common/persistence/pg-id.util";
import { flushPgWrites } from "../../common/persistence/pg-write-queue";
import { PgPoolService } from "../../common/persistence/postgres";
import type { ResettableForTest } from "../../common/resettable";
import type { TimeWindow } from "../course/course.types";
import type {
  CreateWaitlistInput,
  WaitlistEntriesRepositoryPort,
  WaitlistEntryRecord,
  WaitlistStatus,
} from "./waitlist-entries.repository.port";

const ACTIVE_STATUSES: WaitlistStatus[] = ["open", "notified"];

type WaitlistRow = {
  id: string;
  learning_request_id: string;
  learner_id: string;
  desired_windows_json: unknown;
  alternative_time_accepted: boolean;
  notify_consent: boolean;
  status: WaitlistStatus;
  created_at: Date | string;
  expires_at: Date | string | null;
}

function parseWindows(raw: unknown): TimeWindow[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (item): item is TimeWindow =>
        typeof item === "object" && item !== null && "start" in item && "end" in item,
    )
    .map((item) => ({ start: String(item.start), end: String(item.end) }));
}

function rowToRecord(row: WaitlistRow): WaitlistEntryRecord {
  return {
    id: row.id,
    learningRequestId: row.learning_request_id,
    learnerId: row.learner_id,
    desiredWindows: parseWindows(row.desired_windows_json),
    alternativeTimeAccepted: Boolean(row.alternative_time_accepted),
    notifyConsent: Boolean(row.notify_consent),
    status: row.status,
    createdAt: toIsoString(row.created_at),
    expiresAt: toIsoOrNull(row.expires_at),
  };
}

/**
 * 대기 신청(waitlist_entries) PostgreSQL 어댑터.
 * 동일 학습자·동일 학습 요청의 중복 활성 대기는 DB 부분 유니크 인덱스로도 보장한다.
 */
@Injectable()
export class PgWaitlistEntriesRepository
  implements WaitlistEntriesRepositoryPort, OnModuleInit, ResettableForTest
{
  private readonly records = new Map<string, WaitlistEntryRecord>();

  constructor(private readonly pool: PgPoolService) {}

  async onModuleInit(): Promise<void> {
    if (this.pool.isEnabled()) {
      await this.hydrate();
    }
  }

  async hydrate(): Promise<void> {
    if (!this.pool.isEnabled()) return;
    const { rows } = await this.pool.query<WaitlistRow>(
      `SELECT id, learning_request_id, learner_id, desired_windows_json,
              alternative_time_accepted, notify_consent, status, created_at, expires_at
         FROM waitlist_entries
        ORDER BY created_at ASC`,
    );
    this.records.clear();
    for (const row of rows) {
      const rec = rowToRecord(row);
      this.records.set(rec.id, rec);
    }
  }

  async waitForPendingWrites(): Promise<void> {
    await flushPgWrites(this.pool);
  }

  async flush(): Promise<void> {
    await this.waitForPendingWrites();
  }

  resetForTest(): void {
    this.records.clear();
  }

  async create(
    learningRequestId: string,
    learnerId: string,
    input: CreateWaitlistInput,
  ): Promise<{ record: WaitlistEntryRecord; isNew: boolean }> {
    if (!this.pool.isEnabled()) {
      const existing = [...this.records.values()].find(
        (r) =>
          r.learningRequestId === learningRequestId &&
          r.learnerId === learnerId &&
          ACTIVE_STATUSES.includes(r.status),
      );
      if (existing) {
        return { record: existing, isNew: false };
      }
      const record: WaitlistEntryRecord = {
        id: randomUUID(),
        learningRequestId,
        learnerId,
        desiredWindows: input.desiredWindows ?? [],
        alternativeTimeAccepted: input.alternativeTimeAccepted ?? false,
        notifyConsent: input.notifyConsent ?? false,
        status: "open",
        createdAt: new Date().toISOString(),
        expiresAt: null,
      };
      this.records.set(record.id, record);
      return { record, isNew: true };
    }

    const pgReqId = toPgUuid(learningRequestId);
    const pgLearnerId = toPgUuid(learnerId);
    const candidateId = randomUUID();
    const now = new Date().toISOString();

    try {
      const { rows } = await this.pool.query<WaitlistRow>(
        `INSERT INTO waitlist_entries (
           id, learning_request_id, learner_id, desired_windows_json,
           alternative_time_accepted, notify_consent, status, created_at, expires_at
         ) VALUES ($1, $2, $3, $4::jsonb, $5, $6, 'open'::waitlist_status, $7, NULL)
         RETURNING id, learning_request_id, learner_id, desired_windows_json,
                   alternative_time_accepted, notify_consent, status, created_at, expires_at`,
        [
          candidateId,
          pgReqId,
          pgLearnerId,
          JSON.stringify(input.desiredWindows ?? []),
          input.alternativeTimeAccepted ?? false,
          input.notifyConsent ?? false,
          now,
        ],
      );
      const rec = rowToRecord(rows[0]);
      this.records.set(rec.id, rec);
      return { record: rec, isNew: true };
    } catch (error) {
      if (isPgErrorCode(error, "23505")) {
        const { rows } = await this.pool.query<WaitlistRow>(
          `SELECT id, learning_request_id, learner_id, desired_windows_json,
                  alternative_time_accepted, notify_consent, status, created_at, expires_at
             FROM waitlist_entries
            WHERE learning_request_id = $1
              AND learner_id = $2
              AND status IN ('open', 'notified')
            LIMIT 1`,
          [pgReqId, pgLearnerId],
        );
        if (rows[0]) {
          const existing = rowToRecord(rows[0]);
          this.records.set(existing.id, existing);
          return { record: existing, isNew: false };
        }
      }
      throw error;
    }
  }

  async findById(id: string): Promise<WaitlistEntryRecord | undefined> {
    if (!this.pool.isEnabled() || !isUuid(id)) {
      return this.records.get(id);
    }
    const { rows } = await this.pool.query<WaitlistRow>(
      `SELECT id, learning_request_id, learner_id, desired_windows_json,
              alternative_time_accepted, notify_consent, status, created_at, expires_at
         FROM waitlist_entries
        WHERE id = $1
        LIMIT 1`,
      [toPgUuid(id)],
    );
    const row = rows[0];
    if (!row) return undefined;
    const rec = rowToRecord(row);
    this.records.set(rec.id, rec);
    return rec;
  }

  async withdraw(id: string, learnerId: string): Promise<WaitlistEntryRecord> {
    const record = await this.findById(id);
    if (!record) throw new DomainError("NOT_FOUND", "대기 신청을 찾을 수 없습니다.");
    if (record.learnerId !== learnerId) {
      throw new DomainError("FORBIDDEN", "본인 대기 신청만 철회할 수 있습니다.");
    }
    record.status = "withdrawn";
    if (this.pool.isEnabled()) {
      await this.pool.query(
        `UPDATE waitlist_entries SET status = 'withdrawn'::waitlist_status WHERE id = $1`,
        [toPgUuid(record.id)],
      );
    }
    this.records.set(record.id, record);
    return record;
  }

  async listByLearner(learnerId: string): Promise<WaitlistEntryRecord[]> {
    if (!this.pool.isEnabled() || !isUuid(learnerId)) {
      return [...this.records.values()].filter((r) => r.learnerId === learnerId);
    }
    const { rows } = await this.pool.query<WaitlistRow>(
      `SELECT id, learning_request_id, learner_id, desired_windows_json,
              alternative_time_accepted, notify_consent, status, created_at, expires_at
         FROM waitlist_entries
        WHERE learner_id = $1
        ORDER BY created_at ASC`,
      [toPgUuid(learnerId)],
    );
    return rows.map(rowToRecord);
  }

  async listForAdmin(status?: string): Promise<WaitlistEntryRecord[]> {
    if (!this.pool.isEnabled()) {
      const all = [...this.records.values()];
      return status ? all.filter((r) => r.status === status) : all;
    }
    const { rows } = status
      ? await this.pool.query<WaitlistRow>(
          `SELECT id, learning_request_id, learner_id, desired_windows_json,
                  alternative_time_accepted, notify_consent, status, created_at, expires_at
             FROM waitlist_entries
            WHERE status = $1::waitlist_status
            ORDER BY created_at ASC`,
          [status],
        )
      : await this.pool.query<WaitlistRow>(
          `SELECT id, learning_request_id, learner_id, desired_windows_json,
                  alternative_time_accepted, notify_consent, status, created_at, expires_at
             FROM waitlist_entries
            ORDER BY created_at ASC`,
        );
    return rows.map(rowToRecord);
  }

  async createAsync(
    learningRequestId: string,
    learnerId: string,
    input: CreateWaitlistInput,
  ): Promise<{ record: WaitlistEntryRecord; isNew: boolean }> {
    return this.create(learningRequestId, learnerId, input);
  }

  async findByIdAsync(id: string): Promise<WaitlistEntryRecord | undefined> {
    return this.findById(id);
  }
}

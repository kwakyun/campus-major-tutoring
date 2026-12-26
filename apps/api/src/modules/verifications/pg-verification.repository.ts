import { Injectable, OnModuleInit } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { isUuid, toIsoOrNull, toIsoString, toPgUuid } from "../../common/persistence/pg-id.util";
import { enqueuePgWrite, flushPgWrites } from "../../common/persistence/pg-write-queue";
import { PgPoolService } from "../../common/persistence/postgres";
import type { ResettableForTest } from "../../common/resettable";
import type {
  VerificationRecord,
  VerificationRepositoryPort,
  VerificationStatus,
  VerificationType,
} from "./verification.repository.port";

type VerificationRow = {
  id: string;
  user_id: string;
  type: VerificationType;
  status: VerificationStatus;
  evidence_key: string | null;
  reviewed_by: string | null;
  reviewed_at: Date | string | null;
  rejection_reason: string | null;
  created_at: Date | string;
}

function rowToRecord(row: VerificationRow): VerificationRecord {
  return {
    id: row.id,
    userId: row.user_id,
    type: row.type,
    status: row.status,
    evidenceKey: row.evidence_key,
    reviewedBy: row.reviewed_by,
    reviewedAt: toIsoOrNull(row.reviewed_at),
    rejectionReason: row.rejection_reason,
    createdAt: toIsoString(row.created_at),
  };
}

/**
 * 신원·학력 인증(verifications) PostgreSQL 어댑터.
 * 증빙은 evidence_key 문자열만 저장하며 원본 파일을 저장하지 않는다.
 */
@Injectable()
export class PgVerificationRepository
  implements VerificationRepositoryPort, OnModuleInit, ResettableForTest
{
  private readonly records = new Map<string, VerificationRecord>();

  constructor(private readonly pool: PgPoolService) {}

  async onModuleInit(): Promise<void> {
    if (this.pool.isEnabled()) {
      await this.hydrate();
    }
  }

  async hydrate(): Promise<void> {
    if (!this.pool.isEnabled()) return;
    const { rows } = await this.pool.query<VerificationRow>(
      `SELECT id, user_id, type, status, evidence_key, reviewed_by,
              reviewed_at, rejection_reason, created_at
         FROM verifications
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

  create(userId: string, type: VerificationType, evidenceKey: string): VerificationRecord {
    const record: VerificationRecord = {
      id: randomUUID(),
      userId,
      type,
      status: "pending",
      evidenceKey,
      reviewedBy: null,
      reviewedAt: null,
      rejectionReason: null,
      createdAt: new Date().toISOString(),
    };
    this.records.set(record.id, record);

    enqueuePgWrite(this.pool, async () => {
      await this.persistCreate(record);
    });

    return record;
  }

  listByUser(userId: string): VerificationRecord[] {
    return [...this.records.values()].filter((r) => r.userId === userId);
  }

  findById(id: string): VerificationRecord | undefined {
    return this.records.get(id);
  }

  listAll(status?: VerificationStatus): VerificationRecord[] {
    const all = [...this.records.values()];
    return status ? all.filter((r) => r.status === status) : all;
  }

  updateReview(
    id: string,
    reviewerId: string,
    decision: "verified" | "rejected",
    rejectionReason?: string | null,
  ): VerificationRecord | undefined {
    const record = this.records.get(id);
    if (!record) return undefined;

    record.status = decision;
    record.reviewedBy = reviewerId;
    record.reviewedAt = new Date().toISOString();
    record.rejectionReason = decision === "rejected" ? (rejectionReason ?? null) : null;

    enqueuePgWrite(this.pool, async () => {
      await this.persistReview(record);
    });

    return record;
  }

  private async persistCreate(record: VerificationRecord): Promise<void> {
    await this.pool.query(
      `INSERT INTO verifications
         (id, user_id, type, status, evidence_key, reviewed_by, reviewed_at, rejection_reason, created_at)
       VALUES ($1, $2, $3::verification_type, $4::verification_status, $5, $6, $7, $8, $9)`,
      [
        toPgUuid(record.id),
        toPgUuid(record.userId),
        record.type,
        record.status,
        record.evidenceKey,
        record.reviewedBy ? toPgUuid(record.reviewedBy) : null,
        record.reviewedAt ?? null,
        record.rejectionReason,
        record.createdAt ?? new Date().toISOString(),
      ],
    );
  }

  private async persistReview(record: VerificationRecord): Promise<void> {
    await this.pool.query(
      `UPDATE verifications
          SET status = $2::verification_status,
              reviewed_by = $3,
              reviewed_at = $4,
              rejection_reason = $5
        WHERE id = $1`,
      [
        toPgUuid(record.id),
        record.status,
        record.reviewedBy ? toPgUuid(record.reviewedBy) : null,
        record.reviewedAt ?? new Date().toISOString(),
        record.rejectionReason,
      ],
    );
  }

  async createAsync(
    userId: string,
    type: VerificationType,
    evidenceKey: string,
  ): Promise<VerificationRecord> {
    const record: VerificationRecord = {
      id: randomUUID(),
      userId,
      type,
      status: "pending",
      evidenceKey,
      reviewedBy: null,
      reviewedAt: null,
      rejectionReason: null,
      createdAt: new Date().toISOString(),
    };
    await this.persistCreate(record);
    this.records.set(record.id, record);
    return record;
  }

  async listByUserAsync(userId: string): Promise<VerificationRecord[]> {
    if (!isUuid(userId)) return [];
    const { rows } = await this.pool.query<VerificationRow>(
      `SELECT id, user_id, type, status, evidence_key, reviewed_by,
              reviewed_at, rejection_reason, created_at
         FROM verifications
        WHERE user_id = $1
        ORDER BY created_at ASC`,
      [userId],
    );
    return rows.map(rowToRecord);
  }

  async findByIdAsync(id: string): Promise<VerificationRecord | undefined> {
    if (!isUuid(id)) return undefined;
    const { rows } = await this.pool.query<VerificationRow>(
      `SELECT id, user_id, type, status, evidence_key, reviewed_by,
              reviewed_at, rejection_reason, created_at
         FROM verifications
        WHERE id = $1
        LIMIT 1`,
      [id],
    );
    return rows[0] ? rowToRecord(rows[0]) : undefined;
  }

  async updateReviewAsync(
    id: string,
    reviewerId: string,
    decision: "verified" | "rejected",
    rejectionReason?: string | null,
  ): Promise<VerificationRecord | undefined> {
    if (!isUuid(id)) return undefined;
    const reviewedAt = new Date().toISOString();
    const resolvedReason = decision === "rejected" ? (rejectionReason ?? null) : null;
    const { rows } = await this.pool.query<VerificationRow>(
      `UPDATE verifications
          SET status = $2::verification_status,
              reviewed_by = $3,
              reviewed_at = $4,
              rejection_reason = $5
        WHERE id = $1
        RETURNING id, user_id, type, status, evidence_key, reviewed_by,
                  reviewed_at, rejection_reason, created_at`,
      [id, decision, toPgUuid(reviewerId), reviewedAt, resolvedReason],
    );
    const row = rows[0];
    if (!row) return undefined;
    const rec = rowToRecord(row);
    this.records.set(rec.id, rec);
    return rec;
  }
}

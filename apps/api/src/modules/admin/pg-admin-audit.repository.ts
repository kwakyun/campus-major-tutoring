import { Injectable, OnModuleInit } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { toIsoString, toPgUuid } from "../../common/persistence/pg-id.util";
import { enqueuePgWrite, flushPgWrites } from "../../common/persistence/pg-write-queue";
import { PgPoolService } from "../../common/persistence/postgres";
import type { ResettableForTest } from "../../common/resettable";
import type {
  AdminAuditActionType,
  AdminAuditRecord,
  AdminAuditRepositoryPort,
  CreateAdminAuditInput,
} from "./admin-audit.repository.port";

type AdminAuditRow = {
  id: string;
  action_type: AdminAuditActionType;
  target_id: string;
  reviewer_id: string;
  decision: string;
  reason: string | null;
  reviewed_at: Date | string;
}

function rowToRecord(row: AdminAuditRow): AdminAuditRecord {
  return {
    id: row.id,
    actionType: row.action_type,
    targetId: row.target_id,
    reviewerId: row.reviewer_id,
    decision: row.decision,
    reason: row.reason,
    reviewedAt: toIsoString(row.reviewed_at),
  };
}

/**
 * 운영자 감사 로그(admin_audit_logs) PostgreSQL 어댑터.
 */
@Injectable()
export class PgAdminAuditRepository
  implements AdminAuditRepositoryPort, OnModuleInit, ResettableForTest
{
  private records: AdminAuditRecord[] = [];

  constructor(private readonly pool: PgPoolService) {}

  async onModuleInit(): Promise<void> {
    if (this.pool.isEnabled()) {
      await this.hydrate();
    }
  }

  async hydrate(): Promise<void> {
    if (!this.pool.isEnabled()) return;
    const { rows } = await this.pool.query<AdminAuditRow>(
      `SELECT id, action_type, target_id, reviewer_id, decision, reason, reviewed_at
         FROM admin_audit_logs
        ORDER BY reviewed_at DESC`,
    );
    this.records = rows.map(rowToRecord);
  }

  async waitForPendingWrites(): Promise<void> {
    await flushPgWrites(this.pool);
  }

  async flush(): Promise<void> {
    await this.waitForPendingWrites();
  }

  resetForTest(): void {
    this.records = [];
  }

  record(input: CreateAdminAuditInput): AdminAuditRecord {
    const entry: AdminAuditRecord = {
      id: randomUUID(),
      actionType: input.actionType,
      targetId: input.targetId,
      reviewerId: input.reviewerId,
      decision: input.decision,
      reason: input.reason ?? null,
      reviewedAt: new Date().toISOString(),
    };
    this.records.unshift(entry);

    enqueuePgWrite(this.pool, async () => {
      await this.persistRecord(entry);
    });

    return entry;
  }

  listAll(): AdminAuditRecord[] {
    return [...this.records];
  }

  listByTarget(targetId: string): AdminAuditRecord[] {
    return this.records.filter((r) => r.targetId === targetId);
  }

  private async persistRecord(entry: AdminAuditRecord): Promise<void> {
    await this.pool.query(
      `INSERT INTO admin_audit_logs
         (id, action_type, target_id, reviewer_id, decision, reason, reviewed_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        toPgUuid(entry.id),
        entry.actionType,
        entry.targetId,
        toPgUuid(entry.reviewerId),
        entry.decision,
        entry.reason,
        entry.reviewedAt,
      ],
    );
  }

  async recordAsync(input: CreateAdminAuditInput): Promise<AdminAuditRecord> {
    const entry: AdminAuditRecord = {
      id: randomUUID(),
      actionType: input.actionType,
      targetId: input.targetId,
      reviewerId: input.reviewerId,
      decision: input.decision,
      reason: input.reason ?? null,
      reviewedAt: new Date().toISOString(),
    };
    await this.persistRecord(entry);
    this.records.unshift(entry);
    return entry;
  }

  async listAllAsync(): Promise<AdminAuditRecord[]> {
    const { rows } = await this.pool.query<AdminAuditRow>(
      `SELECT id, action_type, target_id, reviewer_id, decision, reason, reviewed_at
         FROM admin_audit_logs
        ORDER BY reviewed_at DESC`,
    );
    return rows.map(rowToRecord);
  }

  async listByTargetAsync(targetId: string): Promise<AdminAuditRecord[]> {
    const { rows } = await this.pool.query<AdminAuditRow>(
      `SELECT id, action_type, target_id, reviewer_id, decision, reason, reviewed_at
         FROM admin_audit_logs
        WHERE target_id = $1
        ORDER BY reviewed_at DESC`,
      [targetId],
    );
    return rows.map(rowToRecord);
  }
}

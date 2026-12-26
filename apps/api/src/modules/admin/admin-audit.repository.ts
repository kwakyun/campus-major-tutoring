import { Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { ResettableForTest } from "../../common/resettable";
import {
  AdminAuditRecord,
  AdminAuditRepositoryPort,
  CreateAdminAuditInput,
} from "./admin-audit.repository.port";

@Injectable()
export class AdminAuditRepository implements AdminAuditRepositoryPort, ResettableForTest {
  private readonly records: AdminAuditRecord[] = [];

  resetForTest(): void {
    this.records.length = 0;
  }

  async record(input: CreateAdminAuditInput): Promise<AdminAuditRecord> {
    const entry: AdminAuditRecord = {
      id: `audit-${randomUUID().slice(0, 8)}`,
      actionType: input.actionType,
      targetId: input.targetId,
      reviewerId: input.reviewerId,
      decision: input.decision,
      reason: input.reason ?? null,
      reviewedAt: new Date().toISOString(),
    };
    this.records.unshift(entry);
    return entry;
  }

  async listAll(): Promise<AdminAuditRecord[]> {
    return [...this.records];
  }

  async listByTarget(targetId: string): Promise<AdminAuditRecord[]> {
    return this.records.filter((r) => r.targetId === targetId);
  }
}

import { Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { ResettableForTest } from "../../../common/resettable";
import type {
  BadgeAdminAuditActionType,
  BadgeAdminAuditEntry,
  ComputedSeasonSnapshotBundle,
  SeasonSnapshotAnchorInfo,
} from "./badge-ledger.types";

@Injectable()
export class BadgeLedgerRepository implements ResettableForTest {
  private readonly snapshotsBySeason = new Map<string, ComputedSeasonSnapshotBundle>();
  private readonly auditLogs: BadgeAdminAuditEntry[] = [];

  resetForTest(): void {
    this.snapshotsBySeason.clear();
    this.auditLogs.length = 0;
  }

  saveSnapshot(bundle: ComputedSeasonSnapshotBundle): ComputedSeasonSnapshotBundle {
    this.snapshotsBySeason.set(bundle.snapshot.seasonId, bundle);
    return bundle;
  }

  findSnapshotBySeason(seasonId: string): ComputedSeasonSnapshotBundle | undefined {
    return this.snapshotsBySeason.get(seasonId);
  }

  listSnapshots(): ComputedSeasonSnapshotBundle[] {
    return [...this.snapshotsBySeason.values()].sort((a, b) =>
      b.snapshot.computedAt.localeCompare(a.snapshot.computedAt),
    );
  }

  markAnchored(
    seasonId: string,
    anchor: SeasonSnapshotAnchorInfo,
  ): ComputedSeasonSnapshotBundle | undefined {
    const existing = this.snapshotsBySeason.get(seasonId);
    if (!existing) return undefined;

    const updated: ComputedSeasonSnapshotBundle = {
      ...existing,
      snapshot: {
        ...existing.snapshot,
        status: "anchored",
        anchor,
      },
    };
    this.snapshotsBySeason.set(seasonId, updated);
    return updated;
  }

  recordAudit(input: {
    actionType: BadgeAdminAuditActionType;
    seasonId: string;
    actorId: string;
    decision: string;
    reason?: string | null;
    metadata?: Record<string, string | number | boolean | null>;
  }): BadgeAdminAuditEntry {
    const entry: BadgeAdminAuditEntry = {
      id: `ba-${randomUUID()}`,
      actionType: input.actionType,
      seasonId: input.seasonId,
      actorId: input.actorId,
      decision: input.decision,
      reason: input.reason ?? null,
      metadata: input.metadata ?? {},
      createdAt: new Date().toISOString(),
    };
    this.auditLogs.push(entry);
    return entry;
  }

  listAuditLogs(): BadgeAdminAuditEntry[] {
    return [...this.auditLogs];
  }
}

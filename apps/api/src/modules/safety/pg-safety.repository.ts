import { Injectable, OnModuleInit } from "@nestjs/common";
import { toIsoOrNull, toIsoString } from "../../common/persistence/pg-id.util";
import { PgPoolService } from "../../common/persistence/postgres";
import type {
  BookingChangeProposal,
  BookingChangeRequest,
  BookingChangeRequestStatus,
  CheckInKind,
  CheckInRecord,
  CompletionConfirmationRecord,
  CompletionDecision,
  ParticipantRole,
  SafetyQueueItem,
  SafetyQueueKind,
  SafetyQueueResolution,
  SafetyQueueState,
} from "../../common/ports/checkin.types";
import type { CompletionAnchorMode } from "../../common/ports/completion-anchor.port";
import type { ResettableForTest } from "../../common/resettable";
import { InMemorySafetyRepository } from "./safety.repository";
import type { SafetyRepositoryPort } from "./safety.repository.port";
import type {
  AbuseSignalRecord,
  AbuseSignalType,
  CheckInCodeRecord,
  CompletionAnchorRecord,
  NoShowStrikeRecord,
  SafetyNotificationRecord,
} from "./safety.types";

type CheckInCodeRow = {
  booking_id: string;
  kind: CheckInKind;
  code_hash: string;
  code_nonce: string;
  window_open_at: Date | string;
  window_close_at: Date | string;
  created_at: Date | string;
  updated_at: Date | string;
};

type CheckInRow = {
  id: string;
  booking_id: string;
  kind: CheckInKind;
  user_id: string;
  role: ParticipantRole;
  checked_in_at: Date | string;
};

type CompletionConfirmationRow = {
  id: string;
  booking_id: string;
  user_id: string;
  role: ParticipantRole;
  decision: CompletionDecision;
  note: string | null;
  created_at: Date | string;
  updated_at: Date | string;
};

type CompletionAnchorRow = {
  booking_id: string;
  mode: CompletionAnchorMode;
  chain_id: number;
  leaf_hash: string;
  calldata: string | null;
  tx_hash: string | null;
  explorer_url: string | null;
  anchored_at: Date | string;
};

type ChangeRequestRow = {
  id: string;
  booking_id: string;
  requested_by: string;
  status: BookingChangeRequestStatus;
  proposed_json: BookingChangeProposal | null;
  created_at: Date | string;
  decided_at: Date | string | null;
  decided_by: string | null;
};

type SafetyQueueRow = {
  id: string;
  booking_id: string;
  kind: SafetyQueueKind;
  state: SafetyQueueState;
  summary: string;
  evidence_refs_json: Record<string, unknown> | null;
  opened_at: Date | string;
  resolved_at: Date | string | null;
  resolution_json: SafetyQueueResolution | null;
};

type NotificationRow = {
  id: string;
  booking_id: string;
  user_id: string;
  kind: string;
  scheduled_for: Date | string;
  message: string;
  created_at: Date | string;
};

type NoShowStrikeRow = {
  id: string;
  user_id: string;
  booking_id: string;
  role: ParticipantRole;
  strike_number: number;
  action: string;
  reason: string | null;
  created_at: Date | string;
};

type AbuseSignalRow = {
  id: string;
  user_id: string;
  booking_id: string | null;
  signal_type: AbuseSignalType;
  signal_hash: string;
  metadata_json: Record<string, unknown> | null;
  created_at: Date | string;
};

/**
 * 안전망·체크인·완료 증명·일정 변경·운영 대기열 PostgreSQL 저장소 어댑터.
 * B3 규칙: pg 직접 import 금지 — PgPoolService만 사용한다.
 */
@Injectable()
export class PgSafetyRepository
  implements SafetyRepositoryPort, OnModuleInit, ResettableForTest
{
  private readonly fallback = new InMemorySafetyRepository();

  constructor(private readonly pool: PgPoolService) {}

  async onModuleInit(): Promise<void> {
    // PG 활성 시 쿼리 직접 실행 (메모리 fallback 미사용)
  }

  resetForTest(): void {
    this.fallback.resetForTest();
  }

  async saveCheckInCode(record: CheckInCodeRecord): Promise<void> {
    if (!this.pool.isEnabled()) {
      await this.fallback.saveCheckInCode(record);
      return;
    }
    await this.pool.query(
      `INSERT INTO safety_checkin_codes (
         booking_id, kind, code_hash, code_nonce, window_open_at, window_close_at, created_at, updated_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (booking_id, kind)
       DO UPDATE SET
         code_hash = EXCLUDED.code_hash,
         code_nonce = EXCLUDED.code_nonce,
         window_open_at = EXCLUDED.window_open_at,
         window_close_at = EXCLUDED.window_close_at,
         updated_at = EXCLUDED.updated_at`,
      [
        record.bookingId,
        record.kind,
        record.codeHash,
        record.codeNonce,
        record.windowOpenAt,
        record.windowCloseAt,
        record.createdAt,
        record.updatedAt,
      ],
    );
  }

  async findCheckInCode(
    bookingId: string,
    kind: CheckInKind,
  ): Promise<CheckInCodeRecord | undefined> {
    if (!this.pool.isEnabled()) {
      return this.fallback.findCheckInCode(bookingId, kind);
    }
    const { rows } = await this.pool.query<CheckInCodeRow>(
      `SELECT booking_id, kind, code_hash, code_nonce, window_open_at, window_close_at, created_at, updated_at
         FROM safety_checkin_codes
        WHERE booking_id = $1 AND kind = $2
        LIMIT 1`,
      [bookingId, kind],
    );
    const row = rows[0];
    if (!row) return undefined;
    return {
      bookingId: row.booking_id,
      kind: row.kind,
      codeHash: row.code_hash,
      codeNonce: row.code_nonce,
      windowOpenAt: toIsoString(row.window_open_at),
      windowCloseAt: toIsoString(row.window_close_at),
      createdAt: toIsoString(row.created_at),
      updatedAt: toIsoString(row.updated_at),
    };
  }

  async saveCheckIn(record: CheckInRecord): Promise<void> {
    if (!this.pool.isEnabled()) {
      await this.fallback.saveCheckIn(record);
      return;
    }
    await this.pool.query(
      `INSERT INTO safety_checkins (id, booking_id, kind, user_id, role, checked_in_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        record.id,
        record.bookingId,
        record.kind,
        record.userId,
        record.role,
        record.checkedInAt,
      ],
    );
  }

  async listCheckInsByBooking(bookingId: string): Promise<CheckInRecord[]> {
    if (!this.pool.isEnabled()) {
      return this.fallback.listCheckInsByBooking(bookingId);
    }
    const { rows } = await this.pool.query<CheckInRow>(
      `SELECT id, booking_id, kind, user_id, role, checked_in_at
         FROM safety_checkins
        WHERE booking_id = $1
        ORDER BY checked_in_at ASC`,
      [bookingId],
    );
    return rows.map((row) => ({
      id: row.id,
      bookingId: row.booking_id,
      kind: row.kind,
      userId: row.user_id,
      role: row.role,
      checkedInAt: toIsoString(row.checked_in_at),
    }));
  }

  async upsertCompletionConfirmation(record: CompletionConfirmationRecord): Promise<void> {
    if (!this.pool.isEnabled()) {
      await this.fallback.upsertCompletionConfirmation(record);
      return;
    }
    await this.pool.query(
      `INSERT INTO safety_completion_confirmations (
         id, booking_id, user_id, role, decision, note, created_at, updated_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (booking_id, user_id)
       DO UPDATE SET
         id = EXCLUDED.id,
         decision = EXCLUDED.decision,
         note = EXCLUDED.note,
         updated_at = EXCLUDED.updated_at`,
      [
        record.id,
        record.bookingId,
        record.userId,
        record.role,
        record.decision,
        record.note ?? null,
        record.createdAt,
        record.createdAt,
      ],
    );
  }

  async listCompletionConfirmationsByBooking(
    bookingId: string,
  ): Promise<CompletionConfirmationRecord[]> {
    if (!this.pool.isEnabled()) {
      return this.fallback.listCompletionConfirmationsByBooking(bookingId);
    }
    const { rows } = await this.pool.query<CompletionConfirmationRow>(
      `SELECT id, booking_id, user_id, role, decision, note, created_at, updated_at
         FROM safety_completion_confirmations
        WHERE booking_id = $1
        ORDER BY updated_at ASC`,
      [bookingId],
    );
    return rows.map((row) => ({
      id: row.id,
      bookingId: row.booking_id,
      userId: row.user_id,
      role: row.role,
      decision: row.decision,
      ...(row.note !== null ? { note: row.note } : {}),
      createdAt: toIsoString(row.updated_at),
    }));
  }

  async saveCompletionAnchor(record: CompletionAnchorRecord): Promise<void> {
    if (!this.pool.isEnabled()) {
      await this.fallback.saveCompletionAnchor(record);
      return;
    }
    await this.pool.query(
      `INSERT INTO safety_completion_anchors (
         booking_id, mode, chain_id, leaf_hash, calldata, tx_hash, explorer_url, anchored_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (booking_id)
       DO UPDATE SET
         mode = EXCLUDED.mode,
         chain_id = EXCLUDED.chain_id,
         leaf_hash = EXCLUDED.leaf_hash,
         calldata = EXCLUDED.calldata,
         tx_hash = EXCLUDED.tx_hash,
         explorer_url = EXCLUDED.explorer_url,
         anchored_at = EXCLUDED.anchored_at`,
      [
        record.bookingId,
        record.mode,
        record.chainId,
        record.leafHash,
        record.calldata,
        record.txHash,
        record.explorerUrl,
        record.anchoredAt,
      ],
    );
  }

  async findCompletionAnchorByBooking(
    bookingId: string,
  ): Promise<CompletionAnchorRecord | undefined> {
    if (!this.pool.isEnabled()) {
      return this.fallback.findCompletionAnchorByBooking(bookingId);
    }
    const { rows } = await this.pool.query<CompletionAnchorRow>(
      `SELECT booking_id, mode, chain_id, leaf_hash, calldata, tx_hash, explorer_url, anchored_at
         FROM safety_completion_anchors
        WHERE booking_id = $1
        LIMIT 1`,
      [bookingId],
    );
    const row = rows[0];
    if (!row) return undefined;
    return {
      bookingId: row.booking_id,
      mode: row.mode,
      chainId: row.chain_id,
      leafHash: row.leaf_hash as `0x${string}`,
      calldata: row.calldata as `0x${string}` | null,
      txHash: row.tx_hash as `0x${string}` | null,
      explorerUrl: row.explorer_url,
      anchoredAt: toIsoString(row.anchored_at),
    };
  }

  async saveChangeRequest(record: BookingChangeRequest): Promise<void> {
    if (!this.pool.isEnabled()) {
      await this.fallback.saveChangeRequest(record);
      return;
    }
    await this.pool.query(
      `INSERT INTO booking_change_requests (
         id, booking_id, requested_by, status, proposed_json, created_at, decided_at, decided_by
       ) VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8)
       ON CONFLICT (id)
       DO UPDATE SET
         status = EXCLUDED.status,
         proposed_json = EXCLUDED.proposed_json,
         decided_at = EXCLUDED.decided_at,
         decided_by = EXCLUDED.decided_by`,
      [
        record.id,
        record.bookingId,
        record.requestedBy,
        record.status,
        JSON.stringify(record.proposed),
        record.createdAt,
        record.decidedAt,
        record.decidedBy,
      ],
    );
  }

  async findChangeRequestById(requestId: string): Promise<BookingChangeRequest | undefined> {
    if (!this.pool.isEnabled()) {
      return this.fallback.findChangeRequestById(requestId);
    }
    const { rows } = await this.pool.query<ChangeRequestRow>(
      `SELECT id, booking_id, requested_by, status, proposed_json, created_at, decided_at, decided_by
         FROM booking_change_requests
        WHERE id = $1
        LIMIT 1`,
      [requestId],
    );
    const row = rows[0];
    if (!row) return undefined;
    return this.rowToChangeRequest(row);
  }

  async listChangeRequestsByBooking(bookingId: string): Promise<BookingChangeRequest[]> {
    if (!this.pool.isEnabled()) {
      return this.fallback.listChangeRequestsByBooking(bookingId);
    }
    const { rows } = await this.pool.query<ChangeRequestRow>(
      `SELECT id, booking_id, requested_by, status, proposed_json, created_at, decided_at, decided_by
         FROM booking_change_requests
        WHERE booking_id = $1
        ORDER BY created_at DESC`,
      [bookingId],
    );
    return rows.map((row) => this.rowToChangeRequest(row));
  }

  async listChangeRequestsByUser(userId: string): Promise<BookingChangeRequest[]> {
    if (!this.pool.isEnabled()) {
      return this.fallback.listChangeRequestsByUser(userId);
    }
    const { rows } = await this.pool.query<ChangeRequestRow>(
      `SELECT id, booking_id, requested_by, status, proposed_json, created_at, decided_at, decided_by
         FROM booking_change_requests
        WHERE requested_by = $1
        ORDER BY created_at DESC`,
      [userId],
    );
    return rows.map((row) => this.rowToChangeRequest(row));
  }

  async saveSafetyQueueItem(item: SafetyQueueItem): Promise<void> {
    if (!this.pool.isEnabled()) {
      await this.fallback.saveSafetyQueueItem(item);
      return;
    }
    await this.pool.query(
      `INSERT INTO safety_queue_items (
         id, booking_id, kind, state, summary, evidence_refs_json, opened_at, resolved_at, resolution_json
       ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9::jsonb)
       ON CONFLICT (id)
       DO UPDATE SET
         state = EXCLUDED.state,
         summary = EXCLUDED.summary,
         evidence_refs_json = EXCLUDED.evidence_refs_json,
         resolved_at = EXCLUDED.resolved_at,
         resolution_json = EXCLUDED.resolution_json`,
      [
        item.id,
        item.bookingId,
        item.kind,
        item.state,
        item.summary,
        JSON.stringify(item.evidenceRefs),
        item.openedAt,
        item.resolvedAt ?? null,
        item.resolution ? JSON.stringify(item.resolution) : null,
      ],
    );
  }

  async findSafetyQueueItemById(id: string): Promise<SafetyQueueItem | undefined> {
    if (!this.pool.isEnabled()) {
      return this.fallback.findSafetyQueueItemById(id);
    }
    const { rows } = await this.pool.query<SafetyQueueRow>(
      `SELECT id, booking_id, kind, state, summary, evidence_refs_json, opened_at, resolved_at, resolution_json
         FROM safety_queue_items
        WHERE id = $1
        LIMIT 1`,
      [id],
    );
    const row = rows[0];
    if (!row) return undefined;
    return this.rowToSafetyQueueItem(row);
  }

  async listSafetyQueueItems(state?: SafetyQueueState): Promise<SafetyQueueItem[]> {
    if (!this.pool.isEnabled()) {
      return this.fallback.listSafetyQueueItems(state);
    }
    const { rows } = state
      ? await this.pool.query<SafetyQueueRow>(
          `SELECT id, booking_id, kind, state, summary, evidence_refs_json, opened_at, resolved_at, resolution_json
             FROM safety_queue_items
            WHERE state = $1
            ORDER BY opened_at DESC`,
          [state],
        )
      : await this.pool.query<SafetyQueueRow>(
          `SELECT id, booking_id, kind, state, summary, evidence_refs_json, opened_at, resolved_at, resolution_json
             FROM safety_queue_items
            ORDER BY opened_at DESC`,
        );
    return rows.map((row) => this.rowToSafetyQueueItem(row));
  }

  async findOpenSafetyQueueItemByBooking(bookingId: string): Promise<SafetyQueueItem | undefined> {
    if (!this.pool.isEnabled()) {
      return this.fallback.findOpenSafetyQueueItemByBooking(bookingId);
    }
    const { rows } = await this.pool.query<SafetyQueueRow>(
      `SELECT id, booking_id, kind, state, summary, evidence_refs_json, opened_at, resolved_at, resolution_json
         FROM safety_queue_items
        WHERE booking_id = $1 AND state = 'open'
        ORDER BY opened_at DESC
        LIMIT 1`,
      [bookingId],
    );
    const row = rows[0];
    if (!row) return undefined;
    return this.rowToSafetyQueueItem(row);
  }

  async saveNotification(record: SafetyNotificationRecord): Promise<void> {
    if (!this.pool.isEnabled()) {
      await this.fallback.saveNotification(record);
      return;
    }
    await this.pool.query(
      `INSERT INTO safety_notifications (id, booking_id, user_id, kind, scheduled_for, message, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (id) DO NOTHING`,
      [
        record.id,
        record.bookingId,
        record.userId,
        record.kind,
        record.scheduledFor,
        record.message,
        record.createdAt,
      ],
    );
  }

  async listNotificationsByBooking(bookingId: string): Promise<SafetyNotificationRecord[]> {
    if (!this.pool.isEnabled()) {
      return this.fallback.listNotificationsByBooking(bookingId);
    }
    const { rows } = await this.pool.query<NotificationRow>(
      `SELECT id, booking_id, user_id, kind, scheduled_for, message, created_at
         FROM safety_notifications
        WHERE booking_id = $1
        ORDER BY scheduled_for ASC`,
      [bookingId],
    );
    return rows.map((row) => ({
      id: row.id,
      bookingId: row.booking_id,
      userId: row.user_id,
      kind: row.kind,
      scheduledFor: toIsoString(row.scheduled_for),
      message: row.message,
      createdAt: toIsoString(row.created_at),
    }));
  }

  async saveNoShowStrike(record: NoShowStrikeRecord): Promise<void> {
    if (!this.pool.isEnabled()) {
      await this.fallback.saveNoShowStrike(record);
      return;
    }
    await this.pool.query(
      `INSERT INTO no_show_strikes (id, user_id, booking_id, role, strike_number, action, reason, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        record.id,
        record.userId,
        record.bookingId,
        record.role,
        record.strikeNumber,
        record.action,
        record.reason,
        record.createdAt,
      ],
    );
  }

  async listNoShowStrikesByUser(userId: string): Promise<NoShowStrikeRecord[]> {
    if (!this.pool.isEnabled()) {
      return this.fallback.listNoShowStrikesByUser(userId);
    }
    const { rows } = await this.pool.query<NoShowStrikeRow>(
      `SELECT id, user_id, booking_id, role, strike_number, action, reason, created_at
         FROM no_show_strikes
        WHERE user_id = $1
        ORDER BY created_at DESC`,
      [userId],
    );
    return rows.map((row) => ({
      id: row.id,
      userId: row.user_id,
      bookingId: row.booking_id,
      role: row.role,
      strikeNumber: row.strike_number,
      action: row.action,
      reason: row.reason,
      createdAt: toIsoString(row.created_at),
    }));
  }

  async saveAbuseSignal(record: AbuseSignalRecord): Promise<void> {
    if (!this.pool.isEnabled()) {
      await this.fallback.saveAbuseSignal(record);
      return;
    }
    await this.pool.query(
      `INSERT INTO abuse_signals (id, user_id, booking_id, signal_type, signal_hash, metadata_json, created_at)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)`,
      [
        record.id,
        record.userId,
        record.bookingId,
        record.signalType,
        record.signalHash,
        JSON.stringify(record.metadata),
        record.createdAt,
      ],
    );
  }

  async listAbuseSignalsByUser(
    userId: string,
    signalType?: AbuseSignalType,
  ): Promise<AbuseSignalRecord[]> {
    if (!this.pool.isEnabled()) {
      return this.fallback.listAbuseSignalsByUser(userId, signalType);
    }
    const { rows } = signalType
      ? await this.pool.query<AbuseSignalRow>(
          `SELECT id, user_id, booking_id, signal_type, signal_hash, metadata_json, created_at
             FROM abuse_signals
            WHERE user_id = $1 AND signal_type = $2
            ORDER BY created_at DESC`,
          [userId, signalType],
        )
      : await this.pool.query<AbuseSignalRow>(
          `SELECT id, user_id, booking_id, signal_type, signal_hash, metadata_json, created_at
             FROM abuse_signals
            WHERE user_id = $1
            ORDER BY created_at DESC`,
          [userId],
        );
    return rows.map((row) => this.rowToAbuseSignal(row));
  }

  async listAbuseSignalsByHash(
    signalType: AbuseSignalType,
    signalHash: string,
  ): Promise<AbuseSignalRecord[]> {
    if (!this.pool.isEnabled()) {
      return this.fallback.listAbuseSignalsByHash(signalType, signalHash);
    }
    const { rows } = await this.pool.query<AbuseSignalRow>(
      `SELECT id, user_id, booking_id, signal_type, signal_hash, metadata_json, created_at
         FROM abuse_signals
        WHERE signal_type = $1 AND signal_hash = $2
        ORDER BY created_at DESC`,
      [signalType, signalHash],
    );
    return rows.map((row) => this.rowToAbuseSignal(row));
  }

  private rowToChangeRequest(row: ChangeRequestRow): BookingChangeRequest {
    return {
      id: row.id,
      bookingId: row.booking_id,
      requestedBy: row.requested_by,
      status: row.status,
      proposed: row.proposed_json ?? {},
      createdAt: toIsoString(row.created_at),
      decidedAt: toIsoOrNull(row.decided_at),
      decidedBy: row.decided_by,
    };
  }

  private rowToSafetyQueueItem(row: SafetyQueueRow): SafetyQueueItem {
    return {
      id: row.id,
      bookingId: row.booking_id,
      kind: row.kind,
      state: row.state,
      summary: row.summary,
      evidenceRefs: row.evidence_refs_json ?? {},
      openedAt: toIsoString(row.opened_at),
      resolvedAt: toIsoOrNull(row.resolved_at),
      resolution: row.resolution_json ?? null,
    };
  }

  private rowToAbuseSignal(row: AbuseSignalRow): AbuseSignalRecord {
    return {
      id: row.id,
      userId: row.user_id,
      bookingId: row.booking_id,
      signalType: row.signal_type,
      signalHash: row.signal_hash,
      metadata: row.metadata_json ?? {},
      createdAt: toIsoString(row.created_at),
    };
  }
}

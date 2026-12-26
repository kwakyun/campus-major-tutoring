import type {
  BookingChangeRequest,
  CheckInKind,
  CheckInRecord,
  CompletionConfirmationRecord,
  ParticipantRole,
  SafetyQueueItem,
} from "../../common/ports/checkin.types";
import type { CompletionAnchorMode } from "../../common/ports/completion-anchor.port";

export interface CheckInCodeRecord {
  bookingId: string;
  kind: CheckInKind;
  codeHash: string;
  codeNonce: string;
  windowOpenAt: string;
  windowCloseAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface CompletionAnchorRecord {
  bookingId: string;
  mode: CompletionAnchorMode;
  chainId: number;
  leafHash: `0x${string}`;
  calldata: `0x${string}` | null;
  txHash: `0x${string}` | null;
  explorerUrl: string | null;
  anchoredAt: string;
}

export interface SafetyNotificationRecord {
  id: string;
  bookingId: string;
  userId: string;
  kind: string;
  scheduledFor: string;
  message: string;
  createdAt: string;
}

export interface NoShowStrikeRecord {
  id: string;
  userId: string;
  bookingId: string;
  role: ParticipantRole;
  strikeNumber: number;
  action: string;
  reason: string | null;
  createdAt: string;
}

export type AbuseSignalType =
  | "device_hash"
  | "ip_hash"
  | "payment_method_hash"
  | "repeat_pair"
  | "change_abuse";

export interface AbuseSignalRecord {
  id: string;
  userId: string;
  bookingId: string | null;
  signalType: AbuseSignalType;
  signalHash: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface SafetyModuleRecordsBundle {
  checkInCodes: CheckInCodeRecord[];
  checkIns: CheckInRecord[];
  completionConfirmations: CompletionConfirmationRecord[];
  completionAnchors: CompletionAnchorRecord[];
  changeRequests: BookingChangeRequest[];
  safetyQueueItems: SafetyQueueItem[];
  notifications: SafetyNotificationRecord[];
  noShowStrikes: NoShowStrikeRecord[];
  abuseSignals: AbuseSignalRecord[];
}

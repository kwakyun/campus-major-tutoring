import type { CompletionAnchorMode } from "./completion-anchor.port";

/**
 * V5.1 체크인·안전망·학습방 공용 DTO 순수 타입 정의 (docs/design/v5-1-orchestrator-prompt.md §7.1).
 * B2 규칙: @nestjs/*, pg, modules/** 값 import 금지.
 */

export type CheckInKind = "start" | "end";
export type CompletionDecision = "positive" | "issue";
export type ParticipantRole = "learner" | "tutor";

export type CheckInDerivedState =
  | "not_started"
  | "in_progress"
  | "completed"
  | "tutor_noshow_suspected"
  | "learner_noshow_suspected";

export interface CheckInRecord {
  id: string;
  bookingId: string;
  kind: CheckInKind;
  userId: string;
  role: ParticipantRole;
  checkedInAt: string;
}

export interface CheckInPhaseView {
  code: string | null;
  codeVisibleUntil: string | null;
  confirmedByLearner: boolean;
  confirmedByTutor: boolean;
  completedAt: string | null;
}

export interface CheckInPolicyView {
  minElapsedMinutes: number;
  noShowGraceMinutes: number;
  reminderBeforeMinutes: number;
  reminderAfterMinutes: number;
  postConfirmWindowHours: number;
  disputeGraceHours: number;
}

export interface CheckInStatusView {
  bookingId: string;
  policy: CheckInPolicyView;
  start: CheckInPhaseView;
  end: CheckInPhaseView;
  minElapsedSatisfied: boolean;
  derivedState: CheckInDerivedState;
}

export interface CompletionConfirmationRecord {
  id: string;
  bookingId: string;
  userId: string;
  role: ParticipantRole;
  decision: CompletionDecision;
  note?: string;
  createdAt: string;
}

export type CompletionAggregateState = "awaiting" | "both_positive" | "issue" | "ops_queue";

export interface CompletionAnchorView {
  mode: CompletionAnchorMode;
  leafHash: string | null;
  txHash: string | null;
  explorerUrl: string | null;
}

export interface CompletionStatusView {
  bookingId: string;
  learnerDecision: CompletionDecision | null;
  tutorDecision: CompletionDecision | null;
  state: CompletionAggregateState;
  deadlineAt: string;
  anchor: CompletionAnchorView | null;
}

export type BookingChangeRequestStatus = "pending" | "approved" | "rejected" | "superseded";
export type BookingChangeDecision = "approve" | "reject";

export interface BookingChangeProposal {
  scheduledStart?: string | null;
  scheduledEnd?: string | null;
  location?: string | null;
  reason?: string | null;
}

export interface BookingChangeRequest {
  id: string;
  bookingId: string;
  requestedBy: string;
  status: BookingChangeRequestStatus;
  proposed: BookingChangeProposal;
  createdAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
}

export type SafetyQueueKind =
  | "checkin_missing"
  | "completion_mismatch"
  | "tutor_noshow"
  | "learner_noshow"
  | "change_abuse"
  | "wash_trade";

export type SafetyQueueState = "open" | "resolved";
export type SafetyQueueResolutionDecision = "complete" | "refund" | "partial_refund";

export interface SafetyQueueResolution {
  decision: SafetyQueueResolutionDecision;
  note: string;
  refundAmount?: number | null;
  resolvedBy: string;
}

export interface SafetyQueueItem {
  id: string;
  bookingId: string;
  kind: SafetyQueueKind;
  state: SafetyQueueState;
  summary: string;
  evidenceRefs: Record<string, unknown>;
  openedAt: string;
  resolvedAt?: string | null;
  resolution?: SafetyQueueResolution | null;
}

export type LearningRoomState = "locked" | "active" | "archived" | "frozen";
export type LearningRoomBookingStatus =
  | "pending_payment"
  | "confirmed"
  | "completed"
  | "canceled"
  | "disputed";

export interface LearningRoomView {
  bookingId: string;
  roomId: string | null;
  state: LearningRoomState;
  bookingStatus: LearningRoomBookingStatus;
  courseId: string;
  courseTitle: string;
  scheduledStart: string;
  scheduledEnd: string;
  location: string;
  totalAmount: number;
  totalMinutes: number;
  usageBytes: number;
  maxRoomBytes: number;
  maxFileBytes: number;
  openedAt: string | null;
  archivedAt: string | null;
}

export type RoomAuthorRole = "learner" | "tutor" | "system";
export type RoomFilePreviewKind = "image" | "pdf" | "text" | "none";

export interface RoomFile {
  id: string;
  roomId: string;
  name: string;
  extension: string;
  sizeBytes: number;
  mimeType: string;
  uploaderRole: ParticipantRole;
  uploaderUserId: string;
  uploadedAt: string;
  note: string | null;
  messageId: string | null;
  previewKind: RoomFilePreviewKind;
}

export interface RoomMessageReactions {
  ack: number;
  reactedByMe: boolean;
}

export interface RoomMessage {
  id: string;
  roomId: string;
  parentMessageId: string | null;
  replyCount: number;
  lastReplyAt: string | null;
  authorRole: RoomAuthorRole;
  authorUserId: string;
  text: string;
  deleted: boolean;
  attachments: RoomFile[];
  reactions: RoomMessageReactions;
  createdAt: string;
}

export interface ChecklistItem {
  id: string;
  label: string;
  done: boolean;
  updatedAt: string;
}

export type RoomPinTargetType = "message" | "file";

export interface RoomPin {
  id: string;
  targetType: RoomPinTargetType;
  targetId: string;
  label: string;
  pinnedByRole: ParticipantRole;
  pinnedAt: string;
}

export interface RoomRecordsView {
  roomId: string;
  checklist: ChecklistItem[];
  pins: RoomPin[];
  usageBytes: number;
  maxRoomBytes: number;
  maxFileBytes: number;
}

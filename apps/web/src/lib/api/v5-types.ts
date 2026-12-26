/**
 * V5.1 신규 API 요청·응답 DTO 및 시즌 배지 5등급 명칭 웹 타입 동결본 (V5-0).
 * 병렬 트랙(V5-A~F)은 이 파일을 수정하지 않고 import하여 사용한다.
 */

import type { BookingStatus } from "./bookings";

// ==========================================
// 1. 시즌 배지 5등급 명칭 (D-V51-4)
// ==========================================

export const SEASON_BADGE_NAMES = ["메이트", "튜터", "프로", "펠로우", "마스터"] as const;
export type SeasonBadgeTierName = (typeof SEASON_BADGE_NAMES)[number];

export const SEASON_BADGE_PERCENTILE_LABELS = [
  "활동 중",
  "상위 40%",
  "상위 15%",
  "상위 5%",
  "상위 1%",
] as const;
export type SeasonBadgePercentileLabel = (typeof SEASON_BADGE_PERCENTILE_LABELS)[number];

// ==========================================
// 2. 체크인 · 완료 확인 · 일정 변경 · 안전 대기열 (V5-C)
// ==========================================

export type CheckInKind = "start" | "end";
export type CompletionDecision = "positive" | "issue";
export type ParticipantRole = "learner" | "tutor";
export type CompletionAnchorMode = "off" | "dry-run" | "base-sepolia";

export type CheckInDerivedState =
  | "not_started"
  | "in_progress"
  | "completed"
  | "tutor_noshow_suspected"
  | "learner_noshow_suspected";

export interface SubmitCheckInInput {
  kind: CheckInKind;
  code: string;
}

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

export interface SubmitCompletionConfirmationInput {
  decision: CompletionDecision;
  note?: string;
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

export interface CreateBookingChangeRequestInput {
  scheduledStart?: string;
  scheduledEnd?: string;
  location?: string;
  reason?: string;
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

export interface BookingChangeRequestListResponse {
  items: BookingChangeRequest[];
}

export interface DecideBookingChangeRequestInput {
  decision: BookingChangeDecision;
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

export interface SafetyQueueListResponse {
  items: SafetyQueueItem[];
}

export interface ResolveSafetyQueueInput {
  resolution: SafetyQueueResolutionDecision;
  note: string;
  refundAmount?: number;
}

// ==========================================
// 3. 슬랙형 1:1 학습방 · 자료함 · 수업 기록 (V5-D)
// ==========================================

export type LearningRoomState = "locked" | "active" | "archived" | "frozen";
export type RoomAuthorRole = "learner" | "tutor" | "system";
export type RoomFilePreviewKind = "image" | "pdf" | "text" | "none";
export type RoomPinTargetType = "message" | "file";

export interface LearningRoomView {
  bookingId: string;
  roomId: string | null;
  state: LearningRoomState;
  bookingStatus: BookingStatus;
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

export interface RoomFileListResponse {
  items: RoomFile[];
  nextCursor: string | null;
}

export interface RoomFileDownloadUrlResponse {
  url: string;
  expiresAt: string;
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

export interface RoomMessageListResponse {
  items: RoomMessage[];
  nextCursor: string | null;
}

export interface CreateRoomMessageInput {
  text: string;
  parentMessageId?: string;
  attachmentFileIds?: string[];
}

export interface ToggleRoomReactionInput {
  type: "ack";
}

export interface ChecklistItem {
  id: string;
  label: string;
  done: boolean;
  updatedAt: string;
}

export interface UpdateRoomChecklistInput {
  items: Array<{
    id?: string;
    label: string;
    done: boolean;
  }>;
}

export interface RoomPin {
  id: string;
  targetType: RoomPinTargetType;
  targetId: string;
  label: string;
  pinnedByRole: ParticipantRole;
  pinnedAt: string;
}

export interface CreateRoomPinInput {
  targetType: RoomPinTargetType;
  targetId: string;
}

export interface DeleteRoomPinResponse {
  deleted: boolean;
}

export interface RoomRecordsView {
  roomId: string;
  checklist: ChecklistItem[];
  pins: RoomPin[];
  usageBytes: number;
  maxRoomBytes: number;
  maxFileBytes: number;
}

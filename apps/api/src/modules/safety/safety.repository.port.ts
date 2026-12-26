import type {
  BookingChangeRequest,
  CheckInKind,
  CheckInRecord,
  CompletionConfirmationRecord,
  SafetyQueueItem,
  SafetyQueueState,
} from "../../common/ports/checkin.types";
import type {
  AbuseSignalRecord,
  AbuseSignalType,
  CheckInCodeRecord,
  CompletionAnchorRecord,
  NoShowStrikeRecord,
  SafetyNotificationRecord,
} from "./safety.types";

export const SAFETY_REPOSITORY = Symbol("SAFETY_REPOSITORY");

/**
 * 안전망·체크인·완료 확인·일정 변경·운영 대기열·노쇼 제재·악용 신호 저장소 포트.
 * B2 규칙: @nestjs/*, pg, 어댑터 구현 값 import 금지.
 */
export interface SafetyRepositoryPort {
  saveCheckInCode(record: CheckInCodeRecord): Promise<void>;
  findCheckInCode(bookingId: string, kind: CheckInKind): Promise<CheckInCodeRecord | undefined>;

  saveCheckIn(record: CheckInRecord): Promise<void>;
  listCheckInsByBooking(bookingId: string): Promise<CheckInRecord[]>;

  upsertCompletionConfirmation(record: CompletionConfirmationRecord): Promise<void>;
  listCompletionConfirmationsByBooking(bookingId: string): Promise<CompletionConfirmationRecord[]>;

  saveCompletionAnchor(record: CompletionAnchorRecord): Promise<void>;
  findCompletionAnchorByBooking(bookingId: string): Promise<CompletionAnchorRecord | undefined>;

  saveChangeRequest(record: BookingChangeRequest): Promise<void>;
  findChangeRequestById(requestId: string): Promise<BookingChangeRequest | undefined>;
  listChangeRequestsByBooking(bookingId: string): Promise<BookingChangeRequest[]>;
  listChangeRequestsByUser(userId: string): Promise<BookingChangeRequest[]>;

  saveSafetyQueueItem(item: SafetyQueueItem): Promise<void>;
  findSafetyQueueItemById(id: string): Promise<SafetyQueueItem | undefined>;
  listSafetyQueueItems(state?: SafetyQueueState): Promise<SafetyQueueItem[]>;
  findOpenSafetyQueueItemByBooking(bookingId: string): Promise<SafetyQueueItem | undefined>;

  saveNotification(record: SafetyNotificationRecord): Promise<void>;
  listNotificationsByBooking(bookingId: string): Promise<SafetyNotificationRecord[]>;

  saveNoShowStrike(record: NoShowStrikeRecord): Promise<void>;
  listNoShowStrikesByUser(userId: string): Promise<NoShowStrikeRecord[]>;

  saveAbuseSignal(record: AbuseSignalRecord): Promise<void>;
  listAbuseSignalsByUser(userId: string, signalType?: AbuseSignalType): Promise<AbuseSignalRecord[]>;
  listAbuseSignalsByHash(signalType: AbuseSignalType, signalHash: string): Promise<AbuseSignalRecord[]>;
}

import { Injectable } from "@nestjs/common";
import type {
  BookingChangeRequest,
  CheckInKind,
  CheckInRecord,
  CompletionConfirmationRecord,
  SafetyQueueItem,
  SafetyQueueState,
} from "../../common/ports/checkin.types";
import type { ResettableForTest } from "../../common/resettable";
import type { SafetyRepositoryPort } from "./safety.repository.port";
import type {
  AbuseSignalRecord,
  AbuseSignalType,
  CheckInCodeRecord,
  CompletionAnchorRecord,
  NoShowStrikeRecord,
  SafetyNotificationRecord,
} from "./safety.types";

@Injectable()
export class InMemorySafetyRepository implements SafetyRepositoryPort, ResettableForTest {
  private readonly checkInCodes = new Map<string, CheckInCodeRecord>();
  private checkIns: CheckInRecord[] = [];
  private readonly completionConfirmations = new Map<string, CompletionConfirmationRecord>();
  private readonly completionAnchors = new Map<string, CompletionAnchorRecord>();
  private readonly changeRequests = new Map<string, BookingChangeRequest>();
  private readonly safetyQueueItems = new Map<string, SafetyQueueItem>();
  private notifications: SafetyNotificationRecord[] = [];
  private noShowStrikes: NoShowStrikeRecord[] = [];
  private abuseSignals: AbuseSignalRecord[] = [];

  resetForTest(): void {
    this.checkInCodes.clear();
    this.checkIns = [];
    this.completionConfirmations.clear();
    this.completionAnchors.clear();
    this.changeRequests.clear();
    this.safetyQueueItems.clear();
    this.notifications = [];
    this.noShowStrikes = [];
    this.abuseSignals = [];
  }

  private codeKey(bookingId: string, kind: CheckInKind): string {
    return `${bookingId}::${kind}`;
  }

  private confirmationKey(bookingId: string, userId: string): string {
    return `${bookingId}::${userId}`;
  }

  async saveCheckInCode(record: CheckInCodeRecord): Promise<void> {
    this.checkInCodes.set(this.codeKey(record.bookingId, record.kind), { ...record });
  }

  async findCheckInCode(bookingId: string, kind: CheckInKind): Promise<CheckInCodeRecord | undefined> {
    const rec = this.checkInCodes.get(this.codeKey(bookingId, kind));
    return rec ? { ...rec } : undefined;
  }

  async saveCheckIn(record: CheckInRecord): Promise<void> {
    this.checkIns.push({ ...record });
  }

  async listCheckInsByBooking(bookingId: string): Promise<CheckInRecord[]> {
    return this.checkIns
      .filter((c) => c.bookingId === bookingId)
      .sort((a, b) => Date.parse(a.checkedInAt) - Date.parse(b.checkedInAt))
      .map((c) => ({ ...c }));
  }

  async upsertCompletionConfirmation(record: CompletionConfirmationRecord): Promise<void> {
    this.completionConfirmations.set(
      this.confirmationKey(record.bookingId, record.userId),
      { ...record },
    );
  }

  async listCompletionConfirmationsByBooking(
    bookingId: string,
  ): Promise<CompletionConfirmationRecord[]> {
    return [...this.completionConfirmations.values()]
      .filter((c) => c.bookingId === bookingId)
      .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
      .map((c) => ({ ...c }));
  }

  async saveCompletionAnchor(record: CompletionAnchorRecord): Promise<void> {
    this.completionAnchors.set(record.bookingId, { ...record });
  }

  async findCompletionAnchorByBooking(bookingId: string): Promise<CompletionAnchorRecord | undefined> {
    const rec = this.completionAnchors.get(bookingId);
    return rec ? { ...rec } : undefined;
  }

  async saveChangeRequest(record: BookingChangeRequest): Promise<void> {
    this.changeRequests.set(record.id, {
      ...record,
      proposed: { ...record.proposed },
    });
  }

  async findChangeRequestById(requestId: string): Promise<BookingChangeRequest | undefined> {
    const rec = this.changeRequests.get(requestId);
    return rec ? { ...rec, proposed: { ...rec.proposed } } : undefined;
  }

  async listChangeRequestsByBooking(bookingId: string): Promise<BookingChangeRequest[]> {
    return [...this.changeRequests.values()]
      .filter((r) => r.bookingId === bookingId)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map((r) => ({ ...r, proposed: { ...r.proposed } }));
  }

  async listChangeRequestsByUser(userId: string): Promise<BookingChangeRequest[]> {
    return [...this.changeRequests.values()]
      .filter((r) => r.requestedBy === userId)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map((r) => ({ ...r, proposed: { ...r.proposed } }));
  }

  async saveSafetyQueueItem(item: SafetyQueueItem): Promise<void> {
    this.safetyQueueItems.set(item.id, {
      ...item,
      evidenceRefs: { ...item.evidenceRefs },
      resolution: item.resolution ? { ...item.resolution } : item.resolution ?? null,
    });
  }

  async findSafetyQueueItemById(id: string): Promise<SafetyQueueItem | undefined> {
    const item = this.safetyQueueItems.get(id);
    return item
      ? {
          ...item,
          evidenceRefs: { ...item.evidenceRefs },
          resolution: item.resolution ? { ...item.resolution } : item.resolution ?? null,
        }
      : undefined;
  }

  async listSafetyQueueItems(state?: SafetyQueueState): Promise<SafetyQueueItem[]> {
    return [...this.safetyQueueItems.values()]
      .filter((item) => (state ? item.state === state : true))
      .sort((a, b) => Date.parse(b.openedAt) - Date.parse(a.openedAt))
      .map((item) => ({
        ...item,
        evidenceRefs: { ...item.evidenceRefs },
        resolution: item.resolution ? { ...item.resolution } : item.resolution ?? null,
      }));
  }

  async findOpenSafetyQueueItemByBooking(bookingId: string): Promise<SafetyQueueItem | undefined> {
    for (const item of this.safetyQueueItems.values()) {
      if (item.bookingId === bookingId && item.state === "open") {
        return {
          ...item,
          evidenceRefs: { ...item.evidenceRefs },
          resolution: item.resolution ? { ...item.resolution } : item.resolution ?? null,
        };
      }
    }
    return undefined;
  }

  async saveNotification(record: SafetyNotificationRecord): Promise<void> {
    this.notifications.push({ ...record });
  }

  async listNotificationsByBooking(bookingId: string): Promise<SafetyNotificationRecord[]> {
    return this.notifications
      .filter((n) => n.bookingId === bookingId)
      .sort((a, b) => Date.parse(a.scheduledFor) - Date.parse(b.scheduledFor))
      .map((n) => ({ ...n }));
  }

  async saveNoShowStrike(record: NoShowStrikeRecord): Promise<void> {
    this.noShowStrikes.push({ ...record });
  }

  async listNoShowStrikesByUser(userId: string): Promise<NoShowStrikeRecord[]> {
    return this.noShowStrikes
      .filter((s) => s.userId === userId)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map((s) => ({ ...s }));
  }

  async saveAbuseSignal(record: AbuseSignalRecord): Promise<void> {
    this.abuseSignals.push({
      ...record,
      metadata: { ...record.metadata },
    });
  }

  async listAbuseSignalsByUser(
    userId: string,
    signalType?: AbuseSignalType,
  ): Promise<AbuseSignalRecord[]> {
    return this.abuseSignals
      .filter((s) => s.userId === userId && (signalType ? s.signalType === signalType : true))
      .map((s) => ({ ...s, metadata: { ...s.metadata } }));
  }

  async listAbuseSignalsByHash(
    signalType: AbuseSignalType,
    signalHash: string,
  ): Promise<AbuseSignalRecord[]> {
    return this.abuseSignals
      .filter((s) => s.signalType === signalType && s.signalHash === signalHash)
      .map((s) => ({ ...s, metadata: { ...s.metadata } }));
  }
}

import { Inject, Injectable, Logger, OnModuleInit, Optional } from "@nestjs/common";
import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { assertNoContactInfo } from "../../common/contact-filter/contact-filter";
import { type DomainEvent, DomainEventBus } from "../../common/domain-events";
import { DomainError } from "../../common/errors";
import { getPolicyParams } from "../../common/policy/policy-params";
import type {
  BookingChangeDecision,
  BookingChangeProposal,
  BookingChangeRequest,
  CheckInDerivedState,
  CheckInKind,
  CheckInPhaseView,
  CheckInRecord,
  CheckInStatusView,
  CompletionAggregateState,
  CompletionAnchorView,
  CompletionConfirmationRecord,
  CompletionDecision,
  CompletionStatusView,
  ParticipantRole,
  SafetyQueueItem,
  SafetyQueueKind,
  SafetyQueueResolutionDecision,
  SafetyQueueState,
} from "../../common/ports/checkin.types";
import {
  COMPLETION_ANCHOR,
  type CompletionAnchorPort,
  computePseudoId,
} from "../../common/ports/completion-anchor.port";
import {
  ADMIN_AUDIT_REPOSITORY,
  type AdminAuditRepositoryPort,
} from "../admin/admin-audit.repository.port";
import { BookingService } from "../booking/booking.service";
import type { BookingRecord } from "../booking/booking.types";
import {
  calculateLearnerNoShowSettlement,
  deriveSeasonKeyFromIso,
  evaluateTutorNoShowEligibility,
  MS_PER_HOUR,
  MS_PER_MINUTE,
  resolveNoShowStrikeStep,
} from "./safety-policy.calculator";
import { SAFETY_REPOSITORY, type SafetyRepositoryPort } from "./safety.repository.port";
import type { CheckInCodeRecord, NoShowStrikeRecord, SafetyNotificationRecord } from "./safety.types";

const SIX_DIGIT_REGEX = /^\d{6}$/;
const SIX_DIGIT_MODULO = 1_000_000;
const SIX_DIGIT_LENGTH = 6;
/** staging/production 서버 시크릿 최소 길이(보안 상수 — 정책 파라미터 아님). */
const MIN_SERVER_SECRET_LENGTH = 32;
const LOCAL_CHECKIN_CODE_SECRET = "cmt-checkin-code-local-dev-secret";
const LOCAL_COMPLETION_PSEUDO_PEPPER = "cmt-completion-local-test-pepper";
const LOOPBACK_IPS = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1", "localhost"]);

interface BookingWashCheckEvent extends DomainEvent {
  eventType: "BookingWashCheck";
  conversationId: string;
  proposalId: string;
  courseId: string;
  tutorId: string;
  learnerId: string;
  scheduledStart: string;
  requestedByUserId: string;
  deviceId?: string;
  clientIp?: string;
  explicitForwardedIp?: boolean;
}

interface BookingConfirmedEvent extends DomainEvent {
  eventType: "BookingConfirmed";
  bookingId: string;
  tutorId: string;
  learnerId: string;
  scheduledStart: string;
  scheduledEnd: string;
}

interface UserSignalObservedEvent extends DomainEvent {
  eventType: "UserSignalObserved";
  userId: string;
  bookingId?: string;
  deviceId?: string;
  clientIp?: string;
  explicitForwardedIp?: boolean;
}

function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function timingSafeHexEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
}

/**
 * 서버 시크릿을 호출 시점의 env에서 읽는다.
 * - staging/production: 미설정이거나 MIN_SERVER_SECRET_LENGTH자 미만이면 거부한다(공개 상수 폴백 금지).
 * - 그 외(local/test): 미설정 시 개발 전용 상수로 폴백한다.
 */
function resolveServerSecret(
  key: "CHECKIN_CODE_SECRET" | "COMPLETION_PSEUDO_PEPPER",
  localFallback: string,
): string {
  const value = process.env[key]?.trim() ?? "";
  const appEnv = (process.env.APP_ENV ?? "local").trim().toLowerCase();
  if (appEnv === "staging" || appEnv === "production") {
    if (value.length < MIN_SERVER_SECRET_LENGTH) {
      throw new DomainError(
        "CONDITION_NOT_MET",
        `${appEnv} 환경에서는 ${key} 환경변수가 ${MIN_SERVER_SECRET_LENGTH}자 이상 필수입니다.`,
      );
    }
    return value;
  }
  return value || localFallback;
}

function resolveCheckinCodeSecret(): string {
  return resolveServerSecret("CHECKIN_CODE_SECRET", LOCAL_CHECKIN_CODE_SECRET);
}

function deriveSixDigitCode(bookingId: string, kind: CheckInKind, nonce: string): string {
  const digest = createHmac("sha256", resolveCheckinCodeSecret())
    .update(`cmt-checkin-v1|${bookingId}|${kind}|${nonce}`, "utf8")
    .digest();
  const numeric = digest.readUInt32BE(0) % SIX_DIGIT_MODULO;
  return String(numeric).padStart(SIX_DIGIT_LENGTH, "0");
}

function isLoopbackIp(ip: string): boolean {
  return LOOPBACK_IPS.has(ip.trim().toLowerCase());
}

/**
 * V5.1 체크인·3겹 안전망·노쇼·일정 변경 승인·워시 트레이딩 가드·Base L2 완료 증명 서비스.
 *
 * 원칙:
 * - 모든 정책 수치는 getPolicyParams()에서만 읽는다(정책 숫자 리터럴 하드코딩 0건).
 * - 자동 완료·자동 환불 코드를 두지 않는다(무응답·엇갈림은 safety_queue 이관).
 * - 시작·종료 6자리 코드는 SHA-256 해시 + 파생 논스만 저장하고, 참여자·창 안·미사용 시에만 노출한다.
 * - 완료 증명 앵커에는 PII 0건(bookingId + decidedAtIso + pseudoId 해시만).
 */
@Injectable()
export class SafetyService implements OnModuleInit {
  private readonly logger = new Logger(SafetyService.name);

  constructor(
    @Inject(SAFETY_REPOSITORY) private readonly repo: SafetyRepositoryPort,
    @Inject(COMPLETION_ANCHOR) private readonly anchorPort: CompletionAnchorPort,
    private readonly bookings: BookingService,
    private readonly events: DomainEventBus,
    @Optional()
    @Inject(ADMIN_AUDIT_REPOSITORY)
    private readonly adminAudits?: AdminAuditRepositoryPort,
  ) {}

  onModuleInit(): void {
    this.events.subscribe<BookingWashCheckEvent>("BookingWashCheck", (event) =>
      this.handleWashCheck(event),
    );
    this.events.subscribe<BookingConfirmedEvent>("BookingConfirmed", (event) =>
      this.handleBookingConfirmed(event),
    );
    this.events.subscribe<UserSignalObservedEvent>("UserSignalObserved", (event) =>
      this.handleUserSignalObserved(event),
    );
  }

  // ---------------------------------------------------------------------------
  // Event Handlers: Wash-trading guard & Booking confirmed initialization
  // ---------------------------------------------------------------------------

  async handleUserSignalObserved(event: UserSignalObservedEvent): Promise<void> {
    await this.recordRequestSignals(event.userId, event.bookingId ?? null, {
      deviceId: event.deviceId,
      clientIp: event.clientIp,
      explicitForwardedIp: event.explicitForwardedIp,
    });
  }

  async handleBookingConfirmed(event: BookingConfirmedEvent): Promise<void> {
    await this.ensureCheckInCodes(event.bookingId, event.scheduledStart, event.scheduledEnd);
    await this.ensureReminderNotifications(
      event.bookingId,
      event.learnerId,
      event.tutorId,
      event.scheduledStart,
    );
  }

  async handleWashCheck(event: BookingWashCheckEvent): Promise<void> {
    const policy = getPolicyParams();
    const nowIso = new Date().toISOString();
    const counterpartId =
      event.requestedByUserId === event.learnerId ? event.tutorId : event.learnerId;

    const reasons: string[] = [];
    const evidence: Record<string, unknown> = {
      conversationId: event.conversationId,
      proposalId: event.proposalId,
    };

    const trimmedDevice = event.deviceId?.trim();
    const deviceHash = trimmedDevice ? sha256Hex(`device:${trimmedDevice}`) : null;
    if (deviceHash) {
      const existingByHash = await this.repo.listAbuseSignalsByHash("device_hash", deviceHash);
      if (existingByHash.some((sig) => sig.userId === counterpartId)) {
        reasons.push("동일 단말(X-Device-Id) 공유 신호 감지");
        evidence.sharedDeviceHash = deviceHash;
      }
    } else {
      const [learnerDevices, tutorDevices] = await Promise.all([
        this.repo.listAbuseSignalsByUser(event.learnerId, "device_hash"),
        this.repo.listAbuseSignalsByUser(event.tutorId, "device_hash"),
      ]);
      const tutorDeviceSet = new Set(tutorDevices.map((d) => d.signalHash));
      const matched = learnerDevices.find((d) => tutorDeviceSet.has(d.signalHash));
      if (matched) {
        reasons.push("양측 계정의 동일 단말(X-Device-Id) 이력 감지");
        evidence.sharedDeviceHash = matched.signalHash;
      }
    }

    const trimmedIp = event.clientIp?.trim();
    const shouldCheckIp = Boolean(trimmedIp) && (Boolean(event.explicitForwardedIp) || !isLoopbackIp(trimmedIp!));
    const ipHash = shouldCheckIp && trimmedIp ? sha256Hex(`ip:${trimmedIp}`) : null;
    if (ipHash) {
      const existingByIp = await this.repo.listAbuseSignalsByHash("ip_hash", ipHash);
      if (existingByIp.some((sig) => sig.userId === counterpartId)) {
        reasons.push("동일 IP 네트워크 공유 신호 감지");
        evidence.sharedIpHash = ipHash;
      }
    } else {
      const [learnerIps, tutorIps] = await Promise.all([
        this.repo.listAbuseSignalsByUser(event.learnerId, "ip_hash"),
        this.repo.listAbuseSignalsByUser(event.tutorId, "ip_hash"),
      ]);
      const tutorIpSet = new Set(tutorIps.map((item) => item.signalHash));
      const matchedIp = learnerIps.find((item) => tutorIpSet.has(item.signalHash));
      if (matchedIp) {
        reasons.push("양측 계정의 동일 IP 이력 감지");
        evidence.sharedIpHash = matchedIp.signalHash;
      }
    }

    const targetSeason = deriveSeasonKeyFromIso(event.scheduledStart || nowIso);
    const existingPairBookings = await this.bookings.listByPair(event.learnerId, event.tutorId);
    const activeSeasonPairCount = existingPairBookings.filter(
      (b) =>
        b.status !== "canceled" &&
        deriveSeasonKeyFromIso(b.scheduledStart || b.createdAt) === targetSeason,
    ).length;

    if (activeSeasonPairCount >= policy.repeatPairBookingCapPerSeason) {
      reasons.push(
        `동일 학습자·튜터 쌍의 시즌 반복 예약 상한(${policy.repeatPairBookingCapPerSeason}회) 초과`,
      );
      evidence.season = targetSeason;
      evidence.repeatPairCount = activeSeasonPairCount;
      evidence.repeatPairCap = policy.repeatPairBookingCapPerSeason;
    }

    if (reasons.length > 0) {
      const signalHash =
        deviceHash ??
        ipHash ??
        sha256Hex(`pair:${event.learnerId}:${event.tutorId}:${targetSeason}`);

      await this.repo.saveAbuseSignal({
        id: `sig-${randomUUID()}`,
        userId: event.requestedByUserId,
        bookingId: null,
        signalType: deviceHash
          ? "device_hash"
          : ipHash
            ? "ip_hash"
            : "repeat_pair",
        signalHash,
        metadata: { reasons, ...evidence },
        createdAt: nowIso,
      });

      await this.repo.saveSafetyQueueItem({
        id: `sq-${randomUUID()}`,
        bookingId: `proposal:${event.proposalId}`,
        kind: "wash_trade",
        state: "open",
        summary: `워시 트레이딩 의심으로 예약이 제한되었습니다: ${reasons.join(" / ")}`,
        evidenceRefs: { reasons, ...evidence },
        openedAt: nowIso,
        resolvedAt: null,
        resolution: null,
      });

      throw new DomainError(
        "MATCHING_RESTRICTED",
        `비정상 반복 거래·동일 단말/IP 신호가 감지되어 예약이 제한되었습니다(${reasons.join(", ")}).`,
      );
    }

    await this.recordRequestSignals(event.requestedByUserId, null, {
      deviceId: event.deviceId,
      clientIp: event.clientIp,
      explicitForwardedIp: event.explicitForwardedIp,
    });
  }

  private async recordRequestSignals(
    userId: string,
    bookingId: string | null,
    meta: { deviceId?: string; clientIp?: string; explicitForwardedIp?: boolean },
  ): Promise<void> {
    const nowIso = new Date().toISOString();
    const trimmedDevice = meta.deviceId?.trim();
    if (trimmedDevice) {
      await this.repo.saveAbuseSignal({
        id: `sig-${randomUUID()}`,
        userId,
        bookingId,
        signalType: "device_hash",
        signalHash: sha256Hex(`device:${trimmedDevice}`),
        metadata: {},
        createdAt: nowIso,
      });
    }

    const trimmedIp = meta.clientIp?.trim();
    if (trimmedIp && (meta.explicitForwardedIp || !isLoopbackIp(trimmedIp))) {
      await this.repo.saveAbuseSignal({
        id: `sig-${randomUUID()}`,
        userId,
        bookingId,
        signalType: "ip_hash",
        signalHash: sha256Hex(`ip:${trimmedIp}`),
        metadata: {},
        createdAt: nowIso,
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 1. Check-in (시작 · 종료 6자리 코드)
  // ---------------------------------------------------------------------------

  private computeCheckInWindows(scheduledStart: string, scheduledEnd: string) {
    const policy = getPolicyParams();
    const startMs = Date.parse(scheduledStart);
    const endMs = Date.parse(scheduledEnd);
    const startWindowOpenMs = startMs - policy.tutorNoShowGraceMin * MS_PER_MINUTE;
    const startWindowCloseMs = startMs + policy.tutorNoShowGraceMin * MS_PER_MINUTE;
    const endWindowOpenMs = startMs + policy.checkinMinElapsedMin * MS_PER_MINUTE;
    const endWindowCloseMs = endMs + policy.postConfirmWindowHours * MS_PER_HOUR;

    return {
      policy,
      startMs,
      endMs,
      startWindowOpenMs,
      startWindowCloseMs,
      endWindowOpenMs,
      endWindowCloseMs,
    };
  }

  private async ensureCheckInCodes(
    bookingId: string,
    scheduledStart: string,
    scheduledEnd: string,
    refreshWindows = false,
  ): Promise<{ startCode: CheckInCodeRecord; endCode: CheckInCodeRecord }> {
    // 저장된 코드를 재사용하는 경로(제출·창 갱신)에서도 시크릿 누락을 놓치지 않도록 먼저 검사한다.
    resolveCheckinCodeSecret();
    const windows = this.computeCheckInWindows(scheduledStart, scheduledEnd);
    const nowIso = new Date().toISOString();

    let startCode = await this.repo.findCheckInCode(bookingId, "start");
    if (!startCode) {
      const nonce = randomUUID();
      const plain = deriveSixDigitCode(bookingId, "start", nonce);
      startCode = {
        bookingId,
        kind: "start",
        codeHash: sha256Hex(plain),
        codeNonce: nonce,
        windowOpenAt: new Date(windows.startWindowOpenMs).toISOString(),
        windowCloseAt: new Date(windows.startWindowCloseMs).toISOString(),
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await this.repo.saveCheckInCode(startCode);
    } else if (refreshWindows) {
      startCode = {
        ...startCode,
        windowOpenAt: new Date(windows.startWindowOpenMs).toISOString(),
        windowCloseAt: new Date(windows.startWindowCloseMs).toISOString(),
        updatedAt: nowIso,
      };
      await this.repo.saveCheckInCode(startCode);
    }

    let endCode = await this.repo.findCheckInCode(bookingId, "end");
    if (!endCode) {
      const nonce = randomUUID();
      const plain = deriveSixDigitCode(bookingId, "end", nonce);
      endCode = {
        bookingId,
        kind: "end",
        codeHash: sha256Hex(plain),
        codeNonce: nonce,
        windowOpenAt: new Date(windows.endWindowOpenMs).toISOString(),
        windowCloseAt: new Date(windows.endWindowCloseMs).toISOString(),
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await this.repo.saveCheckInCode(endCode);
    } else if (refreshWindows) {
      endCode = {
        ...endCode,
        windowOpenAt: new Date(windows.endWindowOpenMs).toISOString(),
        windowCloseAt: new Date(windows.endWindowCloseMs).toISOString(),
        updatedAt: nowIso,
      };
      await this.repo.saveCheckInCode(endCode);
    }

    return { startCode, endCode };
  }

  private async ensureReminderNotifications(
    bookingId: string,
    learnerId: string,
    tutorId: string,
    scheduledStart: string,
  ): Promise<SafetyNotificationRecord[]> {
    const existing = await this.repo.listNotificationsByBooking(bookingId);
    if (existing.length > 0) {
      return existing;
    }
    const policy = getPolicyParams();
    const startMs = Date.parse(scheduledStart);
    const beforeIso = new Date(startMs - policy.checkinReminderBeforeMin * MS_PER_MINUTE).toISOString();
    const afterIso = new Date(startMs + policy.checkinReminderAfterMin * MS_PER_MINUTE).toISOString();
    const nowIso = new Date().toISOString();

    const records: SafetyNotificationRecord[] = [
      {
        id: `notif-${bookingId}-before-learner`,
        bookingId,
        userId: learnerId,
        kind: "checkin_reminder_before",
        scheduledFor: beforeIso,
        message: "수업 시작 전이에요. 지금 수업 시작하셨나요?",
        createdAt: nowIso,
      },
      {
        id: `notif-${bookingId}-before-tutor`,
        bookingId,
        userId: tutorId,
        kind: "checkin_reminder_before",
        scheduledFor: beforeIso,
        message: "수업 시작 전이에요. 지금 수업 시작하셨나요?",
        createdAt: nowIso,
      },
      {
        id: `notif-${bookingId}-after-learner`,
        bookingId,
        userId: learnerId,
        kind: "checkin_reminder_after",
        scheduledFor: afterIso,
        message: "수업이 시작되었나요? 체크인을 잊으셨다면 확인해 주세요.",
        createdAt: nowIso,
      },
      {
        id: `notif-${bookingId}-after-tutor`,
        bookingId,
        userId: tutorId,
        kind: "checkin_reminder_after",
        scheduledFor: afterIso,
        message: "수업이 시작되었나요? 체크인을 잊으셨다면 확인해 주세요.",
        createdAt: nowIso,
      },
    ];

    for (const rec of records) {
      await this.repo.saveNotification(rec);
    }

    await this.events.publish({
      eventType: "booking.checkin_reminder",
      eventId: randomUUID(),
      occurredAt: nowIso,
    });

    return records;
  }

  async listRemindersForBooking(bookingId: string): Promise<SafetyNotificationRecord[]> {
    return this.repo.listNotificationsByBooking(bookingId);
  }

  async getCheckInStatus(
    bookingId: string,
    userId: string,
    nowIso: string = new Date().toISOString(),
  ): Promise<CheckInStatusView> {
    const booking = await this.bookings.requireParticipant(bookingId, userId);
    const windows = this.computeCheckInWindows(booking.scheduledStart, booking.scheduledEnd);
    const { policy } = windows;
    const nowMs = Date.parse(nowIso);

    let codes: { startCode: CheckInCodeRecord; endCode: CheckInCodeRecord } | null = null;
    if (booking.status === "confirmed") {
      codes = await this.ensureCheckInCodes(bookingId, booking.scheduledStart, booking.scheduledEnd);
      await this.ensureReminderNotifications(
        bookingId,
        booking.learnerId,
        booking.tutorId,
        booking.scheduledStart,
      );
    }

    const checkIns = await this.repo.listCheckInsByBooking(bookingId);
    const startCheckIns = checkIns.filter((c) => c.kind === "start");
    const endCheckIns = checkIns.filter((c) => c.kind === "end");

    const startByLearner = startCheckIns.find((c) => c.role === "learner");
    const startByTutor = startCheckIns.find((c) => c.role === "tutor");
    const endByLearner = endCheckIns.find((c) => c.role === "learner");
    const endByTutor = endCheckIns.find((c) => c.role === "tutor");

    const startCompletedAt =
      startByLearner && startByTutor
        ? Date.parse(startByLearner.checkedInAt) >= Date.parse(startByTutor.checkedInAt)
          ? startByLearner.checkedInAt
          : startByTutor.checkedInAt
        : null;

    const endCompletedAt =
      endByLearner && endByTutor
        ? Date.parse(endByLearner.checkedInAt) >= Date.parse(endByTutor.checkedInAt)
          ? endByLearner.checkedInAt
          : endByTutor.checkedInAt
        : null;

    const earliestStartMs =
      startCheckIns.length > 0 ? Date.parse(startCheckIns[0].checkedInAt) : null;
    const minElapsedMs = policy.checkinMinElapsedMin * MS_PER_MINUTE;
    const minElapsedSatisfied =
      earliestStartMs !== null && nowMs - earliestStartMs >= minElapsedMs;

    const requesterConfirmedStart = startCheckIns.some((c) => c.userId === userId);
    const requesterConfirmedEnd = endCheckIns.some((c) => c.userId === userId);

    const startInWindow =
      booking.status === "confirmed" &&
      nowMs >= windows.startWindowOpenMs &&
      nowMs <= windows.startWindowCloseMs;

    const endInWindow =
      booking.status === "confirmed" &&
      minElapsedSatisfied &&
      nowMs <= windows.endWindowCloseMs;

    const visibleStartCode =
      codes && startInWindow && !requesterConfirmedStart
        ? this.revealVerifiedCode(codes.startCode)
        : null;
    const visibleEndCode =
      codes && endInWindow && !requesterConfirmedEnd
        ? this.revealVerifiedCode(codes.endCode)
        : null;

    const startPhase: CheckInPhaseView = {
      code: visibleStartCode,
      codeVisibleUntil: visibleStartCode ? new Date(windows.startWindowCloseMs).toISOString() : null,
      confirmedByLearner: Boolean(startByLearner),
      confirmedByTutor: Boolean(startByTutor),
      completedAt: startCompletedAt,
    };

    const endPhase: CheckInPhaseView = {
      code: visibleEndCode,
      codeVisibleUntil: visibleEndCode ? new Date(windows.endWindowCloseMs).toISOString() : null,
      confirmedByLearner: Boolean(endByLearner),
      confirmedByTutor: Boolean(endByTutor),
      completedAt: endCompletedAt,
    };

    const derivedState = this.deriveCheckInState({
      booking,
      startByLearner: Boolean(startByLearner),
      startByTutor: Boolean(startByTutor),
      endCompleted: Boolean(endCompletedAt),
      nowIso,
    });

    return {
      bookingId,
      policy: {
        minElapsedMinutes: policy.checkinMinElapsedMin,
        noShowGraceMinutes: policy.tutorNoShowGraceMin,
        reminderBeforeMinutes: policy.checkinReminderBeforeMin,
        reminderAfterMinutes: policy.checkinReminderAfterMin,
        postConfirmWindowHours: policy.postConfirmWindowHours,
        disputeGraceHours: policy.disputeGraceHours,
      },
      start: startPhase,
      end: endPhase,
      minElapsedSatisfied,
      derivedState,
    };
  }

  private revealVerifiedCode(record: CheckInCodeRecord): string {
    const derived = deriveSixDigitCode(record.bookingId, record.kind, record.codeNonce);
    if (!timingSafeHexEquals(sha256Hex(derived), record.codeHash)) {
      throw new Error(`체크인 코드 해시 무결성 검증 실패: ${record.bookingId}/${record.kind}`);
    }
    return derived;
  }

  private deriveCheckInState(params: {
    booking: BookingRecord;
    startByLearner: boolean;
    startByTutor: boolean;
    endCompleted: boolean;
    nowIso: string;
  }): CheckInDerivedState {
    if (params.booking.status === "completed" || params.endCompleted) {
      return "completed";
    }
    const tutorNoShow = evaluateTutorNoShowEligibility(
      params.booking.scheduledStart,
      params.startByTutor,
      params.nowIso,
    );
    if (tutorNoShow.eligible) {
      return "tutor_noshow_suspected";
    }
    if (params.startByTutor && !params.startByLearner) {
      const policy = getPolicyParams();
      const elapsedMin =
        (Date.parse(params.nowIso) - Date.parse(params.booking.scheduledStart)) / MS_PER_MINUTE;
      if (elapsedMin >= policy.tutorNoShowGraceMin) {
        return "learner_noshow_suspected";
      }
    }
    if (params.startByLearner || params.startByTutor) {
      return "in_progress";
    }
    return "not_started";
  }

  async submitCheckIn(
    bookingId: string,
    userId: string,
    input: { kind: CheckInKind; code: string },
    nowIso: string = new Date().toISOString(),
  ): Promise<CheckInRecord> {
    if (input?.kind !== "start" && input?.kind !== "end") {
      throw new DomainError("VALIDATION_ERROR", "체크인 단계(kind)는 start 또는 end여야 합니다.");
    }
    if (typeof input?.code !== "string") {
      throw new DomainError("CHECKIN_CODE_INVALID", "6자리 체크인 코드를 입력해주세요.");
    }

    const booking = await this.bookings.requireParticipant(bookingId, userId);
    if (booking.status !== "confirmed") {
      throw new DomainError(
        "CONDITION_NOT_MET",
        "예약 확정(confirmed) 상태의 수업에서만 체크인할 수 있습니다.",
      );
    }

    const role: ParticipantRole = booking.tutorId === userId ? "tutor" : "learner";
    const codes = await this.ensureCheckInCodes(
      bookingId,
      booking.scheduledStart,
      booking.scheduledEnd,
    );
    const windows = this.computeCheckInWindows(booking.scheduledStart, booking.scheduledEnd);
    const nowMs = Date.parse(nowIso);

    const existingCheckIns = await this.repo.listCheckInsByBooking(bookingId);
    if (existingCheckIns.some((c) => c.kind === input.kind && c.userId === userId)) {
      throw new DomainError(
        "CHECKIN_ALREADY_RECORDED",
        "이미 해당 단계의 체크인을 완료했습니다.",
      );
    }

    if (input.kind === "start") {
      if (nowMs < windows.startWindowOpenMs || nowMs > windows.startWindowCloseMs) {
        throw new DomainError(
          "CHECKIN_WINDOW_CLOSED",
          "시작 체크인 가능 시간이 아닙니다.",
        );
      }
    } else {
      if (nowMs > windows.endWindowCloseMs) {
        throw new DomainError(
          "CHECKIN_WINDOW_CLOSED",
          "종료 체크인 가능 시간이 지났습니다.",
        );
      }
      const startCheckIns = existingCheckIns.filter((c) => c.kind === "start");
      const earliestStartMs =
        startCheckIns.length > 0 ? Date.parse(startCheckIns[0].checkedInAt) : null;
      const minElapsedMs = windows.policy.checkinMinElapsedMin * MS_PER_MINUTE;
      if (earliestStartMs === null || nowMs - earliestStartMs < minElapsedMs) {
        throw new DomainError(
          "CHECKIN_TOO_EARLY",
          `종료 체크인은 시작 후 최소 ${windows.policy.checkinMinElapsedMin}분이 경과해야 제출할 수 있습니다.`,
        );
      }
    }

    const trimmedCode = input.code.trim();
    const targetCodeRecord = input.kind === "start" ? codes.startCode : codes.endCode;
    if (
      !SIX_DIGIT_REGEX.test(trimmedCode) ||
      !timingSafeHexEquals(sha256Hex(trimmedCode), targetCodeRecord.codeHash)
    ) {
      throw new DomainError("CHECKIN_CODE_INVALID", "체크인 6자리 코드가 일치하지 않습니다.");
    }

    const record: CheckInRecord = {
      id: `chk-${randomUUID()}`,
      bookingId,
      kind: input.kind,
      userId,
      role,
      checkedInAt: nowIso,
    };
    await this.repo.saveCheckIn(record);
    return record;
  }

  // ---------------------------------------------------------------------------
  // 2. Completion Confirmation (사후 상호 원탭 확인 · 3겹 안전망 · L2 완료 증명)
  // ---------------------------------------------------------------------------

  async submitCompletionConfirmation(
    bookingId: string,
    userId: string,
    input: { decision: CompletionDecision; note?: string },
    nowIso: string = new Date().toISOString(),
  ): Promise<CompletionConfirmationRecord> {
    if (input?.decision !== "positive" && input?.decision !== "issue") {
      throw new DomainError(
        "VALIDATION_ERROR",
        "완료 확인 결정(decision)은 positive 또는 issue여야 합니다.",
      );
    }

    const booking = await this.bookings.requireParticipant(bookingId, userId);
    if (booking.status === "pending_payment" || booking.status === "canceled") {
      throw new DomainError(
        "CONDITION_NOT_MET",
        "결제 확정 이후 수업에 대해서만 완료 확인을 제출할 수 있습니다.",
      );
    }

    const policy = getPolicyParams();
    const deadlineMs = Date.parse(booking.scheduledEnd) + policy.postConfirmWindowHours * MS_PER_HOUR;
    const nowMs = Date.parse(nowIso);
    if (nowMs > deadlineMs) {
      throw new DomainError(
        "CHECKIN_WINDOW_CLOSED",
        "사후 상호 확인 가능 시간이 마감되었습니다. 운영 대기열을 통해 처리됩니다.",
      );
    }

    const role: ParticipantRole = booking.tutorId === userId ? "tutor" : "learner";
    const trimmedNote = input.note?.trim() || undefined;
    const record: CompletionConfirmationRecord = {
      id: `cc-${randomUUID()}`,
      bookingId,
      userId,
      role,
      decision: input.decision,
      ...(trimmedNote ? { note: trimmedNote } : {}),
      createdAt: nowIso,
    };

    await this.repo.upsertCompletionConfirmation(record);

    const confirmations = await this.repo.listCompletionConfirmationsByBooking(bookingId);
    const learnerConf = confirmations.find((c) => c.role === "learner");
    const tutorConf = confirmations.find((c) => c.role === "tutor");

    if (input.decision === "issue") {
      if (booking.status === "confirmed" || booking.status === "completed") {
        await this.bookings.markDisputed(bookingId, trimmedNote);
      }

      const checkIns = await this.repo.listCheckInsByBooking(bookingId);
      const startByTutor = checkIns.some((c) => c.kind === "start" && c.role === "tutor");
      const startByLearner = checkIns.some((c) => c.kind === "start" && c.role === "learner");
      const tutorNoShow = evaluateTutorNoShowEligibility(
        booking.scheduledStart,
        startByTutor,
        nowIso,
      );

      let queueKind: SafetyQueueKind = "completion_mismatch";
      if (role === "learner" && tutorNoShow.eligible) {
        queueKind = "tutor_noshow";
      } else if (role === "tutor" && !startByLearner && tutorNoShow.elapsedMinutes >= policy.tutorNoShowGraceMin) {
        queueKind = "learner_noshow";
      }

      await this.openSafetyQueueItemIdempotent({
        bookingId,
        kind: queueKind,
        summary:
          queueKind === "tutor_noshow"
            ? "튜터 노쇼 의심 신고(시작 유예 경과 및 시작 체크인 없음)"
            : queueKind === "learner_noshow"
              ? "학습자 노쇼 의심 신고(시작 체크인 없음)"
              : "수업 완료 상호 확인에서 이의 제기 또는 의견 불일치가 발생했습니다.",
        evidenceRefs: {
          reportedByRole: role,
          learnerDecision: learnerConf?.decision ?? null,
          tutorDecision: tutorConf?.decision ?? null,
          checkInCount: checkIns.length,
          startByLearner,
          startByTutor,
          hasNote: Boolean(trimmedNote),
        },
        openedAt: nowIso,
      });

      await this.events.publish({
        eventType: "booking.disputed",
        eventId: randomUUID(),
        occurredAt: nowIso,
      });
    } else if (learnerConf?.decision === "positive" && tutorConf?.decision === "positive") {
      // 양측 모두 positive일 때만 완료 증명 leaf 생성 및 앵커 시도 (PII 0건).
      // 자동 완료·자동 정산 캡처는 절대 수행하지 않는다(AC-C2).
      await this.tryAnchorCompletion(booking, nowIso);
      await this.events.publish({
        eventType: "booking.completion_confirmed",
        eventId: randomUUID(),
        occurredAt: nowIso,
      });
    }

    return record;
  }

  private async tryAnchorCompletion(booking: BookingRecord, decidedAtIso: string): Promise<void> {
    if (this.anchorPort.mode === "off") {
      return;
    }

    const existing = await this.repo.findCompletionAnchorByBooking(booking.id);
    if (existing) {
      return;
    }

    const pepper = resolveServerSecret("COMPLETION_PSEUDO_PEPPER", LOCAL_COMPLETION_PSEUDO_PEPPER);
    const learnerPseudoId = computePseudoId(pepper, booking.learnerId);
    const tutorPseudoId = computePseudoId(pepper, booking.tutorId);

    const leafHash = this.anchorPort.buildLeaf({
      bookingId: booking.id,
      decidedAtIso,
      learnerPseudoId,
      tutorPseudoId,
    });

    const receipt = await this.anchorPort.anchor(leafHash);
    await this.repo.saveCompletionAnchor({
      bookingId: booking.id,
      mode: receipt.mode,
      chainId: receipt.chainId,
      leafHash: receipt.leafHash,
      calldata: receipt.calldata,
      txHash: receipt.txHash,
      explorerUrl: receipt.explorerUrl,
      anchoredAt: receipt.anchoredAt,
    });
  }

  async getCompletionStatus(
    bookingId: string,
    userId: string,
    nowIso: string = new Date().toISOString(),
  ): Promise<CompletionStatusView> {
    const booking = await this.bookings.requireParticipant(bookingId, userId);
    const policy = getPolicyParams();
    const deadlineMs = Date.parse(booking.scheduledEnd) + policy.postConfirmWindowHours * MS_PER_HOUR;
    const deadlineAt = new Date(deadlineMs).toISOString();
    const nowMs = Date.parse(nowIso);

    const confirmations = await this.repo.listCompletionConfirmationsByBooking(bookingId);
    const learnerDecision = confirmations.find((c) => c.role === "learner")?.decision ?? null;
    const tutorDecision = confirmations.find((c) => c.role === "tutor")?.decision ?? null;

    let state: CompletionAggregateState;
    if (learnerDecision === "positive" && tutorDecision === "positive") {
      state = "both_positive";
    } else if (nowMs > deadlineMs) {
      // 3겹 안전망 3단계: 마감 시점까지 한쪽 무응답 또는 엇갈림 -> 자동 완료·자동 환불 금지, 운영 대기열 이관!
      state = "ops_queue";
      const hasIssue = learnerDecision === "issue" || tutorDecision === "issue";
      await this.openSafetyQueueItemIdempotent({
        bookingId,
        kind: hasIssue ? "completion_mismatch" : "checkin_missing",
        summary: hasIssue
          ? "사후 완료 확인 마감 시점에 양측 의견이 불일치하여 운영 대기열로 이관되었습니다."
          : "사후 완료 확인 기한 내에 양측 응답이 완료되지 않아 운영 대기열로 이관되었습니다(자동 완료·자동 환불 미실행).",
        evidenceRefs: {
          learnerDecision,
          tutorDecision,
          deadlineAt,
          autoCompleted: false,
          autoRefunded: false,
        },
        openedAt: nowIso,
      });
    } else if (
      (learnerDecision === "positive" && tutorDecision === "issue") ||
      (learnerDecision === "issue" && tutorDecision === "positive")
    ) {
      state = "ops_queue";
    } else if (learnerDecision === "issue" || tutorDecision === "issue") {
      state = "issue";
    } else {
      state = "awaiting";
    }

    let anchor: CompletionAnchorView | null = null;
    if (state === "both_positive") {
      const storedAnchor = await this.repo.findCompletionAnchorByBooking(bookingId);
      if (storedAnchor) {
        anchor = {
          mode: storedAnchor.mode,
          leafHash: storedAnchor.leafHash,
          txHash: storedAnchor.txHash,
          explorerUrl: storedAnchor.explorerUrl,
        };
      } else {
        anchor = {
          mode: this.anchorPort.mode,
          leafHash: null,
          txHash: null,
          explorerUrl: null,
        };
      }
    }

    return {
      bookingId,
      learnerDecision,
      tutorDecision,
      state,
      deadlineAt,
      anchor,
    };
  }

  // ---------------------------------------------------------------------------
  // 3. Schedule / Location Change Requests (상대방 approve 시에만 booking 반영)
  // ---------------------------------------------------------------------------

  async createChangeRequest(
    bookingId: string,
    userId: string,
    input: {
      scheduledStart?: string;
      scheduledEnd?: string;
      location?: string;
      reason?: string;
    },
  ): Promise<BookingChangeRequest> {
    const booking = await this.bookings.requireParticipant(bookingId, userId);
    if (booking.status !== "confirmed" && booking.status !== "pending_payment") {
      throw new DomainError(
        "CONDITION_NOT_MET",
        "예약 대기 또는 확정 상태에서만 일정·장소 변경을 요청할 수 있습니다.",
      );
    }

    const scheduledStart = input?.scheduledStart?.trim() || null;
    const scheduledEnd = input?.scheduledEnd?.trim() || null;
    const location = input?.location?.trim() || null;
    const reason = input?.reason?.trim() || null;

    if (!scheduledStart && !scheduledEnd && !location) {
      throw new DomainError(
        "VALIDATION_ERROR",
        "변경할 일정(scheduledStart/scheduledEnd) 또는 장소(location)를 하나 이상 입력해주세요.",
      );
    }

    if ((scheduledStart && !scheduledEnd) || (!scheduledStart && scheduledEnd)) {
      throw new DomainError(
        "VALIDATION_ERROR",
        "일정 변경 시 시작 시각(scheduledStart)과 종료 시각(scheduledEnd)을 모두 입력해야 합니다.",
      );
    }

    if (scheduledStart && scheduledEnd) {
      const startMs = Date.parse(scheduledStart);
      const endMs = Date.parse(scheduledEnd);
      if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
        throw new DomainError(
          "VALIDATION_ERROR",
          "유효한 일정 구간이 아닙니다. 종료 시각은 시작 시각보다 이후여야 합니다.",
        );
      }
    }

    if (location) {
      assertNoContactInfo(location);
    }
    if (reason) {
      assertNoContactInfo(reason);
    }

    const nowIso = new Date().toISOString();

    // 기존 pending 요청이 있으면 superseded 처리
    const existingList = await this.repo.listChangeRequestsByBooking(bookingId);
    for (const prev of existingList) {
      if (prev.status === "pending") {
        prev.status = "superseded";
        prev.decidedAt = nowIso;
        prev.decidedBy = userId;
        await this.repo.saveChangeRequest(prev);
      }
    }

    const proposed: BookingChangeProposal = {
      ...(scheduledStart ? { scheduledStart } : {}),
      ...(scheduledEnd ? { scheduledEnd } : {}),
      ...(location ? { location } : {}),
      ...(reason ? { reason } : {}),
    };

    const record: BookingChangeRequest = {
      id: `cr-${randomUUID()}`,
      bookingId,
      requestedBy: userId,
      status: "pending",
      proposed,
      createdAt: nowIso,
      decidedAt: null,
      decidedBy: null,
    };

    await this.repo.saveChangeRequest(record);

    // 정당 사유 없는 반복 변경 요청 누적 감지 시 운영 대기열 기록
    const policy = getPolicyParams();
    if (!reason) {
      const userRequests = await this.repo.listChangeRequestsByUser(userId);
      const withoutReasonCount = userRequests.filter((r) => !r.proposed.reason).length;
      if (withoutReasonCount >= policy.repeatPairBookingCapPerSeason) {
        await this.repo.saveAbuseSignal({
          id: `sig-${randomUUID()}`,
          userId,
          bookingId,
          signalType: "change_abuse",
          signalHash: sha256Hex(`change_abuse:${userId}:${bookingId}`),
          metadata: { withoutReasonCount },
          createdAt: nowIso,
        });
        await this.openSafetyQueueItemIdempotent({
          bookingId,
          kind: "change_abuse",
          summary: `정당 사유 없는 일정·장소 변경 요청이 ${withoutReasonCount}회 누적되었습니다.`,
          evidenceRefs: {
            requestedBy: userId,
            withoutReasonCount,
            latestChangeRequestId: record.id,
          },
          openedAt: nowIso,
        });
      }
    }

    return record;
  }

  async listChangeRequests(bookingId: string, userId: string): Promise<BookingChangeRequest[]> {
    await this.bookings.requireParticipant(bookingId, userId);
    return this.repo.listChangeRequestsByBooking(bookingId);
  }

  async decideChangeRequest(
    bookingId: string,
    requestId: string,
    userId: string,
    decision: BookingChangeDecision,
  ): Promise<BookingChangeRequest> {
    if (decision !== "approve" && decision !== "reject") {
      throw new DomainError("VALIDATION_ERROR", "결정은 approve 또는 reject여야 합니다.");
    }

    const booking = await this.bookings.requireParticipant(bookingId, userId);

    const request = await this.repo.findChangeRequestById(requestId);
    if (!request || request.bookingId !== bookingId) {
      throw new DomainError("NOT_FOUND", "변경 요청을 찾을 수 없습니다.");
    }

    if (request.requestedBy === userId) {
      throw new DomainError("FORBIDDEN", "변경 요청자 본인은 스스로 승인하거나 거절할 수 없습니다.");
    }

    if (request.status !== "pending") {
      throw new DomainError(
        "CHANGE_REQUEST_NOT_PENDING",
        "이미 처리되었거나 대체된 변경 요청입니다.",
      );
    }

    const nowIso = new Date().toISOString();

    if (decision === "approve") {
      if (booking.status === "confirmed") {
        // 예약 일정을 바꾼 뒤 코드 갱신에서 실패해 반쪽만 반영되는 일을 막는다.
        resolveCheckinCodeSecret();
      }
      const updatedBooking = await this.bookings.applyApprovedScheduleChange(bookingId, {
        ...(request.proposed.scheduledStart
          ? { scheduledStart: request.proposed.scheduledStart }
          : {}),
        ...(request.proposed.scheduledEnd
          ? { scheduledEnd: request.proposed.scheduledEnd }
          : {}),
        ...(request.proposed.location ? { location: request.proposed.location } : {}),
      });

      if (updatedBooking.status === "confirmed") {
        await this.ensureCheckInCodes(
          bookingId,
          updatedBooking.scheduledStart,
          updatedBooking.scheduledEnd,
          true,
        );
      }

      request.status = "approved";
    } else {
      request.status = "rejected";
    }

    request.decidedAt = nowIso;
    request.decidedBy = userId;
    await this.repo.saveChangeRequest(request);
    return request;
  }

  // ---------------------------------------------------------------------------
  // 4. Admin Safety Queue (ops.dispute_resolution + 감사 로그 + 노쇼/분쟁 해결)
  // ---------------------------------------------------------------------------

  async listSafetyQueue(state?: SafetyQueueState): Promise<SafetyQueueItem[]> {
    if (state !== undefined && state !== "open" && state !== "resolved") {
      throw new DomainError("VALIDATION_ERROR", "state 필터는 open 또는 resolved여야 합니다.");
    }
    return this.repo.listSafetyQueueItems(state);
  }

  async resolveSafetyQueueItem(
    itemId: string,
    operatorUserId: string,
    input: {
      resolution: SafetyQueueResolutionDecision;
      note: string;
      refundAmount?: number;
    },
  ): Promise<SafetyQueueItem> {
    const item = await this.repo.findSafetyQueueItemById(itemId);
    if (!item) {
      throw new DomainError("NOT_FOUND", "안전 대기열 항목을 찾을 수 없습니다.");
    }
    if (item.state !== "open") {
      throw new DomainError("CONDITION_NOT_MET", "이미 해결된 안전 대기열 항목입니다.");
    }

    const resolution = input?.resolution;
    if (resolution !== "complete" && resolution !== "refund" && resolution !== "partial_refund") {
      throw new DomainError(
        "VALIDATION_ERROR",
        "resolution은 complete, refund, partial_refund 중 하나여야 합니다.",
      );
    }

    const note = input?.note?.trim();
    if (!note) {
      throw new DomainError("VALIDATION_ERROR", "운영자 해결 사유(note)를 입력해주세요.");
    }

    const nowIso = new Date().toISOString();
    let effectiveRefundAmount: number | null = null;

    const booking = await this.bookings.getBookingForReview(item.bookingId);
    if (booking) {
      if (resolution === "complete") {
        await this.bookings.resolveDisputeToCompleted(booking.id);
      } else if (resolution === "refund") {
        await this.bookings.resolveDisputeToCanceled(booking.id, note);
        effectiveRefundAmount = booking.agreedPriceAmount;

        if (item.kind === "tutor_noshow") {
          await this.recordNoShowStrike(booking.tutorId, booking.id, "tutor", note, nowIso);
        }
      } else if (resolution === "partial_refund") {
        const computed = calculateLearnerNoShowSettlement(booking.agreedPriceAmount);
        const refundAmount =
          input.refundAmount !== undefined && input.refundAmount !== null
            ? Math.floor(input.refundAmount)
            : computed.learnerRefundAmount;

        if (
          !Number.isFinite(refundAmount) ||
          refundAmount < 0 ||
          refundAmount > booking.agreedPriceAmount
        ) {
          throw new DomainError(
            "VALIDATION_ERROR",
            "부분 환불 금액은 0원 이상 총 수업료 이하여야 합니다(중복 몰수 불가).",
          );
        }

        await this.bookings.resolveDisputeToCanceled(booking.id, note, { refundAmount });
        effectiveRefundAmount = refundAmount;

        if (item.kind === "learner_noshow") {
          await this.recordNoShowStrike(booking.learnerId, booking.id, "learner", note, nowIso);
        }
      }
    }

    item.state = "resolved";
    item.resolvedAt = nowIso;
    item.resolution = {
      decision: resolution,
      note,
      refundAmount: effectiveRefundAmount,
      resolvedBy: operatorUserId,
    };

    await this.repo.saveSafetyQueueItem(item);

    if (this.adminAudits) {
      await this.adminAudits.record({
        actionType: "safety_queue_resolve",
        targetId: item.id,
        reviewerId: operatorUserId,
        decision: resolution,
        reason: note,
      });
    }

    this.logger.log(
      `[SafetyQueueResolved] ${item.id} (${item.kind}) -> ${resolution} by ${operatorUserId}`,
    );

    return item;
  }

  async listNoShowStrikesByUser(userId: string): Promise<NoShowStrikeRecord[]> {
    return this.repo.listNoShowStrikesByUser(userId);
  }

  private async recordNoShowStrike(
    userId: string,
    bookingId: string,
    role: ParticipantRole,
    reason: string,
    createdAt: string,
  ): Promise<NoShowStrikeRecord> {
    const prior = await this.repo.listNoShowStrikesByUser(userId);
    const step = resolveNoShowStrikeStep(prior.length);
    const record: NoShowStrikeRecord = {
      id: `strike-${randomUUID()}`,
      userId,
      bookingId,
      role,
      strikeNumber: prior.length + 1,
      action: step.action,
      reason,
      createdAt,
    };
    await this.repo.saveNoShowStrike(record);
    return record;
  }

  private async openSafetyQueueItemIdempotent(params: {
    bookingId: string;
    kind: SafetyQueueKind;
    summary: string;
    evidenceRefs: Record<string, unknown>;
    openedAt: string;
  }): Promise<SafetyQueueItem> {
    const existing = await this.repo.findOpenSafetyQueueItemByBooking(params.bookingId);
    if (existing) {
      return existing;
    }
    const created: SafetyQueueItem = {
      id: `sq-${randomUUID()}`,
      bookingId: params.bookingId,
      kind: params.kind,
      state: "open",
      summary: params.summary,
      evidenceRefs: params.evidenceRefs,
      openedAt: params.openedAt,
      resolvedAt: null,
      resolution: null,
    };
    await this.repo.saveSafetyQueueItem(created);
    return created;
  }
}

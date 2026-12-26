import { Inject, Injectable, Logger, Optional } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { intervalsOverlap } from "@campus-major-tutoring/domain-time";
import { BookingCreatedEvent, DomainEventBus } from "../../common/domain-events";
import { DomainError } from "../../common/errors";
import { IdempotencyStore } from "../../common/idempotency.store";
import { UNIT_OF_WORK, type UnitOfWork } from "../../common/persistence/unit-of-work";
import { BillingService } from "../billing/billing.service";
import type { PaymentMethod } from "../billing/billing.types";
import { CourseService } from "../course/course.service";
import { NegotiationService } from "../negotiation/negotiation.service";
import { BOOKING_REPOSITORY, type BookingRepositoryPort } from "./booking.repository.port";
import {
  BookingDetailResponse,
  BookingRecord,
  CreateBookingResponse,
  PayBookingInput,
} from "./booking.types";

const interval = (start: string, end: string) => ({ startAt: new Date(start), endAt: new Date(end) });
const VALID_PAYMENT_METHODS: ReadonlySet<PaymentMethod> = new Set([
  "card",
  "bank_transfer",
  "easy_pay",
]);

@Injectable()
export class BookingService {
  private readonly logger = new Logger(BookingService.name);

  constructor(
    @Inject(BOOKING_REPOSITORY) private readonly bookings: BookingRepositoryPort,
    private readonly negotiation: NegotiationService,
    private readonly billing: BillingService,
    private readonly events: DomainEventBus,
    private readonly idempotency: IdempotencyStore,
    @Inject(UNIT_OF_WORK) private readonly uow: UnitOfWork,
    @Optional() private readonly courses?: CourseService,
  ) {}

  /**
   * 최종 합의된 제안서로 예약과 납부 의무를 만든다.
   * created=false면 같은 협의방·제안서로 이미 만든 예약을 그대로 돌려준 것이다(IMP-02-R9).
   */
  async createBooking(
    conversationId: string,
    proposalId: string,
    requestedByUserId: string,
    requestMeta?: { deviceId?: string; clientIp?: string; explicitForwardedIp?: boolean },
  ): Promise<{ created: boolean; response: CreateBookingResponse }> {
    const conv = await this.negotiation.requireParticipant(conversationId, requestedByUserId);

    const existing = await this.bookings.findByConversationAndProposal(conversationId, proposalId);
    if (existing) {
      const obligation = await this.billing.getObligationByBooking(existing.id);
      if (!obligation) throw new Error(`납부 의무가 없는 예약입니다: ${existing.id}`);
      return { created: false, response: { booking: existing, obligation } };
    }

    const proposal = await this.negotiation.findProposal(proposalId);
    if (!proposal || proposal.conversationId !== conversationId) {
      throw new DomainError("NOT_FOUND", "제안서를 찾을 수 없습니다.");
    }
    if (conv.currentProposalId !== proposalId || proposal.status === "superseded") {
      throw new DomainError("STALE_PROPOSAL", "최신 버전의 제안서가 아닙니다.");
    }
    if (proposal.status !== "agreed" || !proposal.agreedByLearner || !proposal.agreedByTutor) {
      throw new DomainError(
        "CONDITION_NOT_MET",
        "양측이 모두 동의(agreed)한 최종 제안서만 예약으로 전환할 수 있습니다.",
      );
    }

    const capacity = this.courses ? await this.courses.getCourseCapacity(conv.courseId) : 1;
    const now = new Date().toISOString();

    // V5-C 워시 트레이딩 가드(동일 단말/IP·동일 쌍 시즌 상한): SafetyService가 순차 검증한다.
    await this.events.publish({
      eventType: "BookingWashCheck",
      eventId: randomUUID(),
      occurredAt: now,
      conversationId,
      proposalId,
      courseId: conv.courseId,
      tutorId: conv.tutorId,
      learnerId: conv.learnerId,
      scheduledStart: proposal.scheduledStart,
      requestedByUserId,
      deviceId: requestMeta?.deviceId,
      clientIp: requestMeta?.clientIp,
      explicitForwardedIp: requestMeta?.explicitForwardedIp,
    });

    const booking: BookingRecord = {
      id: `bk-${randomUUID()}`,
      conversationId,
      proposalId,
      courseId: conv.courseId,
      tutorId: conv.tutorId,
      learnerId: conv.learnerId,
      scheduledStart: proposal.scheduledStart,
      scheduledEnd: proposal.scheduledEnd,
      totalMinutes: proposal.totalMinutes,
      location: proposal.location,
      agreedPriceAmount: proposal.agreedPriceAmount,
      learningGoal: proposal.learningGoal,
      status: "pending_payment",
      createdAt: now,
      updatedAt: now,
    };

    return this.uow.runInTransaction(async () => {
      if (this.bookings.reserveSlotAndSaveBooking) {
        // PG 어댑터(및 원자적 예약 지원 저장소)는 pg_advisory_xact_lock + FOR UPDATE로 정원·중복·충돌을 원자적으로 검증한다.
        await this.bookings.reserveSlotAndSaveBooking(booking, capacity);
      } else {
        // IMP-04 & V3 1:N 그룹 정원 검증:
        // - 타 수업 또는 비동일·어긋나게 겹치는 시간 점유 -> 409 SCHEDULE_CONFLICT
        // - 동일 courseId + 정확히 같은 [scheduledStart, scheduledEnd) 슬롯:
        //   * 동일 학습자 중복 예약 -> 409 CONDITION_NOT_MET
        //   * 1:1(capacity <= 1) 수업 타 학습자 충돌 -> 409 SCHEDULE_CONFLICT
        //   * 1:N(capacity > 1) 그룹 수업 정원 초과 -> 409 CONDITION_NOT_MET
        //   * 정원 미만 -> 동시 예약 허용
        const requested = interval(proposal.scheduledStart, proposal.scheduledEnd);
        const requestedStartMs = requested.startAt.getTime();
        const requestedEndMs = requested.endAt.getTime();
        const tutorOccupations = await this.bookings.listOccupationsByTutor(conv.tutorId);

        const sameSlotOccupations = [];
        const otherOccupations = [];
        for (const occ of tutorOccupations) {
          if (
            occ.courseId === conv.courseId &&
            Date.parse(occ.start) === requestedStartMs &&
            Date.parse(occ.end) === requestedEndMs
          ) {
            sameSlotOccupations.push(occ);
          } else {
            otherOccupations.push(occ);
          }
        }

        const hasOtherConflict = otherOccupations.some((occ) =>
          intervalsOverlap(interval(occ.start, occ.end), requested),
        );
        if (hasOtherConflict) {
          throw new DomainError(
            "SCHEDULE_CONFLICT",
            "교육자의 해당 시간대에 이미 다른 예약이 확정되어 있어 시간을 점유할 수 없습니다.",
          );
        }

        if (sameSlotOccupations.some((occ) => occ.learnerId === conv.learnerId)) {
          throw new DomainError("CONDITION_NOT_MET", "이미 해당 회차에 예약한 학습자입니다.");
        }

        if (capacity <= 1 && sameSlotOccupations.length >= 1) {
          throw new DomainError(
            "SCHEDULE_CONFLICT",
            "교육자의 해당 시간대에 이미 다른 예약이 확정되어 있어 시간을 점유할 수 없습니다.",
          );
        }

        if (sameSlotOccupations.length >= capacity) {
          throw new DomainError("CONDITION_NOT_MET", `수업 정원(${capacity}명)이 모두 마감되었습니다.`);
        }

        await this.bookings.save(booking);
        await this.bookings.addOccupation({
          id: `occ-${randomUUID()}`,
          tutorId: conv.tutorId,
          courseId: conv.courseId,
          learnerId: conv.learnerId,
          bookingId: booking.id,
          start: proposal.scheduledStart,
          end: proposal.scheduledEnd,
        });
      }

      const obligation = await this.billing.createPaymentObligation({
        bookingId: booking.id,
        learnerId: conv.learnerId,
        tutorId: conv.tutorId,
        agreedPriceAmount: proposal.agreedPriceAmount,
      });

      // IMP-05-R3: 협의방 상태 변경은 negotiation 모듈이 이벤트를 받아 응답 전 완료한다.
      const event: BookingCreatedEvent = {
        eventType: "BookingCreated",
        eventId: randomUUID(),
        occurredAt: now,
        bookingId: booking.id,
        conversationId,
        proposalId,
        tutorId: conv.tutorId,
        learnerId: conv.learnerId,
        scheduledStart: booking.scheduledStart,
        scheduledEnd: booking.scheduledEnd,
        agreedPriceAmount: booking.agreedPriceAmount,
      };
      await this.events.publish(event);
      this.logger.log(`[BookingCreated] ${booking.id} (obligation ${obligation.id})`);

      return { created: true, response: { booking, obligation } };
    });
  }

  async requireParticipant(bookingId: string, userId: string): Promise<BookingRecord> {
    const booking = await this.bookings.findById(bookingId);
    if (!booking) throw new DomainError("NOT_FOUND", "예약을 찾을 수 없습니다.");
    if (booking.learnerId !== userId && booking.tutorId !== userId) {
      throw new DomainError("FORBIDDEN", "본인이 참여한 예약만 조회할 수 있습니다.");
    }
    return booking;
  }

  async getBookingDetail(bookingId: string, userId: string): Promise<BookingDetailResponse> {
    const booking = await this.requireParticipant(bookingId, userId);
    const [obligation, latestTransaction] = await Promise.all([
      this.billing.getObligationByBooking(bookingId),
      this.billing.getLatestTransactionByBooking(bookingId),
    ]);
    return {
      booking,
      obligation: obligation ?? null,
      latestTransaction: latestTransaction ?? null,
    };
  }

  /**
   * Track E(ReviewsService) 등 외부 모듈에서 후기 자격 검증을 위해 사용하는 읽기 전용 조회 메서드.
   */
  async getBookingForReview(bookingId: string): Promise<BookingRecord | undefined> {
    return this.bookings.findById(bookingId);
  }

  async listBookingsByUser(userId: string): Promise<BookingRecord[]> {
    return this.bookings.listByUser(userId);
  }

  async listAllForAdmin(statusFilter?: string): Promise<BookingRecord[]> {
    const all = await this.bookings.listAll();
    if (!statusFilter || statusFilter === "all") {
      return all;
    }
    return all.filter((b) => b.status === statusFilter);
  }

  async listByPair(learnerId: string, tutorId: string): Promise<BookingRecord[]> {
    const all = await this.bookings.listAll();
    return all.filter((b) => b.learnerId === learnerId && b.tutorId === tutorId);
  }

  /**
   * 이의 제기·노쇼 신고 시 예약을 분쟁 상태(disputed)로 전이한다 (confirmed|completed → disputed).
   */
  async markDisputed(bookingId: string, reason?: string): Promise<BookingRecord> {
    const b = await this.bookings.findById(bookingId);
    if (!b) {
      throw new DomainError("NOT_FOUND", "예약을 찾을 수 없습니다.");
    }
    if (b.status === "disputed") {
      return b;
    }
    if (b.status !== "confirmed" && b.status !== "completed") {
      throw new DomainError(
        "CONDITION_NOT_MET",
        "예약 확정(confirmed) 또는 완료(completed) 상태의 수업만 분쟁 상태로 전환할 수 있습니다.",
      );
    }

    const now = new Date().toISOString();
    b.status = "disputed";
    if (reason?.trim()) {
      b.cancelReason = reason.trim();
    }
    b.updatedAt = now;
    await this.bookings.save(b);
    this.logger.log(`[BookingDisputed] ${bookingId}`);
    return b;
  }

  /**
   * 운영 대기열 해결(complete)에 따른 완료 전이 (confirmed|disputed → completed).
   */
  async resolveDisputeToCompleted(bookingId: string): Promise<BookingRecord> {
    const b = await this.bookings.findById(bookingId);
    if (!b) {
      throw new DomainError("NOT_FOUND", "예약을 찾을 수 없습니다.");
    }
    if (b.status === "completed") {
      return b;
    }
    if (b.status !== "confirmed" && b.status !== "disputed") {
      throw new DomainError(
        "CONDITION_NOT_MET",
        "확정 또는 분쟁 상태의 수업만 완료로 해결할 수 있습니다.",
      );
    }

    return this.uow.runInTransaction(async () => {
      const ob = await this.billing.getObligationByBooking(bookingId);
      if (ob && ob.status === "authorized") {
        await this.billing.captureEscrow(bookingId);
      }
      const now = new Date().toISOString();
      b.status = "completed";
      b.completedAt = now;
      b.updatedAt = now;
      await this.bookings.save(b);
      this.logger.log(`[BookingResolvedToCompleted] ${bookingId}`);
      return b;
    });
  }

  /**
   * 운영 대기열 해결(refund / partial_refund)에 따른 취소·환불 전이 (confirmed|disputed|completed → canceled).
   */
  async resolveDisputeToCanceled(
    bookingId: string,
    reason?: string,
    options?: { refundAmount?: number },
  ): Promise<BookingRecord> {
    const b = await this.bookings.findById(bookingId);
    if (!b) {
      throw new DomainError("NOT_FOUND", "예약을 찾을 수 없습니다.");
    }
    if (b.status === "canceled") {
      return b;
    }
    if (b.status !== "confirmed" && b.status !== "disputed" && b.status !== "completed") {
      throw new DomainError(
        "CONDITION_NOT_MET",
        "확정·분쟁·완료 상태의 수업만 환불 취소로 해결할 수 있습니다.",
      );
    }

    return this.uow.runInTransaction(async () => {
      if (options?.refundAmount !== undefined) {
        await this.billing.partialRefundEscrow(bookingId, options.refundAmount, reason);
      } else {
        await this.billing.refundEscrow(bookingId, reason);
      }
      await this.bookings.releaseOccupationByBooking(bookingId);

      const now = new Date().toISOString();
      b.status = "canceled";
      b.canceledAt = now;
      b.cancelReason = reason?.trim() || b.cancelReason;
      b.updatedAt = now;
      await this.bookings.save(b);
      this.logger.log(`[BookingResolvedToCanceled] ${bookingId}`);
      return b;
    });
  }

  /**
   * 상대방이 승인한 일정·장소 변경을 booking 및 TimeSlotOccupation에 반영한다.
   * 다른 예약과 시간대가 겹치면 409 SCHEDULE_CONFLICT를 발생시킨다.
   */
  async applyApprovedScheduleChange(
    bookingId: string,
    patch: { scheduledStart?: string; scheduledEnd?: string; location?: string },
  ): Promise<BookingRecord> {
    const b = await this.bookings.findById(bookingId);
    if (!b) {
      throw new DomainError("NOT_FOUND", "예약을 찾을 수 없습니다.");
    }
    if (b.status !== "confirmed" && b.status !== "pending_payment") {
      throw new DomainError(
        "CONDITION_NOT_MET",
        "결제 대기 또는 확정 상태의 예약만 일정·장소를 변경할 수 있습니다.",
      );
    }

    const nextStart = patch.scheduledStart ?? b.scheduledStart;
    const nextEnd = patch.scheduledEnd ?? b.scheduledEnd;
    const nextLocation = patch.location ?? b.location;
    const scheduleChanged = nextStart !== b.scheduledStart || nextEnd !== b.scheduledEnd;

    return this.uow.runInTransaction(async () => {
      if (scheduleChanged) {
        const nextInterval = interval(nextStart, nextEnd);
        const minutes = Math.round(
          (nextInterval.endAt.getTime() - nextInterval.startAt.getTime()) / (60 * 1000),
        );
        if (!Number.isFinite(minutes) || minutes <= 0) {
          throw new DomainError("VALIDATION_ERROR", "유효한 수업 시간 구간이 아닙니다.");
        }

        const tutorOccupations = await this.bookings.listOccupationsByTutor(b.tutorId);
        const otherOccupations = tutorOccupations.filter((occ) => occ.bookingId !== bookingId);
        const hasConflict = otherOccupations.some((occ) =>
          intervalsOverlap(interval(occ.start, occ.end), nextInterval),
        );
        if (hasConflict) {
          throw new DomainError(
            "SCHEDULE_CONFLICT",
            "변경하려는 시간대에 튜터의 다른 예약이 이미 존재합니다.",
          );
        }

        b.scheduledStart = nextStart;
        b.scheduledEnd = nextEnd;
        b.totalMinutes = minutes;
        await this.bookings.updateOccupationByBooking(bookingId, nextStart, nextEnd);
      }

      b.location = nextLocation;
      b.updatedAt = new Date().toISOString();
      await this.bookings.save(b);
      this.logger.log(`[BookingScheduleChanged] ${bookingId}`);
      return b;
    });
  }

  /**
   * 예약 결제 승인(테스트 에스크로 게이트웨이 + 멱등성 + 프리랜서 고지 동의 검증).
   */
  async confirmPayment(
    bookingId: string,
    requestedByUserId: string,
    input: PayBookingInput = {},
    idempotencyKey?: string,
  ): Promise<BookingDetailResponse> {
    const b = await this.requireParticipant(bookingId, requestedByUserId);
    if (b.learnerId !== requestedByUserId) {
      throw new DomainError("FORBIDDEN", "예약한 학습자만 결제를 진행할 수 있습니다.");
    }

    if (input?.freelancerNoticeAccepted !== true) {
      throw new DomainError(
        "VALIDATION_ERROR",
        "튜터가 독립 프리랜서임을 확인하고 동의해야 결제를 진행할 수 있습니다.",
      );
    }

    const paymentMethod = input.paymentMethod ?? "card";
    if (!VALID_PAYMENT_METHODS.has(paymentMethod)) {
      throw new DomainError(
        "VALIDATION_ERROR",
        "지원하지 않는 결제 수단입니다. (card, bank_transfer, easy_pay 중 선택)",
      );
    }

    const trimmedKey = idempotencyKey?.trim();
    const idempotencyBody = {
      paymentMethod,
      freelancerNoticeAccepted: input.freelancerNoticeAccepted,
    };

    if (trimmedKey) {
      const cached = (await this.idempotency.checkExistingAsync(
        requestedByUserId,
        `booking-pay:${bookingId}`,
        trimmedKey,
        idempotencyBody,
      )) as BookingDetailResponse | null;
      if (cached) {
        return cached;
      }
    }

    if (b.status === "confirmed") {
      return this.getBookingDetail(bookingId, requestedByUserId);
    }

    if (b.status !== "pending_payment") {
      throw new DomainError("CONDITION_NOT_MET", "결제 대기 중인 예약만 결제할 수 있습니다.");
    }

    const result = await this.uow.runInTransaction(async () => {
      const effectiveKey = trimmedKey || `auto-${bookingId}-${randomUUID().slice(0, 8)}`;
      const { obligation, transaction } = await this.billing.authorizeEscrow({
        bookingId,
        learnerId: requestedByUserId,
        paymentMethod,
        idempotencyKey: effectiveKey,
      });

      b.status = "confirmed";
      b.paymentMethod = paymentMethod;
      b.receiptNo = transaction.receiptNo;
      b.paidAt = transaction.createdAt;
      b.freelancerNoticeAccepted = true;
      b.updatedAt = transaction.createdAt;
      await this.bookings.save(b);

      await this.events.publish({
        eventType: "BookingConfirmed",
        eventId: randomUUID(),
        occurredAt: transaction.createdAt,
        bookingId: b.id,
        tutorId: b.tutorId,
        learnerId: b.learnerId,
        scheduledStart: b.scheduledStart,
        scheduledEnd: b.scheduledEnd,
      });

      return {
        booking: b,
        obligation,
        latestTransaction: transaction,
      };
    });

    if (trimmedKey) {
      await this.idempotency.saveAsync(
        requestedByUserId,
        `booking-pay:${bookingId}`,
        trimmedKey,
        idempotencyBody,
        result,
      );
    }

    return result;
  }

  /**
   * 확정된 수업을 완료 처리하고 에스크로 정산을 확정(captured)한다.
   */
  async completeBooking(
    bookingId: string,
    requestedByUserId: string,
  ): Promise<BookingDetailResponse> {
    const b = await this.requireParticipant(bookingId, requestedByUserId);

    if (b.status === "completed") {
      return this.getBookingDetail(bookingId, requestedByUserId);
    }
    if (b.status !== "confirmed") {
      throw new DomainError("CONDITION_NOT_MET", "결제 확정(confirmed) 상태의 수업만 완료 처리할 수 있습니다.");
    }

    return this.uow.runInTransaction(async () => {
      const { obligation, transaction } = await this.billing.captureEscrow(bookingId);
      const now = new Date().toISOString();
      b.status = "completed";
      b.completedAt = now;
      b.updatedAt = now;
      await this.bookings.save(b);

      this.logger.log(`[BookingCompleted] ${bookingId} by ${requestedByUserId}`);
      return {
        booking: b,
        obligation,
        latestTransaction: transaction ?? null,
      };
    });
  }

  /**
   * 예약을 취소하고 튜터 시간 점유를 해제하며, 기결제 건은 환불 처리한다.
   */
  async cancelBooking(
    bookingId: string,
    requestedByUserId: string,
    reason?: string,
  ): Promise<BookingDetailResponse> {
    const b = await this.requireParticipant(bookingId, requestedByUserId);

    if (b.status === "canceled") {
      return this.getBookingDetail(bookingId, requestedByUserId);
    }
    if (b.status !== "pending_payment" && b.status !== "confirmed") {
      throw new DomainError("CONDITION_NOT_MET", "완료된 수업은 취소할 수 없습니다.");
    }

    return this.uow.runInTransaction(async () => {
      const { obligation, transaction } = await this.billing.refundEscrow(bookingId, reason);
      await this.bookings.releaseOccupationByBooking(bookingId);

      const now = new Date().toISOString();
      b.status = "canceled";
      b.canceledAt = now;
      b.cancelReason = reason?.trim() || undefined;
      b.updatedAt = now;
      await this.bookings.save(b);

      this.logger.log(`[BookingCanceled] ${bookingId} by ${requestedByUserId}`);
      return {
        booking: b,
        obligation: obligation ?? null,
        latestTransaction: transaction ?? null,
      };
    });
  }
}

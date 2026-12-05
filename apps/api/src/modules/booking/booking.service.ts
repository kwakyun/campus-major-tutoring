import { Injectable, Logger } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { intervalsOverlap } from "@campus-major-tutoring/domain-time";
import { BookingCreatedEvent, DomainEventBus } from "../../common/domain-events";
import { DomainError } from "../../common/errors";
import { BillingService } from "../billing/billing.service";
import { NegotiationService } from "../negotiation/negotiation.service";
import { BookingRepository } from "./booking.repository";
import { BookingRecord, CreateBookingResponse } from "./booking.types";

const interval = (start: string, end: string) => ({ startAt: new Date(start), endAt: new Date(end) });

@Injectable()
export class BookingService {
  private readonly logger = new Logger(BookingService.name);

  constructor(
    private readonly bookings: BookingRepository,
    private readonly negotiation: NegotiationService,
    private readonly billing: BillingService,
    private readonly events: DomainEventBus,
  ) {}

  /**
   * 최종 합의된 제안서로 예약과 납부 의무를 만든다.
   * created=false면 같은 협의방·제안서로 이미 만든 예약을 그대로 돌려준 것이다(IMP-02-R9).
   */
  createBooking(conversationId: string, proposalId: string, requestedByUserId: string): { created: boolean; response: CreateBookingResponse } {
    const conv = this.negotiation.requireParticipant(conversationId, requestedByUserId);

    const existing = this.bookings.findByConversationAndProposal(conversationId, proposalId);
    if (existing) {
      const obligation = this.billing.getObligationByBooking(existing.id);
      if (!obligation) throw new Error(`납부 의무가 없는 예약입니다: ${existing.id}`);
      return { created: false, response: { booking: existing, obligation } };
    }

    const proposal = this.negotiation.findProposal(proposalId);
    if (!proposal || proposal.conversationId !== conversationId) {
      throw new DomainError("NOT_FOUND", "제안서를 찾을 수 없습니다.");
    }
    if (conv.currentProposalId !== proposalId || proposal.status === "superseded") {
      throw new DomainError("STALE_PROPOSAL", "최신 버전의 제안서가 아닙니다.");
    }
    if (proposal.status !== "agreed" || !proposal.agreedByLearner || !proposal.agreedByTutor) {
      throw new DomainError("CONDITION_NOT_MET", "양측이 모두 동의(agreed)한 최종 제안서만 예약으로 전환할 수 있습니다.");
    }

    // IMP-04: 같은 튜터의 확정 점유 시간과 [start, end) 규칙으로 겹치는지 본다. 맞닿음은 허용한다.
    const requested = interval(proposal.scheduledStart, proposal.scheduledEnd);
    const conflict = this.bookings
      .listOccupationsByTutor(conv.tutorId)
      .some((occ) => intervalsOverlap(interval(occ.start, occ.end), requested));
    if (conflict) {
      throw new DomainError("SCHEDULE_CONFLICT", "교육자의 해당 시간대에 이미 다른 예약이 확정되어 있어 시간을 점유할 수 없습니다.");
    }

    const now = new Date().toISOString();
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
    this.bookings.save(booking);
    this.bookings.addOccupation({
      id: `occ-${randomUUID()}`,
      tutorId: conv.tutorId,
      bookingId: booking.id,
      start: proposal.scheduledStart,
      end: proposal.scheduledEnd,
    });
    const obligation = this.billing.createPaymentObligation({
      bookingId: booking.id,
      learnerId: conv.learnerId,
      tutorId: conv.tutorId,
      agreedPriceAmount: proposal.agreedPriceAmount,
    });

    // IMP-05: 협의방 상태 변경은 negotiation 모듈이 이벤트를 받아 스스로 한다.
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
    this.events.publish(event);
    this.logger.log(`[BookingCreated] ${booking.id} (obligation ${obligation.id})`);

    return { created: true, response: { booking, obligation } };
  }

  requireParticipant(bookingId: string, userId: string): BookingRecord {
    const booking = this.bookings.findById(bookingId);
    if (!booking) throw new DomainError("NOT_FOUND", "예약을 찾을 수 없습니다.");
    if (booking.learnerId !== userId && booking.tutorId !== userId) {
      throw new DomainError("FORBIDDEN", "본인이 참여한 예약만 조회할 수 있습니다.");
    }
    return booking;
  }

  listBookingsByUser(userId: string): BookingRecord[] {
    return this.bookings.listByUser(userId);
  }

  /**
   * 모의 결제. 실제 결제는 M3 에스크로로 대체된다.
   * IMP-07-R3: APP_ENV=local + PAYMENT_MODE=fake에서만 동작하고, 그 밖에서는 상태를 바꾸지 않는다.
   */
  confirmPayment(bookingId: string, requestedByUserId: string): BookingRecord {
    const b = this.requireParticipant(bookingId, requestedByUserId);
    if (b.learnerId !== requestedByUserId) {
      throw new DomainError("FORBIDDEN", "예약한 학습자만 결제를 진행할 수 있습니다.");
    }
    if ((process.env.APP_ENV ?? "local") !== "local" || (process.env.PAYMENT_MODE ?? "fake") !== "fake") {
      throw new DomainError("CONDITION_NOT_MET", "모의 결제는 로컬 개발 환경(PAYMENT_MODE=fake)에서만 가능합니다.");
    }
    if (b.status === "confirmed") return b;
    // 방어 코드: 저장 데이터가 예상 밖 상태면 결제를 진행하지 않는다.
    if ((b.status as string) !== "pending_payment") {
      throw new DomainError("CONDITION_NOT_MET", "결제 대기 중인 예약만 결제할 수 있습니다.");
    }
    if (!this.billing.getObligationByBooking(bookingId)) {
      throw new DomainError("CONDITION_NOT_MET", "납부 정보를 확인할 수 없습니다.");
    }
    b.status = "confirmed";
    b.updatedAt = new Date().toISOString();
    this.billing.markAuthorized(bookingId);
    return b;
  }
}

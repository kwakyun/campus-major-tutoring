import { Inject, Injectable, Logger, Optional } from "@nestjs/common";
import { DomainError } from "../../common/errors";
import { BASE_TUTOR_FEE_BPS, evaluateTutorTier, type TutorTierSummary } from "../identity/tutor-tier.policy";
import { REVIEW_REPOSITORY, type ReviewRepositoryPort } from "../reviews/review.repository.port";
import type { ReviewsService } from "../reviews/reviews.service";
import { BILLING_REPOSITORY, BillingRepositoryPort } from "./billing.repository.port";
import {
  CreatePaymentObligationInput,
  PaymentMethod,
  PaymentObligationRecord,
  PaymentTransactionRecord,
  TutorSettlementItem,
  TutorSettlementSummary,
} from "./billing.types";
import { calculateTieredTuitionFees, calculateTuitionFees } from "./fee-calculator";
import { PAYMENT_GATEWAY, PaymentGatewayPort } from "./payment-gateway.port";

@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);

  constructor(
    @Inject(BILLING_REPOSITORY) private readonly repo: BillingRepositoryPort,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGatewayPort,
    @Optional()
    @Inject(REVIEW_REPOSITORY)
    private readonly reviewsOrRepo?:
      | ReviewRepositoryPort
      | Pick<ReviewsService, "getTutorReviewStats">,
  ) {}

  async getCapturedCountByTutor(tutorId: string): Promise<number> {
    const obligations = await this.repo.listObligationsByTutorId(tutorId);
    return obligations.filter((ob) => ob.status === "captured").length;
  }

  private async getTutorAverageRating(tutorId: string): Promise<number | null> {
    if (!this.reviewsOrRepo) return null;
    if ("getTutorReviewStats" in this.reviewsOrRepo) {
      return (await this.reviewsOrRepo.getTutorReviewStats(tutorId)).averageRating;
    }
    const items = await this.reviewsOrRepo.listByTutor(tutorId, false);
    if (items.length === 0) return null;
    const sum = items.reduce((acc, r) => acc + r.rating, 0);
    return Math.round((sum / items.length) * 10) / 10;
  }

  async getTutorTierSummary(tutorId: string): Promise<TutorTierSummary> {
    const [completedCount, averageRating] = await Promise.all([
      this.getCapturedCountByTutor(tutorId),
      this.getTutorAverageRating(tutorId),
    ]);
    return evaluateTutorTier({
      tutorId,
      completedCount,
      averageRating,
    });
  }

  /**
   * 예약 생성 시 원자적으로 호출되는 납부 의무 생성 인터페이스
   */
  async createPaymentObligation(
    input: CreatePaymentObligationInput,
  ): Promise<PaymentObligationRecord> {
    const tierSummary = await this.getTutorTierSummary(input.tutorId);
    const hasExplicitFeeBps = input.educatorFeeBps !== undefined;

    const fees = hasExplicitFeeBps
      ? calculateTuitionFees(
          input.agreedPriceAmount,
          input.depositAmount ?? 0,
          input.educatorFeeBps,
        )
      : calculateTieredTuitionFees(
          input.agreedPriceAmount,
          input.depositAmount ?? 0,
          tierSummary.baseFeeBps,
          tierSummary.discountBps,
        );

    const baseFeeBps = BASE_TUTOR_FEE_BPS;
    const effectiveFeeBps = fees.educatorFeeBps;
    const discountBps = hasExplicitFeeBps
      ? Math.max(0, baseFeeBps - effectiveFeeBps)
      : tierSummary.discountBps;

    const now = new Date().toISOString();
    const record: PaymentObligationRecord = {
      id: `obl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      bookingId: input.bookingId,
      learnerId: input.learnerId,
      tutorId: input.tutorId,
      totalAmount: fees.totalLearnerAmount,
      learnerFeeAmount: fees.learnerFeeAmount,
      educatorFeeBps: fees.educatorFeeBps,
      educatorFeeAmount: fees.educatorFeeAmount,
      tutorPayoutAmount: fees.tutorPayoutAmount,
      depositAmount: fees.depositAmount,
      tutorTier: tierSummary.tier,
      baseFeeBps,
      discountBps,
      effectiveFeeBps,
      status: "pending",
      createdAt: now,
      updatedAt: now,
    };

    await this.repo.saveObligation(record);
    this.logger.log(
      `[PaymentObligationCreated] Booking ${input.bookingId} (${tierSummary.tier}, ${effectiveFeeBps}bps) -> Total ₩${record.totalAmount} (Fee ₩${record.educatorFeeAmount}, Payout ₩${record.tutorPayoutAmount})`,
    );

    return record;
  }

  async getObligationByBooking(bookingId: string): Promise<PaymentObligationRecord | undefined> {
    return this.repo.findObligationByBookingId(bookingId);
  }

  async getLatestTransactionByBooking(
    bookingId: string,
  ): Promise<PaymentTransactionRecord | undefined> {
    return this.repo.findLatestTransactionByBookingId(bookingId);
  }

  /**
   * 에스크로 결제 승인 + 거래 원장 기록
   */
  async authorizeEscrow(input: {
    bookingId: string;
    learnerId: string;
    paymentMethod: PaymentMethod;
    idempotencyKey: string;
  }): Promise<{ obligation: PaymentObligationRecord; transaction: PaymentTransactionRecord }> {
    const ob = await this.repo.findObligationByBookingId(input.bookingId);
    if (!ob) {
      throw new DomainError("NOT_FOUND", "해당 예약의 납부 의무 정보를 찾을 수 없습니다.");
    }

    const existingTx = await this.repo.findTransactionByIdempotencyKey(
      input.bookingId,
      input.idempotencyKey,
    );
    if (existingTx) {
      return { obligation: ob, transaction: existingTx };
    }

    if (ob.status === "authorized" || ob.status === "captured") {
      const latest = await this.repo.findLatestTransactionByBookingId(input.bookingId);
      if (latest) {
        return { obligation: ob, transaction: latest };
      }
    }

    const authResult = await this.gateway.authorizeEscrow({
      bookingId: input.bookingId,
      learnerId: input.learnerId,
      amount: ob.totalAmount,
      paymentMethod: input.paymentMethod,
      idempotencyKey: input.idempotencyKey,
    });

    const tx: PaymentTransactionRecord = {
      id: authResult.transactionId,
      bookingId: input.bookingId,
      idempotencyKey: input.idempotencyKey,
      gatewayMode: authResult.gatewayMode,
      paymentMethod: input.paymentMethod,
      amount: ob.totalAmount,
      receiptNo: authResult.receiptNo,
      status: "authorized",
      createdAt: authResult.authorizedAt,
      updatedAt: authResult.authorizedAt,
    };

    await this.repo.saveTransaction(tx);

    ob.status = "authorized";
    ob.updatedAt = authResult.authorizedAt;
    await this.repo.saveObligation(ob);

    this.logger.log(
      `[EscrowAuthorized] Booking ${input.bookingId} -> ${tx.receiptNo} (${input.paymentMethod}, ₩${tx.amount})`,
    );

    return { obligation: ob, transaction: tx };
  }

  /**
   * 수업 완료 시 에스크로 정산 확정(captured)
   */
  async captureEscrow(bookingId: string): Promise<{
    obligation: PaymentObligationRecord;
    transaction?: PaymentTransactionRecord;
  }> {
    const ob = await this.repo.findObligationByBookingId(bookingId);
    if (!ob) {
      throw new DomainError("NOT_FOUND", "해당 예약의 납부 의무 정보를 찾을 수 없습니다.");
    }

    const latestTx = await this.repo.findLatestTransactionByBookingId(bookingId);
    if (ob.status === "captured") {
      return { obligation: ob, transaction: latestTx };
    }
    if (ob.status !== "authorized") {
      throw new DomainError(
        "CONDITION_NOT_MET",
        "에스크로 승인(authorized) 상태의 결제만 정산 확정할 수 있습니다.",
      );
    }

    const captureResult = await this.gateway.captureEscrow({
      bookingId,
      transactionId: latestTx?.id,
      amount: ob.totalAmount,
    });

    ob.status = "captured";
    ob.updatedAt = captureResult.capturedAt;
    await this.repo.saveObligation(ob);

    if (latestTx) {
      latestTx.status = "captured";
      latestTx.updatedAt = captureResult.capturedAt;
      await this.repo.saveTransaction(latestTx);
    }

    this.logger.log(
      `[EscrowCaptured] Booking ${bookingId} -> Payout ₩${ob.tutorPayoutAmount} (Platform Fee ₩${ob.educatorFeeAmount})`,
    );

    return { obligation: ob, transaction: latestTx };
  }

  /**
   * 예약 취소 시 미결제는 cancelled, 기결제는 refundEscrow -> refunded 처리
   */
  async refundEscrow(
    bookingId: string,
    reason?: string,
  ): Promise<{ obligation?: PaymentObligationRecord; transaction?: PaymentTransactionRecord }> {
    const ob = await this.repo.findObligationByBookingId(bookingId);
    if (!ob) return {};

    const latestTx = await this.repo.findLatestTransactionByBookingId(bookingId);
    const now = new Date().toISOString();

    if (ob.status === "pending") {
      ob.status = "cancelled";
      ob.updatedAt = now;
      await this.repo.saveObligation(ob);
      return { obligation: ob, transaction: latestTx };
    }

    if (ob.status === "refunded" || ob.status === "cancelled") {
      return { obligation: ob, transaction: latestTx };
    }

    const refundResult = await this.gateway.refundEscrow({
      bookingId,
      transactionId: latestTx?.id,
      amount: ob.totalAmount,
      reason,
    });

    ob.status = "refunded";
    ob.updatedAt = refundResult.refundedAt;
    await this.repo.saveObligation(ob);

    if (latestTx) {
      latestTx.status = "refunded";
      latestTx.updatedAt = refundResult.refundedAt;
      await this.repo.saveTransaction(latestTx);
    }

    this.logger.log(`[EscrowRefunded] Booking ${bookingId} -> Amount ₩${ob.totalAmount}`);
    return { obligation: ob, transaction: latestTx };
  }

  /**
   * 학습자 노쇼·운영 분쟁 부분 환불: 지정된 환불액만 학습자에게 환불하고
   * 나머지 금액(보증금 비율 보상 등)은 튜터 보상으로 귀속(중복 몰수 0).
   */
  async partialRefundEscrow(
    bookingId: string,
    refundAmount: number,
    reason?: string,
  ): Promise<{
    obligation?: PaymentObligationRecord;
    transaction?: PaymentTransactionRecord;
    refundedAmount: number;
    tutorCompensationAmount: number;
  }> {
    const ob = await this.repo.findObligationByBookingId(bookingId);
    if (!ob) {
      return { refundedAmount: 0, tutorCompensationAmount: 0 };
    }

    if (!Number.isFinite(refundAmount) || refundAmount < 0 || refundAmount > ob.totalAmount) {
      throw new DomainError(
        "VALIDATION_ERROR",
        "부분 환불 금액은 0원 이상 총 결제 금액 이하여야 합니다.",
      );
    }

    const latestTx = await this.repo.findLatestTransactionByBookingId(bookingId);
    const safeRefund = Math.floor(refundAmount);
    const tutorCompensationAmount = ob.totalAmount - safeRefund;
    const now = new Date().toISOString();

    if (ob.status === "pending") {
      ob.status = "cancelled";
      ob.updatedAt = now;
      await this.repo.saveObligation(ob);
      return {
        obligation: ob,
        transaction: latestTx,
        refundedAmount: 0,
        tutorCompensationAmount: 0,
      };
    }

    if (ob.status === "refunded" || ob.status === "cancelled") {
      return {
        obligation: ob,
        transaction: latestTx,
        refundedAmount: safeRefund,
        tutorCompensationAmount,
      };
    }

    const refundResult = await this.gateway.refundEscrow({
      bookingId,
      transactionId: latestTx?.id,
      amount: safeRefund,
      reason,
    });

    ob.status = "refunded";
    ob.tutorPayoutAmount = tutorCompensationAmount;
    ob.updatedAt = refundResult.refundedAt;
    await this.repo.saveObligation(ob);

    if (latestTx) {
      latestTx.status = "refunded";
      latestTx.updatedAt = refundResult.refundedAt;
      await this.repo.saveTransaction(latestTx);
    }

    this.logger.log(
      `[EscrowPartialRefunded] Booking ${bookingId} -> Refund ₩${safeRefund}, TutorComp ₩${tutorCompensationAmount}`,
    );
    return {
      obligation: ob,
      transaction: latestTx,
      refundedAmount: safeRefund,
      tutorCompensationAmount,
    };
  }

  /**
   * 튜터 정산 원장 요약 조회 (GET /tutor/settlements)
   */
  async getTutorSettlements(tutorId: string): Promise<TutorSettlementSummary> {
    const [obligations, tierSummary] = await Promise.all([
      this.repo.listObligationsByTutorId(tutorId),
      this.getTutorTierSummary(tutorId),
    ]);
    let pendingAmount = 0;
    let authorizedEscrowAmount = 0;
    let capturedPayoutAmount = 0;
    let totalPlatformFeeAmount = 0;

    const items: TutorSettlementItem[] = await Promise.all(
      obligations.map(async (ob) => {
        const tx = await this.repo.findLatestTransactionByBookingId(ob.bookingId);
        if (ob.status === "pending") {
          pendingAmount += ob.tutorPayoutAmount;
        } else if (ob.status === "authorized") {
          authorizedEscrowAmount += ob.tutorPayoutAmount;
        } else if (ob.status === "captured") {
          capturedPayoutAmount += ob.tutorPayoutAmount;
          totalPlatformFeeAmount += ob.educatorFeeAmount;
        }

        const itemBaseFeeBps = ob.baseFeeBps ?? BASE_TUTOR_FEE_BPS;
        const itemEffectiveFeeBps = ob.effectiveFeeBps ?? ob.educatorFeeBps;
        const itemDiscountBps =
          ob.discountBps ?? Math.max(0, itemBaseFeeBps - itemEffectiveFeeBps);

        return {
          obligationId: ob.id,
          bookingId: ob.bookingId,
          learnerId: ob.learnerId,
          totalAmount: ob.totalAmount,
          educatorFeeBps: ob.educatorFeeBps,
          educatorFeeAmount: ob.educatorFeeAmount,
          tutorPayoutAmount: ob.tutorPayoutAmount,
          tutorTier: ob.tutorTier ?? tierSummary.tier,
          baseFeeBps: itemBaseFeeBps,
          discountBps: itemDiscountBps,
          effectiveFeeBps: itemEffectiveFeeBps,
          status: ob.status,
          receiptNo: tx?.receiptNo,
          paymentMethod: tx?.paymentMethod,
          createdAt: ob.createdAt,
          updatedAt: ob.updatedAt,
        };
      }),
    );

    return {
      tutorId,
      tier: tierSummary.tier,
      tierLabel: tierSummary.tierLabel,
      baseFeeBps: tierSummary.baseFeeBps,
      discountBps: tierSummary.discountBps,
      effectiveFeeBps: tierSummary.effectiveFeeBps,
      feeRateBps: tierSummary.effectiveFeeBps,
      completedCount: tierSummary.completedCount,
      averageRating: tierSummary.averageRating,
      nextTier: tierSummary.nextTier,
      pendingAmount,
      authorizedEscrowAmount,
      capturedPayoutAmount,
      totalPlatformFeeAmount,
      totalCount: items.length,
      items,
    };
  }

  async markAuthorized(bookingId: string): Promise<PaymentObligationRecord | undefined> {
    const ob = await this.repo.findObligationByBookingId(bookingId);
    if (!ob) return undefined;
    ob.status = "authorized";
    ob.updatedAt = new Date().toISOString();
    await this.repo.saveObligation(ob);
    return ob;
  }

  async markCaptured(bookingId: string): Promise<PaymentObligationRecord | undefined> {
    const ob = await this.repo.findObligationByBookingId(bookingId);
    if (!ob) return undefined;
    ob.status = "captured";
    ob.updatedAt = new Date().toISOString();
    await this.repo.saveObligation(ob);
    return ob;
  }
}

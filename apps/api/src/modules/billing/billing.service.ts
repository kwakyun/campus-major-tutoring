import { Inject, Injectable, Logger } from "@nestjs/common";
import { DomainError } from "../../common/errors";
import { BILLING_REPOSITORY, BillingRepositoryPort } from "./billing.repository.port";
import {
  CreatePaymentObligationInput,
  PaymentMethod,
  PaymentObligationRecord,
  PaymentTransactionRecord,
  TutorSettlementItem,
  TutorSettlementSummary,
} from "./billing.types";
import { calculateTuitionFees } from "./fee-calculator";
import { PAYMENT_GATEWAY, PaymentGatewayPort } from "./payment-gateway.port";

@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);

  constructor(
    @Inject(BILLING_REPOSITORY) private readonly repo: BillingRepositoryPort,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGatewayPort,
  ) {}

  /**
   * 예약 생성 시 원자적으로 호출되는 납부 의무 생성 인터페이스
   */
  createPaymentObligation(input: CreatePaymentObligationInput): PaymentObligationRecord {
    const fees = calculateTuitionFees(
      input.agreedPriceAmount,
      input.depositAmount ?? 0,
      input.educatorFeeBps ?? 1500,
    );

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
      status: "pending",
      createdAt: now,
      updatedAt: now,
    };

    this.repo.saveObligation(record);
    this.logger.log(
      `[PaymentObligationCreated] Booking ${input.bookingId} -> Total ₩${record.totalAmount} (Fee ₩${record.educatorFeeAmount}, Payout ₩${record.tutorPayoutAmount})`,
    );

    return record;
  }

  getObligationByBooking(bookingId: string): PaymentObligationRecord | undefined {
    return this.repo.findObligationByBookingId(bookingId);
  }

  getLatestTransactionByBooking(bookingId: string): PaymentTransactionRecord | undefined {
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
    const ob = this.repo.findObligationByBookingId(input.bookingId);
    if (!ob) {
      throw new DomainError("NOT_FOUND", "해당 예약의 납부 의무 정보를 찾을 수 없습니다.");
    }

    const existingTx = this.repo.findTransactionByIdempotencyKey(
      input.bookingId,
      input.idempotencyKey,
    );
    if (existingTx) {
      return { obligation: ob, transaction: existingTx };
    }

    if (ob.status === "authorized" || ob.status === "captured") {
      const latest = this.repo.findLatestTransactionByBookingId(input.bookingId);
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

    this.repo.saveTransaction(tx);

    ob.status = "authorized";
    ob.updatedAt = authResult.authorizedAt;
    this.repo.saveObligation(ob);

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
    const ob = this.repo.findObligationByBookingId(bookingId);
    if (!ob) {
      throw new DomainError("NOT_FOUND", "해당 예약의 납부 의무 정보를 찾을 수 없습니다.");
    }

    const latestTx = this.repo.findLatestTransactionByBookingId(bookingId);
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
    this.repo.saveObligation(ob);

    if (latestTx) {
      latestTx.status = "captured";
      latestTx.updatedAt = captureResult.capturedAt;
      this.repo.saveTransaction(latestTx);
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
    const ob = this.repo.findObligationByBookingId(bookingId);
    if (!ob) return {};

    const latestTx = this.repo.findLatestTransactionByBookingId(bookingId);
    const now = new Date().toISOString();

    if (ob.status === "pending") {
      ob.status = "cancelled";
      ob.updatedAt = now;
      this.repo.saveObligation(ob);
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
    this.repo.saveObligation(ob);

    if (latestTx) {
      latestTx.status = "refunded";
      latestTx.updatedAt = refundResult.refundedAt;
      this.repo.saveTransaction(latestTx);
    }

    this.logger.log(`[EscrowRefunded] Booking ${bookingId} -> Amount ₩${ob.totalAmount}`);
    return { obligation: ob, transaction: latestTx };
  }

  /**
   * 튜터 정산 원장 요약 조회 (GET /tutor/settlements)
   */
  getTutorSettlements(tutorId: string): TutorSettlementSummary {
    const obligations = this.repo.listObligationsByTutorId(tutorId);
    let pendingAmount = 0;
    let authorizedEscrowAmount = 0;
    let capturedPayoutAmount = 0;
    let totalPlatformFeeAmount = 0;

    const items: TutorSettlementItem[] = obligations.map((ob) => {
      const tx = this.repo.findLatestTransactionByBookingId(ob.bookingId);
      if (ob.status === "pending") {
        pendingAmount += ob.tutorPayoutAmount;
      } else if (ob.status === "authorized") {
        authorizedEscrowAmount += ob.tutorPayoutAmount;
      } else if (ob.status === "captured") {
        capturedPayoutAmount += ob.tutorPayoutAmount;
        totalPlatformFeeAmount += ob.educatorFeeAmount;
      }

      return {
        obligationId: ob.id,
        bookingId: ob.bookingId,
        learnerId: ob.learnerId,
        totalAmount: ob.totalAmount,
        educatorFeeBps: ob.educatorFeeBps,
        educatorFeeAmount: ob.educatorFeeAmount,
        tutorPayoutAmount: ob.tutorPayoutAmount,
        status: ob.status,
        receiptNo: tx?.receiptNo,
        paymentMethod: tx?.paymentMethod,
        createdAt: ob.createdAt,
        updatedAt: ob.updatedAt,
      };
    });

    return {
      tutorId,
      feeRateBps: 1500,
      pendingAmount,
      authorizedEscrowAmount,
      capturedPayoutAmount,
      totalPlatformFeeAmount,
      totalCount: items.length,
      items,
    };
  }

  markAuthorized(bookingId: string): PaymentObligationRecord | undefined {
    const ob = this.repo.findObligationByBookingId(bookingId);
    if (!ob) return undefined;
    ob.status = "authorized";
    ob.updatedAt = new Date().toISOString();
    this.repo.saveObligation(ob);
    return ob;
  }

  markCaptured(bookingId: string): PaymentObligationRecord | undefined {
    const ob = this.repo.findObligationByBookingId(bookingId);
    if (!ob) return undefined;
    ob.status = "captured";
    ob.updatedAt = new Date().toISOString();
    this.repo.saveObligation(ob);
    return ob;
  }
}

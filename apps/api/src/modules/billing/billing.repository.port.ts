import { PaymentObligationRecord, PaymentTransactionRecord } from "./billing.types";

export const BILLING_REPOSITORY = Symbol("BILLING_REPOSITORY");

/**
 * 결제 의무(payment_obligations) 및 결제 거래 이력(payment_transactions) 저장소 포트.
 */
export interface BillingRepositoryPort {
  saveObligation(obligation: PaymentObligationRecord): Promise<void>;
  findObligationByBookingId(bookingId: string): Promise<PaymentObligationRecord | undefined>;
  listObligationsByTutorId(tutorId: string): Promise<PaymentObligationRecord[]>;

  saveTransaction(tx: PaymentTransactionRecord): Promise<void>;
  findLatestTransactionByBookingId(bookingId: string): Promise<PaymentTransactionRecord | undefined>;
  findTransactionByIdempotencyKey(
    bookingId: string,
    idempotencyKey: string,
  ): Promise<PaymentTransactionRecord | undefined>;
  listTransactionsByBookingId(bookingId: string): Promise<PaymentTransactionRecord[]>;
}

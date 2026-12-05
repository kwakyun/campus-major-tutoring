import { PaymentObligationRecord, PaymentTransactionRecord } from "./billing.types";

export const BILLING_REPOSITORY = Symbol("BILLING_REPOSITORY");

/**
 * 결제 의무(payment_obligations) 및 결제 거래 이력(payment_transactions) 저장소 포트.
 */
export interface BillingRepositoryPort {
  saveObligation(obligation: PaymentObligationRecord): void;
  findObligationByBookingId(bookingId: string): PaymentObligationRecord | undefined;
  listObligationsByTutorId(tutorId: string): PaymentObligationRecord[];

  saveTransaction(tx: PaymentTransactionRecord): void;
  findLatestTransactionByBookingId(bookingId: string): PaymentTransactionRecord | undefined;
  findTransactionByIdempotencyKey(
    bookingId: string,
    idempotencyKey: string,
  ): PaymentTransactionRecord | undefined;
  listTransactionsByBookingId(bookingId: string): PaymentTransactionRecord[];
}

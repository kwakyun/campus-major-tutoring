import { Injectable } from "@nestjs/common";
import { ResettableForTest } from "../../common/resettable";
import { BillingRepositoryPort } from "./billing.repository.port";
import { PaymentObligationRecord, PaymentTransactionRecord } from "./billing.types";

@Injectable()
export class InMemoryBillingRepository implements BillingRepositoryPort, ResettableForTest {
  private obligations = new Map<string, PaymentObligationRecord>();
  private transactions: PaymentTransactionRecord[] = [];

  resetForTest(): void {
    this.obligations.clear();
    this.transactions = [];
  }

  saveObligation(obligation: PaymentObligationRecord): void {
    this.obligations.set(obligation.bookingId, obligation);
  }

  findObligationByBookingId(bookingId: string): PaymentObligationRecord | undefined {
    return this.obligations.get(bookingId);
  }

  listObligationsByTutorId(tutorId: string): PaymentObligationRecord[] {
    return [...this.obligations.values()]
      .filter((o) => o.tutorId === tutorId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  saveTransaction(tx: PaymentTransactionRecord): void {
    const idx = this.transactions.findIndex((item) => item.id === tx.id);
    if (idx >= 0) {
      this.transactions[idx] = tx;
    } else {
      this.transactions.push(tx);
    }
  }

  findLatestTransactionByBookingId(bookingId: string): PaymentTransactionRecord | undefined {
    for (let i = this.transactions.length - 1; i >= 0; i -= 1) {
      if (this.transactions[i].bookingId === bookingId) {
        return this.transactions[i];
      }
    }
    return undefined;
  }

  findTransactionByIdempotencyKey(
    bookingId: string,
    idempotencyKey: string,
  ): PaymentTransactionRecord | undefined {
    return this.transactions.find(
      (tx) => tx.bookingId === bookingId && tx.idempotencyKey === idempotencyKey,
    );
  }

  listTransactionsByBookingId(bookingId: string): PaymentTransactionRecord[] {
    return this.transactions.filter((tx) => tx.bookingId === bookingId);
  }
}

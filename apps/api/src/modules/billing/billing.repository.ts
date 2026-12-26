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

  async saveObligation(obligation: PaymentObligationRecord): Promise<void> {
    this.obligations.set(obligation.bookingId, obligation);
  }

  async findObligationByBookingId(bookingId: string): Promise<PaymentObligationRecord | undefined> {
    return this.obligations.get(bookingId);
  }

  async listObligationsByTutorId(tutorId: string): Promise<PaymentObligationRecord[]> {
    return [...this.obligations.values()]
      .filter((o) => o.tutorId === tutorId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  async saveTransaction(tx: PaymentTransactionRecord): Promise<void> {
    const idx = this.transactions.findIndex((item) => item.id === tx.id);
    if (idx >= 0) {
      this.transactions[idx] = tx;
    } else {
      this.transactions.push(tx);
    }
  }

  async findLatestTransactionByBookingId(
    bookingId: string,
  ): Promise<PaymentTransactionRecord | undefined> {
    for (let i = this.transactions.length - 1; i >= 0; i -= 1) {
      if (this.transactions[i].bookingId === bookingId) {
        return this.transactions[i];
      }
    }
    return undefined;
  }

  async findTransactionByIdempotencyKey(
    bookingId: string,
    idempotencyKey: string,
  ): Promise<PaymentTransactionRecord | undefined> {
    return this.transactions.find(
      (tx) => tx.bookingId === bookingId && tx.idempotencyKey === idempotencyKey,
    );
  }

  async listTransactionsByBookingId(bookingId: string): Promise<PaymentTransactionRecord[]> {
    return this.transactions.filter((tx) => tx.bookingId === bookingId);
  }
}

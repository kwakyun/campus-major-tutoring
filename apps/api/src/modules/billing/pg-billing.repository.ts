import { Injectable, OnModuleInit } from "@nestjs/common";
import { toIsoString, toPgUuid } from "../../common/persistence/pg-id.util";
import { flushPgWrites } from "../../common/persistence/pg-write-queue";
import { PgPoolService } from "../../common/persistence/postgres";
import type { ResettableForTest } from "../../common/resettable";
import type { BillingRepositoryPort } from "./billing.repository.port";
import type {
  ObligationStatus,
  PaymentMethod,
  PaymentObligationRecord,
  PaymentTransactionRecord,
  PaymentTransactionStatus,
  TutorTier,
} from "./billing.types";

type PgObligationStatus = "PENDING" | "FULFILLED" | "EXPIRED" | "REFUND_PENDING" | "REFUNDED";

type ObligationRow = {
  id: string;
  external_id: string | null;
  booking_id: string;
  booking_external_id: string | null;
  payer_id: string;
  tutor_id: string | null;
  amount: string | number;
  learner_fee_amount: string | number;
  educator_fee_bps: number;
  educator_fee_amount: string | number;
  tutor_payout_amount: string | number;
  deposit_amount: string | number;
  tutor_tier: TutorTier | null;
  base_fee_bps: number;
  discount_bps: number;
  effective_fee_bps: number;
  domain_status: ObligationStatus;
  created_at: Date | string;
  updated_at: Date | string;
}

type TransactionRow = {
  id: string;
  external_id: string | null;
  booking_id: string;
  booking_external_id: string | null;
  idempotency_key: string;
  gateway_mode: string;
  payment_method: PaymentMethod;
  amount: string | number;
  receipt_no: string;
  status: PaymentTransactionStatus;
  created_at: Date | string;
  updated_at: Date | string;
}

function toPgObligationStatus(status: ObligationStatus): PgObligationStatus {
  switch (status) {
    case "captured":
      return "FULFILLED";
    case "refunded":
      return "REFUNDED";
    case "cancelled":
      return "EXPIRED";
    case "authorized":
    case "pending":
    default:
      return "PENDING";
  }
}

function rowToObligation(row: ObligationRow): PaymentObligationRecord {
  return {
    id: row.external_id ?? row.id,
    bookingId: row.booking_external_id ?? row.booking_id,
    learnerId: row.payer_id,
    tutorId: row.tutor_id ?? "",
    totalAmount: Number(row.amount),
    learnerFeeAmount: Number(row.learner_fee_amount),
    educatorFeeBps: row.educator_fee_bps,
    educatorFeeAmount: Number(row.educator_fee_amount),
    tutorPayoutAmount: Number(row.tutor_payout_amount),
    depositAmount: Number(row.deposit_amount),
    ...(row.tutor_tier ? { tutorTier: row.tutor_tier } : {}),
    baseFeeBps: row.base_fee_bps,
    discountBps: row.discount_bps,
    effectiveFeeBps: row.effective_fee_bps,
    status: row.domain_status,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };
}

function rowToTransaction(row: TransactionRow): PaymentTransactionRecord {
  return {
    id: row.external_id ?? row.id,
    bookingId: row.booking_external_id ?? row.booking_id,
    idempotencyKey: row.idempotency_key,
    gatewayMode: row.gateway_mode,
    paymentMethod: row.payment_method,
    amount: Number(row.amount),
    receiptNo: row.receipt_no,
    status: row.status,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };
}

/**
 * 결제 의무(payment_obligations) · 결제 원장(payment_transactions) · 정산(settlements) PostgreSQL 어댑터.
 * effectiveFeeBps 스냅샷과 V3 등급 감면(1500/1300/1000/500)을 그대로 영속화한다.
 */
@Injectable()
export class PgBillingRepository
  implements BillingRepositoryPort, OnModuleInit, ResettableForTest
{
  private readonly obligations = new Map<string, PaymentObligationRecord>();
  private transactions: PaymentTransactionRecord[] = [];

  constructor(private readonly pool: PgPoolService) {}

  async onModuleInit(): Promise<void> {
    if (this.pool.isEnabled()) {
      await this.hydrate();
    }
  }

  async hydrate(): Promise<void> {
    if (!this.pool.isEnabled()) return;
    const [oblRes, txRes] = await Promise.all([
      this.pool.query<ObligationRow>(
        `SELECT id, external_id, booking_id, booking_external_id, payer_id, tutor_id,
                amount, learner_fee_amount, educator_fee_bps, educator_fee_amount,
                tutor_payout_amount, deposit_amount, tutor_tier, base_fee_bps,
                discount_bps, effective_fee_bps, domain_status, created_at, updated_at
           FROM payment_obligations
          WHERE purpose = 'tuition'::payment_purpose
          ORDER BY created_at ASC`,
      ),
      this.pool.query<TransactionRow>(
        `SELECT id, external_id, booking_id, booking_external_id, idempotency_key,
                gateway_mode, payment_method, amount, receipt_no, status, created_at, updated_at
           FROM payment_transactions
          ORDER BY created_at ASC`,
      ),
    ]);

    this.obligations.clear();
    for (const row of oblRes.rows) {
      const rec = rowToObligation(row);
      this.obligations.set(rec.bookingId, rec);
    }
    this.transactions = txRes.rows.map(rowToTransaction);
  }

  async waitForPendingWrites(): Promise<void> {
    await flushPgWrites(this.pool);
  }

  async flush(): Promise<void> {
    await this.waitForPendingWrites();
  }

  resetForTest(): void {
    this.obligations.clear();
    this.transactions = [];
  }

  async saveObligation(obligation: PaymentObligationRecord): Promise<void> {
    const snapshot = { ...obligation };
    if (this.pool.isEnabled()) {
      await this.persistSaveObligation(snapshot);
    }
    this.obligations.set(snapshot.bookingId, snapshot);
  }

  async findObligationByBookingId(bookingId: string): Promise<PaymentObligationRecord | undefined> {
    if (!this.pool.isEnabled()) {
      return this.obligations.get(bookingId);
    }
    const { rows } = await this.pool.query<ObligationRow>(
      `SELECT id, external_id, booking_id, booking_external_id, payer_id, tutor_id,
              amount, learner_fee_amount, educator_fee_bps, educator_fee_amount,
              tutor_payout_amount, deposit_amount, tutor_tier, base_fee_bps,
              discount_bps, effective_fee_bps, domain_status, created_at, updated_at
         FROM payment_obligations
        WHERE (booking_id = $1 OR booking_external_id = $2)
          AND purpose = 'tuition'::payment_purpose
        LIMIT 1`,
      [toPgUuid(bookingId), bookingId],
    );
    const row = rows[0];
    if (!row) return undefined;
    const rec = rowToObligation(row);
    this.obligations.set(rec.bookingId, rec);
    return rec;
  }

  async listObligationsByTutorId(tutorId: string): Promise<PaymentObligationRecord[]> {
    if (!this.pool.isEnabled()) {
      return [...this.obligations.values()]
        .filter((o) => o.tutorId === tutorId)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }
    const { rows } = await this.pool.query<ObligationRow>(
      `SELECT id, external_id, booking_id, booking_external_id, payer_id, tutor_id,
              amount, learner_fee_amount, educator_fee_bps, educator_fee_amount,
              tutor_payout_amount, deposit_amount, tutor_tier, base_fee_bps,
              discount_bps, effective_fee_bps, domain_status, created_at, updated_at
         FROM payment_obligations
        WHERE tutor_id = $1 AND purpose = 'tuition'::payment_purpose
        ORDER BY created_at DESC`,
      [toPgUuid(tutorId)],
    );
    return rows.map(rowToObligation);
  }

  async saveTransaction(tx: PaymentTransactionRecord): Promise<void> {
    const snapshot = { ...tx };
    if (this.pool.isEnabled()) {
      await this.persistSaveTransaction(snapshot);
    }
    const idx = this.transactions.findIndex((item) => item.id === snapshot.id);
    if (idx >= 0) {
      this.transactions[idx] = snapshot;
    } else {
      this.transactions.push(snapshot);
    }
  }

  async findLatestTransactionByBookingId(
    bookingId: string,
  ): Promise<PaymentTransactionRecord | undefined> {
    if (!this.pool.isEnabled()) {
      for (let i = this.transactions.length - 1; i >= 0; i -= 1) {
        if (this.transactions[i].bookingId === bookingId) {
          return this.transactions[i];
        }
      }
      return undefined;
    }
    const { rows } = await this.pool.query<TransactionRow>(
      `SELECT id, external_id, booking_id, booking_external_id, idempotency_key,
              gateway_mode, payment_method, amount, receipt_no, status, created_at, updated_at
         FROM payment_transactions
        WHERE booking_id = $1 OR booking_external_id = $2
        ORDER BY created_at DESC
        LIMIT 1`,
      [toPgUuid(bookingId), bookingId],
    );
    return rows[0] ? rowToTransaction(rows[0]) : undefined;
  }

  async findTransactionByIdempotencyKey(
    bookingId: string,
    idempotencyKey: string,
  ): Promise<PaymentTransactionRecord | undefined> {
    if (!this.pool.isEnabled()) {
      return this.transactions.find(
        (tx) => tx.bookingId === bookingId && tx.idempotencyKey === idempotencyKey,
      );
    }
    const { rows } = await this.pool.query<TransactionRow>(
      `SELECT id, external_id, booking_id, booking_external_id, idempotency_key,
              gateway_mode, payment_method, amount, receipt_no, status, created_at, updated_at
         FROM payment_transactions
        WHERE (booking_id = $1 OR booking_external_id = $2)
          AND idempotency_key = $3
        LIMIT 1`,
      [toPgUuid(bookingId), bookingId, idempotencyKey],
    );
    return rows[0] ? rowToTransaction(rows[0]) : undefined;
  }

  async listTransactionsByBookingId(bookingId: string): Promise<PaymentTransactionRecord[]> {
    if (!this.pool.isEnabled()) {
      return this.transactions.filter((tx) => tx.bookingId === bookingId);
    }
    const { rows } = await this.pool.query<TransactionRow>(
      `SELECT id, external_id, booking_id, booking_external_id, idempotency_key,
              gateway_mode, payment_method, amount, receipt_no, status, created_at, updated_at
         FROM payment_transactions
        WHERE booking_id = $1 OR booking_external_id = $2
        ORDER BY created_at ASC`,
      [toPgUuid(bookingId), bookingId],
    );
    return rows.map(rowToTransaction);
  }

  private async persistSaveObligation(obligation: PaymentObligationRecord): Promise<void> {
    const pgBookingId = toPgUuid(obligation.bookingId);
    const pgTutorId = toPgUuid(obligation.tutorId);
    const baseFeeBps = obligation.baseFeeBps ?? 1500;
    const effectiveFeeBps = obligation.effectiveFeeBps ?? obligation.educatorFeeBps;
    const discountBps = obligation.discountBps ?? Math.max(0, baseFeeBps - effectiveFeeBps);

    await this.pool.withTransaction(async () => {
      await this.pool.query(
        `INSERT INTO payment_obligations (
           id, external_id, booking_id, booking_external_id, payer_id, tutor_id,
           purpose, amount, currency, status,
           learner_fee_amount, educator_fee_bps, educator_fee_amount,
           tutor_payout_amount, deposit_amount, tutor_tier,
           base_fee_bps, discount_bps, effective_fee_bps, domain_status,
           created_at, updated_at
         ) VALUES (
           $1, $2, $3, $4, $5, $6,
           'tuition'::payment_purpose, $7, 'KRW', $8::payment_obligation_status,
           $9, $10, $11,
           $12, $13, $14,
           $15, $16, $17, $18,
           $19, $20
         )
         ON CONFLICT (booking_id, purpose)
         DO UPDATE SET
           status = EXCLUDED.status,
           domain_status = EXCLUDED.domain_status,
           updated_at = EXCLUDED.updated_at`,
        [
          toPgUuid(obligation.id),
          obligation.id,
          pgBookingId,
          obligation.bookingId,
          toPgUuid(obligation.learnerId),
          pgTutorId,
          obligation.totalAmount,
          toPgObligationStatus(obligation.status),
          obligation.learnerFeeAmount,
          obligation.educatorFeeBps,
          obligation.educatorFeeAmount,
          obligation.tutorPayoutAmount,
          obligation.depositAmount,
          obligation.tutorTier ?? null,
          baseFeeBps,
          discountBps,
          effectiveFeeBps,
          obligation.status,
          obligation.createdAt,
          obligation.updatedAt,
        ],
      );

      if (obligation.status === "captured") {
        const tuitionAmount = obligation.educatorFeeAmount + obligation.tutorPayoutAmount;
        await this.pool.query(
          `INSERT INTO settlements (
             booking_id, tutor_id, tuition_amount, fee_amount, payable_amount, currency, status, created_at
           ) VALUES ($1, $2, $3, $4, $5, 'KRW', 'RELEASED'::settlement_status, $6)
           ON CONFLICT (booking_id)
           DO UPDATE SET status = 'RELEASED'::settlement_status`,
          [
            pgBookingId,
            pgTutorId,
            tuitionAmount,
            obligation.educatorFeeAmount,
            obligation.tutorPayoutAmount,
            obligation.updatedAt,
          ],
        );
      }
    });
  }

  private async persistSaveTransaction(tx: PaymentTransactionRecord): Promise<void> {
    await this.pool.query(
      `INSERT INTO payment_transactions (
         id, external_id, booking_id, booking_external_id, idempotency_key,
         gateway_mode, payment_method, amount, receipt_no, status, created_at, updated_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       ON CONFLICT (idempotency_key)
       DO UPDATE SET
         status = EXCLUDED.status,
         updated_at = EXCLUDED.updated_at`,
      [
        toPgUuid(tx.id),
        tx.id,
        toPgUuid(tx.bookingId),
        tx.bookingId,
        tx.idempotencyKey,
        tx.gatewayMode,
        tx.paymentMethod,
        tx.amount,
        tx.receiptNo,
        tx.status,
        tx.createdAt,
        tx.updatedAt,
      ],
    );
  }

  async saveObligationAsync(obligation: PaymentObligationRecord): Promise<PaymentObligationRecord> {
    await this.saveObligation(obligation);
    return { ...obligation };
  }

  async findObligationByBookingIdAsync(
    bookingId: string,
  ): Promise<PaymentObligationRecord | undefined> {
    return this.findObligationByBookingId(bookingId);
  }

  /**
   * 네이티브 async PG 결제 원장 멱등 저장.
   * 동일 idempotency_key로 동시 요청이 들어와도 DB UNIQUE 제약으로 1건만 생성하고
   * 나머지 요청에는 최초 생성된 동일 거래 레코드를 반환한다.
   */
  async saveTransactionIdempotentAsync(
    tx: PaymentTransactionRecord,
  ): Promise<{ inserted: boolean; transaction: PaymentTransactionRecord }> {
    return this.pool.withTransaction(async () => {
      const insertedRes = await this.pool.query<TransactionRow>(
        `INSERT INTO payment_transactions (
           id, external_id, booking_id, booking_external_id, idempotency_key,
           gateway_mode, payment_method, amount, receipt_no, status, created_at, updated_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         ON CONFLICT (idempotency_key) DO NOTHING
         RETURNING id, external_id, booking_id, booking_external_id, idempotency_key,
                   gateway_mode, payment_method, amount, receipt_no, status, created_at, updated_at`,
        [
          toPgUuid(tx.id),
          tx.id,
          toPgUuid(tx.bookingId),
          tx.bookingId,
          tx.idempotencyKey,
          tx.gatewayMode,
          tx.paymentMethod,
          tx.amount,
          tx.receiptNo,
          tx.status,
          tx.createdAt,
          tx.updatedAt,
        ],
      );

      if (insertedRes.rows[0]) {
        const created = rowToTransaction(insertedRes.rows[0]);
        this.transactions.push(created);
        return { inserted: true, transaction: created };
      }

      const existingRes = await this.pool.query<TransactionRow>(
        `SELECT id, external_id, booking_id, booking_external_id, idempotency_key,
                gateway_mode, payment_method, amount, receipt_no, status, created_at, updated_at
           FROM payment_transactions
          WHERE idempotency_key = $1
          LIMIT 1`,
        [tx.idempotencyKey],
      );
      const existing = rowToTransaction(existingRes.rows[0]);
      return { inserted: false, transaction: existing };
    });
  }

  async listTransactionsByBookingIdAsync(
    bookingId: string,
  ): Promise<PaymentTransactionRecord[]> {
    return this.listTransactionsByBookingId(bookingId);
  }
}

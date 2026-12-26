import { Injectable, OnModuleInit } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { isUuid, toIsoOrNull, toPgUuid } from "../../common/persistence/pg-id.util";
import { enqueuePgWrite, flushPgWrites } from "../../common/persistence/pg-write-queue";
import { PgPoolService } from "../../common/persistence/postgres";
import type { ResettableForTest } from "../../common/resettable";
import type {
  SubscriptionRecord,
  SubscriptionRepositoryPort,
  TutorPlanCode,
  TutorSubscriptionStatus,
} from "./subscription.repository.port";

type SubscriptionRow = {
  user_id: string;
  plan_code: TutorPlanCode;
  status: TutorSubscriptionStatus;
  monthly_price_krw: string | number;
  current_period_start: Date | string | null;
  current_period_end: Date | string | null;
  receipt_no: string | null;
}

function rowToRecord(row: SubscriptionRow): SubscriptionRecord {
  return {
    tutorId: row.user_id,
    planCode: row.plan_code,
    status: row.status,
    monthlyPriceKrw: Number(row.monthly_price_krw),
    currentPeriodStart: toIsoOrNull(row.current_period_start),
    currentPeriodEnd: toIsoOrNull(row.current_period_end),
    receiptNo: row.receipt_no,
  };
}

/**
 * 튜터 월구독(tutor_subscriptions) PostgreSQL 어댑터.
 * Pro 9,900원/30일 계약과 구독·취소 이력(seq 역순 최신 상태)을 영속화한다.
 */
@Injectable()
export class PgSubscriptionRepository
  implements SubscriptionRepositoryPort, OnModuleInit, ResettableForTest
{
  private readonly records = new Map<string, SubscriptionRecord>();

  constructor(private readonly pool: PgPoolService) {}

  async onModuleInit(): Promise<void> {
    if (this.pool.isEnabled()) {
      await this.hydrate();
    }
  }

  async hydrate(): Promise<void> {
    if (!this.pool.isEnabled()) return;
    const { rows } = await this.pool.query<SubscriptionRow>(
      `SELECT DISTINCT ON (user_id)
              user_id, plan_code, status, monthly_price_krw,
              current_period_start, current_period_end, receipt_no
         FROM tutor_subscriptions
        ORDER BY user_id, seq DESC`,
    );
    this.records.clear();
    for (const row of rows) {
      const rec = rowToRecord(row);
      this.records.set(rec.tutorId, rec);
    }
  }

  async waitForPendingWrites(): Promise<void> {
    await flushPgWrites(this.pool);
  }

  async flush(): Promise<void> {
    await this.waitForPendingWrites();
  }

  resetForTest(): void {
    this.records.clear();
  }

  findByTutorId(tutorId: string): SubscriptionRecord | undefined {
    const found = this.records.get(tutorId);
    return found ? { ...found } : undefined;
  }

  save(record: SubscriptionRecord): SubscriptionRecord {
    const copy = { ...record };
    this.records.set(copy.tutorId, copy);

    enqueuePgWrite(this.pool, async () => {
      await this.persistSave(copy);
    });

    return { ...copy };
  }

  private async persistSave(record: SubscriptionRecord): Promise<void> {
    await this.pool.query(
      `INSERT INTO tutor_subscriptions (
         id, user_id, plan_code, status, monthly_price_krw,
         current_period_start, current_period_end, receipt_no, created_at, updated_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now(), now())`,
      [
        randomUUID(),
        toPgUuid(record.tutorId),
        record.planCode,
        record.status,
        record.monthlyPriceKrw,
        record.currentPeriodStart,
        record.currentPeriodEnd,
        record.receiptNo,
      ],
    );
  }

  async saveAsync(record: SubscriptionRecord): Promise<SubscriptionRecord> {
    await this.persistSave(record);
    this.records.set(record.tutorId, { ...record });
    return { ...record };
  }

  async findByTutorIdAsync(tutorId: string): Promise<SubscriptionRecord | undefined> {
    if (!isUuid(tutorId)) return this.findByTutorId(tutorId);
    const { rows } = await this.pool.query<SubscriptionRow>(
      `SELECT user_id, plan_code, status, monthly_price_krw,
              current_period_start, current_period_end, receipt_no
         FROM tutor_subscriptions
        WHERE user_id = $1
        ORDER BY seq DESC
        LIMIT 1`,
      [tutorId],
    );
    const row = rows[0];
    if (!row) return undefined;
    const rec = rowToRecord(row);
    this.records.set(rec.tutorId, rec);
    return { ...rec };
  }
}

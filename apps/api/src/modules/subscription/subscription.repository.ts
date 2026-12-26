import { Injectable } from "@nestjs/common";
import { ResettableForTest } from "../../common/resettable";
import {
  PRO_BILLING_PERIOD_DAYS,
  PRO_MONTHLY_PRICE_KRW,
  SubscriptionRecord,
  SubscriptionRepositoryPort,
} from "./subscription.repository.port";

const SEED_PRO_TUTOR_ID = "seed-tutor-0001";

/**
 * 인메모리 튜터 구독 저장소.
 * - 기존 통합 테스트(`curriculum-draft.e2e-spec.ts`) 호환을 위해 `seed-tutor-0001`은 `pro_monthly`로 시드한다.
 * - `seed-tutor-0003` 및 신규 가입 튜터는 저장소 미등록 상태로 시작하며 서비스에서 기본 `free` 플랜으로 반환한다.
 */
@Injectable()
export class InMemorySubscriptionRepository implements SubscriptionRepositoryPort, ResettableForTest {
  private records = new Map<string, SubscriptionRecord>();

  constructor() {
    this.resetForTest();
  }

  resetForTest(): void {
    this.records.clear();

    const start = new Date();
    const end = new Date(start.getTime() + PRO_BILLING_PERIOD_DAYS * 24 * 60 * 60 * 1000);

    this.records.set(SEED_PRO_TUTOR_ID, {
      tutorId: SEED_PRO_TUTOR_ID,
      planCode: "pro_monthly",
      status: "active",
      monthlyPriceKrw: PRO_MONTHLY_PRICE_KRW,
      currentPeriodStart: start.toISOString(),
      currentPeriodEnd: end.toISOString(),
      receiptNo: "RCP-SEED-PRO-0001",
    });
  }

  async findByTutorId(tutorId: string): Promise<SubscriptionRecord | undefined> {
    const found = this.records.get(tutorId);
    return found ? { ...found } : undefined;
  }

  async save(record: SubscriptionRecord): Promise<SubscriptionRecord> {
    const copy = { ...record };
    this.records.set(record.tutorId, copy);
    return { ...copy };
  }
}

export type TutorPlanCode = "free" | "pro_monthly";
export type TutorSubscriptionStatus = "active" | "canceled" | "expired";

export const PRO_MONTHLY_PRICE_KRW = 9900;
export const PRO_BILLING_PERIOD_DAYS = 30;

/**
 * 튜터 월구독 레코드 — packages/contracts/openapi.yaml `TutorSubscription` 스키마와 동기화한다.
 */
export interface SubscriptionRecord {
  tutorId: string;
  planCode: TutorPlanCode;
  status: TutorSubscriptionStatus;
  monthlyPriceKrw: number;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  receiptNo: string | null;
}

/**
 * 튜터 월구독 저장소 포트 (`tutor_subscriptions` 테이블 대응).
 */
export interface SubscriptionRepositoryPort {
  findByTutorId(tutorId: string): Promise<SubscriptionRecord | undefined>;
  save(record: SubscriptionRecord): Promise<SubscriptionRecord>;
}

export const SUBSCRIPTION_REPOSITORY = Symbol("SUBSCRIPTION_REPOSITORY");

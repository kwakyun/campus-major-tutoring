import { Inject, Injectable, Optional } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { DomainError } from "../../common/errors";
import { PAYMENT_GATEWAY, PaymentGatewayPort, PaymentMethod } from "../billing/payment-gateway.port";
import {
  PRO_BILLING_PERIOD_DAYS,
  PRO_MONTHLY_PRICE_KRW,
  SUBSCRIPTION_REPOSITORY,
  SubscriptionRecord,
  SubscriptionRepositoryPort,
} from "./subscription.repository.port";

const ALLOWED_PAYMENT_METHODS: readonly PaymentMethod[] = ["card", "bank_transfer", "easy_pay"];

/**
 * 튜터 Pro 월구독 도메인 서비스.
 * AI 커리큘럼 구성(및 추후 AI PDF 교재 생성)의 유료 게이트와 테스트 월구독 결제를 담당한다.
 */
@Injectable()
export class SubscriptionService {
  constructor(
    @Inject(SUBSCRIPTION_REPOSITORY)
    private readonly repo: SubscriptionRepositoryPort,
    @Optional()
    @Inject(PAYMENT_GATEWAY)
    private readonly paymentGateway?: PaymentGatewayPort,
  ) {}

  async getMine(tutorId: string): Promise<SubscriptionRecord> {
    const existing = await this.repo.findByTutorId(tutorId);
    if (!existing) {
      return {
        tutorId,
        planCode: "free",
        status: "active",
        monthlyPriceKrw: 0,
        currentPeriodStart: null,
        currentPeriodEnd: null,
        receiptNo: null,
      };
    }

    if (
      existing.planCode === "pro_monthly" &&
      existing.status === "active" &&
      existing.currentPeriodEnd &&
      new Date(existing.currentPeriodEnd).getTime() <= Date.now()
    ) {
      const expired: SubscriptionRecord = {
        ...existing,
        planCode: "free",
        status: "expired",
        monthlyPriceKrw: 0,
      };
      return this.repo.save(expired);
    }

    return existing;
  }

  async isProActive(tutorId: string): Promise<boolean> {
    const sub = await this.getMine(tutorId);
    return sub.planCode === "pro_monthly" && sub.status === "active";
  }

  /**
   * Pro 월구독 활성 여부를 강제 검증한다. 미구독(free/canceled/expired) 시 403 FORBIDDEN을 반환한다.
   */
  async requireProPlan(tutorId: string): Promise<SubscriptionRecord> {
    const sub = await this.getMine(tutorId);
    if (sub.planCode !== "pro_monthly" || sub.status !== "active") {
      throw new DomainError(
        "FORBIDDEN",
        "AI 커리큘럼 구성은 Pro 월구독(월 9,900원) 튜터 전용 기능입니다.",
      );
    }
    return sub;
  }

  /**
   * 테스트 결제 게이트웨이를 통해 Pro 월구독(30일 주기, 월 9,900원)을 활성화한다.
   */
  async subscribePro(tutorId: string, paymentMethod: PaymentMethod = "card"): Promise<SubscriptionRecord> {
    if (!ALLOWED_PAYMENT_METHODS.includes(paymentMethod)) {
      throw new DomainError(
        "VALIDATION_ERROR",
        `지원하지 않는 결제 수단입니다: ${String(paymentMethod)}`,
      );
    }

    const now = new Date();
    const idempotencyKey = `sub-pro-${tutorId}-${now.getTime()}-${randomUUID().slice(0, 6)}`;
    let receiptNo: string;

    if (this.paymentGateway) {
      const auth = await Promise.resolve(
        this.paymentGateway.authorizeEscrow({
          bookingId: `subscription-${tutorId}-${now.getTime()}`,
          learnerId: tutorId,
          amount: PRO_MONTHLY_PRICE_KRW,
          paymentMethod,
          idempotencyKey,
        }),
      );
      receiptNo = auth.receiptNo;
    } else {
      const dateStamp = now.toISOString().slice(0, 10).replace(/-/g, "");
      const suffix = randomUUID().replace(/-/g, "").slice(0, 6).toUpperCase();
      receiptNo = `RCP-${dateStamp}-${suffix}`;
    }

    const periodEnd = new Date(now.getTime() + PRO_BILLING_PERIOD_DAYS * 24 * 60 * 60 * 1000);
    const record: SubscriptionRecord = {
      tutorId,
      planCode: "pro_monthly",
      status: "active",
      monthlyPriceKrw: PRO_MONTHLY_PRICE_KRW,
      currentPeriodStart: now.toISOString(),
      currentPeriodEnd: periodEnd.toISOString(),
      receiptNo,
    };

    return this.repo.save(record);
  }

  async cancelSubscription(tutorId: string): Promise<SubscriptionRecord> {
    const current = await this.getMine(tutorId);
    const canceled: SubscriptionRecord = {
      tutorId,
      planCode: "free",
      status: "canceled",
      monthlyPriceKrw: 0,
      currentPeriodStart: current.currentPeriodStart,
      currentPeriodEnd: current.currentPeriodEnd,
      receiptNo: current.receiptNo,
    };
    return this.repo.save(canceled);
  }
}

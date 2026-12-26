import "reflect-metadata";
import { createRequire } from "node:module";
import { Test, type TestingModule } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import cookieParser from "cookie-parser";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { BillingRepositoryPort } from "../src/modules/billing/billing.repository.port";
import type { ReviewRepositoryPort } from "../src/modules/reviews/review.repository.port";

// One CommonJS loader so provider Symbol tokens match AppModule's DI tokens.
const require = createRequire(import.meta.url);
const { AppModule } = require("../dist_app/app.module.js");
const { AllExceptionsFilter } = require("../dist_app/common/http-exception.filter.js");
const { BILLING_REPOSITORY } = require("../dist_app/modules/billing/billing.repository.port.js");
const { REVIEW_REPOSITORY } = require("../dist_app/modules/reviews/review.repository.port.js");

const SEED_LIFE_ZONE_MAIN = "00000000-0000-0000-0000-000000000101";

function extractSessionCookie(setCookieHeader: string | string[] | undefined): string {
  const cookies = Array.isArray(setCookieHeader) ? setCookieHeader : setCookieHeader ? [setCookieHeader] : [];
  const match = cookies.find((c) => c.startsWith("session="));
  if (!match) {
    throw new Error(`세션 쿠키를 찾을 수 없습니다: ${JSON.stringify(cookies)}`);
  }
  return match.split(";")[0];
}

async function registerUser(
  app: INestApplication,
  params: { email: string; displayName: string; role: "tutor" | "learner" },
): Promise<{ userId: string; cookie: string }> {
  const res = await request(app.getHttpServer())
    .post("/auth/register")
    .send({
      email: params.email,
      password: "Password123!",
      displayName: params.displayName,
      role: params.role,
      freelancerNoticeAccepted: true,
    })
    .expect(201);

  return {
    userId: res.body.user.userId,
    cookie: extractSessionCookie(res.headers["set-cookie"]),
  };
}

async function seedCompletedHistory(
  billingRepo: BillingRepositoryPort,
  reviewRepo: ReviewRepositoryPort,
  params: { tutorId: string; startIndex: number; count: number; rating: number; prefix: string },
): Promise<void> {
  const now = new Date().toISOString();
  for (let i = params.startIndex; i < params.startIndex + params.count; i += 1) {
    const bookingId = `${params.prefix}-bk-${i}`;
    const learnerId = `${params.prefix}-learner-${i}`;
    await billingRepo.saveObligation({
      id: `${params.prefix}-ob-${i}`,
      bookingId,
      learnerId,
      tutorId: params.tutorId,
      totalAmount: 100000,
      learnerFeeAmount: 0,
      educatorFeeBps: 1500,
      educatorFeeAmount: 15000,
      tutorPayoutAmount: 85000,
      depositAmount: 0,
      status: "captured",
      createdAt: now,
      updatedAt: now,
    });
    await reviewRepo.create({
      bookingId,
      courseId: `${params.prefix}-course`,
      tutorId: params.tutorId,
      learnerId,
      learnerDisplayName: `학습자${i}`,
      rating: params.rating,
      tags: ["친절한 설명"],
      comment: "수업이 체계적이었습니다.",
      isHidden: false,
    });
  }
}

describe("V3 비즈니스 모델 & UX 통합 E2E (등급 감면 · 1:N 그룹 · Pro AI 구독)", () => {
  let app: INestApplication;
  let moduleRef: TestingModule;
  let billingRepo: BillingRepositoryPort;
  let reviewRepo: ReviewRepositoryPort;

  beforeAll(async () => {
    delete process.env.APP_ENV;
    delete process.env.AUTH_TEST_BYPASS;

    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.listen(0, "127.0.0.1");

    billingRepo = moduleRef.get<BillingRepositoryPort>(BILLING_REPOSITORY, { strict: false });
    reviewRepo = moduleRef.get<ReviewRepositoryPort>(REVIEW_REPOSITORY, { strict: false });
  });

  afterAll(async () => {
    await app.close();
  });

  it("튜터 등급 누적 수수료 감면: 기본(15%) -> 브론즈(-2%=13%) -> 실버(-5%=10%) -> 골드(-10%=5%)", async () => {
    const tutor = await registerUser(app, {
      email: "v3-tier-tutor@example.com",
      displayName: "V3등급튜터",
      role: "tutor",
    });

    // 1) 기본 등급 (0건): 1500 bps (15%)
    const standardTier = await request(app.getHttpServer())
      .get("/tutor/tier")
      .set("Cookie", [tutor.cookie])
      .expect(200);
    expect(standardTier.body.tier).toBe("standard");
    expect(standardTier.body.baseFeeBps).toBe(1500);
    expect(standardTier.body.discountBps).toBe(0);
    expect(standardTier.body.effectiveFeeBps).toBe(1500);

    // 2) 브론즈 승급 (3건, 평균 평점 4.2 >= 4.0): 1300 bps (-2%p)
    await seedCompletedHistory(billingRepo, reviewRepo, {
      tutorId: tutor.userId,
      startIndex: 1,
      count: 3,
      rating: 4,
      prefix: "tier-v3",
    });
    const bronzeTier = await request(app.getHttpServer())
      .get("/tutor/tier")
      .set("Cookie", [tutor.cookie])
      .expect(200);
    expect(bronzeTier.body.tier).toBe("bronze");
    expect(bronzeTier.body.discountBps).toBe(200);
    expect(bronzeTier.body.effectiveFeeBps).toBe(1300);

    // 3) 실버 승급 (총 10건, 평균 평점 4.7 >= 4.3): 1000 bps (-5%p 누적)
    await seedCompletedHistory(billingRepo, reviewRepo, {
      tutorId: tutor.userId,
      startIndex: 4,
      count: 7,
      rating: 5,
      prefix: "tier-v3",
    });
    const silverTier = await request(app.getHttpServer())
      .get("/tutor/tier")
      .set("Cookie", [tutor.cookie])
      .expect(200);
    expect(silverTier.body.tier).toBe("silver");
    expect(silverTier.body.discountBps).toBe(500);
    expect(silverTier.body.effectiveFeeBps).toBe(1000);

    // 4) 골드 승급 (총 25건, 평균 평점 >= 4.6): 500 bps (-10%p 누적 = 최종 5% 수수료)
    await seedCompletedHistory(billingRepo, reviewRepo, {
      tutorId: tutor.userId,
      startIndex: 11,
      count: 15,
      rating: 5,
      prefix: "tier-v3",
    });
    const goldTier = await request(app.getHttpServer())
      .get("/tutor/tier")
      .set("Cookie", [tutor.cookie])
      .expect(200);
    expect(goldTier.body.tier).toBe("gold");
    expect(goldTier.body.discountBps).toBe(1000);
    expect(goldTier.body.effectiveFeeBps).toBe(500);
    expect(goldTier.body.nextTier).toBeNull();

    const settlements = await request(app.getHttpServer())
      .get("/tutor/settlements")
      .set("Cookie", [tutor.cookie])
      .expect(200);
    expect(settlements.body.tier).toBe("gold");
    expect(settlements.body.effectiveFeeBps).toBe(500);
    expect(settlements.body.discountBps).toBe(1000);
  });

  it("대분류+세부주제 개설, 1:N 그룹 정원(3명) 동시 예약 허용 및 초과·중복·타수업 충돌 차단", async () => {
    const tutor = await registerUser(app, {
      email: "v3-group-tutor@example.com",
      displayName: "V3그룹튜터",
      role: "tutor",
    });
    const learners = await Promise.all(
      [1, 2, 3, 4].map((idx) =>
        registerUser(app, {
          email: `v3-group-learner-${idx}@example.com`,
          displayName: `그룹학습자${idx}`,
          role: "learner",
        }),
      ),
    );

    // 1) subjectId 없이 category("it") + customTopic + capacity(3)으로 그룹 수업 개설 & 관리자 승인
    const createGroupRes = await request(app.getHttpServer())
      .post("/tutor/courses")
      .set("Cookie", [tutor.cookie])
      .set("Idempotency-Key", "v3-group-create-1")
      .send({
        category: "it",
        customTopic: "Rust 웹서버 실전",
        lifeZoneId: SEED_LIFE_ZONE_MAIN,
        learningGoal: "Tokio 기반 비동기 HTTP 서버 3인 그룹 완성",
        askingPrice: 120000,
        capacity: 3,
        classFormat: "group",
      })
      .expect(201);

    const groupCourseId: string = createGroupRes.body.id;
    expect(createGroupRes.body.category).toBe("it");
    expect(createGroupRes.body.customTopic).toBe("Rust 웹서버 실전");
    expect(createGroupRes.body.capacity).toBe(3);
    expect(createGroupRes.body.classFormat).toBe("group");

    await request(app.getHttpServer())
      .patch(`/tutor/courses/${groupCourseId}`)
      .set("Cookie", [tutor.cookie])
      .send({ status: "pending_review" })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/admin/courses/${groupCourseId}/review`)
      .set("Cookie", ["session=dev-operator"])
      .send({ decision: "published", reason: "V3 E2E 그룹 수업 승인" })
      .expect(201);

    // 다른 시간대 충돌 검증용 별도 1:1 수업도 1개 개설 & 승인
    const createOtherRes = await request(app.getHttpServer())
      .post("/tutor/courses")
      .set("Cookie", [tutor.cookie])
      .set("Idempotency-Key", "v3-group-create-2")
      .send({
        category: "it",
        customTopic: "알고리즘 코딩테스트 1:1",
        lifeZoneId: SEED_LIFE_ZONE_MAIN,
        learningGoal: "자료구조 핵심 문제 풀이",
        askingPrice: 90000,
        capacity: 1,
        classFormat: "one_on_one",
      })
      .expect(201);
    const otherCourseId: string = createOtherRes.body.id;

    await request(app.getHttpServer())
      .patch(`/tutor/courses/${otherCourseId}`)
      .set("Cookie", [tutor.cookie])
      .send({ status: "pending_review" })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/admin/courses/${otherCourseId}/review`)
      .set("Cookie", ["session=dev-operator"])
      .send({ decision: "published", reason: "V3 E2E 타수업 승인" })
      .expect(201);

    const slotStart = "2027-06-15T10:00:00.000Z";
    const slotEnd = "2027-06-15T12:00:00.000Z";

    async function agreeProposal(learnerCookie: string, courseId: string, start = slotStart, end = slotEnd) {
      const convRes = await request(app.getHttpServer())
        .post("/conversations")
        .set("Cookie", [learnerCookie])
        .send({ courseId })
        .expect(201);
      const convId: string = convRes.body.id;

      const propRes = await request(app.getHttpServer())
        .post(`/conversations/${convId}/proposals`)
        .set("Cookie", [learnerCookie])
        .send({
          scheduledStart: start,
          scheduledEnd: end,
          location: "온라인(Zoom)",
          agreedPriceAmount: 120000,
          totalMinutes: 120,
        })
        .expect(201);
      const proposalId: string = propRes.body.id;

      await request(app.getHttpServer())
        .post(`/conversations/${convId}/proposals/${proposalId}/agree`)
        .set("Cookie", [tutor.cookie])
        .expect(201);

      return { conversationId: convId, proposalId };
    }

    // 2) 서로 다른 학습자 3명 동일 슬롯 예약 성공 (정원 3/3)
    const bookingIds: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      const { conversationId, proposalId } = await agreeProposal(learners[i].cookie, groupCourseId);
      const bookingRes = await request(app.getHttpServer())
        .post("/bookings")
        .set("Cookie", [learners[i].cookie])
        .send({ conversationId, proposalId })
        .expect(201);

      bookingIds.push(bookingRes.body.booking.id);
      expect(bookingRes.body.obligation.effectiveFeeBps).toBe(1500);
    }
    expect(bookingIds).toHaveLength(3);

    // 3) 이미 예약 완료된 1번 학습자가 동일 수업·슬롯에 추가 제안 시도 -> 409 CONDITION_NOT_MET
    const dupConvRes = await request(app.getHttpServer())
      .post("/conversations")
      .set("Cookie", [learners[0].cookie])
      .send({ courseId: groupCourseId })
      .expect(201);
    const dupPropRes = await request(app.getHttpServer())
      .post(`/conversations/${dupConvRes.body.id}/proposals`)
      .set("Cookie", [learners[0].cookie])
      .send({
        scheduledStart: slotStart,
        scheduledEnd: slotEnd,
        location: "온라인(Zoom)",
        agreedPriceAmount: 120000,
        totalMinutes: 120,
      })
      .expect(409);
    expect(dupPropRes.body.code).toBe("CONDITION_NOT_MET");

    // 4) 4번째 학습자 정원 초과 예약 시도 -> 409 CONDITION_NOT_MET
    const fourthAgreement = await agreeProposal(learners[3].cookie, groupCourseId);
    const fullRes = await request(app.getHttpServer())
      .post("/bookings")
      .set("Cookie", [learners[3].cookie])
      .send(fourthAgreement)
      .expect(409);
    expect(fullRes.body.code).toBe("CONDITION_NOT_MET");

    // 5) 다른 수업으로 동시간대 예약 시도 -> 409 SCHEDULE_CONFLICT
    const conflictAgreement = await agreeProposal(learners[3].cookie, otherCourseId);
    const conflictRes = await request(app.getHttpServer())
      .post("/bookings")
      .set("Cookie", [learners[3].cookie])
      .send(conflictAgreement)
      .expect(409);
    expect(conflictRes.body.code).toBe("SCHEDULE_CONFLICT");
  });

  it("Pro 월구독 게이트: 무료 튜터 AI 초안 403 -> 구독 후 sourceMaterial 반영 200 -> 해지 후 403", async () => {
    const tutor = await registerUser(app, {
      email: "v3-sub-tutor@example.com",
      displayName: "V3구독튜터",
      role: "tutor",
    });

    // 1) 초기 구독 상태는 free
    const initialSub = await request(app.getHttpServer())
      .get("/tutor/subscription")
      .set("Cookie", [tutor.cookie])
      .expect(200);
    expect(initialSub.body.planCode).toBe("free");

    // 2) 무료 튜터 AI 커리큘럼 생성 시 403 FORBIDDEN
    const blockedAi = await request(app.getHttpServer())
      .post("/tutor/courses/curriculum/draft")
      .set("Cookie", [tutor.cookie])
      .send({
        topic: "Rust 비동기 프로그래밍",
        category: "it",
        sourceMaterial: "1. Ownership & Borrowing\n2. Async/Await & Futures\n3. Tokio Runtime",
        sessionCount: 3,
      })
      .expect(403);
    expect(blockedAi.body.code).toBe("FORBIDDEN");

    // 3) Pro 월구독 테스트 결제 가입
    const subscribeRes = await request(app.getHttpServer())
      .post("/tutor/subscription/subscribe")
      .set("Cookie", [tutor.cookie])
      .send({ paymentMethod: "card" })
      .expect(200);
    expect(subscribeRes.body.planCode).toBe("pro_monthly");
    expect(subscribeRes.body.status).toBe("active");

    // 4) Pro 구독 후 AI 커리큘럼 생성 200 + sourceMaterial 반영
    const aiRes = await request(app.getHttpServer())
      .post("/tutor/courses/curriculum/draft")
      .set("Cookie", [tutor.cookie])
      .send({
        topic: "Rust 비동기 프로그래밍",
        category: "it",
        sourceMaterial: "1. Ownership & Borrowing\n2. Async/Await & Futures\n3. Tokio Runtime",
        sessionCount: 3,
      })
      .expect(200);

    expect(aiRes.body.unitBreakdown).toHaveLength(3);
    const titlesText = aiRes.body.unitBreakdown.map((u: { title: string }) => u.title).join(" | ");
    expect(titlesText).toContain("Ownership");
    expect(titlesText).toContain("Tokio");

    // 5) 구독 해지 후 다시 403 FORBIDDEN
    const cancelRes = await request(app.getHttpServer())
      .post("/tutor/subscription/cancel")
      .set("Cookie", [tutor.cookie])
      .expect(200);
    expect(cancelRes.body.planCode).toBe("free");

    await request(app.getHttpServer())
      .post("/tutor/courses/curriculum/draft")
      .set("Cookie", [tutor.cookie])
      .send({
        topic: "Rust 비동기 프로그래밍",
        category: "it",
      })
      .expect(403);
  });
});

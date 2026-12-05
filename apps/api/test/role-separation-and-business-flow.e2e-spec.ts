import "reflect-metadata";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import cookieParser from "cookie-parser";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AppModule } from "../dist_app/app.module";
import { AllExceptionsFilter } from "../dist_app/common/http-exception.filter";

function extractSessionCookie(res: request.Response): string {
  const setCookie = res.headers["set-cookie"];
  const list = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  const found = list.find((item) => item.startsWith("session="));
  if (!found) {
    throw new Error("응답에 session 쿠키가 없습니다.");
  }
  return found.split(";")[0];
}

describe("Wave 3 QA: 3역할 RBAC · 프리랜서 고지 · 결제 준비 · 후기 분리 전체 라이프사이클 E2E", () => {
  let app: INestApplication;

  beforeAll(async () => {
    delete process.env.APP_ENV;
    delete process.env.PAYMENT_MODE;

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  afterAll(async () => {
    await app.close();
  });

  it("1. 튜터 프리랜서 미동의 가입 차단(400) 및 일반 가입으로 operator 생성 차단(403)", async () => {
    await request(app.getHttpServer())
      .post("/auth/register")
      .send({
        email: "tutor-no-agree@example.com",
        password: "Password123!",
        displayName: "미동의튜터",
        role: "tutor",
        freelancerNoticeAccepted: false,
      })
      .expect(400);

    await request(app.getHttpServer())
      .post("/auth/register")
      .send({
        email: "op-hack@example.com",
        password: "Password123!",
        displayName: "운영자시도",
        role: "operator",
      })
      .expect(403);
  });

  it("2. 3역할 전체 라이프사이클: 가입 -> 수업 심사/승인 -> 채팅/제안/합의 -> 결제(동의·멱등성) -> 완료/정산 -> 후기/숨김", async () => {
    // 1) 튜터 & 학생 실회원가입
    const tutorReg = await request(app.getHttpServer())
      .post("/auth/register")
      .send({
        email: "qa-tutor@example.com",
        password: "Password123!",
        displayName: "QA튜터",
        role: "tutor",
        freelancerNoticeAccepted: true,
      })
      .expect(201);
    const tutorCookie = extractSessionCookie(tutorReg);
    expect(tutorReg.body.user.freelancerAcknowledgedAt).toBeTruthy();

    const learnerReg = await request(app.getHttpServer())
      .post("/auth/register")
      .send({
        email: "qa-learner@example.com",
        password: "Password123!",
        displayName: "QA학생",
        role: "learner",
      })
      .expect(201);
    const learnerCookie = extractSessionCookie(learnerReg);

    // 2) 비관리자 /admin/* 접근 차단(403)
    await request(app.getHttpServer())
      .get("/admin/overview")
      .set("Cookie", tutorCookie)
      .expect(403);
    await request(app.getHttpServer())
      .get("/admin/overview")
      .set("Cookie", learnerCookie)
      .expect(403);

    // 3) 튜터 수업 생성 -> 직접 published 시도 차단(403) -> pending_review 제출 -> 관리자 승인
    const courseRes = await request(app.getHttpServer())
      .post("/tutor/courses")
      .set("Cookie", tutorCookie)
      .set("Idempotency-Key", "qa-course-1")
      .send({
        learningGoal: "컴퓨터구조 1시간 핵심 정리",
        subjectId: "00000000-0000-0000-0000-000000000203",
        lifeZoneId: "00000000-0000-0000-0000-000000000101",
        targetAudience: "university_student",
        totalMinutes: 60,
        askingPrice: 30000,
        sampleDescription: "파이프라이닝과 캐시 일관성을 도식화해 설명합니다.",
        expectedOutcome: "기출 5문항을 스스로 풀 수 있습니다.",
      })
      .expect(201);
    const courseId = courseRes.body.id as string;

    await request(app.getHttpServer())
      .patch(`/tutor/courses/${courseId}`)
      .set("Cookie", tutorCookie)
      .send({ status: "published" })
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/tutor/courses/${courseId}`)
      .set("Cookie", tutorCookie)
      .send({ status: "pending_review" })
      .expect(200);

    const adminApprove = await request(app.getHttpServer())
      .post(`/admin/courses/${courseId}/review`)
      .set("Cookie", "session=dev-operator")
      .send({ decision: "published", reason: "QA 승인" })
      .expect(201);
    expect(adminApprove.body.status).toBe("published");

    // 4) 학생 문의 채팅 생성 -> 양방향 메시지 -> 튜터 제안서 -> 양측 동의 -> 예약 생성
    const convRes = await request(app.getHttpServer())
      .post("/conversations")
      .set("Cookie", learnerCookie)
      .send({ courseId })
      .expect(201);
    const conversationId = convRes.body.id as string;

    await request(app.getHttpServer())
      .post(`/conversations/${conversationId}/messages`)
      .set("Cookie", learnerCookie)
      .send({ text: "캐시 일관성 파트 집중 학습 원합니다." })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/conversations/${conversationId}/messages`)
      .set("Cookie", tutorCookie)
      .send({ text: "좋습니다. 내일 오후 7시 신촌 스터디룸에서 진행할까요?" })
      .expect(201);

    const startIso = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
    const endIso = new Date(Date.now() + 49 * 60 * 60 * 1000).toISOString();
    const proposalRes = await request(app.getHttpServer())
      .post(`/conversations/${conversationId}/proposals`)
      .set("Cookie", tutorCookie)
      .send({
        scheduledStart: startIso,
        scheduledEnd: endIso,
        location: "신촌 스터디룸 A",
        agreedPriceAmount: 30000,
        learningGoal: "캐시 일관성 및 파이프라인 해저드 정복",
      })
      .expect(201);
    const proposalId = proposalRes.body.id as string;

    await request(app.getHttpServer())
      .post(`/conversations/${conversationId}/proposals/${proposalId}/agree`)
      .set("Cookie", learnerCookie)
      .expect(201);

    const bookingRes = await request(app.getHttpServer())
      .post("/bookings")
      .set("Cookie", learnerCookie)
      .send({ conversationId, proposalId })
      .expect(201);
    const bookingId = bookingRes.body.booking.id as string;
    expect(bookingRes.body.booking.status).toBe("pending_payment");

    // 5) 프리랜서 고지 미동의 결제 차단(400) & production 환경 차단(409)
    await request(app.getHttpServer())
      .post(`/bookings/${bookingId}/pay`)
      .set("Cookie", learnerCookie)
      .set("Idempotency-Key", "qa-pay-fail")
      .send({ paymentMethod: "card", freelancerNoticeAccepted: false })
      .expect(400);

    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("SESSION_COOKIE_SECRET", "campus-major-tutoring-local-dev-session-secret");
    await request(app.getHttpServer())
      .post(`/bookings/${bookingId}/pay`)
      .set("Cookie", learnerCookie)
      .set("Idempotency-Key", "qa-pay-prod")
      .send({ paymentMethod: "card", freelancerNoticeAccepted: true })
      .expect(409);
    vi.unstubAllEnvs();

    // 6) 동의 후 테스트 결제 승인 + Idempotency-Key 중복 요청 멱등성 검증
    const pay1 = await request(app.getHttpServer())
      .post(`/bookings/${bookingId}/pay`)
      .set("Cookie", learnerCookie)
      .set("Idempotency-Key", "qa-pay-ok-1")
      .send({ paymentMethod: "easy_pay", freelancerNoticeAccepted: true })
      .expect(201);
    expect(pay1.body.booking.status).toBe("confirmed");
    expect(pay1.body.booking.receiptNo).toMatch(/^RCP-/);
    expect(pay1.body.obligation.status).toBe("authorized");

    const pay2 = await request(app.getHttpServer())
      .post(`/bookings/${bookingId}/pay`)
      .set("Cookie", learnerCookie)
      .set("Idempotency-Key", "qa-pay-ok-1")
      .send({ paymentMethod: "easy_pay", freelancerNoticeAccepted: true })
      .expect(201);
    expect(pay2.body.booking.receiptNo).toBe(pay1.body.booking.receiptNo);

    // 7) 수업 완료 -> 에스크로 captured -> 튜터 정산 내역 확인
    const completeRes = await request(app.getHttpServer())
      .post(`/bookings/${bookingId}/complete`)
      .set("Cookie", learnerCookie)
      .expect(201);
    expect(completeRes.body.booking.status).toBe("completed");
    expect(completeRes.body.obligation.status).toBe("captured");

    const settlementsRes = await request(app.getHttpServer())
      .get("/tutor/settlements")
      .set("Cookie", tutorCookie)
      .expect(200);
    expect(settlementsRes.body.capturedPayoutAmount).toBe(25500); // 30,000 * 85%
    expect(settlementsRes.body.totalPlatformFeeAmount).toBe(4500); // 30,000 * 15%

    // 8) 후기 분리: 튜터 작성 시도(403) -> 학생 작성(201) -> 중복 작성 차단(409)
    await request(app.getHttpServer())
      .post(`/bookings/${bookingId}/reviews`)
      .set("Cookie", tutorCookie)
      .send({ rating: 5, comment: "자평" })
      .expect(403);

    const reviewRes = await request(app.getHttpServer())
      .post(`/bookings/${bookingId}/reviews`)
      .set("Cookie", learnerCookie)
      .send({ rating: 5, tags: ["설명 명확"], comment: "매우 유익했습니다." })
      .expect(201);
    const reviewId = reviewRes.body.id as string;

    await request(app.getHttpServer())
      .post(`/bookings/${bookingId}/reviews`)
      .set("Cookie", learnerCookie)
      .send({ rating: 4, comment: "중복 후기" })
      .expect(409);

    const visibleReviews = await request(app.getHttpServer())
      .get(`/courses/${courseId}/reviews`)
      .expect(200);
    expect(Array.isArray(visibleReviews.body)).toBe(true);
    expect(visibleReviews.body).toHaveLength(1);

    // 9) 관리자 후기 숨김 처리 후 공개 API 미노출 확인
    await request(app.getHttpServer())
      .patch(`/admin/reviews/${reviewId}/visibility`)
      .set("Cookie", "session=dev-operator")
      .send({ isHidden: true, reason: "QA 블라인드 검증" })
      .expect(200);

    const publicReviews = await request(app.getHttpServer())
      .get(`/courses/${courseId}/reviews`)
      .expect(200);
    expect(Array.isArray(publicReviews.body)).toBe(true);
    expect(publicReviews.body).toHaveLength(0);
  });
});

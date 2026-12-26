import "reflect-metadata";
import { createRequire } from "node:module";
import { Test, type TestingModule } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import cookieParser from "cookie-parser";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { UserRepositoryPort } from "../src/modules/auth/user.repository.port";
import type { AdminAuditRepositoryPort } from "../src/modules/admin/admin-audit.repository.port";
import type { SafetyRepositoryPort } from "../src/modules/safety/safety.repository.port";
import type { SafetyService } from "../src/modules/safety/safety.service";

const require = createRequire(import.meta.url);
const { AppModule } = require("../dist_app/app.module.js");
const { AllExceptionsFilter } = require("../dist_app/common/http-exception.filter.js");
const { USER_REPOSITORY } = require("../dist_app/modules/auth/user.repository.port.js");
const { ADMIN_AUDIT_REPOSITORY } = require("../dist_app/modules/admin/admin-audit.repository.port.js");
const { SAFETY_REPOSITORY } = require("../dist_app/modules/safety/safety.repository.port.js");
const { SafetyService: SafetyServiceCtor } = require("../dist_app/modules/safety/safety.service.js");
const { hashPassword } = require("../dist_app/modules/auth/password.util.js");

const SEED_LIFE_ZONE_MAIN = "00000000-0000-0000-0000-000000000101";

function extractSessionCookie(setCookieHeader: string | string[] | undefined): string {
  const cookies = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : setCookieHeader
      ? [setCookieHeader]
      : [];
  const match = cookies.find((c) => c.startsWith("session="));
  if (!match) {
    throw new Error(`세션 쿠키를 찾을 수 없습니다: ${JSON.stringify(cookies)}`);
  }
  return match.split(";")[0];
}

async function registerAndLogin(
  app: INestApplication,
  params: { email: string; displayName: string; role: "learner" | "tutor" },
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

async function createPublishedCourse(
  app: INestApplication,
  tutorCookie: string,
  title: string,
  idemKey: string,
): Promise<string> {
  const createRes = await request(app.getHttpServer())
    .post("/tutor/courses")
    .set("Cookie", [tutorCookie])
    .set("Idempotency-Key", idemKey)
    .send({
      category: "it",
      customTopic: title,
      lifeZoneId: SEED_LIFE_ZONE_MAIN,
      learningGoal: `${title} 핵심 정리`,
      askingPrice: 50000,
      capacity: 1,
      classFormat: "one_on_one",
    })
    .expect(201);
  const courseId: string = createRes.body.id;

  await request(app.getHttpServer())
    .patch(`/tutor/courses/${courseId}`)
    .set("Cookie", [tutorCookie])
    .send({ status: "pending_review" })
    .expect(200);

  await request(app.getHttpServer())
    .post(`/admin/courses/${courseId}/review`)
    .set("Cookie", ["session=dev-operator"])
    .send({ decision: "published", reason: "V5-C E2E 승인" })
    .expect(201);

  return courseId;
}

async function createConfirmedBooking(
  app: INestApplication,
  params: {
    courseId: string;
    learnerCookie: string;
    tutorCookie: string;
    scheduledStart: string;
    scheduledEnd: string;
    price?: number;
    location?: string;
    payIdemKey: string;
  },
): Promise<{ conversationId: string; proposalId: string; bookingId: string }> {
  const convRes = await request(app.getHttpServer())
    .post("/conversations")
    .set("Cookie", [params.learnerCookie])
    .send({ courseId: params.courseId })
    .expect(201);
  const conversationId: string = convRes.body.id;

  const propRes = await request(app.getHttpServer())
    .post(`/conversations/${conversationId}/proposals`)
    .set("Cookie", [params.learnerCookie])
    .send({
      scheduledStart: params.scheduledStart,
      scheduledEnd: params.scheduledEnd,
      location: params.location ?? "부산대 정문 스터디룸",
      agreedPriceAmount: params.price ?? 50000,
      learningGoal: "V5-C 안전망 테스트 수업",
    })
    .expect(201);
  const proposalId: string = propRes.body.id;

  await request(app.getHttpServer())
    .post(`/conversations/${conversationId}/proposals/${proposalId}/agree`)
    .set("Cookie", [params.tutorCookie])
    .expect(201);

  const bkRes = await request(app.getHttpServer())
    .post("/bookings")
    .set("Cookie", [params.learnerCookie])
    .send({ conversationId, proposalId })
    .expect(201);
  const bookingId: string = bkRes.body.booking.id;

  await request(app.getHttpServer())
    .post(`/bookings/${bookingId}/pay`)
    .set("Cookie", [params.learnerCookie])
    .set("Idempotency-Key", params.payIdemKey)
    .send({ paymentMethod: "card", freelancerNoticeAccepted: true })
    .expect(201);

  return { conversationId, proposalId, bookingId };
}

describe("V5-C 신뢰·안전망·체크인·노쇼·일정변경·워시가드·완료앵커 E2E", () => {
  let app: INestApplication;
  let moduleRef: TestingModule;
  let userRepo: UserRepositoryPort;
  let adminAuditRepo: AdminAuditRepositoryPort;
  let safetyRepo: SafetyRepositoryPort;
  let safetyService: SafetyService;
  let disputeOpCookie: string;
  let financeOnlyOpCookie: string;

  beforeAll(async () => {
    delete process.env.APP_ENV;
    delete process.env.AUTH_TEST_BYPASS;
    process.env.COMPLETION_ANCHOR_MODE = "dry-run";
    process.env.COMPLETION_ANCHOR_CHAIN_ID = "84532";

    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.listen(0, "127.0.0.1");

    userRepo = moduleRef.get<UserRepositoryPort>(USER_REPOSITORY, { strict: false });
    adminAuditRepo = moduleRef.get<AdminAuditRepositoryPort>(ADMIN_AUDIT_REPOSITORY, {
      strict: false,
    });
    safetyRepo = moduleRef.get<SafetyRepositoryPort>(SAFETY_REPOSITORY, { strict: false });
    safetyService = moduleRef.get<SafetyService>(SafetyServiceCtor, { strict: false });

    await userRepo.createUser({
      email: "v5c-dispute-op@campus.ac.kr",
      displayName: "분쟁전담운영자",
      passwordHash: hashPassword("Password123!"),
      roles: ["operator"],
      identityVerificationStatus: "verified",
      schoolAffiliation: { campusId: null, affiliationType: "none" },
      operatorPermissions: ["ops.dispute_resolution"],
    });
    const disputeLogin = await request(app.getHttpServer())
      .post("/auth/login")
      .send({ email: "v5c-dispute-op@campus.ac.kr", password: "Password123!" })
      .expect(200);
    disputeOpCookie = extractSessionCookie(disputeLogin.headers["set-cookie"]);

    await userRepo.createUser({
      email: "v5c-finance-op@campus.ac.kr",
      displayName: "정산전담운영자",
      passwordHash: hashPassword("Password123!"),
      roles: ["operator"],
      identityVerificationStatus: "verified",
      schoolAffiliation: { campusId: null, affiliationType: "none" },
      operatorPermissions: ["ops.finance"],
    });
    const financeLogin = await request(app.getHttpServer())
      .post("/auth/login")
      .send({ email: "v5c-finance-op@campus.ac.kr", password: "Password123!" })
      .expect(200);
    financeOnlyOpCookie = extractSessionCookie(financeLogin.headers["set-cookie"]);
  });

  afterAll(async () => {
    delete process.env.COMPLETION_ANCHOR_MODE;
    delete process.env.COMPLETION_ANCHOR_CHAIN_ID;
    await app.close();
  });

  it("1. 체크인 6자리 코드(해시 저장·창 안 노출·오류 코드·최소경과·알림 레코드) + 완료 확인 양측 positive(dry-run leaf)", async () => {
    const tutor = await registerAndLogin(app, {
      email: "v5c-chk-tutor@example.com",
      displayName: "체크인튜터",
      role: "tutor",
    });
    const learner = await registerAndLogin(app, {
      email: "v5c-chk-learner@example.com",
      displayName: "체크인학습자",
      role: "learner",
    });
    const outsider = await registerAndLogin(app, {
      email: "v5c-chk-outsider@example.com",
      displayName: "외부인",
      role: "learner",
    });

    const courseId = await createPublishedCourse(app, tutor.cookie, "자료구조 체크인", "v5c-c-1");

    // 현재 시점이 시작 체크인 창 안에 오도록 예약 생성 (시작 = 현재, 종료 = +60분)
    const nowMs = Date.now();
    const startIso = new Date(nowMs).toISOString();
    const endIso = new Date(nowMs + 60 * 60 * 1000).toISOString();

    const { bookingId } = await createConfirmedBooking(app, {
      courseId,
      learnerCookie: learner.cookie,
      tutorCookie: tutor.cookie,
      scheduledStart: startIso,
      scheduledEnd: endIso,
      payIdemKey: "v5c-pay-1",
    });

    // 사전·직후 체크인 알림 레코드 생성 확인 (3겹 안전망 1단계)
    const reminders = await safetyService.listRemindersForBooking(bookingId);
    expect(reminders.length).toBe(4);
    expect(reminders.some((r) => r.kind === "checkin_reminder_before")).toBe(true);
    expect(reminders.some((r) => r.kind === "checkin_reminder_after")).toBe(true);

    // 비참여자 접근 403
    await request(app.getHttpServer())
      .get(`/bookings/${bookingId}/check-ins/status`)
      .set("Cookie", [outsider.cookie])
      .expect(403);

    // 시작 창 안에서 참여자에게 6자리 코드 노출 확인
    const statusRes = await request(app.getHttpServer())
      .get(`/bookings/${bookingId}/check-ins/status`)
      .set("Cookie", [learner.cookie])
      .expect(200);
    const startCode: string = statusRes.body.start.code;
    expect(startCode).toMatch(/^\d{6}$/);
    expect(statusRes.body.end.code).toBeNull();
    expect(statusRes.body.minElapsedSatisfied).toBe(false);

    // 잘못된 코드 400 CHECKIN_CODE_INVALID
    const wrongCode = startCode === "000000" ? "111111" : "000000";
    const invalidRes = await request(app.getHttpServer())
      .post(`/bookings/${bookingId}/check-ins`)
      .set("Cookie", [learner.cookie])
      .send({ kind: "start", code: wrongCode })
      .expect(400);
    expect(invalidRes.body.code).toBe("CHECKIN_CODE_INVALID");

    // 정상 시작 체크인 201
    const startLearnerRes = await request(app.getHttpServer())
      .post(`/bookings/${bookingId}/check-ins`)
      .set("Cookie", [learner.cookie])
      .send({ kind: "start", code: startCode })
      .expect(201);
    expect(startLearnerRes.body.kind).toBe("start");
    expect(startLearnerRes.body.role).toBe("learner");

    // 사용 완료 후 본인에게 코드 미노출 + 중복 제출 409 CHECKIN_ALREADY_RECORDED
    const afterStartStatus = await request(app.getHttpServer())
      .get(`/bookings/${bookingId}/check-ins/status`)
      .set("Cookie", [learner.cookie])
      .expect(200);
    expect(afterStartStatus.body.start.code).toBeNull();
    expect(afterStartStatus.body.start.confirmedByLearner).toBe(true);

    const dupRes = await request(app.getHttpServer())
      .post(`/bookings/${bookingId}/check-ins`)
      .set("Cookie", [learner.cookie])
      .send({ kind: "start", code: startCode })
      .expect(409);
    expect(dupRes.body.code).toBe("CHECKIN_ALREADY_RECORDED");

    // 최소 경과 시간 미달 시 종료 체크인 거부 409 CHECKIN_TOO_EARLY
    const earlyEndRes = await request(app.getHttpServer())
      .post(`/bookings/${bookingId}/check-ins`)
      .set("Cookie", [learner.cookie])
      .send({ kind: "end", code: "123456" })
      .expect(409);
    expect(earlyEndRes.body.code).toBe("CHECKIN_TOO_EARLY");

    // 튜터 시작 체크인을 50분 전 시각으로 기록하여 최소 경과 만족 후 종료 체크인 정상 검증
    const fiftyMinAgoIso = new Date(nowMs - 50 * 60 * 1000).toISOString();
    await safetyRepo.saveCheckIn({
      id: `chk-seed-${bookingId}`,
      bookingId,
      kind: "start",
      userId: tutor.userId,
      role: "tutor",
      checkedInAt: fiftyMinAgoIso,
    });

    const elapsedStatus = await request(app.getHttpServer())
      .get(`/bookings/${bookingId}/check-ins/status`)
      .set("Cookie", [learner.cookie])
      .expect(200);
    expect(elapsedStatus.body.minElapsedSatisfied).toBe(true);
    expect(elapsedStatus.body.end.code).toMatch(/^\d{6}$/);

    await request(app.getHttpServer())
      .post(`/bookings/${bookingId}/check-ins`)
      .set("Cookie", [learner.cookie])
      .send({ kind: "end", code: elapsedStatus.body.end.code })
      .expect(201);

    // 양측 사후 완료 확인 positive -> both_positive + dry-run leaf 생성 (자동 완료 금지!)
    await request(app.getHttpServer())
      .post(`/sessions/${bookingId}/completion-confirmations`)
      .set("Cookie", [learner.cookie])
      .send({ decision: "positive" })
      .expect(201);

    const waitingStatus = await request(app.getHttpServer())
      .get(`/bookings/${bookingId}/completion-status`)
      .set("Cookie", [learner.cookie])
      .expect(200);
    expect(waitingStatus.body.state).toBe("awaiting");
    expect(waitingStatus.body.anchor).toBeNull();

    await request(app.getHttpServer())
      .post(`/sessions/${bookingId}/completion-confirmations`)
      .set("Cookie", [tutor.cookie])
      .send({ decision: "positive" })
      .expect(201);

    const bothPositive = await request(app.getHttpServer())
      .get(`/bookings/${bookingId}/completion-status`)
      .set("Cookie", [learner.cookie])
      .expect(200);
    expect(bothPositive.body.state).toBe("both_positive");
    expect(bothPositive.body.anchor).not.toBeNull();
    expect(bothPositive.body.anchor.mode).toBe("dry-run");
    expect(bothPositive.body.anchor.leafHash).toMatch(/^0x[0-9a-fA-F]{64}$/);
    expect(bothPositive.body.anchor.txHash).toBeNull();

    // 자동 완료 코드 0건: booking.status는 여전히 confirmed 상태 유지
    const bkDetail = await request(app.getHttpServer())
      .get(`/bookings/${bookingId}`)
      .set("Cookie", [learner.cookie])
      .expect(200);
    expect(bkDetail.body.booking.status).toBe("confirmed");
  });

  it("2. 3겹 안전망 무응답·마감 경과 -> 자동 완료/자동 환불 0, safety_queue 이관 + 창 밖 409", async () => {
    const tutor = await registerAndLogin(app, {
      email: "v5c-miss-tutor@example.com",
      displayName: "무응답튜터",
      role: "tutor",
    });
    const learner = await registerAndLogin(app, {
      email: "v5c-miss-learner@example.com",
      displayName: "무응답학습자",
      role: "learner",
    });
    const courseId = await createPublishedCourse(app, tutor.cookie, "공업수학 안전망", "v5c-c-2");

    // 30시간 전 종료된 예약 (24h 사후 확인 창 이미 마감)
    const nowMs = Date.now();
    const startIso = new Date(nowMs - 31 * 60 * 60 * 1000).toISOString();
    const endIso = new Date(nowMs - 30 * 60 * 60 * 1000).toISOString();

    const { bookingId } = await createConfirmedBooking(app, {
      courseId,
      learnerCookie: learner.cookie,
      tutorCookie: tutor.cookie,
      scheduledStart: startIso,
      scheduledEnd: endIso,
      payIdemKey: "v5c-pay-2",
    });

    // 창 밖 시작 체크인 -> 409 CHECKIN_WINDOW_CLOSED
    const closedStart = await request(app.getHttpServer())
      .post(`/bookings/${bookingId}/check-ins`)
      .set("Cookie", [learner.cookie])
      .send({ kind: "start", code: "123456" })
      .expect(409);
    expect(closedStart.body.code).toBe("CHECKIN_WINDOW_CLOSED");

    // 마감 후 완료 확인 제출 -> 409 CHECKIN_WINDOW_CLOSED
    const closedConfirm = await request(app.getHttpServer())
      .post(`/sessions/${bookingId}/completion-confirmations`)
      .set("Cookie", [learner.cookie])
      .send({ decision: "positive" })
      .expect(409);
    expect(closedConfirm.body.code).toBe("CHECKIN_WINDOW_CLOSED");

    // completion-status 조회 시 ops_queue 전이 + safety_queue 항목 생성 (자동 완료·환불 없음)
    const statusRes = await request(app.getHttpServer())
      .get(`/bookings/${bookingId}/completion-status`)
      .set("Cookie", [learner.cookie])
      .expect(200);
    expect(statusRes.body.state).toBe("ops_queue");

    const bkDetail = await request(app.getHttpServer())
      .get(`/bookings/${bookingId}`)
      .set("Cookie", [learner.cookie])
      .expect(200);
    expect(bkDetail.body.booking.status).toBe("confirmed");
    expect(bkDetail.body.obligation.status).toBe("authorized");

    const queueRes = await request(app.getHttpServer())
      .get("/admin/safety-queue?state=open")
      .set("Cookie", [disputeOpCookie])
      .expect(200);
    const queued = queueRes.body.items.find(
      (item: { bookingId: string }) => item.bookingId === bookingId,
    );
    expect(queued).toBeDefined();
    expect(queued.kind).toBe("checkin_missing");
  });

  it("3. 튜터 노쇼 신고 -> disputed 전이 -> ops.dispute_resolution 권한 분리(403/200) -> 100% 환불 + strike + 감사 로그", async () => {
    const tutor = await registerAndLogin(app, {
      email: "v5c-noshow-tutor@example.com",
      displayName: "노쇼튜터",
      role: "tutor",
    });
    const learner = await registerAndLogin(app, {
      email: "v5c-noshow-learner@example.com",
      displayName: "피해학습자",
      role: "learner",
    });
    const courseId = await createPublishedCourse(app, tutor.cookie, "회로이론 노쇼", "v5c-c-3");

    // 25분 전 시작(튜터 노쇼 15분 유예 경과), 35분 후 종료
    const nowMs = Date.now();
    const startIso = new Date(nowMs - 25 * 60 * 1000).toISOString();
    const endIso = new Date(nowMs + 35 * 60 * 1000).toISOString();

    const { bookingId } = await createConfirmedBooking(app, {
      courseId,
      learnerCookie: learner.cookie,
      tutorCookie: tutor.cookie,
      scheduledStart: startIso,
      scheduledEnd: endIso,
      payIdemKey: "v5c-pay-3",
    });

    // 학습자가 이의 제기(튜터 노쇼)
    await request(app.getHttpServer())
      .post(`/sessions/${bookingId}/completion-confirmations`)
      .set("Cookie", [learner.cookie])
      .send({ decision: "issue", note: "튜터가 15분 이상 나타나지 않았습니다." })
      .expect(201);

    // 예약 상태가 disputed로 전이됨 확인
    const disputedDetail = await request(app.getHttpServer())
      .get(`/bookings/${bookingId}`)
      .set("Cookie", [learner.cookie])
      .expect(200);
    expect(disputedDetail.body.booking.status).toBe("disputed");

    // ops.dispute_resolution 없는 운영자(ops.finance 전용) 및 일반 유저 -> 403 FORBIDDEN
    await request(app.getHttpServer())
      .get("/admin/safety-queue")
      .set("Cookie", [learner.cookie])
      .expect(403);
    await request(app.getHttpServer())
      .get("/admin/safety-queue")
      .set("Cookie", [financeOnlyOpCookie])
      .expect(403);

    // ops.dispute_resolution 권한 운영자 조회 -> tutor_noshow 항목 확인
    const queueRes = await request(app.getHttpServer())
      .get("/admin/safety-queue?state=open")
      .set("Cookie", [disputeOpCookie])
      .expect(200);
    const noshowItem = queueRes.body.items.find(
      (item: { bookingId: string }) => item.bookingId === bookingId,
    );
    expect(noshowItem).toBeDefined();
    expect(noshowItem.kind).toBe("tutor_noshow");

    // ops.finance 운영자는 resolve 불가 (403)
    await request(app.getHttpServer())
      .post(`/admin/safety-queue/${noshowItem.id}/resolve`)
      .set("Cookie", [financeOnlyOpCookie])
      .send({ resolution: "refund", note: "권한 없음" })
      .expect(403);

    // ops.dispute_resolution 운영자가 100% 환불 해결
    const resolvedRes = await request(app.getHttpServer())
      .post(`/admin/safety-queue/${noshowItem.id}/resolve`)
      .set("Cookie", [disputeOpCookie])
      .send({ resolution: "refund", note: "체크인 미확인 튜터 노쇼 확정 전액 환불" })
      .expect(200);
    expect(resolvedRes.body.state).toBe("resolved");
    expect(resolvedRes.body.resolution.decision).toBe("refund");
    expect(resolvedRes.body.resolution.refundAmount).toBe(50000);

    // 예약 canceled, 납부 의무 refunded, 튜터 strike 1단계 기록, 감사 로그 기록 확인
    const afterDetail = await request(app.getHttpServer())
      .get(`/bookings/${bookingId}`)
      .set("Cookie", [learner.cookie])
      .expect(200);
    expect(afterDetail.body.booking.status).toBe("canceled");
    expect(afterDetail.body.obligation.status).toBe("refunded");

    const strikes = await safetyService.listNoShowStrikesByUser(tutor.userId);
    expect(strikes).toHaveLength(1);
    expect(strikes[0].strikeNumber).toBe(1);
    expect(strikes[0].action).toBe("warning_public");

    const audits = await adminAuditRepo.listByTarget(noshowItem.id);
    expect(audits).toHaveLength(1);
    expect(audits[0].actionType).toBe("safety_queue_resolve");
    expect(audits[0].decision).toBe("refund");
  });

  it("4. 일정·장소 변경 요청: 요청자 본인 403, 상대방 approve 시 booking 반영 + 시간 충돌 409 + 재결정 409", async () => {
    const tutor = await registerAndLogin(app, {
      email: "v5c-chg-tutor@example.com",
      displayName: "변경튜터",
      role: "tutor",
    });
    const learnerA = await registerAndLogin(app, {
      email: "v5c-chg-learner-a@example.com",
      displayName: "변경학습자A",
      role: "learner",
    });
    const learnerB = await registerAndLogin(app, {
      email: "v5c-chg-learner-b@example.com",
      displayName: "변경학습자B",
      role: "learner",
    });
    const courseId = await createPublishedCourse(app, tutor.cookie, "경제학원론 변경", "v5c-c-4");

    const baseStart = new Date(Date.now() + 72 * 60 * 60 * 1000);
    baseStart.setUTCMinutes(0, 0, 0);
    const slot1Start = baseStart.toISOString();
    const slot1End = new Date(baseStart.getTime() + 60 * 60 * 1000).toISOString();
    const slot2Start = new Date(baseStart.getTime() + 2 * 60 * 60 * 1000).toISOString();
    const slot2End = new Date(baseStart.getTime() + 3 * 60 * 60 * 1000).toISOString();
    const slot3Start = new Date(baseStart.getTime() + 4 * 60 * 60 * 1000).toISOString();
    const slot3End = new Date(baseStart.getTime() + 5 * 60 * 60 * 1000).toISOString();

    const bk1 = await createConfirmedBooking(app, {
      courseId,
      learnerCookie: learnerA.cookie,
      tutorCookie: tutor.cookie,
      scheduledStart: slot1Start,
      scheduledEnd: slot1End,
      payIdemKey: "v5c-pay-4a",
    });

    await createConfirmedBooking(app, {
      courseId,
      learnerCookie: learnerB.cookie,
      tutorCookie: tutor.cookie,
      scheduledStart: slot2Start,
      scheduledEnd: slot2End,
      payIdemKey: "v5c-pay-4b",
    });

    // 학습자A가 slot2(충돌 시간대)로 변경 요청 -> 요청 생성 자체는 되지만 booking은 아직 미변경
    const conflictReq = await request(app.getHttpServer())
      .post(`/bookings/${bk1.bookingId}/change-requests`)
      .set("Cookie", [learnerA.cookie])
      .send({
        scheduledStart: slot2Start,
        scheduledEnd: slot2End,
        location: "장전동 스터디카페",
        reason: "시험 일정 겹침",
      })
      .expect(201);
    expect(conflictReq.body.status).toBe("pending");

    // 요청자 본인이 승인 시도 -> 403 FORBIDDEN
    await request(app.getHttpServer())
      .post(`/bookings/${bk1.bookingId}/change-requests/${conflictReq.body.id}/decision`)
      .set("Cookie", [learnerA.cookie])
      .send({ decision: "approve" })
      .expect(403);

    // 상대방(튜터)이 충돌 시간대로 승인 시도 -> 409 SCHEDULE_CONFLICT
    const conflictApprove = await request(app.getHttpServer())
      .post(`/bookings/${bk1.bookingId}/change-requests/${conflictReq.body.id}/decision`)
      .set("Cookie", [tutor.cookie])
      .send({ decision: "approve" })
      .expect(409);
    expect(conflictApprove.body.code).toBe("SCHEDULE_CONFLICT");

    // 학습자A가 비충돌 시간대(slot3)로 새 변경 요청 -> 기존 pending은 superseded
    const validReq = await request(app.getHttpServer())
      .post(`/bookings/${bk1.bookingId}/change-requests`)
      .set("Cookie", [learnerA.cookie])
      .send({
        scheduledStart: slot3Start,
        scheduledEnd: slot3End,
        location: "부산대역 3번 출구 스터디룸",
        reason: "일정 조율",
      })
      .expect(201);

    const listRes = await request(app.getHttpServer())
      .get(`/bookings/${bk1.bookingId}/change-requests`)
      .set("Cookie", [tutor.cookie])
      .expect(200);
    expect(listRes.body.items).toHaveLength(2);
    expect(
      listRes.body.items.find((r: { id: string }) => r.id === conflictReq.body.id).status,
    ).toBe("superseded");

    // 상대방(튜터)이 approve -> booking 일정·장소 반영
    const approved = await request(app.getHttpServer())
      .post(`/bookings/${bk1.bookingId}/change-requests/${validReq.body.id}/decision`)
      .set("Cookie", [tutor.cookie])
      .send({ decision: "approve" })
      .expect(200);
    expect(approved.body.status).toBe("approved");

    const updatedBk = await request(app.getHttpServer())
      .get(`/bookings/${bk1.bookingId}`)
      .set("Cookie", [learnerA.cookie])
      .expect(200);
    expect(updatedBk.body.booking.scheduledStart).toBe(slot3Start);
    expect(updatedBk.body.booking.location).toBe("부산대역 3번 출구 스터디룸");

    // 이미 승인된 요청에 다시 결정 시도 -> 409 CHANGE_REQUEST_NOT_PENDING
    const alreadyDecided = await request(app.getHttpServer())
      .post(`/bookings/${bk1.bookingId}/change-requests/${validReq.body.id}/decision`)
      .set("Cookie", [tutor.cookie])
      .send({ decision: "reject" })
      .expect(409);
    expect(alreadyDecided.body.code).toBe("CHANGE_REQUEST_NOT_PENDING");
  });

  it("5. 연락처·계좌 필터(422 CONTACT_INFO_BLOCKED) + 워시 트레이딩 가드(동일 X-Device-Id 409 MATCHING_RESTRICTED + safety_queue)", async () => {
    const tutor = await registerAndLogin(app, {
      email: "v5c-wash-tutor@example.com",
      displayName: "워시튜터",
      role: "tutor",
    });
    const learner = await registerAndLogin(app, {
      email: "v5c-wash-learner@example.com",
      displayName: "워시학습자",
      role: "learner",
    });
    const courseId = await createPublishedCourse(app, tutor.cookie, "회계원리 가드", "v5c-c-5");

    const convRes = await request(app.getHttpServer())
      .post("/conversations")
      .set("Cookie", [learner.cookie])
      .send({ courseId })
      .expect(201);
    const convId: string = convRes.body.id;

    // 휴대폰 번호·카톡 ID·계좌번호 메시지 차단 (422 CONTACT_INFO_BLOCKED)
    const phoneBlocked = await request(app.getHttpServer())
      .post(`/conversations/${convId}/messages`)
      .set("Cookie", [learner.cookie])
      .send({ text: "제 번호 010-1234-5678로 연락주세요" })
      .expect(422);
    expect(phoneBlocked.body.code).toBe("CONTACT_INFO_BLOCKED");

    const kakaoBlocked = await request(app.getHttpServer())
      .post(`/conversations/${convId}/messages`)
      .set("Cookie", [learner.cookie])
      .send({ text: "카톡: mytutorid 로 먼저 얘기해요" })
      .expect(422);
    expect(kakaoBlocked.body.code).toBe("CONTACT_INFO_BLOCKED");

    const accountBlocked = await request(app.getHttpServer())
      .post(`/conversations/${convId}/messages`)
      .set("Cookie", [learner.cookie])
      .send({ text: "국민은행 123456-01-123456 으로 바로 보내드릴게요" })
      .expect(422);
    expect(accountBlocked.body.code).toBe("CONTACT_INFO_BLOCKED");

    // 정상 메시지는 통과
    await request(app.getHttpServer())
      .post(`/conversations/${convId}/messages`)
      .set("Cookie", [learner.cookie])
      .send({ text: "재무제표 분개 연습 위주로 부탁드립니다." })
      .expect(201);

    // 동일 X-Device-Id로 튜터가 제안 동의 + 학습자가 예약 생성 -> 409 MATCHING_RESTRICTED + safety_queue wash_trade 기록
    const sharedDevice = "device-shared-wash-001";
    const startIso = new Date(Date.now() + 96 * 60 * 60 * 1000).toISOString();
    const endIso = new Date(Date.now() + 97 * 60 * 60 * 1000).toISOString();

    const propRes = await request(app.getHttpServer())
      .post(`/conversations/${convId}/proposals`)
      .set("Cookie", [learner.cookie])
      .set("X-Device-Id", sharedDevice)
      .send({
        scheduledStart: startIso,
        scheduledEnd: endIso,
        location: "부산대 정문 카페",
        agreedPriceAmount: 45000,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/conversations/${convId}/proposals/${propRes.body.id}/agree`)
      .set("Cookie", [tutor.cookie])
      .set("X-Device-Id", sharedDevice)
      .expect(201);

    const washBlocked = await request(app.getHttpServer())
      .post("/bookings")
      .set("Cookie", [learner.cookie])
      .set("X-Device-Id", sharedDevice)
      .send({ conversationId: convId, proposalId: propRes.body.id })
      .expect(409);
    expect(washBlocked.body.code).toBe("MATCHING_RESTRICTED");

    const queueRes = await request(app.getHttpServer())
      .get("/admin/safety-queue?state=open")
      .set("Cookie", [disputeOpCookie])
      .expect(200);
    expect(
      queueRes.body.items.some(
        (item: { kind: string; bookingId: string }) =>
          item.kind === "wash_trade" && item.bookingId === `proposal:${propRes.body.id}`,
      ),
    ).toBe(true);
  });
});

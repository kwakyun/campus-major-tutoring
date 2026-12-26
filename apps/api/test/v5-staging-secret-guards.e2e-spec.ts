import "reflect-metadata";
import { createRequire } from "node:module";
import { Test, type TestingModule } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import cookieParser from "cookie-parser";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { SafetyRepositoryPort } from "../src/modules/safety/safety.repository.port";

const require = createRequire(import.meta.url);
const { AppModule } = require("../dist_app/app.module.js");
const { AllExceptionsFilter } = require("../dist_app/common/http-exception.filter.js");
const { SAFETY_REPOSITORY } = require("../dist_app/modules/safety/safety.repository.port.js");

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
    .send({ decision: "published", reason: "W6-C E2E 승인" })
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
      learningGoal: "W6-C 시크릿 가드 테스트 수업",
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

const TOUCHED_ENV_KEYS = [
  "APP_ENV",
  "AUTH_TEST_BYPASS",
  "SESSION_COOKIE_SECRET",
  "COMPLETION_ANCHOR_MODE",
  "COMPLETION_ANCHOR_CHAIN_ID",
  "CHECKIN_CODE_SECRET",
  "COMPLETION_PSEUDO_PEPPER",
  "POLICY_CHECKIN_MIN_ELAPSED_MIN",
  "POLICY_CHECKIN_REMINDER_BEFORE_MIN",
  "POLICY_CHECKIN_REMINDER_AFTER_MIN",
  "POLICY_TUTOR_NOSHOW_GRACE_MIN",
  "POLICY_DEPOSIT_RATE_PERCENT",
  "POLICY_POST_CONFIRM_WINDOW_HOURS",
  "POLICY_DISPUTE_GRACE_HOURS",
  "POLICY_CANCEL_FREE_HOURS_BEFORE",
  "POLICY_NOSHOW_STRIKE_LADDER",
  "POLICY_REPEAT_PAIR_BOOKING_CAP_PER_SEASON",
] as const;

function snapshotEnv(): Map<string, string | undefined> {
  return new Map(TOUCHED_ENV_KEYS.map((key) => [key, process.env[key]]));
}

function restoreEnv(snapshot: Map<string, string | undefined>): void {
  for (const [key, value] of snapshot) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

/** 시크릿 가드만 검증하도록 엄격 환경의 필수 정책값을 테스트용으로 채운다(운영 확정값 아님). */
function enterStrictEnv(appEnv: "staging" | "production"): void {
  Object.assign(process.env, {
    APP_ENV: appEnv,
    POLICY_CHECKIN_MIN_ELAPSED_MIN: "45",
    POLICY_CHECKIN_REMINDER_BEFORE_MIN: "5",
    POLICY_CHECKIN_REMINDER_AFTER_MIN: "10",
    POLICY_TUTOR_NOSHOW_GRACE_MIN: "15",
    POLICY_DEPOSIT_RATE_PERCENT: "20",
    POLICY_POST_CONFIRM_WINDOW_HOURS: "24",
    POLICY_DISPUTE_GRACE_HOURS: "48",
    POLICY_CANCEL_FREE_HOURS_BEFORE: "24",
    POLICY_NOSHOW_STRIKE_LADDER: '[{"strike":1,"action":"warning_public"}]',
    POLICY_REPEAT_PAIR_BOOKING_CAP_PER_SEASON: "2",
  });
}

describe("W6-C staging/production 시크릿 폴백 가드 E2E", () => {
  const originalEnv = snapshotEnv();
  let suiteEnv: Map<string, string | undefined>;
  let app: INestApplication;
  let safetyRepo: SafetyRepositoryPort;
  let seq = 0;

  beforeAll(async () => {
    for (const key of TOUCHED_ENV_KEYS) delete process.env[key];
    process.env.SESSION_COOKIE_SECRET = "w6c-test-only-session-secret-0123456789";
    process.env.COMPLETION_ANCHOR_MODE = "dry-run";
    process.env.COMPLETION_ANCHOR_CHAIN_ID = "84532";
    suiteEnv = snapshotEnv();

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.listen(0, "127.0.0.1");
    safetyRepo = moduleRef.get<SafetyRepositoryPort>(SAFETY_REPOSITORY, { strict: false });
  });

  afterEach(() => {
    restoreEnv(suiteEnv);
  });

  afterAll(async () => {
    await app?.close();
    restoreEnv(originalEnv);
  });

  /** local 환경에서 시작 체크인 창 안에 있는 결제 완료 예약을 만든다. */
  async function setupBooking() {
    seq += 1;
    const tutor = await registerAndLogin(app, {
      email: `w6c-tutor-${seq}@example.com`,
      displayName: `허구튜터${seq}`,
      role: "tutor",
    });
    const learner = await registerAndLogin(app, {
      email: `w6c-learner-${seq}@example.com`,
      displayName: `허구학습자${seq}`,
      role: "learner",
    });
    const courseId = await createPublishedCourse(app, tutor.cookie, "자료구조 가드", `w6c-c-${seq}`);
    const nowMs = Date.now();
    const { bookingId } = await createConfirmedBooking(app, {
      courseId,
      learnerCookie: learner.cookie,
      tutorCookie: tutor.cookie,
      scheduledStart: new Date(nowMs).toISOString(),
      scheduledEnd: new Date(nowMs + 60 * 60 * 1000).toISOString(),
      payIdemKey: `w6c-pay-${seq}`,
    });
    return { tutor, learner, bookingId };
  }

  const getStatus = (bookingId: string, cookie: string) =>
    request(app.getHttpServer())
      .get(`/bookings/${bookingId}/check-ins/status`)
      .set("Cookie", [cookie]);

  const submitStart = (bookingId: string, cookie: string, code: string) =>
    request(app.getHttpServer())
      .post(`/bookings/${bookingId}/check-ins`)
      .set("Cookie", [cookie])
      .send({ kind: "start", code });

  const confirmPositive = (bookingId: string, cookie: string) =>
    request(app.getHttpServer())
      .post(`/sessions/${bookingId}/completion-confirmations`)
      .set("Cookie", [cookie])
      .send({ decision: "positive" });

  it("1. staging + CHECKIN_CODE_SECRET 미설정 -> 상태 조회·제출·변경 승인 모두 409, 예약·체크인 미변경", async () => {
    const { tutor, learner, bookingId } = await setupBooking();
    const before = await getStatus(bookingId, learner.cookie).expect(200);
    const code: string = before.body.start.code;
    expect(code).toMatch(/^\d{6}$/);

    const changeRes = await request(app.getHttpServer())
      .post(`/bookings/${bookingId}/change-requests`)
      .set("Cookie", [learner.cookie])
      .send({ location: "부산대 도서관 스터디룸" })
      .expect(201);

    enterStrictEnv("staging");

    const statusRes = await getStatus(bookingId, learner.cookie).expect(409);
    expect(statusRes.body.code).toBe("CONDITION_NOT_MET");
    expect(statusRes.body.message).toContain("CHECKIN_CODE_SECRET");

    // 이미 저장된 코드의 올바른 값을 제출해도 거부되고 체크인 기록이 남지 않는다.
    const submitRes = await submitStart(bookingId, learner.cookie, code).expect(409);
    expect(submitRes.body.message).toContain("CHECKIN_CODE_SECRET");
    expect(await safetyRepo.listCheckInsByBooking(bookingId)).toHaveLength(0);

    const approveRes = await request(app.getHttpServer())
      .post(`/bookings/${bookingId}/change-requests/${changeRes.body.id}/decision`)
      .set("Cookie", [tutor.cookie])
      .send({ decision: "approve" })
      .expect(409);
    expect(approveRes.body.message).toContain("CHECKIN_CODE_SECRET");
    const detail = await request(app.getHttpServer())
      .get(`/bookings/${bookingId}`)
      .set("Cookie", [learner.cookie])
      .expect(200);
    expect(detail.body.booking.location).toBe("부산대 정문 스터디룸");
  });

  it("2. staging + CHECKIN_CODE_SECRET 32자 미만 -> 409, 32자면 통과", async () => {
    const { learner, bookingId } = await setupBooking();
    enterStrictEnv("staging");

    process.env.CHECKIN_CODE_SECRET = "x".repeat(31);
    const res = await getStatus(bookingId, learner.cookie).expect(409);
    expect(res.body.code).toBe("CONDITION_NOT_MET");
    expect(res.body.message).toContain("CHECKIN_CODE_SECRET");
    expect(res.body.message).not.toContain("x".repeat(31));

    // 32자 시크릿으로 새 코드를 만들면 정상 노출된다.
    delete process.env.APP_ENV;
    process.env.CHECKIN_CODE_SECRET = "x".repeat(32);
    const fresh = await setupBooking();
    enterStrictEnv("staging");
    const ok = await getStatus(fresh.bookingId, fresh.learner.cookie).expect(200);
    expect(ok.body.start.code).toMatch(/^\d{6}$/);
  });

  it("3. production + COMPLETION_PSEUDO_PEPPER 누락·32자 미만 + dry-run + 양측 positive -> 409, 앵커 0건, 설정 후 재시도 성공", async () => {
    const { tutor, learner, bookingId } = await setupBooking();
    enterStrictEnv("production");
    process.env.CHECKIN_CODE_SECRET = "c".repeat(32);

    await confirmPositive(bookingId, learner.cookie).expect(201);

    const missing = await confirmPositive(bookingId, tutor.cookie).expect(409);
    expect(missing.body.code).toBe("CONDITION_NOT_MET");
    expect(missing.body.message).toContain("COMPLETION_PSEUDO_PEPPER");

    process.env.COMPLETION_PSEUDO_PEPPER = "p".repeat(31);
    const short = await confirmPositive(bookingId, tutor.cookie).expect(409);
    expect(short.body.message).toContain("COMPLETION_PSEUDO_PEPPER");
    expect(await safetyRepo.findCompletionAnchorByBooking(bookingId)).toBeFalsy();

    process.env.COMPLETION_PSEUDO_PEPPER = "p".repeat(32);
    await confirmPositive(bookingId, tutor.cookie).expect(201);
    const anchor = await safetyRepo.findCompletionAnchorByBooking(bookingId);
    expect(anchor?.mode).toBe("dry-run");
    expect(anchor?.txHash).toBeNull();
  });

  it.each([undefined, "local", "test"])(
    "4. APP_ENV=%s + 시크릿 미설정 -> 기존 개발 상수 폴백 유지",
    async (appEnv) => {
      if (appEnv !== undefined) process.env.APP_ENV = appEnv;
      const { tutor, learner, bookingId } = await setupBooking();

      const status = await getStatus(bookingId, learner.cookie).expect(200);
      await submitStart(bookingId, learner.cookie, status.body.start.code).expect(201);

      await confirmPositive(bookingId, learner.cookie).expect(201);
      await confirmPositive(bookingId, tutor.cookie).expect(201);
      const anchor = await safetyRepo.findCompletionAnchorByBooking(bookingId);
      expect(anchor?.leafHash).toMatch(/^0x[0-9a-f]{64}$/i);
    },
  );
});

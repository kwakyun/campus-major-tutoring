import "reflect-metadata";
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import type { INestApplication } from "@nestjs/common";
import { Test, type TestingModule } from "@nestjs/testing";
import cookieParser from "cookie-parser";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { CompletionAnchorPort } from "../src/common/ports/completion-anchor.port";
import type { UserRepositoryPort } from "../src/modules/auth/user.repository.port";
import type { SafetyRepositoryPort } from "../src/modules/safety/safety.repository.port";

const require = createRequire(import.meta.url);
const { AppModule } = require("../dist_app/app.module.js");
const { AllExceptionsFilter } = require("../dist_app/common/http-exception.filter.js");
const { COMPLETION_ANCHOR } = require("../dist_app/common/ports/completion-anchor.port.js");
const { USER_REPOSITORY } = require("../dist_app/modules/auth/user.repository.port.js");
const { hashPassword } = require("../dist_app/modules/auth/password.util.js");
const { PAYMENT_GATEWAY } = require("../dist_app/modules/billing/payment-gateway.port.js");
const { TestEscrowPaymentGateway } = require(
  "../dist_app/modules/billing/test-escrow-payment.gateway.js",
);
const { SAFETY_REPOSITORY } = require("../dist_app/modules/safety/safety.repository.port.js");

const SEED_TUTOR_VERIFIED_COOKIE = "session=dev-tutor-verified";
const SAMPLE_PDF = Buffer.from(
  "%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n",
  "utf8",
);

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

async function registerUser(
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
      ...(params.role === "tutor" ? { freelancerNoticeAccepted: true } : {}),
    })
    .expect(201);
  return {
    userId: res.body.user.userId as string,
    cookie: extractSessionCookie(res.headers["set-cookie"]),
  };
}

async function createBooking(
  app: INestApplication,
  params: {
    learnerCookie: string;
    tutorCookie: string;
    courseId: string;
    offsetHours: number;
    payIdemKey?: string;
  },
): Promise<{ bookingId: string; conversationId: string }> {
  const server = app.getHttpServer();
  const convRes = await request(server)
    .post("/conversations")
    .set("Cookie", [params.learnerCookie])
    .send({ courseId: params.courseId })
    .expect((res) => {
      if (res.status !== 200 && res.status !== 201) {
        throw new Error(`Unexpected conversation status ${res.status}`);
      }
    });
  const conversationId: string = convRes.body.id;

  const startMs = Date.now() + params.offsetHours * 60 * 60 * 1000;
  const propRes = await request(server)
    .post(`/conversations/${conversationId}/proposals`)
    .set("Cookie", [params.learnerCookie])
    .send({
      scheduledStart: new Date(startMs).toISOString(),
      scheduledEnd: new Date(startMs + 60 * 60 * 1000).toISOString(),
      totalMinutes: 60,
      location: "부산대 정문 스터디룸",
      agreedPriceAmount: 40000,
      learningGoal: "V5 보안 가드 테스트",
    })
    .expect(201);

  await request(server)
    .post(`/conversations/${conversationId}/proposals/${propRes.body.id}/agree`)
    .set("Cookie", [params.tutorCookie])
    .expect(201);

  const bookingRes = await request(server)
    .post("/bookings")
    .set("Cookie", [params.learnerCookie])
    .send({ conversationId, proposalId: propRes.body.id })
    .expect(201);
  const bookingId: string = bookingRes.body.booking.id;

  if (params.payIdemKey) {
    await request(server)
      .post(`/bookings/${bookingId}/pay`)
      .set("Cookie", [params.learnerCookie])
      .set("Idempotency-Key", params.payIdemKey)
      .send({ paymentMethod: "card", freelancerNoticeAccepted: true })
      .expect(201);
  }

  return { bookingId, conversationId };
}

describe("V5-INT 보안 가드 E2E (AC-I9)", () => {
  let app: INestApplication;
  let moduleRef: TestingModule;
  let userRepo: UserRepositoryPort;
  let safetyRepo: SafetyRepositoryPort;
  let completionAnchor: CompletionAnchorPort;
  let tempStorageDir: string;
  let fetchSpy: ReturnType<typeof vi.spyOn>;

  const savedEnv = {
    APP_ENV: process.env.APP_ENV,
    AUTH_TEST_BYPASS: process.env.AUTH_TEST_BYPASS,
    PAYMENT_MODE: process.env.PAYMENT_MODE,
    AI_PROVIDER_MODE: process.env.AI_PROVIDER_MODE,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    STORAGE_MODE: process.env.STORAGE_MODE,
    STORAGE_LOCAL_DIR: process.env.STORAGE_LOCAL_DIR,
    COMPLETION_ANCHOR_MODE: process.env.COMPLETION_ANCHOR_MODE,
  };

  beforeAll(async () => {
    delete process.env.APP_ENV;
    delete process.env.AUTH_TEST_BYPASS;
    delete process.env.PAYMENT_MODE;
    delete process.env.GEMINI_API_KEY;
    delete process.env.COMPLETION_ANCHOR_MODE; // 기본값 off 검증
    process.env.AI_PROVIDER_MODE = "disabled";
    process.env.STORAGE_MODE = "local";

    tempStorageDir = await mkdtemp(path.join(os.tmpdir(), "cmt-v5-sec-guards-"));
    process.env.STORAGE_LOCAL_DIR = tempStorageDir;

    fetchSpy = vi.spyOn(globalThis, "fetch");

    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.listen(0, "127.0.0.1");

    userRepo = moduleRef.get<UserRepositoryPort>(USER_REPOSITORY, { strict: false });
    safetyRepo = moduleRef.get<SafetyRepositoryPort>(SAFETY_REPOSITORY, { strict: false });
    completionAnchor = moduleRef.get<CompletionAnchorPort>(COMPLETION_ANCHOR, { strict: false });
  });

  afterEach(() => {
    delete process.env.APP_ENV;
    delete process.env.PAYMENT_MODE;
    delete process.env.GEMINI_API_KEY;
    delete process.env.COMPLETION_ANCHOR_MODE;
    process.env.AI_PROVIDER_MODE = "disabled";
    process.env.STORAGE_MODE = "local";
    process.env.STORAGE_LOCAL_DIR = tempStorageDir;
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();

    if (tempStorageDir) {
      await rm(tempStorageDir, { recursive: true, force: true });
    }

    for (const [key, val] of Object.entries(savedEnv)) {
      if (val === undefined) delete process.env[key];
      else process.env[key] = val;
    }
  });

  it("1. 비참여자 방·체크인 접근 403 및 결제 전 첨부 403(ROOM_LOCKED)", async () => {
    const server = app.getHttpServer();
    const learner = await registerUser(app, {
      email: "v5sec-learner1@example.com",
      displayName: "보안학습자1",
      role: "learner",
    });
    const outsider = await registerUser(app, {
      email: "v5sec-outsider1@example.com",
      displayName: "비참여자1",
      role: "learner",
    });

    const { bookingId } = await createBooking(app, {
      learnerCookie: learner.cookie,
      tutorCookie: SEED_TUTOR_VERIFIED_COOKIE,
      courseId: "course-seed-cs-1",
      offsetHours: 24,
    });

    // 결제 전 첨부 403 ROOM_LOCKED
    const lockedUpload = await request(server)
      .post(`/rooms/${bookingId}/files`)
      .set("Cookie", [learner.cookie])
      .attach("file", SAMPLE_PDF, { filename: "prepay.pdf", contentType: "application/pdf" })
      .expect(403);
    expect(lockedUpload.body.code).toBe("ROOM_LOCKED");

    const lockedMsg = await request(server)
      .post(`/rooms/${bookingId}/messages`)
      .set("Cookie", [learner.cookie])
      .send({ text: "결제 전 메시지" })
      .expect(403);
    expect(lockedMsg.body.code).toBe("ROOM_LOCKED");

    // 결제 후 방 개설
    await request(server)
      .post(`/bookings/${bookingId}/pay`)
      .set("Cookie", [learner.cookie])
      .set("Idempotency-Key", "v5sec-pay-1")
      .send({ paymentMethod: "card", freelancerNoticeAccepted: true })
      .expect(201);

    const roomRes = await request(server)
      .get(`/bookings/${bookingId}/room`)
      .set("Cookie", [learner.cookie])
      .expect(200);
    const roomId: string = roomRes.body.roomId;

    // 비참여자 접근 403
    for (const targetUrl of [
      `/bookings/${bookingId}/room`,
      `/bookings/${bookingId}/check-ins/status`,
      `/rooms/${roomId}/messages`,
      `/rooms/${roomId}/files`,
      `/rooms/${roomId}/records`,
    ]) {
      const res = await request(server)
        .get(targetUrl)
        .set("Cookie", [outsider.cookie])
        .expect(403);
      expect(res.body.code).toBe("FORBIDDEN");
    }
  });

  it("2. archived(완료) 쓰기 409 ROOM_ARCHIVED 및 frozen(분쟁) 쓰기 409 ROOM_FROZEN (다운로드는 200 유지)", async () => {
    const server = app.getHttpServer();

    // (a) archived 케이스
    const learnerA = await registerUser(app, {
      email: "v5sec-arch-learner@example.com",
      displayName: "아카이브학습자",
      role: "learner",
    });
    const { bookingId: archBookingId } = await createBooking(app, {
      learnerCookie: learnerA.cookie,
      tutorCookie: SEED_TUTOR_VERIFIED_COOKIE,
      courseId: "course-seed-eng-1",
      offsetHours: 36,
      payIdemKey: "v5sec-pay-arch",
    });

    const archRoomRes = await request(server)
      .get(`/bookings/${archBookingId}/room`)
      .set("Cookie", [learnerA.cookie])
      .expect(200);
    const archRoomId: string = archRoomRes.body.roomId;

    const archFile = await request(server)
      .post(`/rooms/${archRoomId}/files`)
      .set("Cookie", [learnerA.cookie])
      .attach("file", SAMPLE_PDF, { filename: "arch.pdf", contentType: "application/pdf" })
      .expect(201);

    await request(server)
      .post(`/bookings/${archBookingId}/complete`)
      .set("Cookie", [SEED_TUTOR_VERIFIED_COOKIE])
      .expect(201);

    const archWriteMsg = await request(server)
      .post(`/rooms/${archRoomId}/messages`)
      .set("Cookie", [learnerA.cookie])
      .send({ text: "아카이브 차단 테스트" })
      .expect(409);
    expect(archWriteMsg.body.code).toBe("ROOM_ARCHIVED");

    const archWriteFile = await request(server)
      .post(`/rooms/${archRoomId}/files`)
      .set("Cookie", [learnerA.cookie])
      .attach("file", SAMPLE_PDF, { filename: "arch2.pdf", contentType: "application/pdf" })
      .expect(409);
    expect(archWriteFile.body.code).toBe("ROOM_ARCHIVED");

    await request(server)
      .get(`/rooms/${archRoomId}/files/${archFile.body.id}/download-url`)
      .set("Cookie", [learnerA.cookie])
      .expect(200);

    // (b) frozen 케이스 (이의 제기 -> disputed -> frozen)
    const learnerF = await registerUser(app, {
      email: "v5sec-frozen-learner@example.com",
      displayName: "동결학습자",
      role: "learner",
    });
    const { bookingId: frozenBookingId } = await createBooking(app, {
      learnerCookie: learnerF.cookie,
      tutorCookie: SEED_TUTOR_VERIFIED_COOKIE,
      courseId: "course-seed-career-1",
      offsetHours: 0,
      payIdemKey: "v5sec-pay-frozen",
    });

    const frozenRoomRes = await request(server)
      .get(`/bookings/${frozenBookingId}/room`)
      .set("Cookie", [learnerF.cookie])
      .expect(200);
    const frozenRoomId: string = frozenRoomRes.body.roomId;

    const frozenFile = await request(server)
      .post(`/rooms/${frozenRoomId}/files`)
      .set("Cookie", [learnerF.cookie])
      .attach("file", SAMPLE_PDF, { filename: "evidence.pdf", contentType: "application/pdf" })
      .expect(201);

    // 학습자 '문제가 있었어요'(issue) -> booking.status=disputed -> room.state=frozen
    await request(server)
      .post(`/sessions/${frozenBookingId}/completion-confirmations`)
      .set("Cookie", [learnerF.cookie])
      .send({ decision: "issue", note: "수업 미진행 분쟁 신고" })
      .expect(201);

    const frozenState = await request(server)
      .get(`/bookings/${frozenBookingId}/room`)
      .set("Cookie", [learnerF.cookie])
      .expect(200);
    expect(frozenState.body.state).toBe("frozen");

    const frozenWriteMsg = await request(server)
      .post(`/rooms/${frozenRoomId}/messages`)
      .set("Cookie", [learnerF.cookie])
      .send({ text: "동결 중 쓰기 시도" })
      .expect(409);
    expect(frozenWriteMsg.body.code).toBe("ROOM_FROZEN");

    const frozenWriteFile = await request(server)
      .post(`/rooms/${frozenRoomId}/files`)
      .set("Cookie", [learnerF.cookie])
      .attach("file", SAMPLE_PDF, { filename: "frozen2.pdf", contentType: "application/pdf" })
      .expect(409);
    expect(frozenWriteFile.body.code).toBe("ROOM_FROZEN");

    await request(server)
      .get(`/rooms/${frozenRoomId}/files/${frozenFile.body.id}/download-url`)
      .set("Cookie", [learnerF.cookie])
      .expect(200);
  });

  it("3. 안전 대기열 RBAC: ops.dispute_resolution 없음 전부 403, 보유 운영자만 200", async () => {
    const server = app.getHttpServer();
    const learner = await registerUser(app, {
      email: "v5sec-rbac-learner@example.com",
      displayName: "권한학생",
      role: "learner",
    });
    const tutor = await registerUser(app, {
      email: "v5sec-rbac-tutor@example.com",
      displayName: "권한튜터",
      role: "tutor",
    });

    await userRepo.createUser({
      email: "v5sec-finance-only@campus.ac.kr",
      displayName: "정산전용운영자",
      passwordHash: hashPassword("Password123!"),
      roles: ["operator"],
      identityVerificationStatus: "verified",
      schoolAffiliation: { campusId: null, affiliationType: "none" },
      operatorPermissions: ["ops.finance"],
    });
    const finLogin = await request(server)
      .post("/auth/login")
      .send({ email: "v5sec-finance-only@campus.ac.kr", password: "Password123!" })
      .expect(200);
    const finCookie = extractSessionCookie(finLogin.headers["set-cookie"]);

    await userRepo.createUser({
      email: "v5sec-dispute-op@campus.ac.kr",
      displayName: "분쟁전담운영자",
      passwordHash: hashPassword("Password123!"),
      roles: ["operator"],
      identityVerificationStatus: "verified",
      schoolAffiliation: { campusId: null, affiliationType: "none" },
      operatorPermissions: ["ops.dispute_resolution"],
    });
    const disputeLogin = await request(server)
      .post("/auth/login")
      .send({ email: "v5sec-dispute-op@campus.ac.kr", password: "Password123!" })
      .expect(200);
    const disputeCookie = extractSessionCookie(disputeLogin.headers["set-cookie"]);

    for (const unauthorized of [learner.cookie, tutor.cookie, finCookie]) {
      const listRes = await request(server)
        .get("/admin/safety-queue")
        .set("Cookie", [unauthorized])
        .expect(403);
      expect(listRes.body.code).toBe("FORBIDDEN");

      const resolveRes = await request(server)
        .post("/admin/safety-queue/sq-nonexistent/resolve")
        .set("Cookie", [unauthorized])
        .send({ resolution: "complete", note: "무단 시도" })
        .expect(403);
      expect(resolveRes.body.code).toBe("FORBIDDEN");
    }

    const okListRes = await request(server)
      .get("/admin/safety-queue")
      .set("Cookie", [disputeCookie])
      .expect(200);
    expect(Array.isArray(okListRes.body.items)).toBe(true);
  });

  it("4. PAYMENT_MODE=live 차단 · AI_PROVIDER_MODE=disabled 외부 호출 0 · COMPLETION_ANCHOR_MODE=off 기본(앵커 시도 0)", async () => {
    const server = app.getHttpServer();

    // (a) TestEscrowPaymentGateway 단독 바인딩 + PAYMENT_MODE=live 차단
    const gateway = moduleRef.get(PAYMENT_GATEWAY, { strict: false });
    expect(gateway).toBeInstanceOf(TestEscrowPaymentGateway);

    const learner = await registerUser(app, {
      email: "v5sec-live-learner@example.com",
      displayName: "실결제차단학생",
      role: "learner",
    });
    const tutor = await registerUser(app, {
      email: "v5sec-live-tutor@example.com",
      displayName: "실결제차단튜터",
      role: "tutor",
    });

    const { bookingId } = await createBooking(app, {
      learnerCookie: learner.cookie,
      tutorCookie: SEED_TUTOR_VERIFIED_COOKIE,
      courseId: "course-seed-group-1",
      offsetHours: 48,
    });

    process.env.PAYMENT_MODE = "live";
    const livePayRes = await request(server)
      .post(`/bookings/${bookingId}/pay`)
      .set("Cookie", [learner.cookie])
      .set("Idempotency-Key", "v5sec-live-pay")
      .send({ paymentMethod: "card", freelancerNoticeAccepted: true })
      .expect(409);
    expect(livePayRes.body.code).toBe("CONDITION_NOT_MET");

    const liveSubRes = await request(server)
      .post("/tutor/subscription/subscribe")
      .set("Cookie", [tutor.cookie])
      .send({ paymentMethod: "card" })
      .expect(409);
    expect(liveSubRes.body.code).toBe("CONDITION_NOT_MET");
    delete process.env.PAYMENT_MODE;

    // (b) AI_PROVIDER_MODE=disabled 외부 호출 0
    await request(server)
      .post("/tutor/subscription/subscribe")
      .set("Cookie", [tutor.cookie])
      .send({ paymentMethod: "card" })
      .expect(200);

    process.env.AI_PROVIDER_MODE = "disabled";
    const draftRes = await request(server)
      .post("/tutor/courses/curriculum/draft")
      .set("Cookie", [tutor.cookie])
      .send({ topic: "운영체제 프로세스 스케줄링", sessionCount: 3 })
      .expect(200);
    expect(draftRes.body.generatorVersion).toBe("rule-based-template-v2");
    expect(fetchSpy).not.toHaveBeenCalled();

    // (c) COMPLETION_ANCHOR_MODE=off 기본: 양측 positive 시에도 앵커 생성/시도 0건
    expect(completionAnchor.mode).toBe("off");

    const { bookingId: offBookingId } = await createBooking(app, {
      learnerCookie: learner.cookie,
      tutorCookie: SEED_TUTOR_VERIFIED_COOKIE,
      courseId: "course-seed-cs-1",
      offsetHours: 60,
      payIdemKey: "v5sec-off-pay",
    });

    await request(server)
      .post(`/sessions/${offBookingId}/completion-confirmations`)
      .set("Cookie", [learner.cookie])
      .send({ decision: "positive" })
      .expect(201);
    await request(server)
      .post(`/sessions/${offBookingId}/completion-confirmations`)
      .set("Cookie", [SEED_TUTOR_VERIFIED_COOKIE])
      .send({ decision: "positive" })
      .expect(201);

    const compStatus = await request(server)
      .get(`/bookings/${offBookingId}/completion-status`)
      .set("Cookie", [learner.cookie])
      .expect(200);
    expect(compStatus.body.state).toBe("both_positive");
    expect(compStatus.body.anchor).toEqual({
      mode: "off",
      leafHash: null,
      txHash: null,
      explorerUrl: null,
    });
    expect(await safetyRepo.findCompletionAnchorByBooking(offBookingId)).toBeUndefined();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("5. APP_ENV=production + STORAGE_MODE=local 부팅 거부", async () => {
    process.env.APP_ENV = "production";
    process.env.STORAGE_MODE = "local";
    process.env.SESSION_COOKIE_SECRET = "v5sec-prod-boot-test-secret-32bytes!";

    await expect(
      Test.createTestingModule({
        imports: [AppModule],
      }).compile(),
    ).rejects.toThrow(/STORAGE_MODE=local is forbidden/i);

    delete process.env.SESSION_COOKIE_SECRET;
  });
});

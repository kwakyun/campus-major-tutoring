import "reflect-metadata";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { Test, type TestingModule } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import cookieParser from "cookie-parser";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { UserRepositoryPort } from "../src/modules/auth/user.repository.port";
import type { BadgeLedgerService } from "../src/modules/badge-ledger/ledger/badge-ledger.service";
import type { SeasonBookingActivity } from "../src/modules/badge-ledger/ledger/badge-ledger.types";
import type { BillingService } from "../src/modules/billing/billing.service";

const require = createRequire(import.meta.url);
const { AppModule } = require("../dist_app/app.module.js");
const { AllExceptionsFilter } = require("../dist_app/common/http-exception.filter.js");
const { DomainError } = require("../dist_app/common/errors.js");
const {
  BASE_MAINNET_CHAIN_ID,
  BASE_SEPOLIA_CHAIN_ID,
} = require("../dist_app/common/ports/merkle-anchor.port.js");
const {
  SEASON_BADGE_ACTIVATION_MIN_TUTORS,
} = require("../dist_app/common/ports/season-badge.types.js");
const { USER_REPOSITORY } = require("../dist_app/modules/auth/user.repository.port.js");
const { hashPassword } = require("../dist_app/modules/auth/password.util.js");
const { PAYMENT_GATEWAY } = require("../dist_app/modules/billing/payment-gateway.port.js");
const { TestEscrowPaymentGateway } = require(
  "../dist_app/modules/billing/test-escrow-payment.gateway.js",
);
const { BillingService: BillingServiceCtor } = require(
  "../dist_app/modules/billing/billing.service.js",
);
const { evaluateTutorTier } = require(
  "../dist_app/modules/identity/tutor-tier.policy.js",
);
const { BadgeLedgerService: BadgeLedgerServiceCtor } = require(
  "../dist_app/modules/badge-ledger/ledger/badge-ledger.service.js",
);
const {
  assertAllowedAnchorChainId,
  SeasonMerkleAnchorAdapter,
} = require("../dist_app/modules/badge-ledger/anchor/merkle-anchor.adapter.js");
const { SEASON_BADGE_POLICY_V1_HASH } = require(
  "../dist_app/modules/badge-ledger/policy/season-badge-policy.js",
);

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

async function createPendingBooking(
  app: INestApplication,
  learnerCookie: string,
  courseId: string,
  tutorCookie: string,
): Promise<string> {
  const convRes = await request(app.getHttpServer())
    .post("/conversations")
    .set("Cookie", [learnerCookie])
    .send({ courseId })
    .expect(201);
  const conversationId: string = convRes.body.id;

  const startIso = new Date(Date.now() + 96 * 60 * 60 * 1000).toISOString();
  const endIso = new Date(Date.now() + 97 * 60 * 60 * 1000).toISOString();
  const propRes = await request(app.getHttpServer())
    .post(`/conversations/${conversationId}/proposals`)
    .set("Cookie", [tutorCookie])
    .send({
      scheduledStart: startIso,
      scheduledEnd: endIso,
      location: "온라인",
      agreedPriceAmount: 35000,
      learningGoal: "보안 가드 검증용 세션",
    })
    .expect(201);

  await request(app.getHttpServer())
    .post(`/conversations/${conversationId}/proposals/${propRes.body.id}/agree`)
    .set("Cookie", [learnerCookie])
    .expect(201);

  const bkRes = await request(app.getHttpServer())
    .post("/bookings")
    .set("Cookie", [learnerCookie])
    .send({ conversationId, proposalId: propRes.body.id })
    .expect(201);
  return bkRes.body.booking.id as string;
}

describe("V4 최종 W3 보안·프라이버시·거버넌스 가드 E2E", () => {
  let app: INestApplication;
  let moduleRef: TestingModule;
  let userRepo: UserRepositoryPort;
  let badgeLedgerService: BadgeLedgerService;
  let billingService: BillingService;
  let tmpStorageDir: string;
  let fetchSpy: ReturnType<typeof vi.spyOn>;

  const savedEnv = {
    APP_ENV: process.env.APP_ENV,
    PAYMENT_MODE: process.env.PAYMENT_MODE,
    AUTH_TEST_BYPASS: process.env.AUTH_TEST_BYPASS,
    AI_PROVIDER_MODE: process.env.AI_PROVIDER_MODE,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    TEXTBOOK_STORAGE_DIR: process.env.TEXTBOOK_STORAGE_DIR,
    SEASON_ANCHOR_MODE: process.env.SEASON_ANCHOR_MODE,
    SEASON_ANCHOR_CHAIN_ID: process.env.SEASON_ANCHOR_CHAIN_ID,
    SESSION_COOKIE_SECRET: process.env.SESSION_COOKIE_SECRET,
  };

  beforeAll(async () => {
    delete process.env.APP_ENV;
    delete process.env.PAYMENT_MODE;
    delete process.env.AUTH_TEST_BYPASS;
    delete process.env.GEMINI_API_KEY;
    delete process.env.SEASON_ANCHOR_MODE;
    delete process.env.SEASON_ANCHOR_CHAIN_ID;
    process.env.AI_PROVIDER_MODE = "disabled";

    tmpStorageDir = mkdtempSync(path.join(os.tmpdir(), "cmt-v4-w3-security-"));
    process.env.TEXTBOOK_STORAGE_DIR = tmpStorageDir;

    fetchSpy = vi.spyOn(globalThis, "fetch");

    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.listen(0, "127.0.0.1");

    userRepo = moduleRef.get<UserRepositoryPort>(USER_REPOSITORY, { strict: false });
    badgeLedgerService = moduleRef.get<BadgeLedgerService>(BadgeLedgerServiceCtor, {
      strict: false,
    });
    billingService = moduleRef.get<BillingService>(BillingServiceCtor, {
      strict: false,
    });
  });

  afterEach(() => {
    delete process.env.APP_ENV;
    delete process.env.PAYMENT_MODE;
    delete process.env.AUTH_TEST_BYPASS;
    delete process.env.GEMINI_API_KEY;
    delete process.env.SEASON_ANCHOR_MODE;
    delete process.env.SEASON_ANCHOR_CHAIN_ID;
    process.env.AI_PROVIDER_MODE = "disabled";
  });

  afterAll(async () => {
    await app.close();
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();

    rmSync(tmpStorageDir, { recursive: true, force: true });
    const defaultExportsDir = path.resolve(process.cwd(), "../../var/textbook-exports");
    if (existsSync(defaultExportsDir)) {
      rmSync(defaultExportsDir, { recursive: true, force: true });
    }

    for (const [key, val] of Object.entries(savedEnv)) {
      if (val === undefined) delete process.env[key];
      else process.env[key] = val;
    }
  });

  it("1. PAYMENT_MODE=live 차단: 결제·구독 승인 경로 0 및 TestEscrowPaymentGateway 단독 바인딩 확인", async () => {
    const gateway = moduleRef.get(PAYMENT_GATEWAY, { strict: false });
    expect(gateway).toBeInstanceOf(TestEscrowPaymentGateway);

    const learnerReg = await request(app.getHttpServer())
      .post("/auth/register")
      .send({
        email: "sec-live-learner@example.com",
        password: "Password123!",
        displayName: "허구결제학생",
        role: "learner",
      })
      .expect(201);
    const learnerCookie = extractSessionCookie(learnerReg.headers["set-cookie"]);

    const tutorReg = await request(app.getHttpServer())
      .post("/auth/register")
      .send({
        email: "sec-live-tutor@example.com",
        password: "Password123!",
        displayName: "허구결제튜터",
        role: "tutor",
        freelancerNoticeAccepted: true,
      })
      .expect(201);
    const tutorCookie = extractSessionCookie(tutorReg.headers["set-cookie"]);

    const bookingId = await createPendingBooking(
      app,
      learnerCookie,
      "course-seed-cs-1",
      "session=dev-tutor-verified",
    );

    process.env.PAYMENT_MODE = "live";

    // 예약 결제 경로 차단 (409 CONDITION_NOT_MET)
    const livePayRes = await request(app.getHttpServer())
      .post(`/bookings/${bookingId}/pay`)
      .set("Cookie", [learnerCookie])
      .set("Idempotency-Key", "sec-live-pay-1")
      .send({ paymentMethod: "card", freelancerNoticeAccepted: true })
      .expect(409);
    expect(livePayRes.body.code).toBe("CONDITION_NOT_MET");

    // 튜터 Pro 구독 결제 경로 차단 (409 CONDITION_NOT_MET)
    const liveSubRes = await request(app.getHttpServer())
      .post("/tutor/subscription/subscribe")
      .set("Cookie", [tutorCookie])
      .send({ paymentMethod: "card" })
      .expect(409);
    expect(liveSubRes.body.code).toBe("CONDITION_NOT_MET");

    // 게이트웨이 직접 호출도 모두 차단
    expect(() =>
      gateway.authorizeEscrow({
        bookingId: "bk-live",
        learnerId: "learner-live",
        amount: 30000,
        paymentMethod: "card",
        idempotencyKey: "k-live",
      }),
    ).toThrow(DomainError);
    expect(() => gateway.captureEscrow({ bookingId: "bk-live", amount: 30000 })).toThrow(DomainError);
    expect(() => gateway.refundEscrow({ bookingId: "bk-live", amount: 30000 })).toThrow(DomainError);
  });

  it("2. APP_ENV=production 가드: AUTH_TEST_BYPASS=true 부팅 차단 · dev-* 쿠키 거부 · TestEscrowPaymentGateway 차단", async () => {
    // (a) APP_ENV=production + AUTH_TEST_BYPASS=true -> 부팅(SessionGuard 초기화) 거부
    process.env.APP_ENV = "production";
    process.env.AUTH_TEST_BYPASS = "true";

    await expect(
      Test.createTestingModule({
        imports: [AppModule],
      }).compile(),
    ).rejects.toThrow(/AUTH_TEST_BYPASS=true는 production에서 허용되지 않습니다/);

    // (b) APP_ENV=production 정상 부팅 시 dev-* 쿠키 거부 & TestEscrowPaymentGateway 차단
    process.env.APP_ENV = "production";
    delete process.env.AUTH_TEST_BYPASS;
    process.env.SESSION_COOKIE_SECRET = "w3-security-test-prod-secret-32bytes!";

    const prodModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    const prodApp = prodModule.createNestApplication();
    prodApp.use(cookieParser());
    prodApp.useGlobalFilters(new AllExceptionsFilter());
    await prodApp.listen(0, "127.0.0.1");

    try {
      for (const devCookie of [
        "session=dev-learner-prep",
        "session=dev-tutor",
        "session=dev-tutor-verified",
        "session=dev-operator",
      ]) {
        const res = await request(prodApp.getHttpServer())
          .get("/auth/me")
          .set("Cookie", [devCookie])
          .expect(401);
        expect(res.body.code).toBe("UNAUTHENTICATED");
      }

      // 정식 서명 세션은 허용되지만, TestEscrowPaymentGateway 결제 경로는 production에서 차단(409)
      const tutorReg = await request(prodApp.getHttpServer())
        .post("/auth/register")
        .send({
          email: "sec-prod-tutor@example.com",
          password: "Password123!",
          displayName: "허구운영튜터",
          role: "tutor",
          freelancerNoticeAccepted: true,
        })
        .expect(201);
      const prodTutorCookie = extractSessionCookie(tutorReg.headers["set-cookie"]);

      const meRes = await request(prodApp.getHttpServer())
        .get("/auth/me")
        .set("Cookie", [prodTutorCookie])
        .expect(200);
      expect(meRes.body.userId).toBe(tutorReg.body.user.userId);

      const prodSubRes = await request(prodApp.getHttpServer())
        .post("/tutor/subscription/subscribe")
        .set("Cookie", [prodTutorCookie])
        .send({ paymentMethod: "card" })
        .expect(409);
      expect(prodSubRes.body.code).toBe("CONDITION_NOT_MET");
    } finally {
      await prodApp.close();
      delete process.env.SESSION_COOKIE_SECRET;
    }
  });

  it("3. AI_PROVIDER_MODE=disabled 외부 호출 0건 · SEASON_ANCHOR_MODE=off anchor() 오류 · 메인넷(8453) 거부", async () => {
    const tutorReg = await request(app.getHttpServer())
      .post("/auth/register")
      .send({
        email: "sec-ai-disabled@example.com",
        password: "Password123!",
        displayName: "허구AI튜터",
        role: "tutor",
        freelancerNoticeAccepted: true,
      })
      .expect(201);
    const tutorCookie = extractSessionCookie(tutorReg.headers["set-cookie"]);

    await request(app.getHttpServer())
      .post("/tutor/subscription/subscribe")
      .set("Cookie", [tutorCookie])
      .send({ paymentMethod: "card" })
      .expect(200);

    // AI_PROVIDER_MODE=disabled -> 폴백(rule-based-template-v2), fetch 호출 0건
    process.env.AI_PROVIDER_MODE = "disabled";
    delete process.env.GEMINI_API_KEY;
    const draftRes = await request(app.getHttpServer())
      .post("/tutor/courses/curriculum/draft")
      .set("Cookie", [tutorCookie])
      .send({ topic: "컴퓨터네트워크 라우팅", sessionCount: 3 })
      .expect(200);
    expect(draftRes.body.generatorVersion).toBe("rule-based-template-v2");
    expect(fetchSpy).not.toHaveBeenCalled();

    // AI_PROVIDER_MODE=gemini이지만 GEMINI_API_KEY 미설정 -> disabled와 동일하게 외부 호출 0건
    process.env.AI_PROVIDER_MODE = "gemini";
    delete process.env.GEMINI_API_KEY;
    const noKeyRes = await request(app.getHttpServer())
      .post("/tutor/courses/curriculum/draft")
      .set("Cookie", [tutorCookie])
      .send({ topic: "데이터베이스 트랜잭션", sessionCount: 3 })
      .expect(200);
    expect(noKeyRes.body.generatorVersion).toBe("rule-based-template-v2");
    expect(fetchSpy).not.toHaveBeenCalled();

    // SEASON_ANCHOR_MODE=off -> anchor() 호출 시 DomainError throw
    const offAdapter = new SeasonMerkleAnchorAdapter({ mode: "off" });
    const offPayload = offAdapter.buildPayload({
      seasonId: "2027-S1",
      seasonIdOnChain: 20271,
      merkleRoot: ("0x" + "1".repeat(64)) as `0x${string}`,
      policyHash: SEASON_BADGE_POLICY_V1_HASH,
      totalEligible: 30,
    });
    await expect(offAdapter.anchor(offPayload)).rejects.toThrow(DomainError);

    // Base Mainnet(chainId=8453) 거부 검증 (어댑터 함수 + env 생성 + HTTP API)
    expect(() => assertAllowedAnchorChainId(BASE_MAINNET_CHAIN_ID)).toThrow(DomainError);
    process.env.SEASON_ANCHOR_CHAIN_ID = String(BASE_MAINNET_CHAIN_ID);
    expect(() => new SeasonMerkleAnchorAdapter({ mode: "dry-run" })).toThrow(DomainError);
    delete process.env.SEASON_ANCHOR_CHAIN_ID;

    const dryAdapter = new SeasonMerkleAnchorAdapter({ mode: "dry-run" });
    await expect(
      dryAdapter.anchor({
        ...offPayload,
        chainId: BASE_MAINNET_CHAIN_ID as unknown as typeof BASE_SEPOLIA_CHAIN_ID,
      }),
    ).rejects.toThrow(DomainError);

    const badgeAdmin = await userRepo.createUser({
      email: "sec-mainnet-admin@fake-campus.ac.kr",
      displayName: "허구메인넷검사자",
      passwordHash: hashPassword("Password123!"),
      roles: ["operator"],
      identityVerificationStatus: "verified",
      schoolAffiliation: { campusId: null, affiliationType: "none" },
      operatorPermissions: ["ops.badge_admin" as unknown as "ops.audit"],
    });
    const loginRes = await request(app.getHttpServer())
      .post("/auth/login")
      .send({ email: "sec-mainnet-admin@fake-campus.ac.kr", password: "Password123!" })
      .expect(200);
    const badgeAdminCookie = extractSessionCookie(loginRes.headers["set-cookie"]);

    await badgeLedgerService.computeAndSaveSnapshot("2027-S2", badgeAdmin.userId, {
      rehearsal: true,
      activitiesOverride: [],
    });

    const mainnetApiRes = await request(app.getHttpServer())
      .post("/admin/seasons/2027-S2/anchor")
      .set("Cookie", [badgeAdminCookie])
      .send({ txHash: "0x" + "f".repeat(64), chainId: 8453 })
      .expect(400);
    expect(mainnetApiRes.body.code).toBe("VALIDATION_ERROR");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("4. ops.badge_admin 권한 없는 학습자·튜터·일반 운영자는 스냅샷/앵커 API 모두 403 FORBIDDEN", async () => {
    const learnerReg = await request(app.getHttpServer())
      .post("/auth/register")
      .send({
        email: "sec-rbac-learner@example.com",
        password: "Password123!",
        displayName: "허구권한학생",
        role: "learner",
      })
      .expect(201);
    const learnerCookie = extractSessionCookie(learnerReg.headers["set-cookie"]);

    const tutorReg = await request(app.getHttpServer())
      .post("/auth/register")
      .send({
        email: "sec-rbac-tutor@example.com",
        password: "Password123!",
        displayName: "허구권한튜터",
        role: "tutor",
        freelancerNoticeAccepted: true,
      })
      .expect(201);
    const tutorCookie = extractSessionCookie(tutorReg.headers["set-cookie"]);

    // 일반 운영자(ops.course_review만 보유, ops.badge_admin 없음)
    await userRepo.createUser({
      email: "sec-general-op@fake-campus.ac.kr",
      displayName: "허구일반운영자",
      passwordHash: hashPassword("Password123!"),
      roles: ["operator"],
      identityVerificationStatus: "verified",
      schoolAffiliation: { campusId: null, affiliationType: "none" },
      operatorPermissions: ["ops.course_review"],
    });
    const opLoginRes = await request(app.getHttpServer())
      .post("/auth/login")
      .send({ email: "sec-general-op@fake-campus.ac.kr", password: "Password123!" })
      .expect(200);
    const generalOpCookie = extractSessionCookie(opLoginRes.headers["set-cookie"]);

    const unauthorizedCookies = [
      learnerCookie,
      tutorCookie,
      generalOpCookie,
      "session=dev-operator",
    ];

    for (const cookie of unauthorizedCookies) {
      const snapPost = await request(app.getHttpServer())
        .post("/admin/seasons/2027-S1/snapshot")
        .set("Cookie", [cookie])
        .send({ rehearsal: true })
        .expect(403);
      expect(snapPost.body.code).toBe("FORBIDDEN");

      const snapGet = await request(app.getHttpServer())
        .get("/admin/seasons/2027-S1/snapshot")
        .set("Cookie", [cookie])
        .expect(403);
      expect(snapGet.body.code).toBe("FORBIDDEN");

      const anchorPost = await request(app.getHttpServer())
        .post("/admin/seasons/2027-S1/anchor")
        .set("Cookie", [cookie])
        .send({ txHash: "0x" + "2".repeat(64), chainId: 84532 })
        .expect(403);
      expect(anchorPost.body.code).toBe("FORBIDDEN");
    }
  });

  it("5. 시즌 배지는 V3 수수료 감면(1500/1300/1000/500 bps)에 영향을 주지 않는다", async () => {
    // V3 수수료 정책 테이블 고정 확인
    expect(evaluateTutorTier({ tutorId: "t-std", completedCount: 0, averageRating: null }).effectiveFeeBps).toBe(1500);
    expect(evaluateTutorTier({ tutorId: "t-brz", completedCount: 3, averageRating: 4.0 }).effectiveFeeBps).toBe(1300);
    expect(evaluateTutorTier({ tutorId: "t-slv", completedCount: 10, averageRating: 4.3 }).effectiveFeeBps).toBe(1000);
    expect(evaluateTutorTier({ tutorId: "t-gld", completedCount: 25, averageRating: 4.6 }).effectiveFeeBps).toBe(500);

    // 신규 튜터 등록 (결제 원장상 완료 0건 -> V3 standard 1500 bps)
    const tutorReg = await request(app.getHttpServer())
      .post("/auth/register")
      .send({
        email: "sec-fee-tutor@example.com",
        password: "Password123!",
        displayName: "허구수수료튜터",
        role: "tutor",
        freelancerNoticeAccepted: true,
      })
      .expect(201);
    const tutorId: string = tutorReg.body.user.userId;
    const tutorCookie = extractSessionCookie(tutorReg.headers["set-cookie"]);

    // 해당 튜터가 35명 활성 시즌에서 SEASON_TOP_1(상위 1%)을 획득·앵커 완료한 상황을 구성
    const activities: SeasonBookingActivity[] = [];
    for (let s = 1; s <= 5; s += 1) {
      activities.push({
        bookingId: `fee-sep-top1-${s}`,
        tutorId,
        learnerId: `fee-sep-learner-${s}`,
        status: "completed",
        totalMinutes: 60,
        completedAt: `2027-01-0${s}T10:00:00.000Z`,
      });
    }
    for (let i = 1; i <= 34; i += 1) {
      activities.push({
        bookingId: `fee-sep-other-${i}`,
        tutorId: `fee-sep-other-tutor-${i}`,
        learnerId: `fee-sep-other-learner-${i}`,
        status: "completed",
        totalMinutes: 60,
        completedAt: "2027-01-10T10:00:00.000Z",
      });
    }

    await badgeLedgerService.computeAndSaveSnapshot("2027-W", "sec-admin", {
      rehearsal: false,
      activitiesOverride: activities,
    });

    const publicBadges = await request(app.getHttpServer())
      .get(`/tutors/${tutorId}/season-badges`)
      .expect(200);
    expect(publicBadges.body.items[0]?.tierCode).toBe("SEASON_TOP_1");

    // 그럼에도 BillingService의 수수료율과 정산 요약은 V3 standard(1500 bps) 그대로 유지됨
    const settlementsRes = await request(app.getHttpServer())
      .get("/tutor/settlements")
      .set("Cookie", [tutorCookie])
      .expect(200);
    expect(settlementsRes.body.tier).toBe("standard");
    expect(settlementsRes.body.baseFeeBps).toBe(1500);
    expect(settlementsRes.body.discountBps).toBe(0);
    expect(settlementsRes.body.effectiveFeeBps).toBe(1500);

    const obligation = await billingService.createPaymentObligation({
      bookingId: "bk-fee-non-coupled-check",
      learnerId: "learner-fee-check",
      tutorId,
      agreedPriceAmount: 100000,
    });
    expect(obligation.tutorTier).toBe("standard");
    expect(obligation.effectiveFeeBps).toBe(1500);
    expect(obligation.educatorFeeAmount).toBe(15000);
    expect(obligation.tutorPayoutAmount).toBe(85000);
  });

  it("6. SEASON_BADGE_ACTIVATION_MIN_TUTORS(30) 미만 공개 배지 0건 및 공개 응답에 지갑·토큰ID·정책 원문 없음", async () => {
    expect(SEASON_BADGE_ACTIVATION_MIN_TUTORS).toBe(30);

    // 29명(30명 미만) 스냅샷 생성 -> shadow 강제, 공개 배지 0건
    const underThreshold: SeasonBookingActivity[] = Array.from({ length: 29 }, (_, idx) => ({
      bookingId: `under-bk-${idx}`,
      tutorId: `under-threshold-tutor-${idx}`,
      learnerId: `under-learner-${idx}`,
      status: "completed",
      totalMinutes: 60,
      completedAt: "2028-04-10T10:00:00.000Z",
    }));

    const shadowSnap = await badgeLedgerService.computeAndSaveSnapshot("2028-S1", "sec-admin", {
      rehearsal: false,
      activitiesOverride: underThreshold,
    });
    expect(shadowSnap.activityTutorCount).toBe(29);
    expect(shadowSnap.rehearsal).toBe(true);

    const underPublic = await request(app.getHttpServer())
      .get("/tutors/under-threshold-tutor-0/season-badges")
      .expect(200);
    expect(underPublic.body).toEqual({ items: [] });

    // 30명 충족 활성 스냅샷 + 앵커 -> 공개 응답에 지갑 주소·토큰 ID·정책 원문 없음
    const active30: SeasonBookingActivity[] = Array.from({ length: 30 }, (_, idx) => ({
      bookingId: `over-bk-${idx}`,
      tutorId: `over-threshold-tutor-${idx}`,
      learnerId: `over-learner-${idx}`,
      status: "completed",
      totalMinutes: 60,
      completedAt: "2028-10-10T10:00:00.000Z",
    }));

    await badgeLedgerService.computeAndSaveSnapshot("2028-S2", "sec-admin", {
      rehearsal: false,
      activitiesOverride: active30,
    });

    await badgeLedgerService.recordAnchorReceipt("2028-S2", "sec-admin", {
      txHash: "0x" + "9".repeat(64),
      chainId: 84532,
    });

    const overPublic = await request(app.getHttpServer())
      .get("/tutors/over-threshold-tutor-0/season-badges")
      .expect(200);
    expect(overPublic.body.items).toHaveLength(1);

    const badge = overPublic.body.items[0];
    expect("walletAddress" in badge).toBe(false);
    expect("wallet" in badge).toBe(false);
    expect("tokenId" in badge).toBe(false);
    expect("policyDocument" in badge).toBe(false);
    expect("policyText" in badge).toBe(false);
    expect("tutorPseudoId" in badge).toBe(false);
    expect("merkleProof" in badge).toBe(false);

    const serialized = JSON.stringify(overPublic.body);
    expect(serialized).not.toMatch(/(?<![0-9a-fA-F])0x[0-9a-fA-F]{40}(?![0-9a-fA-F])/);
    expect(serialized).not.toContain("이번 시즌 활동량 기준 상대 순위이며");
    expect(serialized).not.toContain("브론즈");
    expect(serialized).not.toContain("실버");
    expect(serialized).not.toContain("골드");

    // 사용하지 않는 상수 경고 방지용 참조
    expect(SEED_LIFE_ZONE_MAIN).toBeTruthy();
  });
});

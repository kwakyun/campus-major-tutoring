import "reflect-metadata";
import { createRequire } from "node:module";
import { Test, type TestingModule } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import cookieParser from "cookie-parser";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { UserRepositoryPort } from "../src/modules/auth/user.repository.port";
import type { BadgeLedgerService } from "../src/modules/badge-ledger/ledger/badge-ledger.service";
import type { SeasonBookingActivity } from "../src/modules/badge-ledger/ledger/badge-ledger.types";

const require = createRequire(import.meta.url);
const { AppModule } = require("../dist_app/app.module.js");
const { AllExceptionsFilter } = require("../dist_app/common/http-exception.filter.js");
const { USER_REPOSITORY } = require("../dist_app/modules/auth/user.repository.port.js");
const { hashPassword } = require("../dist_app/modules/auth/password.util.js");
const { BadgeLedgerService: BadgeLedgerServiceCtor } = require(
  "../dist_app/modules/badge-ledger/ledger/badge-ledger.service.js",
);

const SEED_LIFE_ZONE_MAIN = "00000000-0000-0000-0000-000000000101";
const SEED_SUBJECT_CS = "00000000-0000-0000-0000-000000000203";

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

describe("V4 W2-F 시즌 배지 원장 E2E (공개 API · ops.badge_admin 권한 분리 · 감사 로그 · Base Sepolia 앵커)", () => {
  let app: INestApplication;
  let moduleRef: TestingModule;
  let userRepo: UserRepositoryPort;
  let badgeLedgerService: BadgeLedgerService;
  let badgeAdminCookie: string;
  let badgeAdminUserId: string;

  beforeAll(async () => {
    delete process.env.APP_ENV;
    delete process.env.AUTH_TEST_BYPASS;
    delete process.env.SEASON_ANCHOR_MODE;

    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();

    userRepo = moduleRef.get<UserRepositoryPort>(USER_REPOSITORY, { strict: false });
    badgeLedgerService = moduleRef.get<BadgeLedgerService>(BadgeLedgerServiceCtor, {
      strict: false,
    });

    // ops.badge_admin 전용 운영자 생성 및 정식 로그인
    const created = await userRepo.createUser({
      email: "badge-admin@campus.ac.kr",
      displayName: "배지관리자",
      passwordHash: hashPassword("Password123!"),
      roles: ["operator"],
      identityVerificationStatus: "verified",
      schoolAffiliation: { campusId: null, affiliationType: "none" },
      operatorPermissions: ["ops.badge_admin" as unknown as "ops.audit"],
    });
    badgeAdminUserId = created.userId;

    const loginRes = await request(app.getHttpServer())
      .post("/auth/login")
      .send({ email: "badge-admin@campus.ac.kr", password: "Password123!" })
      .expect(200);
    badgeAdminCookie = extractSessionCookie(loginRes.headers["set-cookie"]);
  });

  afterAll(async () => {
    await app.close();
  });

  it("1. 권한 분리: 미인증 401, 일반 사용자 403, ops.badge_admin 없는 운영자(dev-operator) 403", async () => {
    await request(app.getHttpServer())
      .post("/admin/seasons/2027-S1/snapshot")
      .send({ rehearsal: true })
      .expect(401);

    await request(app.getHttpServer())
      .post("/admin/seasons/2027-S1/snapshot")
      .set("Cookie", "session=dev-tutor")
      .send({ rehearsal: true })
      .expect(403);

    // dev-operator는 일반 운영자이지만 ops.badge_admin 권한이 없음 -> 403 필수
    const noPermSnap = await request(app.getHttpServer())
      .post("/admin/seasons/2027-S1/snapshot")
      .set("Cookie", "session=dev-operator")
      .send({ rehearsal: true })
      .expect(403);
    expect(noPermSnap.body.code).toBe("FORBIDDEN");

    await request(app.getHttpServer())
      .get("/admin/seasons/2027-S1/snapshot")
      .set("Cookie", "session=dev-operator")
      .expect(403);

    await request(app.getHttpServer())
      .post("/admin/seasons/2027-S1/anchor")
      .set("Cookie", "session=dev-operator")
      .send({
        txHash: "0x" + "1".repeat(64),
        chainId: 84532,
      })
      .expect(403);
  });

  it("2. 공개 GET /seasons/current 및 실거래 완료 후 shadow 모드(30명 미만) 스냅샷·감사 로그 검증", async () => {
    const currentBefore = await request(app.getHttpServer())
      .get("/seasons/current")
      .expect(200);
    expect(currentBefore.body.seasonId).toMatch(/^\d{4}-(S[12]|W)$/);
    expect(currentBefore.body.policyVersion).toBe("season-badge-v1");
    expect(currentBefore.body.policyHash).toMatch(/^0x[0-9a-f]{64}$/);
    expect(currentBefore.body.activationStatus).toBe("shadow");

    // 실제 튜터·학생 거래 1건 완료 생성
    const tutorReg = await request(app.getHttpServer())
      .post("/auth/register")
      .send({
        email: "badge-e2e-tutor@example.com",
        password: "Password123!",
        displayName: "배지E2E튜터",
        role: "tutor",
        freelancerNoticeAccepted: true,
      })
      .expect(201);
    const tutorCookie = extractSessionCookie(tutorReg.headers["set-cookie"]);
    const tutorId = tutorReg.body.user.userId as string;

    const learnerReg = await request(app.getHttpServer())
      .post("/auth/register")
      .send({
        email: "badge-e2e-learner@example.com",
        password: "Password123!",
        displayName: "배지E2E학생",
        role: "learner",
      })
      .expect(201);
    const learnerCookie = extractSessionCookie(learnerReg.headers["set-cookie"]);

    const courseRes = await request(app.getHttpServer())
      .post("/tutor/courses")
      .set("Cookie", tutorCookie)
      .set("Idempotency-Key", "badge-e2e-course-1")
      .send({
        learningGoal: "운영체제 프로세스 스케줄링",
        subjectId: SEED_SUBJECT_CS,
        lifeZoneId: SEED_LIFE_ZONE_MAIN,
        targetAudience: "university_student",
        totalMinutes: 60,
        askingPrice: 35000,
      })
      .expect(201);
    const courseId = courseRes.body.id as string;

    await request(app.getHttpServer())
      .patch(`/tutor/courses/${courseId}`)
      .set("Cookie", tutorCookie)
      .send({ status: "pending_review" })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/admin/courses/${courseId}/review`)
      .set("Cookie", "session=dev-operator")
      .send({ decision: "published", reason: "E2E 승인" })
      .expect(201);

    const convRes = await request(app.getHttpServer())
      .post("/conversations")
      .set("Cookie", learnerCookie)
      .send({ courseId })
      .expect(201);
    const conversationId = convRes.body.id as string;

    const propRes = await request(app.getHttpServer())
      .post(`/conversations/${conversationId}/proposals`)
      .set("Cookie", tutorCookie)
      .send({
        scheduledStart: "2026-10-10T10:00:00.000Z",
        scheduledEnd: "2026-10-10T11:00:00.000Z",
        location: "온라인",
        agreedPriceAmount: 35000,
        learningGoal: "스케줄링 알고리즘 정리",
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/conversations/${conversationId}/proposals/${propRes.body.id}/agree`)
      .set("Cookie", learnerCookie)
      .expect(201);

    const bkRes = await request(app.getHttpServer())
      .post("/bookings")
      .set("Cookie", learnerCookie)
      .send({ conversationId, proposalId: propRes.body.id })
      .expect(201);
    const bookingId = bkRes.body.booking.id as string;

    await request(app.getHttpServer())
      .post(`/bookings/${bookingId}/pay`)
      .set("Cookie", learnerCookie)
      .set("Idempotency-Key", "badge-e2e-pay-1")
      .send({ paymentMethod: "card", freelancerNoticeAccepted: true })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/bookings/${bookingId}/complete`)
      .set("Cookie", learnerCookie)
      .expect(201);

    // ops.badge_admin이 현재 시즌 스냅샷 생성 -> 활동 튜터 30명 미만이므로 shadow(rehearsal=true)
    const currentSeasonId = currentBefore.body.seasonId as string;
    const snapRes = await request(app.getHttpServer())
      .post(`/admin/seasons/${currentSeasonId}/snapshot`)
      .set("Cookie", badgeAdminCookie)
      .send({ rehearsal: false })
      .expect(200);

    expect(snapRes.body.seasonId).toBe(currentSeasonId);
    expect(snapRes.body.rehearsal).toBe(true);
    expect(snapRes.body.activityTutorCount).toBeLessThan(30);
    expect(snapRes.body.status).toBe("computed");

    // shadow 모드이므로 공개 GET /tutors/:id/season-badges는 반드시 items: []
    const publicShadowBadges = await request(app.getHttpServer())
      .get(`/tutors/${tutorId}/season-badges`)
      .expect(200);
    expect(publicShadowBadges.body).toEqual({ items: [] });

    // 감사 로그 기록 확인
    const audits = badgeLedgerService.listAuditLogs();
    expect(audits.some((a) => a.actionType === "season_snapshot" && a.actorId === badgeAdminUserId)).toBe(
      true,
    );
  });

  it("3. 30명+ 활성 시즌 스냅샷 · Base Mainnet(8453) 거부 · Base Sepolia(84532) 앵커 · 공개 응답 지갑/토큰ID/PII 부재", async () => {
    // 존재하지 않는 시즌 스냅샷 조회 -> 404
    await request(app.getHttpServer())
      .get("/admin/seasons/2027-S1/snapshot")
      .set("Cookie", badgeAdminCookie)
      .expect(404);

    // 35명의 활동 튜터 데이터로 2027-S1 정식 스냅샷 생성 (활동 임계 30명 충족)
    const activeBookings: SeasonBookingActivity[] = [];
    for (let i = 1; i <= 35; i += 1) {
      const tutorId = `active-tutor-${String(i).padStart(2, "0")}`;
      const sessions = i <= 5 ? 4 : i <= 15 ? 2 : 1;
      for (let s = 1; s <= sessions; s += 1) {
        activeBookings.push({
          bookingId: `active-bk-${i}-${s}`,
          tutorId,
          learnerId: `active-learner-${i}-${s}`,
          status: "completed",
          totalMinutes: 60,
          completedAt: `2027-04-0${s}T10:00:00.000Z`,
        });
      }
    }

    await badgeLedgerService.computeAndSaveSnapshot("2027-S1", badgeAdminUserId, {
      rehearsal: false,
      reason: "E2E 35명 활성 시즌 검증",
      activitiesOverride: activeBookings,
    });

    const getSnapRes = await request(app.getHttpServer())
      .get("/admin/seasons/2027-S1/snapshot")
      .set("Cookie", badgeAdminCookie)
      .expect(200);
    expect(getSnapRes.body.rehearsal).toBe(false);
    expect(getSnapRes.body.activityTutorCount).toBe(35);
    expect(getSnapRes.body.totalEligible).toBe(35);
    expect(getSnapRes.body.status).toBe("computed");

    // 앵커 전 공개 배지 조회: 활성 시즌이므로 노출되되 verified=false
    const beforeAnchorPublic = await request(app.getHttpServer())
      .get("/tutors/active-tutor-01/season-badges")
      .expect(200);
    expect(beforeAnchorPublic.body.items).toHaveLength(1);
    expect(beforeAnchorPublic.body.items[0].tierCode).toBe("SEASON_TOP_1");
    expect(beforeAnchorPublic.body.items[0].verified).toBe(false);

    // Base Mainnet(8453) 즉시 거부 -> 400
    const mainnetReject = await request(app.getHttpServer())
      .post("/admin/seasons/2027-S1/anchor")
      .set("Cookie", badgeAdminCookie)
      .send({
        txHash: "0x" + "a".repeat(64),
        chainId: 8453,
      })
      .expect(400);
    expect(mainnetReject.body.code).toBe("VALIDATION_ERROR");

    // Base Sepolia(84532) 앵커 기록 성공 -> 200 status=anchored
    const txHash = "0x" + "b".repeat(64);
    const anchorRes = await request(app.getHttpServer())
      .post("/admin/seasons/2027-S1/anchor")
      .set("Cookie", badgeAdminCookie)
      .send({
        txHash,
        chainId: 84532,
        reason: "Base Sepolia 수동 앵커 영수증 기록",
      })
      .expect(200);
    expect(anchorRes.body.status).toBe("anchored");
    expect(anchorRes.body.anchor.txHash).toBe(txHash);
    expect(anchorRes.body.anchor.chainId).toBe(84532);
    expect(anchorRes.body.anchor.explorerUrl).toContain(txHash);

    // 중복 앵커 시도 -> 409
    await request(app.getHttpServer())
      .post("/admin/seasons/2027-S1/anchor")
      .set("Cookie", badgeAdminCookie)
      .send({
        txHash: "0x" + "c".repeat(64),
        chainId: 84532,
      })
      .expect(409);

    // 앵커 후 공개 배지: verified=true 및 지갑 주소·토큰 ID·정책 원문·가명 ID·증명 필드 부재 확인
    const afterAnchorPublic = await request(app.getHttpServer())
      .get("/tutors/active-tutor-01/season-badges")
      .expect(200);
    expect(afterAnchorPublic.body.items).toHaveLength(1);

    const badge = afterAnchorPublic.body.items[0];
    expect(badge.verified).toBe(true);
    expect(badge.anchorTxHash).toBe(txHash);
    expect(badge.tierName).toBe("마스터");
    expect(badge.percentileLabel).toBe("상위 1%");
    expect(badge.tierLabel).toBe("마스터 · 상위 1%");
    expect("walletAddress" in badge).toBe(false);
    expect("wallet" in badge).toBe(false);
    expect("tokenId" in badge).toBe(false);
    expect("policyDocument" in badge).toBe(false);
    expect("tutorPseudoId" in badge).toBe(false);
    expect("merkleProof" in badge).toBe(false);

    // 감사 로그에 season_anchor 기록 확인
    const audits = badgeLedgerService.listAuditLogs();
    expect(
      audits.some(
        (a) =>
          a.actionType === "season_anchor" &&
          a.seasonId === "2027-S1" &&
          a.actorId === badgeAdminUserId &&
          a.metadata.txHash === txHash,
      ),
    ).toBe(true);
  });
});

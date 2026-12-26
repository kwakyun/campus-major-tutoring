import "reflect-metadata";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { Test, type TestingModule } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import cookieParser from "cookie-parser";
import request from "supertest";
import { decodeFunctionData } from "viem";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type {
  PdfRendererPort,
  PdfRenderRequest,
  PdfRenderResult,
} from "../src/common/ports/pdf-renderer.port";
import type { UserRepositoryPort } from "../src/modules/auth/user.repository.port";
import type { BadgeLedgerService } from "../src/modules/badge-ledger/ledger/badge-ledger.service";
import type { SeasonBookingActivity } from "../src/modules/badge-ledger/ledger/badge-ledger.types";

const require = createRequire(import.meta.url);
const { AppModule } = require("../dist_app/app.module.js");
const { AllExceptionsFilter } = require("../dist_app/common/http-exception.filter.js");
const { PDF_RENDERER } = require("../dist_app/common/ports/pdf-renderer.port.js");
const { USER_REPOSITORY } = require("../dist_app/modules/auth/user.repository.port.js");
const { hashPassword } = require("../dist_app/modules/auth/password.util.js");
const { AiQuotaService } = require("../dist_app/modules/ai-studio/quota/ai-quota.service.js");
const { BadgeLedgerService: BadgeLedgerServiceCtor } = require(
  "../dist_app/modules/badge-ledger/ledger/badge-ledger.service.js",
);
const { SeasonMerkleAnchorAdapter } = require(
  "../dist_app/modules/badge-ledger/anchor/merkle-anchor.adapter.js",
);
const { SEASON_ANCHOR_ABI } = require(
  "../dist_app/modules/badge-ledger/anchor/season-anchor.abi.js",
);

const SEED_LIFE_ZONE_MAIN = "00000000-0000-0000-0000-000000000101";
const MINIMAL_PDF_BYTES = Buffer.from(
  "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/MediaBox[0 0 595 842]/Parent 2 0 R>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n",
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
  params: { email: string; displayName: string; role: "tutor" | "learner" },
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

describe("V4 최종 W3 전 구간 통합 E2E (탐색·예약·결제·후기 / AI 스튜디오 / 시즌 배지 원장)", () => {
  let app: INestApplication;
  let moduleRef: TestingModule;
  let quotaService: InstanceType<typeof AiQuotaService>;
  let badgeLedgerService: BadgeLedgerService;
  let userRepo: UserRepositoryPort;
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
  };

  beforeAll(async () => {
    delete process.env.APP_ENV;
    delete process.env.PAYMENT_MODE;
    delete process.env.AUTH_TEST_BYPASS;
    delete process.env.GEMINI_API_KEY;
    delete process.env.SEASON_ANCHOR_MODE;
    process.env.AI_PROVIDER_MODE = "disabled";

    tmpStorageDir = mkdtempSync(path.join(os.tmpdir(), "cmt-v4-w3-integration-"));
    process.env.TEXTBOOK_STORAGE_DIR = tmpStorageDir;

    fetchSpy = vi.spyOn(globalThis, "fetch");

    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.listen(0, "127.0.0.1");

    quotaService = moduleRef.get(AiQuotaService);
    badgeLedgerService = moduleRef.get<BadgeLedgerService>(BadgeLedgerServiceCtor, {
      strict: false,
    });
    userRepo = moduleRef.get<UserRepositoryPort>(USER_REPOSITORY, { strict: false });
  });

  afterEach(() => {
    process.env.AI_PROVIDER_MODE = "disabled";
    delete process.env.GEMINI_API_KEY;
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

  it("흐름 1: GET /courses?q=자구 → 수업 상세 → 학습 요청서(totalBudgetAmount) → 채팅·제안·동의 → 예약 → 모의결제 → 완료 → 후기", async () => {
    const learner = await registerUser(app, {
      email: "w3-flow1-learner@example.com",
      displayName: "허구학습자1",
      role: "learner",
    });

    // 1) 동의어 검색 GET /courses?q=자구 -> 자료구조 수업 노출
    const searchRes = await request(app.getHttpServer())
      .get("/courses")
      .query({ q: "자구" })
      .expect(200);

    expect(Array.isArray(searchRes.body.items)).toBe(true);
    const matchedCourse = searchRes.body.items.find(
      (item: { id: string; learningGoal: string }) =>
        item.id === "course-seed-cs-1" || item.learningGoal.includes("자료구조"),
    );
    expect(matchedCourse).toBeDefined();
    const courseId: string = matchedCourse.id;

    // 2) 수업 상세 GET /courses/:id
    const detailRes = await request(app.getHttpServer())
      .get(`/courses/${courseId}`)
      .expect(200);
    expect(detailRes.body.id).toBe(courseId);
    expect(detailRes.body.status).toBe("published");
    expect(detailRes.body.learningGoal).toContain("자료구조");

    // 3) 학습 요청서 생성 (totalBudgetAmount 단일 필드)
    const reqRes = await request(app.getHttpServer())
      .post("/learning-requests")
      .set("Cookie", [learner.cookie])
      .send({
        goal: "자료구조 트리·그래프 중간고사 대비 1:1 정리",
        lifeZoneId: SEED_LIFE_ZONE_MAIN,
        totalBudgetAmount: 150000,
      })
      .expect(201);
    expect(reqRes.body.totalBudgetAmount).toBe(150000);

    // 4) 채팅 생성 · 메시지 · 제안 · 동의 (course-seed-cs-1 소유자: seed-tutor-0003 / dev-tutor-verified)
    const convRes = await request(app.getHttpServer())
      .post("/conversations")
      .set("Cookie", [learner.cookie])
      .send({ courseId })
      .expect(201);
    const conversationId: string = convRes.body.id;

    await request(app.getHttpServer())
      .post(`/conversations/${conversationId}/messages`)
      .set("Cookie", [learner.cookie])
      .send({ text: "이진탐색트리와 BFS/DFS 구현 위주로 배우고 싶습니다." })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/conversations/${conversationId}/messages`)
      .set("Cookie", ["session=dev-tutor-verified"])
      .send({ text: "좋습니다. 60분 핵심 구현 세션으로 제안서 보내드리겠습니다." })
      .expect(201);

    const startIso = new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString();
    const endIso = new Date(Date.now() + 73 * 60 * 60 * 1000).toISOString();
    const propRes = await request(app.getHttpServer())
      .post(`/conversations/${conversationId}/proposals`)
      .set("Cookie", ["session=dev-tutor-verified"])
      .send({
        scheduledStart: startIso,
        scheduledEnd: endIso,
        location: "부산대 정문 인근 스터디룸",
        agreedPriceAmount: 40000,
        learningGoal: "자료구조 트리·그래프 핵심 구현",
      })
      .expect(201);
    const proposalId: string = propRes.body.id;

    const agreeRes = await request(app.getHttpServer())
      .post(`/conversations/${conversationId}/proposals/${proposalId}/agree`)
      .set("Cookie", [learner.cookie])
      .expect(201);
    expect(agreeRes.body.status).toBe("agreed");

    // 5) 예약 생성
    const bookingRes = await request(app.getHttpServer())
      .post("/bookings")
      .set("Cookie", [learner.cookie])
      .send({ conversationId, proposalId })
      .expect(201);
    const bookingId: string = bookingRes.body.booking.id;
    expect(bookingRes.body.booking.status).toBe("pending_payment");

    // 6) 모의결제 (pay)
    const payRes = await request(app.getHttpServer())
      .post(`/bookings/${bookingId}/pay`)
      .set("Cookie", [learner.cookie])
      .set("Idempotency-Key", "w3-flow1-pay-1")
      .send({ paymentMethod: "card", freelancerNoticeAccepted: true })
      .expect(201);
    expect(payRes.body.booking.status).toBe("confirmed");
    expect(payRes.body.booking.receiptNo).toMatch(/^RCP-/);
    expect(payRes.body.obligation.status).toBe("authorized");

    // 7) 수업 완료
    const completeRes = await request(app.getHttpServer())
      .post(`/bookings/${bookingId}/complete`)
      .set("Cookie", [learner.cookie])
      .expect(201);
    expect(completeRes.body.booking.status).toBe("completed");
    expect(completeRes.body.obligation.status).toBe("captured");

    // 8) 후기 작성 및 공개 조회
    const reviewRes = await request(app.getHttpServer())
      .post(`/bookings/${bookingId}/reviews`)
      .set("Cookie", [learner.cookie])
      .send({
        rating: 5,
        tags: ["설명 명확", "실습 중심"],
        comment: "트리 순회와 그래프 탐색 코드를 직접 구현해 이해가 빨랐습니다.",
      })
      .expect(201);
    expect(reviewRes.body.rating).toBe(5);

    const listReviewsRes = await request(app.getHttpServer())
      .get(`/courses/${courseId}/reviews`)
      .expect(200);
    expect(Array.isArray(listReviewsRes.body)).toBe(true);
    expect(
      listReviewsRes.body.some((r: { id: string }) => r.id === reviewRes.body.id),
    ).toBe(true);
  });

  it("흐름 2: Pro 구독(모의결제) → 커리큘럼 초안(stub, llm-agent-v3) → 21번째 429 AI_QUOTA_EXCEEDED → 교재 PDF 202·조회·다운로드(409/200)", async () => {
    const tutor = await registerUser(app, {
      email: "w3-flow2-tutor@example.com",
      displayName: "허구튜터2",
      role: "tutor",
    });

    // 1) Pro 월구독(모의결제, 월 9,900원)
    const subRes = await request(app.getHttpServer())
      .post("/tutor/subscription/subscribe")
      .set("Cookie", [tutor.cookie])
      .send({ paymentMethod: "card" })
      .expect(200);
    expect(subRes.body.planCode).toBe("pro_monthly");
    expect(subRes.body.monthlyPriceKrw).toBe(9900);
    expect(subRes.body.status).toBe("active");

    // 2) AI_PROVIDER_MODE=stub 커리큘럼 초안 생성
    process.env.AI_PROVIDER_MODE = "stub";
    const draftRes = await request(app.getHttpServer())
      .post("/tutor/courses/curriculum/draft")
      .set("Cookie", [tutor.cookie])
      .send({
        topic: "운영체제 동기화와 교착상태",
        sessionCount: 3,
      })
      .expect(200);
    expect(draftRes.body.generatorVersion).toBe("llm-agent-v3");
    expect(draftRes.body.label).toBe("AI 초안");
    expect(draftRes.body.quota.curriculumDraftUsed).toBe(1);
    expect(draftRes.body.quota.curriculumDraftLimit).toBe(20);

    // 3) 월 한도 20회 누적 후 21번째 요청 -> 429 AI_QUOTA_EXCEEDED
    const { periodStart } = quotaService.getCurrentPeriod();
    const earlierInMonth = new Date(new Date(periodStart).getTime() + 60_000).toISOString();
    for (let i = 0; i < 19; i += 1) {
      quotaService.recordUsage({
        tutorId: tutor.userId,
        task: "curriculum_draft",
        usageKind: "curriculumDraft",
        modelId: "gemini-3.1-flash-lite",
        inputTokens: 120,
        outputTokens: 180,
        estimatedCostKrw: 0,
        cached: false,
        succeeded: true,
        billable: true,
        createdAt: earlierInMonth,
      });
    }

    const quotaExceededRes = await request(app.getHttpServer())
      .post("/tutor/courses/curriculum/draft")
      .set("Cookie", [tutor.cookie])
      .send({ topic: "운영체제 가상메모리", sessionCount: 3 })
      .expect(429);
    expect(quotaExceededRes.body.code).toBe("AI_QUOTA_EXCEEDED");

    // 4) 교재 생성 파이프라인 (POST 202 -> GET 상태 -> 다운로드: ready면 200 %PDF-, 비-ready면 409 CONDITION_NOT_MET)
    const courseRes = await request(app.getHttpServer())
      .post("/tutor/courses")
      .set("Cookie", [tutor.cookie])
      .set("Idempotency-Key", "w3-flow2-course-1")
      .send({
        category: "it",
        customTopic: "운영체제 핵심 정리",
        lifeZoneId: SEED_LIFE_ZONE_MAIN,
        learningGoal: "운영체제 동기화·교착상태 핵심 개념과 예제 풀이",
        askingPrice: 45000,
        unitBreakdown: [
          { title: "1단원: 프로세스와 스레드", description: "컨텍스트 스위칭과 스케줄링" },
          { title: "2단원: 동기화 기법", description: "뮤텍스와 세마포어 원리" },
          { title: "3단원: 교착상태 회피", description: "은행원 알고리즘 예제" },
        ],
      })
      .expect(201);
    const courseId: string = courseRes.body.id;

    const exportRes = await request(app.getHttpServer())
      .post(`/tutor/courses/${courseId}/textbook-pdf`)
      .set("Cookie", [tutor.cookie])
      .send({ unitCount: 3 })
      .expect(202);
    const exportId: string = exportRes.body.exportId;
    expect(["qc_passed", "ready"]).toContain(exportRes.body.status);

    const statusRes = await request(app.getHttpServer())
      .get(`/tutor/courses/${courseId}/textbook-pdf/${exportId}`)
      .set("Cookie", [tutor.cookie])
      .expect(200);
    expect(statusRes.body.exportId).toBe(exportId);

    if (statusRes.body.status === "ready") {
      const dlRes = await request(app.getHttpServer())
        .get(`/tutor/courses/${courseId}/textbook-pdf/${exportId}/download`)
        .set("Cookie", [tutor.cookie])
        .buffer(true)
        .expect(200);
      expect(dlRes.headers["content-type"]).toContain("application/pdf");
      expect(Buffer.from(dlRes.body).toString("utf8", 0, 5)).toBe("%PDF-");
    } else {
      const notReadyRes = await request(app.getHttpServer())
        .get(`/tutor/courses/${courseId}/textbook-pdf/${exportId}/download`)
        .set("Cookie", [tutor.cookie])
        .expect(409);
      expect(notReadyRes.body.code).toBe("CONDITION_NOT_MET");
    }

    // 5) ready 상태 다운로드(200 %PDF-)도 Mock PdfRenderer로 확정 검증 (별도 바인딩 인스턴스)
    const readyDir = mkdtempSync(path.join(os.tmpdir(), "cmt-v4-w3-ready-pdf-"));
    const fakePdfRenderer: PdfRendererPort = {
      engine: "typst-mock",
      async render(req: PdfRenderRequest): Promise<PdfRenderResult> {
        const pdfPath = path.join(readyDir, `${req.exportId}.pdf`);
        writeFileSync(pdfPath, MINIMAL_PDF_BYTES);
        return {
          status: "ready",
          fileName: `${req.exportId}.pdf`,
          storageKey: pdfPath,
          pageCount: req.sections.length + 1,
          byteLength: MINIMAL_PDF_BYTES.byteLength,
          engineVersion: "typst-mock-0.14.2",
          qc: { passed: true, warnings: [], errors: [] },
        };
      },
    };

    const readyModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PDF_RENDERER)
      .useValue(fakePdfRenderer)
      .compile();

    const readyApp = readyModule.createNestApplication();
    readyApp.use(cookieParser());
    readyApp.useGlobalFilters(new AllExceptionsFilter());
    await readyApp.listen(0, "127.0.0.1");

    try {
      const readyTutor = await registerUser(readyApp, {
        email: "w3-flow2-ready-tutor@example.com",
        displayName: "허구PDF튜터",
        role: "tutor",
      });
      await request(readyApp.getHttpServer())
        .post("/tutor/subscription/subscribe")
        .set("Cookie", [readyTutor.cookie])
        .send({ paymentMethod: "card" })
        .expect(200);

      const readyCourseRes = await request(readyApp.getHttpServer())
        .post("/tutor/courses")
        .set("Cookie", [readyTutor.cookie])
        .set("Idempotency-Key", "w3-flow2-ready-course-1")
        .send({
          category: "it",
          customTopic: "알고리즘 그래프 이론",
          lifeZoneId: SEED_LIFE_ZONE_MAIN,
          learningGoal: "최단경로와 최소신장트리 핵심 정리",
          askingPrice: 40000,
          unitBreakdown: [
            { title: "1단원: 그래프 탐색", description: "BFS와 DFS" },
            { title: "2단원: 최단경로", description: "다익스트라와 벨만포드" },
          ],
        })
        .expect(201);

      const readyExportRes = await request(readyApp.getHttpServer())
        .post(`/tutor/courses/${readyCourseRes.body.id}/textbook-pdf`)
        .set("Cookie", [readyTutor.cookie])
        .send({ unitCount: 2 })
        .expect(202);
      expect(readyExportRes.body.status).toBe("ready");

      const readyDlRes = await request(readyApp.getHttpServer())
        .get(`/tutor/courses/${readyCourseRes.body.id}/textbook-pdf/${readyExportRes.body.exportId}/download`)
        .set("Cookie", [readyTutor.cookie])
        .buffer(true)
        .expect(200);
      expect(readyDlRes.headers["content-type"]).toContain("application/pdf");
      expect(Buffer.from(readyDlRes.body).toString("utf8", 0, 5)).toBe("%PDF-");
    } finally {
      await readyApp.close();
      rmSync(readyDir, { recursive: true, force: true });
    }
  });

  it("흐름 3: 시즌 스냅샷(ops.badge_admin, shadow) → policyHash → 머클·앵커 dry-run payload → 공개 배지(30명 미만 [] / 30명+ 노출)", async () => {
    // ops.badge_admin 권한 운영자 생성 및 로그인
    const badgeAdmin = await userRepo.createUser({
      email: "w3-badge-admin@fake-campus.ac.kr",
      displayName: "허구배지관리자",
      passwordHash: hashPassword("Password123!"),
      roles: ["operator"],
      identityVerificationStatus: "verified",
      schoolAffiliation: { campusId: null, affiliationType: "none" },
      operatorPermissions: ["ops.badge_admin" as unknown as "ops.audit"],
    });

    const loginRes = await request(app.getHttpServer())
      .post("/auth/login")
      .send({ email: "w3-badge-admin@fake-campus.ac.kr", password: "Password123!" })
      .expect(200);
    const adminCookie = extractSessionCookie(loginRes.headers["set-cookie"]);

    // 1) 현재 시즌 조회 & shadow 스냅샷 생성 (활동 튜터 < 30명)
    const currentRes = await request(app.getHttpServer())
      .get("/seasons/current")
      .expect(200);
    const currentSeasonId: string = currentRes.body.seasonId;
    expect(currentRes.body.activationStatus).toBe("shadow");
    expect(currentRes.body.policyHash).toMatch(/^0x[0-9a-f]{64}$/);

    const shadowSnapRes = await request(app.getHttpServer())
      .post(`/admin/seasons/${currentSeasonId}/snapshot`)
      .set("Cookie", [adminCookie])
      .send({ rehearsal: false, reason: "W3 통합 shadow 스냅샷 검증" })
      .expect(200);
    expect(shadowSnapRes.body.rehearsal).toBe(true);
    expect(shadowSnapRes.body.activityTutorCount).toBeLessThan(30);
    expect(shadowSnapRes.body.policyHash).toBe(currentRes.body.policyHash);
    expect(shadowSnapRes.body.merkleRoot).toMatch(/^0x[0-9a-f]{64}$/);

    // 2) 머클·앵커 dry-run payload 검증 (네트워크 호출 0)
    const shadowDetail = badgeLedgerService.getAdminSnapshotDetail(currentSeasonId);
    const dryAdapter = new SeasonMerkleAnchorAdapter({ mode: "dry-run" });
    const dryPayload = dryAdapter.buildPayload({
      seasonId: shadowDetail.snapshot.seasonId,
      seasonIdOnChain: shadowDetail.seasonIdOnChain,
      merkleRoot: shadowDetail.snapshot.merkleRoot as `0x${string}`,
      policyHash: shadowDetail.snapshot.policyHash as `0x${string}`,
      totalEligible: shadowDetail.snapshot.totalEligible,
    });
    expect(dryPayload.chainId).toBe(84532);
    expect(dryPayload.functionName).toBe("commitSeason");
    expect(dryPayload.calldata).toMatch(/^0x[0-9a-f]+$/);

    const decoded = decodeFunctionData({
      abi: SEASON_ANCHOR_ABI,
      data: dryPayload.calldata!,
    });
    expect(decoded.functionName).toBe("commitSeason");
    expect(decoded.args).toEqual([
      shadowDetail.seasonIdOnChain,
      shadowDetail.snapshot.merkleRoot,
      shadowDetail.snapshot.policyHash,
      shadowDetail.snapshot.totalEligible,
    ]);

    const dryReceipt = await dryAdapter.anchor(dryPayload);
    expect(dryReceipt.chainId).toBe(84532);
    expect(dryReceipt.txHash).toMatch(/^0x[0-9a-f]{64}$/);

    // 3) 30명 미만 shadow 모드에서 공개 배지 조회 -> items: []
    const shadowPublicRes = await request(app.getHttpServer())
      .get("/tutors/seed-tutor-0003/season-badges")
      .expect(200);
    expect(shadowPublicRes.body).toEqual({ items: [] });

    // 4) 30명 이상(32명) 활성 조건 시 정식 스냅샷 + 앵커 기록 -> 공개 배지 노출 검증
    const activeActivities: SeasonBookingActivity[] = [];
    for (let i = 1; i <= 32; i += 1) {
      const tutorId = `w3-active-tutor-${String(i).padStart(2, "0")}`;
      const sessions = i <= 3 ? 4 : i <= 12 ? 2 : 1;
      for (let s = 1; s <= sessions; s += 1) {
        activeActivities.push({
          bookingId: `w3-active-bk-${i}-${s}`,
          tutorId,
          learnerId: `w3-active-learner-${i}-${s}`,
          status: "completed",
          totalMinutes: 60,
          completedAt: `2027-05-0${s}T10:00:00.000Z`,
        });
      }
    }

    const activeSnapshot = await badgeLedgerService.computeAndSaveSnapshot("2027-S1", badgeAdmin.userId, {
      rehearsal: false,
      reason: "W3 32명 활성 시즌 통합 검증",
      activitiesOverride: activeActivities,
    });
    expect(activeSnapshot.rehearsal).toBe(false);
    expect(activeSnapshot.activityTutorCount).toBe(32);
    expect(activeSnapshot.totalEligible).toBe(32);

    const txHash = "0x" + "e".repeat(64);
    const anchoredRes = await request(app.getHttpServer())
      .post("/admin/seasons/2027-S1/anchor")
      .set("Cookie", [adminCookie])
      .send({ txHash, chainId: 84532, reason: "W3 Base Sepolia 앵커 검증" })
      .expect(200);
    expect(anchoredRes.body.status).toBe("anchored");

    const activePublicRes = await request(app.getHttpServer())
      .get("/tutors/w3-active-tutor-01/season-badges")
      .expect(200);
    expect(activePublicRes.body.items).toHaveLength(1);
    expect(activePublicRes.body.items[0].seasonId).toBe("2027-S1");
    expect(activePublicRes.body.items[0].tierCode).toBe("SEASON_TOP_1");
    expect(activePublicRes.body.items[0].tierName).toBe("마스터");
    expect(activePublicRes.body.items[0].percentileLabel).toBe("상위 1%");
    expect(activePublicRes.body.items[0].tierLabel).toBe("마스터 · 상위 1%");
    expect(activePublicRes.body.items[0].verified).toBe(true);
    expect(activePublicRes.body.items[0].anchorTxHash).toBe(txHash);
  });
});

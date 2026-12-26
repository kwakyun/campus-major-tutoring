import "reflect-metadata";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { Test, type TestingModule } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import cookieParser from "cookie-parser";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type {
  PdfRendererPort,
  PdfRenderRequest,
  PdfRenderResult,
} from "../src/common/ports/pdf-renderer.port";

const require = createRequire(import.meta.url);
const { AppModule } = require("../dist_app/app.module.js");
const { AllExceptionsFilter } = require("../dist_app/common/http-exception.filter.js");
const { PDF_RENDERER } = require("../dist_app/common/ports/pdf-renderer.port.js");
const { AiQuotaService } = require("../dist_app/modules/ai-studio/quota/ai-quota.service.js");
const { TextbookPdfService } = require("../dist_app/modules/ai-studio/textbook/textbook-pdf.service.js");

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
      freelancerNoticeAccepted: true,
    })
    .expect(201);

  return {
    userId: res.body.user.userId,
    cookie: extractSessionCookie(res.headers["set-cookie"]),
  };
}

async function subscribePro(app: INestApplication, cookie: string): Promise<void> {
  await request(app.getHttpServer())
    .post("/tutor/subscription/subscribe")
    .set("Cookie", [cookie])
    .send({ paymentMethod: "card" })
    .expect(200);
}

async function createTutorCourse(
  app: INestApplication,
  cookie: string,
  topic: string,
): Promise<string> {
  const res = await request(app.getHttpServer())
    .post("/tutor/courses")
    .set("Cookie", [cookie])
    .set("Idempotency-Key", `v4-ai-course-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`)
    .send({
      category: "it",
      customTopic: topic,
      lifeZoneId: SEED_LIFE_ZONE_MAIN,
      learningGoal: `${topic} 핵심 정리 및 실전 과제 완성`,
      askingPrice: 40000,
      unitBreakdown: [
        { title: "1단원: 핵심 개념", description: "기초 이론과 용어 정리" },
        { title: "2단원: 기초 실습", description: "예제 기반 단계별 실습" },
        { title: "3단원: 실전 응용", description: "과제 문제 풀이 및 피드백" },
      ],
    })
    .expect(201);
  return res.body.id;
}

describe("V4 AI 스튜디오 E2E (프로바이더·쿼터 20/2·하드캡 30/3·커리큘럼·교재 PDF·수요 인사이트)", () => {
  let app: INestApplication;
  let moduleRef: TestingModule;
  let quotaService: InstanceType<typeof AiQuotaService>;
  let textbookService: InstanceType<typeof TextbookPdfService>;
  let tmpStorageDir: string;
  let fetchSpy: ReturnType<typeof vi.spyOn>;

  const savedProviderMode = process.env.AI_PROVIDER_MODE;
  const savedGeminiKey = process.env.GEMINI_API_KEY;
  const savedStorageDir = process.env.TEXTBOOK_STORAGE_DIR;

  beforeAll(async () => {
    delete process.env.APP_ENV;
    delete process.env.AUTH_TEST_BYPASS;
    delete process.env.GEMINI_API_KEY;
    process.env.AI_PROVIDER_MODE = "disabled";

    tmpStorageDir = mkdtempSync(path.join(os.tmpdir(), "cmt-v4-ai-e2e-"));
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
    textbookService = moduleRef.get(TextbookPdfService);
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

    if (savedProviderMode === undefined) delete process.env.AI_PROVIDER_MODE;
    else process.env.AI_PROVIDER_MODE = savedProviderMode;

    if (savedGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = savedGeminiKey;

    if (savedStorageDir === undefined) delete process.env.TEXTBOOK_STORAGE_DIR;
    else process.env.TEXTBOOK_STORAGE_DIR = savedStorageDir;
  });

  it("무료 튜터는 커리큘럼 초안·수요 인사이트·교재 PDF 모두 403 FORBIDDEN, ai-usage는 조회 가능", async () => {
    const freeTutor = await registerUser(app, {
      email: "v4-free-tutor@example.com",
      displayName: "무료튜터",
      role: "tutor",
    });
    const courseId = await createTutorCourse(app, freeTutor.cookie, "운영체제 프로세스");

    await request(app.getHttpServer())
      .post("/tutor/courses/curriculum/draft")
      .set("Cookie", [freeTutor.cookie])
      .send({ topic: "운영체제", sessionCount: 3 })
      .expect(403);

    await request(app.getHttpServer())
      .get("/tutor/demand-insights")
      .set("Cookie", [freeTutor.cookie])
      .expect(403);

    await request(app.getHttpServer())
      .post(`/tutor/courses/${courseId}/textbook-pdf`)
      .set("Cookie", [freeTutor.cookie])
      .send({ unitCount: 3 })
      .expect(403);

    const usageRes = await request(app.getHttpServer())
      .get("/tutor/ai-usage")
      .set("Cookie", [freeTutor.cookie])
      .expect(200);

    expect(usageRes.body.curriculumDraft).toEqual({
      used: 0,
      monthlyLimit: 20,
      hardCap: 30,
    });
    expect(usageRes.body.textbook).toEqual({
      used: 0,
      monthlyLimit: 2,
      hardCap: 3,
    });
  });

  it("disabled 모드 폴백은 rule-based-template-v2 + 기본 초안(무료)를 반환하고 쿼터를 차감하지 않는다", async () => {
    const tutor = await registerUser(app, {
      email: "v4-disabled-tutor@example.com",
      displayName: "폴백튜터",
      role: "tutor",
    });
    await subscribePro(app, tutor.cookie);

    process.env.AI_PROVIDER_MODE = "disabled";
    const draftRes = await request(app.getHttpServer())
      .post("/tutor/courses/curriculum/draft")
      .set("Cookie", [tutor.cookie])
      .send({
        topic: "선형대수학 고유값",
        sourceMaterial: "1. 행렬식\n2. 고유값과 고유벡터\n3. 대각화",
        sessionCount: 3,
      })
      .expect(200);

    expect(draftRes.body.generatorVersion).toBe("rule-based-template-v2");
    expect(draftRes.body.label).toBe("기본 초안(무료)");
    expect(draftRes.body.curriculumSource).toBe("ai_generated");
    expect(draftRes.body.unitBreakdown).toHaveLength(3);
    expect(draftRes.body.quota.curriculumDraftUsed).toBe(0);
    expect(draftRes.body.quota.curriculumDraftLimit).toBe(20);

    const usageRes = await request(app.getHttpServer())
      .get("/tutor/ai-usage")
      .set("Cookie", [tutor.cookie])
      .expect(200);
    expect(usageRes.body.curriculumDraft.used).toBe(0);
  });

  it("stub 모드 성공 시 generatorVersion=llm-agent-v3 반환, 시간당 5회 초과 및 21번째 월간 초안은 429 AI_QUOTA_EXCEEDED", async () => {
    const tutor = await registerUser(app, {
      email: "v4-stub-tutor@example.com",
      displayName: "스텁튜터",
      role: "tutor",
    });
    await subscribePro(app, tutor.cookie);
    process.env.AI_PROVIDER_MODE = "stub";

    // 1~5회: 시간당 제한(5회) 내 성공
    for (let i = 1; i <= 5; i += 1) {
      const res = await request(app.getHttpServer())
        .post("/tutor/courses/curriculum/draft")
        .set("Cookie", [tutor.cookie])
        .send({
          topic: `알고리즘 동적계획법 ${i}`,
          sessionCount: 3,
        })
        .expect(200);

      expect(res.body.generatorVersion).toBe("llm-agent-v3");
      expect(res.body.label).toBe("AI 초안");
      expect(res.body.quota.curriculumDraftUsed).toBe(i);
    }

    // 6번째 연속 호출: 시간당 5회 초과 -> 429 AI_QUOTA_EXCEEDED
    const rateLimited = await request(app.getHttpServer())
      .post("/tutor/courses/curriculum/draft")
      .set("Cookie", [tutor.cookie])
      .send({ topic: "알고리즘 그래프", sessionCount: 3 })
      .expect(429);
    expect(rateLimited.body.code).toBe("AI_QUOTA_EXCEEDED");

    // 별도 Pro 튜터로 월간 20회 누적(2시간 전 타임스탬프) 후 21번째 호출 -> 429 AI_QUOTA_EXCEEDED
    const monthlyTutor = await registerUser(app, {
      email: "v4-monthly-limit@example.com",
      displayName: "월한도튜터",
      role: "tutor",
    });
    await subscribePro(app, monthlyTutor.cookie);

    const { periodStart } = quotaService.getCurrentPeriod();
    const earlierInMonth = new Date(new Date(periodStart).getTime() + 60_000).toISOString();
    for (let i = 0; i < 20; i += 1) {
      quotaService.recordUsage({
        tutorId: monthlyTutor.userId,
        task: "curriculum_draft",
        usageKind: "curriculumDraft",
        modelId: "gemini-3.1-flash-lite",
        inputTokens: 100,
        outputTokens: 100,
        estimatedCostKrw: 0,
        cached: false,
        succeeded: true,
        billable: true,
        createdAt: earlierInMonth,
      });
    }

    const twentyFirst = await request(app.getHttpServer())
      .post("/tutor/courses/curriculum/draft")
      .set("Cookie", [monthlyTutor.cookie])
      .send({ topic: "데이터베이스 정규화", sessionCount: 3 })
      .expect(429);
    expect(twentyFirst.body.code).toBe("AI_QUOTA_EXCEEDED");

    // 하드캡 검증: 초안 30회 / 교재 3권은 보너스 한도를 부여해도 절대 초과 불가
    for (let i = 0; i < 10; i += 1) {
      quotaService.recordUsage({
        tutorId: monthlyTutor.userId,
        task: "curriculum_draft",
        usageKind: "curriculumDraft",
        modelId: "gemini-3.1-flash-lite",
        inputTokens: 50,
        outputTokens: 50,
        estimatedCostKrw: 0,
        cached: false,
        succeeded: true,
        billable: true,
        createdAt: earlierInMonth,
      });
    }
    expect(() =>
      quotaService.assertCanGenerate(monthlyTutor.userId, "curriculumDraft", { bonusLimit: 100 }),
    ).toThrow(/절대 상한/);

    for (let i = 0; i < 3; i += 1) {
      quotaService.recordUsage({
        tutorId: monthlyTutor.userId,
        task: "unit_content",
        usageKind: "textbook",
        modelId: "gemini-3.8-flash",
        inputTokens: 100,
        outputTokens: 100,
        estimatedCostKrw: 0,
        cached: false,
        succeeded: true,
        billable: true,
        createdAt: earlierInMonth,
      });
    }
    expect(() =>
      quotaService.assertCanGenerate(monthlyTutor.userId, "textbook", { bonusLimit: 100 }),
    ).toThrow(/절대 상한/);
  });

  it("교재 PDF 파이프라인 상태 전이·소유권 제어·미준비(qc_passed) 다운로드 409 및 sourceMaterial 20,000자 제한", async () => {
    const owner = await registerUser(app, {
      email: "v4-tb-owner@example.com",
      displayName: "교재튜터",
      role: "tutor",
    });
    const otherTutor = await registerUser(app, {
      email: "v4-tb-other@example.com",
      displayName: "타인튜터",
      role: "tutor",
    });
    await subscribePro(app, owner.cookie);
    await subscribePro(app, otherTutor.cookie);

    const courseId = await createTutorCourse(app, owner.cookie, "컴퓨터구조 파이프라이닝");
    process.env.AI_PROVIDER_MODE = "stub";

    // sourceMaterial > 20,000자 -> 400 VALIDATION_ERROR
    const tooLongRes = await request(app.getHttpServer())
      .post(`/tutor/courses/${courseId}/textbook-pdf`)
      .set("Cookie", [owner.cookie])
      .send({ unitCount: 3, sourceMaterial: "가".repeat(20001) })
      .expect(400);
    expect(tooLongRes.body.code).toBe("VALIDATION_ERROR");

    // 정상 생성 요청 -> 202
    const createRes = await request(app.getHttpServer())
      .post(`/tutor/courses/${courseId}/textbook-pdf`)
      .set("Cookie", [owner.cookie])
      .send({ unitCount: 3 })
      .expect(202);

    const exportId: string = createRes.body.exportId;
    expect(createRes.body.courseId).toBe(courseId);
    expect(["qc_passed", "ready"]).toContain(createRes.body.status);
    expect(createRes.body.qcReport?.passed).toBe(true);

    const internal = textbookService.getExportInternal(exportId);
    expect(internal.statusHistory[0]).toBe("queued");
    expect(internal.statusHistory[1]).toBe("rendering");

    // 상태 조회 200 (소유 튜터) / 403 (타인 튜터)
    const statusRes = await request(app.getHttpServer())
      .get(`/tutor/courses/${courseId}/textbook-pdf/${exportId}`)
      .set("Cookie", [owner.cookie])
      .expect(200);
    expect(statusRes.body.exportId).toBe(exportId);

    await request(app.getHttpServer())
      .get(`/tutor/courses/${courseId}/textbook-pdf/${exportId}`)
      .set("Cookie", [otherTutor.cookie])
      .expect(403);

    // typst 미설치 환경에서는 qc_passed -> 다운로드 409 CONDITION_NOT_MET
    if (createRes.body.status !== "ready") {
      const downloadRes = await request(app.getHttpServer())
        .get(`/tutor/courses/${courseId}/textbook-pdf/${exportId}/download`)
        .set("Cookie", [owner.cookie])
        .expect(409);
      expect(downloadRes.body.code).toBe("CONDITION_NOT_MET");
    }

    // 2번째 교재 성공 -> 3번째 교재 429 AI_QUOTA_EXCEEDED
    await request(app.getHttpServer())
      .post(`/tutor/courses/${courseId}/textbook-pdf`)
      .set("Cookie", [owner.cookie])
      .send({ unitCount: 2 })
      .expect(202);

    const thirdRes = await request(app.getHttpServer())
      .post(`/tutor/courses/${courseId}/textbook-pdf`)
      .set("Cookie", [owner.cookie])
      .send({ unitCount: 2 })
      .expect(429);
    expect(thirdRes.body.code).toBe("AI_QUOTA_EXCEEDED");
  });

  it("ready 상태 교재 PDF 다운로드 200 application/pdf 및 동시 작업 1개 409 검증 (Mock PdfRenderer)", async () => {
    const readyDir = mkdtempSync(path.join(os.tmpdir(), "cmt-v4-ready-pdf-"));
    let releaseSlowRender: (() => void) | null = null;
    let slowMode = false;

    const fakePdfRenderer: PdfRendererPort = {
      engine: "typst-mock",
      async render(req: PdfRenderRequest): Promise<PdfRenderResult> {
        if (slowMode) {
          await new Promise<void>((resolve) => {
            releaseSlowRender = resolve;
          });
        }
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

    const mockModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PDF_RENDERER)
      .useValue(fakePdfRenderer)
      .compile();

    const mockApp = mockModule.createNestApplication();
    mockApp.use(cookieParser());
    mockApp.useGlobalFilters(new AllExceptionsFilter());
    await mockApp.listen(0, "127.0.0.1");

    try {
      process.env.AI_PROVIDER_MODE = "stub";
      const tutor = await registerUser(mockApp, {
        email: "v4-ready-tutor@example.com",
        displayName: "PDF튜터",
        role: "tutor",
      });
      await subscribePro(mockApp, tutor.cookie);
      const courseId = await createTutorCourse(mockApp, tutor.cookie, "네트워크 TCP 혼잡제어");

      // 1) 정상 ready 생성 + 200 application/pdf 다운로드
      const created = await request(mockApp.getHttpServer())
        .post(`/tutor/courses/${courseId}/textbook-pdf`)
        .set("Cookie", [tutor.cookie])
        .send({ unitCount: 3 })
        .expect(202);

      expect(created.body.status).toBe("ready");
      expect(created.body.downloadUrl).toBe(
        `/tutor/courses/${courseId}/textbook-pdf/${created.body.exportId}/download`,
      );

      const dlRes = await request(mockApp.getHttpServer())
        .get(created.body.downloadUrl)
        .set("Cookie", [tutor.cookie])
        .buffer(true)
        .expect(200);

      expect(dlRes.headers["content-type"]).toContain("application/pdf");
      expect(Buffer.from(dlRes.body).toString("utf8", 0, 5)).toBe("%PDF-");

      // 2) 동시 작업 1개 제한 검증 (진행 중 2번째 요청 -> 409 CONDITION_NOT_MET)
      slowMode = true;
      const firstInFlight = request(mockApp.getHttpServer())
        .post(`/tutor/courses/${courseId}/textbook-pdf`)
        .set("Cookie", [tutor.cookie])
        .send({ unitCount: 2 })
        .then((r) => r);

      // 렌더러가 대기 상태에 진입할 때까지 짧게 양보
      await new Promise((r) => setTimeout(r, 30));

      const concurrentRes = await request(mockApp.getHttpServer())
        .post(`/tutor/courses/${courseId}/textbook-pdf`)
        .set("Cookie", [tutor.cookie])
        .send({ unitCount: 2 })
        .expect(409);
      expect(concurrentRes.body.code).toBe("CONDITION_NOT_MET");

      if (releaseSlowRender) (releaseSlowRender as () => void)();
      const firstResult = await firstInFlight;
      expect(firstResult.status).toBe(202);
    } finally {
      await mockApp.close();
      rmSync(readyDir, { recursive: true, force: true });
    }
  });

  it("GET /tutor/demand-insights: 표본 < 3 미노출, 요청 ≥ 3 & 개설 0~1만 노출, 원문 미노출·medianBudget 계산", async () => {
    const proTutor = await registerUser(app, {
      email: "v4-demand-tutor@example.com",
      displayName: "수요튜터",
      role: "tutor",
    });
    await subscribePro(app, proTutor.cookie);

    const learners = await Promise.all(
      [1, 2, 3, 4, 5].map((n) =>
        registerUser(app, {
          email: `v4-demand-learner-${n}@example.com`,
          displayName: `수요학습자${n}`,
          role: "learner",
        }),
      ),
    );

    // A) 표본 2건 주제 ("양자컴퓨팅") -> 표본 < 3 이므로 절대 노출 금지
    for (let i = 0; i < 2; i += 1) {
      await request(app.getHttpServer())
        .post("/learning-requests")
        .set("Cookie", [learners[i].cookie])
        .send({
          goal: `양자컴퓨팅 개인비밀메모_${i} 기초가 막막합니다`,
          lifeZoneId: SEED_LIFE_ZONE_MAIN,
          totalBudgetAmount: 180000,
        })
        .expect(201);
    }

    // B) 표본 3건 주제 ("피그마" / "figma" 동의어 클러스터링, 개설 수업 0개) -> 노출 대상
    const figmaBudgets = [100000, 150000, 260000];
    const figmaGoals = [
      "피그마 오토레이아웃 실전 개인상담원문A",
      "figma 컴포넌트 디자인시스템 개인상담원문B",
      "피그마 프로토타입 과제 도움 개인상담원문C",
    ];
    let firstFigmaReqId = "";
    for (let i = 0; i < 3; i += 1) {
      const reqRes = await request(app.getHttpServer())
        .post("/learning-requests")
        .set("Cookie", [learners[i + 2].cookie])
        .send({
          goal: figmaGoals[i],
          lifeZoneId: SEED_LIFE_ZONE_MAIN,
          totalBudgetAmount: figmaBudgets[i],
        })
        .expect(201);
      if (i === 0) firstFigmaReqId = reqRes.body.id;
    }

    // 대기 신청 1건 추가
    await request(app.getHttpServer())
      .post(`/learning-requests/${firstFigmaReqId}/waitlist`)
      .set("Cookie", [learners[2].cookie])
      .send({ notifyConsent: true })
      .expect(201);

    const insightsRes = await request(app.getHttpServer())
      .get(`/tutor/demand-insights?lifeZoneId=${SEED_LIFE_ZONE_MAIN}`)
      .set("Cookie", [proTutor.cookie])
      .expect(200);

    expect(insightsRes.body.windowDays).toBe(30);
    expect(Array.isArray(insightsRes.body.items)).toBe(true);

    const serialized = JSON.stringify(insightsRes.body);
    // 표본 < 3인 양자컴퓨팅은 미노출
    expect(serialized).not.toContain("양자컴퓨팅");
    // 원문 요청 문자열 미노출
    expect(serialized).not.toContain("개인상담원문A");
    expect(serialized).not.toContain("개인상담원문B");
    expect(serialized).not.toContain("개인비밀메모");

    // 피그마 클러스터 검증 (표본 3건, 대기 1건, 중앙값 150000, 개설 0~1)
    const figmaCluster = insightsRes.body.items.find(
      (c: { keywords: string[] }) => c.keywords.includes("피그마"),
    );
    expect(figmaCluster).toBeDefined();
    expect(figmaCluster.requestCount).toBeGreaterThanOrEqual(3);
    expect(figmaCluster.waitlistCount).toBeGreaterThanOrEqual(1);
    expect(figmaCluster.medianBudget).toBe(150000);
    expect(figmaCluster.openCourseCount).toBeLessThanOrEqual(1);
    expect(figmaCluster.matchScore).toBeGreaterThan(0);
    expect(figmaCluster.reasonCodes).toContain("DEMAND_HIGH_REQUESTS");
  });
});

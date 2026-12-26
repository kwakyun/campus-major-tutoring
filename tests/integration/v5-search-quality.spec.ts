import "reflect-metadata";
import { createRequire } from "module";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { INestApplication } from "@nestjs/common";
import cookieParser from "cookie-parser";
import request from "supertest";

const require = createRequire(import.meta.url);
const { Test } = require("@nestjs/testing");
const { AppModule } = require("../../apps/api/dist_app/app.module.js");
const { AllExceptionsFilter } = require("../../apps/api/dist_app/common/http-exception.filter.js");
const { PgCoursesRepository } = require("../../apps/api/dist_app/modules/course/pg-courses.repository.js");
const { AiQuotaService } = require("../../apps/api/dist_app/modules/ai-studio/quota/ai-quota.service.js");
const { AiUsageRepository } = require("../../apps/api/dist_app/modules/ai-studio/quota/ai-usage.repository.js");

const PNU_LIFE_ZONE_ID = "00000000-0000-0000-0000-000000000101";
const SUBJECT_STATS = "00000000-0000-0000-0000-000000000212";
const SUBJECT_CS = "00000000-0000-0000-0000-000000000203";
const SUBJECT_WRITING = "00000000-0000-0000-0000-000000000215";

interface PublicCourseDto {
  id: string;
  subjectId: string;
  learningGoal: string;
  createdAt: string;
}

describe("V5.1 검색 품질·정렬·총액 카피 통합 검증 (v5-search-quality)", () => {
  let app: INestApplication;

  let statsCourseId: string;
  let osCourseId: string;
  let descriptionTwoTokensCourseId: string;
  let newestCourseId: string;

  async function createAndPublishCourse(
    idempotencyKey: string,
    payload: Record<string, unknown>,
  ): Promise<string> {
    const createRes = await request(app.getHttpServer())
      .post("/tutor/courses")
      .set("Cookie", ["session=dev-tutor"])
      .set("Idempotency-Key", idempotencyKey)
      .send(payload)
      .expect(201);

    const courseId = createRes.body.id as string;

    await request(app.getHttpServer())
      .patch(`/tutor/courses/${courseId}`)
      .set("Cookie", ["session=dev-tutor"])
      .send({ status: "pending_review" })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/admin/courses/${courseId}/review`)
      .set("Cookie", ["session=dev-operator"])
      .send({ decision: "published" })
      .expect(201);

    return courseId;
  }

  beforeAll(async () => {
    delete process.env.APP_ENV;
    delete process.env.AUTH_TEST_BYPASS;

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();

    // 1) 회귀/통계 전용 수업
    statsCourseId = await createAndPublishCourse("v5-sq-stats-regression", {
      subjectId: SUBJECT_STATS,
      lifeZoneId: PNU_LIFE_ZONE_ID,
      customTopic: "선형 회귀분석 기초",
      learningGoal: "통계학 회귀분석 실습 및 가설검정 정리",
      sampleDescription: "최소제곱법과 잔차 해석을 실습 중심으로 익힙니다.",
      askingPrice: 45000,
      capacity: 1,
    });

    // 2) 2글자 동의어 키(os -> 운영체제) 검증용 수업
    osCourseId = await createAndPublishCourse("v5-sq-os-synonym", {
      subjectId: SUBJECT_CS,
      lifeZoneId: PNU_LIFE_ZONE_ID,
      customTopic: "운영체제 프로세스 스케줄링",
      learningGoal: "운영체제 핵심 정리 — 프로세스·스레드·교착상태",
      sampleDescription: "전공 기출과 동기화 문제를 함께 풉니다.",
      askingPrice: 48000,
      capacity: 1,
    });

    // 3) 설명에만 두 토큰이 모두 매칭되어 점수 2점이지만, 제목/과목명/세부주제 매칭 0인 수업 -> 노출 금지!
    descriptionTwoTokensCourseId = await createAndPublishCourse("v5-sq-desc-only-two-tokens", {
      subjectId: SUBJECT_WRITING,
      lifeZoneId: PNU_LIFE_ZONE_ID,
      learningGoal: "전공 보고서 개요 작성 워크숍",
      sampleDescription: "특수토큰알파 특수토큰베타 사례를 참고문헌으로 다룹니다.",
      askingPrice: 30000,
      capacity: 1,
    });

    await new Promise((resolve) => setTimeout(resolve, 15));

    // 4) 가장 최근 등록된 수업 (createdAt desc 최상단 검증용)
    newestCourseId = await createAndPublishCourse("v5-sq-newest-course", {
      subjectId: SUBJECT_WRITING,
      lifeZoneId: PNU_LIFE_ZONE_ID,
      learningGoal: "최신 등록 전공 글쓰기 집중 코칭",
      sampleDescription: "최근 등록된 수업 정렬 검증용입니다.",
      askingPrice: 36000,
      capacity: 1,
    });
  });

  afterAll(async () => {
    await app.close();
  });

  describe("1. V5.1 검색 품질 회귀 기대값 (AC-B3 / AC-B4)", () => {
    it("q=수학 -> 공업수학 계열만 노출되고 파이썬은 0건이다", async () => {
      const res = await request(app.getHttpServer())
        .get("/courses")
        .query({ q: "수학" })
        .expect(200);

      const ids = (res.body.items as PublicCourseDto[]).map((c) => c.id);
      expect(ids).toEqual(["course-seed-eng-1"]);
      expect(ids).not.toContain("course-seed-0-python");
    });

    it("q=회귀 -> 회귀/통계 수업만 노출되고 파이썬은 0건이다", async () => {
      const res = await request(app.getHttpServer())
        .get("/courses")
        .query({ q: "회귀" })
        .expect(200);

      const ids = (res.body.items as PublicCourseDto[]).map((c) => c.id);
      expect(ids).toContain(statsCourseId);
      expect(ids).not.toContain("course-seed-0-python");
    });

    it("q=수 (1글자) -> SEARCH_MIN_QUERY_LENGTH(2) 미달로 0건을 반환한다", async () => {
      const res = await request(app.getHttpServer())
        .get("/courses")
        .query({ q: "수" })
        .expect(200);

      expect(res.body).toEqual({ items: [], nextCursor: null });
    });

    it("q=자구 -> 자료구조(course-seed-cs-1)가 노출된다", async () => {
      const res = await request(app.getHttpServer())
        .get("/courses")
        .query({ q: "자구" })
        .expect(200);

      const ids = (res.body.items as PublicCourseDto[]).map((c) => c.id);
      expect(ids).toContain("course-seed-cs-1");
      expect(ids).not.toContain("course-seed-0-python");
    });

    it("q=os (2글자 동의어 키) -> 정상 통과해 운영체제 수업을 노출한다", async () => {
      const res = await request(app.getHttpServer())
        .get("/courses")
        .query({ q: "os" })
        .expect(200);

      const ids = (res.body.items as PublicCourseDto[]).map((c) => c.id);
      expect(ids).toContain(osCourseId);
    });

    it("없는 키워드 검색 -> 0건(items: [], nextCursor: null)을 반환한다", async () => {
      const res = await request(app.getHttpServer())
        .get("/courses")
        .query({ q: "존재하지않는전공키워드v51" })
        .expect(200);

      expect(res.body).toEqual({ items: [], nextCursor: null });
    });

    it("다중 토큰 AND 및 제목/과목명/세부주제 필수 매칭 규칙을 강제한다", async () => {
      // 두 토큰 모두 매칭 + 제목 매칭 -> 노출
      const bothMatch = await request(app.getHttpServer())
        .get("/courses")
        .query({ q: "자료구조 그래프" })
        .expect(200);
      expect((bothMatch.body.items as PublicCourseDto[]).map((c) => c.id)).toContain(
        "course-seed-cs-1",
      );

      // 한 토큰만 매칭(AND 실패) -> 0건
      const partialMatch = await request(app.getHttpServer())
        .get("/courses")
        .query({ q: "자료구조 미시경제학" })
        .expect(200);
      expect(partialMatch.body.items).toEqual([]);

      // 두 토큰이 설명에만 매칭(점수 2점이지만 제목/과목명/세부주제 매칭 0) -> 제외
      const descOnlyMatch = await request(app.getHttpServer())
        .get("/courses")
        .query({ q: "특수토큰알파 특수토큰베타" })
        .expect(200);
      expect((descOnlyMatch.body.items as PublicCourseDto[]).map((c) => c.id)).not.toContain(
        descriptionTwoTokensCourseId,
      );
      expect(descOnlyMatch.body.items).toEqual([]);
    });

    it("q 없음/빈 문자열 결과는 createdAt 내림차순으로 정렬된다", async () => {
      const res = await request(app.getHttpServer()).get("/courses").expect(200);
      const items = res.body.items as PublicCourseDto[];
      expect(items.length).toBeGreaterThan(0);
      expect(items[0].id).toBe(newestCourseId);

      for (let i = 1; i < items.length; i += 1) {
        const prevMs = Date.parse(items[i - 1].createdAt);
        const currMs = Date.parse(items[i].createdAt);
        if (prevMs === currMs) {
          expect(items[i - 1].id.localeCompare(items[i].id)).toBeLessThanOrEqual(0);
        } else {
          expect(prevMs).toBeGreaterThanOrEqual(currMs);
        }
      }
    });
  });

  describe("2. PgCoursesRepository 동일 동작 검증 (인메모리 = PG)", () => {
    it("PgCoursesRepository가 검색 임계·AND·1글자 차단·createdAt desc를 동일하게 적용한다", async () => {
      const fakePool = { isEnabled: () => false };
      const pgRepo = new PgCoursesRepository(fakePool);

      const engCourse = await pgRepo.create("tutor-1", {
        subjectId: "00000000-0000-0000-0000-000000000207",
        category: "eng",
        lifeZoneId: PNU_LIFE_ZONE_ID,
        learningGoal: "공업수학·선형대수 핵심 원리 정복",
        sampleDescription: "미분방정식과 고유값 문제 풀이",
        askingPrice: 40000,
        capacity: 1,
      });
      await pgRepo.update(engCourse.id, "tutor-1", { status: "pending_review" });
      await pgRepo.adminReview(engCourse.id, "approve");

      await new Promise((resolve) => setTimeout(resolve, 10));

      const pythonCourse = await pgRepo.create("tutor-2", {
        subjectId: "00000000-0000-0000-0000-000000000204",
        category: "it",
        customTopic: "데이터 조작 실습",
        lifeZoneId: PNU_LIFE_ZONE_ID,
        learningGoal: "파이썬으로 데이터 다루기",
        sampleDescription: "판다스 기초 실습",
        askingPrice: 35000,
        capacity: 1,
      });
      await pgRepo.update(pythonCourse.id, "tutor-2", { status: "pending_review" });
      await pgRepo.adminReview(pythonCourse.id, "approve");

      await new Promise((resolve) => setTimeout(resolve, 10));

      const descOnlyCourse = await pgRepo.create("tutor-3", {
        subjectId: SUBJECT_WRITING,
        category: "hum",
        lifeZoneId: PNU_LIFE_ZONE_ID,
        learningGoal: "학술 글쓰기 기초",
        sampleDescription: "수학 공식 정리 팁을 짧게 다룹니다.",
        askingPrice: 30000,
        capacity: 1,
      });
      await pgRepo.update(descOnlyCourse.id, "tutor-3", { status: "pending_review" });
      await pgRepo.adminReview(descOnlyCourse.id, "approve");

      // q 없음 -> createdAt desc (descOnlyCourse -> pythonCourse -> engCourse)
      const allPage = await pgRepo.listPublic({});
      expect(allPage.items.map((c: PublicCourseDto) => c.id)).toEqual([
        descOnlyCourse.id,
        pythonCourse.id,
        engCourse.id,
      ]);

      // q=수학 -> 제목 매칭 engCourse만 (설명 1점 descOnlyCourse 및 pythonCourse 제외)
      const mathPage = await pgRepo.listPublic({ q: "수학" });
      expect(mathPage.items.map((c: PublicCourseDto) => c.id)).toEqual([engCourse.id]);

      // q=회귀 -> pythonCourse 0건
      const regPage = await pgRepo.listPublic({ q: "회귀" });
      expect(regPage.items).toEqual([]);

      // q=수 (1글자) -> 0건
      const oneCharPage = await pgRepo.listPublic({ q: "수" });
      expect(oneCharPage.items).toEqual([]);
    });
  });

  describe("3. AiQuotaService '매 시간 N회' 카피 및 소유 웹 파일 정적 검증 (AC-B1~B8)", () => {
    it("AiQuotaService 속도 제한 오류가 '매 시간' 문구를 사용하고 '시간당'·'/시간'을 포함하지 않는다", () => {
      const repo = new AiUsageRepository();
      const quotaService = new AiQuotaService(repo);
      const now = new Date("2026-12-26T12:00:00.000Z");

      for (let i = 0; i < 5; i += 1) {
        quotaService.recordUsage({
          tutorId: "tutor-rate-limit-test",
          task: "curriculumDraft",
          usageKind: "curriculumDraft",
          modelId: "stub",
          inputTokens: 100,
          outputTokens: 200,
          estimatedCostKrw: 0,
          cached: false,
          succeeded: true,
          billable: true,
          createdAt: new Date(now.getTime() - i * 60_000).toISOString(),
        });
      }

      let thrownMessage = "";
      try {
        quotaService.assertCanGenerate("tutor-rate-limit-test", "curriculumDraft", { now });
      } catch (err) {
        thrownMessage = err instanceof Error ? err.message : String(err);
      }

      expect(thrownMessage).toContain("매 시간 AI 커리큘럼 초안 생성 한도");
      expect(thrownMessage).toContain("매 시간 5회");
      expect(thrownMessage).not.toContain("시간당");
      expect(thrownMessage).not.toContain("/시간");
    });

    it("V5-B 소유 파일에 금지어·v4 hex·fontWeight 800이 0건이고 필수 V5.1 구조가 존재한다", () => {
      const repoRoot = path.resolve(__dirname, "../..");
      const files = {
        coursesPage: readFileSync(path.join(repoRoot, "apps/web/src/app/courses/page.tsx"), "utf8"),
        courseCard: readFileSync(
          path.join(repoRoot, "apps/web/src/app/courses/_components/course-search-card.tsx"),
          "utf8",
        ),
        searchHelper: readFileSync(
          path.join(repoRoot, "apps/web/src/lib/search/course-search.ts"),
          "utf8",
        ),
        newRequestPage: readFileSync(
          path.join(repoRoot, "apps/web/src/app/learning-requests/new/page.tsx"),
          "utf8",
        ),
        requestsPage: readFileSync(
          path.join(repoRoot, "apps/web/src/app/learning-requests/page.tsx"),
          "utf8",
        ),
        aiQuotaService: readFileSync(
          path.join(repoRoot, "apps/api/src/modules/ai-studio/quota/ai-quota.service.ts"),
          "utf8",
        ),
      };

      const allCombined = Object.values(files).join("\n");

      // 금지어 0건
      expect(allCombined).not.toMatch(/시간당|시급|\/시간|1시간당|선배|후배/);
      expect(allCombined).not.toMatch(/fontWeight:\s*(800|900)/);
      expect(allCombined).not.toContain("--electric-chartreuse");

      // v4 hex 및 형광 hex 0건
      const forbiddenHexes = [
        "#d2f824",
        "#1e5b45",
        "#174837",
        "#e6f0ea",
        "#b45309",
        "#fafaf7",
        "#f3f2ec",
        "#e5e3db",
        "#14161a",
      ];
      for (const hex of forbiddenHexes) {
        expect(allCombined.toLowerCase()).not.toContain(hex);
      }

      // 웹 검색 파일에 파이썬 0건 + 6과목 예시 칩
      expect(files.searchHelper).not.toContain("파이썬");
      expect(files.coursesPage).not.toContain("파이썬");
      for (const kw of ["공업수학", "자료구조", "회로이론", "경제학원론", "회계원리", "유기화학"]) {
        expect(files.searchHelper).toContain(kw);
      }

      // IME 조합 가드 + 예시 칩 숨김 조건
      expect(files.coursesPage).toContain("onCompositionStart");
      expect(files.coursesPage).toContain("onCompositionEnd");
      expect(files.coursesPage).toContain("showSuggestionChips");

      // 수업 카드 총액 표기 + tabular numerals
      expect(files.courseCard).toContain("tabular-nums");
      expect(files.courseCard).toContain("총");

      // 학습 요청서 총액 프리셋 및 1만 원 미만 비차단 안내
      expect(files.newRequestPage).toContain("총 지불 희망 금액");
      expect(files.newRequestPage).toContain("3만 원");
      expect(files.newRequestPage).toContain("5만 원");
      expect(files.newRequestPage).toContain("10만 원");
      expect(files.newRequestPage).toContain("직접 입력");
      expect(files.newRequestPage).toContain("지금도 제출할 수 있어요");
      expect(files.newRequestPage).toContain("학습자 수수료 0원");
    });
  });
});

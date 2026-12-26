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
const { CourseService } = require("../../apps/api/dist_app/modules/course/course.service.js");
const { ReferenceService } = require("../../apps/api/dist_app/modules/reference/reference.service.js");

const PNU_CAMPUS_ID = "00000000-0000-0000-0000-000000000001";
const PNU_LIFE_ZONE_ID = "00000000-0000-0000-0000-000000000101";
const SUBJECT_DESIGN = "00000000-0000-0000-0000-000000000216";
const SUBJECT_WRITING = "00000000-0000-0000-0000-000000000215";

interface PublicCourseDto {
  id: string;
  subjectId: string;
  category?: string | null;
  customTopic?: string | null;
  classFormat?: "one_on_one" | "group";
  lifeZoneId: string;
  learningGoal: string;
  status: string;
  createdAt: string;
}

describe("V4 W2-C 검색·필터 개편 통합 검증 (v4-search)", () => {
  let app: INestApplication;
  let courseService: {
    listPublic: (filter: Record<string, unknown>) => Promise<{ items: PublicCourseDto[]; nextCursor: string | null }>;
  };
  let referenceService: {
    listSubjects: () => Array<{ id: string; name: string; category: string }>;
    listCampuses: () => Array<{ id: string; name: string; region: string; lifeZoneIds: string[] }>;
    listLifeZones: () => Array<{ id: string; name: string; campusId: string }>;
    findLifeZoneIdsByCampusId: (campusId: string) => string[];
  };

  let figmaSynonymCourseId: string;
  let descriptionOnlyCourseId: string;
  let titleMatchCourseId: string;
  let draftSecretCourseId: string;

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

    courseService = app.get(CourseService);
    referenceService = app.get(ReferenceService);

    // 1) 한글 '피그마' 없이 영문 'Figma'·'UI'만 포함하는 공개 수업 — 동의어 확장 매칭 검증용
    figmaSynonymCourseId = await createAndPublishCourse("v4-search-figma-synonym", {
      subjectId: SUBJECT_DESIGN,
      lifeZoneId: PNU_LIFE_ZONE_ID,
      customTopic: "Figma 프로토타입",
      learningGoal: "Figma 실전 UI 컴포넌트 설계 워크숍",
      sampleDescription: "모바일 앱 화면을 영문 툴 기준으로 처음부터 끝까지 설계합니다.",
      askingPrice: 38000,
      capacity: 1,
    });

    // 2) 가중치 정렬 검증용: 제목 매칭 vs 설명만 매칭 (고유 토큰 '양자회로' 사용)
    descriptionOnlyCourseId = await createAndPublishCourse("v4-search-weight-desc", {
      subjectId: SUBJECT_WRITING,
      lifeZoneId: PNU_LIFE_ZONE_ID,
      learningGoal: "전공 세미나 발표 자료 정리 기초",
      sampleDescription: "양자회로 연구 주제를 포함한 공학 세미나 발표문 구성을 다룹니다.",
      askingPrice: 30000,
      capacity: 1,
    });

    titleMatchCourseId = await createAndPublishCourse("v4-search-weight-title", {
      subjectId: SUBJECT_WRITING,
      lifeZoneId: PNU_LIFE_ZONE_ID,
      learningGoal: "양자회로 개념 정리 및 발표 실습",
      sampleDescription: "기초 원리를 차근차근 설명합니다.",
      askingPrice: 32000,
      capacity: 1,
    });

    // 3) 비공개(draft) 수업 — 키워드 일치해도 검색에 노출되면 안 됨
    const draftRes = await request(app.getHttpServer())
      .post("/tutor/courses")
      .set("Cookie", ["session=dev-tutor"])
      .set("Idempotency-Key", "v4-search-draft-hidden")
      .send({
        subjectId: SUBJECT_WRITING,
        lifeZoneId: PNU_LIFE_ZONE_ID,
        learningGoal: "비밀초안양자회로 비공개 테스트 수업",
        askingPrice: 25000,
      })
      .expect(201);
    draftSecretCourseId = draftRes.body.id as string;
  });

  afterAll(async () => {
    await app.close();
  });

  describe("1. 키워드 정규화 · 동의어 확장 · 가중치 정렬", () => {
    it("'자구' 검색 시 자료구조와 알고리즘 수업이 노출된다", async () => {
      const res = await request(app.getHttpServer())
        .get("/courses")
        .query({ q: "자구" })
        .expect(200);

      const ids = (res.body.items as PublicCourseDto[]).map((c) => c.id);
      expect(ids).toContain("course-seed-cs-1");
      expect(ids).not.toContain("course-seed-econ-1");
    });

    it("'피그마' 검색 시 figma·UI 동의어 매칭 수업이 모두 노출된다", async () => {
      const res = await request(app.getHttpServer())
        .get("/courses")
        .query({ q: "피그마" })
        .expect(200);

      const ids = (res.body.items as PublicCourseDto[]).map((c) => c.id);
      expect(ids).toContain("course-seed-design-1");
      expect(ids).toContain(figmaSynonymCourseId);
      expect(ids).not.toContain("course-seed-econ-1");
    });

    it("대소문자 및 전각 문자(Ｆｉｇｍａ, ＰＹＴＨＯＮ) 정규화 매칭을 지원한다", async () => {
      const figmaFullwidth = await request(app.getHttpServer())
        .get("/courses")
        .query({ q: "Ｆｉｇｍａ" })
        .expect(200);

      const figmaIds = (figmaFullwidth.body.items as PublicCourseDto[]).map((c) => c.id);
      expect(figmaIds).toContain("course-seed-design-1");
      expect(figmaIds).toContain(figmaSynonymCourseId);

      const pythonFullwidth = await request(app.getHttpServer())
        .get("/courses")
        .query({ q: "  ＰＹＴＨＯＮ  " })
        .expect(200);

      const pythonIds = (pythonFullwidth.body.items as PublicCourseDto[]).map((c) => c.id);
      expect(pythonIds).toContain("course-seed-0-python");
    });

    it("제목 매칭(가중치 3, score>=2)만 노출되고 설명 낱개 1점 매칭 수업은 제외된다", async () => {
      const res = await request(app.getHttpServer())
        .get("/courses")
        .query({ q: "양자회로" })
        .expect(200);

      const ids = (res.body.items as PublicCourseDto[]).map((c) => c.id);
      expect(ids).toEqual([titleMatchCourseId]);
      expect(ids).not.toContain(descriptionOnlyCourseId);
      expect(ids).not.toContain(draftSecretCourseId);
    });

    it("비공개(draft·pending_review) 수업은 검색어가 일치해도 노출되지 않는다", async () => {
      const draftSearch = await request(app.getHttpServer())
        .get("/courses")
        .query({ q: "비밀초안양자회로" })
        .expect(200);

      expect(draftSearch.body.items).toEqual([]);

      // 시드의 pending_review 수업(course-seed-econ-2: 생산자이론)도 노출 금지
      const pendingSearch = await request(app.getHttpServer())
        .get("/courses")
        .query({ q: "생산자이론" })
        .expect(200);

      expect(pendingSearch.body.items).toEqual([]);
    });

    it("매칭 0건일 때 items: [] 및 nextCursor: null을 반환한다", async () => {
      const res = await request(app.getHttpServer())
        .get("/courses")
        .query({ q: "존재하지않는전공키워드99999" })
        .expect(200);

      expect(res.body).toEqual({ items: [], nextCursor: null });
    });
  });

  describe("2. 필터(category · classFormat · campusId) 및 입력 검증", () => {
    it("category 필터가 해당 계열 공개 수업만 반환한다", async () => {
      const res = await request(app.getHttpServer())
        .get("/courses")
        .query({ category: "it" })
        .expect(200);

      const items = res.body.items as PublicCourseDto[];
      expect(items.length).toBeGreaterThanOrEqual(3);
      expect(items.every((c) => c.category === "it")).toBe(true);
      expect(items.map((c) => c.id)).toContain("course-seed-cs-1");
      expect(items.map((c) => c.id)).toContain("course-seed-0-python");
    });

    it("classFormat 필터가 1:1 및 1:N 그룹 수업을 정확히 분리한다", async () => {
      const groupRes = await request(app.getHttpServer())
        .get("/courses")
        .query({ classFormat: "group" })
        .expect(200);

      const groupItems = groupRes.body.items as PublicCourseDto[];
      expect(groupItems.length).toBeGreaterThanOrEqual(1);
      expect(groupItems.every((c) => c.classFormat === "group")).toBe(true);
      expect(groupItems.map((c) => c.id)).toContain("course-seed-group-1");

      const oneOnOneRes = await request(app.getHttpServer())
        .get("/courses")
        .query({ classFormat: "one_on_one" })
        .expect(200);

      const oneOnOneItems = oneOnOneRes.body.items as PublicCourseDto[];
      expect(oneOnOneItems.length).toBeGreaterThanOrEqual(1);
      expect(oneOnOneItems.every((c) => c.classFormat === "one_on_one")).toBe(true);
      expect(oneOnOneItems.map((c) => c.id)).not.toContain("course-seed-group-1");
    });

    it("campusId 필터가 부산대학교 소속 생활권 수업으로 좁혀준다", async () => {
      const validRes = await request(app.getHttpServer())
        .get("/courses")
        .query({ campusId: PNU_CAMPUS_ID })
        .expect(200);

      const validItems = validRes.body.items as PublicCourseDto[];
      expect(validItems.length).toBeGreaterThanOrEqual(1);
      expect(validItems.every((c) => c.lifeZoneId === PNU_LIFE_ZONE_ID)).toBe(true);

      const unknownRes = await request(app.getHttpServer())
        .get("/courses")
        .query({ campusId: "00000000-0000-0000-0000-000000000999" })
        .expect(200);

      expect(unknownRes.body).toEqual({ items: [], nextCursor: null });
    });

    it("잘못된 category·classFormat enum 및 100자 초과 q는 400 VALIDATION_ERROR를 반환한다", async () => {
      const badCategory = await request(app.getHttpServer())
        .get("/courses")
        .query({ category: "invalid_cat" })
        .expect(400);
      expect(badCategory.body.code).toBe("VALIDATION_ERROR");

      const allCategory = await request(app.getHttpServer())
        .get("/courses")
        .query({ category: "all" })
        .expect(400);
      expect(allCategory.body.code).toBe("VALIDATION_ERROR");

      const badFormat = await request(app.getHttpServer())
        .get("/courses")
        .query({ classFormat: "pair" })
        .expect(400);
      expect(badFormat.body.code).toBe("VALIDATION_ERROR");

      const tooLongQ = await request(app.getHttpServer())
        .get("/courses")
        .query({ q: "가".repeat(101) })
        .expect(400);
      expect(tooLongQ.body.code).toBe("VALIDATION_ERROR");
    });

    it("q가 비어 있으면 createdAt 내림차순(동률 시 id 오름차순) 정렬 및 커서 페이지네이션을 따른다", async () => {
      const baseline = await request(app.getHttpServer()).get("/courses").expect(200);
      const emptyQ = await request(app.getHttpServer()).get("/courses").query({ q: "   " }).expect(200);

      const baselineItems = baseline.body.items as PublicCourseDto[];
      const emptyQItems = emptyQ.body.items as PublicCourseDto[];
      expect(emptyQItems.map((c) => c.id)).toEqual(baselineItems.map((c) => c.id));

      const expectedSortedIds = [...baselineItems]
        .sort((a, b) => {
          const diff = Date.parse(b.createdAt) - Date.parse(a.createdAt);
          if (diff !== 0) return diff;
          return a.id.localeCompare(b.id);
        })
        .map((c) => c.id);
      expect(baselineItems.map((c) => c.id)).toEqual(expectedSortedIds);

      // 커서 페이지네이션 검증 (limit 2로 분할 조회 시 전체와 일치)
      const firstPage = await courseService.listPublic({ limit: 2 });
      expect(firstPage.items).toHaveLength(2);
      expect(firstPage.nextCursor).toBe(firstPage.items[1].id);

      const secondPage = await courseService.listPublic({ limit: 2, cursor: firstPage.nextCursor ?? undefined });
      expect(secondPage.items).toHaveLength(2);
      expect(secondPage.items[0].id).not.toBe(firstPage.items[0].id);
      expect(secondPage.items[0].id).not.toBe(firstPage.items[1].id);
    });
  });

  describe("3. 참조 데이터(캠퍼스·생활권·과목 20개) 호환 검증", () => {
    it("부산대학교 캠퍼스 1개와 생활권 매핑, 기존 과목 20개 및 생활권 ID를 유지한다", async () => {
      expect(referenceService.listSubjects()).toHaveLength(20);

      const campuses = referenceService.listCampuses();
      expect(campuses).toHaveLength(1);
      expect(campuses[0].id).toBe(PNU_CAMPUS_ID);
      expect(campuses[0].name).toBe("부산대학교");
      expect(referenceService.findLifeZoneIdsByCampusId(PNU_CAMPUS_ID)).toEqual([PNU_LIFE_ZONE_ID]);

      const zonesRes = await request(app.getHttpServer()).get("/life-zones").expect(200);
      expect(zonesRes.body).toHaveLength(1);
      expect(zonesRes.body[0].id).toBe(PNU_LIFE_ZONE_ID);
      expect(zonesRes.body[0].name).toBe("부산대학교 정문~부산대역 생활권");
      expect(zonesRes.body[0].campusId).toBe(PNU_CAMPUS_ID);

      const subjectsRes = await request(app.getHttpServer()).get("/subjects").expect(200);
      expect(subjectsRes.body).toHaveLength(20);
    });
  });

  describe("4. 웹 검색 페이지 정적 검증 (서울·구식 문구 및 형광색 0건)", () => {
    it("courses/page.tsx 및 검색 관련 웹 소스에 금지 문자열이 0건이고 필수 V4 문구가 존재한다", () => {
      const repoRoot = path.resolve(__dirname, "../..");
      const pagePath = path.join(repoRoot, "apps/web/src/app/courses/page.tsx");
      const cardPath = path.join(repoRoot, "apps/web/src/app/courses/_components/course-search-card.tsx");
      const helperPath = path.join(repoRoot, "apps/web/src/lib/search/course-search.ts");

      const pageSource = readFileSync(pagePath, "utf8");
      const cardSource = readFileSync(cardPath, "utf8");
      const helperSource = readFileSync(helperPath, "utf8");
      const combinedSource = `${pageSource}\n${cardSource}\n${helperSource}`;

      const forbiddenStrings = [
        "신촌",
        "홍대",
        "대학로",
        "오늘 열린",
        "교육자-",
        "#d2f824",
        "#D4FF00",
        "#1e5b45",
        "#174837",
        "#e6f0ea",
        "#b45309",
        "#fafaf7",
        "#f3f2ec",
        "#e5e3db",
        "#14161a",
        "시간당",
        "/시간",
        "파이썬",
      ];

      for (const forbidden of forbiddenStrings) {
        expect(pageSource).not.toContain(forbidden);
        expect(combinedSource.toLowerCase()).not.toContain(forbidden.toLowerCase());
      }

      // 필수 V4 카피 확인
      expect(pageSource).toContain("등록된 전공 수업");
      expect(pageSource).toContain("조건에 맞는 수업이 없어요");
      expect(pageSource).toContain("학습 요청서 남기기");
      expect(pageSource).toContain("/learning-requests/new");
      expect(pageSource).toContain("과목 선택(선택사항, 접힘)");
      expect(combinedSource).toContain("생활권 미지정");
      expect(combinedSource).toContain("프로필 준비 중 튜터");
    });
  });
});

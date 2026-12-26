import "reflect-metadata";
import { createRequire } from "module";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { INestApplication } from "@nestjs/common";
import cookieParser from "cookie-parser";
import request from "supertest";

const require = createRequire(import.meta.url);
const { AppModule } = require("../../apps/api/dist_app/app.module.js");
const { AllExceptionsFilter } = require("../../apps/api/dist_app/common/http-exception.filter.js");
const { DomainError } = require("../../apps/api/dist_app/common/errors.js");
const { MatchingService } = require("../../apps/api/dist_app/modules/matching/matching.service.js");
const { Test } = require("@nestjs/testing");

const LIFE_ZONE_MAIN = "00000000-0000-0000-0000-000000000101";

/**
 * V4 W2-B: 학습 요청 totalBudgetAmount 단일화 검증 통합 테스트.
 *
 * 검증 범위:
 * 1. 정상 총액(50000, 5000, 1) 및 미입력(undefined/null) 생성
 * 2. 잘못된 값(0, 음수, 소수, 문자열, "NaN", Number.NaN, 불리언) 400 VALIDATION_ERROR 거부
 * 3. 레거시 budgetRange 호환 및 totalBudgetAmount 임의 변환 금지 검증
 * 4. 목록·상세·시드(learning-request-seed-2) 직렬화 및 learner 역할 권한 유지 검증
 */
describe("V4 W2-B 학습 요청 totalBudgetAmount 단일화 통합 검증", () => {
  let app: INestApplication;
  let matchingService: {
    createRequest: (
      user: {
        userId: string;
        roles: string[];
        identityVerificationStatus: string;
        schoolAffiliation: { campusId: string | null; affiliationType: string };
      },
      body: Record<string, unknown>,
    ) => unknown;
  };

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

    matchingService = app.get(MatchingService);
  });

  afterAll(async () => {
    await app.close();
  });

  it("정상 totalBudgetAmount(50000)로 학습 요청을 생성하고 목록·상세에서 그대로 직렬화한다", async () => {
    const createRes = await request(app.getHttpServer())
      .post("/learning-requests")
      .set("Cookie", ["session=dev-learner-prep"])
      .send({
        goal: "알고리즘 코딩테스트 기출 집중 풀이",
        level: "중급",
        lifeZoneId: LIFE_ZONE_MAIN,
        totalBudgetAmount: 50000,
      })
      .expect(201);

    const createdId: string = createRes.body.id;
    expect(createRes.body.totalBudgetAmount).toBe(50000);
    expect(createRes.body.budgetRange).toBeNull();

    const detailRes = await request(app.getHttpServer())
      .get(`/learning-requests/${createdId}`)
      .set("Cookie", ["session=dev-learner-prep"])
      .expect(200);

    expect(detailRes.body.id).toBe(createdId);
    expect(detailRes.body.totalBudgetAmount).toBe(50000);
    expect(detailRes.body.budgetRange).toBeNull();

    const listRes = await request(app.getHttpServer())
      .get("/learning-requests")
      .set("Cookie", ["session=dev-learner-prep"])
      .expect(200);

    const found = (listRes.body as Array<{ id: string; totalBudgetAmount: number | null }>).find(
      (item) => item.id === createdId,
    );
    expect(found).toBeDefined();
    expect(found?.totalBudgetAmount).toBe(50000);
  });

  it("1만 원 미만 양의 정수(예: 5000)와 미입력(null/생략)도 강제 거부하지 않고 저장한다", async () => {
    const lowBudgetRes = await request(app.getHttpServer())
      .post("/learning-requests")
      .set("Cookie", ["session=dev-learner-prep"])
      .send({
        goal: "짧은 질의응답 30분 요청",
        lifeZoneId: LIFE_ZONE_MAIN,
        totalBudgetAmount: 5000,
      })
      .expect(201);

    expect(lowBudgetRes.body.totalBudgetAmount).toBe(5000);

    const nullBudgetRes = await request(app.getHttpServer())
      .post("/learning-requests")
      .set("Cookie", ["session=dev-learner-prep"])
      .send({
        goal: "예산 협의 후 결정 희망",
        lifeZoneId: LIFE_ZONE_MAIN,
        totalBudgetAmount: null,
      })
      .expect(201);

    expect(nullBudgetRes.body.totalBudgetAmount).toBeNull();
  });

  it.each([
    ["0원", 0],
    ["음수", -10000],
    ["소수", 50000.5],
    ["숫자 문자열", "50000"],
    ["NaN 문자열", "NaN"],
    ["빈 문자열", ""],
    ["불리언", true],
  ])("잘못된 totalBudgetAmount(%s)는 400 VALIDATION_ERROR로 거부한다", async (_label, invalidValue) => {
    const res = await request(app.getHttpServer())
      .post("/learning-requests")
      .set("Cookie", ["session=dev-learner-prep"])
      .send({
        goal: "잘못된 예산 입력 검증",
        lifeZoneId: LIFE_ZONE_MAIN,
        totalBudgetAmount: invalidValue,
      })
      .expect(400);

    expect(res.body.code).toBe("VALIDATION_ERROR");
  });

  it("서비스 직접 호출 시 Number.NaN 및 Infinity도 VALIDATION_ERROR로 거부한다", async () => {
    const learnerUser = {
      userId: "seed-learner-prep-0001",
      roles: ["learner"],
      identityVerificationStatus: "verified",
      schoolAffiliation: { campusId: null, affiliationType: "prep" },
    };

    for (const invalid of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      await expect(
        matchingService.createRequest(learnerUser, {
          goal: "NaN/Infinity 검증",
          lifeZoneId: LIFE_ZONE_MAIN,
          totalBudgetAmount: invalid,
        }),
      ).rejects.toThrow(DomainError);

      try {
        await matchingService.createRequest(learnerUser, {
          goal: "NaN/Infinity 검증",
          lifeZoneId: LIFE_ZONE_MAIN,
          totalBudgetAmount: invalid,
        });
      } catch (err: unknown) {
        expect((err as { code?: string }).code).toBe("VALIDATION_ERROR");
      }
    }
  });

  it("레거시 budgetRange 클라이언트는 계속 수용하되 totalBudgetAmount로 임의 변환하지 않는다", async () => {
    const createRes = await request(app.getHttpServer())
      .post("/learning-requests")
      .set("Cookie", ["session=dev-learner-prep"])
      .send({
        goal: "전환기 레거시 클라이언트 호환 확인",
        lifeZoneId: LIFE_ZONE_MAIN,
        budgetRange: { min: 20000, max: 40000 },
      })
      .expect(201);

    expect(createRes.body.budgetRange).toEqual({ min: 20000, max: 40000 });
    expect(createRes.body.totalBudgetAmount).toBeNull();

    const detailRes = await request(app.getHttpServer())
      .get(`/learning-requests/${createRes.body.id}`)
      .set("Cookie", ["session=dev-learner-prep"])
      .expect(200);

    expect(detailRes.body.budgetRange).toEqual({ min: 20000, max: 40000 });
    expect(detailRes.body.totalBudgetAmount).toBeNull();
  });

  it("시드 예시 learning-request-seed-2가 totalBudgetAmount: 300000으로 직렬화된다", async () => {
    const detailRes = await request(app.getHttpServer())
      .get("/learning-requests/learning-request-seed-2")
      .set("Cookie", ["session=dev-learner-enrolled"])
      .expect(200);

    expect(detailRes.body.id).toBe("learning-request-seed-2");
    expect(detailRes.body.totalBudgetAmount).toBe(300000);
    expect(detailRes.body.budgetRange).toBeNull();

    const listRes = await request(app.getHttpServer())
      .get("/learning-requests")
      .set("Cookie", ["session=dev-learner-enrolled"])
      .expect(200);

    const seed2 = (listRes.body as Array<{ id: string; totalBudgetAmount: number | null }>).find(
      (item) => item.id === "learning-request-seed-2",
    );
    expect(seed2?.totalBudgetAmount).toBe(300000);
  });

  it("learner 역할이 없는 튜터(dev-tutor)는 학습 요청을 생성할 수 없다 (403 FORBIDDEN)", async () => {
    const res = await request(app.getHttpServer())
      .post("/learning-requests")
      .set("Cookie", ["session=dev-tutor"])
      .send({
        goal: "튜터 권한 차단 확인",
        lifeZoneId: LIFE_ZONE_MAIN,
        totalBudgetAmount: 50000,
      })
      .expect(403);

    expect(res.body.code).toBe("FORBIDDEN");
  });
});

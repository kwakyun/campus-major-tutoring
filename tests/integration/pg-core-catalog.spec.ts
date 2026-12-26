import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PgPoolService } from "../../apps/api/src/common/persistence/postgres";
import { PgAdminAuditRepository } from "../../apps/api/src/modules/admin/pg-admin-audit.repository";
import { PgUserRepository } from "../../apps/api/src/modules/auth/pg-user.repository";
import { PgTutorAvailabilityRepository } from "../../apps/api/src/modules/availability/pg-tutor-availability.repository";
import { PgCoursesRepository } from "../../apps/api/src/modules/course/pg-courses.repository";
import { PgLearningRequestsRepository } from "../../apps/api/src/modules/matching/pg-learning-requests.repository";
import { PgWaitlistEntriesRepository } from "../../apps/api/src/modules/matching/pg-waitlist-entries.repository";
import { PgSubscriptionRepository } from "../../apps/api/src/modules/subscription/pg-subscription.repository";
import { PRO_MONTHLY_PRICE_KRW } from "../../apps/api/src/modules/subscription/subscription.repository.port";

const DATABASE_URL = process.env.DATABASE_URL?.trim();
const SEED_CAMPUS_ID = "00000000-0000-0000-0000-000000000001";
const SEED_LIFE_ZONE_ID = "00000000-0000-0000-0000-000000000101";
const SEED_SUBJECT_CS = "00000000-0000-0000-0000-000000000203";
const SEED_SUBJECT_DESIGN = "00000000-0000-0000-0000-000000000216";

if (!DATABASE_URL) {
  console.log("[pg-test] DATABASE_URL 미설정으로 건너뜀 (pg-core-catalog.spec.ts)");
}

describe.skipIf(!DATABASE_URL)("PG 통합: 수업 검색·가능시간·학습요청·대기·구독·감사로그 영속화", () => {
  const prevPersistenceMode = process.env.PERSISTENCE_MODE;
  const createdUserIds: string[] = [];
  const createdCourseIds: string[] = [];
  const createdRequestIds: string[] = [];
  const createdAuditIds: string[] = [];
  let pool: PgPoolService;

  beforeAll(async () => {
    process.env.PERSISTENCE_MODE = "postgres";
    pool = new PgPoolService({ connectionString: DATABASE_URL });
    await pool.query(
      `INSERT INTO campuses (id, name, region) VALUES ($1, '부산대학교', '부산') ON CONFLICT (id) DO NOTHING`,
      [SEED_CAMPUS_ID],
    );
    await pool.query(
      `INSERT INTO life_zones (id, name, radius_meters) VALUES ($1, '부산대학교 정문~부산대역 생활권', 1500) ON CONFLICT (id) DO NOTHING`,
      [SEED_LIFE_ZONE_ID],
    );
    await pool.query(
      `INSERT INTO campus_life_zones (campus_id, life_zone_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [SEED_CAMPUS_ID, SEED_LIFE_ZONE_ID],
    );
    await pool.query(
      `INSERT INTO subjects (id, name) VALUES ($1, '자료구조와 알고리즘'), ($2, 'UI/UX·피그마 디자인') ON CONFLICT (id) DO NOTHING`,
      [SEED_SUBJECT_CS, SEED_SUBJECT_DESIGN],
    );
  });

  afterAll(async () => {
    if (pool) {
      if (createdAuditIds.length > 0) {
        await pool.query(`DELETE FROM admin_audit_logs WHERE id = ANY($1::uuid[])`, [createdAuditIds]);
      }
      if (createdRequestIds.length > 0) {
        await pool.query(`DELETE FROM learning_requests WHERE id = ANY($1::uuid[])`, [createdRequestIds]);
      }
      if (createdCourseIds.length > 0) {
        await pool.query(`DELETE FROM courses WHERE id = ANY($1::uuid[])`, [createdCourseIds]);
      }
      if (createdUserIds.length > 0) {
        await pool.query(`DELETE FROM users WHERE id = ANY($1::uuid[])`, [createdUserIds]);
      }
      await pool.onModuleDestroy();
    }
    if (prevPersistenceMode === undefined) {
      delete process.env.PERSISTENCE_MODE;
    } else {
      process.env.PERSISTENCE_MODE = prevPersistenceMode;
    }
  });

  it("수업 필터·동의어 검색·버전 복제·가능시간·학습요청(totalBudgetAmount)·대기·구독·감사로그가 재시작 후에도 유지된다", async () => {
    const suffix = randomUUID().slice(0, 8);
    const userRepo = new PgUserRepository(pool);
    const tutor = await userRepo.createUser({
      email: `pg-cat-tutor-${suffix}@example.invalid`,
      displayName: "카탈로그 튜터",
      passwordHash: "hash",
      roles: ["tutor"],
      identityVerificationStatus: "verified",
      schoolAffiliation: { campusId: SEED_CAMPUS_ID, affiliationType: "enrolled" },
    });
    const learner = await userRepo.createUser({
      email: `pg-cat-learner-${suffix}@example.invalid`,
      displayName: "카탈로그 학습자",
      passwordHash: "hash",
      roles: ["learner"],
      identityVerificationStatus: "self_reported",
      schoolAffiliation: { campusId: null, affiliationType: "prep" },
    });
    const operator = await userRepo.createUser({
      email: `pg-cat-op-${suffix}@example.invalid`,
      displayName: "카탈로그 운영자",
      passwordHash: "hash",
      roles: ["operator"],
      identityVerificationStatus: "verified",
      schoolAffiliation: { campusId: null, affiliationType: "none" },
      operatorPermissions: ["ops.course_review", "ops.matching"],
    });
    createdUserIds.push(tutor.userId, learner.userId, operator.userId);

    const coursesRepo1 = new PgCoursesRepository(pool);
    await coursesRepo1.hydrate();

    const groupCourse = await coursesRepo1.create(tutor.userId, {
      subjectId: SEED_SUBJECT_CS,
      category: "it",
      customTopic: `자료구조 집중 ${suffix}`,
      classFormat: "group",
      capacity: 3,
      lifeZoneId: SEED_LIFE_ZONE_ID,
      learningGoal: `자료구조와 알고리즘 핵심 ${suffix}`,
      unitBreakdown: [{ title: "1주차: 트리·그래프" }],
      totalMinutes: 120,
      askingPrice: 45000,
    });
    createdCourseIds.push(groupCourse.id);

    const designCourse = await coursesRepo1.create(tutor.userId, {
      subjectId: SEED_SUBJECT_DESIGN,
      category: "design",
      customTopic: `Figma 오토레이아웃 ${suffix}`,
      classFormat: "one_on_one",
      capacity: 1,
      lifeZoneId: SEED_LIFE_ZONE_ID,
      learningGoal: `디자인 시스템 기초 ${suffix}`,
      totalMinutes: 60,
      askingPrice: 35000,
    });
    createdCourseIds.push(designCourse.id);

    await coursesRepo1.update(groupCourse.id, tutor.userId, { status: "pending_review" });
    await coursesRepo1.adminReview(groupCourse.id, "approve", "심사 승인");
    await coursesRepo1.update(designCourse.id, tutor.userId, { status: "pending_review" });
    await coursesRepo1.adminReview(designCourse.id, "approve", "심사 승인");
    const clonedVersion = await coursesRepo1.cloneVersion(groupCourse.id, tutor.userId, groupCourse.id);
    expect(clonedVersion.version).toBe(2);

    // 가능 시간 병합 저장
    const availRepo1 = new PgTutorAvailabilityRepository(pool);
    const merged = await availRepo1.setWindows(tutor.userId, [
      { start: "2026-10-19T18:00:00+09:00", end: "2026-10-19T20:00:00+09:00" },
      { start: "2026-10-19T19:00:00+09:00", end: "2026-10-19T21:00:00+09:00" },
    ]);
    expect(merged).toHaveLength(1);

    // 학습 요청(totalBudgetAmount 포함) + 대기 신청(중복 방지)
    const lrRepo1 = new PgLearningRequestsRepository(pool);
    const wlRepo1 = new PgWaitlistEntriesRepository(pool);
    const req = await lrRepo1.create(learner.userId, {
      goal: `자료구조 기말 대비 ${suffix}`,
      lifeZoneId: SEED_LIFE_ZONE_ID,
      totalBudgetAmount: 180000,
      acquisitionChannel: "organic",
    });
    createdRequestIds.push(req.id);
    await lrRepo1.flush();

    const wlFirst = await wlRepo1.createAsync(req.id, learner.userId, {
      alternativeTimeAccepted: true,
      notifyConsent: true,
    });
    const wlDup = await wlRepo1.createAsync(req.id, learner.userId, {
      alternativeTimeAccepted: true,
      notifyConsent: true,
    });
    expect(wlFirst.isNew).toBe(true);
    expect(wlDup.isNew).toBe(false);
    expect(wlDup.record.id).toBe(wlFirst.record.id);

    // Pro 구독 + 감사 로그
    const subRepo1 = new PgSubscriptionRepository(pool);
    const now = new Date();
    const end = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    await subRepo1.save({
      tutorId: tutor.userId,
      planCode: "pro_monthly",
      status: "active",
      monthlyPriceKrw: PRO_MONTHLY_PRICE_KRW,
      currentPeriodStart: now.toISOString(),
      currentPeriodEnd: end.toISOString(),
      receiptNo: `RCP-PG-${suffix}`,
    });

    const auditRepo1 = new PgAdminAuditRepository(pool);
    const audit = await auditRepo1.record({
      actionType: "course_review",
      targetId: groupCourse.id,
      reviewerId: operator.userId,
      decision: "published",
      reason: "정상 승인",
    });
    createdAuditIds.push(audit.id);

    await coursesRepo1.flush();

    // 재시작 시뮬레이션
    const restartedPool = new PgPoolService({ connectionString: DATABASE_URL });
    try {
      const coursesRepo2 = new PgCoursesRepository(restartedPool);
      const availRepo2 = new PgTutorAvailabilityRepository(restartedPool);
      const lrRepo2 = new PgLearningRequestsRepository(restartedPool);
      const wlRepo2 = new PgWaitlistEntriesRepository(restartedPool);
      const subRepo2 = new PgSubscriptionRepository(restartedPool);
      const auditRepo2 = new PgAdminAuditRepository(restartedPool);

      await Promise.all([
        coursesRepo2.hydrate(),
        availRepo2.hydrate(),
        lrRepo2.hydrate(),
        wlRepo2.hydrate(),
        subRepo2.hydrate(),
        auditRepo2.hydrate(),
      ]);

      // W1 동의어 검색 ("자구" -> 자료구조) + classFormat + campusId 필터 검증
      const searchRes = await coursesRepo2.listPublic({
        q: "자구",
        category: "it",
        classFormat: "group",
        campusId: SEED_CAMPUS_ID,
      });
      expect(searchRes.items.some((c) => c.id === groupCourse.id)).toBe(true);
      expect(searchRes.items.every((c) => c.classFormat === "group")).toBe(true);

      const figmaSearch = await coursesRepo2.listPublic({ q: "피그마", category: "design" });
      expect(figmaSearch.items.some((c) => c.id === designCourse.id)).toBe(true);
      expect(await coursesRepo2.listVersions(groupCourse.id)).toHaveLength(2);

      // 가능 시간
      const loadedWindows = await availRepo2.getWindows(tutor.userId);
      expect(loadedWindows).toHaveLength(1);
      expect(
        await availRepo2.hasAvailabilityOverlapping(tutor.userId, {
          start: "2026-10-19T19:30:00+09:00",
          end: "2026-10-19T20:30:00+09:00",
        }),
      ).toBe(true);

      // 학습 요청 total_budget_amount_krw + 대기
      const loadedReq = await lrRepo2.findById(req.id);
      expect(loadedReq?.totalBudgetAmount).toBe(180000);
      expect((await wlRepo2.findById(wlFirst.record.id))?.notifyConsent).toBe(true);

      // 구독 + 감사 로그
      const loadedSub = await subRepo2.findByTutorId(tutor.userId);
      expect(loadedSub?.planCode).toBe("pro_monthly");
      expect(loadedSub?.monthlyPriceKrw).toBe(9900);
      expect((await auditRepo2.listByTarget(groupCourse.id)).some((a) => a.id === audit.id)).toBe(true);
    } finally {
      await restartedPool.onModuleDestroy();
    }
  });
});

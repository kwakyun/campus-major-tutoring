import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DomainError } from "../../apps/api/src/common/errors";
import { PgPoolService } from "../../apps/api/src/common/persistence/postgres";
import { PgUserRepository } from "../../apps/api/src/modules/auth/pg-user.repository";
import { PgCoursesRepository } from "../../apps/api/src/modules/course/pg-courses.repository";
import { PgNegotiationRepository } from "../../apps/api/src/modules/negotiation/pg-negotiation.repository";

const DATABASE_URL = process.env.DATABASE_URL?.trim();
const SEED_CAMPUS_ID = "00000000-0000-0000-0000-000000000001";
const SEED_LIFE_ZONE_ID = "00000000-0000-0000-0000-000000000101";
const SEED_SUBJECT_CS = "00000000-0000-0000-0000-000000000203";

if (!DATABASE_URL) {
  console.log("[pg-test] DATABASE_URL 미설정으로 건너뜀 (pg-tx-negotiation.spec.ts)");
}

describe.skipIf(!DATABASE_URL)("PG 트랜잭션 통합: 협의·재제안·동시 수락 1건만 AGREED", () => {
  const prevPersistenceMode = process.env.PERSISTENCE_MODE;
  const createdUserIds: string[] = [];
  const createdCourseIds: string[] = [];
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
      `INSERT INTO subjects (id, name) VALUES ($1, '자료구조와 알고리즘') ON CONFLICT (id) DO NOTHING`,
      [SEED_SUBJECT_CS],
    );
  });

  afterAll(async () => {
    if (pool) {
      if (createdCourseIds.length > 0) {
        await pool.query(`DELETE FROM conversations WHERE course_id = ANY($1::uuid[])`, [createdCourseIds]);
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

  it("재제안 시 이전 제안 SUPERSEDED 전이 및 동일 제안 동시 수락 시 정확히 1건만 AGREED가 된다", async () => {
    const suffix = randomUUID().slice(0, 8);
    const userRepo = new PgUserRepository(pool);
    const tutor = await userRepo.createUser({
      email: `pg-neg-tutor-${suffix}@example.invalid`,
      displayName: "협의 튜터",
      passwordHash: "hash",
      roles: ["tutor"],
      identityVerificationStatus: "verified",
      schoolAffiliation: { campusId: SEED_CAMPUS_ID, affiliationType: "enrolled" },
    });
    const learner = await userRepo.createUser({
      email: `pg-neg-learner-${suffix}@example.invalid`,
      displayName: "협의 학습자",
      passwordHash: "hash",
      roles: ["learner"],
      identityVerificationStatus: "self_reported",
      schoolAffiliation: { campusId: null, affiliationType: "prep" },
    });
    createdUserIds.push(tutor.userId, learner.userId);

    const coursesRepo = new PgCoursesRepository(pool);
    const course = await coursesRepo.createAsync(tutor.userId, {
      subjectId: SEED_SUBJECT_CS,
      category: "it",
      lifeZoneId: SEED_LIFE_ZONE_ID,
      learningGoal: `협의 테스트 수업 ${suffix}`,
      askingPrice: 30000,
    });
    createdCourseIds.push(course.id);

    const negRepo = new PgNegotiationRepository(pool);

    // 자기 거래 차단 확인
    await expect(
      negRepo.createConversationAsync(course.id, tutor.userId, tutor.userId),
    ).rejects.toThrowError(/자기 자신의 개설 수업/);

    const conv = await negRepo.createConversationAsync(
      course.id,
      tutor.userId,
      learner.userId,
      undefined,
      course.learningGoal,
    );

    const prop1 = await negRepo.createProposalAsync(conv.id, tutor.userId, true, {
      scheduledStart: "2026-11-01T10:00:00.000Z",
      scheduledEnd: "2026-11-01T11:00:00.000Z",
      location: "부산대 정문 카페",
      agreedPriceAmount: 30000,
    });

    // 재제안 발행 -> prop1은 SUPERSEDED
    const prop2 = await negRepo.createProposalAsync(conv.id, tutor.userId, true, {
      scheduledStart: "2026-11-01T11:00:00.000Z",
      scheduledEnd: "2026-11-01T12:00:00.000Z",
      location: "부산대 스터디룸",
      agreedPriceAmount: 28000,
    });
    expect(prop2.version).toBe(2);

    const reloadedProp1 = await negRepo.getProposalAsync(prop1.id);
    expect(reloadedProp1?.status).toBe("superseded");

    // 구버전 수락 차단(STALE_PROPOSAL)
    await expect(
      negRepo.agreeProposalAsync(prop1.id, learner.userId, false),
    ).rejects.toMatchObject({ code: "STALE_PROPOSAL" });

    // 동일 제안(prop2)에 대해 5건 동시 수락 요청 -> 정확히 1건만 성공(agreed), 4건 409 CONDITION_NOT_MET
    const concurrentResults = await Promise.allSettled([
      negRepo.agreeProposalAsync(prop2.id, learner.userId, false),
      negRepo.agreeProposalAsync(prop2.id, learner.userId, false),
      negRepo.agreeProposalAsync(prop2.id, learner.userId, false),
      negRepo.agreeProposalAsync(prop2.id, learner.userId, false),
      negRepo.agreeProposalAsync(prop2.id, learner.userId, false),
    ]);

    const fulfilled = concurrentResults.filter((r) => r.status === "fulfilled");
    const rejected = concurrentResults.filter((r) => r.status === "rejected");

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(4);
    expect(fulfilled[0].status === "fulfilled" && fulfilled[0].value.status).toBe("agreed");

    for (const rej of rejected) {
      expect(rej.status).toBe("rejected");
      if (rej.status === "rejected") {
        expect(rej.reason).toBeInstanceOf(DomainError);
        expect((rej.reason as DomainError).code).toBe("CONDITION_NOT_MET");
      }
    }

    // 읽음 상태 저장 + 재시작 시뮬레이션
    await negRepo.markRead(conv.id, learner.userId);
    await negRepo.flush();

    const restartedPool = new PgPoolService({ connectionString: DATABASE_URL });
    try {
      const negRepo2 = new PgNegotiationRepository(restartedPool);
      await negRepo2.hydrate();

      const loadedConv = await negRepo2.getConversation(conv.id);
      expect(loadedConv?.currentProposalId).toBe(prop2.id);
      expect(loadedConv?.currentVersion).toBe(2);
      expect((await negRepo2.getProposal(prop2.id))?.status).toBe("agreed");
      expect(await negRepo2.getReadState(conv.id, learner.userId)).toBeDefined();

      const msgs = await negRepo2.getMessagesAsync(conv.id);
      const agreedSystemMsgs = msgs.filter((m) => m.text.includes("최종 합의되었습니다"));
      expect(agreedSystemMsgs).toHaveLength(1);
    } finally {
      await restartedPool.onModuleDestroy();
    }
  });
});

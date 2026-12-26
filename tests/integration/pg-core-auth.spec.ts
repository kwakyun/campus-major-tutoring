import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PgPoolService } from "../../apps/api/src/common/persistence/postgres";
import { AuthService } from "../../apps/api/src/modules/auth/auth.service";
import { PgAuthSessionRepository } from "../../apps/api/src/modules/auth/pg-auth-session.repository";
import { PgUserRepository } from "../../apps/api/src/modules/auth/pg-user.repository";
import { FREELANCER_POLICY_VERSION } from "../../apps/api/src/modules/auth/user.repository.port";
import { PgTutorProfileRepository } from "../../apps/api/src/modules/identity/pg-tutor-profile.repository";
import { PgVerificationRepository } from "../../apps/api/src/modules/verifications/pg-verification.repository";

const DATABASE_URL = process.env.DATABASE_URL?.trim();
const SEED_CAMPUS_ID = "00000000-0000-0000-0000-000000000001";

if (!DATABASE_URL) {
  console.log("[pg-test] DATABASE_URL 미설정으로 건너뜀 (pg-core-auth.spec.ts)");
}

describe.skipIf(!DATABASE_URL)("PG 통합: 인증·세션·프로필·신원확인 영속화 및 재시작 유지", () => {
  const prevPersistenceMode = process.env.PERSISTENCE_MODE;
  const createdUserIds: string[] = [];
  let pool: PgPoolService;

  beforeAll(async () => {
    process.env.PERSISTENCE_MODE = "postgres";
    pool = new PgPoolService({ connectionString: DATABASE_URL });
    await pool.query(
      `INSERT INTO campuses (id, name, region)
       VALUES ($1, '부산대학교', '부산')
       ON CONFLICT (id) DO NOTHING`,
      [SEED_CAMPUS_ID],
    );
  });

  afterAll(async () => {
    if (pool) {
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

  it("가입·로그인·프리랜서 동의·세션 철회·프로필·인증(evidenceKey만)이 새 풀/저장소 재시작 후에도 유지된다", async () => {
    const suffix = randomUUID().slice(0, 8);
    const tutorEmail = `pg-tutor-${suffix}@example.invalid`;
    const learnerEmail = `pg-learner-${suffix}@example.invalid`;
    const reviewerEmail = `pg-operator-${suffix}@example.invalid`;

    const userRepo1 = new PgUserRepository(pool);
    const sessionRepo1 = new PgAuthSessionRepository(pool);
    const authService1 = new AuthService(userRepo1, sessionRepo1);
    const profileRepo1 = new PgTutorProfileRepository(pool);
    const verificationRepo1 = new PgVerificationRepository(pool);

    // 1. 튜터 가입 (프리랜서 동의 + 재학 소속)
    const tutorReg = await authService1.register({
      email: tutorEmail,
      password: "Password123!",
      displayName: "PG 튜터",
      role: "tutor",
      affiliationType: "enrolled",
      campusId: SEED_CAMPUS_ID,
      freelancerAgreementAccepted: true,
    });
    createdUserIds.push(tutorReg.user.userId);
    expect(tutorReg.user.roles).toEqual(["tutor"]);
    expect(tutorReg.user.freelancerAcknowledgedAt).toBeTruthy();
    expect(tutorReg.user.schoolAffiliation).toEqual({
      campusId: SEED_CAMPUS_ID,
      affiliationType: "enrolled",
    });

    // 2. 일반 학생(prep, campusId null) 가입 (SRC-01)
    const learnerReg = await authService1.register({
      email: learnerEmail,
      password: "Password123!",
      displayName: "PG 학습자",
      role: "learner",
      affiliationType: "prep",
    });
    createdUserIds.push(learnerReg.user.userId);
    expect(learnerReg.user.schoolAffiliation).toEqual({
      campusId: null,
      affiliationType: "prep",
    });

    // 3. 동일 이메일 중복 가입 차단
    await expect(
      authService1.register({
        email: tutorEmail,
        password: "Password123!",
        displayName: "중복 튜터",
        role: "tutor",
        freelancerAgreementAccepted: true,
      }),
    ).rejects.toThrowError(/이미 가입된 이메일/);

    // 4. 운영자 생성 + 로그아웃 토큰 철회
    const reviewer = await userRepo1.createUser({
      email: reviewerEmail,
      displayName: "PG 운영자",
      passwordHash: "hash",
      roles: ["operator"],
      identityVerificationStatus: "verified",
      schoolAffiliation: { campusId: null, affiliationType: "none" },
      operatorPermissions: ["ops.verification_review"],
    });
    createdUserIds.push(reviewer.userId);

    const revokedSessionId = `sid-${suffix}`;
    await sessionRepo1.revokeToken(revokedSessionId, Date.now() + 60 * 60 * 1000);
    expect(await sessionRepo1.isRevoked(revokedSessionId)).toBe(true);

    // 5. 튜터 자기기재 프로필 저장 + 신원확인 신청/승인 (evidenceKey 문자열만 저장)
    await profileRepo1.upsert(tutorReg.user.userId, {
      selfReportedSchool: "부산대학교",
      selfReportedMajor: "컴퓨터공학과",
      selfReportedCareer: [{ label: "알고리즘 TA 1년", verified: false }],
    });
    await profileRepo1.flush();

    const verification = await verificationRepo1.create(
      tutorReg.user.userId,
      "school_enrollment",
      `private-evidence/enrollment-${suffix}.pdf`,
    );
    await verificationRepo1.updateReview(verification.id, reviewer.userId, "verified", null);
    await verificationRepo1.flush();
    await userRepo1.updateVerificationStatus(tutorReg.user.userId, "verified");

    // 6. 재시작 시뮬레이션 — 완전히 새로운 PgPoolService + 저장소 인스턴스로 재조회
    const restartedPool = new PgPoolService({ connectionString: DATABASE_URL });
    try {
      const userRepo2 = new PgUserRepository(restartedPool);
      const sessionRepo2 = new PgAuthSessionRepository(restartedPool);
      const authService2 = new AuthService(userRepo2, sessionRepo2);
      const profileRepo2 = new PgTutorProfileRepository(restartedPool);
      const verificationRepo2 = new PgVerificationRepository(restartedPool);

      await profileRepo2.hydrate();
      await verificationRepo2.hydrate();

      const loginResult = await authService2.login({
        email: tutorEmail,
        password: "Password123!",
      });
      expect(loginResult.user.userId).toBe(tutorReg.user.userId);
      expect(loginResult.user.identityVerificationStatus).toBe("verified");
      expect(loginResult.user.freelancerAcknowledgedAt).toBeTruthy();

      const loadedUser = await userRepo2.findById(tutorReg.user.userId);
      expect(loadedUser?.freelancerPolicyVersion).toBe(FREELANCER_POLICY_VERSION);

      expect(await sessionRepo2.isRevoked(revokedSessionId)).toBe(true);

      const loadedProfile = await profileRepo2.findByUserId(tutorReg.user.userId);
      expect(loadedProfile?.selfReportedSchool).toBe("부산대학교");
      expect(loadedProfile?.selfReportedMajor).toBe("컴퓨터공학과");
      expect(loadedProfile?.selfReportedCareer).toEqual([
        { label: "알고리즘 TA 1년", verified: false },
      ]);

      const loadedVerification = await verificationRepo2.findById(verification.id);
      expect(loadedVerification?.status).toBe("verified");
      expect(loadedVerification?.evidenceKey).toBe(`private-evidence/enrollment-${suffix}.pdf`);
      expect(loadedVerification?.reviewedBy).toBe(reviewer.userId);
    } finally {
      await restartedPool.onModuleDestroy();
    }
  });
});

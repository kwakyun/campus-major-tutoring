import { SessionUser } from "./session-user";

/**
 * 세션 쿠키 → SessionUser 검증 인터페이스.
 *
 * 실제 구현(Supabase Auth 연동 등)은 계약 미체결로 아직 없다(docs/decisions/policies.md).
 * 이 인터페이스 덕분에 "테스트 대역"과 "실제 인증"을 명확히 분리해 교체할 수 있다.
 */
export interface SessionVerifier {
  verify(sessionCookieValue: string | undefined): Promise<SessionUser | null>;
}

/**
 * 로컬 개발·통합 테스트 전용 테스트 대역.
 *
 * 절대 production에서 사용하지 않는다 — main.ts 부팅 단계와 AuthTestBypassGuard가
 * 이중으로 차단한다.
 */
export class DevSessionVerifier implements SessionVerifier {
  private readonly fixtures: Record<string, SessionUser> = {
    "dev-learner-prep": {
      userId: "seed-learner-prep-0001",
      roles: ["learner"],
      identityVerificationStatus: "self_reported",
      schoolAffiliation: { campusId: null, affiliationType: "prep" },
    },
    "dev-learner-enrolled": {
      userId: "seed-learner-enrolled-0001",
      roles: ["learner"],
      identityVerificationStatus: "verified",
      schoolAffiliation: { campusId: "campus-dev-1", affiliationType: "enrolled" },
    },
    "dev-tutor": {
      userId: "seed-tutor-0001",
      roles: ["tutor"],
      identityVerificationStatus: "pending",
      schoolAffiliation: { campusId: "campus-dev-1", affiliationType: "enrolled" },
    },
    // IMP-01-R10: 재학 인증이 완료된 시드 튜터(seed-tutor-0003). 인증 화면·두 튜터 시나리오 테스트용.
    "dev-tutor-verified": {
      userId: "seed-tutor-0003",
      roles: ["tutor"],
      identityVerificationStatus: "verified",
      schoolAffiliation: { campusId: "campus-dev-1", affiliationType: "enrolled" },
    },
    "dev-operator": {
      userId: "seed-operator-0001",
      roles: ["operator"],
      identityVerificationStatus: "verified",
      schoolAffiliation: { campusId: null, affiliationType: "none" },
      operatorPermissions: ["ops.verification_review", "ops.matching"],
    },
  };

  async verify(sessionCookieValue: string | undefined): Promise<SessionUser | null> {
    if (!sessionCookieValue) return null;
    return this.fixtures[sessionCookieValue] ?? null;
  }
}

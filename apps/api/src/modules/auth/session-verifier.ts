import { SessionUser } from "./session-user";
import { verifySessionToken } from "./session-token.util";
import type { AuthSessionRepositoryPort, UserRepositoryPort } from "./user.repository.port";

/**
 * 세션 쿠키 → SessionUser 검증 인터페이스.
 */
export interface SessionVerifier {
  verify(sessionCookieValue: string | undefined): Promise<SessionUser | null>;
}

/**
 * HMAC-SHA256 서명 세션 토큰(`v1.<payload>.<hmac>`) 검증기.
 */
export class SignedSessionVerifier implements SessionVerifier {
  constructor(
    private readonly userRepo: UserRepositoryPort,
    private readonly sessionRepo?: AuthSessionRepositoryPort,
  ) {}

  async verify(sessionCookieValue: string | undefined): Promise<SessionUser | null> {
    const payload = verifySessionToken(sessionCookieValue);
    if (!payload) return null;

    if (this.sessionRepo && (await this.sessionRepo.isRevoked(payload.sid))) {
      return null;
    }

    const user = await this.userRepo.findById(payload.sub);
    if (!user) return null;

    return {
      userId: user.userId,
      roles: [...user.roles],
      identityVerificationStatus: user.identityVerificationStatus,
      schoolAffiliation: { ...user.schoolAffiliation },
      ...(user.operatorPermissions ? { operatorPermissions: [...user.operatorPermissions] } : {}),
    };
  }
}

/**
 * 로컬 개발·통합 테스트 전용 테스트 대역.
 *
 * 절대 production에서 사용하지 않는다 — main.ts 부팅 단계와 SessionGuard가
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
      operatorPermissions: [
        "ops.verification_review",
        "ops.matching",
        "ops.course_review",
        "ops.finance",
        "ops.content_moderation",
      ],
    },
  };

  async verify(sessionCookieValue: string | undefined): Promise<SessionUser | null> {
    if (!sessionCookieValue) return null;
    return this.fixtures[sessionCookieValue] ?? null;
  }
}

/**
 * 서명된 세션 토큰을 최우선으로 검증하고, 로컬 환경에서만 레거시 `dev-*` 쿠키를 폴백 허용한다.
 */
export class CompositeSessionVerifier implements SessionVerifier {
  constructor(
    private readonly primary: SessionVerifier,
    private readonly fallback?: SessionVerifier,
  ) {}

  async verify(sessionCookieValue: string | undefined): Promise<SessionUser | null> {
    if (!sessionCookieValue) return null;

    const signedUser = await this.primary.verify(sessionCookieValue);
    if (signedUser) return signedUser;

    if (this.fallback) {
      return this.fallback.verify(sessionCookieValue);
    }

    return null;
  }
}

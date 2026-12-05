import { CanActivate, ExecutionContext, Inject, Injectable, Optional } from "@nestjs/common";
import type { Request } from "express";
import { DomainError } from "../../common/errors";
import {
  sharedFallbackSessionRepository,
  sharedFallbackUserRepository,
} from "./in-memory-user.repository";
import {
  CompositeSessionVerifier,
  DevSessionVerifier,
  SessionVerifier,
  SignedSessionVerifier,
} from "./session-verifier";
import {
  AUTH_SESSION_REPOSITORY,
  type AuthSessionRepositoryPort,
  USER_REPOSITORY,
  type UserRepositoryPort,
} from "./user.repository.port";

export const SESSION_COOKIE_NAME = "session";

/**
 * 세션 검증 가드.
 *
 * - 서명된 HttpOnly 세션 쿠키(`v1.<payload>.<hmac>`)를 최우선으로 검증한다.
 * - APP_ENV !== "production" 환경에서는 기존 통합/블랙박스 테스트 호환을 위해 `dev-*` 쿠키를 폴백 허용한다.
 * - 운영(APP_ENV=production)에서는 DevSessionVerifier를 절대 비활성화한다.
 */
@Injectable()
export class SessionGuard implements CanActivate {
  private readonly verifier: SessionVerifier;

  constructor(
    @Optional() @Inject(USER_REPOSITORY) userRepo?: UserRepositoryPort,
    @Optional() @Inject(AUTH_SESSION_REPOSITORY) sessionRepo?: AuthSessionRepositoryPort,
  ) {
    const appEnv = process.env.APP_ENV ?? "local";
    const bypassEnabled = process.env.AUTH_TEST_BYPASS === "true";

    const resolvedUserRepo = userRepo ?? sharedFallbackUserRepository;
    const resolvedSessionRepo = sessionRepo ?? sharedFallbackSessionRepository;
    const signedVerifier = new SignedSessionVerifier(resolvedUserRepo, resolvedSessionRepo);

    if (appEnv === "production") {
      if (bypassEnabled) {
        // 방어적 이중 차단(main.ts에서도 부팅 자체를 막는다).
        throw new Error("AUTH_TEST_BYPASS=true는 production에서 허용되지 않습니다.");
      }
      this.verifier = signedVerifier;
    } else {
      this.verifier = new CompositeSessionVerifier(signedVerifier, new DevSessionVerifier());
    }
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const cookieValue = request.cookies?.[SESSION_COOKIE_NAME];
    const user = await this.verifier.verify(cookieValue);

    if (!user) {
      throw new DomainError("UNAUTHENTICATED", "로그인이 필요합니다.");
    }

    (request as Request & { user: typeof user }).user = user;
    return true;
  }
}

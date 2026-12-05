import { CanActivate, ExecutionContext, Injectable, SetMetadata } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import { DomainError } from "../../common/errors";
import { SessionUser } from "./session-user";

export type AppRole = SessionUser["roles"][number];

export const ROLES_KEY = "requiredRoles";

/**
 * 컨트롤러 핸들러 또는 클래스에 필요한 역할을 선언한다.
 * SessionGuard 이후에 적용해야 한다.
 */
export const RequireRoles = (...roles: AppRole[]) => SetMetadata(ROLES_KEY, roles);

/**
 * 역할 기반 접근 제어(RBAC) 가드.
 * `@RequireRoles(...)`에 지정된 역할 중 하나 이상을 보유한 사용자만 통과시킨다.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<AppRole[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request & { user?: SessionUser }>();
    const user = request.user;

    if (!user) {
      throw new DomainError("UNAUTHENTICATED", "로그인이 필요합니다.");
    }

    const hasRole = requiredRoles.some((role) => user.roles.includes(role));
    if (!hasRole) {
      throw new DomainError(
        "FORBIDDEN",
        `이 작업에는 다음 역할 중 하나가 필요합니다: ${requiredRoles.join(", ")}`,
      );
    }

    return true;
  }
}

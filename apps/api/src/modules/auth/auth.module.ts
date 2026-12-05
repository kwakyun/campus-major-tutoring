import { Global, Module } from "@nestjs/common";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import {
  sharedFallbackSessionRepository,
  sharedFallbackUserRepository,
} from "./in-memory-user.repository";
import { OperatorPermissionGuard } from "./operator-permission.guard";
import { RolesGuard } from "./roles.guard";
import { SessionGuard } from "./session.guard";
import { AUTH_SESSION_REPOSITORY, USER_REPOSITORY } from "./user.repository.port";

@Global()
@Module({
  controllers: [AuthController],
  providers: [
    {
      provide: USER_REPOSITORY,
      useValue: sharedFallbackUserRepository,
    },
    {
      provide: AUTH_SESSION_REPOSITORY,
      useValue: sharedFallbackSessionRepository,
    },
    AuthService,
    SessionGuard,
    RolesGuard,
    OperatorPermissionGuard,
  ],
  exports: [
    USER_REPOSITORY,
    AUTH_SESSION_REPOSITORY,
    AuthService,
    SessionGuard,
    RolesGuard,
    OperatorPermissionGuard,
  ],
})
export class AuthModule {}

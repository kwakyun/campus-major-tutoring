import { Global, Module } from "@nestjs/common";
import { PgPersistenceModule, selectPersistenceAdapter } from "../../common/persistence/postgres";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import {
  sharedFallbackSessionRepository,
  sharedFallbackUserRepository,
} from "./in-memory-user.repository";
import { OperatorPermissionGuard } from "./operator-permission.guard";
import { PgAuthSessionRepository } from "./pg-auth-session.repository";
import { PgUserRepository } from "./pg-user.repository";
import { RolesGuard } from "./roles.guard";
import { SessionGuard } from "./session.guard";
import {
  AUTH_SESSION_REPOSITORY,
  type AuthSessionRepositoryPort,
  USER_REPOSITORY,
  type UserRepositoryPort,
} from "./user.repository.port";

@Global()
@Module({
  imports: [PgPersistenceModule],
  controllers: [AuthController],
  providers: [
    PgUserRepository,
    PgAuthSessionRepository,
    {
      provide: USER_REPOSITORY,
      useFactory: (pgRepo: PgUserRepository): UserRepositoryPort =>
        selectPersistenceAdapter<UserRepositoryPort>(sharedFallbackUserRepository, pgRepo),
      inject: [PgUserRepository],
    },
    {
      provide: AUTH_SESSION_REPOSITORY,
      useFactory: (pgRepo: PgAuthSessionRepository): AuthSessionRepositoryPort =>
        selectPersistenceAdapter<AuthSessionRepositoryPort>(sharedFallbackSessionRepository, pgRepo),
      inject: [PgAuthSessionRepository],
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

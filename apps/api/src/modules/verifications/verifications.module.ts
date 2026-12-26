import { Module } from "@nestjs/common";
import { PgPersistenceModule, selectPersistenceAdapter } from "../../common/persistence/postgres";
import { PgVerificationRepository } from "./pg-verification.repository";
import {
  VERIFICATION_REPOSITORY,
  type VerificationRepositoryPort,
} from "./verification.repository.port";
import { VerificationsController } from "./verifications.controller";
import { VerificationsRepository } from "./verifications.repository";
import { VerificationsService } from "./verifications.service";

@Module({
  imports: [PgPersistenceModule],
  controllers: [VerificationsController],
  providers: [
    VerificationsRepository,
    PgVerificationRepository,
    {
      provide: VERIFICATION_REPOSITORY,
      useFactory: (
        memoryRepo: VerificationsRepository,
        pgRepo: PgVerificationRepository,
      ): VerificationRepositoryPort =>
        selectPersistenceAdapter<VerificationRepositoryPort>(memoryRepo, pgRepo),
      inject: [VerificationsRepository, PgVerificationRepository],
    },
    VerificationsService,
  ],
  exports: [VerificationsService, VERIFICATION_REPOSITORY],
})
export class VerificationsModule {}

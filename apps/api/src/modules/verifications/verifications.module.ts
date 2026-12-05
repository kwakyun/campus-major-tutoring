import { Module } from "@nestjs/common";
import { VerificationsController } from "./verifications.controller";
import { VERIFICATION_REPOSITORY } from "./verification.repository.port";
import { VerificationsRepository } from "./verifications.repository";
import { VerificationsService } from "./verifications.service";

@Module({
  controllers: [VerificationsController],
  providers: [
    VerificationsRepository,
    {
      provide: VERIFICATION_REPOSITORY,
      useExisting: VerificationsRepository,
    },
    VerificationsService,
  ],
  exports: [VerificationsService, VERIFICATION_REPOSITORY],
})
export class VerificationsModule {}

import { Module } from "@nestjs/common";
import { VerificationsController } from "./verifications.controller";
import { VerificationsRepository } from "./verifications.repository";
import { VerificationsService } from "./verifications.service";

@Module({
  controllers: [VerificationsController],
  providers: [VerificationsRepository, VerificationsService],
  exports: [VerificationsService],
})
export class VerificationsModule {}

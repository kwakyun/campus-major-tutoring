import { Module } from "@nestjs/common";
import { TutorAvailabilityController, TutorPublicAvailabilityController } from "./availability.controller";
import { AvailabilityService } from "./availability.service";
import { TutorAvailabilityRepository } from "./tutor-availability.repository";

@Module({
  controllers: [TutorAvailabilityController, TutorPublicAvailabilityController],
  providers: [TutorAvailabilityRepository, AvailabilityService],
  exports: [AvailabilityService],
})
export class AvailabilityModule {}

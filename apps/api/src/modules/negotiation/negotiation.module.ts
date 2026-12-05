import { Module } from "@nestjs/common";
import { CourseModule } from "../course/course.module";
import { NegotiationController } from "./negotiation.controller";
import { NegotiationRepository } from "./negotiation.repository";
import { NEGOTIATION_REPOSITORY } from "./negotiation.repository.port";
import { NegotiationService } from "./negotiation.service";

@Module({
  imports: [CourseModule],
  controllers: [NegotiationController],
  providers: [
    NegotiationRepository,
    {
      provide: NEGOTIATION_REPOSITORY,
      useExisting: NegotiationRepository,
    },
    NegotiationService,
  ],
  exports: [NegotiationService, NEGOTIATION_REPOSITORY],
})
export class NegotiationModule {}

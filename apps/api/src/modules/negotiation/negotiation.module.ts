import { Module } from "@nestjs/common";
import { CourseModule } from "../course/course.module";
import { NegotiationController } from "./negotiation.controller";
import { NegotiationRepository } from "./negotiation.repository";
import { NegotiationService } from "./negotiation.service";

@Module({
  imports: [CourseModule],
  controllers: [NegotiationController],
  providers: [NegotiationRepository, NegotiationService],
  exports: [NegotiationService],
})
export class NegotiationModule {}

import { Module } from "@nestjs/common";
import { AvailabilityModule } from "../availability/availability.module";
import { CourseModule } from "../course/course.module";
import { RecommendationsController } from "./recommendations.controller";
import { RecommendationsService } from "./recommendations.service";

@Module({
  imports: [CourseModule, AvailabilityModule],
  controllers: [RecommendationsController],
  providers: [RecommendationsService],
})
export class RecommendationsModule {}

import { Module } from "@nestjs/common";
import { AvailabilityModule } from "../availability/availability.module";
import { ReferenceModule } from "../reference/reference.module";
import { CourseService } from "./course.service";
import { CoursesController } from "./courses.controller";
import { CoursesRepository } from "./courses.repository";

@Module({
  imports: [ReferenceModule, AvailabilityModule],
  controllers: [CoursesController],
  providers: [CoursesRepository, CourseService],
  exports: [CourseService],
})
export class CourseModule {}

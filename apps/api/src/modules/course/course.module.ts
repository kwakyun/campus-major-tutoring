import { Module } from "@nestjs/common";
import { PgPersistenceModule, selectPersistenceAdapter } from "../../common/persistence/postgres";
import { AvailabilityModule } from "../availability/availability.module";
import { ReferenceModule } from "../reference/reference.module";
import { CourseService } from "./course.service";
import { CoursesController } from "./courses.controller";
import { CoursesRepository } from "./courses.repository";
import { COURSES_REPOSITORY, type CoursesRepositoryPort } from "./courses.repository.port";
import { PgCoursesRepository } from "./pg-courses.repository";

const IN_MEMORY_COURSES_REPOSITORY = Symbol("IN_MEMORY_COURSES_REPOSITORY");

@Module({
  imports: [PgPersistenceModule, ReferenceModule, AvailabilityModule],
  controllers: [CoursesController],
  providers: [
    { provide: IN_MEMORY_COURSES_REPOSITORY, useClass: CoursesRepository },
    PgCoursesRepository,
    {
      provide: COURSES_REPOSITORY,
      useFactory: (
        memoryRepo: CoursesRepository,
        pgRepo: PgCoursesRepository,
      ): CoursesRepositoryPort =>
        selectPersistenceAdapter<CoursesRepositoryPort>(memoryRepo, pgRepo),
      inject: [IN_MEMORY_COURSES_REPOSITORY, PgCoursesRepository],
    },
    {
      provide: CoursesRepository,
      useExisting: COURSES_REPOSITORY,
    },
    CourseService,
  ],
  exports: [CourseService, COURSES_REPOSITORY],
})
export class CourseModule {}

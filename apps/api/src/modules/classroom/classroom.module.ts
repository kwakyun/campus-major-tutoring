import { Module } from "@nestjs/common";
import { PgPersistenceModule, selectPersistenceAdapter } from "../../common/persistence/postgres";
import { StorageModule } from "../../common/storage/storage.module";
import { BookingModule } from "../booking/booking.module";
import { CourseModule } from "../course/course.module";
import { ClassroomController } from "./classroom.controller";
import { CLASSROOM_REPOSITORY, type ClassroomRepositoryPort } from "./classroom.repository.port";
import { ClassroomService } from "./classroom.service";
import { InMemoryClassroomRepository } from "./in-memory-classroom.repository";
import { PgClassroomRepository } from "./pg-classroom.repository";

/**
 * V5.1 슬랙형 1:1 학습방 모듈 (V5-D).
 * - 기존 BookingModule·CourseModule과 StorageModule만 import한다.
 * - safety 모듈은 절대 import하지 않는다(체크인·완료 상태는 웹이 V5-C HTTP API로 직접 호출).
 */
@Module({
  imports: [PgPersistenceModule, StorageModule, BookingModule, CourseModule],
  controllers: [ClassroomController],
  providers: [
    InMemoryClassroomRepository,
    PgClassroomRepository,
    {
      provide: CLASSROOM_REPOSITORY,
      useFactory: (
        memoryRepo: InMemoryClassroomRepository,
        pgRepo: PgClassroomRepository,
      ): ClassroomRepositoryPort =>
        selectPersistenceAdapter<ClassroomRepositoryPort>(memoryRepo, pgRepo),
      inject: [InMemoryClassroomRepository, PgClassroomRepository],
    },
    ClassroomService,
  ],
  exports: [ClassroomService],
})
export class ClassroomModule {}

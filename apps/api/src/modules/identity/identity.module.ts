import { Module } from "@nestjs/common";
import { PgPersistenceModule, selectPersistenceAdapter } from "../../common/persistence/postgres";
import { BillingModule } from "../billing/billing.module";
import { CourseModule } from "../course/course.module";
import { VerificationsModule } from "../verifications/verifications.module";
import { PgTutorProfileRepository } from "./pg-tutor-profile.repository";
import { TutorProfileController } from "./tutor-profile.controller";
import { TutorProfileRepository } from "./tutor-profile.repository";
import {
  TUTOR_PROFILE_REPOSITORY,
  type TutorProfileRepositoryPort,
} from "./tutor-profile.repository.port";
import { TutorProfileService } from "./tutor-profile.service";

const IN_MEMORY_TUTOR_PROFILE_REPOSITORY = Symbol("IN_MEMORY_TUTOR_PROFILE_REPOSITORY");

@Module({
  imports: [PgPersistenceModule, VerificationsModule, CourseModule, BillingModule],
  controllers: [TutorProfileController],
  providers: [
    { provide: IN_MEMORY_TUTOR_PROFILE_REPOSITORY, useClass: TutorProfileRepository },
    PgTutorProfileRepository,
    {
      provide: TUTOR_PROFILE_REPOSITORY,
      useFactory: (
        memoryRepo: TutorProfileRepository,
        pgRepo: PgTutorProfileRepository,
      ): TutorProfileRepositoryPort =>
        selectPersistenceAdapter<TutorProfileRepositoryPort>(memoryRepo, pgRepo),
      inject: [IN_MEMORY_TUTOR_PROFILE_REPOSITORY, PgTutorProfileRepository],
    },
    {
      provide: TutorProfileRepository,
      useExisting: TUTOR_PROFILE_REPOSITORY,
    },
    TutorProfileService,
  ],
  exports: [TUTOR_PROFILE_REPOSITORY],
})
export class IdentityModule {}

import { Module } from "@nestjs/common";
import { PgPersistenceModule, selectPersistenceAdapter } from "../../common/persistence/postgres";
import {
  TutorAvailabilityController,
  TutorPublicAvailabilityController,
} from "./availability.controller";
import { AvailabilityService } from "./availability.service";
import { PgTutorAvailabilityRepository } from "./pg-tutor-availability.repository";
import { TutorAvailabilityRepository } from "./tutor-availability.repository";
import {
  TUTOR_AVAILABILITY_REPOSITORY,
  type TutorAvailabilityRepositoryPort,
} from "./tutor-availability.repository.port";

const IN_MEMORY_TUTOR_AVAILABILITY_REPOSITORY = Symbol("IN_MEMORY_TUTOR_AVAILABILITY_REPOSITORY");

@Module({
  imports: [PgPersistenceModule],
  controllers: [TutorAvailabilityController, TutorPublicAvailabilityController],
  providers: [
    { provide: IN_MEMORY_TUTOR_AVAILABILITY_REPOSITORY, useClass: TutorAvailabilityRepository },
    PgTutorAvailabilityRepository,
    {
      provide: TUTOR_AVAILABILITY_REPOSITORY,
      useFactory: (
        memoryRepo: TutorAvailabilityRepository,
        pgRepo: PgTutorAvailabilityRepository,
      ): TutorAvailabilityRepositoryPort =>
        selectPersistenceAdapter<TutorAvailabilityRepositoryPort>(memoryRepo, pgRepo),
      inject: [IN_MEMORY_TUTOR_AVAILABILITY_REPOSITORY, PgTutorAvailabilityRepository],
    },
    {
      provide: TutorAvailabilityRepository,
      useExisting: TUTOR_AVAILABILITY_REPOSITORY,
    },
    AvailabilityService,
  ],
  exports: [AvailabilityService, TUTOR_AVAILABILITY_REPOSITORY],
})
export class AvailabilityModule {}

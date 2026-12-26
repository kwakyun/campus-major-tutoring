import { Module } from "@nestjs/common";
import { PgPersistenceModule, selectPersistenceAdapter } from "../../common/persistence/postgres";
import { ReferenceModule } from "../reference/reference.module";
import { AdminMatchingController } from "./admin-matching.controller";
import { LearningRequestsController } from "./learning-requests.controller";
import { LearningRequestsRepository } from "./learning-requests.repository";
import {
  LEARNING_REQUESTS_REPOSITORY,
  type LearningRequestsRepositoryPort,
} from "./learning-requests.repository.port";
import { MatchingService } from "./matching.service";
import { PgLearningRequestsRepository } from "./pg-learning-requests.repository";
import { PgWaitlistEntriesRepository } from "./pg-waitlist-entries.repository";
import { WaitlistEntriesRepository } from "./waitlist-entries.repository";
import {
  WAITLIST_REPOSITORY,
  type WaitlistEntriesRepositoryPort,
} from "./waitlist-entries.repository.port";

const IN_MEMORY_LEARNING_REQUESTS_REPOSITORY = Symbol("IN_MEMORY_LEARNING_REQUESTS_REPOSITORY");
const IN_MEMORY_WAITLIST_REPOSITORY = Symbol("IN_MEMORY_WAITLIST_REPOSITORY");

@Module({
  imports: [PgPersistenceModule, ReferenceModule],
  controllers: [LearningRequestsController, AdminMatchingController],
  providers: [
    { provide: IN_MEMORY_LEARNING_REQUESTS_REPOSITORY, useClass: LearningRequestsRepository },
    PgLearningRequestsRepository,
    {
      provide: LEARNING_REQUESTS_REPOSITORY,
      useFactory: (
        memoryRepo: LearningRequestsRepository,
        pgRepo: PgLearningRequestsRepository,
      ): LearningRequestsRepositoryPort =>
        selectPersistenceAdapter<LearningRequestsRepositoryPort>(memoryRepo, pgRepo),
      inject: [IN_MEMORY_LEARNING_REQUESTS_REPOSITORY, PgLearningRequestsRepository],
    },
    {
      provide: LearningRequestsRepository,
      useExisting: LEARNING_REQUESTS_REPOSITORY,
    },
    { provide: IN_MEMORY_WAITLIST_REPOSITORY, useClass: WaitlistEntriesRepository },
    PgWaitlistEntriesRepository,
    {
      provide: WAITLIST_REPOSITORY,
      useFactory: (
        memoryRepo: WaitlistEntriesRepository,
        pgRepo: PgWaitlistEntriesRepository,
      ): WaitlistEntriesRepositoryPort =>
        selectPersistenceAdapter<WaitlistEntriesRepositoryPort>(memoryRepo, pgRepo),
      inject: [IN_MEMORY_WAITLIST_REPOSITORY, PgWaitlistEntriesRepository],
    },
    {
      provide: WaitlistEntriesRepository,
      useExisting: WAITLIST_REPOSITORY,
    },
    MatchingService,
  ],
  exports: [MatchingService, LEARNING_REQUESTS_REPOSITORY, WAITLIST_REPOSITORY],
})
export class MatchingModule {}

import { Module } from "@nestjs/common";
import { PgPersistenceModule, selectPersistenceAdapter } from "../../common/persistence/postgres";
import { CourseModule } from "../course/course.module";
import { NegotiationController } from "./negotiation.controller";
import { NegotiationRepository } from "./negotiation.repository";
import {
  NEGOTIATION_REPOSITORY,
  type NegotiationRepositoryPort,
} from "./negotiation.repository.port";
import { NegotiationService } from "./negotiation.service";
import { PgNegotiationRepository } from "./pg-negotiation.repository";

@Module({
  imports: [PgPersistenceModule, CourseModule],
  controllers: [NegotiationController],
  providers: [
    NegotiationRepository,
    PgNegotiationRepository,
    {
      provide: NEGOTIATION_REPOSITORY,
      useFactory: (
        memoryRepo: NegotiationRepository,
        pgRepo: PgNegotiationRepository,
      ): NegotiationRepositoryPort =>
        selectPersistenceAdapter<NegotiationRepositoryPort>(memoryRepo, pgRepo),
      inject: [NegotiationRepository, PgNegotiationRepository],
    },
    NegotiationService,
  ],
  exports: [NegotiationService, NEGOTIATION_REPOSITORY],
})
export class NegotiationModule {}

import { Module } from "@nestjs/common";
import { PgPersistenceModule, selectPersistenceAdapter } from "../../common/persistence/postgres";
import { COMPLETION_ANCHOR, type CompletionAnchorPort } from "../../common/ports/completion-anchor.port";
import { AdminModule } from "../admin/admin.module";
import { BillingModule } from "../billing/billing.module";
import { BookingModule } from "../booking/booking.module";
import { CompletionAnchorAdapter } from "./anchor/completion-anchor.adapter";
import { PgSafetyRepository } from "./pg-safety.repository";
import { SafetyController } from "./safety.controller";
import { InMemorySafetyRepository } from "./safety.repository";
import { SAFETY_REPOSITORY, type SafetyRepositoryPort } from "./safety.repository.port";
import { SafetyService } from "./safety.service";

/**
 * V5.1 체크인·3겹 안전망·노쇼·악용 방어·Base L2 완료 증명 모듈 (V5-C).
 * PERSISTENCE_MODE=memory|postgres 전환을 useFactory로 주입한다.
 */
@Module({
  imports: [PgPersistenceModule, BookingModule, BillingModule, AdminModule],
  controllers: [SafetyController],
  providers: [
    InMemorySafetyRepository,
    PgSafetyRepository,
    {
      provide: SAFETY_REPOSITORY,
      useFactory: (
        memoryRepo: InMemorySafetyRepository,
        pgRepo: PgSafetyRepository,
      ): SafetyRepositoryPort => selectPersistenceAdapter<SafetyRepositoryPort>(memoryRepo, pgRepo),
      inject: [InMemorySafetyRepository, PgSafetyRepository],
    },
    {
      provide: COMPLETION_ANCHOR,
      useFactory: (): CompletionAnchorPort => new CompletionAnchorAdapter(),
    },
    SafetyService,
  ],
  exports: [SafetyService, SAFETY_REPOSITORY, COMPLETION_ANCHOR],
})
export class SafetyModule {}

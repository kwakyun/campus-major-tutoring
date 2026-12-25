import { Module } from "@nestjs/common";
import { PgPersistenceModule, selectPersistenceAdapter } from "../../common/persistence/postgres";
import { BILLING_REPOSITORY, type BillingRepositoryPort } from "./billing.repository.port";
import { InMemoryBillingRepository } from "./billing.repository";
import { BillingService } from "./billing.service";
import { PAYMENT_GATEWAY } from "./payment-gateway.port";
import { PgBillingRepository } from "./pg-billing.repository";
import { SettlementController } from "./settlement.controller";
import { TestEscrowPaymentGateway } from "./test-escrow-payment.gateway";

@Module({
  imports: [PgPersistenceModule],
  controllers: [SettlementController],
  providers: [
    InMemoryBillingRepository,
    PgBillingRepository,
    {
      provide: BILLING_REPOSITORY,
      useFactory: (
        memoryRepo: InMemoryBillingRepository,
        pgRepo: PgBillingRepository,
      ): BillingRepositoryPort =>
        selectPersistenceAdapter<BillingRepositoryPort>(memoryRepo, pgRepo),
      inject: [InMemoryBillingRepository, PgBillingRepository],
    },
    TestEscrowPaymentGateway,
    { provide: PAYMENT_GATEWAY, useExisting: TestEscrowPaymentGateway },
    BillingService,
  ],
  exports: [BillingService, BILLING_REPOSITORY, PAYMENT_GATEWAY],
})
export class BillingModule {}

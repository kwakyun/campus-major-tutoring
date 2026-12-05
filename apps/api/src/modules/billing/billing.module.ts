import { Module } from "@nestjs/common";
import { BILLING_REPOSITORY } from "./billing.repository.port";
import { InMemoryBillingRepository } from "./billing.repository";
import { BillingService } from "./billing.service";
import { PAYMENT_GATEWAY } from "./payment-gateway.port";
import { SettlementController } from "./settlement.controller";
import { TestEscrowPaymentGateway } from "./test-escrow-payment.gateway";

@Module({
  controllers: [SettlementController],
  providers: [
    InMemoryBillingRepository,
    { provide: BILLING_REPOSITORY, useExisting: InMemoryBillingRepository },
    TestEscrowPaymentGateway,
    { provide: PAYMENT_GATEWAY, useExisting: TestEscrowPaymentGateway },
    BillingService,
  ],
  exports: [BillingService, BILLING_REPOSITORY, PAYMENT_GATEWAY],
})
export class BillingModule {}

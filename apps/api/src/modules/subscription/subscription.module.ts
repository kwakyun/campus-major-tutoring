import { Global, Module } from "@nestjs/common";
import { BillingModule } from "../billing/billing.module";
import { SubscriptionController } from "./subscription.controller";
import { InMemorySubscriptionRepository } from "./subscription.repository";
import { SUBSCRIPTION_REPOSITORY } from "./subscription.repository.port";
import { SubscriptionService } from "./subscription.service";

@Global()
@Module({
  imports: [BillingModule],
  controllers: [SubscriptionController],
  providers: [
    InMemorySubscriptionRepository,
    { provide: SUBSCRIPTION_REPOSITORY, useExisting: InMemorySubscriptionRepository },
    SubscriptionService,
  ],
  exports: [SubscriptionService, SUBSCRIPTION_REPOSITORY],
})
export class SubscriptionModule {}

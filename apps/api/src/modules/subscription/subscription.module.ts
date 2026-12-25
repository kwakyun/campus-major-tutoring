import { Global, Module } from "@nestjs/common";
import { PgPersistenceModule, selectPersistenceAdapter } from "../../common/persistence/postgres";
import { BillingModule } from "../billing/billing.module";
import { PgSubscriptionRepository } from "./pg-subscription.repository";
import { SubscriptionController } from "./subscription.controller";
import { InMemorySubscriptionRepository } from "./subscription.repository";
import {
  SUBSCRIPTION_REPOSITORY,
  type SubscriptionRepositoryPort,
} from "./subscription.repository.port";
import { SubscriptionService } from "./subscription.service";

@Global()
@Module({
  imports: [PgPersistenceModule, BillingModule],
  controllers: [SubscriptionController],
  providers: [
    InMemorySubscriptionRepository,
    PgSubscriptionRepository,
    {
      provide: SUBSCRIPTION_REPOSITORY,
      useFactory: (
        memoryRepo: InMemorySubscriptionRepository,
        pgRepo: PgSubscriptionRepository,
      ): SubscriptionRepositoryPort =>
        selectPersistenceAdapter<SubscriptionRepositoryPort>(memoryRepo, pgRepo),
      inject: [InMemorySubscriptionRepository, PgSubscriptionRepository],
    },
    SubscriptionService,
  ],
  exports: [SubscriptionService, SUBSCRIPTION_REPOSITORY],
})
export class SubscriptionModule {}

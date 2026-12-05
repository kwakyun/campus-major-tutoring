import { Global, Module } from "@nestjs/common";
import { DomainEventBus } from "./domain-events";
import { IdempotencyStore } from "./idempotency.store";

/** 모든 모듈이 쓰는 공통 provider. */
@Global()
@Module({
  providers: [DomainEventBus, IdempotencyStore],
  exports: [DomainEventBus, IdempotencyStore],
})
export class CommonModule {}

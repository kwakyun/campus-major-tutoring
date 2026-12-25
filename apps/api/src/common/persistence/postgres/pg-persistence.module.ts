import { Global, Module } from "@nestjs/common";
import { PgPoolService } from "./pg-pool.service";
import { PG_POOL } from "./pg-tokens";
import { PgQueryable } from "./pg-types";

@Global()
@Module({
  providers: [
    PgPoolService,
    {
      provide: PG_POOL,
      useExisting: PgPoolService,
    },
  ],
  exports: [PgPoolService, PG_POOL],
})
export class PgPersistenceModule {}

export type { PgQueryable };

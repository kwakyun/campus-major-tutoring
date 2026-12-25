import { Module } from "@nestjs/common";
import { PgPersistenceModule, selectPersistenceAdapter } from "../../common/persistence/postgres";
import {
  InMemoryUnitOfWork,
  PgUnitOfWork,
  UNIT_OF_WORK,
  type UnitOfWork,
} from "../../common/persistence/unit-of-work";
import { BillingModule } from "../billing/billing.module";
import { CourseModule } from "../course/course.module";
import { NegotiationModule } from "../negotiation/negotiation.module";
import { BookingController } from "./booking.controller";
import { BookingRepository } from "./booking.repository";
import { BOOKING_REPOSITORY, type BookingRepositoryPort } from "./booking.repository.port";
import { BookingService } from "./booking.service";
import { PgBookingRepository } from "./pg-booking.repository";

@Module({
  imports: [PgPersistenceModule, NegotiationModule, BillingModule, CourseModule],
  controllers: [BookingController],
  providers: [
    BookingRepository,
    PgBookingRepository,
    {
      provide: BOOKING_REPOSITORY,
      useFactory: (
        memoryRepo: BookingRepository,
        pgRepo: PgBookingRepository,
      ): BookingRepositoryPort =>
        selectPersistenceAdapter<BookingRepositoryPort>(memoryRepo, pgRepo),
      inject: [BookingRepository, PgBookingRepository],
    },
    InMemoryUnitOfWork,
    PgUnitOfWork,
    {
      provide: UNIT_OF_WORK,
      useFactory: (memoryUow: InMemoryUnitOfWork, pgUow: PgUnitOfWork): UnitOfWork =>
        selectPersistenceAdapter<UnitOfWork>(memoryUow, pgUow),
      inject: [InMemoryUnitOfWork, PgUnitOfWork],
    },
    BookingService,
  ],
  exports: [BookingService, BOOKING_REPOSITORY],
})
export class BookingModule {}

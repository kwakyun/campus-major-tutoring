import { Module } from "@nestjs/common";
import { InMemoryUnitOfWork, UNIT_OF_WORK } from "../../common/persistence/unit-of-work";
import { BillingModule } from "../billing/billing.module";
import { CourseModule } from "../course/course.module";
import { NegotiationModule } from "../negotiation/negotiation.module";
import { BookingController } from "./booking.controller";
import { BookingRepository } from "./booking.repository";
import { BOOKING_REPOSITORY } from "./booking.repository.port";
import { BookingService } from "./booking.service";

@Module({
  imports: [NegotiationModule, BillingModule, CourseModule],
  controllers: [BookingController],
  providers: [
    BookingRepository,
    { provide: BOOKING_REPOSITORY, useExisting: BookingRepository },
    InMemoryUnitOfWork,
    { provide: UNIT_OF_WORK, useExisting: InMemoryUnitOfWork },
    BookingService,
  ],
  exports: [BookingService, BOOKING_REPOSITORY],
})
export class BookingModule {}

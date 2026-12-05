import { Module } from "@nestjs/common";
import { BillingModule } from "../billing/billing.module";
import { NegotiationModule } from "../negotiation/negotiation.module";
import { BookingController } from "./booking.controller";
import { BookingRepository } from "./booking.repository";
import { BookingService } from "./booking.service";

@Module({
  imports: [NegotiationModule, BillingModule],
  controllers: [BookingController],
  providers: [BookingRepository, BookingService],
})
export class BookingModule {}

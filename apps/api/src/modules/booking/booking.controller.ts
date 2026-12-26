import {
  Body,
  Controller,
  Get,
  Headers,
  HttpStatus,
  Param,
  Post,
  Res,
  UseGuards,
} from "@nestjs/common";
import type { Response } from "express";
import { CurrentUser } from "../auth/current-user.decorator";
import { SessionGuard } from "../auth/session.guard";
import { SessionUser } from "../auth/session-user";
import { BookingService } from "./booking.service";
import { CancelBookingInput, CreateBookingInput, PayBookingInput } from "./booking.types";

@Controller("bookings")
@UseGuards(SessionGuard)
export class BookingController {
  constructor(private readonly bookings: BookingService) {}

  /** 새 예약은 201, 같은 협의방·제안서의 재요청은 기존 예약과 200 (IMP-02-R9). */
  @Post()
  async createBooking(
    @CurrentUser() user: SessionUser,
    @Body() body: CreateBookingInput,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { created, response } = await this.bookings.createBooking(
      body?.conversationId,
      body?.proposalId,
      user.userId,
    );
    res.status(created ? HttpStatus.CREATED : HttpStatus.OK);
    return response;
  }

  @Get()
  async listMyBookings(@CurrentUser() user: SessionUser) {
    return this.bookings.listBookingsByUser(user.userId);
  }

  @Get(":id")
  async getBooking(@CurrentUser() user: SessionUser, @Param("id") id: string) {
    return this.bookings.getBookingDetail(id, user.userId);
  }

  @Post(":id/pay")
  async payBooking(
    @CurrentUser() user: SessionUser,
    @Param("id") id: string,
    @Body() body: PayBookingInput,
    @Headers("idempotency-key") idempotencyKey?: string,
  ) {
    return this.bookings.confirmPayment(id, user.userId, body, idempotencyKey);
  }

  @Post(":id/complete")
  async completeBooking(@CurrentUser() user: SessionUser, @Param("id") id: string) {
    return this.bookings.completeBooking(id, user.userId);
  }

  @Post(":id/cancel")
  async cancelBooking(
    @CurrentUser() user: SessionUser,
    @Param("id") id: string,
    @Body() body?: CancelBookingInput,
  ) {
    return this.bookings.cancelBooking(id, user.userId, body?.reason);
  }
}

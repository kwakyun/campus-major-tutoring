import { Body, Controller, Get, HttpStatus, Param, Post, Res, UseGuards } from "@nestjs/common";
import type { Response } from "express";
import { CurrentUser } from "../auth/current-user.decorator";
import { SessionGuard } from "../auth/session.guard";
import { SessionUser } from "../auth/session-user";
import { BookingService } from "./booking.service";
import { CreateBookingInput } from "./booking.types";

@Controller("bookings")
@UseGuards(SessionGuard)
export class BookingController {
  constructor(private readonly bookings: BookingService) {}

  /** 새 예약은 201, 같은 협의방·제안서의 재요청은 기존 예약과 200 (IMP-02-R9). */
  @Post()
  createBooking(@CurrentUser() user: SessionUser, @Body() body: CreateBookingInput, @Res({ passthrough: true }) res: Response) {
    const { created, response } = this.bookings.createBooking(body?.conversationId, body?.proposalId, user.userId);
    res.status(created ? HttpStatus.CREATED : HttpStatus.OK);
    return response;
  }

  @Get()
  listMyBookings(@CurrentUser() user: SessionUser) {
    return this.bookings.listBookingsByUser(user.userId);
  }

  @Get(":id")
  getBooking(@CurrentUser() user: SessionUser, @Param("id") id: string) {
    return this.bookings.requireParticipant(id, user.userId);
  }

  @Post(":id/pay")
  payBooking(@CurrentUser() user: SessionUser, @Param("id") id: string) {
    return this.bookings.confirmPayment(id, user.userId);
  }
}

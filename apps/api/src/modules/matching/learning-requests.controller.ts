import { Body, Controller, Get, Param, Post, UseGuards } from "@nestjs/common";
import { CurrentUser } from "../auth/current-user.decorator";
import { SessionGuard } from "../auth/session.guard";
import { SessionUser } from "../auth/session-user";
import type { CreateLearningRequestInput } from "./learning-requests.repository.port";
import { MatchingService } from "./matching.service";
import { CreateWaitlistInput } from "./waitlist-entries.repository";

@Controller("learning-requests")
@UseGuards(SessionGuard)
export class LearningRequestsController {
  constructor(private readonly matching: MatchingService) {}

  @Post()
  create(@CurrentUser() user: SessionUser, @Body() body: CreateLearningRequestInput) {
    return this.matching.createRequest(user, body);
  }

  @Get()
  listMine(@CurrentUser() user: SessionUser) {
    return this.matching.listMine(user);
  }

  @Get(":id")
  getOne(@Param("id") id: string, @CurrentUser() user: SessionUser) {
    return this.matching.getRequest(user, id);
  }

  @Post(":id/withdraw")
  withdrawRequest(@Param("id") id: string, @CurrentUser() user: SessionUser) {
    return this.matching.withdrawRequest(user, id);
  }

  @Post(":id/waitlist")
  registerWaitlist(@Param("id") id: string, @CurrentUser() user: SessionUser, @Body() body: CreateWaitlistInput) {
    return this.matching.registerWaitlist(user, id, body);
  }

  @Post(":id/waitlist/:waitlistId/withdraw")
  withdrawWaitlist(@Param("waitlistId") waitlistId: string, @CurrentUser() user: SessionUser) {
    return this.matching.withdrawWaitlist(user, waitlistId);
  }
}

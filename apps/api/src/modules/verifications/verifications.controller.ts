import { Body, Controller, Get, Param, Post, UseGuards } from "@nestjs/common";
import { CurrentUser } from "../auth/current-user.decorator";
import { SessionGuard } from "../auth/session.guard";
import { SessionUser } from "../auth/session-user";
import { VerificationRecord } from "./verifications.repository";
import { VerificationsService } from "./verifications.service";

@Controller("verifications")
@UseGuards(SessionGuard)
export class VerificationsController {
  constructor(private readonly verifications: VerificationsService) {}

  @Post()
  async create(@CurrentUser() user: SessionUser, @Body() body: { type?: VerificationRecord["type"]; evidenceKey?: string }) {
    return this.verifications.create(user, body);
  }

  @Get()
  async listMine(@CurrentUser() user: SessionUser) {
    return this.verifications.listMine(user);
  }

  @Get(":id")
  async getOne(@Param("id") id: string, @CurrentUser() user: SessionUser) {
    return this.verifications.getOne(user, id);
  }
}

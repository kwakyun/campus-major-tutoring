import { Body, Controller, Get, Param, Post, Query, UseGuards } from "@nestjs/common";
import { CurrentUser } from "../auth/current-user.decorator";
import { RequireRoles, RolesGuard } from "../auth/roles.guard";
import { SessionGuard } from "../auth/session.guard";
import { SessionUser } from "../auth/session-user";
import { TutorProfileService, UpsertTutorProfileInput } from "./tutor-profile.service";
import type { TutorTierSummary } from "./tutor-tier.policy";

@Controller()
export class TutorProfileController {
  constructor(private readonly profiles: TutorProfileService) {}

  @Post("tutor/profile")
  @UseGuards(SessionGuard)
  async upsert(@CurrentUser() user: SessionUser, @Body() body: UpsertTutorProfileInput) {
    return this.profiles.upsert(user, body);
  }

  @Get("tutor/tier")
  @UseGuards(SessionGuard, RolesGuard)
  @RequireRoles("tutor")
  async getMyTier(@CurrentUser() user: SessionUser): Promise<TutorTierSummary> {
    return this.profiles.getMyTier(user.userId);
  }

  @Get("tutors")
  async listPublicSummaries(@Query("ids") ids?: string) {
    return this.profiles.listPublicSummaries(ids);
  }

  @Get("tutors/:id")
  async getPublicProfile(@Param("id") id: string) {
    return this.profiles.getPublicProfile(id);
  }
}

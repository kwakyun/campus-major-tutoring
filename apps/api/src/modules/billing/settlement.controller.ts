import { Controller, Get, UseGuards } from "@nestjs/common";
import { CurrentUser } from "../auth/current-user.decorator";
import { RequireRoles, RolesGuard } from "../auth/roles.guard";
import { SessionUser } from "../auth/session-user";
import { SessionGuard } from "../auth/session.guard";
import { BillingService } from "./billing.service";
import type { TutorSettlementSummary } from "./billing.types";

@Controller("tutor/settlements")
@UseGuards(SessionGuard, RolesGuard)
export class SettlementController {
  constructor(private readonly billing: BillingService) {}

  @Get()
  @RequireRoles("tutor")
  async getMySettlements(@CurrentUser() user: SessionUser): Promise<TutorSettlementSummary> {
    return this.billing.getTutorSettlements(user.userId);
  }
}

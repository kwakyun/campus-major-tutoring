import { Controller, Get, UseGuards } from "@nestjs/common";
import { DomainError } from "../../common/errors";
import { CurrentUser } from "../auth/current-user.decorator";
import { SessionGuard } from "../auth/session.guard";
import { SessionUser } from "../auth/session-user";
import { AiQuotaService, type AiUsageSummary } from "./quota/ai-quota.service";

/**
 * 튜터 본인의 월간 AI 사용량·쿼터 요약 조회 (`GET /tutor/ai-usage`).
 */
@Controller("tutor")
export class AiUsageController {
  constructor(private readonly quota: AiQuotaService) {}

  @Get("ai-usage")
  @UseGuards(SessionGuard)
  getMyUsage(@CurrentUser() user: SessionUser): AiUsageSummary {
    if (!user.roles.includes("tutor")) {
      throw new DomainError("FORBIDDEN", "tutor 역할이 필요합니다.");
    }
    return this.quota.getUsageSummary(user.userId);
  }
}

import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { DomainError } from "../../../common/errors";
import { CurrentUser } from "../../auth/current-user.decorator";
import { SessionGuard } from "../../auth/session.guard";
import { SessionUser } from "../../auth/session-user";
import { SubscriptionService } from "../../subscription/subscription.service";
import {
  DemandInsightsService,
  type DemandInsightList,
} from "./demand-insights.service";

/**
 * AI① Pro 튜터용 수요 기반 개설 추천 클러스터 조회 (`GET /tutor/demand-insights`).
 * 무료 튜터 호출 시 403 FORBIDDEN을 반환한다.
 */
@Controller("tutor")
export class DemandInsightsController {
  constructor(
    private readonly demandInsights: DemandInsightsService,
    private readonly subscriptions: SubscriptionService,
  ) {}

  @Get("demand-insights")
  @UseGuards(SessionGuard)
  async getDemandInsights(
    @CurrentUser() user: SessionUser,
    @Query("lifeZoneId") lifeZoneId?: string,
  ): Promise<DemandInsightList> {
    if (!user.roles.includes("tutor")) {
      throw new DomainError("FORBIDDEN", "tutor 역할이 필요합니다.");
    }
    await this.subscriptions.requireProPlan(user.userId);
    return this.demandInsights.getInsights(lifeZoneId);
  }
}

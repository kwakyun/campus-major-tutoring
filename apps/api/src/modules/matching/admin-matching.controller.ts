import { Body, Controller, Get, Param, Post, Query, UseGuards } from "@nestjs/common";
import { OperatorPermissionGuard, RequireOperatorPermission } from "../auth/operator-permission.guard";
import { SessionGuard } from "../auth/session.guard";
import { LearningRequestStatus, MatchingFailureReason } from "./learning-requests.repository";
import { MatchingService } from "./matching.service";

/** 운영자 매칭 보조. 실제 협의방 생성은 하지 않는다. */
@Controller("admin")
@UseGuards(SessionGuard, OperatorPermissionGuard)
export class AdminMatchingController {
  constructor(private readonly matching: MatchingService) {}

  @Get("learning-requests")
  @RequireOperatorPermission("ops.matching")
  async listLearningRequests(@Query("status") status?: string) {
    return this.matching.listRequestsForAdmin(status);
  }

  @Get("waitlist-entries")
  @RequireOperatorPermission("ops.matching")
  async listWaitlistEntries(@Query("status") status?: string) {
    return this.matching.listWaitlistForAdmin(status);
  }

  @Post("learning-requests/:id/assist")
  @RequireOperatorPermission("ops.matching")
  async assist(
    @Param("id") id: string,
    @Body() body: { status: LearningRequestStatus; reason?: MatchingFailureReason | null; note?: string | null },
  ) {
    return this.matching.assist(id, body.status, body.reason ?? null, body.note ?? null);
  }
}

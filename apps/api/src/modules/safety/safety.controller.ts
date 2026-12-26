import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import type {
  BookingChangeDecision,
  CheckInKind,
  CompletionDecision,
  SafetyQueueResolutionDecision,
  SafetyQueueState,
} from "../../common/ports/checkin.types";
import { CurrentUser } from "../auth/current-user.decorator";
import {
  OperatorPermissionGuard,
  RequireOperatorPermission,
} from "../auth/operator-permission.guard";
import { RequireRoles, RolesGuard } from "../auth/roles.guard";
import { SessionGuard } from "../auth/session.guard";
import { SessionUser } from "../auth/session-user";
import { SafetyService } from "./safety.service";

/**
 * V5.1 Safety 도메인 9개 API 컨트롤러 (V5-C).
 * - 체크인·완료 확인·일정 변경 요청: SessionGuard + BookingService.requireParticipant
 * - 운영 대기열 조회·해결: SessionGuard + RolesGuard(operator) + OperatorPermissionGuard(ops.dispute_resolution)
 */
@Controller()
@UseGuards(SessionGuard)
export class SafetyController {
  constructor(private readonly safety: SafetyService) {}

  @Post("bookings/:id/check-ins")
  @HttpCode(HttpStatus.CREATED)
  async submitCheckIn(
    @CurrentUser() user: SessionUser,
    @Param("id") bookingId: string,
    @Body() body: { kind: CheckInKind; code: string },
  ) {
    return this.safety.submitCheckIn(bookingId, user.userId, body);
  }

  @Get("bookings/:id/check-ins/status")
  async getCheckInStatus(
    @CurrentUser() user: SessionUser,
    @Param("id") bookingId: string,
  ) {
    return this.safety.getCheckInStatus(bookingId, user.userId);
  }

  @Post("sessions/:id/completion-confirmations")
  @HttpCode(HttpStatus.CREATED)
  async submitCompletionConfirmation(
    @CurrentUser() user: SessionUser,
    @Param("id") bookingId: string,
    @Body() body: { decision: CompletionDecision; note?: string },
  ) {
    return this.safety.submitCompletionConfirmation(bookingId, user.userId, body);
  }

  @Get("bookings/:id/completion-status")
  async getCompletionStatus(
    @CurrentUser() user: SessionUser,
    @Param("id") bookingId: string,
  ) {
    return this.safety.getCompletionStatus(bookingId, user.userId);
  }

  @Post("bookings/:id/change-requests")
  @HttpCode(HttpStatus.CREATED)
  async createChangeRequest(
    @CurrentUser() user: SessionUser,
    @Param("id") bookingId: string,
    @Body()
    body: {
      scheduledStart?: string;
      scheduledEnd?: string;
      location?: string;
      reason?: string;
    },
  ) {
    return this.safety.createChangeRequest(bookingId, user.userId, body);
  }

  @Get("bookings/:id/change-requests")
  async listChangeRequests(
    @CurrentUser() user: SessionUser,
    @Param("id") bookingId: string,
  ) {
    const items = await this.safety.listChangeRequests(bookingId, user.userId);
    return { items };
  }

  @Post("bookings/:id/change-requests/:requestId/decision")
  @HttpCode(HttpStatus.OK)
  async decideChangeRequest(
    @CurrentUser() user: SessionUser,
    @Param("id") bookingId: string,
    @Param("requestId") requestId: string,
    @Body() body: { decision: BookingChangeDecision },
  ) {
    return this.safety.decideChangeRequest(bookingId, requestId, user.userId, body?.decision);
  }

  @Get("admin/safety-queue")
  @UseGuards(RolesGuard, OperatorPermissionGuard)
  @RequireRoles("operator")
  @RequireOperatorPermission("ops.dispute_resolution")
  async listSafetyQueue(@Query("state") state?: SafetyQueueState) {
    const items = await this.safety.listSafetyQueue(state);
    return { items };
  }

  @Post("admin/safety-queue/:id/resolve")
  @HttpCode(HttpStatus.OK)
  @UseGuards(RolesGuard, OperatorPermissionGuard)
  @RequireRoles("operator")
  @RequireOperatorPermission("ops.dispute_resolution")
  async resolveSafetyQueueItem(
    @CurrentUser() user: SessionUser,
    @Param("id") id: string,
    @Body()
    body: {
      resolution: SafetyQueueResolutionDecision;
      note: string;
      refundAmount?: number;
    },
  ) {
    return this.safety.resolveSafetyQueueItem(id, user.userId, body);
  }
}

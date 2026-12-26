import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  SetMetadata,
  UseGuards,
} from "@nestjs/common";
import { CurrentUser } from "../auth/current-user.decorator";
import { OperatorPermissionGuard } from "../auth/operator-permission.guard";
import { RequireRoles, RolesGuard } from "../auth/roles.guard";
import { SessionGuard } from "../auth/session.guard";
import type { SessionUser } from "../auth/session-user";
import { BadgeLedgerService } from "./ledger/badge-ledger.service";
import type { SeasonSnapshotResponse } from "./ledger/badge-ledger.types";

export const OPS_BADGE_ADMIN_PERMISSION = "ops.badge_admin" as const;

const RequireBadgeAdminPermission = () =>
  SetMetadata("operatorPermission", OPS_BADGE_ADMIN_PERMISSION);

/**
 * 시즌 배지 운영자 컨트롤러 (ops.badge_admin 권한 + 감사 로그 필수).
 */
@Controller("admin/seasons")
@UseGuards(SessionGuard, RolesGuard, OperatorPermissionGuard)
@RequireRoles("operator")
export class AdminSeasonsController {
  constructor(private readonly badgeLedger: BadgeLedgerService) {}

  @Post(":seasonId/snapshot")
  @HttpCode(HttpStatus.OK)
  @RequireBadgeAdminPermission()
  async computeSnapshot(
    @CurrentUser() user: SessionUser,
    @Param("seasonId") seasonId: string,
    @Body() body?: { rehearsal?: boolean; reason?: string },
  ): Promise<SeasonSnapshotResponse> {
    return this.badgeLedger.computeAndSaveSnapshot(seasonId, user.userId, {
      rehearsal: body?.rehearsal,
      reason: body?.reason,
    });
  }

  @Get(":seasonId/snapshot")
  @RequireBadgeAdminPermission()
  getSnapshot(@Param("seasonId") seasonId: string): SeasonSnapshotResponse {
    return this.badgeLedger.getAdminSnapshot(seasonId);
  }

  @Post(":seasonId/anchor")
  @HttpCode(HttpStatus.OK)
  @RequireBadgeAdminPermission()
  recordAnchor(
    @CurrentUser() user: SessionUser,
    @Param("seasonId") seasonId: string,
    @Body() body: { txHash: string; chainId: number; reason?: string },
  ): Promise<SeasonSnapshotResponse> {
    return this.badgeLedger.recordAnchorReceipt(seasonId, user.userId, {
      txHash: body?.txHash,
      chainId: body?.chainId,
      reason: body?.reason,
    });
  }
}

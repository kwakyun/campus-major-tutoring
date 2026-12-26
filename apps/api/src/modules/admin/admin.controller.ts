import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from "@nestjs/common";
import { CurrentUser } from "../auth/current-user.decorator";
import { OperatorPermissionGuard, RequireOperatorPermission } from "../auth/operator-permission.guard";
import { RequireRoles, RolesGuard } from "../auth/roles.guard";
import { SessionGuard } from "../auth/session.guard";
import { SessionUser } from "../auth/session-user";
import { CourseStatus } from "../course/course.types";
import { VerificationStatus } from "../verifications/verification.repository.port";
import { AdminService } from "./admin.service";

@Controller("admin")
@UseGuards(SessionGuard, RolesGuard, OperatorPermissionGuard)
@RequireRoles("operator")
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get("overview")
  async getOverview() {
    return this.admin.getOverview();
  }

  @Get("verifications")
  @RequireOperatorPermission("ops.verification_review")
  async listVerifications(@Query("status") status?: VerificationStatus) {
    return this.admin.listVerifications(status);
  }

  @Post("verifications/:id/review")
  @RequireOperatorPermission("ops.verification_review")
  async reviewVerification(
    @CurrentUser() user: SessionUser,
    @Param("id") id: string,
    @Body() body: { decision: "verified" | "rejected"; rejectionReason?: string },
  ) {
    return this.admin.reviewVerification(id, user.userId, body?.decision, body?.rejectionReason);
  }

  @Get("courses")
  @RequireOperatorPermission("ops.course_review")
  async listCourses(@Query("status") status?: CourseStatus) {
    return this.admin.listCourses(status);
  }

  @Post("courses/:id/review")
  @RequireOperatorPermission("ops.course_review")
  async reviewCourse(
    @CurrentUser() user: SessionUser,
    @Param("id") id: string,
    @Body() body: { decision: "published" | "unpublished"; reason?: string },
  ) {
    return this.admin.reviewCourse(id, user.userId, body?.decision, body?.reason);
  }

  @Get("bookings")
  @RequireOperatorPermission("ops.finance")
  async listBookings(@Query("status") status?: string) {
    return this.admin.listBookings(status);
  }

  @Get("reviews")
  @RequireOperatorPermission("ops.content_moderation")
  async listReviews(@Query("isHidden") isHidden?: string) {
    const parsed = isHidden === "true" ? true : isHidden === "false" ? false : undefined;
    return this.admin.listReviews(parsed);
  }

  @Patch("reviews/:id/visibility")
  @RequireOperatorPermission("ops.content_moderation")
  async setReviewVisibility(
    @CurrentUser() user: SessionUser,
    @Param("id") id: string,
    @Body() body: { isHidden: boolean; reason?: string },
  ) {
    return this.admin.setReviewVisibility(id, user.userId, body?.isHidden, body?.reason);
  }
}

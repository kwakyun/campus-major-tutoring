import { Inject, Injectable } from "@nestjs/common";
import { DomainError } from "../../common/errors";
import { BookingService } from "../booking/booking.service";
import { BookingRecord } from "../booking/booking.types";
import { CourseService } from "../course/course.service";
import { CourseRecord, CourseStatus } from "../course/course.types";
import { MatchingService } from "../matching/matching.service";
import { ReviewsService } from "../reviews/reviews.service";
import { ReviewRecord } from "../reviews/reviews.types";
import { VerificationRecord, VerificationStatus } from "../verifications/verification.repository.port";
import { VerificationsService } from "../verifications/verifications.service";
import {
  ADMIN_AUDIT_REPOSITORY,
  AdminAuditRecord,
  type AdminAuditRepositoryPort,
} from "./admin-audit.repository.port";

export interface AdminOverview {
  pendingVerificationsCount: number;
  pendingCoursesCount: number;
  openLearningRequestsCount: number;
  activeBookingsCount: number;
  disputedBookingsCount: number;
  totalReviewsCount: number;
  hiddenReviewsCount: number;
}

@Injectable()
export class AdminService {
  constructor(
    @Inject(ADMIN_AUDIT_REPOSITORY) private readonly audits: AdminAuditRepositoryPort,
    private readonly verifications: VerificationsService,
    private readonly courses: CourseService,
    private readonly bookings: BookingService,
    private readonly reviews: ReviewsService,
    private readonly matching: MatchingService,
  ) {}

  async getOverview(): Promise<AdminOverview> {
    const [
      pendingVerifications,
      pendingCourses,
      openLearningRequests,
      allBookings,
      allReviews,
    ] = await Promise.all([
      this.verifications.listAllForAdmin("pending"),
      this.courses.listCoursesForAdmin("pending_review"),
      this.matching.listRequestsForAdmin("open"),
      this.listBookings(),
      this.reviews.listAllForAdmin(),
    ]);

    const pendingVerificationsCount = pendingVerifications.length;
    const pendingCoursesCount = pendingCourses.length;
    const openLearningRequestsCount = openLearningRequests.length;
    const activeBookingsCount = allBookings.filter(
      (b) => b.status === "pending_payment" || b.status === "confirmed",
    ).length;
    const disputedBookingsCount = allBookings.filter((b) => b.status === "disputed").length;
    const totalReviewsCount = allReviews.length;
    const hiddenReviewsCount = allReviews.filter((r) => r.isHidden).length;

    return {
      pendingVerificationsCount,
      pendingCoursesCount,
      openLearningRequestsCount,
      activeBookingsCount,
      disputedBookingsCount,
      totalReviewsCount,
      hiddenReviewsCount,
    };
  }

  async listVerifications(status?: VerificationStatus): Promise<VerificationRecord[]> {
    return this.verifications.listAllForAdmin(status);
  }

  async reviewVerification(
    id: string,
    reviewerId: string,
    decision: "verified" | "rejected",
    rejectionReason?: string,
  ): Promise<VerificationRecord> {
    const updated = await this.verifications.reviewVerification(id, reviewerId, decision, rejectionReason);
    await this.audits.record({
      actionType: "verification_review",
      targetId: id,
      reviewerId,
      decision,
      reason: rejectionReason ?? null,
    });
    return updated;
  }

  async listCourses(status?: CourseStatus): Promise<CourseRecord[]> {
    return this.courses.listCoursesForAdmin(status);
  }

  async reviewCourse(
    id: string,
    reviewerId: string,
    decision: "published" | "unpublished",
    reason?: string,
  ): Promise<CourseRecord> {
    if (decision !== "published" && decision !== "unpublished") {
      throw new DomainError("VALIDATION_ERROR", "수업 심사 결정은 published 또는 unpublished여야 합니다.");
    }
    const trimmedReason = reason?.trim() ?? "";
    if (decision === "unpublished" && !trimmedReason) {
      throw new DomainError("VALIDATION_ERROR", "수업 반려 시 반려 사유(reason)를 입력해야 합니다.");
    }

    const mappedDecision = decision === "published" ? "approve" : "reject";
    const updated = await this.courses.adminReviewCourse(
      id,
      mappedDecision,
      trimmedReason || undefined,
    );
    await this.audits.record({
      actionType: "course_review",
      targetId: id,
      reviewerId,
      decision,
      reason: trimmedReason || null,
    });
    return updated;
  }

  async listBookings(status?: string): Promise<BookingRecord[]> {
    const maybeAdminLister = (
      this.bookings as unknown as {
        listAllForAdmin?: (statusFilter?: string) => BookingRecord[] | Promise<BookingRecord[]>;
      }
    ).listAllForAdmin;
    if (typeof maybeAdminLister === "function") {
      return await maybeAdminLister.call(this.bookings, status);
    }
    return [];
  }

  async listReviews(isHidden?: boolean): Promise<ReviewRecord[]> {
    const all = await this.reviews.listAllForAdmin();
    if (isHidden === undefined) return all;
    return all.filter((r) => r.isHidden === isHidden);
  }

  async setReviewVisibility(
    id: string,
    reviewerId: string,
    isHidden: boolean,
    reason?: string,
  ): Promise<ReviewRecord> {
    if (typeof isHidden !== "boolean") {
      throw new DomainError("VALIDATION_ERROR", "isHidden은 boolean이어야 합니다.");
    }
    const updated = await this.reviews.setVisibilityForAdmin(id, isHidden);
    await this.audits.record({
      actionType: "review_moderation",
      targetId: id,
      reviewerId,
      decision: isHidden ? "hidden" : "visible",
      reason: reason?.trim() || null,
    });
    return updated;
  }

  async listAuditLogs(): Promise<AdminAuditRecord[]> {
    return this.audits.listAll();
  }
}

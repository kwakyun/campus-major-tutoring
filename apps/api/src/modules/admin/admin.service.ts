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

  getOverview(): AdminOverview {
    const pendingVerificationsCount = this.verifications.listAllForAdmin("pending").length;
    const pendingCoursesCount = this.courses.listCoursesForAdmin("pending_review").length;
    const openLearningRequestsCount = this.matching.listRequestsForAdmin("open").length;

    const allBookings = this.listBookings();
    const activeBookingsCount = allBookings.filter(
      (b) => b.status === "pending_payment" || b.status === "confirmed",
    ).length;
    const disputedBookingsCount = 0;

    const allReviews = this.reviews.listAllForAdmin();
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

  listVerifications(status?: VerificationStatus): VerificationRecord[] {
    return this.verifications.listAllForAdmin(status);
  }

  async reviewVerification(
    id: string,
    reviewerId: string,
    decision: "verified" | "rejected",
    rejectionReason?: string,
  ): Promise<VerificationRecord> {
    const updated = await this.verifications.reviewVerification(id, reviewerId, decision, rejectionReason);
    this.audits.record({
      actionType: "verification_review",
      targetId: id,
      reviewerId,
      decision,
      reason: rejectionReason ?? null,
    });
    return updated;
  }

  listCourses(status?: CourseStatus): CourseRecord[] {
    return this.courses.listCoursesForAdmin(status);
  }

  reviewCourse(
    id: string,
    reviewerId: string,
    decision: "published" | "unpublished",
    reason?: string,
  ): CourseRecord {
    if (decision !== "published" && decision !== "unpublished") {
      throw new DomainError("VALIDATION_ERROR", "수업 심사 결정은 published 또는 unpublished여야 합니다.");
    }
    const trimmedReason = reason?.trim() ?? "";
    if (decision === "unpublished" && !trimmedReason) {
      throw new DomainError("VALIDATION_ERROR", "수업 반려 시 반려 사유(reason)를 입력해야 합니다.");
    }

    const mappedDecision = decision === "published" ? "approve" : "reject";
    const updated = this.courses.adminReviewCourse(id, mappedDecision, trimmedReason || undefined);
    this.audits.record({
      actionType: "course_review",
      targetId: id,
      reviewerId,
      decision,
      reason: trimmedReason || null,
    });
    return updated;
  }

  listBookings(status?: string): BookingRecord[] {
    const maybeAdminLister = (
      this.bookings as unknown as { listAllForAdmin?: (statusFilter?: string) => BookingRecord[] }
    ).listAllForAdmin;
    if (typeof maybeAdminLister === "function") {
      return maybeAdminLister.call(this.bookings, status);
    }
    return [];
  }

  listReviews(isHidden?: boolean): ReviewRecord[] {
    const all = this.reviews.listAllForAdmin();
    if (isHidden === undefined) return all;
    return all.filter((r) => r.isHidden === isHidden);
  }

  setReviewVisibility(
    id: string,
    reviewerId: string,
    isHidden: boolean,
    reason?: string,
  ): ReviewRecord {
    if (typeof isHidden !== "boolean") {
      throw new DomainError("VALIDATION_ERROR", "isHidden은 boolean이어야 합니다.");
    }
    const updated = this.reviews.setVisibilityForAdmin(id, isHidden);
    this.audits.record({
      actionType: "review_moderation",
      targetId: id,
      reviewerId,
      decision: isHidden ? "hidden" : "visible",
      reason: reason?.trim() || null,
    });
    return updated;
  }

  listAuditLogs(): AdminAuditRecord[] {
    return this.audits.listAll();
  }
}

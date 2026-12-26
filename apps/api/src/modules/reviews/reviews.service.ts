import { Inject, Injectable, Optional } from "@nestjs/common";
import { DomainError } from "../../common/errors";
import { SessionUser } from "../auth/session-user";
import { USER_REPOSITORY, type UserRepositoryPort } from "../auth/user.repository.port";
import { BookingService } from "../booking/booking.service";
import { REVIEW_REPOSITORY, type ReviewRepositoryPort } from "./review.repository.port";
import { CreateReviewInput, ReviewRecord, TutorReviewStats } from "./reviews.types";

@Injectable()
export class ReviewsService {
  constructor(
    @Inject(REVIEW_REPOSITORY) private readonly reviews: ReviewRepositoryPort,
    private readonly bookings: BookingService,
    @Optional() @Inject(USER_REPOSITORY) private readonly users?: UserRepositoryPort,
  ) {}

  async createReview(
    user: SessionUser,
    bookingId: string,
    input: CreateReviewInput,
  ): Promise<ReviewRecord> {
    if (!user.roles.includes("learner")) {
      throw new DomainError("FORBIDDEN", "후기는 수강생(학생)만 작성할 수 있습니다.");
    }

    const rating = input?.rating;
    if (typeof rating !== "number" || !Number.isInteger(rating) || rating < 1 || rating > 5) {
      throw new DomainError("VALIDATION_ERROR", "별점은 1에서 5 사이의 정수여야 합니다.");
    }

    const booking = await this.bookings.requireParticipant(bookingId, user.userId);
    if (booking.learnerId !== user.userId) {
      throw new DomainError("FORBIDDEN", "본인이 수강한 예약에 대해서만 후기를 작성할 수 있습니다.");
    }

    if (booking.status !== "completed") {
      throw new DomainError(
        "CONDITION_NOT_MET",
        "수업이 완료(completed)된 예약에 대해서만 후기를 작성할 수 있습니다.",
      );
    }

    const existing = await this.reviews.findByBookingId(bookingId);
    if (existing) {
      throw new DomainError("CONDITION_NOT_MET", "이미 이 예약에 대한 후기를 작성했습니다.");
    }

    const tags = Array.isArray(input?.tags)
      ? input.tags.filter((t): t is string => typeof t === "string" && t.trim().length > 0).map((t) => t.trim())
      : [];

    const comment =
      typeof input?.comment === "string" && input.comment.trim().length > 0
        ? input.comment.trim()
        : null;

    const learnerRecord = this.users ? await this.users.findById(user.userId) : null;
    const learnerDisplayName =
      learnerRecord?.displayName ?? `학습자-${user.userId.slice(-4)}`;

    return this.reviews.create({
      bookingId: booking.id,
      courseId: booking.courseId,
      tutorId: booking.tutorId,
      learnerId: user.userId,
      learnerDisplayName,
      rating,
      tags,
      comment,
      isHidden: false,
    });
  }

  async listByCourse(courseId: string): Promise<ReviewRecord[]> {
    return this.reviews.listByCourse(courseId, false);
  }

  async listByTutor(tutorId: string): Promise<ReviewRecord[]> {
    return this.reviews.listByTutor(tutorId, false);
  }

  async listByLearner(user: SessionUser): Promise<ReviewRecord[]> {
    if (!user.roles.includes("learner")) {
      throw new DomainError("FORBIDDEN", "학습자(learner) 역할이 필요합니다.");
    }
    return this.reviews.listByLearner(user.userId);
  }

  async listReceivedByTutor(user: SessionUser): Promise<ReviewRecord[]> {
    if (!user.roles.includes("tutor")) {
      throw new DomainError("FORBIDDEN", "튜터(tutor) 역할이 필요합니다.");
    }
    return this.reviews.listByTutor(user.userId, false);
  }

  /** Track F(AdminModule) 전용 전체 후기 목록 조회 */
  async listAllForAdmin(): Promise<ReviewRecord[]> {
    return this.reviews.listAllForAdmin();
  }

  /** Track F(AdminModule) 전용 후기 숨김/노출 제어 */
  async setVisibilityForAdmin(reviewId: string, isHidden: boolean): Promise<ReviewRecord> {
    const updated = await this.reviews.updateVisibility(reviewId, isHidden);
    if (!updated) {
      throw new DomainError("NOT_FOUND", "후기를 찾을 수 없습니다.");
    }
    return updated;
  }

  async getTutorReviewStats(tutorId: string): Promise<TutorReviewStats> {
    const items = await this.reviews.listByTutor(tutorId, false);
    const reviewCount = items.length;
    if (reviewCount === 0) {
      return { tutorId, reviewCount: 0, averageRating: null };
    }
    const sum = items.reduce((acc, r) => acc + r.rating, 0);
    return {
      tutorId,
      reviewCount,
      averageRating: Math.round((sum / reviewCount) * 10) / 10,
    };
  }
}

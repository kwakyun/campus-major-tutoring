import { ReviewRecord } from "./reviews.types";

export type CreateReviewRecordInput = Omit<ReviewRecord, "id" | "createdAt">;

export interface ReviewRepositoryPort {
  create(input: CreateReviewRecordInput): ReviewRecord;
  findById(id: string): ReviewRecord | undefined;
  findByBookingId(bookingId: string): ReviewRecord | undefined;
  listByCourse(courseId: string, includeHidden?: boolean): ReviewRecord[];
  listByTutor(tutorId: string, includeHidden?: boolean): ReviewRecord[];
  listByLearner(learnerId: string): ReviewRecord[];
  listAllForAdmin(): ReviewRecord[];
  updateVisibility(id: string, isHidden: boolean): ReviewRecord | undefined;
}

export const REVIEW_REPOSITORY = Symbol("REVIEW_REPOSITORY");

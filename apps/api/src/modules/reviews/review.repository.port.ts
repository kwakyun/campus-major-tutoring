import { ReviewRecord } from "./reviews.types";

export type CreateReviewRecordInput = Omit<ReviewRecord, "id" | "createdAt">;

export interface ReviewRepositoryPort {
  create(input: CreateReviewRecordInput): Promise<ReviewRecord>;
  findById(id: string): Promise<ReviewRecord | undefined>;
  findByBookingId(bookingId: string): Promise<ReviewRecord | undefined>;
  listByCourse(courseId: string, includeHidden?: boolean): Promise<ReviewRecord[]>;
  listByTutor(tutorId: string, includeHidden?: boolean): Promise<ReviewRecord[]>;
  listByLearner(learnerId: string): Promise<ReviewRecord[]>;
  listAllForAdmin(): Promise<ReviewRecord[]>;
  updateVisibility(id: string, isHidden: boolean): Promise<ReviewRecord | undefined>;
}

export const REVIEW_REPOSITORY = Symbol("REVIEW_REPOSITORY");

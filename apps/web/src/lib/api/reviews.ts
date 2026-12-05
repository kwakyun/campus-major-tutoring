import { apiEndpoint } from "../generated/api-operations";
import { request } from "./http";

export interface ReviewRecord {
  id: string;
  bookingId: string;
  courseId: string;
  tutorId: string;
  learnerId: string;
  learnerDisplayName: string;
  rating: number;
  tags: string[];
  comment: string | null;
  isHidden: boolean;
  createdAt: string;
}

export interface CreateReviewPayload {
  rating: number;
  tags?: string[];
  comment?: string;
}

export async function createBookingReview(
  bookingId: string,
  payload: CreateReviewPayload,
): Promise<ReviewRecord> {
  return request<ReviewRecord>(apiEndpoint("POST /bookings/{id}/reviews", { id: bookingId }), {
    body: JSON.stringify(payload),
  });
}

export async function listCourseReviews(courseId: string): Promise<ReviewRecord[]> {
  return request<ReviewRecord[]>(apiEndpoint("GET /courses/{id}/reviews", { id: courseId }));
}

export async function listTutorReviews(tutorId: string): Promise<ReviewRecord[]> {
  return request<ReviewRecord[]>(apiEndpoint("GET /tutors/{id}/reviews", { id: tutorId }));
}

export async function listStudentReviews(): Promise<ReviewRecord[]> {
  return request<ReviewRecord[]>(apiEndpoint("GET /student/reviews"));
}

export async function listMyTutorReviews(): Promise<ReviewRecord[]> {
  return request<ReviewRecord[]>(apiEndpoint("GET /tutor/reviews"));
}

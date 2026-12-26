import { apiEndpoint } from "../generated/api-operations";
import { request } from "./http";
import type {
  ResolveSafetyQueueInput,
  SafetyQueueItem,
  SafetyQueueListResponse,
  SafetyQueueState,
} from "./v5-types";

export interface AdminOverview {
  pendingVerificationsCount: number;
  pendingCoursesCount: number;
  openLearningRequestsCount?: number;
  activeBookingsCount: number;
  disputedBookingsCount: number;
  totalReviewsCount: number;
  hiddenReviewsCount: number;
}

export interface AdminVerificationRecord {
  id: string;
  userId: string;
  type: "school_enrollment" | "major" | "career" | "certification";
  status: "self_reported" | "pending" | "verified" | "rejected";
  evidenceKey: string | null;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  rejectionReason: string | null;
  createdAt?: string;
}

export interface AdminCourseRecord {
  id: string;
  tutorId: string;
  subjectId: string;
  lifeZoneId: string;
  learningGoal: string;
  sampleDescription: string | null;
  expectedOutcome: string | null;
  totalMinutes: number;
  askingPrice: number;
  status: "draft" | "pending_review" | "published" | "unpublished";
  createdAt?: string;
  updatedAt?: string;
}

export interface AdminLearningRequestRecord {
  id: string;
  learnerId: string;
  goal: string;
  level: string | null;
  lifeZoneId: string;
  status: "open" | "matched" | "waitlisted" | "expired" | "withdrawn";
  failureReason?: string | null;
  adminNote?: string | null;
  createdAt?: string;
}

export interface AdminWaitlistEntryRecord {
  id: string;
  learningRequestId: string;
  learnerId: string;
  alternativeTimeAccepted: boolean;
  notifyConsent: boolean;
  status: "open" | "notified" | "matched" | "expired" | "withdrawn";
  createdAt?: string;
}

export interface AdminBookingRecord {
  id: string;
  conversationId: string;
  proposalId: string;
  courseId: string;
  tutorId: string;
  learnerId: string;
  scheduledStart: string;
  scheduledEnd: string;
  totalMinutes: number;
  location: string;
  agreedPriceAmount: number;
  learningGoal: string;
  status: "pending_payment" | "confirmed" | "completed" | "canceled" | "disputed";
  paymentMethod?: string;
  receiptNo?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminReviewRecord {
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

export async function getAdminOverview(): Promise<AdminOverview> {
  return request<AdminOverview>(apiEndpoint("GET /admin/overview"));
}

export async function listAdminVerifications(status?: string): Promise<AdminVerificationRecord[]> {
  const query = status && status !== "all" ? `status=${encodeURIComponent(status)}` : undefined;
  return request<AdminVerificationRecord[]>(apiEndpoint("GET /admin/verifications"), {}, query);
}

export async function reviewAdminVerification(
  id: string,
  decision: "verified" | "rejected",
  rejectionReason?: string,
): Promise<AdminVerificationRecord> {
  return request<AdminVerificationRecord>(apiEndpoint("POST /admin/verifications/{id}/review", { id }), {
    body: JSON.stringify({ decision, rejectionReason }),
  });
}

export async function listAdminCourses(status?: string): Promise<AdminCourseRecord[]> {
  const query = status && status !== "all" ? `status=${encodeURIComponent(status)}` : undefined;
  return request<AdminCourseRecord[]>(apiEndpoint("GET /admin/courses"), {}, query);
}

export async function reviewAdminCourse(
  id: string,
  decision: "published" | "unpublished",
  reason?: string,
): Promise<AdminCourseRecord> {
  return request<AdminCourseRecord>(apiEndpoint("POST /admin/courses/{id}/review", { id }), {
    body: JSON.stringify({ decision, reason }),
  });
}

export async function listAdminLearningRequests(status?: string): Promise<AdminLearningRequestRecord[]> {
  const query = status && status !== "all" ? `status=${encodeURIComponent(status)}` : undefined;
  return request<AdminLearningRequestRecord[]>(apiEndpoint("GET /admin/learning-requests"), {}, query);
}

export async function listAdminWaitlistEntries(status?: string): Promise<AdminWaitlistEntryRecord[]> {
  const query = status && status !== "all" ? `status=${encodeURIComponent(status)}` : undefined;
  return request<AdminWaitlistEntryRecord[]>(apiEndpoint("GET /admin/waitlist-entries"), {}, query);
}

export async function assistAdminLearningRequest(
  id: string,
  input: {
    status: AdminLearningRequestRecord["status"];
    reason?: string | null;
    note?: string | null;
  },
): Promise<AdminLearningRequestRecord> {
  return request<AdminLearningRequestRecord>(apiEndpoint("POST /admin/learning-requests/{id}/assist", { id }), {
    body: JSON.stringify(input),
  });
}

export async function listAdminBookings(status?: string): Promise<AdminBookingRecord[]> {
  const query = status && status !== "all" ? `status=${encodeURIComponent(status)}` : undefined;
  return request<AdminBookingRecord[]>(apiEndpoint("GET /admin/bookings"), {}, query);
}

export async function listAdminReviews(isHidden?: boolean): Promise<AdminReviewRecord[]> {
  const query = typeof isHidden === "boolean" ? `isHidden=${String(isHidden)}` : undefined;
  return request<AdminReviewRecord[]>(apiEndpoint("GET /admin/reviews"), {}, query);
}

export async function updateAdminReviewVisibility(
  id: string,
  isHidden: boolean,
  reason?: string,
): Promise<AdminReviewRecord> {
  return request<AdminReviewRecord>(apiEndpoint("PATCH /admin/reviews/{id}/visibility", { id }), {
    body: JSON.stringify({ isHidden, reason }),
  });
}

export async function listAdminSafetyQueue(
  state?: SafetyQueueState | "all",
): Promise<SafetyQueueListResponse> {
  const query = state && state !== "all" ? `state=${encodeURIComponent(state)}` : undefined;
  return request<SafetyQueueListResponse>(apiEndpoint("GET /admin/safety-queue"), {}, query);
}

export async function resolveAdminSafetyQueueItem(
  id: string,
  input: ResolveSafetyQueueInput,
): Promise<SafetyQueueItem> {
  return request<SafetyQueueItem>(apiEndpoint("POST /admin/safety-queue/{id}/resolve", { id }), {
    body: JSON.stringify(input),
  });
}

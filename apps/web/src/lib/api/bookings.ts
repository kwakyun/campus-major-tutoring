import type { BadgeTone } from "@campus-major-tutoring/ui";
import { API_OPERATIONS, apiEndpoint } from "../generated/api-operations";
import { request } from "./http";
import type {
  BookingChangeRequest,
  BookingChangeRequestListResponse,
  CheckInRecord,
  CheckInStatusView,
  CompletionConfirmationRecord,
  CompletionStatusView,
  CreateBookingChangeRequestInput,
  DecideBookingChangeRequestInput,
  SubmitCheckInInput,
  SubmitCompletionConfirmationInput,
} from "./v5-types";

export type BookingStatus = "pending_payment" | "confirmed" | "completed" | "canceled" | "disputed";
export type PaymentMethod = "card" | "bank_transfer" | "easy_pay";
export type ObligationStatus = "pending" | "authorized" | "captured" | "refunded" | "cancelled";
export type TutorTierCode = "standard" | "bronze" | "silver" | "gold";

export interface NextTutorTierInfo {
  tier: TutorTierCode;
  tierLabel: string;
  discountBps: number;
  effectiveFeeBps: number;
  requiredCompletedCount: number;
  requiredAverageRating: number;
}

export interface TutorTierSummary {
  tutorId: string;
  tier: TutorTierCode;
  tierLabel: string;
  baseFeeBps: number;
  discountBps: number;
  effectiveFeeBps: number;
  completedCount: number;
  averageRating: number | null;
  nextTier: NextTutorTierInfo | null;
}

export type TutorTierInfo = TutorTierSummary;

export function formatFeePercent(bps: number): string {
  const pct = bps / 100;
  return Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(1)}%`;
}

export function getTutorTierBadgeTone(tier: TutorTierCode): BadgeTone {
  switch (tier) {
    case "gold":
      return "chartreuse";
    case "silver":
      return "lime";
    case "bronze":
      return "warning";
    case "standard":
    default:
      return "neutral";
  }
}

export interface BookingRecord {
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
  status: BookingStatus;
  paymentMethod?: PaymentMethod;
  receiptNo?: string;
  paidAt?: string;
  completedAt?: string;
  canceledAt?: string;
  cancelReason?: string;
  freelancerNoticeAccepted?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentObligationRecord {
  id: string;
  bookingId: string;
  learnerId: string;
  tutorId: string;
  totalAmount: number;
  learnerFeeAmount: number;
  educatorFeeBps: number;
  educatorFeeAmount: number;
  tutorPayoutAmount: number;
  depositAmount: number;
  tutorTier?: TutorTierCode;
  baseFeeBps?: number;
  discountBps?: number;
  effectiveFeeBps?: number;
  status: ObligationStatus;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentTransactionRecord {
  id: string;
  bookingId: string;
  idempotencyKey: string;
  gatewayMode: string;
  paymentMethod: PaymentMethod;
  amount: number;
  receiptNo: string;
  status: "authorized" | "captured" | "refunded" | "failed";
  createdAt: string;
  updatedAt: string;
}

export interface BookingDetailResponse {
  booking: BookingRecord;
  obligation: PaymentObligationRecord | null;
  latestTransaction: PaymentTransactionRecord | null;
}

export interface TutorSettlementItem {
  obligationId: string;
  bookingId: string;
  learnerId: string;
  totalAmount: number;
  educatorFeeBps: number;
  educatorFeeAmount: number;
  tutorPayoutAmount: number;
  tutorTier?: TutorTierCode;
  baseFeeBps?: number;
  discountBps?: number;
  effectiveFeeBps?: number;
  status: ObligationStatus;
  receiptNo?: string;
  paymentMethod?: PaymentMethod;
  createdAt: string;
  updatedAt: string;
}

export interface TutorSettlementSummary {
  tutorId: string;
  feeRateBps: number;
  tier?: TutorTierCode;
  tierLabel?: string;
  baseFeeBps?: number;
  discountBps?: number;
  effectiveFeeBps?: number;
  completedCount?: number;
  averageRating?: number | null;
  nextTier?: NextTutorTierInfo | null;
  pendingAmount: number;
  authorizedEscrowAmount: number;
  capturedPayoutAmount: number;
  totalPlatformFeeAmount: number;
  totalCount: number;
  items: TutorSettlementItem[];
}

export async function listMyBookings(): Promise<BookingRecord[]> {
  return request<BookingRecord[]>(API_OPERATIONS["GET /bookings"]);
}

export async function getBookingDetail(bookingId: string): Promise<BookingDetailResponse> {
  return request<BookingDetailResponse>({
    method: "GET",
    path: `/bookings/${encodeURIComponent(bookingId)}`,
  });
}

export async function createBooking(input: {
  conversationId: string;
  proposalId: string;
}): Promise<{ booking: BookingRecord; obligation: PaymentObligationRecord }> {
  return request<{ booking: BookingRecord; obligation: PaymentObligationRecord }>(
    API_OPERATIONS["POST /bookings"],
    {
      body: JSON.stringify(input),
    },
  );
}

export async function payBooking(
  bookingId: string,
  input: { paymentMethod: PaymentMethod; freelancerNoticeAccepted: boolean },
  idempotencyKey: string,
): Promise<BookingDetailResponse> {
  return request<BookingDetailResponse>(
    {
      method: "POST",
      path: `/bookings/${encodeURIComponent(bookingId)}/pay`,
    },
    {
      headers: {
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify(input),
    },
  );
}

export async function completeBooking(bookingId: string): Promise<BookingDetailResponse> {
  return request<BookingDetailResponse>({
    method: "POST",
    path: `/bookings/${encodeURIComponent(bookingId)}/complete`,
  });
}

export async function cancelBooking(
  bookingId: string,
  reason?: string,
): Promise<BookingDetailResponse> {
  return request<BookingDetailResponse>(
    {
      method: "POST",
      path: `/bookings/${encodeURIComponent(bookingId)}/cancel`,
    },
    {
      body: JSON.stringify({ reason }),
    },
  );
}

export async function getTutorSettlements(): Promise<TutorSettlementSummary> {
  return request<TutorSettlementSummary>(apiEndpoint("GET /tutor/settlements"));
}

export async function getMyTutorTier(): Promise<TutorTierSummary> {
  return request<TutorTierSummary>(apiEndpoint("GET /tutor/tier"));
}

export async function submitBookingCheckIn(
  bookingId: string,
  input: SubmitCheckInInput,
): Promise<CheckInRecord> {
  return request<CheckInRecord>(apiEndpoint("POST /bookings/{id}/check-ins", { id: bookingId }), {
    body: JSON.stringify(input),
  });
}

export async function getBookingCheckInStatus(bookingId: string): Promise<CheckInStatusView> {
  return request<CheckInStatusView>(
    apiEndpoint("GET /bookings/{id}/check-ins/status", { id: bookingId }),
  );
}

export async function submitSessionCompletionConfirmation(
  bookingId: string,
  input: SubmitCompletionConfirmationInput,
): Promise<CompletionConfirmationRecord> {
  return request<CompletionConfirmationRecord>(
    apiEndpoint("POST /sessions/{id}/completion-confirmations", { id: bookingId }),
    {
      body: JSON.stringify(input),
    },
  );
}

export async function getBookingCompletionStatus(bookingId: string): Promise<CompletionStatusView> {
  return request<CompletionStatusView>(
    apiEndpoint("GET /bookings/{id}/completion-status", { id: bookingId }),
  );
}

export async function createBookingChangeRequest(
  bookingId: string,
  input: CreateBookingChangeRequestInput,
): Promise<BookingChangeRequest> {
  return request<BookingChangeRequest>(
    apiEndpoint("POST /bookings/{id}/change-requests", { id: bookingId }),
    {
      body: JSON.stringify(input),
    },
  );
}

export async function listBookingChangeRequests(
  bookingId: string,
): Promise<BookingChangeRequestListResponse> {
  return request<BookingChangeRequestListResponse>(
    apiEndpoint("GET /bookings/{id}/change-requests", { id: bookingId }),
  );
}

export async function decideBookingChangeRequest(
  bookingId: string,
  requestId: string,
  input: DecideBookingChangeRequestInput,
): Promise<BookingChangeRequest> {
  return request<BookingChangeRequest>(
    apiEndpoint("POST /bookings/{id}/change-requests/{requestId}/decision", {
      id: bookingId,
      requestId,
    }),
    {
      body: JSON.stringify(input),
    },
  );
}

import {
  PaymentMethod,
  PaymentObligationRecord,
  PaymentTransactionRecord,
} from "../billing/billing.types";

export type BookingStatus = "pending_payment" | "confirmed" | "completed" | "canceled" | "disputed";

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

export interface TimeSlotOccupation {
  id: string;
  tutorId: string;
  courseId: string;
  learnerId: string;
  bookingId: string;
  start: string; // ISO
  end: string; // ISO
}

export interface CreateBookingInput {
  conversationId: string;
  proposalId: string;
}

export interface CreateBookingResponse {
  booking: BookingRecord;
  obligation: PaymentObligationRecord;
}

export interface PayBookingInput {
  paymentMethod?: PaymentMethod;
  freelancerNoticeAccepted?: boolean;
}

export interface CancelBookingInput {
  reason?: string;
}

export interface BookingDetailResponse {
  booking: BookingRecord;
  obligation: PaymentObligationRecord | null;
  latestTransaction: PaymentTransactionRecord | null;
}

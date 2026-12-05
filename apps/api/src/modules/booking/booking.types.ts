import { PaymentObligationRecord } from "../billing/billing.types";

/**
 * IMP-07-R2: 완료·취소·환불은 M3 에스크로에서 설계하므로, 지금은 두 상태만 쓴다.
 */
export type BookingStatus = "pending_payment" | "confirmed";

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
  createdAt: string;
  updatedAt: string;
}

export interface TimeSlotOccupation {
  id: string;
  tutorId: string;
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

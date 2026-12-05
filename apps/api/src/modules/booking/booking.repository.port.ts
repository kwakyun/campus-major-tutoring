import { BookingRecord, TimeSlotOccupation } from "./booking.types";

export const BOOKING_REPOSITORY = Symbol("BOOKING_REPOSITORY");

/**
 * 예약(bookings) 및 튜터 시간 점유(time_slot_occupations) 저장소 포트.
 */
export interface BookingRepositoryPort {
  save(booking: BookingRecord): void;
  findById(id: string): BookingRecord | undefined;
  findByConversationAndProposal(
    conversationId: string,
    proposalId: string,
  ): BookingRecord | undefined;
  listByUser(userId: string): BookingRecord[];
  listAll(): BookingRecord[];
  listOccupationsByTutor(tutorId: string): TimeSlotOccupation[];
  addOccupation(occupation: TimeSlotOccupation): void;
  releaseOccupationByBooking(bookingId: string): void;
}

import { BookingRecord, TimeSlotOccupation } from "./booking.types";

export const BOOKING_REPOSITORY = Symbol("BOOKING_REPOSITORY");

/**
 * 예약(bookings) 및 튜터 시간 점유(time_slot_occupations) 저장소 포트.
 */
export interface BookingRepositoryPort {
  save(booking: BookingRecord): Promise<void>;
  findById(id: string): Promise<BookingRecord | undefined>;
  findByConversationAndProposal(
    conversationId: string,
    proposalId: string,
  ): Promise<BookingRecord | undefined>;
  listByUser(userId: string): Promise<BookingRecord[]>;
  listAll(): Promise<BookingRecord[]>;
  listOccupationsByTutor(tutorId: string): Promise<TimeSlotOccupation[]>;
  addOccupation(occupation: TimeSlotOccupation): Promise<void>;
  updateOccupationByBooking(bookingId: string, start: string, end: string): Promise<void>;
  releaseOccupationByBooking(bookingId: string): Promise<void>;
  reserveSlotAndSaveBooking?(
    booking: BookingRecord,
    capacityOverride?: number,
  ): Promise<{ booking: BookingRecord; occupation: TimeSlotOccupation }>;
}

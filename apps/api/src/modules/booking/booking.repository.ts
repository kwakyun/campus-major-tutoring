import { Injectable } from "@nestjs/common";
import { ResettableForTest } from "../../common/resettable";
import { BookingRepositoryPort } from "./booking.repository.port";
import { BookingRecord, TimeSlotOccupation } from "./booking.types";

@Injectable()
export class BookingRepository implements BookingRepositoryPort, ResettableForTest {
  private bookings = new Map<string, BookingRecord>();
  private occupations: TimeSlotOccupation[] = [];

  resetForTest(): void {
    this.bookings.clear();
    this.occupations = [];
  }

  save(booking: BookingRecord): void {
    this.bookings.set(booking.id, booking);
  }

  findById(id: string): BookingRecord | undefined {
    return this.bookings.get(id);
  }

  /** IMP-02-R9: 같은 협의방·같은 제안서로 이미 만든 예약. */
  findByConversationAndProposal(
    conversationId: string,
    proposalId: string,
  ): BookingRecord | undefined {
    for (const b of this.bookings.values()) {
      if (b.conversationId === conversationId && b.proposalId === proposalId) return b;
    }
    return undefined;
  }

  listByUser(userId: string): BookingRecord[] {
    return [...this.bookings.values()]
      .filter((b) => b.learnerId === userId || b.tutorId === userId)
      .sort((a, b) => new Date(a.scheduledStart).getTime() - new Date(b.scheduledStart).getTime());
  }

  listAll(): BookingRecord[] {
    return [...this.bookings.values()].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }

  listOccupationsByTutor(tutorId: string): TimeSlotOccupation[] {
    return this.occupations.filter((o) => o.tutorId === tutorId);
  }

  addOccupation(occupation: TimeSlotOccupation): void {
    this.occupations.push(occupation);
  }

  releaseOccupationByBooking(bookingId: string): void {
    this.occupations = this.occupations.filter((o) => o.bookingId !== bookingId);
  }
}

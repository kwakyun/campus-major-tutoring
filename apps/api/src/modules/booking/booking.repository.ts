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

  async save(booking: BookingRecord): Promise<void> {
    this.bookings.set(booking.id, booking);
  }

  async findById(id: string): Promise<BookingRecord | undefined> {
    return this.bookings.get(id);
  }

  /** IMP-02-R9: 같은 협의방·같은 제안서로 이미 만든 예약. */
  async findByConversationAndProposal(
    conversationId: string,
    proposalId: string,
  ): Promise<BookingRecord | undefined> {
    for (const b of this.bookings.values()) {
      if (b.conversationId === conversationId && b.proposalId === proposalId) return b;
    }
    return undefined;
  }

  async listByUser(userId: string): Promise<BookingRecord[]> {
    return [...this.bookings.values()]
      .filter((b) => b.learnerId === userId || b.tutorId === userId)
      .sort((a, b) => new Date(a.scheduledStart).getTime() - new Date(b.scheduledStart).getTime());
  }

  async listAll(): Promise<BookingRecord[]> {
    return [...this.bookings.values()].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }

  async listOccupationsByTutor(tutorId: string): Promise<TimeSlotOccupation[]> {
    return this.occupations.filter((o) => o.tutorId === tutorId);
  }

  async addOccupation(occupation: TimeSlotOccupation): Promise<void> {
    this.occupations.push(occupation);
  }

  async updateOccupationByBooking(bookingId: string, start: string, end: string): Promise<void> {
    for (const occ of this.occupations) {
      if (occ.bookingId === bookingId) {
        occ.start = start;
        occ.end = end;
      }
    }
  }

  async releaseOccupationByBooking(bookingId: string): Promise<void> {
    this.occupations = this.occupations.filter((o) => o.bookingId !== bookingId);
  }
}

import { Injectable, OnModuleInit } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { DomainError } from "../../common/errors";
import { isPgErrorCode, toIsoOrNull, toIsoString, toPgUuid } from "../../common/persistence/pg-id.util";
import { flushPgWrites } from "../../common/persistence/pg-write-queue";
import { PgPoolService } from "../../common/persistence/postgres";
import type { ResettableForTest } from "../../common/resettable";
import type { PaymentMethod } from "../billing/billing.types";
import type { BookingRepositoryPort } from "./booking.repository.port";
import type { BookingRecord, BookingStatus, TimeSlotOccupation } from "./booking.types";

type PgBookingStatus =
  | "PAYMENT_PENDING"
  | "CONFIRMED"
  | "EXPIRED"
  | "CANCELED"
  | "IN_PROGRESS"
  | "COMPLETION_PENDING"
  | "COMPLETED"
  | "DISPUTED";

type BookingRow = {
  id: string;
  external_id: string | null;
  accepted_proposal_id: string;
  conversation_id: string;
  course_id: string | null;
  tutor_id: string | null;
  learner_id: string | null;
  scheduled_start: Date | string | null;
  scheduled_end: Date | string | null;
  total_minutes: number | null;
  location: string | null;
  agreed_price_amount: string | number | null;
  learning_goal: string | null;
  status: PgBookingStatus;
  payment_method: PaymentMethod | null;
  receipt_no: string | null;
  paid_at: Date | string | null;
  completed_at: Date | string | null;
  canceled_at: Date | string | null;
  cancel_reason: string | null;
  freelancer_notice_accepted: boolean | null;
  terms_snapshot_json: Record<string, unknown> | null;
  created_at: Date | string;
  updated_at: Date | string;
}

type HoldRow = {
  id: string;
  external_id: string | null;
  tutor_id: string;
  course_id: string;
  learner_id: string;
  booking_id: string;
  booking_external_id: string | null;
  start_at: Date | string;
  end_at: Date | string;
  start_raw: string | null;
  end_raw: string | null;
}

function toPgBookingStatus(status: BookingStatus): PgBookingStatus {
  switch (status) {
    case "confirmed":
      return "CONFIRMED";
    case "completed":
      return "COMPLETED";
    case "canceled":
      return "CANCELED";
    case "disputed":
      return "DISPUTED";
    case "pending_payment":
    default:
      return "PAYMENT_PENDING";
  }
}

function fromPgBookingStatus(status: PgBookingStatus): BookingStatus {
  switch (status) {
    case "CONFIRMED":
    case "IN_PROGRESS":
    case "COMPLETION_PENDING":
      return "confirmed";
    case "COMPLETED":
      return "completed";
    case "CANCELED":
    case "EXPIRED":
      return "canceled";
    case "DISPUTED":
      return "disputed";
    case "PAYMENT_PENDING":
    default:
      return "pending_payment";
  }
}

function rowToBooking(row: BookingRow): BookingRecord {
  const snap = row.terms_snapshot_json ?? {};
  return {
    id: row.external_id ?? row.id,
    conversationId: String(snap.conversationId ?? row.conversation_id),
    proposalId: String(snap.proposalId ?? row.accepted_proposal_id),
    courseId: row.course_id ?? String(snap.courseId ?? ""),
    tutorId: row.tutor_id ?? String(snap.tutorId ?? ""),
    learnerId: row.learner_id ?? String(snap.learnerId ?? ""),
    scheduledStart: row.scheduled_start
      ? toIsoString(row.scheduled_start)
      : String(snap.scheduledStart ?? ""),
    scheduledEnd: row.scheduled_end
      ? toIsoString(row.scheduled_end)
      : String(snap.scheduledEnd ?? ""),
    totalMinutes: row.total_minutes ?? Number(snap.totalMinutes ?? 0),
    location: row.location ?? String(snap.location ?? ""),
    agreedPriceAmount:
      row.agreed_price_amount !== null && row.agreed_price_amount !== undefined
        ? Number(row.agreed_price_amount)
        : Number(snap.agreedPriceAmount ?? 0),
    learningGoal: row.learning_goal ?? String(snap.learningGoal ?? ""),
    status: fromPgBookingStatus(row.status),
    ...(row.payment_method ? { paymentMethod: row.payment_method } : {}),
    ...(row.receipt_no ? { receiptNo: row.receipt_no } : {}),
    ...(row.paid_at ? { paidAt: toIsoOrNull(row.paid_at) ?? undefined } : {}),
    ...(row.completed_at ? { completedAt: toIsoOrNull(row.completed_at) ?? undefined } : {}),
    ...(row.canceled_at ? { canceledAt: toIsoOrNull(row.canceled_at) ?? undefined } : {}),
    ...(row.cancel_reason ? { cancelReason: row.cancel_reason } : {}),
    ...(row.freelancer_notice_accepted !== null && row.freelancer_notice_accepted !== undefined
      ? { freelancerNoticeAccepted: Boolean(row.freelancer_notice_accepted) }
      : {}),
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };
}

function rowToOccupation(row: HoldRow): TimeSlotOccupation {
  return {
    id: row.external_id ?? row.id,
    tutorId: row.tutor_id,
    courseId: row.course_id,
    learnerId: row.learner_id,
    bookingId: row.booking_external_id ?? row.booking_id,
    start: row.start_raw ?? toIsoString(row.start_at),
    end: row.end_raw ?? toIsoString(row.end_at),
  };
}

/**
 * 예약(bookings)·시간 점유(booking_time_holds) PostgreSQL 어댑터.
 * 동시 예약 시 pg_advisory_xact_lock + FOR UPDATE + DB 유니크 제약을 통해
 * 1:N 정원 초과(409 CONDITION_NOT_MET), 동일 학생 중복(409 CONDITION_NOT_MET),
 * 타 수업 시간 충돌(409 SCHEDULE_CONFLICT)을 원자적으로 보장한다.
 */
@Injectable()
export class PgBookingRepository
  implements BookingRepositoryPort, OnModuleInit, ResettableForTest
{
  private readonly bookings = new Map<string, BookingRecord>();
  private occupations: TimeSlotOccupation[] = [];

  constructor(private readonly pool: PgPoolService) {}

  async onModuleInit(): Promise<void> {
    if (this.pool.isEnabled()) {
      await this.hydrate();
    }
  }

  async hydrate(): Promise<void> {
    if (!this.pool.isEnabled()) return;
    const [bookingRes, holdRes] = await Promise.all([
      this.pool.query<BookingRow>(
        `SELECT id, external_id, accepted_proposal_id, conversation_id, course_id,
                tutor_id, learner_id, scheduled_start, scheduled_end, total_minutes,
                location, agreed_price_amount, learning_goal, status, payment_method,
                receipt_no, paid_at, completed_at, canceled_at, cancel_reason,
                freelancer_notice_accepted, terms_snapshot_json, created_at, updated_at
           FROM bookings
          ORDER BY created_at ASC`,
      ),
      this.pool.query<HoldRow>(
        `SELECT id, external_id, tutor_id, course_id, learner_id, booking_id,
                booking_external_id, start_at, end_at, start_raw, end_raw
           FROM booking_time_holds
          ORDER BY start_at ASC`,
      ),
    ]);

    this.bookings.clear();
    for (const row of bookingRes.rows) {
      const booking = rowToBooking(row);
      this.bookings.set(booking.id, booking);
    }
    this.occupations = holdRes.rows.map(rowToOccupation);
  }

  async waitForPendingWrites(): Promise<void> {
    await flushPgWrites(this.pool);
  }

  async flush(): Promise<void> {
    await this.waitForPendingWrites();
  }

  resetForTest(): void {
    this.bookings.clear();
    this.occupations = [];
  }

  async save(booking: BookingRecord): Promise<void> {
    const snapshot = { ...booking };
    if (this.pool.isEnabled()) {
      await this.persistSaveBooking(snapshot);
    }
    this.bookings.set(snapshot.id, snapshot);
  }

  async findById(id: string): Promise<BookingRecord | undefined> {
    if (!this.pool.isEnabled()) {
      return this.bookings.get(id);
    }
    const { rows } = await this.pool.query<BookingRow>(
      `SELECT id, external_id, accepted_proposal_id, conversation_id, course_id,
              tutor_id, learner_id, scheduled_start, scheduled_end, total_minutes,
              location, agreed_price_amount, learning_goal, status, payment_method,
              receipt_no, paid_at, completed_at, canceled_at, cancel_reason,
              freelancer_notice_accepted, terms_snapshot_json, created_at, updated_at
         FROM bookings
        WHERE id = $1 OR external_id = $2
        LIMIT 1`,
      [toPgUuid(id), id],
    );
    const row = rows[0];
    if (!row) return undefined;
    const rec = rowToBooking(row);
    this.bookings.set(rec.id, rec);
    return rec;
  }

  async findByConversationAndProposal(
    conversationId: string,
    proposalId: string,
  ): Promise<BookingRecord | undefined> {
    if (!this.pool.isEnabled()) {
      for (const b of this.bookings.values()) {
        if (b.conversationId === conversationId && b.proposalId === proposalId) return b;
      }
      return undefined;
    }
    const { rows } = await this.pool.query<BookingRow>(
      `SELECT id, external_id, accepted_proposal_id, conversation_id, course_id,
              tutor_id, learner_id, scheduled_start, scheduled_end, total_minutes,
              location, agreed_price_amount, learning_goal, status, payment_method,
              receipt_no, paid_at, completed_at, canceled_at, cancel_reason,
              freelancer_notice_accepted, terms_snapshot_json, created_at, updated_at
         FROM bookings
        WHERE conversation_id = $1 AND accepted_proposal_id = $2
        LIMIT 1`,
      [toPgUuid(conversationId), toPgUuid(proposalId)],
    );
    const row = rows[0];
    if (!row) return undefined;
    const rec = rowToBooking(row);
    this.bookings.set(rec.id, rec);
    return rec;
  }

  async listByUser(userId: string): Promise<BookingRecord[]> {
    if (!this.pool.isEnabled()) {
      return [...this.bookings.values()]
        .filter((b) => b.learnerId === userId || b.tutorId === userId)
        .sort((a, b) => new Date(a.scheduledStart).getTime() - new Date(b.scheduledStart).getTime());
    }
    const pgUserId = toPgUuid(userId);
    const { rows } = await this.pool.query<BookingRow>(
      `SELECT id, external_id, accepted_proposal_id, conversation_id, course_id,
              tutor_id, learner_id, scheduled_start, scheduled_end, total_minutes,
              location, agreed_price_amount, learning_goal, status, payment_method,
              receipt_no, paid_at, completed_at, canceled_at, cancel_reason,
              freelancer_notice_accepted, terms_snapshot_json, created_at, updated_at
         FROM bookings
        WHERE learner_id = $1 OR tutor_id = $1
        ORDER BY scheduled_start ASC`,
      [pgUserId],
    );
    const items = rows.map(rowToBooking);
    for (const rec of items) {
      this.bookings.set(rec.id, rec);
    }
    return items;
  }

  async listAll(): Promise<BookingRecord[]> {
    if (!this.pool.isEnabled()) {
      return [...this.bookings.values()].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );
    }
    const { rows } = await this.pool.query<BookingRow>(
      `SELECT id, external_id, accepted_proposal_id, conversation_id, course_id,
              tutor_id, learner_id, scheduled_start, scheduled_end, total_minutes,
              location, agreed_price_amount, learning_goal, status, payment_method,
              receipt_no, paid_at, completed_at, canceled_at, cancel_reason,
              freelancer_notice_accepted, terms_snapshot_json, created_at, updated_at
         FROM bookings
        ORDER BY created_at DESC`,
    );
    return rows.map(rowToBooking);
  }

  async listOccupationsByTutor(tutorId: string): Promise<TimeSlotOccupation[]> {
    if (!this.pool.isEnabled()) {
      return this.occupations.filter((o) => o.tutorId === tutorId);
    }
    const { rows } = await this.pool.query<HoldRow>(
      `SELECT id, external_id, tutor_id, course_id, learner_id, booking_id,
              booking_external_id, start_at, end_at, start_raw, end_raw
         FROM booking_time_holds
        WHERE tutor_id = $1
        ORDER BY start_at ASC`,
      [toPgUuid(tutorId)],
    );
    return rows.map(rowToOccupation);
  }

  async addOccupation(occupation: TimeSlotOccupation): Promise<void> {
    const snapshot = { ...occupation };
    if (this.pool.isEnabled()) {
      await this.persistAddOccupation(snapshot);
    }
    this.occupations.push(snapshot);
  }

  async updateOccupationByBooking(bookingId: string, start: string, end: string): Promise<void> {
    if (this.pool.isEnabled()) {
      await this.pool.query(
        `UPDATE booking_time_holds
            SET start_at = $2,
                end_at = $3,
                start_raw = $4,
                end_raw = $5
          WHERE booking_id = $1 OR booking_external_id = $6`,
        [
          toPgUuid(bookingId),
          new Date(start).toISOString(),
          new Date(end).toISOString(),
          start,
          end,
          bookingId,
        ],
      );
    }
    for (const occ of this.occupations) {
      if (occ.bookingId === bookingId) {
        occ.start = start;
        occ.end = end;
      }
    }
  }

  async releaseOccupationByBooking(bookingId: string): Promise<void> {
    if (this.pool.isEnabled()) {
      await this.pool.query(`DELETE FROM booking_time_holds WHERE booking_id = $1`, [
        toPgUuid(bookingId),
      ]);
    }
    this.occupations = this.occupations.filter((o) => o.bookingId !== bookingId);
  }

  private async persistSaveBooking(booking: BookingRecord): Promise<void> {
    const termsSnapshot = {
      conversationId: booking.conversationId,
      proposalId: booking.proposalId,
      courseId: booking.courseId,
      tutorId: booking.tutorId,
      learnerId: booking.learnerId,
      scheduledStart: booking.scheduledStart,
      scheduledEnd: booking.scheduledEnd,
      totalMinutes: booking.totalMinutes,
      location: booking.location,
      agreedPriceAmount: booking.agreedPriceAmount,
      learningGoal: booking.learningGoal,
    };

    await this.pool.query(
      `INSERT INTO bookings (
         id, external_id, accepted_proposal_id, conversation_id, status,
         terms_snapshot_json, course_id, tutor_id, learner_id,
         scheduled_start, scheduled_end, total_minutes, location,
         agreed_price_amount, learning_goal, payment_method, receipt_no,
         paid_at, completed_at, canceled_at, cancel_reason,
         freelancer_notice_accepted, created_at, updated_at
       ) VALUES (
         $1, $2, $3, $4, $5::booking_status,
         $6::jsonb, $7, $8, $9,
         $10, $11, $12, $13,
         $14, $15, $16, $17,
         $18, $19, $20, $21,
         $22, $23, $24
       )
       ON CONFLICT (id)
       DO UPDATE SET
         status = EXCLUDED.status,
         terms_snapshot_json = EXCLUDED.terms_snapshot_json,
         scheduled_start = EXCLUDED.scheduled_start,
         scheduled_end = EXCLUDED.scheduled_end,
         total_minutes = EXCLUDED.total_minutes,
         location = EXCLUDED.location,
         payment_method = EXCLUDED.payment_method,
         receipt_no = EXCLUDED.receipt_no,
         paid_at = EXCLUDED.paid_at,
         completed_at = EXCLUDED.completed_at,
         canceled_at = EXCLUDED.canceled_at,
         cancel_reason = EXCLUDED.cancel_reason,
         freelancer_notice_accepted = EXCLUDED.freelancer_notice_accepted,
         updated_at = EXCLUDED.updated_at,
         version = bookings.version + 1`,
      [
        toPgUuid(booking.id),
        booking.id,
        toPgUuid(booking.proposalId),
        toPgUuid(booking.conversationId),
        toPgBookingStatus(booking.status),
        JSON.stringify(termsSnapshot),
        toPgUuid(booking.courseId),
        toPgUuid(booking.tutorId),
        toPgUuid(booking.learnerId),
        booking.scheduledStart,
        booking.scheduledEnd,
        booking.totalMinutes,
        booking.location,
        booking.agreedPriceAmount,
        booking.learningGoal,
        booking.paymentMethod ?? null,
        booking.receiptNo ?? null,
        booking.paidAt ?? null,
        booking.completedAt ?? null,
        booking.canceledAt ?? null,
        booking.cancelReason ?? null,
        booking.freelancerNoticeAccepted ?? null,
        booking.createdAt,
        booking.updatedAt,
      ],
    );
  }

  private async persistAddOccupation(occupation: TimeSlotOccupation): Promise<void> {
    await this.pool.query(
      `INSERT INTO booking_time_holds (
         id, external_id, tutor_id, course_id, learner_id,
         booking_id, booking_external_id, start_at, end_at, start_raw, end_raw
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (booking_id) DO NOTHING`,
      [
        toPgUuid(occupation.id),
        occupation.id,
        toPgUuid(occupation.tutorId),
        toPgUuid(occupation.courseId),
        toPgUuid(occupation.learnerId),
        toPgUuid(occupation.bookingId),
        occupation.bookingId,
        new Date(occupation.start).toISOString(),
        new Date(occupation.end).toISOString(),
        occupation.start,
        occupation.end,
      ],
    );
  }

  /**
   * 네이티브 async PG 트랜잭션 예약 + 시간 슬롯 점유.
   * 동일 튜터의 동시 예약 요청을 pg_advisory_xact_lock으로 직렬화하고,
   * 1:N 정원·동일 학생 중복·타 수업 시간 충돌을 DB 레벨에서 원자적으로 검증·기록한다.
   */
  async reserveSlotAndSaveBooking(
    booking: BookingRecord,
    capacityOverride?: number,
  ): Promise<{ booking: BookingRecord; occupation: TimeSlotOccupation }> {
    const requestedStartMs = new Date(booking.scheduledStart).getTime();
    const requestedEndMs = new Date(booking.scheduledEnd).getTime();

    if (!this.pool.isEnabled()) {
      const capacity = capacityOverride ?? 1;
      const tutorOccupations = this.occupations.filter((o) => o.tutorId === booking.tutorId);
      const sameSlot: TimeSlotOccupation[] = [];
      const otherHolds: TimeSlotOccupation[] = [];
      for (const occ of tutorOccupations) {
        const startMs = Date.parse(occ.start);
        const endMs = Date.parse(occ.end);
        if (
          occ.courseId === booking.courseId &&
          startMs === requestedStartMs &&
          endMs === requestedEndMs
        ) {
          sameSlot.push(occ);
        } else {
          otherHolds.push(occ);
        }
      }
      const hasOtherConflict = otherHolds.some((occ) => {
        const startMs = Date.parse(occ.start);
        const endMs = Date.parse(occ.end);
        return startMs < requestedEndMs && requestedStartMs < endMs;
      });
      if (hasOtherConflict) {
        throw new DomainError(
          "SCHEDULE_CONFLICT",
          "교육자의 해당 시간대에 이미 다른 예약이 확정되어 있어 시간을 점유할 수 없습니다.",
        );
      }
      if (sameSlot.some((occ) => occ.learnerId === booking.learnerId)) {
        throw new DomainError("CONDITION_NOT_MET", "이미 해당 회차에 예약한 학습자입니다.");
      }
      if (capacity <= 1 && sameSlot.length >= 1) {
        throw new DomainError(
          "SCHEDULE_CONFLICT",
          "교육자의 해당 시간대에 이미 다른 예약이 확정되어 있어 시간을 점유할 수 없습니다.",
        );
      }
      if (sameSlot.length >= capacity) {
        throw new DomainError("CONDITION_NOT_MET", `수업 정원(${capacity}명)이 모두 마감되었습니다.`);
      }
      const occupation: TimeSlotOccupation = {
        id: randomUUID(),
        tutorId: booking.tutorId,
        courseId: booking.courseId,
        learnerId: booking.learnerId,
        bookingId: booking.id,
        start: booking.scheduledStart,
        end: booking.scheduledEnd,
      };
      this.bookings.set(booking.id, { ...booking });
      this.occupations.push(occupation);
      return { booking: { ...booking }, occupation };
    }

    const pgTutorId = toPgUuid(booking.tutorId);
    const pgCourseId = toPgUuid(booking.courseId);
    const pgLearnerId = toPgUuid(booking.learnerId);

    try {
      return await this.pool.withTransaction(async () => {
        await this.pool.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [pgTutorId]);

        let capacity = capacityOverride;
        if (capacity === undefined) {
          const courseRes = await this.pool.query<{ capacity: number | null }>(
            `SELECT capacity FROM courses WHERE id = $1 FOR SHARE`,
            [pgCourseId],
          );
          const dbCap = courseRes.rows[0]?.capacity;
          capacity = typeof dbCap === "number" && Number.isInteger(dbCap) && dbCap >= 1 ? dbCap : 1;
        }

        const holdsRes = await this.pool.query<HoldRow>(
          `SELECT id, external_id, tutor_id, course_id, learner_id, booking_id,
                  booking_external_id, start_at, end_at, start_raw, end_raw
             FROM booking_time_holds
            WHERE tutor_id = $1
            FOR UPDATE`,
          [pgTutorId],
        );

        const sameSlot: HoldRow[] = [];
        const otherHolds: HoldRow[] = [];
        for (const h of holdsRes.rows) {
          const hStartMs = new Date(h.start_at).getTime();
          const hEndMs = new Date(h.end_at).getTime();
          if (h.course_id === pgCourseId && hStartMs === requestedStartMs && hEndMs === requestedEndMs) {
            sameSlot.push(h);
          } else {
            otherHolds.push(h);
          }
        }

        const hasOtherConflict = otherHolds.some((h) => {
          const hStartMs = new Date(h.start_at).getTime();
          const hEndMs = new Date(h.end_at).getTime();
          return hStartMs < requestedEndMs && requestedStartMs < hEndMs;
        });
        if (hasOtherConflict) {
          throw new DomainError(
            "SCHEDULE_CONFLICT",
            "교육자의 해당 시간대에 이미 다른 예약이 확정되어 있어 시간을 점유할 수 없습니다.",
          );
        }

        if (sameSlot.some((h) => h.learner_id === pgLearnerId)) {
          throw new DomainError("CONDITION_NOT_MET", "이미 해당 회차에 예약한 학습자입니다.");
        }

        if (capacity <= 1 && sameSlot.length >= 1) {
          throw new DomainError(
            "SCHEDULE_CONFLICT",
            "교육자의 해당 시간대에 이미 다른 예약이 확정되어 있어 시간을 점유할 수 없습니다.",
          );
        }

        if (sameSlot.length >= capacity) {
          throw new DomainError("CONDITION_NOT_MET", `수업 정원(${capacity}명)이 모두 마감되었습니다.`);
        }

        await this.persistSaveBooking(booking);

        const occupation: TimeSlotOccupation = {
          id: randomUUID(),
          tutorId: booking.tutorId,
          courseId: booking.courseId,
          learnerId: booking.learnerId,
          bookingId: booking.id,
          start: booking.scheduledStart,
          end: booking.scheduledEnd,
        };
        await this.persistAddOccupation(occupation);

        this.bookings.set(booking.id, { ...booking });
        this.occupations.push(occupation);
        return { booking: { ...booking }, occupation };
      });
    } catch (error) {
      if (isPgErrorCode(error, "23505")) {
        throw new DomainError("CONDITION_NOT_MET", "이미 해당 회차 또는 제안서에 대한 예약이 존재합니다.");
      }
      throw error;
    }
  }

  async reserveSlotAndSaveBookingAsync(
    booking: BookingRecord,
    capacityOverride?: number,
  ): Promise<{ booking: BookingRecord; occupation: TimeSlotOccupation }> {
    return this.reserveSlotAndSaveBooking(booking, capacityOverride);
  }

  async findByIdAsync(id: string): Promise<BookingRecord | undefined> {
    return this.findById(id);
  }

  async saveAsync(booking: BookingRecord): Promise<BookingRecord> {
    await this.save(booking);
    return { ...booking };
  }

  async releaseOccupationByBookingAsync(bookingId: string): Promise<void> {
    await this.releaseOccupationByBooking(bookingId);
  }
}

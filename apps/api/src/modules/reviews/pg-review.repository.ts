import { Injectable, OnModuleInit } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { DomainError } from "../../common/errors";
import { isPgErrorCode, isUuid, toIsoString, toPgUuid } from "../../common/persistence/pg-id.util";
import { enqueuePgWrite, flushPgWrites } from "../../common/persistence/pg-write-queue";
import { PgPoolService } from "../../common/persistence/postgres";
import type { ResettableForTest } from "../../common/resettable";
import type { CreateReviewRecordInput, ReviewRepositoryPort } from "./review.repository.port";
import type { ReviewRecord } from "./reviews.types";

type ReviewRow = {
  id: string;
  booking_id: string;
  booking_external_id: string | null;
  course_id: string | null;
  tutor_id: string | null;
  target_id: string;
  learner_id: string | null;
  author_id: string;
  learner_display_name: string | null;
  rating: number;
  tags_json: unknown;
  comment: string | null;
  body: string | null;
  is_hidden: boolean;
  created_at: Date | string;
}

function parseTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is string => typeof item === "string");
}

function rowToReview(row: ReviewRow): ReviewRecord {
  const learnerId = row.learner_id ?? row.author_id;
  return {
    id: row.id,
    bookingId: row.booking_external_id ?? row.booking_id,
    courseId: row.course_id ?? "",
    tutorId: row.tutor_id ?? row.target_id,
    learnerId,
    learnerDisplayName:
      row.learner_display_name && row.learner_display_name.length > 0
        ? row.learner_display_name
        : `학습자-${learnerId.slice(-4)}`,
    rating: Number(row.rating),
    tags: parseTags(row.tags_json),
    comment: row.comment ?? row.body ?? null,
    isHidden: Boolean(row.is_hidden),
    createdAt: toIsoString(row.created_at),
  };
}

/**
 * 후기(reviews) PostgreSQL 어댑터.
 * uq_reviews_booking_id 유니크 제약으로 완료 예약 1건당 1후기를 DB 레벨에서 강제한다.
 */
@Injectable()
export class PgReviewRepository
  implements ReviewRepositoryPort, OnModuleInit, ResettableForTest
{
  private readonly reviews = new Map<string, ReviewRecord>();
  private readonly bookingIds = new Set<string>();

  constructor(private readonly pool: PgPoolService) {}

  async onModuleInit(): Promise<void> {
    if (this.pool.isEnabled()) {
      await this.hydrate();
    }
  }

  async hydrate(): Promise<void> {
    if (!this.pool.isEnabled()) return;
    const { rows } = await this.pool.query<ReviewRow>(
      `SELECT id, booking_id, booking_external_id, course_id, tutor_id, target_id,
              learner_id, author_id, learner_display_name, rating, tags_json,
              comment, body, is_hidden, created_at
         FROM reviews
        ORDER BY created_at DESC`,
    );
    this.reviews.clear();
    this.bookingIds.clear();
    for (const row of rows) {
      const rec = rowToReview(row);
      this.reviews.set(rec.id, rec);
      this.bookingIds.add(rec.bookingId);
    }
  }

  async waitForPendingWrites(): Promise<void> {
    await flushPgWrites(this.pool);
  }

  async flush(): Promise<void> {
    await this.waitForPendingWrites();
  }

  resetForTest(): void {
    this.reviews.clear();
    this.bookingIds.clear();
  }

  create(input: CreateReviewRecordInput): ReviewRecord {
    if (this.bookingIds.has(input.bookingId)) {
      throw new DomainError("CONDITION_NOT_MET", "이미 이 예약에 대한 후기를 작성했습니다.");
    }

    const record: ReviewRecord = {
      ...input,
      id: randomUUID(),
      tags: [...input.tags],
      createdAt: new Date().toISOString(),
    };

    this.reviews.set(record.id, record);
    this.bookingIds.add(record.bookingId);

    enqueuePgWrite(this.pool, async () => {
      await this.persistCreate(record);
    });

    return record;
  }

  findById(id: string): ReviewRecord | undefined {
    return this.reviews.get(id);
  }

  findByBookingId(bookingId: string): ReviewRecord | undefined {
    for (const review of this.reviews.values()) {
      if (review.bookingId === bookingId) return review;
    }
    return undefined;
  }

  listByCourse(courseId: string, includeHidden = false): ReviewRecord[] {
    return [...this.reviews.values()]
      .filter((r) => r.courseId === courseId && (includeHidden || !r.isHidden))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  listByTutor(tutorId: string, includeHidden = false): ReviewRecord[] {
    return [...this.reviews.values()]
      .filter((r) => r.tutorId === tutorId && (includeHidden || !r.isHidden))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  listByLearner(learnerId: string): ReviewRecord[] {
    return [...this.reviews.values()]
      .filter((r) => r.learnerId === learnerId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  listAllForAdmin(): ReviewRecord[] {
    return [...this.reviews.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  updateVisibility(id: string, isHidden: boolean): ReviewRecord | undefined {
    const record = this.reviews.get(id);
    if (!record) return undefined;
    record.isHidden = isHidden;

    enqueuePgWrite(this.pool, async () => {
      await this.pool.query(
        `UPDATE reviews SET is_hidden = $2, updated_at = now() WHERE id = $1`,
        [toPgUuid(record.id), isHidden],
      );
    });

    return record;
  }

  private async persistCreate(record: ReviewRecord): Promise<void> {
    await this.pool.query(
      `INSERT INTO reviews (
         id, booking_id, booking_external_id, author_id, target_id,
         course_id, tutor_id, learner_id, learner_display_name,
         rating, tags_json, body, comment, is_hidden, created_at, updated_at
       ) VALUES (
         $1, $2, $3, $4, $5,
         $6, $7, $8, $9,
         $10, $11::jsonb, $12, $13, $14, $15, $15
       )`,
      [
        toPgUuid(record.id),
        toPgUuid(record.bookingId),
        record.bookingId,
        toPgUuid(record.learnerId),
        toPgUuid(record.tutorId),
        toPgUuid(record.courseId),
        toPgUuid(record.tutorId),
        toPgUuid(record.learnerId),
        record.learnerDisplayName,
        record.rating,
        JSON.stringify(record.tags),
        record.comment,
        record.comment,
        record.isHidden,
        record.createdAt,
      ],
    );
  }

  async createAsync(input: CreateReviewRecordInput): Promise<ReviewRecord> {
    const record: ReviewRecord = {
      ...input,
      id: randomUUID(),
      tags: [...input.tags],
      createdAt: new Date().toISOString(),
    };
    try {
      await this.persistCreate(record);
    } catch (error) {
      if (isPgErrorCode(error, "23505")) {
        throw new DomainError("CONDITION_NOT_MET", "이미 이 예약에 대한 후기를 작성했습니다.");
      }
      throw error;
    }
    this.reviews.set(record.id, record);
    this.bookingIds.add(record.bookingId);
    return record;
  }

  async findByBookingIdAsync(bookingId: string): Promise<ReviewRecord | undefined> {
    const { rows } = await this.pool.query<ReviewRow>(
      `SELECT id, booking_id, booking_external_id, course_id, tutor_id, target_id,
              learner_id, author_id, learner_display_name, rating, tags_json,
              comment, body, is_hidden, created_at
         FROM reviews
        WHERE booking_id = $1 OR booking_external_id = $2
        LIMIT 1`,
      [toPgUuid(bookingId), bookingId],
    );
    return rows[0] ? rowToReview(rows[0]) : undefined;
  }

  async updateVisibilityAsync(id: string, isHidden: boolean): Promise<ReviewRecord | undefined> {
    if (!isUuid(id)) return undefined;
    const { rows } = await this.pool.query<ReviewRow>(
      `UPDATE reviews
          SET is_hidden = $2, updated_at = now()
        WHERE id = $1
        RETURNING id, booking_id, booking_external_id, course_id, tutor_id, target_id,
                  learner_id, author_id, learner_display_name, rating, tags_json,
                  comment, body, is_hidden, created_at`,
      [id, isHidden],
    );
    if (!rows[0]) return undefined;
    const rec = rowToReview(rows[0]);
    this.reviews.set(rec.id, rec);
    return rec;
  }
}

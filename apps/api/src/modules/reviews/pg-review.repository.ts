import { Injectable, OnModuleInit } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { DomainError } from "../../common/errors";
import { isPgErrorCode, isUuid, toIsoString, toPgUuid } from "../../common/persistence/pg-id.util";
import { flushPgWrites } from "../../common/persistence/pg-write-queue";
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

  async create(input: CreateReviewRecordInput): Promise<ReviewRecord> {
    if (!this.pool.isEnabled()) {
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
      return record;
    }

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

  async findById(id: string): Promise<ReviewRecord | undefined> {
    if (!this.pool.isEnabled() || !isUuid(id)) {
      return this.reviews.get(id);
    }
    const { rows } = await this.pool.query<ReviewRow>(
      `SELECT id, booking_id, booking_external_id, course_id, tutor_id, target_id,
              learner_id, author_id, learner_display_name, rating, tags_json,
              comment, body, is_hidden, created_at
         FROM reviews
        WHERE id = $1
        LIMIT 1`,
      [toPgUuid(id)],
    );
    const row = rows[0];
    if (!row) return undefined;
    const rec = rowToReview(row);
    this.reviews.set(rec.id, rec);
    return rec;
  }

  async findByBookingId(bookingId: string): Promise<ReviewRecord | undefined> {
    if (!this.pool.isEnabled()) {
      for (const review of this.reviews.values()) {
        if (review.bookingId === bookingId) return review;
      }
      return undefined;
    }
    const { rows } = await this.pool.query<ReviewRow>(
      `SELECT id, booking_id, booking_external_id, course_id, tutor_id, target_id,
              learner_id, author_id, learner_display_name, rating, tags_json,
              comment, body, is_hidden, created_at
         FROM reviews
        WHERE booking_id = $1 OR booking_external_id = $2
        LIMIT 1`,
      [toPgUuid(bookingId), bookingId],
    );
    const row = rows[0];
    if (!row) return undefined;
    const rec = rowToReview(row);
    this.reviews.set(rec.id, rec);
    this.bookingIds.add(rec.bookingId);
    return rec;
  }

  async listByCourse(courseId: string, includeHidden = false): Promise<ReviewRecord[]> {
    if (!this.pool.isEnabled()) {
      return [...this.reviews.values()]
        .filter((r) => r.courseId === courseId && (includeHidden || !r.isHidden))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    const { rows } = await this.pool.query<ReviewRow>(
      `SELECT id, booking_id, booking_external_id, course_id, tutor_id, target_id,
              learner_id, author_id, learner_display_name, rating, tags_json,
              comment, body, is_hidden, created_at
         FROM reviews
        WHERE course_id = $1
          ${includeHidden ? "" : "AND is_hidden = false"}
        ORDER BY created_at DESC`,
      [toPgUuid(courseId)],
    );
    return rows.map(rowToReview);
  }

  async listByTutor(tutorId: string, includeHidden = false): Promise<ReviewRecord[]> {
    if (!this.pool.isEnabled()) {
      return [...this.reviews.values()]
        .filter((r) => r.tutorId === tutorId && (includeHidden || !r.isHidden))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    const { rows } = await this.pool.query<ReviewRow>(
      `SELECT id, booking_id, booking_external_id, course_id, tutor_id, target_id,
              learner_id, author_id, learner_display_name, rating, tags_json,
              comment, body, is_hidden, created_at
         FROM reviews
        WHERE (tutor_id = $1 OR target_id = $1)
          ${includeHidden ? "" : "AND is_hidden = false"}
        ORDER BY created_at DESC`,
      [toPgUuid(tutorId)],
    );
    return rows.map(rowToReview);
  }

  async listByLearner(learnerId: string): Promise<ReviewRecord[]> {
    if (!this.pool.isEnabled()) {
      return [...this.reviews.values()]
        .filter((r) => r.learnerId === learnerId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    const { rows } = await this.pool.query<ReviewRow>(
      `SELECT id, booking_id, booking_external_id, course_id, tutor_id, target_id,
              learner_id, author_id, learner_display_name, rating, tags_json,
              comment, body, is_hidden, created_at
         FROM reviews
        WHERE learner_id = $1 OR author_id = $1
        ORDER BY created_at DESC`,
      [toPgUuid(learnerId)],
    );
    return rows.map(rowToReview);
  }

  async listAllForAdmin(): Promise<ReviewRecord[]> {
    if (!this.pool.isEnabled()) {
      return [...this.reviews.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    const { rows } = await this.pool.query<ReviewRow>(
      `SELECT id, booking_id, booking_external_id, course_id, tutor_id, target_id,
              learner_id, author_id, learner_display_name, rating, tags_json,
              comment, body, is_hidden, created_at
         FROM reviews
        ORDER BY created_at DESC`,
    );
    return rows.map(rowToReview);
  }

  async updateVisibility(id: string, isHidden: boolean): Promise<ReviewRecord | undefined> {
    if (!this.pool.isEnabled()) {
      const record = this.reviews.get(id);
      if (!record) return undefined;
      record.isHidden = isHidden;
      return record;
    }
    if (!isUuid(id)) return undefined;
    const { rows } = await this.pool.query<ReviewRow>(
      `UPDATE reviews
          SET is_hidden = $2, updated_at = now()
        WHERE id = $1
        RETURNING id, booking_id, booking_external_id, course_id, tutor_id, target_id,
                  learner_id, author_id, learner_display_name, rating, tags_json,
                  comment, body, is_hidden, created_at`,
      [toPgUuid(id), isHidden],
    );
    if (!rows[0]) return undefined;
    const rec = rowToReview(rows[0]);
    this.reviews.set(rec.id, rec);
    return rec;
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
    return this.create(input);
  }

  async findByBookingIdAsync(bookingId: string): Promise<ReviewRecord | undefined> {
    return this.findByBookingId(bookingId);
  }

  async updateVisibilityAsync(id: string, isHidden: boolean): Promise<ReviewRecord | undefined> {
    return this.updateVisibility(id, isHidden);
  }
}

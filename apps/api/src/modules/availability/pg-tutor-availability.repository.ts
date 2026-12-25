import { Injectable, OnModuleInit } from "@nestjs/common";
import { DomainError } from "../../common/errors";
import { isUuid, toIsoString, toPgUuid } from "../../common/persistence/pg-id.util";
import { enqueuePgWrite, flushPgWrites } from "../../common/persistence/pg-write-queue";
import { PgPoolService } from "../../common/persistence/postgres";
import type { ResettableForTest } from "../../common/resettable";
import type { TimeWindow } from "../course/course.types";
import type { TutorAvailabilityRepositoryPort } from "./tutor-availability.repository.port";

interface TimeInterval {
  startAt: Date;
  endAt: Date;
}

/** 반열림 구간 [startAt, endAt) 겹침 판정 (packages/domain/time 동일 규칙). */
function intervalsOverlap(a: TimeInterval, b: TimeInterval): boolean {
  return a.startAt.getTime() < b.endAt.getTime() && b.startAt.getTime() < a.endAt.getTime();
}

/** 반열림 구간 [startAt, endAt) 병합 (packages/domain/time 동일 규칙). */
function mergeOverlappingIntervals(intervals: TimeInterval[]): TimeInterval[] {
  if (intervals.length === 0) return [];
  const sorted = [...intervals].sort((x, y) => x.startAt.getTime() - y.startAt.getTime());
  const merged: TimeInterval[] = [{ ...sorted[0] }];
  for (let i = 1; i < sorted.length; i += 1) {
    const last = merged[merged.length - 1];
    const current = sorted[i];
    if (current.startAt.getTime() <= last.endAt.getTime()) {
      if (current.endAt.getTime() > last.endAt.getTime()) {
        last.endAt = current.endAt;
      }
    } else {
      merged.push({ ...current });
    }
  }
  return merged;
}

type AvailabilityRow = {
  tutor_id: string;
  start_at: Date | string | null;
  end_at: Date | string | null;
  start_raw: string | null;
  end_raw: string | null;
}

function isValidWindow(w: TimeWindow): boolean {
  const start = new Date(w.start).getTime();
  const end = new Date(w.end).getTime();
  return Number.isFinite(start) && Number.isFinite(end) && end > start;
}

function toInterval(w: TimeWindow): TimeInterval {
  return { startAt: new Date(w.start), endAt: new Date(w.end) };
}

function computeWeeklySlot(w: TimeWindow): {
  dayOfWeek: number;
  startMinute: number;
  endMinute: number;
} {
  const startDate = new Date(w.start);
  const endDate = new Date(w.end);
  const dayOfWeek = startDate.getUTCDay();
  const rawStartMinute = startDate.getUTCHours() * 60 + startDate.getUTCMinutes();
  const rawEndMinute = endDate.getUTCHours() * 60 + endDate.getUTCMinutes();
  const startMinute = Math.min(Math.max(rawStartMinute, 0), 1439);
  const endMinute =
    rawEndMinute > startMinute && rawEndMinute <= 1440 ? rawEndMinute : 1440;
  return { dayOfWeek, startMinute, endMinute };
}

function normalizeAndMerge(windows: TimeWindow[]): TimeWindow[] {
  for (const w of windows) {
    if (!isValidWindow(w)) {
      throw new DomainError("VALIDATION_ERROR", `잘못된 시간 구간입니다: ${w.start} ~ ${w.end}`);
    }
  }
  const original = new Map<Date, string>();
  const intervals = windows.map((w) => {
    const interval = toInterval(w);
    original.set(interval.startAt, w.start);
    original.set(interval.endAt, w.end);
    return interval;
  });
  return mergeOverlappingIntervals(intervals).map((i) => ({
    start: original.get(i.startAt) ?? i.startAt.toISOString(),
    end: original.get(i.endAt) ?? i.endAt.toISOString(),
  }));
}

/**
 * 교육자 가용 시간(tutor_availability_windows) PostgreSQL 어댑터.
 * 덮어쓰기 시 트랜잭션 내에서 DELETE 후 병합된 슬롯을 INSERT한다.
 */
@Injectable()
export class PgTutorAvailabilityRepository
  implements TutorAvailabilityRepositoryPort, OnModuleInit, ResettableForTest
{
  private readonly windowsByTutor = new Map<string, TimeWindow[]>();

  constructor(private readonly pool: PgPoolService) {}

  async onModuleInit(): Promise<void> {
    if (this.pool.isEnabled()) {
      await this.hydrate();
    }
  }

  async hydrate(): Promise<void> {
    if (!this.pool.isEnabled()) return;
    const { rows } = await this.pool.query<AvailabilityRow>(
      `SELECT tutor_id, start_at, end_at, start_raw, end_raw
         FROM tutor_availability_windows
        WHERE start_at IS NOT NULL AND end_at IS NOT NULL
        ORDER BY tutor_id ASC, start_at ASC`,
    );
    this.windowsByTutor.clear();
    for (const row of rows) {
      const start = row.start_raw ?? (row.start_at ? toIsoString(row.start_at) : null);
      const end = row.end_raw ?? (row.end_at ? toIsoString(row.end_at) : null);
      if (!start || !end) continue;
      const list = this.windowsByTutor.get(row.tutor_id) ?? [];
      list.push({ start, end });
      this.windowsByTutor.set(row.tutor_id, list);
    }
  }

  async waitForPendingWrites(): Promise<void> {
    await flushPgWrites(this.pool);
  }

  async flush(): Promise<void> {
    await this.waitForPendingWrites();
  }

  resetForTest(): void {
    this.windowsByTutor.clear();
  }

  setWindows(tutorId: string, windows: TimeWindow[]): TimeWindow[] {
    const merged = normalizeAndMerge(windows);
    this.windowsByTutor.set(tutorId, merged);

    enqueuePgWrite(this.pool, async () => {
      await this.persistSetWindows(tutorId, merged);
    });

    return merged;
  }

  getWindows(tutorId: string): TimeWindow[] {
    return this.windowsByTutor.get(tutorId) ?? [];
  }

  hasAvailabilityOverlapping(tutorId: string, window: TimeWindow): boolean {
    if (!isValidWindow(window)) return false;
    const target = toInterval(window);
    return this.getWindows(tutorId).some((w) => intervalsOverlap(toInterval(w), target));
  }

  private async persistSetWindows(tutorId: string, merged: TimeWindow[]): Promise<void> {
    const pgTutorId = toPgUuid(tutorId);
    await this.pool.withTransaction(async () => {
      await this.pool.query(
        `DELETE FROM tutor_availability_windows WHERE tutor_id = $1`,
        [pgTutorId],
      );
      for (const w of merged) {
        const slot = computeWeeklySlot(w);
        await this.pool.query(
          `INSERT INTO tutor_availability_windows
             (tutor_id, day_of_week, start_minute, end_minute, start_at, end_at, start_raw, end_raw)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            pgTutorId,
            slot.dayOfWeek,
            slot.startMinute,
            slot.endMinute,
            new Date(w.start).toISOString(),
            new Date(w.end).toISOString(),
            w.start,
            w.end,
          ],
        );
      }
    });
  }

  async setWindowsAsync(tutorId: string, windows: TimeWindow[]): Promise<TimeWindow[]> {
    const merged = normalizeAndMerge(windows);
    await this.persistSetWindows(tutorId, merged);
    this.windowsByTutor.set(tutorId, merged);
    return merged;
  }

  async getWindowsAsync(tutorId: string): Promise<TimeWindow[]> {
    if (!isUuid(tutorId)) return this.getWindows(tutorId);
    const { rows } = await this.pool.query<AvailabilityRow>(
      `SELECT tutor_id, start_at, end_at, start_raw, end_raw
         FROM tutor_availability_windows
        WHERE tutor_id = $1 AND start_at IS NOT NULL AND end_at IS NOT NULL
        ORDER BY start_at ASC`,
      [tutorId],
    );
    const windows = rows
      .map((row) => ({
        start: row.start_raw ?? (row.start_at ? toIsoString(row.start_at) : ""),
        end: row.end_raw ?? (row.end_at ? toIsoString(row.end_at) : ""),
      }))
      .filter((w) => w.start.length > 0 && w.end.length > 0);
    this.windowsByTutor.set(tutorId, windows);
    return windows;
  }
}

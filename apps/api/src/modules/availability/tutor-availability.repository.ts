import { Injectable } from "@nestjs/common";
import { intervalsOverlap, mergeOverlappingIntervals, type TimeInterval } from "@campus-major-tutoring/domain-time";
import { DomainError } from "../../common/errors";
import { ResettableForTest } from "../../common/resettable";
import { TimeWindow } from "../course/course.types";
import type { TutorAvailabilityRepositoryPort } from "./tutor-availability.repository.port";

/**
 * 교육자 가능 시간 저장소.
 * IMP-04: 겹침 판정과 구간 병합은 packages/domain/time 한 곳의 규칙([start, end) 반열린 구간)만 쓴다.
 */

function isValidWindow(w: TimeWindow): boolean {
  const start = new Date(w.start).getTime();
  const end = new Date(w.end).getTime();
  return Number.isFinite(start) && Number.isFinite(end) && end > start;
}

function toInterval(w: TimeWindow): TimeInterval {
  return { startAt: new Date(w.start), endAt: new Date(w.end) };
}

const SEED_WINDOWS: Record<string, TimeWindow[]> = {
  "seed-tutor-0001": [
    { start: "2026-09-21T18:00:00+09:00", end: "2026-09-21T21:00:00+09:00" }, // 월요일 저녁
    { start: "2026-09-23T18:00:00+09:00", end: "2026-09-23T21:00:00+09:00" }, // 수요일 저녁
  ],
  "seed-tutor-0002": [
    { start: "2026-09-22T19:00:00+09:00", end: "2026-09-22T22:00:00+09:00" }, // 화요일 저녁
    { start: "2026-09-24T19:00:00+09:00", end: "2026-09-24T22:00:00+09:00" }, // 목요일 저녁
  ],
  "seed-tutor-0003": [
    { start: "2026-09-25T18:00:00+09:00", end: "2026-09-25T21:00:00+09:00" }, // 금요일 저녁
    { start: "2026-09-26T14:00:00+09:00", end: "2026-09-26T18:00:00+09:00" }, // 토요일 오후
  ],
};

@Injectable()
export class TutorAvailabilityRepository
  implements TutorAvailabilityRepositoryPort, ResettableForTest
{
  private windowsByTutor = new Map<string, TimeWindow[]>();

  constructor() {
    this.resetForTest();
  }

  resetForTest(): void {
    this.windowsByTutor = new Map(
      Object.entries(SEED_WINDOWS).map(([tutorId, windows]): [string, TimeWindow[]] => [tutorId, windows.map((w) => ({ ...w }))]),
    );
  }

  /** 겹치거나 맞닿은 구간을 병합해서 저장한다. 입력 문자열(시간대 표기 포함)은 그대로 보존한다. */
  async setWindows(tutorId: string, windows: TimeWindow[]): Promise<TimeWindow[]> {
    for (const w of windows) {
      if (!isValidWindow(w)) {
        throw new DomainError("VALIDATION_ERROR", `잘못된 시간 구간입니다: ${w.start} ~ ${w.end}`);
      }
    }
    // 병합 결과의 Date 객체는 입력 객체를 그대로 참조하므로, 원래 문자열을 되찾을 수 있다.
    const original = new Map<Date, string>();
    const intervals = windows.map((w) => {
      const interval = toInterval(w);
      original.set(interval.startAt, w.start);
      original.set(interval.endAt, w.end);
      return interval;
    });
    const merged = mergeOverlappingIntervals(intervals).map((i) => ({
      start: original.get(i.startAt) ?? i.startAt.toISOString(),
      end: original.get(i.endAt) ?? i.endAt.toISOString(),
    }));
    this.windowsByTutor.set(tutorId, merged);
    return merged;
  }

  async getWindows(tutorId: string): Promise<TimeWindow[]> {
    return this.windowsByTutor.get(tutorId) ?? [];
  }

  /** 특정 시간대와 겹치는 가능 시간이 있는지. 잘못된 구간은 겹치지 않는 것으로 본다. */
  async hasAvailabilityOverlapping(tutorId: string, window: TimeWindow): Promise<boolean> {
    if (!isValidWindow(window)) return false;
    const target = toInterval(window);
    const windows = await this.getWindows(tutorId);
    return windows.some((w) => intervalsOverlap(toInterval(w), target));
  }
}

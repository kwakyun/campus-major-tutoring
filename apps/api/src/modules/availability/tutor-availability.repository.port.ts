import type { TimeWindow } from "../course/course.types";

export interface TutorAvailabilityRepositoryPort {
  setWindows(tutorId: string, windows: TimeWindow[]): TimeWindow[];
  getWindows(tutorId: string): TimeWindow[];
  hasAvailabilityOverlapping(tutorId: string, window: TimeWindow): boolean;
}

export const TUTOR_AVAILABILITY_REPOSITORY = Symbol("TUTOR_AVAILABILITY_REPOSITORY");

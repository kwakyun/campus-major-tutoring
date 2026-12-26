import type { TimeWindow } from "../course/course.types";

export interface TutorAvailabilityRepositoryPort {
  setWindows(tutorId: string, windows: TimeWindow[]): Promise<TimeWindow[]>;
  getWindows(tutorId: string): Promise<TimeWindow[]>;
  hasAvailabilityOverlapping(tutorId: string, window: TimeWindow): Promise<boolean>;
}

export const TUTOR_AVAILABILITY_REPOSITORY = Symbol("TUTOR_AVAILABILITY_REPOSITORY");

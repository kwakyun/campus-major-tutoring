import { Injectable } from "@nestjs/common";
import { DomainError } from "../../common/errors";
import { SessionUser } from "../auth/session-user";
import { TimeWindow } from "../course/course.types";
import { TutorAvailabilityRepository } from "./tutor-availability.repository";

@Injectable()
export class AvailabilityService {
  constructor(private readonly repo: TutorAvailabilityRepository) {}

  setMine(user: SessionUser, windows: unknown): TimeWindow[] {
    if (!user.roles.includes("tutor")) {
      throw new DomainError("FORBIDDEN", "tutor 역할이 필요합니다.");
    }
    if (!Array.isArray(windows)) {
      throw new DomainError("VALIDATION_ERROR", "windows 배열이 필요합니다.");
    }
    return this.repo.setWindows(user.userId, windows as TimeWindow[]);
  }

  getWindows(tutorId: string): TimeWindow[] {
    return this.repo.getWindows(tutorId);
  }

  hasAvailabilityOverlapping(tutorId: string, window: TimeWindow): boolean {
    return this.repo.hasAvailabilityOverlapping(tutorId, window);
  }
}

import { Injectable } from "@nestjs/common";
import { DomainError } from "../../common/errors";
import { SessionUser } from "../auth/session-user";
import { TimeWindow } from "../course/course.types";
import { TutorAvailabilityRepository } from "./tutor-availability.repository";

@Injectable()
export class AvailabilityService {
  constructor(private readonly repo: TutorAvailabilityRepository) {}

  async setMine(user: SessionUser, windows: unknown): Promise<TimeWindow[]> {
    if (!user.roles.includes("tutor")) {
      throw new DomainError("FORBIDDEN", "tutor 역할이 필요합니다.");
    }
    if (!Array.isArray(windows)) {
      throw new DomainError("VALIDATION_ERROR", "windows 배열이 필요합니다.");
    }
    return this.repo.setWindows(user.userId, windows as TimeWindow[]);
  }

  async getWindows(tutorId: string): Promise<TimeWindow[]> {
    return this.repo.getWindows(tutorId);
  }

  async hasAvailabilityOverlapping(tutorId: string, window: TimeWindow): Promise<boolean> {
    return this.repo.hasAvailabilityOverlapping(tutorId, window);
  }
}

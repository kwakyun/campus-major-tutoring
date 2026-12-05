import { Injectable } from "@nestjs/common";
import { DomainError } from "../../common/errors";
import { IdempotencyStore } from "../../common/idempotency.store";
import { SessionUser } from "../auth/session-user";
import { AvailabilityService } from "../availability/availability.service";
import { ReferenceService } from "../reference/reference.service";
import { CourseRecord, CourseStatus, CurriculumVersionRecord, isPubliclyVisible, TimeWindow } from "./course.types";
import { CoursesRepository, CreateCourseInput, ListPublicCoursesFilter, UpdateCourseInput } from "./courses.repository";

export interface CandidateQuery {
  subjectId?: string;
  lifeZoneId: string;
  desiredWindows?: TimeWindow[];
  excludeTutorIds?: string[];
}

export interface Candidate {
  course: CourseRecord;
  /** desiredWindows가 없으면 null(시간 조건 없음). */
  timeMatches: boolean | null;
}

export interface TeachingEvidenceItem {
  sampleDescription: string | null;
  expectedOutcome: string | null;
}

function requireTutor(user: SessionUser): void {
  if (!user.roles.includes("tutor")) {
    throw new DomainError("FORBIDDEN", "tutor 역할이 필요합니다.");
  }
}

/** 수업(course) 도메인 서비스. 다른 모듈은 수업 데이터를 이 서비스로만 조회한다. */
@Injectable()
export class CourseService {
  constructor(
    private readonly courses: CoursesRepository,
    private readonly reference: ReferenceService,
    private readonly availability: AvailabilityService,
    private readonly idempotency: IdempotencyStore,
  ) {}

  listPublic(filter: ListPublicCoursesFilter) {
    return this.courses.listPublic(filter);
  }

  /** 공개(published) 수업만 돌려준다. 없거나 비공개면 404. */
  getPublished(id: string): CourseRecord {
    const record = this.courses.findById(id);
    if (!record || !isPubliclyVisible(record)) {
      throw new DomainError("NOT_FOUND", "수업을 찾을 수 없습니다.");
    }
    return record;
  }

  listMine(user: SessionUser): CourseRecord[] {
    requireTutor(user);
    return this.courses.listByTutor(user.userId);
  }

  create(user: SessionUser, body: CreateCourseInput, idempotencyKey?: string): CourseRecord {
    requireTutor(user);
    if (!idempotencyKey) {
      throw new DomainError("VALIDATION_ERROR", "Idempotency-Key 헤더가 필요합니다.");
    }
    if (!body?.learningGoal || !body?.subjectId || !body?.lifeZoneId || body?.askingPrice === undefined) {
      throw new DomainError("VALIDATION_ERROR", "learningGoal·subjectId·lifeZoneId·askingPrice는 필수입니다.");
    }
    if (body.askingPrice < 0) {
      throw new DomainError("VALIDATION_ERROR", "askingPrice는 0 이상이어야 합니다.");
    }
    this.reference.requireSubject(body.subjectId);
    this.reference.requireLifeZone(body.lifeZoneId);

    const cached = this.idempotency.checkExisting(user.userId, "createCourse", idempotencyKey, body);
    if (cached) return cached as CourseRecord;

    const record = this.courses.create(user.userId, body);
    this.idempotency.save(user.userId, "createCourse", idempotencyKey, body, record);
    return record;
  }

  update(user: SessionUser, id: string, body: UpdateCourseInput): CourseRecord {
    requireTutor(user);
    if (body.status === "published") {
      throw new DomainError("FORBIDDEN", "수업 공개 승인은 관리자 심사 후에만 가능합니다.");
    }
    if (body.subjectId !== undefined || body.lifeZoneId !== undefined) {
      const current = this.courses.requireOwned(id, user.userId);
      this.reference.requireSubject(body.subjectId ?? current.subjectId);
      this.reference.requireLifeZone(body.lifeZoneId ?? current.lifeZoneId);
    }
    if (body.askingPrice !== undefined && body.askingPrice < 0) {
      throw new DomainError("VALIDATION_ERROR", "askingPrice는 0 이상이어야 합니다.");
    }
    return this.courses.update(id, user.userId, body);
  }

  cloneVersion(user: SessionUser, courseId: string, clonedFromCourseId: string | null): CurriculumVersionRecord {
    requireTutor(user);
    return this.courses.cloneVersion(courseId, user.userId, clonedFromCourseId);
  }

  listVersions(user: SessionUser, courseId: string): CurriculumVersionRecord[] {
    requireTutor(user);
    this.courses.requireOwned(courseId, user.userId);
    return this.courses.listVersions(courseId);
  }

  /** Track F(AdminModule) 전용 전체 수업 목록 조회 */
  listCoursesForAdmin(status?: CourseStatus): CourseRecord[] {
    return this.courses.listAll(status);
  }

  /** Track F(AdminModule) 전용 수업 심사 승인/반려 */
  adminReviewCourse(
    courseId: string,
    decision: "approve" | "reject",
    reason?: string,
  ): CourseRecord {
    return this.courses.adminReview(courseId, decision, reason);
  }

  /** 공개 프로필의 교육 근거(published 수업의 설명·기대 결과). */
  listTeachingEvidence(tutorId: string): TeachingEvidenceItem[] {
    return this.courses
      .listByTutor(tutorId)
      .filter((c) => c.status === "published")
      .map((c) => ({ sampleDescription: c.sampleDescription, expectedOutcome: c.expectedOutcome }));
  }

  /** 추천 모듈용 후보 조회: 공개 수업 + 원하는 시간과 가능 시간이 겹치는지. */
  findCandidates(query: CandidateQuery): Candidate[] {
    const excluded = new Set(query.excludeTutorIds ?? []);
    const { items } = this.courses.listPublic({ subjectId: query.subjectId, lifeZoneId: query.lifeZoneId, limit: 50 });
    return items
      .filter((course) => !excluded.has(course.tutorId))
      .map((course) => {
        if (!query.desiredWindows || query.desiredWindows.length === 0) {
          return { course, timeMatches: null };
        }
        const timeMatches = query.desiredWindows.some((w) => this.availability.hasAvailabilityOverlapping(course.tutorId, w));
        return { course, timeMatches };
      });
  }
}

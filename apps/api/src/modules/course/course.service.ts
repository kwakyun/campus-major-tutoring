import { Injectable } from "@nestjs/common";
import { DomainError } from "../../common/errors";
import { IdempotencyStore } from "../../common/idempotency.store";
import { SessionUser } from "../auth/session-user";
import { AvailabilityService } from "../availability/availability.service";
import { ReferenceService } from "../reference/reference.service";
import {
  ClassFormat,
  CourseRecord,
  CourseStatus,
  CurriculumVersionRecord,
  isPubliclyVisible,
  TimeWindow,
} from "./course.types";
import {
  CoursesRepository,
  CreateCourseInput,
  ListPublicCoursesFilter,
  UpdateCourseInput,
  validateListPublicFilter,
} from "./courses.repository";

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

function validateCapacity(capacity: number | null | undefined): void {
  if (capacity === undefined || capacity === null) return;
  if (typeof capacity !== "number" || !Number.isInteger(capacity) || capacity < 1 || capacity > 20) {
    throw new DomainError("VALIDATION_ERROR", "수업 정원(capacity)은 1 이상 20 이하의 정수여야 합니다.");
  }
}

function validateClassFormat(classFormat: ClassFormat | undefined): void {
  if (classFormat === undefined) return;
  if (classFormat !== "one_on_one" && classFormat !== "group") {
    throw new DomainError("VALIDATION_ERROR", "classFormat은 one_on_one 또는 group이어야 합니다.");
  }
}

function normalizeCustomTopic(customTopic: string | null | undefined): string | null | undefined {
  if (customTopic === undefined) return undefined;
  if (customTopic === null) return null;
  const trimmed = customTopic.trim();
  return trimmed.length > 0 ? trimmed : null;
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

  async listPublic(filter: ListPublicCoursesFilter) {
    const sanitized: ListPublicCoursesFilter = {
      ...filter,
      subjectId: filter.subjectId || undefined,
      lifeZoneId: filter.lifeZoneId || undefined,
      cursor: filter.cursor || undefined,
      campusId: filter.campusId?.trim() || undefined,
      category: ((filter.category as string | undefined) === "" ? undefined : filter.category) as
        | ListPublicCoursesFilter["category"]
        | undefined,
      classFormat: ((filter.classFormat as string | undefined) === "" ? undefined : filter.classFormat) as
        | ListPublicCoursesFilter["classFormat"]
        | undefined,
    };
    validateListPublicFilter(sanitized);
    return this.courses.listPublic(sanitized);
  }

  /** 공개(published) 수업만 돌려준다. 없거나 비공개면 404. */
  async getPublished(id: string): Promise<CourseRecord> {
    const record = await this.courses.findById(id);
    if (!record || !isPubliclyVisible(record)) {
      throw new DomainError("NOT_FOUND", "수업을 찾을 수 없습니다.");
    }
    return record;
  }

  /** 내부/타 모듈(예: BookingService)용 단건 조회. */
  async findById(id: string): Promise<CourseRecord | undefined> {
    return this.courses.findById(id);
  }

  /** 예약 정원 조회용: 미존재 수업(테스트 더미 등)이나 null인 경우 기본값 1을 반환한다. */
  async getCourseCapacity(courseId: string): Promise<number> {
    const cap = (await this.courses.findById(courseId))?.capacity;
    return typeof cap === "number" && Number.isInteger(cap) && cap >= 1 ? cap : 1;
  }

  async listMine(user: SessionUser): Promise<CourseRecord[]> {
    requireTutor(user);
    return this.courses.listByTutor(user.userId);
  }

  async create(
    user: SessionUser,
    body: CreateCourseInput,
    idempotencyKey?: string,
  ): Promise<CourseRecord> {
    requireTutor(user);
    if (!idempotencyKey) {
      throw new DomainError("VALIDATION_ERROR", "Idempotency-Key 헤더가 필요합니다.");
    }
    if (!body?.learningGoal || (!body?.subjectId && !body?.category) || !body?.lifeZoneId || body?.askingPrice === undefined) {
      throw new DomainError("VALIDATION_ERROR", "learningGoal·subjectId(또는 category)·lifeZoneId·askingPrice는 필수입니다.");
    }
    if (body.askingPrice < 0) {
      throw new DomainError("VALIDATION_ERROR", "askingPrice는 0 이상이어야 합니다.");
    }
    validateCapacity(body.capacity);
    validateClassFormat(body.classFormat);

    let resolvedSubjectId: string;
    let resolvedCategory: string | null;
    if (body.subjectId) {
      this.reference.requireSubject(body.subjectId);
      resolvedSubjectId = body.subjectId;
      resolvedCategory = this.reference.findSubjectById(body.subjectId)?.category ?? body.category ?? null;
    } else {
      const defaultSubject = this.reference.requireCategoryDefaultSubject(body.category as string);
      resolvedSubjectId = defaultSubject.id;
      resolvedCategory = defaultSubject.category;
    }
    this.reference.requireLifeZone(body.lifeZoneId);

    const cached = await this.idempotency.checkExistingAsync(
      user.userId,
      "createCourse",
      idempotencyKey,
      body,
    );
    if (cached) return cached as CourseRecord;

    const capacity = body.capacity ?? 1;
    const classFormat: ClassFormat = capacity > 1 ? "group" : "one_on_one";
    const normalizedInput: CreateCourseInput = {
      ...body,
      subjectId: resolvedSubjectId,
      category: resolvedCategory,
      customTopic: normalizeCustomTopic(body.customTopic) ?? null,
      capacity,
      classFormat,
    };

    const record = await this.courses.create(user.userId, normalizedInput);
    await this.idempotency.saveAsync(user.userId, "createCourse", idempotencyKey, body, record);
    return record;
  }

  async update(user: SessionUser, id: string, body: UpdateCourseInput): Promise<CourseRecord> {
    requireTutor(user);
    if (body.status === "published") {
      throw new DomainError("FORBIDDEN", "수업 공개 승인은 관리자 심사 후에만 가능합니다.");
    }
    if (body.askingPrice !== undefined && body.askingPrice < 0) {
      throw new DomainError("VALIDATION_ERROR", "askingPrice는 0 이상이어야 합니다.");
    }
    validateCapacity(body.capacity);
    validateClassFormat(body.classFormat);

    const patch: UpdateCourseInput = { ...body };
    if (body.customTopic !== undefined) {
      patch.customTopic = normalizeCustomTopic(body.customTopic);
    }

    if (
      body.subjectId !== undefined ||
      body.lifeZoneId !== undefined ||
      (body.category !== undefined && body.category !== null)
    ) {
      const current = await this.courses.requireOwned(id, user.userId);
      if (body.subjectId !== undefined) {
        this.reference.requireSubject(body.subjectId);
        patch.category = this.reference.findSubjectById(body.subjectId)?.category ?? body.category ?? null;
      } else if (body.category !== undefined && body.category !== null) {
        const defaultSubject = this.reference.requireCategoryDefaultSubject(body.category);
        patch.subjectId = defaultSubject.id;
        patch.category = defaultSubject.category;
      } else {
        this.reference.requireSubject(current.subjectId);
      }
      this.reference.requireLifeZone(body.lifeZoneId ?? current.lifeZoneId);
    }

    return this.courses.update(id, user.userId, patch);
  }

  async cloneVersion(
    user: SessionUser,
    courseId: string,
    clonedFromCourseId: string | null,
  ): Promise<CurriculumVersionRecord> {
    requireTutor(user);
    return this.courses.cloneVersion(courseId, user.userId, clonedFromCourseId);
  }

  async listVersions(user: SessionUser, courseId: string): Promise<CurriculumVersionRecord[]> {
    requireTutor(user);
    await this.courses.requireOwned(courseId, user.userId);
    return this.courses.listVersions(courseId);
  }

  /** Track F(AdminModule) 전용 전체 수업 목록 조회 */
  async listCoursesForAdmin(status?: CourseStatus): Promise<CourseRecord[]> {
    return this.courses.listAll(status);
  }

  /** Track F(AdminModule) 전용 수업 심사 승인/반려 */
  async adminReviewCourse(
    courseId: string,
    decision: "approve" | "reject",
    reason?: string,
  ): Promise<CourseRecord> {
    return this.courses.adminReview(courseId, decision, reason);
  }

  /** 공개 프로필의 교육 근거(published 수업의 설명·기대 결과). */
  async listTeachingEvidence(tutorId: string): Promise<TeachingEvidenceItem[]> {
    const tutorCourses = await this.courses.listByTutor(tutorId);
    return tutorCourses
      .filter((c) => c.status === "published")
      .map((c) => ({ sampleDescription: c.sampleDescription, expectedOutcome: c.expectedOutcome }));
  }

  /** 추천 모듈용 후보 조회: 공개 수업 + 원하는 시간과 가능 시간이 겹치는지. */
  async findCandidates(query: CandidateQuery): Promise<Candidate[]> {
    const excluded = new Set(query.excludeTutorIds ?? []);
    const { items } = await this.courses.listPublic({
      subjectId: query.subjectId,
      lifeZoneId: query.lifeZoneId,
      limit: 50,
    });
    const eligible = items.filter((course) => !excluded.has(course.tutorId));
    return Promise.all(
      eligible.map(async (course) => {
        if (!query.desiredWindows || query.desiredWindows.length === 0) {
          return { course, timeMatches: null };
        }
        let timeMatches = false;
        for (const w of query.desiredWindows) {
          if (await this.availability.hasAvailabilityOverlapping(course.tutorId, w)) {
            timeMatches = true;
            break;
          }
        }
        return { course, timeMatches };
      }),
    );
  }
}

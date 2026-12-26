import type {
  ClassFormat,
  CourseRecord,
  CourseStatus,
  CurriculumSource,
  CurriculumVersionRecord,
  UnitBreakdownItem,
} from "./course.types";

export type CourseCategory = "it" | "eng" | "biz" | "hum" | "design" | "lang" | "career";

export interface CreateCourseInput {
  subjectId?: string;
  category?: string | null;
  customTopic?: string | null;
  classFormat?: ClassFormat;
  lifeZoneId: string;
  targetAudience?: string | null;
  prerequisiteLevel?: string | null;
  learningGoal: string;
  unitBreakdown?: UnitBreakdownItem[];
  totalMinutes?: number | null;
  expectedOutcome?: string | null;
  sampleDescription?: string | null;
  capacity?: number | null;
  askingPrice: number;
  feeBps?: number | null;
  policyVersionId?: string | null;
  /**
   * 이 커리큘럼이 POST /tutor/courses/curriculum/draft 초안을 기반으로 등록되는지 표시.
   * 생략 시 "manual". 값은 호출자가 명시적으로 넘긴다.
   */
  curriculumSource?: CurriculumSource;
}

export type UpdateCourseInput = Partial<Omit<CreateCourseInput, "subjectId" | "lifeZoneId">> & {
  subjectId?: string;
  lifeZoneId?: string;
  status?: CourseStatus;
};

export interface ListPublicCoursesFilter {
  subjectId?: string;
  lifeZoneId?: string;
  cursor?: string;
  limit?: number;
  // W1 추가 (V4 검색·필터 동결)
  q?: string;
  category?: CourseCategory;
  classFormat?: "one_on_one" | "group";
  campusId?: string;
}

export interface PublicCoursePage {
  items: CourseRecord[];
  nextCursor: string | null;
}

export interface CoursesRepositoryPort {
  create(tutorId: string, input: CreateCourseInput): Promise<CourseRecord>;
  findById(id: string): Promise<CourseRecord | undefined>;
  requireOwned(id: string, tutorId: string): Promise<CourseRecord>;
  listPublic(filter: ListPublicCoursesFilter): Promise<PublicCoursePage>;
  listByTutor(tutorId: string): Promise<CourseRecord[]>;
  listAll(status?: CourseStatus): Promise<CourseRecord[]>;
  adminReview(id: string, decision: "approve" | "reject", reason?: string): Promise<CourseRecord>;
  update(id: string, tutorId: string, patch: UpdateCourseInput): Promise<CourseRecord>;
  cloneVersion(
    targetCourseId: string,
    tutorId: string,
    clonedFromCourseId: string | null,
  ): Promise<CurriculumVersionRecord>;
  listVersions(courseId: string): Promise<CurriculumVersionRecord[]>;
}

export const COURSES_REPOSITORY = Symbol("COURSES_REPOSITORY");

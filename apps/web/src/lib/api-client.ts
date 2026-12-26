/**
 * apps/api 호출용 정식 클라이언트 (A3 UX·프론트엔드).
 *
 * S04 회원·수업·탐색·기본추천·학습요청·대기신청 API를 모두 연결한다.
 * 세션 쿠키(credentials: "include")를 사용하며, 서버 상태 및 에러 코드를 사용자 친화적 메시지로 전달한다.
 */

import { apiEndpoint } from "./generated/api-operations";
import { ApiError, getApiBaseUrl, parseErrorBody, request } from "./api/http";
import type { UnitBreakdownItem } from "./api/chat";

export { ApiError, getApiBaseUrl, parseErrorBody, request } from "./api/http";

/** 워시 트레이딩 방어용 단말 식별자 헤더 키 (서버에서 해시 저장) */
export const DEVICE_ID_HEADER = "X-Device-Id" as const;

// ==========================================
// 1. 세션 & 인증
// ==========================================

export interface WhoAmI {
  userId: string;
  roles: Array<"learner" | "tutor" | "operator">;
  identityVerificationStatus: "self_reported" | "pending" | "verified" | "rejected";
  schoolAffiliation: {
    campusId: string | null;
    affiliationType: "enrolled" | "prep" | "none";
  };
}

export async function fetchWhoAmI(): Promise<WhoAmI | null> {
  try {
    const response = await fetch(`${getApiBaseUrl()}${apiEndpoint("GET /health/whoami").path}`, {
      credentials: "include",
      cache: "no-store",
    });
    if (response.status === 401) return null;
    if (!response.ok) {
      const { code, message } = await parseErrorBody(response);
      throw new ApiError(response.status, code, message);
    }
    return (await response.json()) as WhoAmI;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    return null;
  }
}

// ==========================================
// 2. 참조 데이터 (Subjects & Life Zones)
// ==========================================

export interface SubjectCategoryMeta {
  id: string;
  label: string;
}

export const SUBJECT_CATEGORIES: readonly SubjectCategoryMeta[] = [
  { id: "all", label: "전체" },
  { id: "it", label: "IT · 소프트웨어" },
  { id: "eng", label: "공학 · 자연과학" },
  { id: "biz", label: "경영 · 경제 · 상경" },
  { id: "hum", label: "인문 · 사회 · 법학" },
  { id: "design", label: "디자인 · 미디어" },
  { id: "lang", label: "어학 · 글로벌" },
  { id: "career", label: "취업 · 직무 실무" },
];

export interface SubjectRecord {
  id: string;
  name: string;
  category: string;
  categoryLabel?: string;
}

export interface LifeZoneRecord {
  id: string;
  name: string;
  campusAffiliations: string[];
}

export async function listSubjects(): Promise<SubjectRecord[]> {
  return request<SubjectRecord[]>(apiEndpoint("GET /subjects"));
}

export async function listLifeZones(): Promise<LifeZoneRecord[]> {
  return request<LifeZoneRecord[]>(apiEndpoint("GET /life-zones"));
}

// ==========================================
// 3. 수업 (Courses) & 커리큘럼 복제
// ==========================================

export type CourseStatus = "draft" | "pending_review" | "published" | "unpublished";
/** 커리큘럼 작성 출처(수동 작성 또는 AI 초안 기반). */
export type CurriculumSource = "manual" | "ai_generated";
export type ClassFormat = "one_on_one" | "group";

export type TutorTier = "standard" | "bronze" | "silver" | "gold";

export interface TutorTierPolicyItem {
  tier: TutorTier;
  label: string;
  stepDiscountBps: number;
  cumulativeDiscountBps: number;
  effectiveFeeBps: number;
  minCompletedCount: number;
  minAverageRating: number;
}

export const BASE_TUTOR_FEE_BPS = 1500;

export const TUTOR_TIER_POLICY: readonly TutorTierPolicyItem[] = [
  {
    tier: "standard",
    label: "일반",
    stepDiscountBps: 0,
    cumulativeDiscountBps: 0,
    effectiveFeeBps: 1500,
    minCompletedCount: 0,
    minAverageRating: 0,
  },
  {
    tier: "bronze",
    label: "브론즈",
    stepDiscountBps: 200,
    cumulativeDiscountBps: 200,
    effectiveFeeBps: 1300,
    minCompletedCount: 3,
    minAverageRating: 4.0,
  },
  {
    tier: "silver",
    label: "실버",
    stepDiscountBps: 300,
    cumulativeDiscountBps: 500,
    effectiveFeeBps: 1000,
    minCompletedCount: 10,
    minAverageRating: 4.3,
  },
  {
    tier: "gold",
    label: "골드",
    stepDiscountBps: 500,
    cumulativeDiscountBps: 1000,
    effectiveFeeBps: 500,
    minCompletedCount: 25,
    minAverageRating: 4.6,
  },
];

export interface CourseRecord {
  id: string;
  tutorId: string;
  subjectId: string;
  category?: string | null;
  customTopic?: string | null;
  classFormat?: ClassFormat;
  lifeZoneId: string;
  targetAudience: string | null;
  prerequisiteLevel: string | null;
  learningGoal: string;
  unitBreakdown: UnitBreakdownItem[];
  totalMinutes: number | null;
  expectedOutcome: string | null;
  sampleDescription: string | null;
  capacity: number | null;
  askingPrice: number; // KRW
  feeBps: number | null;
  policyVersionId: string | null;
  status: CourseStatus;
  curriculumSource: CurriculumSource;
  createdAt: string;
  updatedAt: string;
}

export interface CurriculumVersionRecord {
  id: string;
  courseId: string;
  version: number;
  contentSnapshot: Record<string, unknown>;
  clonedFromCourseId: string | null;
  createdBy: string;
  createdAt: string;
}

export interface ListCoursesParams {
  q?: string;
  category?: string;
  classFormat?: ClassFormat;
  campusId?: string;
  subject?: string;
  lifeZoneId?: string;
  cursor?: string;
}

export interface ListCoursesResponse {
  items: CourseRecord[];
  nextCursor: string | null;
}

export async function listCourses(params?: ListCoursesParams): Promise<ListCoursesResponse> {
  const query = new URLSearchParams();
  if (params?.q) query.set("q", params.q);
  if (params?.category) query.set("category", params.category);
  if (params?.classFormat) query.set("classFormat", params.classFormat);
  if (params?.campusId) query.set("campusId", params.campusId);
  if (params?.subject) query.set("subject", params.subject);
  if (params?.lifeZoneId) query.set("lifeZoneId", params.lifeZoneId);
  if (params?.cursor) query.set("cursor", params.cursor);
  const qStr = query.toString();
  return request<ListCoursesResponse>(apiEndpoint("GET /courses"), {}, qStr);
}

export async function getCourse(id: string): Promise<CourseRecord> {
  return request<CourseRecord>(apiEndpoint("GET /courses/{id}", { id }));
}

export async function listTutorCourses(): Promise<CourseRecord[]> {
  return request<CourseRecord[]>(apiEndpoint("GET /tutor/courses"));
}

export interface CreateCourseInput {
  subjectId?: string;
  category?: string;
  customTopic?: string | null;
  capacity?: number | null;
  classFormat?: ClassFormat;
  lifeZoneId: string;
  learningGoal: string;
  unitBreakdown?: UnitBreakdownItem[];
  askingPrice: number;
  totalMinutes?: number | null;
  sampleDescription?: string | null;
  expectedOutcome?: string | null;
  targetAudience?: string | null;
  prerequisiteLevel?: string | null;
  curriculumSource?: CurriculumSource;
}

export async function createCourse(data: CreateCourseInput, idempotencyKey?: string): Promise<CourseRecord> {
  const key = idempotencyKey ?? `course-create-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return request<CourseRecord>(apiEndpoint("POST /tutor/courses"), {
    headers: {
      "Idempotency-Key": key,
    },
    body: JSON.stringify(data),
  });
}

// ------------------------------------------------------------------
// AI 커리큘럼 초안 생성 (Pro 튜터 전용)
// 아무것도 저장하지 않는다 — 반환된 초안은 createCourse()로 그대로/수정 후 제출해야
// 실제 커리큘럼이 된다. generatorVersion은 `llm-agent-v3`(LLM) 또는 `rule-based-template-v2`(폴백)다.
// ------------------------------------------------------------------

export interface GenerateCurriculumDraftInput {
  topic: string;
  category?: string;
  subjectId?: string;
  sourceMaterial?: string;
  level?: string;
  sessionCount?: number;
}

export interface CurriculumDraftQuota {
  periodEnd: string;
  curriculumDraftUsed: number;
  curriculumDraftLimit: number;
}

export interface CurriculumDraftResult {
  learningGoal: string;
  unitBreakdown: UnitBreakdownItem[];
  expectedOutcome: string;
  totalMinutes: number;
  curriculumSource: "ai_generated";
  generatorVersion: string;
  topic: string;
  quota?: CurriculumDraftQuota;
}

export async function generateCurriculumDraft(
  data: GenerateCurriculumDraftInput,
): Promise<CurriculumDraftResult> {
  return request<CurriculumDraftResult>(apiEndpoint("POST /tutor/courses/curriculum/draft"), {
    body: JSON.stringify(data),
  });
}

export interface UpdateCourseInput {
  learningGoal?: string;
  unitBreakdown?: UnitBreakdownItem[];
  askingPrice?: number;
  status?: CourseStatus;
  subjectId?: string;
  category?: string;
  customTopic?: string | null;
  capacity?: number | null;
  classFormat?: ClassFormat;
  lifeZoneId?: string;
  sampleDescription?: string | null;
  expectedOutcome?: string | null;
  targetAudience?: string | null;
  prerequisiteLevel?: string | null;
}

export async function updateCourse(id: string, data: UpdateCourseInput): Promise<CourseRecord> {
  return request<CourseRecord>(apiEndpoint("PATCH /tutor/courses/{id}", { id }), {
    body: JSON.stringify(data),
  });
}

export async function cloneCourseVersion(
  courseId: string,
  clonedFromCourseId?: string | null,
): Promise<CurriculumVersionRecord> {
  return request<CurriculumVersionRecord>(apiEndpoint("POST /tutor/courses/{courseId}/versions", { courseId }), {
    body: JSON.stringify({ clonedFromCourseId: clonedFromCourseId ?? null }),
  });
}

export async function listCourseVersions(courseId: string): Promise<CurriculumVersionRecord[]> {
  return request<CurriculumVersionRecord[]>(apiEndpoint("GET /tutor/courses/{courseId}/versions", { courseId }));
}

// ==========================================
// 4. 교육자 프로필 & 검증 상태 (Tutor Profile)
// ==========================================

export interface VerificationBadge {
  type: string;
  status: string;
}

export interface ReviewSummaryInfo {
  reviewCount: number;
  averageRating: number | null;
}

export interface TeachingEvidence {
  sampleDescription: string | null;
  expectedOutcomes: string[];
  reviewSummary: ReviewSummaryInfo | string | null;
}

export function formatReviewSummary(
  summary: ReviewSummaryInfo | string | null | undefined,
): string {
  if (!summary) return "아직 후기가 없습니다";
  if (typeof summary === "string") return summary;
  if (summary.reviewCount <= 0) return "아직 후기가 없습니다";
  if (summary.averageRating !== null && Number.isFinite(summary.averageRating)) {
    return `★ ${summary.averageRating.toFixed(1)} (후기 ${summary.reviewCount}건)`;
  }
  return `후기 ${summary.reviewCount}건`;
}

export interface TutorPublicProfile {
  id: string;
  displayName: string;
  school: string | null;
  major: string | null;
  verificationBadges: VerificationBadge[];
  teachingEvidence: TeachingEvidence;
}

export async function getTutorPublicProfile(id: string): Promise<TutorPublicProfile> {
  return request<TutorPublicProfile>(apiEndpoint("GET /tutors/{id}", { id }));
}

export interface TutorBadgeSummary {
  id: string;
  displayName: string;
  verificationBadges: VerificationBadge[];
}

/** 여러 튜터의 인증 배지를 한 번에 조회한다 (IMP-01-R11, 최대 50명). */
export async function getTutorBadgeSummaries(ids: string[]): Promise<TutorBadgeSummary[]> {
  const unique = [...new Set(ids)].slice(0, 50);
  if (unique.length === 0) return [];
  const res = await request<{ items: TutorBadgeSummary[] }>(apiEndpoint("GET /tutors"), {}, `ids=${unique.map(encodeURIComponent).join(",")}`);
  return res.items;
}

export interface TutorCareerItem {
  label: string;
  verified?: boolean;
}

export interface UpsertTutorProfileInput {
  selfReportedSchool?: string;
  selfReportedMajor?: string;
  selfReportedCareer?: TutorCareerItem[];
}

export async function upsertTutorProfile(data: UpsertTutorProfileInput): Promise<unknown> {
  return request(apiEndpoint("POST /tutor/profile"), {
    body: JSON.stringify(data),
  });
}

// ==========================================
// 5. 교육자 가능 시간 (Availability)
// ==========================================

export interface TimeWindow {
  start: string; // ISO 8601 or HH:mm
  end: string;
  dayOfWeek?: number; // 0 (Sun) - 6 (Sat)
}

export async function getMyAvailability(): Promise<{ windows: TimeWindow[] }> {
  return request<{ windows: TimeWindow[] }>(apiEndpoint("GET /tutor/availability"));
}

export async function setMyAvailability(windows: TimeWindow[]): Promise<{ windows: TimeWindow[] }> {
  return request<{ windows: TimeWindow[] }>(apiEndpoint("PUT /tutor/availability"), {
    body: JSON.stringify({ windows }),
  });
}

export async function getTutorPublicAvailability(tutorId: string): Promise<{ tutorId: string; windows: TimeWindow[] }> {
  return request<{ tutorId: string; windows: TimeWindow[] }>(apiEndpoint("GET /tutors/{id}/availability", { id: tutorId }));
}

// ==========================================
// 6. 학습 요청 & 대기 신청 (Matching & Waitlist)
// ==========================================

export type LearningRequestStatus = "open" | "matched" | "waitlisted" | "expired" | "withdrawn";

export interface LearningRequestRecord {
  id: string;
  learnerId: string;
  goal: string;
  level: string | null;
  deadline: string | null;
  /** @deprecated 레거시 — 전환기 동안만 수용 */
  budgetRange: { min?: number; max?: number } | null;
  /** 총 지불 희망 금액(원). 1 이상 정수, 미입력 시 null */
  totalBudgetAmount?: number | null;
  desiredWindows: TimeWindow[];
  lifeZoneId: string;
  status: LearningRequestStatus;
  matchingFailureReason: string | null;
  operatorNote: string | null;
  createdAt: string;
}

export interface CreateLearningRequestInput {
  goal: string;
  level?: string | null;
  deadline?: string | null;
  /** @deprecated 레거시 — 전환기 동안만 수용 */
  budgetRange?: { min?: number; max?: number } | null;
  /** 총 지불 희망 금액(원). 1 이상 정수 */
  totalBudgetAmount?: number | null;
  desiredWindows?: TimeWindow[];
  lifeZoneId: string;
  purposeType?: "enrolled_prep" | "transfer_prep";
}

export async function createLearningRequest(data: CreateLearningRequestInput): Promise<LearningRequestRecord> {
  return request<LearningRequestRecord>(apiEndpoint("POST /learning-requests"), {
    body: JSON.stringify(data),
  });
}

export async function listMyLearningRequests(): Promise<LearningRequestRecord[]> {
  return request<LearningRequestRecord[]>(apiEndpoint("GET /learning-requests"));
}

export async function getLearningRequest(id: string): Promise<LearningRequestRecord> {
  return request<LearningRequestRecord>(apiEndpoint("GET /learning-requests/{id}", { id }));
}

export async function withdrawLearningRequest(id: string): Promise<LearningRequestRecord> {
  return request<LearningRequestRecord>(apiEndpoint("POST /learning-requests/{id}/withdraw", { id }), {
  });
}

export interface WaitlistEntryRecord {
  id: string;
  learningRequestId: string;
  learnerId: string;
  desiredWindows: TimeWindow[];
  alternativeTimeAccepted: boolean;
  notifyConsent: boolean;
  status: "open" | "notified" | "matched" | "expired" | "withdrawn";
  createdAt: string;
  isNew?: boolean;
}

export interface CreateWaitlistInput {
  desiredWindows?: TimeWindow[];
  alternativeTimeAccepted?: boolean;
  notifyConsent?: boolean;
}

export async function registerWaitlist(
  requestId: string,
  data: CreateWaitlistInput,
): Promise<WaitlistEntryRecord> {
  return request<WaitlistEntryRecord>(apiEndpoint("POST /learning-requests/{id}/waitlist", { id: requestId }), {
    body: JSON.stringify(data),
  });
}

export async function withdrawWaitlist(requestId: string, waitlistId: string): Promise<WaitlistEntryRecord> {
  return request<WaitlistEntryRecord>(apiEndpoint("POST /learning-requests/{id}/waitlist/{waitlistId}/withdraw", { id: requestId, waitlistId }), {
  });
}

// ==========================================
// 7. 기본 추천 & 조건 매칭 (Recommendation Query)
// ==========================================

export type ReasonCode =
  | "REASON_TIME_MATCH"
  | "REASON_LEVEL_ENTRY"
  | "REASON_GOAL_KEYWORD"
  | "REASON_LIFE_ZONE_NEAR"
  | "REASON_NEW_TUTOR";

export const REASON_CODE_LABELS: Record<ReasonCode, string> = {
  REASON_TIME_MATCH: "희망 시간대 일치",
  REASON_LEVEL_ENTRY: "비전공자 입문 맞춤",
  REASON_GOAL_KEYWORD: "목표 키워드 일치",
  REASON_LIFE_ZONE_NEAR: "인접 생활권 추천",
  REASON_NEW_TUTOR: "신규 등록 교육자",
};

export interface RecommendedCandidate {
  course: CourseRecord;
  reasonCodes: ReasonCode[];
  score: number;
}

export interface RecommendationQueryInput {
  goal?: string;
  subjectId?: string;
  lifeZoneId: string;
  level?: string;
  desiredWindows?: TimeWindow[];
}

export interface RecommendationResult {
  candidates: RecommendedCandidate[];
  totalEligible: number;
  failureReason?: string;
}

/**
 * 추천 조회 (IMP-06-R6).
 * 서버 응답이 유일한 추천 결과다. 실패하면 오류를 그대로 던지며, 클라이언트가 추천을 대신 계산하지 않는다.
 */
export async function queryRecommendations(input: RecommendationQueryInput): Promise<RecommendationResult> {
  return request<RecommendationResult>(apiEndpoint("POST /recommendations/query"), {
    body: JSON.stringify(input),
  });
}

// ==========================================
// 8. 도메인별 분리 API 모듈 통합 re-export (Auth · Chat · Bookings · Reviews · Admin)
// ==========================================

export * from "./api/auth";
export * from "./api/chat";
export * from "./api/bookings";
export * from "./api/reviews";
export * from "./api/admin";
export * from "./api/subscription";
export * from "./api/v5-types";

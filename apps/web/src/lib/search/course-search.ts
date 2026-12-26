import type { ClassFormat, ListCoursesParams, TutorBadgeSummary } from "../api-client";

export const COURSE_SEARCH_MAX_LENGTH = 100;
export const COURSE_SEARCH_MIN_AUTO_LENGTH = 2;
export const COURSE_SEARCH_DEBOUNCE_MS = 380;

export const VALID_SEARCH_CATEGORIES = [
  "it",
  "eng",
  "biz",
  "hum",
  "design",
  "lang",
  "career",
] as const;

export type SearchCategoryId = "all" | (typeof VALID_SEARCH_CATEGORIES)[number];

export interface CampusFilterOption {
  id: string;
  code: string;
  name: string;
  region: string;
  defaultLifeZoneName: string;
}

export const PNU_CAMPUS_OPTION: CampusFilterOption = {
  id: "00000000-0000-0000-0000-000000000001",
  code: "pnu",
  name: "부산대학교",
  region: "부산",
  defaultLifeZoneName: "부산대학교 정문~부산대역 생활권",
};

export const CAMPUS_FILTER_OPTIONS: readonly CampusFilterOption[] = [PNU_CAMPUS_OPTION];

export interface ClassFormatOption {
  id: "" | ClassFormat;
  label: string;
}

export const CLASS_FORMAT_OPTIONS: readonly ClassFormatOption[] = [
  { id: "", label: "전체 형식" },
  { id: "one_on_one", label: "1:1 개인" },
  { id: "group", label: "1:N 그룹" },
];

export const SEARCH_SUGGESTION_KEYWORDS: readonly string[] = [
  "공업수학",
  "자료구조",
  "회로이론",
  "경제학원론",
  "회계원리",
  "유기화학",
];

export const LIFE_ZONE_FALLBACK_LABEL = "생활권 미지정";
export const TUTOR_FALLBACK_DISPLAY_NAME = "프로필 준비 중 튜터";

export interface CourseSearchState {
  q: string;
  category: SearchCategoryId;
  classFormat: "" | ClassFormat;
  campusId: string;
  lifeZoneId: string;
  subject: string;
}

export const DEFAULT_COURSE_SEARCH_STATE: CourseSearchState = {
  q: "",
  category: "all",
  classFormat: "",
  campusId: "",
  lifeZoneId: "",
  subject: "",
};

interface SearchParamsLike {
  get(name: string): string | null;
}

export function isValidSearchCategory(value: string | null): value is Exclude<SearchCategoryId, "all"> {
  if (!value) return false;
  return (VALID_SEARCH_CATEGORIES as readonly string[]).includes(value);
}

export function isValidClassFormat(value: string | null): value is ClassFormat {
  return value === "one_on_one" || value === "group";
}

export function parseCourseSearchParams(params: SearchParamsLike): CourseSearchState {
  const rawQ = params.get("q") ?? "";
  const categoryParam = params.get("category");
  const classFormatParam = params.get("classFormat");
  const campusId = (params.get("campusId") ?? "").trim();
  const lifeZoneId = (params.get("lifeZoneId") ?? "").trim();
  const subject = (params.get("subject") ?? "").trim();

  return {
    q: rawQ.slice(0, COURSE_SEARCH_MAX_LENGTH),
    category: isValidSearchCategory(categoryParam) ? categoryParam : "all",
    classFormat: isValidClassFormat(classFormatParam) ? classFormatParam : "",
    campusId,
    lifeZoneId,
    subject,
  };
}

export function buildCourseSearchQueryString(state: CourseSearchState): string {
  const params = new URLSearchParams();
  const trimmedQ = state.q.trim().slice(0, COURSE_SEARCH_MAX_LENGTH);
  if (trimmedQ) params.set("q", trimmedQ);
  if (state.category !== "all") params.set("category", state.category);
  if (state.classFormat) params.set("classFormat", state.classFormat);
  if (state.campusId) params.set("campusId", state.campusId);
  if (state.lifeZoneId) params.set("lifeZoneId", state.lifeZoneId);
  if (state.subject) params.set("subject", state.subject);
  return params.toString();
}

export function toListCoursesParams(state: CourseSearchState, cursor?: string): ListCoursesParams {
  const trimmedQ = state.q.trim().slice(0, COURSE_SEARCH_MAX_LENGTH);
  return {
    q: trimmedQ || undefined,
    category: state.category !== "all" ? state.category : undefined,
    classFormat: state.classFormat || undefined,
    campusId: state.campusId || undefined,
    lifeZoneId: state.lifeZoneId || undefined,
    subject: state.subject || undefined,
    cursor,
  };
}

export function hasActiveCourseFilters(state: CourseSearchState): boolean {
  return Boolean(
    state.q.trim() ||
      state.category !== "all" ||
      state.classFormat ||
      state.campusId ||
      state.lifeZoneId ||
      state.subject,
  );
}

export function formatTutorDisplayName(summary?: TutorBadgeSummary): string {
  const name = summary?.displayName?.trim();
  return name ? name : TUTOR_FALLBACK_DISPLAY_NAME;
}

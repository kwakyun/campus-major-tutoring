/**
 * V5.1 검색 품질 정책 상수 (D-V51-2).
 * V5-B 트랙의 인메모리·PG 수업 검색 저장소가 동일하게 소비한다.
 */

/** 설명 낱개 1점 매칭만으로 과다 노출되지 않도록 최소 점수 임계값을 2로 동결한다. */
export const SEARCH_MIN_SCORE = 2 as const;

/** 모든 질의 토큰 중 최소 1개 이상이 매칭되어야 하는 핵심 과목·제목 필드. */
export const SEARCH_SUBJECT_FIELDS = ["title", "subjectName", "customTopic"] as const;
export type SearchSubjectField = (typeof SEARCH_SUBJECT_FIELDS)[number];

/** 최소 검색어 길이(글자 수). 1글자 질의는 자동검색·과다노출을 방지한다. */
export const SEARCH_MIN_QUERY_LENGTH = 2 as const;

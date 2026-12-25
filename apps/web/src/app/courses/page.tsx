"use client";

import { FormEvent, Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  listCourses,
  listSubjects,
  listLifeZones,
  SUBJECT_CATEGORIES,
  getTutorBadgeSummaries,
  type ClassFormat,
  type CourseRecord,
  type SubjectRecord,
  type LifeZoneRecord,
  type TutorBadgeSummary,
} from "../../lib/api-client";
import {
  buildCourseSearchQueryString,
  CAMPUS_FILTER_OPTIONS,
  CLASS_FORMAT_OPTIONS,
  COURSE_SEARCH_MAX_LENGTH,
  DEFAULT_COURSE_SEARCH_STATE,
  hasActiveCourseFilters,
  parseCourseSearchParams,
  PNU_CAMPUS_OPTION,
  SEARCH_SUGGESTION_KEYWORDS,
  toListCoursesParams,
  type CourseSearchState,
  type SearchCategoryId,
} from "../../lib/search/course-search";
import { CourseSearchCard } from "./_components/course-search-card";

function CoursesPageContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchParamsKey = searchParams.toString();

  const [appliedState, setAppliedState] = useState<CourseSearchState>(() =>
    parseCourseSearchParams(searchParams),
  );
  const [searchInput, setSearchInput] = useState<string>(
    () => parseCourseSearchParams(searchParams).q,
  );

  const [courses, setCourses] = useState<CourseRecord[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [subjects, setSubjects] = useState<SubjectRecord[]>([]);
  const [lifeZones, setLifeZones] = useState<LifeZoneRecord[]>([]);
  const [tutorSummaries, setTutorSummaries] = useState<Record<string, TutorBadgeSummary>>({});

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const requestSeqRef = useRef(0);
  const lastSyncedQueryRef = useRef<string>(searchParamsKey);

  // 브라우저 뒤로가기/앞으로가기 또는 외부 링크 쿼리 변경 동기화
  useEffect(() => {
    if (searchParamsKey === lastSyncedQueryRef.current) return;
    lastSyncedQueryRef.current = searchParamsKey;
    const parsed = parseCourseSearchParams(new URLSearchParams(searchParamsKey));
    setAppliedState(parsed);
    setSearchInput(parsed.q);
  }, [searchParamsKey]);

  const syncUrlAndApply = useCallback(
    (nextState: CourseSearchState) => {
      setAppliedState(nextState);
      const nextQuery = buildCourseSearchQueryString(nextState);
      lastSyncedQueryRef.current = nextQuery;
      const targetUrl = nextQuery ? `${pathname}?${nextQuery}` : pathname;
      router.replace(targetUrl, { scroll: false });
    },
    [pathname, router],
  );

  // 검색창 입력 시 짧은 디바운스 후 URL ?q= 동기화 및 서버 검색
  useEffect(() => {
    const trimmedInput = searchInput.trim().slice(0, COURSE_SEARCH_MAX_LENGTH);
    if (trimmedInput === appliedState.q.trim()) return;

    const timer = window.setTimeout(() => {
      syncUrlAndApply({
        ...appliedState,
        q: trimmedInput,
      });
    }, 280);

    return () => window.clearTimeout(timer);
  }, [searchInput, appliedState, syncUrlAndApply]);

  // 참조 데이터(과목·생활권)는 마운트 시 1회 로드
  useEffect(() => {
    let active = true;
    void Promise.all([listSubjects(), listLifeZones()])
      .then(([subs, zones]) => {
        if (!active) return;
        setSubjects(subs);
        setLifeZones(zones);
      })
      .catch(() => {
        // 참조 데이터 로드 실패 시에도 수업 검색 결과는 정상 표시한다.
      });
    return () => {
      active = false;
    };
  }, []);

  // 서버 검색·필터 호출 (클라이언트 부분문자열 필터링 없음)
  useEffect(() => {
    const reqId = ++requestSeqRef.current;
    setIsLoading(true);
    setErrorText(null);

    void listCourses(toListCoursesParams(appliedState))
      .then(async (res) => {
        if (reqId !== requestSeqRef.current) return;
        setCourses(res.items);
        setNextCursor(res.nextCursor);

        try {
          const summaries = await getTutorBadgeSummaries(res.items.map((c) => c.tutorId));
          if (reqId !== requestSeqRef.current) return;
          setTutorSummaries(Object.fromEntries(summaries.map((s) => [s.id, s])));
        } catch {
          if (reqId !== requestSeqRef.current) return;
          setTutorSummaries({});
        }
      })
      .catch((err) => {
        if (reqId !== requestSeqRef.current) return;
        setErrorText(err instanceof Error ? err.message : "수업 목록을 불러오지 못했습니다.");
      })
      .finally(() => {
        if (reqId === requestSeqRef.current) {
          setIsLoading(false);
        }
      });
  }, [appliedState]);

  async function handleLoadMore() {
    if (!nextCursor || isLoadingMore) return;
    setIsLoadingMore(true);
    try {
      const res = await listCourses(toListCoursesParams(appliedState, nextCursor));
      setCourses((prev) => [...prev, ...res.items]);
      setNextCursor(res.nextCursor);

      const missingTutorIds = res.items
        .map((c) => c.tutorId)
        .filter((id) => !tutorSummaries[id]);
      if (missingTutorIds.length > 0) {
        try {
          const summaries = await getTutorBadgeSummaries(missingTutorIds);
          setTutorSummaries((prev) => ({
            ...prev,
            ...Object.fromEntries(summaries.map((s) => [s.id, s])),
          }));
        } catch {
          // 배지 추가 조회 실패는 무시하고 기존 표시를 유지한다.
        }
      }
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : "추가 수업을 불러오지 못했습니다.");
    } finally {
      setIsLoadingMore(false);
    }
  }

  function handleSearchSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmed = searchInput.trim().slice(0, COURSE_SEARCH_MAX_LENGTH);
    setSearchInput(trimmed);
    syncUrlAndApply({
      ...appliedState,
      q: trimmed,
    });
  }

  function handleClearKeyword() {
    setSearchInput("");
    syncUrlAndApply({
      ...appliedState,
      q: "",
    });
  }

  function handleSuggestionClick(keyword: string) {
    setSearchInput(keyword);
    syncUrlAndApply({
      ...appliedState,
      q: keyword,
    });
  }

  function handleCategoryClick(categoryId: string) {
    const nextCategory = (categoryId === "all" ? "all" : categoryId) as SearchCategoryId;
    let nextSubject = appliedState.subject;
    if (nextCategory !== "all" && nextSubject) {
      const currentSub = subjects.find((s) => s.id === nextSubject);
      if (currentSub && currentSub.category !== nextCategory) {
        nextSubject = "";
      }
    }
    syncUrlAndApply({
      ...appliedState,
      category: nextCategory,
      subject: nextSubject,
    });
  }

  function handleClassFormatClick(formatId: "" | ClassFormat) {
    syncUrlAndApply({
      ...appliedState,
      classFormat: formatId,
    });
  }

  function handleCampusClick(campusId: string) {
    syncUrlAndApply({
      ...appliedState,
      campusId: appliedState.campusId === campusId ? "" : campusId,
    });
  }

  function handleLifeZoneClick(lifeZoneId: string) {
    syncUrlAndApply({
      ...appliedState,
      lifeZoneId: appliedState.lifeZoneId === lifeZoneId ? "" : lifeZoneId,
    });
  }

  function handleSubjectChange(subjectId: string) {
    syncUrlAndApply({
      ...appliedState,
      subject: subjectId,
    });
  }

  function handleResetFilters() {
    setSearchInput("");
    syncUrlAndApply(DEFAULT_COURSE_SEARCH_STATE);
  }

  function getSubject(id: string): SubjectRecord | undefined {
    return subjects.find((s) => s.id === id);
  }

  function getLifeZoneName(id: string): string | undefined {
    return lifeZones.find((z) => z.id === id)?.name;
  }

  const visibleSubjects =
    appliedState.category === "all"
      ? subjects
      : subjects.filter((sub) => sub.category === appliedState.category);

  const selectedSubjectName = appliedState.subject
    ? getSubject(appliedState.subject)?.name
    : undefined;

  const activeFiltersExist = hasActiveCourseFilters(appliedState);
  const primaryLifeZoneLabel =
    lifeZones[0]?.name ?? PNU_CAMPUS_OPTION.defaultLifeZoneName;

  const chipStyle = (active: boolean) => ({
    flexShrink: 0,
    display: "inline-flex",
    alignItems: "center",
    gap: "6px",
    padding: "8px 14px",
    borderRadius: "9999px",
    fontSize: "0.875rem",
    fontWeight: active ? 600 : 500,
    background: active ? "var(--brand, #1E5B45)" : "var(--surface, #FFFFFF)",
    color: active ? "#FFFFFF" : "var(--ink-2, #4B5058)",
    border: active
      ? "1px solid var(--brand, #1E5B45)"
      : "1px solid var(--line, #E5E3DB)",
    cursor: "pointer",
    transition: "background-color 180ms ease-out, color 180ms ease-out, border-color 180ms ease-out",
    whiteSpace: "nowrap" as const,
  });

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "24px",
        maxWidth: "1120px",
        margin: "0 auto",
        wordBreak: "keep-all",
      }}
    >
      {/* 헤더 영역 */}
      <section style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "8px",
          }}
        >
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              padding: "4px 12px",
              borderRadius: "9999px",
              background: "var(--brand-soft, #E6F0EA)",
              color: "var(--brand, #1E5B45)",
              fontSize: "0.8125rem",
              fontWeight: 600,
            }}
          >
            <span className="material-symbols-outlined" style={{ fontSize: "16px" }} aria-hidden="true">
              menu_book
            </span>
            <span>등록된 전공 수업 {courses.length}개</span>
          </div>

          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
              fontSize: "0.8125rem",
              color: "var(--ink-3, #6B7280)",
              fontWeight: 500,
            }}
          >
            <span className="material-symbols-outlined" style={{ fontSize: "16px" }} aria-hidden="true">
              location_on
            </span>
            <span>{primaryLifeZoneLabel}</span>
          </span>
        </div>

        <h1
          style={{
            fontSize: "clamp(1.75rem, 3.5vw, 2.5rem)",
            fontWeight: 700,
            lineHeight: 1.2,
            letterSpacing: "-0.02em",
            color: "var(--ink, #14161A)",
            margin: 0,
          }}
        >
          전공 수업 검색
        </h1>
        <p
          style={{
            fontSize: "0.9375rem",
            color: "var(--ink-2, #4B5058)",
            margin: 0,
            lineHeight: 1.6,
          }}
        >
          배우고 싶은 과목, 세부 주제, 툴 이름으로 바로 찾아보세요. 동의어와 영문 약어도 함께 검색됩니다.
        </p>
      </section>

      {/* 1순위: 키워드 검색창 */}
      <section aria-label="전공 수업 키워드 검색" style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
        <form
          onSubmit={handleSearchSubmit}
          role="search"
          style={{
            display: "flex",
            alignItems: "center",
            gap: "8px",
            width: "100%",
            padding: "8px 8px 8px 16px",
            background: "var(--surface, #FFFFFF)",
            border: "1px solid var(--line-strong, #C9C6BC)",
            borderRadius: "12px",
            boxShadow:
              "0 1px 2px rgba(20, 22, 26, 0.04), 0 8px 24px -16px rgba(20, 22, 26, 0.12)",
          }}
        >
          <span
            className="material-symbols-outlined"
            style={{ color: "var(--ink-3, #6B7280)", fontSize: "22px", flexShrink: 0 }}
            aria-hidden="true"
          >
            search
          </span>
          <input
            type="search"
            name="q"
            value={searchInput}
            maxLength={COURSE_SEARCH_MAX_LENGTH}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="과목·주제·툴 검색 (예: 자구, 피그마, 파이썬, 미시경제학)"
            aria-label="수업 키워드 검색"
            style={{
              flex: 1,
              minWidth: 0,
              border: "none",
              background: "transparent",
              fontSize: "1rem",
              lineHeight: 1.5,
              color: "var(--ink, #14161A)",
              outline: "none",
              padding: "6px 0",
            }}
          />
          {searchInput && (
            <button
              type="button"
              onClick={handleClearKeyword}
              aria-label="검색어 지우기"
              style={{
                border: "none",
                background: "var(--surface-subtle, #F3F2EC)",
                color: "var(--ink-2, #4B5058)",
                borderRadius: "9999px",
                width: "32px",
                height: "32px",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                flexShrink: 0,
              }}
            >
              <span className="material-symbols-outlined" style={{ fontSize: "18px" }}>
                close
              </span>
            </button>
          )}
          <button
            type="submit"
            style={{
              border: "none",
              background: "var(--brand, #1E5B45)",
              color: "#FFFFFF",
              borderRadius: "10px",
              padding: "10px 18px",
              fontSize: "0.9375rem",
              fontWeight: 600,
              cursor: "pointer",
              flexShrink: 0,
              whiteSpace: "nowrap",
            }}
          >
            검색
          </button>
        </form>

        {/* 추천 검색어 예시 칩 */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "8px",
            flexWrap: "wrap",
            fontSize: "0.8125rem",
            color: "var(--ink-3, #6B7280)",
          }}
        >
          <span style={{ fontWeight: 500 }}>예시 키워드:</span>
          {SEARCH_SUGGESTION_KEYWORDS.map((keyword) => (
            <button
              key={keyword}
              type="button"
              onClick={() => handleSuggestionClick(keyword)}
              style={{
                border: "1px solid var(--line, #E5E3DB)",
                background: "var(--surface-subtle, #F3F2EC)",
                color: "var(--ink-2, #4B5058)",
                borderRadius: "9999px",
                padding: "4px 12px",
                fontSize: "0.8125rem",
                fontWeight: 500,
                cursor: "pointer",
              }}
            >
              {keyword}
            </button>
          ))}
        </div>
      </section>

      {/* 필터 칩 영역: 7대 계열 · 수업 형식 · 캠퍼스/생활권 · 접힌 과목 선택 */}
      <section
        aria-label="수업 필터"
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "12px",
          padding: "16px",
          background: "var(--surface, #FFFFFF)",
          borderRadius: "16px",
          border: "1px solid var(--line, #E5E3DB)",
        }}
      >
        {/* 7대 계열 필터 칩 */}
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--ink-3, #6B7280)" }}>
            계열
          </span>
          <div
            style={{
              display: "flex",
              gap: "8px",
              overflowX: "auto",
              paddingBottom: "4px",
              WebkitOverflowScrolling: "touch",
            }}
          >
            {SUBJECT_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                aria-pressed={appliedState.category === cat.id}
                onClick={() => handleCategoryClick(cat.id)}
                style={chipStyle(appliedState.category === cat.id)}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        {/* 수업 형식 + 캠퍼스 / 생활권 칩 */}
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: "12px 20px",
            paddingTop: "12px",
            borderTop: "1px solid var(--line, #E5E3DB)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--ink-3, #6B7280)" }}>
              수업 형식
            </span>
            {CLASS_FORMAT_OPTIONS.map((option) => (
              <button
                key={option.id || "all-format"}
                type="button"
                aria-pressed={appliedState.classFormat === option.id}
                onClick={() => handleClassFormatClick(option.id)}
                style={chipStyle(appliedState.classFormat === option.id)}
              >
                {option.label}
              </button>
            ))}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--ink-3, #6B7280)" }}>
              캠퍼스 · 생활권
            </span>
            {CAMPUS_FILTER_OPTIONS.map((campus) => (
              <button
                key={campus.id}
                type="button"
                aria-pressed={appliedState.campusId === campus.id}
                onClick={() => handleCampusClick(campus.id)}
                style={chipStyle(appliedState.campusId === campus.id)}
              >
                <span className="material-symbols-outlined" style={{ fontSize: "16px" }} aria-hidden="true">
                  apartment
                </span>
                <span>{campus.name}</span>
              </button>
            ))}
            {lifeZones.map((zone) => (
              <button
                key={zone.id}
                type="button"
                aria-pressed={appliedState.lifeZoneId === zone.id}
                onClick={() => handleLifeZoneClick(zone.id)}
                style={chipStyle(appliedState.lifeZoneId === zone.id)}
              >
                <span className="material-symbols-outlined" style={{ fontSize: "16px" }} aria-hidden="true">
                  location_on
                </span>
                <span>{zone.name}</span>
              </button>
            ))}
          </div>
        </div>

        {/* 과목 드롭다운 격하 (기본 접힘) + 필터 초기화 */}
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "12px",
            paddingTop: "12px",
            borderTop: "1px solid var(--line, #E5E3DB)",
          }}
        >
          <details style={{ flex: "1 1 280px" }}>
            <summary
              style={{
                cursor: "pointer",
                fontSize: "0.875rem",
                fontWeight: 500,
                color: "var(--ink-2, #4B5058)",
                listStylePosition: "outside",
              }}
            >
              과목 선택(선택사항, 접힘)
              {selectedSubjectName ? ` — 선택됨: ${selectedSubjectName}` : ""}
            </summary>
            <div style={{ marginTop: "10px", display: "flex", flexDirection: "column", gap: "6px" }}>
              <label
                htmlFor="filter-subject"
                style={{ fontSize: "0.8125rem", fontWeight: 500, color: "var(--ink-3, #6B7280)" }}
              >
                세부 과목으로 좁히기
              </label>
              <select
                id="filter-subject"
                value={appliedState.subject}
                onChange={(e) => handleSubjectChange(e.target.value)}
                style={{
                  width: "100%",
                  maxWidth: "360px",
                  padding: "10px 12px",
                  fontSize: "1rem",
                  borderRadius: "12px",
                  border: "1px solid var(--line-strong, #C9C6BC)",
                  background: "var(--surface, #FFFFFF)",
                  color: "var(--ink, #14161A)",
                }}
              >
                <option value="">
                  {appliedState.category === "all"
                    ? "과목 전체"
                    : `${SUBJECT_CATEGORIES.find((c) => c.id === appliedState.category)?.label ?? "선택 계열"} 전체`}
                </option>
                {visibleSubjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {appliedState.category === "all" && sub.categoryLabel
                      ? `[${sub.categoryLabel}] ${sub.name}`
                      : sub.name}
                  </option>
                ))}
              </select>
            </div>
          </details>

          {activeFiltersExist && (
            <button
              type="button"
              onClick={handleResetFilters}
              style={{
                border: "1px solid var(--line-strong, #C9C6BC)",
                background: "var(--surface, #FFFFFF)",
                color: "var(--ink-2, #4B5058)",
                borderRadius: "12px",
                padding: "8px 14px",
                fontSize: "0.875rem",
                fontWeight: 500,
                cursor: "pointer",
              }}
            >
              필터 초기화
            </button>
          )}
        </div>
      </section>

      {/* 오류 안내 */}
      {errorText && (
        <div
          role="alert"
          style={{
            padding: "16px",
            borderRadius: "12px",
            background: "var(--danger-soft, #FEE2E2)",
            color: "var(--danger, #B91C1C)",
            border: "1px solid var(--danger, #B91C1C)",
            fontSize: "0.9375rem",
          }}
        >
          {errorText}
        </div>
      )}

      {/* 로딩 / 빈 결과 / 수업 목록 */}
      {isLoading ? (
        <div style={{ padding: "64px 0", textAlign: "center" }}>
          <div
            className="cmt-button__spinner"
            style={{ width: "32px", height: "32px", margin: "0 auto 16px auto", color: "var(--brand, #1E5B45)" }}
          />
          <p style={{ color: "var(--ink-2, #4B5058)", fontSize: "0.9375rem" }}>
            전공 수업을 불러오는 중입니다...
          </p>
        </div>
      ) : errorText ? null : courses.length === 0 ? (
        <section
          style={{
            padding: "64px 24px",
            textAlign: "center",
            background: "var(--surface, #FFFFFF)",
            borderRadius: "16px",
            border: "1px solid var(--line, #E5E3DB)",
            boxShadow:
              "0 1px 2px rgba(20, 22, 26, 0.04), 0 8px 24px -16px rgba(20, 22, 26, 0.12)",
          }}
        >
          <div
            aria-hidden="true"
            style={{
              width: "56px",
              height: "56px",
              borderRadius: "50%",
              background: "var(--surface-subtle, #F3F2EC)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              margin: "0 auto 16px auto",
              color: "var(--brand, #1E5B45)",
            }}
          >
            <span className="material-symbols-outlined" style={{ fontSize: "28px" }}>
              search_off
            </span>
          </div>
          <h2
            style={{
              fontSize: "1.25rem",
              fontWeight: 700,
              margin: "0 0 8px 0",
              color: "var(--ink, #14161A)",
            }}
          >
            조건에 맞는 수업이 없어요
          </h2>
          <p
            style={{
              color: "var(--ink-2, #4B5058)",
              fontSize: "0.9375rem",
              margin: "0 auto 24px auto",
              maxWidth: "460px",
              lineHeight: 1.6,
            }}
          >
            원하는 전공이나 주제가 아직 열리지 않았다면 학습 요청서를 남겨주세요. 조건에 맞는 튜터와 연결해 드립니다.
          </p>
          <div style={{ display: "flex", gap: "12px", justifyContent: "center", flexWrap: "wrap" }}>
            <Link
              href="/learning-requests/new"
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "12px 22px",
                borderRadius: "12px",
                background: "var(--brand, #1E5B45)",
                color: "#FFFFFF",
                fontSize: "0.9375rem",
                fontWeight: 600,
                textDecoration: "none",
              }}
            >
              학습 요청서 남기기
            </Link>
            {activeFiltersExist && (
              <button
                type="button"
                onClick={handleResetFilters}
                style={{
                  padding: "12px 20px",
                  borderRadius: "12px",
                  background: "var(--surface, #FFFFFF)",
                  color: "var(--ink, #14161A)",
                  border: "1px solid var(--line-strong, #C9C6BC)",
                  fontSize: "0.9375rem",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                필터 초기화
              </button>
            )}
          </div>
        </section>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          {courses.map((course) => (
            <CourseSearchCard
              key={course.id}
              course={course}
              subject={getSubject(course.subjectId)}
              lifeZoneName={getLifeZoneName(course.lifeZoneId)}
              tutorSummary={tutorSummaries[course.tutorId]}
            />
          ))}

          {nextCursor && (
            <div style={{ display: "flex", justifyContent: "center", paddingTop: "8px" }}>
              <button
                type="button"
                onClick={() => void handleLoadMore()}
                disabled={isLoadingMore}
                style={{
                  padding: "12px 24px",
                  borderRadius: "12px",
                  background: "var(--surface, #FFFFFF)",
                  color: "var(--ink, #14161A)",
                  border: "1px solid var(--line-strong, #C9C6BC)",
                  fontSize: "0.9375rem",
                  fontWeight: 600,
                  cursor: isLoadingMore ? "progress" : "pointer",
                }}
              >
                {isLoadingMore ? "불러오는 중..." : "수업 더 보기"}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function CoursesPage() {
  return (
    <Suspense
      fallback={
        <div style={{ padding: "48px 0", textAlign: "center", color: "var(--ink-2, #4B5058)" }}>
          전공 수업 목록을 불러오는 중입니다...
        </div>
      }
    >
      <CoursesPageContent />
    </Suspense>
  );
}

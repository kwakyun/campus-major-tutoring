"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@campus-major-tutoring/ui";
import {
  getTutorBadgeSummaries,
  listCourses,
  listLifeZones,
  listSubjects,
  SUBJECT_CATEGORIES,
  type TutorBadgeSummary,
} from "../lib/api-client";
import { VerificationBadges } from "../components/verification-badges";
import { FreelancerNotice } from "../components/freelancer-notice";

interface HomeClassCard {
  id: string;
  category: string;
  categoryLabel: string;
  subjectName: string;
  customTopic: string | null;
  capacity: number;
  classFormat: "one_on_one" | "group";
  title: string;
  tutorId: string;
  pricePerHour: number;
  durationMinutes: number;
  location: string;
  createdAt: string;
}

const HOW_IT_WORKS_STEPS = [
  {
    step: "01",
    icon: "search",
    title: "수업 탐색·요청",
    description:
      "전공 과목·주제·툴로 공개 수업을 찾거나, 원하는 학습 목표와 총 예산을 맞춤 학습 요청서로 남깁니다.",
  },
  {
    step: "02",
    icon: "forum",
    title: "채팅 협의·합의",
    description:
      "선배 튜터와 채팅에서 현재 수준, 수업 일정, 캠퍼스 인근 장소와 수강료를 조율하고 합의안을 확정합니다.",
  },
  {
    step: "03",
    icon: "verified_user",
    title: "예약·수업 완료",
    description:
      "에스크로 안전결제로 예약을 확정하고 수업을 진행합니다. 학습자 수수료는 0원입니다.",
  },
] as const;

export default function HomePage() {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [classes, setClasses] = useState<HomeClassCard[]>([]);
  const [tutorSummaries, setTutorSummaries] = useState<Record<string, TutorBadgeSummary>>({});
  const [isLoaded, setIsLoaded] = useState(false);

  // 홈 카드는 실제 공개 수업과 서버 인증 배지 데이터로만 채운다.
  useEffect(() => {
    let isMounted = true;
    async function load() {
      try {
        const [courses, subjects, zones] = await Promise.all([
          listCourses({}),
          listSubjects(),
          listLifeZones(),
        ]);
        const cards: HomeClassCard[] = courses.items.map((c) => {
          const subject = subjects.find((s) => s.id === c.subjectId);
          const resolvedCategory = c.category || subject?.category || "etc";
          const categoryLabel =
            subject?.categoryLabel ??
            SUBJECT_CATEGORIES.find((cat) => cat.id === resolvedCategory)?.label ??
            "기타";
          const effectiveCapacity = typeof c.capacity === "number" && c.capacity > 0 ? c.capacity : 1;
          const classFormat: "one_on_one" | "group" =
            c.classFormat === "group" || effectiveCapacity > 1 ? "group" : "one_on_one";
          return {
            id: c.id,
            category: resolvedCategory,
            categoryLabel,
            subjectName: subject?.name ?? "전공 튜터링",
            customTopic: c.customTopic?.trim() || null,
            capacity: effectiveCapacity,
            classFormat,
            title: c.learningGoal,
            tutorId: c.tutorId,
            pricePerHour: c.askingPrice,
            durationMinutes: c.totalMinutes ?? 60,
            location: zones.find((z) => z.id === c.lifeZoneId)?.name ?? "",
            createdAt: c.createdAt,
          };
        });
        if (!isMounted) return;
        setClasses(cards);
        const summaries = await getTutorBadgeSummaries(cards.map((c) => c.tutorId)).catch(() => []);
        if (isMounted) {
          setTutorSummaries(Object.fromEntries(summaries.map((t) => [t.id, t])));
        }
      } catch {
        if (isMounted) setClasses([]);
      } finally {
        if (isMounted) setIsLoaded(true);
      }
    }
    void load();
    return () => {
      isMounted = false;
    };
  }, []);

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    if (trimmed) {
      router.push(`/courses?q=${encodeURIComponent(trimmed)}`);
    } else {
      router.push("/courses");
    }
  }

  function handleKeywordClick(keyword: string) {
    router.push(`/courses?q=${encodeURIComponent(keyword)}`);
  }

  // 실제 공개 수업 데이터에서 빈도 상위 키워드만 추출 (데이터 없으면 빈 배열 → 숨김)
  const popularKeywords = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of classes) {
      const label = (item.customTopic || item.subjectName || "").trim();
      if (!label || label === "전공 튜터링") continue;
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ko"))
      .slice(0, 5)
      .map(([keyword]) => keyword);
  }, [classes]);

  // 실측 신뢰 스트립: 1 이상인 항목만 노출, 0이면 항목 숨김 (가짜 수치 금지)
  const trustMetrics = useMemo(() => {
    const registeredCoursesCount = classes.length;
    const verifiedTutorCount = Object.values(tutorSummaries).filter((tutor) =>
      (tutor.verificationBadges ?? []).some((b) => b.status === "verified"),
    ).length;
    const completedCoursesCount = 0; // 공개 완료 수업 집계 API 미제공 시 0 → 자동 숨김

    const candidates = [
      { id: "registered-courses", label: "등록된 공개 수업", value: registeredCoursesCount, unit: "개" },
      { id: "verified-tutors", label: "인증 완료 튜터", value: verifiedTutorCount, unit: "명" },
      { id: "completed-courses", label: "완료된 수업", value: completedCoursesCount, unit: "건" },
    ];
    return candidates.filter((metric) => metric.value > 0);
  }, [classes.length, tutorSummaries]);

  const featuredCourse = classes[0] ?? null;

  const recentClasses = useMemo(() => {
    const filtered =
      selectedCategory === "all"
        ? classes
        : classes.filter((c) => c.category === selectedCategory);
    return filtered.slice(0, 6);
  }, [classes, selectedCategory]);

  function getTutorDisplayName(tutorId: string): string {
    const name = tutorSummaries[tutorId]?.displayName?.trim();
    return name || "프로필 준비 중 튜터";
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "clamp(64px, 7vw, 88px)" }}>
      {/* v4 Editorial Minimal Hero Section */}
      <section
        aria-label="전공한시간 소개 및 수업 검색"
        className={`cmt-hero ${featuredCourse ? "cmt-hero--with-featured" : ""}`}
      >
        <div className="cmt-hero__main">
          <div className="cmt-hero-badge">
            <span className="material-symbols-outlined" style={{ fontSize: "15px" }} aria-hidden="true">
              location_on
            </span>
            <span>부산대학교 정문~부산대역 생활권 · 검증된 선배 튜터</span>
          </div>

          <h1 className="cmt-hero__title">
            같은 전공 선배에게 배우는
            <br />
            <span className="cmt-highlight">딱 필요한 한 시간</span>
          </h1>

          <p className="cmt-hero__subtitle">
            전공 과제·시험·프로젝트를 1:1 또는 소규모 그룹으로. 학습자 수수료 0원.
          </p>

          {/* 1순위 검색바 */}
          <form onSubmit={handleSearchSubmit} className="cmt-hero__search" role="search">
            <div className="cmt-hero__search-row">
              <span
                className="material-symbols-outlined"
                style={{ color: "var(--ink-3)", fontSize: "20px", flexShrink: 0 }}
                aria-hidden="true"
              >
                search
              </span>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="전공 과목·주제·툴로 검색 (예: 자료구조, 피그마, 회귀분석)"
                className="cmt-hero__search-input"
                aria-label="전공 과목, 주제, 툴로 수업 검색"
              />
              <button type="submit" className="cmt-hero__search-btn">
                수업 찾기
              </button>
            </div>
          </form>

          {/* 인기 키워드 칩: 실제 등록 데이터 상위만 노출, 없으면 숨김 */}
          {popularKeywords.length > 0 && (
            <div className="cmt-hero__chips" aria-label="등록된 수업 주요 키워드">
              <span style={{ fontSize: "0.8125rem", fontWeight: 500, color: "var(--ink-3)" }}>
                주요 키워드
              </span>
              {popularKeywords.map((keyword) => (
                <button
                  key={keyword}
                  type="button"
                  className="cmt-hero__chip"
                  onClick={() => handleKeywordClick(keyword)}
                >
                  #{keyword}
                </button>
              ))}
            </div>
          )}

          {/* 보조 액션 링크 */}
          <div className="cmt-hero__actions">
            <Link href="/learning-requests/new" className="cmt-hero__text-link">
              <span>맞춤 학습 요청서 쓰기</span>
              <span className="material-symbols-outlined" style={{ fontSize: "16px" }} aria-hidden="true">
                arrow_forward
              </span>
            </Link>
            <span style={{ color: "var(--line-strong)" }} aria-hidden="true">
              ·
            </span>
            <Link href="/tutor/courses/new" className="cmt-hero__text-link">
              <span>튜터로 등록하기</span>
              <span className="material-symbols-outlined" style={{ fontSize: "16px" }} aria-hidden="true">
                arrow_forward
              </span>
            </Link>
          </div>
        </div>

        {/* 우측 비주얼: 실제 공개 수업 카드 1장만 배치 (데이터 없으면 숨김) */}
        {featuredCourse && (
          <aside aria-label="등록된 공개 수업 미리보기">
            <Link href={`/courses/${featuredCourse.id}`} style={{ display: "block" }}>
              <article
                className="cmt-card cmt-card--interactive"
                style={{
                  padding: "24px",
                  background: "var(--bg)",
                  display: "flex",
                  flexDirection: "column",
                  gap: "16px",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "8px",
                    flexWrap: "wrap",
                  }}
                >
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "4px",
                      fontSize: "0.8125rem",
                      fontWeight: 500,
                      padding: "3px 10px",
                      borderRadius: "var(--radius-full)",
                      background: "var(--brand-soft)",
                      color: "var(--brand)",
                    }}
                  >
                    <span className="material-symbols-outlined" style={{ fontSize: "14px" }} aria-hidden="true">
                      menu_book
                    </span>
                    {featuredCourse.customTopic ?? featuredCourse.subjectName}
                  </span>
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "4px",
                      fontSize: "0.8125rem",
                      fontWeight: 500,
                      padding: "3px 10px",
                      borderRadius: "var(--radius-full)",
                      background: "var(--surface)",
                      color: "var(--ink-2)",
                      border: "1px solid var(--line)",
                    }}
                  >
                    <span className="material-symbols-outlined" style={{ fontSize: "14px" }} aria-hidden="true">
                      {featuredCourse.classFormat === "group" ? "groups" : "person"}
                    </span>
                    {featuredCourse.classFormat === "group"
                      ? `1:N 그룹 (최대 ${featuredCourse.capacity}명)`
                      : "1:1 수업"}
                  </span>
                </div>

                <div>
                  <div style={{ fontSize: "0.8125rem", fontWeight: 500, color: "var(--ink-3)", marginBottom: "6px" }}>
                    {featuredCourse.categoryLabel}
                  </div>
                  <h2
                    style={{
                      fontSize: "1.25rem",
                      fontWeight: 600,
                      lineHeight: 1.4,
                      color: "var(--ink)",
                      margin: 0,
                    }}
                  >
                    {featuredCourse.title}
                  </h2>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <span style={{ fontSize: "0.875rem", fontWeight: 500, color: "var(--ink-2)" }}>
                    {getTutorDisplayName(featuredCourse.tutorId)}
                  </span>
                  <VerificationBadges badges={tutorSummaries[featuredCourse.tutorId]?.verificationBadges} />
                </div>

                <div
                  style={{
                    paddingTop: "14px",
                    borderTop: "1px solid var(--line)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "12px",
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "12px", fontSize: "0.8125rem", color: "var(--ink-2)" }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                      <span className="material-symbols-outlined" style={{ fontSize: "15px", color: "var(--brand)" }} aria-hidden="true">
                        schedule
                      </span>
                      {featuredCourse.durationMinutes}분
                    </span>
                    {featuredCourse.location && (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                        <span className="material-symbols-outlined" style={{ fontSize: "15px", color: "var(--brand)" }} aria-hidden="true">
                          location_on
                        </span>
                        {featuredCourse.location}
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: "1.125rem", fontWeight: 700, color: "var(--accent)" }}>
                    {featuredCourse.pricePerHour.toLocaleString()}원
                  </div>
                </div>
              </article>
            </Link>
          </aside>
        )}
      </section>

      {/* 신뢰 스트립 — 실측 데이터가 1 이상인 항목만 노출, 0이면 항목/섹션 숨김 */}
      {trustMetrics.length > 0 && (
        <section aria-label="서비스 현황 지표" className="cmt-trust-strip">
          {trustMetrics.map((metric) => (
            <div key={metric.id} className="cmt-trust-strip__item">
              <span className="cmt-trust-strip__label">{metric.label}</span>
              <span className="cmt-trust-strip__value">
                {metric.value.toLocaleString()}
                <span style={{ fontSize: "0.9375rem", fontWeight: 500, color: "var(--ink-2)", marginLeft: "2px" }}>
                  {metric.unit}
                </span>
              </span>
            </div>
          ))}
        </section>
      )}

      {/* 최근 등록된 전공 수업 섹션 (최대 6개) */}
      <section aria-labelledby="recent-courses-heading" style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "12px",
          }}
        >
          <div>
            <h2 id="recent-courses-heading" className="cmt-section-title" style={{ margin: 0 }}>
              최근 등록된 전공 수업
            </h2>
            <p className="cmt-section-subtitle">
              부산대학교 정문~부산대역 생활권에 공개 등록된 수업입니다.
            </p>
          </div>
          <Link
            href="/courses"
            style={{
              fontSize: "0.875rem",
              fontWeight: 600,
              color: "var(--brand)",
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
            }}
          >
            전체 수업 보기
            <span className="material-symbols-outlined" style={{ fontSize: "18px" }} aria-hidden="true">
              chevron_right
            </span>
          </Link>
        </div>

        {/* 계열 필터 칩 */}
        <div
          role="group"
          aria-label="전공 계열 필터"
          className="scrollbar-none"
          style={{
            display: "flex",
            gap: "8px",
            overflowX: "auto",
            paddingBottom: "4px",
          }}
        >
          {SUBJECT_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              aria-pressed={selectedCategory === cat.id}
              onClick={() => setSelectedCategory(cat.id)}
              className={`category-chip ${selectedCategory === cat.id ? "category-chip--active" : ""}`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {/* 수업 카드 그리드 */}
        {recentClasses.length > 0 ? (
          <div className="cmt-grid-3">
            {recentClasses.map((item) => {
              const isGroup = item.classFormat === "group" || item.capacity > 1;
              return (
                <Link key={item.id} href={`/courses/${item.id}`} style={{ display: "block" }}>
                  <article
                    className="cmt-card cmt-card--interactive"
                    style={{
                      padding: "24px",
                      display: "flex",
                      flexDirection: "column",
                      gap: "16px",
                      height: "100%",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "flex-start",
                        justifyContent: "space-between",
                        gap: "8px",
                        flexWrap: "wrap",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                        <span
                          style={{
                            fontSize: "0.8125rem",
                            fontWeight: 500,
                            padding: "2px 10px",
                            borderRadius: "var(--radius-full)",
                            background: "var(--brand-soft)",
                            color: "var(--brand)",
                          }}
                        >
                          {item.customTopic ?? item.subjectName}
                        </span>
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "4px",
                            fontSize: "0.8125rem",
                            fontWeight: 500,
                            padding: "2px 10px",
                            borderRadius: "var(--radius-full)",
                            background: isGroup ? "var(--info-soft)" : "var(--surface-subtle)",
                            color: isGroup ? "var(--info)" : "var(--ink-2)",
                          }}
                        >
                          <span className="material-symbols-outlined" style={{ fontSize: "14px" }} aria-hidden="true">
                            {isGroup ? "groups" : "person"}
                          </span>
                          {isGroup ? `1:N 그룹 (최대 ${item.capacity}명)` : "1:1 수업"}
                        </span>
                      </div>
                    </div>

                    <div>
                      {item.customTopic && (
                        <div
                          style={{
                            fontSize: "0.8125rem",
                            fontWeight: 500,
                            color: "var(--ink-3)",
                            marginBottom: "4px",
                          }}
                        >
                          {item.categoryLabel} · {item.subjectName}
                        </div>
                      )}
                      <h3
                        style={{
                          fontSize: "1.125rem",
                          fontWeight: 600,
                          color: "var(--ink)",
                          lineHeight: 1.4,
                          marginBottom: "10px",
                        }}
                      >
                        {item.title}
                      </h3>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                        <span style={{ fontSize: "0.875rem", color: "var(--ink-2)", fontWeight: 500 }}>
                          {getTutorDisplayName(item.tutorId)}
                        </span>
                        <FreelancerNotice variant="badge" />
                        <VerificationBadges badges={tutorSummaries[item.tutorId]?.verificationBadges} />
                      </div>
                    </div>

                    <div
                      style={{
                        borderTop: "1px solid var(--line)",
                        paddingTop: "14px",
                        marginTop: "auto",
                        display: "flex",
                        alignItems: "flex-end",
                        justifyContent: "space-between",
                        gap: "12px",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: "4px",
                          fontSize: "0.8125rem",
                          color: "var(--ink-2)",
                          minWidth: 0,
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: "5px" }}>
                          <span className="material-symbols-outlined" style={{ fontSize: "15px", color: "var(--brand)" }} aria-hidden="true">
                            schedule
                          </span>
                          <span>{item.durationMinutes}분 수업</span>
                        </div>
                        {item.location && (
                          <div style={{ display: "flex", alignItems: "center", gap: "5px" }}>
                            <span className="material-symbols-outlined" style={{ fontSize: "15px", color: "var(--brand)" }} aria-hidden="true">
                              location_on
                            </span>
                            <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                              {item.location}
                            </span>
                          </div>
                        )}
                      </div>

                      <div style={{ textAlign: "right", flexShrink: 0 }}>
                        <span style={{ fontSize: "1.0625rem", fontWeight: 700, color: "var(--accent)" }}>
                          {item.pricePerHour.toLocaleString()}원
                        </span>
                        <span style={{ fontSize: "0.8125rem", color: "var(--ink-3)", marginLeft: "2px" }}>
                          /회
                        </span>
                      </div>
                    </div>
                  </article>
                </Link>
              );
            })}
          </div>
        ) : (
          <div className="cmt-empty-state">
            <div className="cmt-empty-state__icon" aria-hidden="true">
              <span className="material-symbols-outlined">menu_book</span>
            </div>
            <h3 className="cmt-empty-state__title">
              {isLoaded ? "선택한 조건에 등록된 수업이 아직 없어요" : "공개 수업을 불러오고 있어요"}
            </h3>
            <p className="cmt-empty-state__desc">
              원하는 전공 주제와 총 예산을 남기면 조건에 맞는 선배 튜터가 등록될 때 매칭을 도와드려요.
            </p>
            <div className="cmt-empty-state__actions">
              <Link href="/learning-requests/new">
                <Button variant="primary" size="md">
                  맞춤 학습 요청서 쓰기
                </Button>
              </Link>
              <Link href="/courses">
                <Button variant="secondary" size="md">
                  전체 수업 탐색
                </Button>
              </Link>
            </div>
          </div>
        )}
      </section>

      {/* 3단계 안내: 이렇게 진행돼요 */}
      <section aria-labelledby="how-it-works-heading">
        <div className="cmt-section-header" style={{ marginBottom: "24px" }}>
          <div>
            <h2 id="how-it-works-heading" className="cmt-section-title" style={{ margin: 0 }}>
              이렇게 진행돼요
            </h2>
            <p className="cmt-section-subtitle">
              수업 탐색부터 채팅 협의, 에스크로 안전결제까지 세 단계로 진행됩니다.
            </p>
          </div>
        </div>

        <div className="cmt-grid-3">
          {HOW_IT_WORKS_STEPS.map((item) => (
            <div
              key={item.step}
              className="cmt-card"
              style={{
                padding: "24px",
                display: "flex",
                flexDirection: "column",
                gap: "12px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    width: "36px",
                    height: "36px",
                    borderRadius: "10px",
                    background: "var(--brand-soft)",
                    color: "var(--brand)",
                  }}
                  aria-hidden="true"
                >
                  <span className="material-symbols-outlined" style={{ fontSize: "20px" }}>
                    {item.icon}
                  </span>
                </span>
                <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--ink-3)" }}>
                  STEP {item.step}
                </span>
              </div>
              <h3 style={{ fontSize: "1.125rem", fontWeight: 600, color: "var(--ink)", margin: 0 }}>
                {item.title}
              </h3>
              <p style={{ fontSize: "0.9375rem", color: "var(--ink-2)", lineHeight: 1.65, margin: 0 }}>
                {item.description}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 튜터 등록 CTA 배너 */}
      <section aria-label="선배 튜터 등록 안내" className="cmt-quick-match-banner">
        <div style={{ display: "flex", alignItems: "flex-start", gap: "16px", maxWidth: "640px" }}>
          <div
            style={{
              width: "44px",
              height: "44px",
              borderRadius: "12px",
              background: "var(--brand-soft)",
              color: "var(--brand)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
            aria-hidden="true"
          >
            <span className="material-symbols-outlined" style={{ fontSize: "24px" }}>
              school
            </span>
          </div>
          <div>
            <h2 style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--ink)", margin: "0 0 6px 0" }}>
              내 전공 경험을 후배와 나눠보세요
            </h2>
            <p style={{ fontSize: "0.9375rem", color: "var(--ink-2)", margin: 0, lineHeight: 1.65 }}>
              가능한 공강 시간대에 맞춰 1:1 또는 소규모 전공 수업을 개설할 수 있습니다.
              독립 프리랜서 튜터로 활동하며 에스크로 안전결제로 정산받습니다.
            </p>
          </div>
        </div>
        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
          <Link href="/tutor/courses/new">
            <Button variant="primary" size="md">
              튜터로 등록하기
            </Button>
          </Link>
          <Link href="/learning-requests/new">
            <Button variant="secondary" size="md">
              맞춤 학습 요청서 쓰기
            </Button>
          </Link>
        </div>
      </section>
    </div>
  );
}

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
  totalPrice: number;
  durationMinutes: number;
  location: string;
  createdAt: string;
}

const HERO_MAJOR_CHIPS = [
  "공업수학",
  "자료구조",
  "회로이론",
  "경제학원론",
  "회계원리",
  "유기화학",
] as const;

const CATEGORY_TILES = [
  { id: "it", label: "IT·SW", icon: "code", accent: true },
  { id: "eng", label: "공학·자연", icon: "science", accent: false },
  { id: "biz", label: "경영·경제", icon: "monitoring", accent: false },
  { id: "hum", label: "인문·사회", icon: "menu_book", accent: false },
  { id: "design", label: "디자인·미디어", icon: "palette", accent: false },
  { id: "lang", label: "어학·글로벌", icon: "translate", accent: false },
  { id: "career", label: "취업·실무", icon: "work_outline", accent: false },
] as const;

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
      "전공 튜터와 채팅에서 현재 수준, 수업 일정, 캠퍼스 인근 장소와 총 수업료를 조율하고 합의안을 확정합니다.",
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
        const cards: HomeClassCard[] = courses.items
          .map((c) => {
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
              totalPrice: c.askingPrice,
              durationMinutes: c.totalMinutes ?? 60,
              location: zones.find((z) => z.id === c.lifeZoneId)?.name ?? "",
              createdAt: c.createdAt,
            };
          })
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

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

  // 실측 신뢰 스트립: 1 이상인 항목만 노출, 0이면 항목 숨김 (가짜 수치 금지)
  const trustMetrics = useMemo(() => {
    const registeredCoursesCount = classes.length;
    const verifiedTutorCount = Object.values(tutorSummaries).filter((tutor) =>
      (tutor.verificationBadges ?? []).some((b) => b.status === "verified"),
    ).length;
    const completedCoursesCount = 0;

    const candidates = [
      { id: "registered-courses", label: "등록된 공개 수업", value: registeredCoursesCount, unit: "개" },
      { id: "verified-tutors", label: "인증 완료 튜터", value: verifiedTutorCount, unit: "명" },
      { id: "completed-courses", label: "완료된 수업", value: completedCoursesCount, unit: "건" },
    ];
    return candidates.filter((metric) => metric.value > 0);
  }, [classes.length, tutorSummaries]);

  const recentClasses = useMemo(() => {
    const filtered =
      selectedCategory === "all"
        ? classes
        : classes.filter((c) => c.category === selectedCategory);
    return [...filtered]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 6);
  }, [classes, selectedCategory]);

  function getTutorDisplayName(tutorId: string): string {
    const name = tutorSummaries[tutorId]?.displayName?.trim();
    return name || "프로필 준비 중 튜터";
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "clamp(56px, 6vw, 80px)" }}>
      {/* Calm v5 Hero Section — Variant C: Centered Single-Column Full-Width Ivory Panel */}
      <section aria-labelledby="hero-title" className="cmt-hero">
        <div className="cmt-hero__main">
          <div className="cmt-hero-badge">
            <span className="cmt-hero-badge__dot" aria-hidden="true" />
            <span>부산대학교 정문~부산대역 생활권 · 검증된 전공 튜터</span>
          </div>

          <h1 id="hero-title" className="cmt-hero__title">
            전공자에게 배우는
            <br />
            <span className="cmt-highlight">
              <span className="cmt-highlight__text">딱 필요한 시간</span>
              <span className="cmt-highlight__bar" aria-hidden="true" />
            </span>
          </h1>

          <p className="cmt-hero__subtitle">
            전공 과제·시험·프로젝트를 1:1 또는 소규모로. 학습자 수수료 0원.
          </p>

          {/* Centered Pill Search Bar */}
          <form onSubmit={handleSearchSubmit} className="cmt-hero__search" role="search">
            <div className="cmt-hero__search-row">
              <span
                className="material-symbols-outlined"
                style={{ color: "var(--text-muted)", fontSize: "20px", flexShrink: 0 }}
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
                aria-label="전공 과목 검색"
              />
              <button type="submit" className="cmt-hero__search-btn">
                찾기
              </button>
            </div>
          </form>

          {/* 6 Major Subject Chips */}
          <div className="cmt-hero__chips" role="group" aria-label="주요 과목 키워드">
            {HERO_MAJOR_CHIPS.map((keyword) => (
              <button
                key={keyword}
                type="button"
                className="cmt-hero__chip"
                onClick={() => handleKeywordClick(keyword)}
              >
                {keyword}
              </button>
            ))}
          </div>

          {/* Two Olive Text Links */}
          <div className="cmt-hero__actions">
            <Link href="/learning-requests/new" className="cmt-hero__text-link">
              <span>맞춤 학습 요청서 쓰기</span>
              <span className="material-symbols-outlined" style={{ fontSize: "18px" }} aria-hidden="true">
                chevron_right
              </span>
            </Link>
            <Link href="/tutor/courses/new" className="cmt-hero__text-link">
              <span>튜터로 등록하기</span>
              <span className="material-symbols-outlined" style={{ fontSize: "18px" }} aria-hidden="true">
                chevron_right
              </span>
            </Link>
          </div>
        </div>
      </section>

      {/* 신뢰 스트립 — 실측 데이터가 1 이상인 항목만 노출 */}
      {trustMetrics.length > 0 && (
        <section aria-label="서비스 현황 지표" className="cmt-trust-strip">
          {trustMetrics.map((metric) => (
            <div key={metric.id} className="cmt-trust-strip__item">
              <span className="cmt-trust-strip__label">{metric.label}</span>
              <span className="cmt-trust-strip__value cmt-tabular">
                {metric.value.toLocaleString()}
                <span style={{ fontSize: "0.9375rem", fontWeight: 500, color: "var(--text-muted)", marginLeft: "2px" }}>
                  {metric.unit}
                </span>
              </span>
            </div>
          ))}
        </section>
      )}

      {/* 7계열 탐색 섹션 */}
      <section aria-labelledby="category-heading" style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
        <div
          style={{
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "12px",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <span className="cmt-section-eyebrow">전공 영역 탐색</span>
            <h2 id="category-heading" className="cmt-section-title" style={{ margin: 0 }}>
              계열별 수업 찾기
            </h2>
          </div>
          <Link
            href="/courses"
            style={{
              fontSize: "0.875rem",
              fontWeight: 600,
              color: "var(--accent)",
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
              minHeight: "44px",
            }}
          >
            <span>전체 수업 보기</span>
            <span className="material-symbols-outlined" style={{ fontSize: "18px" }} aria-hidden="true">
              arrow_forward
            </span>
          </Link>
        </div>

        <div className="cmt-category-grid">
          {CATEGORY_TILES.map((tile) => (
            <Link
              key={tile.id}
              href={`/courses?category=${encodeURIComponent(tile.id)}`}
              className="cmt-category-tile"
            >
              <span
                className={`cmt-category-tile__icon ${tile.accent ? "cmt-category-tile__icon--accent" : ""}`}
                aria-hidden="true"
              >
                <span className="material-symbols-outlined" style={{ fontSize: "20px" }}>
                  {tile.icon}
                </span>
              </span>
              <span className="cmt-category-tile__label">{tile.label}</span>
            </Link>
          ))}
        </div>
      </section>

      {/* 최근 등록된 전공 수업 섹션 (createdAt desc 정렬, 최대 6개) */}
      <section aria-labelledby="recent-courses-heading" style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
        <div
          style={{
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "12px",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <span className="cmt-section-eyebrow">부산대 생활권 대면 튜터링</span>
            <h2 id="recent-courses-heading" className="cmt-section-title" style={{ margin: 0 }}>
              최근 등록된 전공 수업
            </h2>
          </div>
          <Link
            href="/courses"
            style={{
              fontSize: "0.875rem",
              fontWeight: 600,
              color: "var(--accent)",
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
              minHeight: "44px",
            }}
          >
            <span>수업 더 보기</span>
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
                      justifyContent: "space-between",
                      gap: "20px",
                      height: "100%",
                    }}
                  >
                    <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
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
                            fontSize: "0.8125rem",
                            fontWeight: 600,
                            padding: "4px 12px",
                            borderRadius: "var(--radius-full)",
                            background: "var(--brand-soft)",
                            color: "var(--ink)",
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
                            padding: "4px 12px",
                            borderRadius: "var(--radius-full)",
                            background: "var(--surface-subtle)",
                            border: "1px solid var(--line)",
                            color: "var(--text-muted)",
                          }}
                        >
                          {isGroup ? `1:N 그룹 (최대 ${item.capacity}명)` : "1:1"}
                        </span>
                      </div>

                      <h3
                        style={{
                          fontSize: "1.125rem",
                          fontWeight: 600,
                          color: "var(--ink)",
                          lineHeight: 1.4,
                          margin: 0,
                        }}
                      >
                        {item.title}
                      </h3>

                      <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                        <span style={{ fontSize: "0.875rem", color: "var(--text-main)", fontWeight: 600 }}>
                          {getTutorDisplayName(item.tutorId)}
                        </span>
                        <VerificationBadges badges={tutorSummaries[item.tutorId]?.verificationBadges} />
                        <FreelancerNotice variant="badge" />
                      </div>

                      {/* 2×2 정보 블록 */}
                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                          gap: "12px",
                          padding: "14px 16px",
                          borderRadius: "var(--radius-md)",
                          background: "var(--surface-subtle)",
                        }}
                      >
                        <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                          <span style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>수업 분량</span>
                          <span style={{ fontSize: "0.875rem", fontWeight: 600, color: "var(--ink)" }}>
                            총 {item.durationMinutes}분
                          </span>
                        </div>
                        <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                          <span style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>전공 계열</span>
                          <span
                            style={{
                              fontSize: "0.875rem",
                              fontWeight: 600,
                              color: "var(--ink)",
                              whiteSpace: "nowrap",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                            }}
                          >
                            {item.categoryLabel}
                          </span>
                        </div>
                        <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                          <span style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>수업 장소</span>
                          <span
                            style={{
                              fontSize: "0.875rem",
                              fontWeight: 600,
                              color: "var(--ink)",
                              whiteSpace: "nowrap",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                            }}
                          >
                            {item.location || "캠퍼스 인근"}
                          </span>
                        </div>
                        <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                          <span style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>수업 형태</span>
                          <span style={{ fontSize: "0.875rem", fontWeight: 600, color: "var(--ink)" }}>
                            {isGroup ? "1:N 소규모 그룹" : "1:1 오프라인 대면"}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div
                      style={{
                        borderTop: "1px solid var(--line)",
                        paddingTop: "14px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "12px",
                      }}
                    >
                      <span
                        className="cmt-tabular"
                        style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--ink)" }}
                      >
                        총 {item.totalPrice.toLocaleString()}원
                      </span>
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "4px",
                          minHeight: "40px",
                          padding: "8px 16px",
                          borderRadius: "var(--radius-full)",
                          background: "var(--ink)",
                          color: "#FFFFFF",
                          fontSize: "0.875rem",
                          fontWeight: 600,
                        }}
                      >
                        <span>상세 보기</span>
                        <span className="material-symbols-outlined" style={{ fontSize: "16px" }} aria-hidden="true">
                          arrow_forward
                        </span>
                      </span>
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
              {isLoaded ? "원하는 수업이 아직 없나요?" : "공개 수업을 불러오고 있어요"}
            </h3>
            <p className="cmt-empty-state__desc">
              원하는 전공 주제와 총 예산을 남기면 맞는 전공 튜터를 찾아드려요.
            </p>
            <div className="cmt-empty-state__actions">
              <Link href="/learning-requests/new">
                <Button variant="primary" size="md">
                  맞춤 학습 요청서 남기기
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

      {/* 원하는 수업이 없나요? 맞춤 요청서 배너 */}
      <section aria-labelledby="matching-cta-heading" className="cmt-quick-match-banner">
        <div style={{ display: "flex", flexDirection: "column", gap: "8px", maxWidth: "620px" }}>
          <h2 id="matching-cta-heading" className="cmt-section-title" style={{ margin: 0 }}>
            원하는 수업이 없나요?
          </h2>
          <p style={{ fontSize: "1rem", color: "var(--text-muted)", margin: 0, lineHeight: 1.65 }}>
            원하는 전공 주제와 총 예산을 남기면 맞는 전공 튜터를 찾아드려요.
          </p>
        </div>
        <Link href="/learning-requests/new">
          <Button variant="primary" size="lg">
            <span>맞춤 학습 요청서 남기기</span>
            <span className="material-symbols-outlined" style={{ fontSize: "18px" }} aria-hidden="true">
              arrow_forward
            </span>
          </Button>
        </Link>
      </section>

      {/* 3단계 안내: 이렇게 진행돼요 */}
      <section aria-labelledby="how-it-works-heading">
        <div className="cmt-section-header" style={{ marginBottom: "24px" }}>
          <div>
            <span className="cmt-section-eyebrow">이용 안내</span>
            <h2 id="how-it-works-heading" className="cmt-section-title" style={{ margin: "4px 0 0 0" }}>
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
                    width: "40px",
                    height: "40px",
                    borderRadius: "var(--radius-full)",
                    background: "var(--brand-soft)",
                    color: "var(--ink)",
                  }}
                  aria-hidden="true"
                >
                  <span className="material-symbols-outlined" style={{ fontSize: "20px" }}>
                    {item.icon}
                  </span>
                </span>
                <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--accent)" }}>
                  STEP {item.step}
                </span>
              </div>
              <h3 style={{ fontSize: "1.125rem", fontWeight: 600, color: "var(--ink)", margin: 0 }}>
                {item.title}
              </h3>
              <p style={{ fontSize: "0.9375rem", color: "var(--text-muted)", lineHeight: 1.65, margin: 0 }}>
                {item.description}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 튜터 등록 CTA 배너 */}
      <section aria-label="전공 튜터 등록 안내" className="cmt-quick-match-banner">
        <div style={{ display: "flex", alignItems: "flex-start", gap: "16px", maxWidth: "640px" }}>
          <div
            style={{
              width: "44px",
              height: "44px",
              borderRadius: "var(--radius-full)",
              background: "var(--ink)",
              color: "var(--brand-soft)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
            aria-hidden="true"
          >
            <span className="material-symbols-outlined" style={{ fontSize: "22px" }}>
              school
            </span>
          </div>
          <div>
            <h2 style={{ fontSize: "1.375rem", fontWeight: 700, color: "var(--ink)", margin: "0 0 6px 0" }}>
              내 전공 경험을 나눠보세요
            </h2>
            <p style={{ fontSize: "0.9375rem", color: "var(--text-muted)", margin: 0, lineHeight: 1.65 }}>
              가능한 공강 시간대에 맞춰 1:1 또는 소규모 전공 수업을 개설할 수 있습니다.
              독립 프리랜서 전공 튜터로 활동하며 에스크로 안전결제로 정산받습니다.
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

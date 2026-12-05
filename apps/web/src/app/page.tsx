"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, Card, CardBody, StatusBadge } from "@campus-major-tutoring/ui";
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
}

export default function HomePage() {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [classes, setClasses] = useState<HomeClassCard[]>([]);
  const [tutorSummaries, setTutorSummaries] = useState<Record<string, TutorBadgeSummary>>({});

  // 홈 카드는 실제 공개 수업으로 채운다 (IMP-01: 샘플 튜터·인증 표시 제거).
  useEffect(() => {
    let isMounted = true;
    async function load() {
      try {
        const [courses, subjects, zones] = await Promise.all([listCourses({}), listSubjects(), listLifeZones()]);
        const cards = courses.items.map((c) => {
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
          };
        });
        if (!isMounted) return;
        setClasses(cards);
        const summaries = await getTutorBadgeSummaries(cards.map((c) => c.tutorId)).catch(() => []);
        if (isMounted) setTutorSummaries(Object.fromEntries(summaries.map((t) => [t.id, t])));
      } catch {
        if (isMounted) setClasses([]);
      }
    }
    void load();
    return () => {
      isMounted = false;
    };
  }, []);

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (searchQuery.trim()) {
      router.push(`/courses?q=${encodeURIComponent(searchQuery.trim())}`);
    } else {
      router.push("/courses");
    }
  }

  const filteredClasses = (
    selectedCategory === "all"
      ? classes
      : classes.filter((c) => c.category === selectedCategory)
  ).slice(0, 6);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "48px" }}>
      {/* Stitch Editorial Hero Section */}
      <section
        style={{
          position: "relative",
          background: "var(--bg-ivory)",
          borderRadius: "var(--radius-xl)",
          padding: "48px 32px",
          overflow: "hidden",
          boxShadow: "var(--shadow-sm)",
          display: "flex",
          flexDirection: "column",
          gap: "28px",
        }}
      >
        {/* Soft Lime Graphic Glow */}
        <div
          style={{
            position: "absolute",
            top: "-40px",
            right: "-40px",
            width: "260px",
            height: "260px",
            borderRadius: "50%",
            background: "rgba(216, 238, 111, 0.4)",
            filter: "blur(60px)",
            pointerEvents: "none",
          }}
        />

        <div style={{ position: "relative", zIndex: 1, maxWidth: "680px" }}>
          <div style={{ marginBottom: "16px" }}>
            <div className="cmt-hero-badge">
              <span className="cmt-hero-badge__dot" />
              캠퍼스 1:1 전공 과외
            </div>
          </div>

          <h1
            style={{
              fontSize: "clamp(2rem, 5vw, 3rem)",
              fontWeight: 800,
              letterSpacing: "-0.03em",
              lineHeight: 1.22,
              color: "var(--charcoal-deep)",
              marginBottom: "16px",
            }}
          >
            내 전공 밖의 배움,
            <br />
            <span className="cmt-highlight">내 시간 안에서.</span>
          </h1>

          <p
            style={{
              fontSize: "1.05rem",
              lineHeight: 1.65,
              color: "var(--text-muted)",
              marginBottom: "28px",
              maxWidth: "540px",
            }}
          >
            혼자 해결하기 막막한 전공 과제, 프로젝트, 직무 실무 기초.
            <br />
            같은 생활권 검증된 선배와 1:1 단일 차시로 부담 없이 협의하고 배워보세요.
          </p>

          {/* Search Bar with Micro-Interaction */}
          <form onSubmit={handleSearchSubmit} style={{ maxWidth: "520px", marginBottom: "24px" }}>
            <div className="cmt-search-bar">
              <span
                className="material-symbols-outlined"
                style={{ color: "var(--charcoal-muted)", marginRight: "10px", fontSize: "22px" }}
              >
                search
              </span>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="무엇을 배우고 싶나요? (예: 파이썬, 피그마, 경영통계)"
                className="cmt-search-bar__input"
                aria-label="수업 검색"
              />
              <button
                type="submit"
                style={{
                  border: "none",
                  background: "var(--charcoal-deep)",
                  color: "var(--bg-cream)",
                  borderRadius: "var(--radius-full)",
                  padding: "8px 16px",
                  fontSize: "0.85rem",
                  fontWeight: 700,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: "4px",
                  transition: "all 0.2s",
                }}
              >
                검색
                <span className="material-symbols-outlined" style={{ fontSize: "16px" }}>
                  arrow_forward
                </span>
              </button>
            </div>
          </form>

          {/* Action Button Links */}
          <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", alignItems: "center" }}>
            <Link href="/courses">
              <Button variant="primary" size="md">
                <span>수업 찾기</span>
                <span className="material-symbols-outlined" style={{ fontSize: "18px" }}>
                  arrow_forward
                </span>
              </Button>
            </Link>
            <Link href="/recommendations">
              <Button variant="secondary" size="md">
                <span className="material-symbols-outlined" style={{ fontSize: "18px", color: "var(--primary-olive)" }}>
                  bolt
                </span>
                <span>AI·조건 맞춤 추천</span>
              </Button>
            </Link>
            <Link href="/tutor/courses/new">
              <Button variant="outline" size="md">
                <span>배워주기 (교육자 등록)</span>
              </Button>
            </Link>
          </div>
        </div>
      </section>

      {/* Popular Classes Section (Stitch Style) */}
      <section style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "12px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <span
              style={{
                width: "10px",
                height: "10px",
                borderRadius: "50%",
                background: "var(--electric-chartreuse)",
                boxShadow: "0 0 10px rgba(210, 248, 36, 0.9)",
              }}
            />
            <h2 className="cmt-section-title" style={{ margin: 0 }}>
              지금 인기있는 전공 수업
            </h2>
          </div>
          <Link
            href="/courses"
            style={{
              fontSize: "0.86rem",
              fontWeight: 700,
              color: "var(--charcoal-deep)",
              display: "flex",
              alignItems: "center",
              gap: "4px",
            }}
          >
            전체보기
            <span className="material-symbols-outlined" style={{ fontSize: "18px" }}>
              chevron_right
            </span>
          </Link>
        </div>

        {/* Category Chips Horizontal Scroll */}
        <div
          style={{
            display: "flex",
            gap: "8px",
            overflowX: "auto",
            paddingBottom: "6px",
          }}
        >
          {SUBJECT_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              className={`category-chip ${
                selectedCategory === cat.id ? "category-chip--active" : ""
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {/* Class Cards Grid */}
        <div className="cmt-grid-3">
          {filteredClasses.map((item) => (
            <Link key={item.id} href={`/courses/${item.id}`} style={{ display: "block" }}>
              <div
                className="cmt-card cmt-card--interactive"
                style={{ padding: "20px", display: "flex", flexDirection: "column", gap: "14px", height: "100%" }}
              >
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "8px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                    <span
                      style={{
                        fontSize: "0.74rem",
                        fontWeight: 700,
                        padding: "3px 10px",
                        borderRadius: "var(--radius-full)",
                        background: "var(--soft-lime)",
                        color: "var(--charcoal-deep)",
                      }}
                    >
                      {item.customTopic ?? item.subjectName}
                    </span>
                    <span
                      style={{
                        fontSize: "0.72rem",
                        fontWeight: 700,
                        padding: "3px 9px",
                        borderRadius: "var(--radius-full)",
                        background:
                          item.classFormat === "group" || item.capacity > 1
                            ? "var(--charcoal-deep)"
                            : "var(--bg-ivory)",
                        color:
                          item.classFormat === "group" || item.capacity > 1
                            ? "var(--electric-chartreuse)"
                            : "var(--charcoal-muted)",
                        border: "1px solid var(--border-subtle)",
                      }}
                    >
                      {item.classFormat === "group" || item.capacity > 1
                        ? `1:N 그룹 (최대 ${item.capacity}명)`
                        : "1:1 개인 과외"}
                    </span>
                  </div>
                  <div style={{ textAlign: "right", flexShrink: 0 }}>
                    <span style={{ fontSize: "1.05rem", fontWeight: 800, color: "var(--charcoal-deep)" }}>
                      {item.pricePerHour.toLocaleString()}원
                    </span>
                    <span style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginLeft: "2px" }}>
                      /시간
                    </span>
                  </div>
                </div>

                <div>
                  {item.customTopic && (
                    <div
                      style={{
                        fontSize: "0.76rem",
                        fontWeight: 600,
                        color: "var(--primary-olive)",
                        marginBottom: "4px",
                      }}
                    >
                      {item.categoryLabel} · {item.customTopic}
                    </div>
                  )}
                  <h3
                    style={{
                      fontSize: "1.05rem",
                      fontWeight: 800,
                      color: "var(--charcoal-deep)",
                      lineHeight: 1.35,
                      marginBottom: "6px",
                    }}
                  >
                    {item.title}
                  </h3>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    <span style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>
                      {tutorSummaries[item.tutorId]?.displayName ?? `교육자-${item.tutorId.slice(-4)}`}
                    </span>
                    <FreelancerNotice variant="badge" />
                    <VerificationBadges badges={tutorSummaries[item.tutorId]?.verificationBadges} />
                  </div>
                </div>

                {/* Micro Details Grid */}
                <div
                  style={{
                    background: "var(--bg-ivory)",
                    borderRadius: "var(--radius-md)",
                    padding: "10px 12px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "6px",
                    fontSize: "0.78rem",
                    color: "var(--charcoal-muted)",
                    marginTop: "auto",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                    <span className="material-symbols-outlined" style={{ fontSize: "15px", color: "var(--primary-olive)" }}>
                      schedule
                    </span>
                    <span>{item.durationMinutes}분 속성 과외</span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                    <span className="material-symbols-outlined" style={{ fontSize: "15px", color: "var(--primary-olive)" }}>
                      location_on
                    </span>
                    <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {item.location}
                    </span>
                  </div>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Dual Entry Section: 학생 학습 목적별 맞춤 진입 (SRC-01 규약 보존) */}
      <section>
        <div className="cmt-section-header" style={{ textAlign: "center", marginBottom: "24px" }}>
          <h2 className="cmt-section-title">학습 목적에 따른 맞춤 진입</h2>
          <p className="cmt-section-subtitle">
            재학 여부와 무관하게 모든 학생에게 열려 있습니다 (대학 재학 강제 없음, SRC-01)
          </p>
        </div>

        <div className="cmt-grid-2">
          <div
            className="cmt-card"
            style={{
              padding: "28px",
              background: "var(--bg-surface)",
              border: "1px solid var(--border-subtle)",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
            }}
          >
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "14px" }}>
                <StatusBadge label="전공 심화 · 과제 해결" tone="chartreuse" dot />
                <span style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>전공 과제 &amp; 시험 대비</span>
              </div>
              <h3 style={{ fontSize: "1.2rem", fontWeight: 800, marginBottom: "10px", color: "var(--charcoal-deep)" }}>
                &ldquo;이번 학기 프로젝트와 전공 심화 개념이 필요할 때&rdquo;
              </h3>
              <p style={{ color: "var(--text-muted)", fontSize: "0.9rem", lineHeight: 1.6, marginBottom: "24px" }}>
                같은 단과대나 인접 학과의 튜터에게 과제 방향성, 실습 환경 설정, 시험 핵심 개념 막힘을 1:1로 빠르게 해결받으세요.
              </p>
            </div>
            <div style={{ display: "flex", gap: "10px" }}>
              <Link href="/courses">
                <Button variant="primary" size="sm">
                  전공 수업 찾기
                </Button>
              </Link>
              <Link href="/learning-requests/new?purpose=enrolled_prep">
                <Button variant="outline" size="sm">
                  맞춤 학습 요청
                </Button>
              </Link>
            </div>
          </div>

          <div
            className="cmt-card"
            style={{
              padding: "28px",
              background: "var(--bg-surface)",
              border: "1px solid var(--border-subtle)",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
            }}
          >
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "14px" }}>
                <StatusBadge label="타전공 · 직무 기초 입문" tone="purple" dot />
                <span style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>기초 개념 &amp; 실무 로드맵</span>
              </div>
              <h3 style={{ fontSize: "1.2rem", fontWeight: 800, marginBottom: "10px", color: "var(--charcoal-deep)" }}>
                &ldquo;새로운 분야의 기초 개념과 실무 로드맵을 잡고 싶을 때&rdquo;
              </h3>
              <p style={{ color: "var(--text-muted)", fontSize: "0.9rem", lineHeight: 1.6, marginBottom: "24px" }}>
                복수전공·비전공 입문자도 선배 튜터와 함께 기초 선수 개념부터 프로젝트·포트폴리오·직무 실무까지 1:1 맞춤형으로 배워보세요.
              </p>
            </div>
            <div style={{ display: "flex", gap: "10px" }}>
              <Link href="/courses">
                <Button variant="primary" size="sm">
                  기초 입문 수업
                </Button>
              </Link>
              <Link href="/learning-requests/new?purpose=general_intro">
                <Button variant="outline" size="sm">
                  기초 맞춤 요청
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Quick Match Highlight Banner (Stitch) */}
      <section className="cmt-quick-match-banner">
        <div style={{ display: "flex", alignItems: "center", gap: "16px", zIndex: 1 }}>
          <div
            style={{
              width: "48px",
              height: "48px",
              borderRadius: "50%",
              background: "var(--electric-chartreuse)",
              color: "var(--charcoal-deep)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <span className="material-symbols-outlined" style={{ fontSize: "26px" }}>
              bolt
            </span>
          </div>
          <div>
            <h3 style={{ fontSize: "1.08rem", fontWeight: 800, color: "var(--bg-cream)", marginBottom: "2px" }}>
              원하는 전공 매칭이 급한가요?
            </h3>
            <p style={{ fontSize: "0.84rem", color: "rgba(251, 249, 244, 0.75)" }}>
              내 공강 시간과 목표에 맞는 최적의 튜터를 바로 추천해드려요.
            </p>
          </div>
        </div>
        <Link href="/recommendations" style={{ zIndex: 1 }}>
          <Button variant="primary" size="sm" style={{ background: "var(--electric-chartreuse)", color: "var(--charcoal-deep)" }}>
            <span>추천받기</span>
            <span className="material-symbols-outlined" style={{ fontSize: "16px" }}>
              arrow_forward
            </span>
          </Button>
        </Link>
      </section>
    </div>
  );
}

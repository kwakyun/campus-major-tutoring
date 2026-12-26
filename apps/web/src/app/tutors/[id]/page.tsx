"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  getTutorPublicProfile,
  listCourses,
  formatReviewSummary,
  type CourseRecord,
  type TutorPublicProfile,
} from "../../../lib/api-client";
import { VerificationBadges } from "../../../components/verification-badges";
import { Avatar } from "../../../components/avatar";
import { FreelancerNotice } from "../../../components/freelancer-notice";
import { SeasonBadgeChip } from "../../../components/season-badge-chip";
import { listTutorReviews, type ReviewRecord } from "../../../lib/api/reviews";
import {
  getCurrentSeason,
  getTutorSeasonBadges,
  type SeasonBadgeItem,
  type SeasonSummary,
} from "../../../lib/api/badge-claim";

/**
 * 전공 튜터 공개 프로필.
 * - 인증·후기·수업·시즌 활동 배지 정보는 서버가 돌려준 실측 값만 표시한다.
 * - 수업 신뢰 지표(평점·후기·수업 현황)와 시즌 활동 등급(배지)을 별도 블록으로 분리 표기한다.
 */
export default function TutorPublicProfilePage() {
  const params = useParams();
  const router = useRouter();
  const tutorId = typeof params?.id === "string" ? params.id : "";

  const [profile, setProfile] = useState<TutorPublicProfile | null>(null);
  const [courses, setCourses] = useState<CourseRecord[]>([]);
  const [reviews, setReviews] = useState<ReviewRecord[]>([]);
  const [season, setSeason] = useState<SeasonSummary | null>(null);
  const [seasonBadges, setSeasonBadges] = useState<SeasonBadgeItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    if (!tutorId) return;
    let isMounted = true;
    async function load() {
      setIsLoading(true);
      setErrorText(null);
      try {
        const [p, list, tutorReviews, currentSeason, badgeList] = await Promise.all([
          getTutorPublicProfile(tutorId),
          listCourses({}),
          listTutorReviews(tutorId).catch(() => [] as ReviewRecord[]),
          getCurrentSeason().catch(() => null),
          getTutorSeasonBadges(tutorId).catch(() => ({ items: [] as SeasonBadgeItem[] })),
        ]);
        if (!isMounted) return;
        setProfile(p);
        setReviews(Array.isArray(tutorReviews) ? tutorReviews : []);
        setSeason(currentSeason);
        setSeasonBadges(Array.isArray(badgeList?.items) ? badgeList.items : []);
        setCourses(
          Array.isArray(list?.items) ? list.items.filter((c) => c.tutorId === tutorId) : [],
        );
      } catch (err) {
        if (!isMounted) return;
        setErrorText(err instanceof Error ? err.message : "전공 튜터 정보를 불러오지 못했습니다.");
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }
    void load();
    return () => {
      isMounted = false;
    };
  }, [tutorId]);

  const displayName = profile?.displayName ?? "전공 튜터";
  const affiliation = [profile?.school, profile?.major].filter(Boolean).join(" · ");
  const evidence = profile?.teachingEvidence;
  const isSeasonActive = season?.activationStatus === "active";

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "24px",
        paddingBottom: "100px",
        wordBreak: "keep-all",
        maxWidth: "100%",
        overflowX: "clip",
        boxSizing: "border-box",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
        <button
          type="button"
          onClick={() => router.back()}
          style={{
            border: "1px solid var(--line)",
            background: "var(--surface)",
            color: "var(--ink)",
            width: "44px",
            height: "44px",
            borderRadius: "var(--radius-full)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
            flexShrink: 0,
          }}
          aria-label="뒤로 가기"
        >
          <span className="material-symbols-outlined" style={{ fontSize: "20px" }} aria-hidden="true">
            arrow_back
          </span>
        </button>
        <span style={{ fontSize: "0.9375rem", fontWeight: 600, color: "var(--ink)" }}>
          전공 튜터 프로필
        </span>
      </div>

      {errorText && (
        <div
          role="alert"
          style={{
            padding: "12px 16px",
            borderRadius: "var(--radius-md)",
            background: "var(--danger-soft)",
            color: "var(--danger)",
            fontSize: "0.875rem",
            fontWeight: 500,
          }}
        >
          {errorText}
        </div>
      )}

      {/* 기본 프로필 카드 */}
      <section
        style={{
          background: "var(--surface)",
          border: "1px solid var(--line)",
          borderRadius: "var(--radius-card)",
          padding: "28px 20px",
          textAlign: "center",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: "12px",
          boxShadow: "var(--shadow-card)",
        }}
      >
        <Avatar name={displayName} role="tutor" size="xl" />
        <h1
          style={{
            fontSize: "1.625rem",
            fontWeight: 700,
            color: "var(--ink)",
            margin: 0,
            lineHeight: 1.25,
            letterSpacing: "-0.02em",
            wordBreak: "keep-all",
          }}
        >
          {isLoading ? "불러오는 중…" : displayName}
        </h1>
        <FreelancerNotice variant="badge" />
        {affiliation && (
          <p style={{ fontSize: "0.9375rem", color: "var(--ink-2)", margin: 0 }}>
            {affiliation}{" "}
            <span style={{ fontSize: "0.8125rem", color: "var(--ink-3)" }}>(본인 기재)</span>
          </p>
        )}
        <VerificationBadges badges={profile?.verificationBadges} size="md" />
      </section>

      {/* 신뢰 지표 블록 — 시즌 활동 등급과 완전히 분리 표기 (D-V51-4 / AC-E5) */}
      <section
        data-testid="tutor-trust-metrics"
        aria-label="수업 신뢰 지표"
        style={{
          background: "var(--surface)",
          border: "1px solid var(--line)",
          borderRadius: "var(--radius-card)",
          padding: "20px",
          display: "flex",
          flexDirection: "column",
          gap: "14px",
          boxShadow: "var(--shadow-card)",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
          <h2 style={{ fontSize: "1.0625rem", fontWeight: 700, color: "var(--ink)", margin: 0 }}>
            수업 신뢰 지표
          </h2>
          <p style={{ margin: 0, fontSize: "0.8125rem", color: "var(--ink-3)", lineHeight: 1.5 }}>
            실제 수강생 후기와 공개 수업 기준 정보입니다.
          </p>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
            gap: "12px",
          }}
        >
          <div
            style={{
              padding: "14px 16px",
              borderRadius: "var(--radius-md)",
              background: "var(--surface-subtle)",
              border: "1px solid var(--line)",
              display: "flex",
              flexDirection: "column",
              gap: "4px",
            }}
          >
            <span style={{ fontSize: "0.8125rem", fontWeight: 500, color: "var(--ink-3)" }}>
              수강생 평점 · 후기
            </span>
            <span
              style={{
                fontSize: "0.9375rem",
                fontWeight: 600,
                color: "var(--ink)",
                fontFeatureSettings: '"tnum"',
              }}
            >
              {formatReviewSummary(evidence?.reviewSummary)}
            </span>
          </div>

          <div
            style={{
              padding: "14px 16px",
              borderRadius: "var(--radius-md)",
              background: "var(--surface-subtle)",
              border: "1px solid var(--line)",
              display: "flex",
              flexDirection: "column",
              gap: "4px",
            }}
          >
            <span style={{ fontSize: "0.8125rem", fontWeight: 500, color: "var(--ink-3)" }}>
              공개 중인 수업
            </span>
            <span
              style={{
                fontSize: "0.9375rem",
                fontWeight: 600,
                color: "var(--ink)",
                fontFeatureSettings: '"tnum"',
              }}
            >
              {courses.length > 0 ? `${courses.length}건` : "등록된 수업 없음"}
            </span>
          </div>
        </div>
      </section>

      {/* 시즌 활동 등급 블록 — 활성 시즌에만 표시, 신뢰 지표와 별도 블록 분리 */}
      {isSeasonActive && (
        <section
          data-testid="tutor-season-activity"
          aria-label="시즌 활동 등급"
          style={{
            background: "var(--surface)",
            border: "1px solid var(--line)",
            borderRadius: "var(--radius-card)",
            padding: "20px",
            display: "flex",
            flexDirection: "column",
            gap: "12px",
            boxShadow: "var(--shadow-card)",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
            <h2 style={{ fontSize: "1.0625rem", fontWeight: 700, color: "var(--ink)", margin: 0 }}>
              시즌 활동 등급
            </h2>
            <p style={{ margin: 0, fontSize: "0.8125rem", color: "var(--ink-3)", lineHeight: 1.5 }}>
              이번 시즌 활동량 기준 상대 순위이며, 평점·수업 신뢰 지표와는 별도로 집계됩니다.
            </p>
          </div>
          <div>
            <SeasonBadgeChip season={season} badges={seasonBadges} />
          </div>
        </section>
      )}

      {evidence && (evidence.sampleDescription || evidence.expectedOutcomes.length > 0) && (
        <section style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <h2 style={{ fontSize: "1.125rem", fontWeight: 700, color: "var(--ink)", margin: 0 }}>
            수업 방식과 기대 결과
          </h2>
          <div
            className="cmt-card"
            style={{
              padding: "20px",
              background: "var(--surface)",
              border: "1px solid var(--line)",
              borderRadius: "var(--radius-card)",
              display: "flex",
              flexDirection: "column",
              gap: "10px",
            }}
          >
            {evidence.sampleDescription && (
              <p style={{ margin: 0, fontSize: "0.9375rem", lineHeight: 1.65, color: "var(--ink)" }}>
                {evidence.sampleDescription}
              </p>
            )}
            {evidence.expectedOutcomes.length > 0 && (
              <ul
                style={{
                  margin: 0,
                  paddingLeft: "18px",
                  fontSize: "0.875rem",
                  color: "var(--ink-2)",
                  lineHeight: 1.6,
                }}
              >
                {evidence.expectedOutcomes.map((o) => (
                  <li key={o}>{o}</li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}

      <section style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        <h2 style={{ fontSize: "1.125rem", fontWeight: 700, color: "var(--ink)", margin: 0 }}>
          개설된 수업 ({courses.length})
        </h2>
        {courses.length === 0 && !isLoading && (
          <p style={{ margin: 0, fontSize: "0.875rem", color: "var(--ink-2)" }}>
            현재 공개된 수업이 없습니다.
          </p>
        )}
        {courses.map((course) => (
          <Link key={course.id} href={`/courses/${course.id}`} style={{ display: "block" }}>
            <div
              className="cmt-card cmt-card--interactive"
              style={{
                padding: "18px 20px",
                background: "var(--surface)",
                border: "1px solid var(--line)",
                borderRadius: "var(--radius-card)",
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "12px",
              }}
            >
              <div style={{ minWidth: 0, flex: "1 1 180px", display: "flex", flexDirection: "column", gap: "6px" }}>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "6px" }}>
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      padding: "2px 10px",
                      borderRadius: "var(--radius-full)",
                      background: "var(--surface-subtle)",
                      border: "1px solid var(--line)",
                      fontSize: "0.75rem",
                      fontWeight: 600,
                      color: "var(--ink-2)",
                    }}
                  >
                    {course.classFormat === "group" ? "소규모 그룹" : "1:1 수업"}
                  </span>
                  {course.totalMinutes && (
                    <span style={{ fontSize: "0.8125rem", color: "var(--ink-3)", fontWeight: 500 }}>
                      총 {course.totalMinutes}분
                    </span>
                  )}
                </div>
                <div style={{ fontSize: "1rem", fontWeight: 600, color: "var(--ink)", lineHeight: 1.45 }}>
                  {course.learningGoal}
                </div>
              </div>
              <div
                style={{
                  fontSize: "1rem",
                  fontWeight: 700,
                  color: "var(--ink)",
                  whiteSpace: "nowrap",
                  fontFeatureSettings: '"tnum"',
                }}
              >
                총 {course.askingPrice.toLocaleString()}원
              </div>
            </div>
          </Link>
        ))}
      </section>

      <section style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "8px",
          }}
        >
          <h2 style={{ fontSize: "1.125rem", fontWeight: 700, color: "var(--ink)", margin: 0 }}>
            수강생 후기 ({reviews.length})
          </h2>
          {reviews.length > 0 && (
            <span
              style={{
                fontSize: "0.875rem",
                fontWeight: 600,
                color: "var(--accent)",
                fontFeatureSettings: '"tnum"',
              }}
            >
              평균 ★ {(reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1)}
            </span>
          )}
        </div>
        {reviews.length === 0 ? (
          <p style={{ margin: 0, fontSize: "0.875rem", color: "var(--ink-2)" }}>
            아직 등록된 수강생 후기가 없습니다.
          </p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            {reviews.map((r) => {
              const safeRating = Math.max(0, Math.min(5, Math.round(Number(r.rating) || 0)));
              const safeTags = Array.isArray(r.tags) ? r.tags : [];
              return (
                <div
                  key={r.id}
                  className="cmt-card"
                  style={{
                    padding: "16px 20px",
                    background: "var(--surface)",
                    border: "1px solid var(--line)",
                    borderRadius: "var(--radius-card)",
                    display: "flex",
                    flexDirection: "column",
                    gap: "8px",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "8px",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                      <strong style={{ fontSize: "0.875rem", fontWeight: 600, color: "var(--ink)" }}>
                        {r.learnerDisplayName}
                      </strong>
                      <span style={{ fontSize: "0.875rem", fontWeight: 500, color: "var(--accent)" }}>
                        {"★".repeat(safeRating)}
                        {"☆".repeat(5 - safeRating)}
                      </span>
                    </div>
                    <span style={{ fontSize: "0.8125rem", fontWeight: 500, color: "var(--ink-3)" }}>
                      {new Date(r.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  {safeTags.length > 0 && (
                    <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                      {safeTags.map((tag) => (
                        <span
                          key={tag}
                          style={{
                            fontSize: "0.8125rem",
                            fontWeight: 500,
                            padding: "2px 10px",
                            borderRadius: "var(--radius-full)",
                            background: "var(--surface-subtle)",
                            border: "1px solid var(--line)",
                            color: "var(--ink-2)",
                          }}
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}
                  {r.comment && (
                    <p style={{ margin: 0, fontSize: "0.9375rem", color: "var(--ink)", lineHeight: 1.65 }}>
                      {r.comment}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

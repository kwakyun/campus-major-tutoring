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
 * 교육자 공개 프로필.
 * IMP-01: 인증·후기·경력·시즌 활동 배지 정보는 서버가 돌려준 값만 표시한다.
 */
export default function EducatorProfilePage() {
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
        // IMP-01-R8: 공개(published) 수업 중 이 튜터의 수업만 보여준다.
        setCourses(Array.isArray(list?.items) ? list.items.filter((c) => c.tutorId === tutorId) : []);
      } catch (err) {
        if (!isMounted) return;
        setErrorText(err instanceof Error ? err.message : "교육자 정보를 불러오지 못했습니다.");
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }
    void load();
    return () => {
      isMounted = false;
    };
  }, [tutorId]);

  const displayName = profile?.displayName ?? "교육자";
  const affiliation = [profile?.school, profile?.major].filter(Boolean).join(" · ");
  const evidence = profile?.teachingEvidence;

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "28px",
        paddingBottom: "96px",
        wordBreak: "keep-all",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
        <button
          type="button"
          onClick={() => router.back()}
          style={{
            border: "1px solid var(--line)",
            background: "var(--surface-subtle)",
            color: "var(--ink)",
            width: "40px",
            height: "40px",
            borderRadius: "var(--radius-full)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
          }}
          aria-label="뒤로 가기"
        >
          <span className="material-symbols-outlined" style={{ fontSize: "20px" }} aria-hidden="true">
            arrow_back
          </span>
        </button>
        <span style={{ fontSize: "0.9375rem", fontWeight: 600, color: "var(--ink)" }}>
          교육자 프로필
        </span>
      </div>

      {errorText && (
        <div
          role="alert"
          style={{
            padding: "12px 16px",
            borderRadius: "var(--radius-control)",
            background: "var(--danger-soft)",
            color: "var(--danger)",
            fontSize: "0.875rem",
            fontWeight: 500,
          }}
        >
          {errorText}
        </div>
      )}

      <section
        style={{
          background: "var(--surface)",
          border: "1px solid var(--line)",
          borderRadius: "var(--radius-card)",
          padding: "32px 24px",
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
        <SeasonBadgeChip season={season} badges={seasonBadges} />
        <p style={{ margin: 0, fontSize: "0.875rem", color: "var(--ink-2)", fontWeight: 500 }}>
          {formatReviewSummary(evidence?.reviewSummary)}
        </p>
      </section>

      {evidence && (evidence.sampleDescription || evidence.expectedOutcomes.length > 0) && (
        <section style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <h2 style={{ fontSize: "1.125rem", fontWeight: 700, color: "var(--ink)", margin: 0 }}>
            수업 방식과 기대 결과
          </h2>
          <div
            className="cmt-card"
            style={{
              padding: "20px 24px",
              background: "var(--surface)",
              display: "flex",
              flexDirection: "column",
              gap: "10px",
            }}
          >
            {evidence.sampleDescription && (
              <p style={{ margin: 0, fontSize: "0.9375rem", lineHeight: 1.7, color: "var(--ink)" }}>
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
                display: "flex",
                justifyContent: "space-between",
                gap: "12px",
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: "1rem", fontWeight: 600, color: "var(--ink)" }}>
                  {course.learningGoal}
                </div>
                <div style={{ fontSize: "0.8125rem", color: "var(--ink-3)", marginTop: "4px", fontWeight: 500 }}>
                  {course.totalMinutes}분 수업
                </div>
              </div>
              <div
                style={{
                  fontSize: "1rem",
                  fontWeight: 600,
                  color: "var(--ink)",
                  whiteSpace: "nowrap",
                }}
              >
                {course.askingPrice.toLocaleString()}원
              </div>
            </div>
          </Link>
        ))}
      </section>

      <section style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
          <h2 style={{ fontSize: "1.125rem", fontWeight: 700, color: "var(--ink)", margin: 0 }}>
            수강생 후기 ({reviews.length})
          </h2>
          {reviews.length > 0 && (
            <span style={{ fontSize: "0.875rem", fontWeight: 600, color: "var(--brand)" }}>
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
                    display: "flex",
                    flexDirection: "column",
                    gap: "8px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <strong style={{ fontSize: "0.875rem", fontWeight: 600, color: "var(--ink)" }}>
                        {r.learnerDisplayName}
                      </strong>
                      <span style={{ fontSize: "0.875rem", fontWeight: 500, color: "var(--brand)" }}>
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
                    <p style={{ margin: 0, fontSize: "0.9375rem", color: "var(--ink)", lineHeight: 1.6 }}>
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

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  getCourse,
  getTutorPublicProfile,
  getTutorPublicAvailability,
  listSubjects,
  listLifeZones,
  formatReviewSummary,
  SUBJECT_CATEGORIES,
  type CourseRecord,
  type TutorPublicProfile,
  type TimeWindow,
  type SubjectRecord,
  type LifeZoneRecord,
  ApiError,
} from "../../../lib/api-client";
import { listCourseReviews, type ReviewRecord } from "../../../lib/api/reviews";
import {
  getCurrentSeason,
  getTutorSeasonBadges,
  type SeasonBadgeItem,
  type SeasonSummary,
} from "../../../lib/api/badge-claim";
import { VerificationBadges } from "../../../components/verification-badges";
import { SeasonBadgeChip } from "../../../components/season-badge-chip";
import { Avatar } from "../../../components/avatar";
import { FreelancerNotice } from "../../../components/freelancer-notice";
import { useOptionalAuth } from "../../../components/auth-provider";
import { createConversation, createProposal } from "../../../lib/api/chat";
import { eventTracker } from "../../../lib/event-tracker";
import { Button } from "@campus-major-tutoring/ui";

const DAY_LABELS = ["일", "월", "화", "수", "목", "금", "토"];

function formatAvailabilitySummary(windows: TimeWindow[]): string {
  if (!windows || windows.length === 0) {
    return "채팅으로 일정 협의";
  }
  const dayNames = new Set<string>();
  let firstRange = "";
  for (const w of windows) {
    const startDate = new Date(w.start);
    const endDate = new Date(w.end);
    const dayIdx =
      typeof w.dayOfWeek === "number" && w.dayOfWeek >= 0 && w.dayOfWeek <= 6
        ? w.dayOfWeek
        : Number.isFinite(startDate.getTime())
          ? startDate.getDay()
          : null;
    if (dayIdx !== null) {
      dayNames.add(DAY_LABELS[dayIdx]);
    }
    if (!firstRange && Number.isFinite(startDate.getTime()) && Number.isFinite(endDate.getTime())) {
      const startHm = startDate.toLocaleTimeString("ko-KR", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      });
      const endHm = endDate.toLocaleTimeString("ko-KR", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      });
      firstRange = `${startHm}~${endHm}`;
    }
  }
  const joinedDays = [...dayNames].join("·");
  if (joinedDays && firstRange) return `${joinedDays} ${firstRange}`;
  if (joinedDays) return `${joinedDays} 가능`;
  return "채팅으로 일정 협의";
}

export default function CourseDetailPage() {
  const params = useParams();
  const router = useRouter();
  const courseId = typeof params?.id === "string" ? params.id : "";
  const { user } = useOptionalAuth();

  const [course, setCourse] = useState<CourseRecord | null>(null);
  const [tutorProfile, setTutorProfile] = useState<TutorPublicProfile | null>(null);
  const [availability, setAvailability] = useState<TimeWindow[]>([]);
  const [subjects, setSubjects] = useState<SubjectRecord[]>([]);
  const [lifeZones, setLifeZones] = useState<LifeZoneRecord[]>([]);
  const [reviews, setReviews] = useState<ReviewRecord[]>([]);
  const [currentSeason, setCurrentSeason] = useState<SeasonSummary | null>(null);
  const [seasonBadges, setSeasonBadges] = useState<SeasonBadgeItem[]>([]);

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isStartingInquiry, setIsStartingInquiry] = useState<boolean>(false);

  // Price Suggestion Modal
  const [isPriceModalOpen, setIsPriceModalOpen] = useState(false);
  const [suggestedPriceInput, setSuggestedPriceInput] = useState<string>("");
  const [isSubmittingProposal, setIsSubmittingProposal] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);

  useEffect(() => {
    if (!courseId) return;

    async function fetchAll() {
      setIsLoading(true);
      setErrorText(null);
      try {
        const [c, subs, zones] = await Promise.all([
          getCourse(courseId),
          listSubjects().catch(() => [] as SubjectRecord[]),
          listLifeZones().catch(() => [] as LifeZoneRecord[]),
        ]);

        setCourse(c);
        setSubjects(subs);
        setLifeZones(zones);
        setSuggestedPriceInput(
          typeof c.askingPrice === "number" && c.askingPrice > 0 ? String(c.askingPrice) : "",
        );

        eventTracker.track("course_detail_view", {
          courseId: c.id,
          tutorId: c.tutorId,
        });

        // Load Tutor Public Profile, Availability, Course Reviews & Season Badges
        const [profile, avail, courseReviews, season, badgeList] = await Promise.all([
          getTutorPublicProfile(c.tutorId).catch(() => null),
          getTutorPublicAvailability(c.tutorId).catch(() => ({ tutorId: c.tutorId, windows: [] })),
          listCourseReviews(c.id).catch(() => [] as ReviewRecord[]),
          getCurrentSeason().catch(() => null),
          getTutorSeasonBadges(c.tutorId).catch(() => ({ items: [] as SeasonBadgeItem[] })),
        ]);

        setTutorProfile(profile);
        setAvailability(avail.windows ?? []);
        setReviews(Array.isArray(courseReviews) ? courseReviews : []);
        setCurrentSeason(season);
        setSeasonBadges(Array.isArray(badgeList.items) ? badgeList.items : []);
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) {
          setErrorText("수업을 찾을 수 없거나 현재 비공개 상태입니다.");
        } else {
          setErrorText(err instanceof Error ? err.message : "수업 정보를 불러오는 중 오류가 발생했습니다.");
        }
      } finally {
        setIsLoading(false);
      }
    }

    void fetchAll();
  }, [courseId]);

  const isSelfCourse = Boolean(user && course && user.userId === course.tutorId);
  const isLearnerCapable = Boolean(user?.roles.includes("learner"));

  function redirectToLogin() {
    router.push(`/login?next=${encodeURIComponent(`/courses/${courseId}`)}`);
  }

  async function handleStartInquiry() {
    if (!course) return;
    if (!user) {
      redirectToLogin();
      return;
    }
    if (isSelfCourse) {
      setActionError("본인이 개설한 수업에는 1:1 문의를 시작할 수 없습니다.");
      return;
    }
    if (!isLearnerCapable) {
      setActionError("학생(학습자) 계정으로 로그인한 경우에만 1:1 문의를 시작할 수 있습니다.");
      return;
    }

    setActionError(null);
    setIsStartingInquiry(true);
    try {
      eventTracker.track("inquiry_started", {
        courseId: course.id,
        tutorId: course.tutorId,
      });
      const conv = await createConversation(course.id);
      router.push(`/chat/${conv.id}`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        redirectToLogin();
        return;
      }
      setActionError(err instanceof Error ? err.message : "협의방을 생성하지 못했습니다.");
    } finally {
      setIsStartingInquiry(false);
    }
  }

  async function handleSubmitProposal() {
    if (!course) return;
    if (!user) {
      setIsPriceModalOpen(false);
      redirectToLogin();
      return;
    }
    if (isSelfCourse) {
      setActionError("본인이 개설한 수업에는 가격 제안을 보낼 수 없습니다.");
      return;
    }
    if (!isLearnerCapable) {
      setActionError("학생(학습자) 계정으로 로그인한 경우에만 가격을 제안할 수 있습니다.");
      return;
    }
    const parsedPrice = Number(suggestedPriceInput);
    if (!suggestedPriceInput.trim() || !Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      setActionError("1원 이상의 총 수업료를 입력해주세요.");
      return;
    }

    setActionError(null);
    setIsSubmittingProposal(true);
    try {
      const conv = await createConversation(course.id);
      const start = new Date(Date.now() + 24 * 60 * 60 * 1000);
      start.setHours(19, 0, 0, 0);
      const durationMinutes = course.totalMinutes && course.totalMinutes > 0 ? course.totalMinutes : 60;
      const end = new Date(start.getTime() + durationMinutes * 60 * 1000);
      const zoneName = lifeZones.find((z) => z.id === course.lifeZoneId)?.name ?? "캠퍼스 인근 / 온라인 협의";

      await createProposal(conv.id, {
        scheduledStart: start.toISOString(),
        scheduledEnd: end.toISOString(),
        totalMinutes: durationMinutes,
        location: zoneName,
        agreedPriceAmount: Math.round(parsedPrice),
        learningGoal: course.learningGoal,
      });
      setIsPriceModalOpen(false);
      router.push(`/chat/${conv.id}`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setIsPriceModalOpen(false);
        redirectToLogin();
        return;
      }
      setActionError(err instanceof Error ? err.message : "가격 제안을 전송하지 못했습니다.");
    } finally {
      setIsSubmittingProposal(false);
    }
  }

  if (isLoading) {
    return (
      <div style={{ padding: "60px 0", textAlign: "center" }}>
        <p style={{ color: "var(--text-muted)", fontSize: "1rem" }}>수업 상세 정보를 불러오는 중입니다...</p>
      </div>
    );
  }

  if (errorText || !course) {
    return (
      <div style={{ padding: "60px 0", textAlign: "center" }}>
        <h2 style={{ fontSize: "1.25rem", fontWeight: 700, marginBottom: "8px", color: "var(--ink)" }}>
          수업 정보를 불러올 수 없습니다
        </h2>
        <p style={{ color: "var(--text-muted)", marginBottom: "20px" }}>{errorText}</p>
        <Link href="/courses">
          <Button variant="primary">수업 목록으로 돌아가기</Button>
        </Link>
      </div>
    );
  }

  const tutorName = tutorProfile?.displayName?.trim() || "프로필 준비 중 튜터";
  const tutorSchool = tutorProfile?.school || "";
  const parsedSuggestedPrice = Number(suggestedPriceInput);
  const formattedSuggestedPrice =
    suggestedPriceInput.trim() && Number.isFinite(parsedSuggestedPrice) && parsedSuggestedPrice > 0
      ? `총 ${Math.round(parsedSuggestedPrice).toLocaleString()}원`
      : "제안가 미정";
  const subject = subjects.find((s) => s.id === course.subjectId);
  const effectiveCategory = course.category || subject?.category || null;
  const subjectCategoryLabel =
    subject?.categoryLabel ??
    SUBJECT_CATEGORIES.find((cat) => cat.id === effectiveCategory)?.label ??
    null;
  const subjectName = subject?.name ?? "전공 튜터링";
  const customTopic = course.customTopic?.trim() || null;
  const effectiveCapacity = typeof course.capacity === "number" && course.capacity > 0 ? course.capacity : 1;
  const isGroupClass = course.classFormat === "group" || effectiveCapacity > 1;
  const formatBadgeLabel = isGroupClass ? `1:N 그룹 (최대 ${effectiveCapacity}명)` : "1:1 오프라인 대면";
  const lifeZoneName = lifeZones.find((z) => z.id === course.lifeZoneId)?.name ?? "부산대 생활권";
  const courseMinutes = course.totalMinutes && course.totalMinutes > 0 ? course.totalMinutes : 60;
  const unitBreakdown = Array.isArray(course.unitBreakdown) ? course.unitBreakdown : [];
  const availabilitySummary = formatAvailabilitySummary(availability);
  const isActionDisabled = isSelfCourse || (Boolean(user) && !isLearnerCapable);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
      <div className="cmt-detail-layout">
        {/* Header Area (Breadcrumb + Tags + H1 + Lead) */}
        <div className="cmt-detail-header">
          {/* Breadcrumb & Share */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "12px",
              flexWrap: "wrap",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              <Link
                href="/courses"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  minHeight: "40px",
                  paddingRight: "8px",
                  borderRadius: "var(--radius-full)",
                  fontSize: "0.875rem",
                  fontWeight: 600,
                  color: "var(--accent)",
                }}
              >
                <span className="material-symbols-outlined" style={{ fontSize: "18px" }} aria-hidden="true">
                  arrow_back
                </span>
                <span>수업 찾기</span>
              </Link>
              <span style={{ color: "var(--line-strong)" }} aria-hidden="true">/</span>
              {subjectCategoryLabel && (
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
                  {subjectCategoryLabel}
                </span>
              )}
              <span
                style={{
                  fontSize: "0.8125rem",
                  fontWeight: 500,
                  padding: "4px 12px",
                  borderRadius: "var(--radius-full)",
                  background: "var(--surface-subtle)",
                  border: "1px solid var(--line)",
                  color: "var(--text-muted)",
                }}
              >
                {formatBadgeLabel}
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                if (typeof navigator !== "undefined" && navigator.clipboard) {
                  void navigator.clipboard.writeText(window.location.href).catch(() => {});
                }
                setShareCopied(true);
                window.setTimeout(() => setShareCopied(false), 2000);
              }}
              style={{
                border: "1px solid var(--line-strong)",
                background: "var(--surface)",
                color: "var(--ink)",
                minHeight: "40px",
                padding: shareCopied ? "0 14px" : "0 12px",
                borderRadius: "var(--radius-full)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "5px",
                cursor: "pointer",
                fontSize: "0.8125rem",
                fontWeight: 600,
              }}
              aria-label="수업 링크 복사"
            >
              <span className="material-symbols-outlined" style={{ fontSize: "18px" }} aria-hidden="true">
                {shareCopied ? "check" : "share"}
              </span>
              <span>{shareCopied ? "복사됨" : "공유"}</span>
            </button>
          </div>

          {/* H1 & Lead */}
          <header style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            {customTopic && (
              <span style={{ fontSize: "0.875rem", fontWeight: 600, color: "var(--accent)" }}>
                {subjectName} · {customTopic}
              </span>
            )}
            <h1
              style={{
                fontSize: "clamp(1.75rem, 4vw, 2.5rem)",
                fontWeight: 700,
                color: "var(--ink)",
                letterSpacing: "-0.02em",
                lineHeight: 1.25,
                margin: 0,
              }}
            >
              {course.learningGoal}
            </h1>
            <p style={{ fontSize: "1.0625rem", color: "var(--text-muted)", lineHeight: 1.65, margin: 0 }}>
              {course.sampleDescription ||
                course.expectedOutcome ||
                "맞춤 전공 튜터링으로 핵심 개념부터 실전 적용까지 차근차근 익혀보세요."}
            </p>
            {isGroupClass && (
              <div
                style={{
                  marginTop: "6px",
                  padding: "12px 16px",
                  borderRadius: "var(--radius-md)",
                  background: "var(--surface-subtle)",
                  border: "1px solid var(--line)",
                  fontSize: "0.875rem",
                  color: "var(--ink)",
                  fontWeight: 500,
                }}
              >
                이 수업은 최대 {effectiveCapacity}명까지 함께 듣는 1:N 그룹 수업입니다. 동일 회차 시간대에 각 학생별로 개별 예약과 결제가 진행됩니다.
              </div>
            )}
          </header>
        </div>

        {/* Right Sticky Summary Card (320px sticky top 80px on desktop, in-flow once on mobile — NO fixed bar) */}
        <aside aria-label="수업 신청 요약" className="cmt-detail-sidebar">
          <article className="cmt-detail-summary-card">
            <header
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "6px",
                paddingBottom: "16px",
                borderBottom: "1px solid var(--line)",
              }}
            >
              <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--accent)" }}>
                희망 수업료
              </span>
              <span
                className="cmt-tabular"
                style={{ fontSize: "1.75rem", fontWeight: 700, color: "var(--ink)", lineHeight: 1.25 }}
              >
                총 {course.askingPrice.toLocaleString()}원
              </span>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  paddingTop: "4px",
                  fontSize: "0.8125rem",
                  fontWeight: 500,
                  color: "var(--accent)",
                }}
              >
                <span className="material-symbols-outlined" style={{ fontSize: "15px" }} aria-hidden="true">
                  lock
                </span>
                <span>에스크로 보관 · 완료 확인 후 정산</span>
              </div>
            </header>

            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  fontSize: "0.875rem",
                  color: "var(--text-main)",
                }}
              >
                <span
                  className="material-symbols-outlined"
                  style={{ fontSize: "18px", color: "var(--accent)", flexShrink: 0 }}
                  aria-hidden="true"
                >
                  schedule
                </span>
                <span>
                  총 {courseMinutes}분 · {formatBadgeLabel}
                </span>
              </div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  fontSize: "0.875rem",
                  color: "var(--text-main)",
                }}
              >
                <span
                  className="material-symbols-outlined"
                  style={{ fontSize: "18px", color: "var(--accent)", flexShrink: 0 }}
                  aria-hidden="true"
                >
                  location_on
                </span>
                <span>생활권: {lifeZoneName}</span>
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              <Button
                type="button"
                variant="primary"
                size="lg"
                onClick={handleStartInquiry}
                disabled={isStartingInquiry || isActionDisabled}
                isLoading={isStartingInquiry}
                style={{ width: "100%" }}
              >
                <span>{isStartingInquiry ? "연결 중..." : "전공자에게 수업 협의하기"}</span>
              </Button>

              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={() => {
                  if (!user) {
                    redirectToLogin();
                    return;
                  }
                  setActionError(null);
                  setIsPriceModalOpen(true);
                }}
                disabled={isActionDisabled}
                style={{ width: "100%" }}
              >
                가격 제안하기
              </Button>
            </div>

            <div
              style={{
                paddingTop: "12px",
                borderTop: "1px solid var(--line)",
                display: "flex",
                justifyContent: "center",
              }}
            >
              <Link
                href={`/tutors/${course.tutorId}`}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "4px",
                  minHeight: "40px",
                  fontSize: "0.875rem",
                  fontWeight: 600,
                  color: "var(--accent)",
                }}
              >
                <span>전공 튜터 프로필 보기</span>
                <span className="material-symbols-outlined" style={{ fontSize: "18px" }} aria-hidden="true">
                  arrow_forward
                </span>
              </Link>
            </div>
          </article>
        </aside>

        {/* Left Main Body Column */}
        <div className="cmt-detail-body">
          {/* Role / Action Alerts */}
          {(isSelfCourse || (user && !isLearnerCapable)) && (
            <div className="cmt-notice cmt-notice--warning" role="status">
              {isSelfCourse
                ? "본인이 개설한 수업입니다. 자기 거래 방지 정책에 따라 본인 수업에는 문의·예약할 수 없습니다."
                : "현재 튜터/운영자 전용 계정으로 로그인되어 있습니다. 학생(학습자) 계정으로 로그인하면 1:1 문의와 가격 제안이 가능합니다."}
            </div>
          )}

          {actionError && (
            <div className="cmt-notice cmt-notice--critical" role="alert">
              {actionError}
            </div>
          )}

          {/* Tutor Trust Card */}
          <section
            aria-label="전공 튜터 정보"
            className="cmt-card"
            style={{
              padding: "24px",
              display: "flex",
              flexDirection: "column",
              gap: "16px",
            }}
          >
            <div style={{ display: "flex", alignItems: "flex-start", gap: "16px", flexWrap: "wrap" }}>
              <Avatar name={tutorName} role="tutor" size="lg" />

              <div style={{ flex: 1, minWidth: "200px", display: "flex", flexDirection: "column", gap: "8px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <Link
                    href={`/tutors/${course.tutorId}`}
                    style={{ fontSize: "1.125rem", fontWeight: 600, color: "var(--ink)" }}
                  >
                    {tutorName}
                  </Link>
                  {tutorSchool && (
                    <span
                      style={{
                        fontSize: "0.8125rem",
                        padding: "2px 10px",
                        borderRadius: "var(--radius-full)",
                        background: "var(--surface-subtle)",
                        border: "1px solid var(--line)",
                        color: "var(--text-muted)",
                        fontWeight: 500,
                      }}
                    >
                      {tutorSchool}
                    </span>
                  )}
                  <VerificationBadges badges={tutorProfile?.verificationBadges} />
                  <FreelancerNotice variant="badge" />
                </div>

                {/* Season Badge Chip (owned by V5-E; imported read-only) */}
                <div>
                  <SeasonBadgeChip season={currentSeason} badges={seasonBadges} />
                </div>
              </div>
            </div>

            <div
              style={{
                background: "var(--surface-subtle)",
                borderRadius: "var(--radius-md)",
                padding: "12px 16px",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "12px",
                flexWrap: "wrap",
                fontSize: "0.875rem",
                color: "var(--text-muted)",
              }}
            >
              <span>{formatReviewSummary(tutorProfile?.teachingEvidence.reviewSummary)}</span>
              <Link
                href={`/tutors/${course.tutorId}`}
                style={{ fontWeight: 600, color: "var(--accent)", whiteSpace: "nowrap" }}
              >
                프로필 자세히 보기 →
              </Link>
            </div>
          </section>

          {/* Curriculum Card ('이런 걸 배워요') */}
          <section
            aria-labelledby="curriculum-heading"
            className="cmt-card"
            style={{
              padding: "28px",
              display: "flex",
              flexDirection: "column",
              gap: "18px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", flexWrap: "wrap" }}>
              <h2 id="curriculum-heading" style={{ fontSize: "1.375rem", fontWeight: 700, margin: 0, color: "var(--ink)" }}>
                이런 걸 배워요
              </h2>
              <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--accent)" }}>
                총 {courseMinutes}분 집중 커리큘럼
              </span>
            </div>

            <p style={{ fontSize: "0.9375rem", lineHeight: 1.65, margin: 0, color: "var(--text-muted)" }}>
              {course.sampleDescription ||
                course.expectedOutcome ||
                "수강생의 현재 수준과 목표에 맞춰 핵심 개념 정리부터 과제·실습 피드백까지 단계별로 진행합니다."}
            </p>

            {unitBreakdown.length > 0 ? (
              <ol
                style={{
                  margin: 0,
                  padding: 0,
                  listStyle: "none",
                  display: "flex",
                  flexDirection: "column",
                  gap: "12px",
                }}
              >
                {unitBreakdown.map((unit, idx) => (
                  <li
                    key={`${idx}-${unit.title}`}
                    style={{
                      background: "var(--surface-subtle)",
                      borderRadius: "var(--radius-md)",
                      padding: "16px 18px",
                      display: "flex",
                      flexDirection: "column",
                      gap: "4px",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                      <span style={{ fontSize: "0.875rem", fontWeight: 600, color: "var(--accent)" }}>
                        {idx + 1}단계
                      </span>
                      <span style={{ fontSize: "0.9375rem", fontWeight: 600, color: "var(--ink)" }}>
                        {unit.title}
                      </span>
                    </div>
                    {unit.description && (
                      <div style={{ fontSize: "0.875rem", color: "var(--text-muted)", lineHeight: 1.6 }}>
                        {unit.description}
                      </div>
                    )}
                  </li>
                ))}
              </ol>
            ) : (
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                {subjectCategoryLabel && (
                  <span
                    style={{
                      background: "var(--brand-soft)",
                      color: "var(--ink)",
                      padding: "5px 14px",
                      borderRadius: "var(--radius-full)",
                      fontSize: "0.8125rem",
                      fontWeight: 600,
                    }}
                  >
                    {subjectCategoryLabel}
                  </span>
                )}
                <span
                  style={{
                    background: "var(--surface-subtle)",
                    color: "var(--ink)",
                    padding: "5px 14px",
                    borderRadius: "var(--radius-full)",
                    fontSize: "0.8125rem",
                    fontWeight: 500,
                  }}
                >
                  {customTopic ?? subjectName}
                </span>
                <span
                  style={{
                    background: "var(--surface-subtle)",
                    color: "var(--ink)",
                    padding: "5px 14px",
                    borderRadius: "var(--radius-full)",
                    fontSize: "0.8125rem",
                    fontWeight: 500,
                  }}
                >
                  {lifeZoneName}
                </span>
              </div>
            )}
          </section>

          {/* Two-Column Info Cards: '추천 대상' & '수업 기본 정보' */}
          <div className="cmt-grid-2">
            <section
              aria-labelledby="target-heading"
              className="cmt-card"
              style={{
                padding: "24px",
                display: "flex",
                flexDirection: "column",
                gap: "14px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <span
                  style={{
                    width: "36px",
                    height: "36px",
                    borderRadius: "var(--radius-full)",
                    background: "var(--surface-subtle)",
                    color: "var(--ink)",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                  aria-hidden="true"
                >
                  <span className="material-symbols-outlined" style={{ fontSize: "18px" }}>
                    check_circle
                  </span>
                </span>
                <h2 id="target-heading" style={{ fontSize: "1.125rem", fontWeight: 600, color: "var(--ink)", margin: 0 }}>
                  추천 대상
                </h2>
              </div>

              {course.targetAudience ? (
                <p style={{ margin: 0, fontSize: "0.9375rem", color: "var(--text-main)", lineHeight: 1.65 }}>
                  {course.targetAudience}
                </p>
              ) : (
                <ul
                  style={{
                    listStyle: "none",
                    padding: 0,
                    margin: 0,
                    display: "flex",
                    flexDirection: "column",
                    gap: "10px",
                    fontSize: "0.9375rem",
                    color: "var(--text-main)",
                  }}
                >
                  <li style={{ display: "flex", alignItems: "flex-start", gap: "8px" }}>
                    <span
                      className="material-symbols-outlined"
                      style={{ fontSize: "18px", color: "var(--accent)", marginTop: "3px", flexShrink: 0 }}
                      aria-hidden="true"
                    >
                      check
                    </span>
                    <span>전공 핵심 개념을 1:1 눈높이 설명으로 빠르게 정리하고 싶은 분</span>
                  </li>
                  <li style={{ display: "flex", alignItems: "flex-start", gap: "8px" }}>
                    <span
                      className="material-symbols-outlined"
                      style={{ fontSize: "18px", color: "var(--accent)", marginTop: "3px", flexShrink: 0 }}
                      aria-hidden="true"
                    >
                      check
                    </span>
                    <span>과제·시험·실습 막히는 부분을 같은 과목을 이수한 전공자와 해결하고 싶은 분</span>
                  </li>
                </ul>
              )}

              {course.prerequisiteLevel && (
                <div
                  style={{
                    marginTop: "auto",
                    paddingTop: "12px",
                    borderTop: "1px solid var(--line)",
                    fontSize: "0.875rem",
                    color: "var(--text-muted)",
                  }}
                >
                  권장 선수 수준: <strong style={{ color: "var(--ink)", fontWeight: 600 }}>{course.prerequisiteLevel}</strong>
                </div>
              )}
            </section>

            <section
              aria-labelledby="basic-info-heading"
              className="cmt-card"
              style={{
                padding: "24px",
                display: "flex",
                flexDirection: "column",
                gap: "14px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <span
                  style={{
                    width: "36px",
                    height: "36px",
                    borderRadius: "var(--radius-full)",
                    background: "var(--surface-subtle)",
                    color: "var(--ink)",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                  aria-hidden="true"
                >
                  <span className="material-symbols-outlined" style={{ fontSize: "18px" }}>
                    info
                  </span>
                </span>
                <h2 id="basic-info-heading" style={{ fontSize: "1.125rem", fontWeight: 600, color: "var(--ink)", margin: 0 }}>
                  수업 기본 정보
                </h2>
              </div>

              <dl style={{ margin: 0, display: "flex", flexDirection: "column" }}>
                <div
                  style={{
                    padding: "10px 0",
                    borderBottom: "1px solid var(--line)",
                    display: "flex",
                    justifyContent: "space-between",
                    gap: "12px",
                    fontSize: "0.875rem",
                  }}
                >
                  <dt style={{ color: "var(--text-muted)" }}>수업 시간</dt>
                  <dd style={{ margin: 0, fontWeight: 600, color: "var(--ink)" }}>총 {courseMinutes}분</dd>
                </div>
                <div
                  style={{
                    padding: "10px 0",
                    borderBottom: "1px solid var(--line)",
                    display: "flex",
                    justifyContent: "space-between",
                    gap: "12px",
                    fontSize: "0.875rem",
                  }}
                >
                  <dt style={{ color: "var(--text-muted)" }}>가능 시간</dt>
                  <dd style={{ margin: 0, fontWeight: 600, color: "var(--ink)", textAlign: "right" }}>
                    {availabilitySummary}
                  </dd>
                </div>
                <div
                  style={{
                    padding: "10px 0",
                    borderBottom: "1px solid var(--line)",
                    display: "flex",
                    justifyContent: "space-between",
                    gap: "12px",
                    fontSize: "0.875rem",
                  }}
                >
                  <dt style={{ color: "var(--text-muted)" }}>수업 장소</dt>
                  <dd style={{ margin: 0, fontWeight: 600, color: "var(--ink)", textAlign: "right" }}>
                    {lifeZoneName}
                  </dd>
                </div>
                <div
                  style={{
                    padding: "10px 0 0 0",
                    display: "flex",
                    justifyContent: "space-between",
                    gap: "12px",
                    fontSize: "0.875rem",
                  }}
                >
                  <dt style={{ color: "var(--text-muted)" }}>수업 형태</dt>
                  <dd style={{ margin: 0, fontWeight: 600, color: "var(--ink)", textAlign: "right" }}>
                    {formatBadgeLabel}
                  </dd>
                </div>
              </dl>
            </section>
          </div>

          {/* Course Reviews */}
          <section
            aria-labelledby="reviews-heading"
            style={{ display: "flex", flexDirection: "column", gap: "14px" }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
              <h2 id="reviews-heading" style={{ fontSize: "1.375rem", fontWeight: 700, color: "var(--ink)", margin: 0 }}>
                후기 {reviews.length > 0 ? `(${reviews.length})` : ""}
              </h2>
              {reviews.length > 0 && (
                <span className="cmt-tabular" style={{ fontSize: "0.875rem", fontWeight: 600, color: "var(--accent)" }}>
                  평균 ★ {(reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1)}
                </span>
              )}
            </div>

            {reviews.length === 0 ? (
              <div className="cmt-empty-state" style={{ padding: "32px 24px" }}>
                <div className="cmt-empty-state__icon" aria-hidden="true">
                  <span className="material-symbols-outlined">chat_bubble_outline</span>
                </div>
                <p style={{ margin: 0, fontSize: "1.0625rem", fontWeight: 600, color: "var(--ink)" }}>
                  아직 등록된 후기가 없어요
                </p>
                <p style={{ margin: 0, fontSize: "0.9375rem", color: "var(--text-muted)" }}>
                  첫 수업 후 후기를 남겨 보세요.
                </p>
              </div>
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
                        padding: "20px",
                        display: "flex",
                        flexDirection: "column",
                        gap: "8px",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                          <strong style={{ fontSize: "0.9375rem", color: "var(--ink)", fontWeight: 600 }}>
                            {r.learnerDisplayName}
                          </strong>
                          <span style={{ fontSize: "0.875rem", fontWeight: 600, color: "var(--accent)" }}>
                            {"★".repeat(safeRating)}
                            {"☆".repeat(5 - safeRating)}
                          </span>
                        </div>
                        <span style={{ fontSize: "0.8125rem", color: "var(--ink-3)" }}>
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
                                color: "var(--text-muted)",
                              }}
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>
                      )}
                      {r.comment && (
                        <p style={{ margin: 0, fontSize: "0.9375rem", color: "var(--text-main)", lineHeight: 1.65 }}>
                          {r.comment}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Freelancer Status & Role Notice */}
          <FreelancerNotice variant="banner" />
        </div>
      </div>

      {/* Price Suggestion Modal */}
      {isPriceModalOpen && (
        <div className="cmt-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="price-modal-title">
          <div className="cmt-modal-content" style={{ maxWidth: "440px" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "16px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <div
                  style={{
                    width: "36px",
                    height: "36px",
                    borderRadius: "var(--radius-full)",
                    background: "var(--brand-soft)",
                    color: "var(--ink)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                  aria-hidden="true"
                >
                  <span className="material-symbols-outlined" style={{ fontSize: "18px" }}>
                    tune
                  </span>
                </div>
                <h3 id="price-modal-title" style={{ fontSize: "1.25rem", fontWeight: 600, margin: 0, color: "var(--ink)" }}>
                  희망 총 수업료 제안
                </h3>
              </div>
              <button
                type="button"
                aria-label="닫기"
                onClick={() => setIsPriceModalOpen(false)}
                style={{
                  border: "1px solid var(--line)",
                  background: "var(--surface)",
                  color: "var(--ink)",
                  width: "36px",
                  height: "36px",
                  borderRadius: "var(--radius-full)",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <span className="material-symbols-outlined" style={{ fontSize: "18px" }} aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            <p style={{ fontSize: "0.9375rem", color: "var(--text-muted)", lineHeight: 1.6, marginBottom: "16px" }}>
              현재 등록된 희망 수업료는{" "}
              <strong className="cmt-tabular" style={{ color: "var(--ink)" }}>
                총 {course.askingPrice.toLocaleString()}원
              </strong>
              이에요. 조율하고 싶은 총 수업료를 입력해 전달해보세요.
            </p>

            <div
              style={{
                background: "var(--surface-subtle)",
                border: "1px solid var(--line)",
                borderRadius: "var(--radius-md)",
                padding: "20px",
                display: "flex",
                flexDirection: "column",
                gap: "12px",
                marginBottom: "16px",
              }}
            >
              <label
                htmlFor="suggested-price-input"
                style={{ fontSize: "0.875rem", fontWeight: 600, color: "var(--ink)" }}
              >
                제안할 총 수업료 (원)
              </label>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <input
                  id="suggested-price-input"
                  type="number"
                  min={1}
                  step={1000}
                  value={suggestedPriceInput}
                  onChange={(e) => setSuggestedPriceInput(e.target.value)}
                  placeholder="총 수업료 입력"
                  className="cmt-form-field__input cmt-tabular"
                  style={{ flex: 1, fontSize: "1.125rem", fontWeight: 600 }}
                />
                <span style={{ fontSize: "1rem", fontWeight: 600, color: "var(--ink)" }}>원</span>
              </div>

              <div
                style={{
                  width: "100%",
                  display: "flex",
                  justifyContent: "space-between",
                  paddingTop: "10px",
                  borderTop: "1px solid var(--line)",
                  fontSize: "0.8125rem",
                }}
              >
                <span style={{ color: "var(--ink-3)" }}>현재 입력된 제안가</span>
                <span className="cmt-tabular" style={{ color: "var(--accent)", fontWeight: 600 }}>
                  {formattedSuggestedPrice}
                </span>
              </div>

              <p style={{ margin: 0, fontSize: "0.8125rem", color: "var(--ink-3)", lineHeight: 1.5 }}>
                전공 튜터가 채팅에서 제안을 검토한 뒤 수락 또는 조건 조율을 회신합니다.
              </p>
            </div>

            <Button
              type="button"
              variant="primary"
              size="lg"
              onClick={handleSubmitProposal}
              disabled={isSubmittingProposal}
              isLoading={isSubmittingProposal}
              style={{ width: "100%" }}
            >
              {isSubmittingProposal ? "제안 전달 중..." : "제안 전송하기"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

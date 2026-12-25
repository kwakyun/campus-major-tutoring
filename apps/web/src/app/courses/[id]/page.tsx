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
import { VerificationBadges } from "../../../components/verification-badges";
import { Avatar } from "../../../components/avatar";
import { FreelancerNotice } from "../../../components/freelancer-notice";
import { useOptionalAuth } from "../../../components/auth-provider";
import { createConversation, createProposal } from "../../../lib/api/chat";
import { eventTracker } from "../../../lib/event-tracker";
import { Button, StatusBadge } from "@campus-major-tutoring/ui";

const DAY_LABELS = ["일", "월", "화", "수", "목", "금", "토"];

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

        // Load Tutor Public Profile, Availability & Course Reviews
        const [profile, avail, courseReviews] = await Promise.all([
          getTutorPublicProfile(c.tutorId).catch(() => null),
          getTutorPublicAvailability(c.tutorId).catch(() => ({ tutorId: c.tutorId, windows: [] })),
          listCourseReviews(c.id).catch(() => [] as ReviewRecord[]),
        ]);

        setTutorProfile(profile);
        setAvailability(avail.windows ?? []);
        setReviews(Array.isArray(courseReviews) ? courseReviews : []);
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
      setActionError("1원 이상의 희망 수업료를 입력해주세요.");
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
        <div style={{ fontSize: "2.5rem", marginBottom: "12px" }}>⚠️</div>
        <h2 style={{ fontSize: "1.25rem", fontWeight: 700, marginBottom: "8px", color: "var(--charcoal-deep)" }}>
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
      ? `${Math.round(parsedSuggestedPrice).toLocaleString()}원`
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
  const formatBadgeLabel = isGroupClass ? `1:N 그룹 (최대 ${effectiveCapacity}명)` : "1:1 개인 과외";
  const lifeZoneName = lifeZones.find((z) => z.id === course.lifeZoneId)?.name ?? "캠퍼스 인근";
  const courseMinutes = course.totalMinutes && course.totalMinutes > 0 ? course.totalMinutes : 60;
  const unitBreakdown = Array.isArray(course.unitBreakdown) ? course.unitBreakdown : [];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "28px", paddingBottom: "100px" }}>
      {/* Top Header Bar */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <button
          type="button"
          onClick={() => router.back()}
          style={{
            border: "1px solid var(--line)",
            background: "var(--surface)",
            color: "var(--ink)",
            width: "40px",
            height: "40px",
            borderRadius: "var(--radius-control)",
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
          수업 상세
        </span>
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
            border: "1px solid var(--line)",
            background: "var(--surface)",
            color: "var(--ink)",
            height: "40px",
            padding: shareCopied ? "0 12px" : "0 10px",
            borderRadius: "var(--radius-control)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "4px",
            cursor: "pointer",
            fontSize: "0.8125rem",
            fontWeight: 500,
          }}
          aria-label="수업 링크 복사"
        >
          <span className="material-symbols-outlined" style={{ fontSize: "18px" }} aria-hidden="true">
            {shareCopied ? "check" : "share"}
          </span>
          {shareCopied && <span>복사됨</span>}
        </button>
      </div>

      {/* Category & Modality Tags */}
      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
        {subjectCategoryLabel && (
          <span
            style={{
              fontSize: "0.8125rem",
              fontWeight: 500,
              padding: "4px 12px",
              borderRadius: "var(--radius-full)",
              background: "var(--surface-subtle)",
              color: "var(--ink-2)",
            }}
          >
            {subjectCategoryLabel}
          </span>
        )}
        <span
          style={{
            fontSize: "0.8125rem",
            fontWeight: 600,
            padding: "4px 12px",
            borderRadius: "var(--radius-full)",
            background: "var(--brand-soft)",
            color: "var(--brand)",
          }}
        >
          {customTopic ?? subjectName}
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
            background: isGroupClass ? "var(--info-soft)" : "var(--surface-subtle)",
            color: isGroupClass ? "var(--info)" : "var(--ink-2)",
            border: "1px solid var(--line)",
          }}
        >
          <span className="material-symbols-outlined" style={{ fontSize: "14px" }} aria-hidden="true">
            {isGroupClass ? "groups" : "person"}
          </span>
          {formatBadgeLabel}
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
            color: "var(--ink-2)",
          }}
        >
          <span className="material-symbols-outlined" style={{ fontSize: "14px" }} aria-hidden="true">
            location_on
          </span>
          {lifeZoneName}
        </span>
        <FreelancerNotice variant="badge" />
      </div>

      {/* Course Title & Learning Goal */}
      <div>
        {customTopic && (
          <div
            style={{
              fontSize: "0.875rem",
              fontWeight: 600,
              color: "var(--brand)",
              marginBottom: "6px",
            }}
          >
            세부 분야: {customTopic}
          </div>
        )}
        <h1
          style={{
            fontSize: "clamp(1.5rem, 4vw, 2.25rem)",
            fontWeight: 700,
            color: "var(--ink)",
            letterSpacing: "-0.02em",
            lineHeight: 1.3,
            marginBottom: "10px",
          }}
        >
          {course.learningGoal}
        </h1>
        <p style={{ fontSize: "1rem", color: "var(--ink-2)", lineHeight: 1.7 }}>
          {course.sampleDescription ||
            course.expectedOutcome ||
            "맞춤 전공 튜터링으로 핵심 개념부터 실전 적용까지 차근차근 익혀보세요."}
        </p>
        {isGroupClass && (
          <div
            style={{
              marginTop: "12px",
              padding: "12px 16px",
              borderRadius: "var(--radius-control)",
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
      </div>

      {/* Tutor Profile Summary Card */}
      <Link href={`/tutors/${course.tutorId}`} style={{ display: "block" }}>
        <div
          className="cmt-card cmt-card--interactive"
          style={{
            padding: "24px",
            display: "flex",
            flexDirection: "column",
            gap: "16px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
            <Avatar name={tutorName} role="tutor" size="lg" />

            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px", flexWrap: "wrap" }}>
                <span style={{ fontSize: "1.0625rem", fontWeight: 600, color: "var(--ink)" }}>
                  {tutorName}
                </span>
                {tutorSchool && (
                  <span
                    style={{
                      fontSize: "0.8125rem",
                      padding: "2px 10px",
                      borderRadius: "var(--radius-full)",
                      background: "var(--surface-subtle)",
                      color: "var(--ink-2)",
                      fontWeight: 500,
                    }}
                  >
                    {tutorSchool}
                  </span>
                )}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <VerificationBadges badges={tutorProfile?.verificationBadges} />
                <span style={{ fontSize: "0.8125rem", color: "var(--brand)", fontWeight: 500 }}>
                  프로필 보기 &gt;
                </span>
              </div>
            </div>
          </div>

          <div
            style={{
              background: "var(--surface-subtle)",
              borderRadius: "var(--radius-control)",
              padding: "10px 14px",
              textAlign: "center",
              fontSize: "0.875rem",
              color: "var(--ink-2)",
            }}
          >
            {/* IMP-01-R5: 후기 데이터가 생기기 전까지 숫자를 만들어 보여주지 않는다. */}
            {formatReviewSummary(tutorProfile?.teachingEvidence.reviewSummary)}
          </div>
        </div>
      </Link>

      {/* Curriculum Section */}
      <section style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ fontSize: "0.8125rem", fontWeight: 600, letterSpacing: "0.04em", color: "var(--ink-3)" }}>
            CURRICULUM
          </span>
          <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--brand)" }}>
            {courseMinutes}분 집중 수업
          </span>
        </div>

        <div
          className="cmt-card"
          style={{
            padding: "24px",
            display: "flex",
            flexDirection: "column",
            gap: "14px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <div
              style={{
                width: "34px",
                height: "34px",
                borderRadius: "10px",
                background: "var(--brand-soft)",
                color: "var(--brand)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
              aria-hidden="true"
            >
              <span className="material-symbols-outlined" style={{ fontSize: "18px" }}>
                menu_book
              </span>
            </div>
            <h2 style={{ fontSize: "1.25rem", fontWeight: 600, margin: 0, color: "var(--ink)" }}>
              이런 걸 배워요
            </h2>
          </div>

          <p style={{ fontSize: "0.9375rem", lineHeight: 1.7, margin: 0, color: "var(--ink-2)" }}>
            {course.sampleDescription ||
              course.expectedOutcome ||
              "수강생의 현재 수준과 목표에 맞춰 핵심 개념 정리부터 과제·실습 피드백까지 단계별로 진행합니다."}
          </p>

          {unitBreakdown.length > 0 ? (
            <ol
              style={{
                margin: 0,
                padding: "4px 0 0 0",
                listStyle: "none",
                display: "flex",
                flexDirection: "column",
                gap: "10px",
              }}
            >
              {unitBreakdown.map((unit, idx) => (
                <li
                  key={`${idx}-${unit.title}`}
                  style={{
                    background: "var(--surface-subtle)",
                    border: "1px solid var(--line)",
                    borderRadius: "var(--radius-control)",
                    padding: "12px 16px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "4px",
                  }}
                >
                  <div style={{ fontSize: "0.9375rem", fontWeight: 600, color: "var(--ink)" }}>
                    {idx + 1}. {unit.title}
                  </div>
                  {unit.description && (
                    <div style={{ fontSize: "0.875rem", color: "var(--ink-2)", lineHeight: 1.6 }}>
                      {unit.description}
                    </div>
                  )}
                </li>
              ))}
            </ol>
          ) : (
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", paddingTop: "4px" }}>
              {subjectCategoryLabel && (
                <span
                  style={{
                    background: "var(--surface-subtle)",
                    color: "var(--ink-2)",
                    padding: "4px 12px",
                    borderRadius: "var(--radius-full)",
                    fontSize: "0.8125rem",
                    fontWeight: 500,
                  }}
                >
                  #{subjectCategoryLabel}
                </span>
              )}
              <span
                style={{
                  background: "var(--surface-subtle)",
                  color: "var(--ink-2)",
                  padding: "4px 12px",
                  borderRadius: "var(--radius-full)",
                  fontSize: "0.8125rem",
                  fontWeight: 500,
                }}
              >
                #{customTopic ?? subjectName}
              </span>
              <span
                style={{
                  background: "var(--surface-subtle)",
                  color: "var(--ink-2)",
                  padding: "4px 12px",
                  borderRadius: "var(--radius-full)",
                  fontSize: "0.8125rem",
                  fontWeight: 500,
                }}
              >
                #{lifeZoneName}
              </span>
            </div>
          )}
        </div>
      </section>

      {/* Target Audience Recommendation */}
      <section
        className="cmt-card"
        style={{
          padding: "24px",
          display: "flex",
          flexDirection: "column",
          gap: "12px",
        }}
      >
        <h2
          style={{
            fontSize: "1.25rem",
            fontWeight: 600,
            color: "var(--ink)",
            display: "flex",
            alignItems: "center",
            gap: "8px",
            margin: 0,
          }}
        >
          <span>이런 분께 맞아요</span>
        </h2>

        {course.targetAudience ? (
          <p style={{ margin: 0, fontSize: "0.9375rem", color: "var(--ink-2)", lineHeight: 1.7 }}>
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
              gap: "8px",
              fontSize: "0.9375rem",
              color: "var(--ink-2)",
            }}
          >
            <li style={{ display: "flex", alignItems: "flex-start", gap: "8px" }}>
              <span className="material-symbols-outlined" style={{ fontSize: "18px", color: "var(--brand)" }} aria-hidden="true">
                check_circle
              </span>
              <span>전공 핵심 개념을 1:1 눈높이 설명으로 빠르게 정리하고 싶은 분</span>
            </li>
            <li style={{ display: "flex", alignItems: "flex-start", gap: "8px" }}>
              <span className="material-symbols-outlined" style={{ fontSize: "18px", color: "var(--brand)" }} aria-hidden="true">
                check_circle
              </span>
              <span>과제·시험·실습 막히는 부분을 같은 과목을 이수한 선배와 해결하고 싶은 분</span>
            </li>
          </ul>
        )}
        {course.prerequisiteLevel && (
          <div style={{ fontSize: "0.875rem", color: "var(--ink-2)" }}>
            권장 선수 수준: <strong style={{ color: "var(--ink)" }}>{course.prerequisiteLevel}</strong>
          </div>
        )}
      </section>

      {/* Course Reviews */}
      <section style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
          <h2 style={{ fontSize: "1.25rem", fontWeight: 600, color: "var(--ink)", margin: 0 }}>
            수업 후기 ({reviews.length})
          </h2>
          {reviews.length > 0 && (
            <span style={{ fontSize: "0.875rem", fontWeight: 600, color: "var(--brand)" }}>
              평균 ★ {(reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1)}
            </span>
          )}
        </div>
        {reviews.length === 0 ? (
          <div
            className="cmt-card"
            style={{
              padding: "18px 20px",
              fontSize: "0.9375rem",
              color: "var(--ink-2)",
            }}
          >
            아직 등록된 수업 후기가 없습니다.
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
                    padding: "18px 20px",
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
                      <span style={{ fontSize: "0.875rem", fontWeight: 600, color: "var(--brand)" }}>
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

      {/* Freelancer Status & Role Notice */}
      <FreelancerNotice variant="banner" />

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

      {/* Fixed Bottom Negotiation Bar */}
      <div
        style={{
          position: "fixed",
          bottom: "72px",
          left: 0,
          right: 0,
          background: "rgba(255, 255, 255, 0.96)",
          backdropFilter: "blur(12px)",
          borderTop: "1px solid var(--line)",
          padding: "14px 20px",
          display: "flex",
          justifyContent: "center",
          zIndex: 45,
        }}
      >
        <div
          style={{
            maxWidth: "640px",
            width: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "12px",
          }}
        >
          <div>
            <span style={{ fontSize: "0.8125rem", color: "var(--ink-3)" }}>
              희망 수업료 ({courseMinutes}분 기준)
            </span>
            <div style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--accent)" }}>
              {course.askingPrice.toLocaleString()}원
            </div>
          </div>

          <div style={{ display: "flex", gap: "8px" }}>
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
              disabled={isSelfCourse || (Boolean(user) && !isLearnerCapable)}
            >
              가격 제안하기
            </Button>
            <Button
              type="button"
              variant="primary"
              size="md"
              onClick={handleStartInquiry}
              disabled={isStartingInquiry || isSelfCourse || (Boolean(user) && !isLearnerCapable)}
              isLoading={isStartingInquiry}
            >
              <span>{isStartingInquiry ? "연결 중..." : user ? "선배에게 수업 협의하기" : "로그인 후 문의하기"}</span>
              <span className="material-symbols-outlined" style={{ fontSize: "18px" }} aria-hidden="true">
                chat_bubble
              </span>
            </Button>
          </div>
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
                    width: "34px",
                    height: "34px",
                    borderRadius: "10px",
                    background: "var(--brand-soft)",
                    color: "var(--brand)",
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
                  희망 수업료 제안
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
                  width: "34px",
                  height: "34px",
                  borderRadius: "10px",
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

            <p style={{ fontSize: "0.9375rem", color: "var(--ink-2)", lineHeight: 1.6, marginBottom: "16px" }}>
              튜터의 기본 기준 수업료는{" "}
              <strong style={{ color: "var(--ink)" }}>{course.askingPrice.toLocaleString()}원</strong>입니다.
              조율하고 싶은 희망 수업료를 입력해 전달해보세요.
            </p>

            <div
              style={{
                background: "var(--surface-subtle)",
                border: "1px solid var(--line)",
                borderRadius: "var(--radius-card)",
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
                희망 제안 금액 (원)
              </label>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <input
                  id="suggested-price-input"
                  type="number"
                  min={1}
                  step={1000}
                  value={suggestedPriceInput}
                  onChange={(e) => setSuggestedPriceInput(e.target.value)}
                  placeholder="희망 금액 입력"
                  className="cmt-form-field__input"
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
                <span style={{ color: "var(--accent)", fontWeight: 600 }}>{formattedSuggestedPrice}</span>
              </div>

              <p style={{ margin: 0, fontSize: "0.8125rem", color: "var(--ink-3)", lineHeight: 1.5 }}>
                튜터가 채팅에서 제안을 검토한 뒤 수락 또는 조건 조율을 회신합니다.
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

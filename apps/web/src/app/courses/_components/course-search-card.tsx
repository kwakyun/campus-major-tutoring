"use client";

import Link from "next/link";
import type { CourseRecord, SubjectRecord, TutorBadgeSummary } from "../../../lib/api-client";
import { SUBJECT_CATEGORIES } from "../../../lib/api-client";
import {
  formatTutorDisplayName,
  LIFE_ZONE_FALLBACK_LABEL,
} from "../../../lib/search/course-search";
import { VerificationBadges } from "../../../components/verification-badges";
import { FreelancerNotice } from "../../../components/freelancer-notice";

export interface CourseSearchCardProps {
  course: CourseRecord;
  subject?: SubjectRecord;
  lifeZoneName?: string;
  tutorSummary?: TutorBadgeSummary;
}

export function CourseSearchCard({
  course,
  subject,
  lifeZoneName,
  tutorSummary,
}: CourseSearchCardProps) {
  const subjectName = subject?.name ?? course.subjectId;
  const effectiveCategory = course.category || subject?.category;
  const categoryLabel =
    subject?.categoryLabel ??
    SUBJECT_CATEGORIES.find((cat) => cat.id === effectiveCategory)?.label;
  const customTopic = course.customTopic?.trim() || null;
  const effectiveCapacity =
    typeof course.capacity === "number" && course.capacity > 0 ? course.capacity : 1;
  const isGroupClass = course.classFormat === "group" || effectiveCapacity > 1;
  const formatBadgeLabel = isGroupClass
    ? `1:N 그룹 (최대 ${effectiveCapacity}명)`
    : "1:1 개인 수업";
  const resolvedLifeZone = lifeZoneName?.trim() || LIFE_ZONE_FALLBACK_LABEL;
  const tutorDisplayName = formatTutorDisplayName(tutorSummary);

  return (
    <article
      style={{
        padding: "24px",
        background: "var(--surface, #FFFFFF)",
        borderRadius: "24px",
        border: "1px solid var(--line, #E8E6DF)",
        boxShadow: "0 4px 12px rgba(18, 19, 22, 0.04)",
        display: "flex",
        flexDirection: "column",
        gap: "16px",
        wordBreak: "keep-all",
      }}
    >
      {/* 상단 계열·과목·형식 칩 및 인증 배지 */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "12px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
          {categoryLabel && (
            <span
              style={{
                padding: "4px 12px",
                borderRadius: "9999px",
                background: "var(--surface-subtle, #F5F3EC)",
                color: "var(--ink-2, #2A2D32)",
                fontSize: "0.8125rem",
                fontWeight: 500,
                border: "1px solid var(--line, #E8E6DF)",
              }}
            >
              {categoryLabel}
            </span>
          )}
          <span
            style={{
              padding: "4px 12px",
              borderRadius: "9999px",
              background: "var(--brand-soft, #D8EE6F)",
              color: "var(--ink, #121316)",
              border: "1px solid var(--lime-border, #BBD155)",
              fontSize: "0.8125rem",
              fontWeight: 600,
            }}
          >
            {customTopic ?? subjectName}
          </span>
          <span
            style={{
              padding: "4px 12px",
              borderRadius: "9999px",
              background: isGroupClass
                ? "var(--brand, #121316)"
                : "var(--surface-subtle, #F5F3EC)",
              color: isGroupClass ? "#FFFFFF" : "var(--ink, #121316)",
              fontSize: "0.8125rem",
              fontWeight: 500,
              border: isGroupClass
                ? "1px solid var(--brand, #121316)"
                : "1px solid var(--line, #E8E6DF)",
            }}
          >
            {formatBadgeLabel}
          </span>
          <FreelancerNotice variant="badge" />
        </div>

        {/* 총 수업료 (총액 단위, tabular numerals) */}
        <div
          style={{
            textAlign: "right",
            whiteSpace: "nowrap",
            fontVariantNumeric: "tabular-nums",
            fontFeatureSettings: '"tnum"',
          }}
        >
          <span
            style={{
              fontSize: "0.8125rem",
              fontWeight: 600,
              color: "var(--ink-3, #525965)",
              marginRight: "4px",
            }}
          >
            총
          </span>
          <span
            style={{
              fontSize: "1.25rem",
              fontWeight: 700,
              color: "var(--ink, #121316)",
            }}
          >
            {course.askingPrice.toLocaleString("ko-KR")}원
          </span>
        </div>
      </div>

      {/* 수업 제목 및 튜터·재학 인증 정보 */}
      <div style={{ display: "flex", alignItems: "flex-start", gap: "14px" }}>
        <div
          aria-hidden="true"
          style={{
            width: "44px",
            height: "44px",
            borderRadius: "50%",
            background: "var(--surface-subtle, #F5F3EC)",
            border: "1px solid var(--line, #E8E6DF)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            color: "var(--ink, #121316)",
          }}
        >
          <span className="material-symbols-outlined" style={{ fontSize: "22px" }}>
            school
          </span>
        </div>

        <div style={{ flex: 1, minWidth: 0 }}>
          {customTopic && (
            <div
              style={{
                fontSize: "0.8125rem",
                fontWeight: 600,
                color: "var(--accent, #566500)",
                marginBottom: "4px",
              }}
            >
              세부 주제: {customTopic}
            </div>
          )}
          <h2
            style={{
              fontSize: "1.125rem",
              fontWeight: 600,
              lineHeight: 1.4,
              letterSpacing: "-0.01em",
              color: "var(--ink, #121316)",
              margin: 0,
            }}
          >
            <Link
              href={`/courses/${course.id}`}
              style={{ color: "inherit", textDecoration: "none" }}
            >
              {course.learningGoal}
            </Link>
          </h2>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "8px",
              marginTop: "6px",
            }}
          >
            <span
              style={{
                fontSize: "0.875rem",
                fontWeight: 500,
                color: "var(--ink-3, #525965)",
              }}
            >
              {tutorDisplayName}
              {subject?.name && customTopic ? ` · ${subject.name}` : ""}
            </span>
            <VerificationBadges badges={tutorSummary?.verificationBadges} />
          </div>
        </div>
      </div>

      {/* 수업 설명 요약 */}
      {course.sampleDescription && (
        <p
          style={{
            fontSize: "0.9375rem",
            color: "var(--ink-2, #2A2D32)",
            lineHeight: 1.65,
            margin: 0,
            display: "-webkit-box",
            WebkitLineClamp: 2,
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
          }}
        >
          {course.sampleDescription}
        </p>
      )}

      {/* 2x2 핵심 정보 블록 (총 시간 / 가능 일정 / 생활권 / 형태) */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
          gap: "12px",
          padding: "14px 16px",
          borderRadius: "16px",
          background: "var(--surface-subtle, #F5F3EC)",
          border: "1px solid var(--line, #E8E6DF)",
          fontSize: "0.875rem",
        }}
      >
        <div style={{ display: "flex", alignItems: "flex-start", gap: "8px", minWidth: 0 }}>
          <span
            className="material-symbols-outlined"
            style={{ fontSize: "18px", color: "var(--accent, #566500)", flexShrink: 0, marginTop: "2px" }}
            aria-hidden="true"
          >
            schedule
          </span>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: "0.75rem", color: "var(--ink-3, #525965)" }}>총 수업 시간</div>
            <div style={{ fontWeight: 600, color: "var(--ink, #121316)" }}>
              총 {course.totalMinutes ?? 60}분
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "flex-start", gap: "8px", minWidth: 0 }}>
          <span
            className="material-symbols-outlined"
            style={{ fontSize: "18px", color: "var(--accent, #566500)", flexShrink: 0, marginTop: "2px" }}
            aria-hidden="true"
          >
            calendar_month
          </span>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: "0.75rem", color: "var(--ink-3, #525965)" }}>진행 일정</div>
            <div style={{ fontWeight: 600, color: "var(--ink, #121316)" }}>
              {isGroupClass ? "그룹 일정 협의" : "1:1 일정 협의"}
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "flex-start", gap: "8px", minWidth: 0 }}>
          <span
            className="material-symbols-outlined"
            style={{ fontSize: "18px", color: "var(--accent, #566500)", flexShrink: 0, marginTop: "2px" }}
            aria-hidden="true"
          >
            location_on
          </span>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: "0.75rem", color: "var(--ink-3, #525965)" }}>진행 생활권</div>
            <div style={{ fontWeight: 600, color: "var(--ink, #121316)" }}>
              {resolvedLifeZone}
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "flex-start", gap: "8px", minWidth: 0 }}>
          <span
            className="material-symbols-outlined"
            style={{ fontSize: "18px", color: "var(--accent, #566500)", flexShrink: 0, marginTop: "2px" }}
            aria-hidden="true"
          >
            groups
          </span>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: "0.75rem", color: "var(--ink-3, #525965)" }}>수업 형태</div>
            <div style={{ fontWeight: 600, color: "var(--ink, #121316)" }}>
              {formatBadgeLabel}
            </div>
          </div>
        </div>
      </div>

      {/* 하단 액션 */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "12px",
          paddingTop: "4px",
        }}
      >
        <span style={{ fontSize: "0.8125rem", color: "var(--ink-3, #525965)" }}>
          학습자 수수료 0원 · 에스크로 안전 결제
        </span>

        <Link
          href={`/courses/${course.id}`}
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "6px",
            minHeight: "44px",
            padding: "10px 20px",
            borderRadius: "9999px",
            background: "var(--brand, #121316)",
            color: "#FFFFFF",
            fontSize: "0.875rem",
            fontWeight: 600,
            textDecoration: "none",
          }}
        >
          <span>{isGroupClass ? "수업 상세 및 그룹 참여" : "수업 상세 및 1:1 협의"}</span>
          <span className="material-symbols-outlined" style={{ fontSize: "16px" }} aria-hidden="true">
            arrow_forward
          </span>
        </Link>
      </div>
    </article>
  );
}

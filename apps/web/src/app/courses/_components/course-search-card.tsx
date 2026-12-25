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
        borderRadius: "16px",
        border: "1px solid var(--line, #E5E3DB)",
        boxShadow:
          "0 1px 2px rgba(20, 22, 26, 0.04), 0 8px 24px -16px rgba(20, 22, 26, 0.12)",
        display: "flex",
        flexDirection: "column",
        gap: "16px",
        wordBreak: "keep-all",
      }}
    >
      {/* 상단 배지 및 시간당 수강료 */}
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
                padding: "4px 10px",
                borderRadius: "9999px",
                background: "var(--surface-subtle, #F3F2EC)",
                color: "var(--ink-2, #4B5058)",
                fontSize: "0.8125rem",
                fontWeight: 500,
                border: "1px solid var(--line, #E5E3DB)",
              }}
            >
              {categoryLabel}
            </span>
          )}
          <span
            style={{
              padding: "4px 10px",
              borderRadius: "9999px",
              background: "var(--brand-soft, #E6F0EA)",
              color: "var(--brand, #1E5B45)",
              fontSize: "0.8125rem",
              fontWeight: 600,
            }}
          >
            {customTopic ?? subjectName}
          </span>
          <span
            style={{
              padding: "4px 10px",
              borderRadius: "9999px",
              background: isGroupClass
                ? "var(--brand, #1E5B45)"
                : "var(--surface-subtle, #F3F2EC)",
              color: isGroupClass ? "#FFFFFF" : "var(--ink, #14161A)",
              fontSize: "0.8125rem",
              fontWeight: 500,
              border: isGroupClass ? "1px solid var(--brand, #1E5B45)" : "1px solid var(--line, #E5E3DB)",
            }}
          >
            {formatBadgeLabel}
          </span>
          <FreelancerNotice variant="badge" />
          <VerificationBadges badges={tutorSummary?.verificationBadges} />
        </div>

        <div style={{ textAlign: "right", whiteSpace: "nowrap" }}>
          <span
            style={{
              fontSize: "1.25rem",
              fontWeight: 700,
              color: "var(--accent, #B45309)",
            }}
          >
            {course.askingPrice.toLocaleString()}원
          </span>
          <span
            style={{
              fontSize: "0.8125rem",
              color: "var(--ink-3, #6B7280)",
              marginLeft: "4px",
            }}
          >
            /시간
          </span>
        </div>
      </div>

      {/* 수업 제목 및 튜터 정보 */}
      <div style={{ display: "flex", alignItems: "flex-start", gap: "16px" }}>
        <div
          aria-hidden="true"
          style={{
            width: "48px",
            height: "48px",
            borderRadius: "50%",
            background: "var(--surface-subtle, #F3F2EC)",
            border: "1px solid var(--line, #E5E3DB)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            color: "var(--brand, #1E5B45)",
          }}
        >
          <span className="material-symbols-outlined" style={{ fontSize: "24px" }}>
            school
          </span>
        </div>

        <div style={{ flex: 1, minWidth: 0 }}>
          {customTopic && (
            <div
              style={{
                fontSize: "0.8125rem",
                fontWeight: 600,
                color: "var(--brand, #1E5B45)",
                marginBottom: "4px",
              }}
            >
              세부 주제: {customTopic}
            </div>
          )}
          <h2
            style={{
              fontSize: "1.25rem",
              fontWeight: 600,
              lineHeight: 1.4,
              color: "var(--ink, #14161A)",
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
          <p
            style={{
              fontSize: "0.875rem",
              color: "var(--ink-3, #6B7280)",
              margin: "4px 0 0 0",
            }}
          >
            {tutorDisplayName}
            {subject?.name && customTopic ? ` · ${subject.name}` : ""}
          </p>
        </div>
      </div>

      {/* 수업 설명 요약 */}
      {course.sampleDescription && (
        <p
          style={{
            fontSize: "0.9375rem",
            color: "var(--ink-2, #4B5058)",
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

      {/* 핵심 메타 정보 */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
          gap: "12px",
          padding: "12px 16px",
          borderRadius: "12px",
          background: "var(--surface-subtle, #F3F2EC)",
          border: "1px solid var(--line, #E5E3DB)",
          fontSize: "0.875rem",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <span
            className="material-symbols-outlined"
            style={{ fontSize: "18px", color: "var(--brand, #1E5B45)" }}
            aria-hidden="true"
          >
            schedule
          </span>
          <div>
            <div style={{ fontSize: "0.8125rem", color: "var(--ink-3, #6B7280)" }}>수업 시간</div>
            <div style={{ fontWeight: 600, color: "var(--ink, #14161A)" }}>
              {course.totalMinutes ?? 60}분 집중 ({isGroupClass ? "그룹 협의" : "1:1 협의"})
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <span
            className="material-symbols-outlined"
            style={{ fontSize: "18px", color: "var(--brand, #1E5B45)" }}
            aria-hidden="true"
          >
            location_on
          </span>
          <div>
            <div style={{ fontSize: "0.8125rem", color: "var(--ink-3, #6B7280)" }}>진행 생활권</div>
            <div style={{ fontWeight: 600, color: "var(--ink, #14161A)" }}>
              {resolvedLifeZone}
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <span
            className="material-symbols-outlined"
            style={{ fontSize: "18px", color: "var(--brand, #1E5B45)" }}
            aria-hidden="true"
          >
            groups
          </span>
          <div>
            <div style={{ fontSize: "0.8125rem", color: "var(--ink-3, #6B7280)" }}>수업 형태 · 정원</div>
            <div style={{ fontWeight: 600, color: "var(--ink, #14161A)" }}>
              {formatBadgeLabel}
            </div>
          </div>
        </div>
      </div>

      {/* 하단 액션 */}
      <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", paddingTop: "4px" }}>
        <Link
          href={`/courses/${course.id}`}
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "6px",
            padding: "10px 18px",
            borderRadius: "12px",
            background: "var(--brand, #1E5B45)",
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

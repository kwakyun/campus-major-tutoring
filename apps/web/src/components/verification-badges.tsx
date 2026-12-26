"use client";

import type { VerificationBadge } from "../lib/api-client";

/**
 * 인증 배지 공용 컴포넌트 (IMP-01-R2~R4).
 * 서버가 돌려준 verificationBadges만 그린다. 빈 배열이나 조회 실패(undefined)면 아무것도 그리지 않는다.
 */
const BADGE_LABELS: Record<string, string> = {
  school_enrollment: "재학 인증",
  major: "전공 인증",
  career: "경력 인증",
  certification: "자격 인증",
};

export function VerificationBadges({
  badges,
  size = "sm",
}: {
  badges?: VerificationBadge[] | null;
  size?: "sm" | "md";
}) {
  const verified = (badges ?? []).filter((b) => b.status === "verified" && BADGE_LABELS[b.type]);
  if (verified.length === 0) return null;
  const fontSize = size === "sm" ? "0.75rem" : "0.8125rem";
  return (
    <span style={{ display: "inline-flex", flexWrap: "wrap", gap: "6px" }}>
      {verified.map((b) => (
        <span
          key={b.type}
          data-testid="verification-badge"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "4px",
            padding: "2px 10px",
            borderRadius: "var(--radius-full)",
            background: "var(--positive-soft)",
            border: "1px solid var(--positive-border)",
            color: "var(--positive)",
            fontSize,
            fontWeight: 500,
            lineHeight: 1.4,
          }}
        >
          <span className="material-symbols-outlined" style={{ fontSize: "14px" }} aria-hidden="true">
            verified
          </span>
          {BADGE_LABELS[b.type]}
        </span>
      ))}
    </span>
  );
}

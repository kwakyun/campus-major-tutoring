"use client";

import { useEffect, useId, useState } from "react";
import {
  formatSeasonReferenceDate,
  formatShortVerificationCode,
  SEASON_BADGE_DISCLAIMER,
  SEASON_BADGE_INACTIVE_LABEL,
  type SeasonBadgeItem,
  type SeasonSummary,
} from "../lib/api/badge-claim";

export interface SeasonBadgeChipProps {
  season: SeasonSummary | null;
  badges: SeasonBadgeItem[];
}

function resolveTierIcon(tierCode: SeasonBadgeItem["tierCode"]): string {
  switch (tierCode) {
    case "SEASON_TOP_1":
    case "SEASON_TOP_5":
      return "workspace_premium";
    case "SEASON_TOP_15":
    case "SEASON_TOP_40":
      return "stars";
    default:
      return "event_available";
  }
}

export function SeasonBadgeChip({ season, badges }: SeasonBadgeChipProps) {
  const [selectedBadge, setSelectedBadge] = useState<SeasonBadgeItem | null>(null);
  const modalTitleId = useId();

  useEffect(() => {
    if (!selectedBadge) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setSelectedBadge(null);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [selectedBadge]);

  // 비공개 리허설(shadow) 모드 또는 시즌 정보 부재 시 배지를 표시하지 않는다.
  if (!season || season.activationStatus !== "active") {
    return null;
  }

  // 활성 시즌이지만 아직 활동 배지가 없는 교육자(신규·비활동): 중립 톤 + 아이콘 + 문구 병행
  if (!badges || badges.length === 0) {
    return (
      <div
        data-testid="season-badge-inactive"
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: "6px",
          padding: "5px 12px",
          borderRadius: "var(--radius-full)",
          background: "var(--surface-subtle)",
          border: "1px solid var(--line)",
          color: "var(--ink-2)",
          fontSize: "0.8125rem",
          fontWeight: 500,
          lineHeight: 1.5,
          wordBreak: "keep-all",
        }}
      >
        <span
          className="material-symbols-outlined"
          style={{ fontSize: "16px", color: "var(--ink-2)" }}
          aria-hidden="true"
        >
          schedule
        </span>
        <span>{SEASON_BADGE_INACTIVE_LABEL}</span>
      </div>
    );
  }

  const primaryBadge = badges.find((item) => item.seasonId === season.seasonId) ?? badges[0];
  const shortCode = selectedBadge ? formatShortVerificationCode(selectedBadge.anchorTxHash) : null;
  const referenceDate = selectedBadge
    ? formatSeasonReferenceDate(selectedBadge.anchoredAt ?? season.endsAt)
    : "-";

  return (
    <>
      <div
        data-testid="season-badge-chip"
        style={{
          display: "inline-flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "center",
          gap: "8px",
          padding: "8px 14px",
          borderRadius: "var(--radius-card)",
          background: "var(--brand-soft)",
          border: "1px solid var(--line)",
          color: "var(--ink)",
          wordBreak: "keep-all",
        }}
      >
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            color: "var(--brand)",
            fontSize: "0.875rem",
            fontWeight: 600,
            lineHeight: 1.4,
          }}
        >
          <span
            className="material-symbols-outlined"
            style={{ fontSize: "18px", color: "var(--brand)" }}
            aria-hidden="true"
          >
            {resolveTierIcon(primaryBadge.tierCode)}
          </span>
          <span>{primaryBadge.tierLabel}</span>
        </span>

        <span
          style={{
            fontSize: "0.8125rem",
            fontWeight: 500,
            color: "var(--ink-2)",
            lineHeight: 1.4,
          }}
        >
          {primaryBadge.seasonLabel}
          {primaryBadge.rankPercentile !== null ? ` · 상위 ${primaryBadge.rankPercentile}%` : ""}
        </span>

        {primaryBadge.verified && (
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
              padding: "2px 9px",
              borderRadius: "var(--radius-full)",
              background: "var(--positive-soft)",
              color: "var(--positive)",
              fontSize: "0.75rem",
              fontWeight: 500,
              lineHeight: 1.5,
            }}
          >
            <span
              className="material-symbols-outlined"
              style={{ fontSize: "14px" }}
              aria-hidden="true"
            >
              verified
            </span>
            <span>온체인 검증됨</span>
          </span>
        )}

        <button
          type="button"
          onClick={() => setSelectedBadge(primaryBadge)}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "4px",
            padding: "4px 10px",
            borderRadius: "var(--radius-control)",
            border: "1px solid var(--line-strong)",
            background: "var(--surface)",
            color: "var(--ink)",
            fontSize: "0.8125rem",
            fontWeight: 500,
            lineHeight: 1.4,
            cursor: "pointer",
            wordBreak: "keep-all",
          }}
        >
          <span
            className="material-symbols-outlined"
            style={{ fontSize: "15px", color: "var(--brand)" }}
            aria-hidden="true"
          >
            info
          </span>
          <span>왜 이 등급인지</span>
        </button>
      </div>

      {selectedBadge && (
        <div
          role="presentation"
          onClick={() => setSelectedBadge(null)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 100,
            background: "rgba(20, 22, 26, 0.48)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "20px",
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={modalTitleId}
            onClick={(event) => event.stopPropagation()}
            style={{
              width: "100%",
              maxWidth: "460px",
              background: "var(--surface)",
              borderRadius: "var(--radius-card)",
              border: "1px solid var(--line)",
              boxShadow: "var(--shadow-card)",
              padding: "24px",
              textAlign: "left",
              display: "flex",
              flexDirection: "column",
              gap: "16px",
              color: "var(--ink)",
              wordBreak: "keep-all",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "flex-start",
                justifyContent: "space-between",
                gap: "12px",
              }}
            >
              <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                <h3
                  id={modalTitleId}
                  style={{
                    margin: 0,
                    fontSize: "1.25rem",
                    fontWeight: 600,
                    color: "var(--ink)",
                    lineHeight: 1.4,
                  }}
                >
                  왜 이 등급인지
                </h3>
                <p
                  style={{
                    margin: 0,
                    fontSize: "0.875rem",
                    fontWeight: 500,
                    color: "var(--brand)",
                    lineHeight: 1.5,
                  }}
                >
                  {selectedBadge.seasonLabel} · {selectedBadge.tierLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBadge(null)}
                aria-label="닫기"
                style={{
                  border: "1px solid var(--line)",
                  background: "var(--surface-subtle)",
                  color: "var(--ink-2)",
                  width: "32px",
                  height: "32px",
                  borderRadius: "var(--radius-full)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                  flexShrink: 0,
                }}
              >
                <span className="material-symbols-outlined" style={{ fontSize: "18px" }} aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            <ul
              style={{
                margin: 0,
                padding: "14px 16px",
                listStyle: "none",
                background: "var(--surface-subtle)",
                borderRadius: "var(--radius-control)",
                border: "1px solid var(--line)",
                display: "flex",
                flexDirection: "column",
                gap: "8px",
                fontSize: "0.9375rem",
                fontWeight: 400,
                color: "var(--ink)",
                lineHeight: 1.6,
              }}
            >
              <li style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <span
                  className="material-symbols-outlined"
                  style={{ fontSize: "18px", color: "var(--brand)", flexShrink: 0 }}
                  aria-hidden="true"
                >
                  check_circle
                </span>
                <span>이번 시즌 완료 수업 {selectedBadge.completedCount}건</span>
              </li>
              <li style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <span
                  className="material-symbols-outlined"
                  style={{ fontSize: "18px", color: "var(--brand)", flexShrink: 0 }}
                  aria-hidden="true"
                >
                  leaderboard
                </span>
                <span>
                  {selectedBadge.rankPercentile !== null
                    ? `같은 생활권 활동 튜터 중 상위 ${selectedBadge.rankPercentile}%`
                    : "이번 시즌 활동 기준 충족"}
                </span>
              </li>
              <li style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <span
                  className="material-symbols-outlined"
                  style={{ fontSize: "18px", color: "var(--brand)", flexShrink: 0 }}
                  aria-hidden="true"
                >
                  calendar_today
                </span>
                <span>
                  정책 버전 {season.policyVersion} · 기준일 {referenceDate}
                </span>
              </li>
            </ul>

            <p
              style={{
                margin: 0,
                padding: "12px 14px",
                borderRadius: "var(--radius-control)",
                background: "var(--brand-soft)",
                color: "var(--ink)",
                fontSize: "0.875rem",
                fontWeight: 500,
                lineHeight: 1.6,
              }}
            >
              {SEASON_BADGE_DISCLAIMER}
            </p>

            <details
              style={{
                borderTop: "1px solid var(--line)",
                paddingTop: "12px",
                fontSize: "0.8125rem",
                color: "var(--ink-2)",
              }}
            >
              <summary
                style={{
                  cursor: "pointer",
                  fontWeight: 500,
                  color: "var(--ink-2)",
                  lineHeight: 1.5,
                }}
              >
                활동 기록 확인
              </summary>
              <div
                style={{
                  marginTop: "10px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "6px",
                  fontSize: "0.8125rem",
                  color: "var(--ink-2)",
                  lineHeight: 1.5,
                }}
              >
                <div>정책 버전: {season.policyVersion}</div>
                <div>
                  검증 상태: {selectedBadge.verified ? "온체인 검증됨" : "기록 대기"}
                </div>
                {shortCode && <div>검증 번호: {shortCode}</div>}
                {selectedBadge.explorerUrl && (
                  <a
                    href={selectedBadge.explorerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "4px",
                      marginTop: "4px",
                      color: "var(--brand)",
                      fontWeight: 600,
                      textDecoration: "underline",
                    }}
                  >
                    외부 원장에서 기록 확인 ↗
                  </a>
                )}
              </div>
            </details>

            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button
                type="button"
                onClick={() => setSelectedBadge(null)}
                className="cmt-button cmt-button--primary cmt-button--sm"
              >
                확인
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

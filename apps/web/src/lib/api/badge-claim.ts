import { apiEndpoint } from "../generated/api-operations";
import { request } from "./http";
import {
  SEASON_BADGE_NAMES,
  SEASON_BADGE_PERCENTILE_LABELS,
  type SeasonBadgePercentileLabel,
  type SeasonBadgeTierName,
} from "./v5-types";

export {
  SEASON_BADGE_NAMES,
  SEASON_BADGE_PERCENTILE_LABELS,
  type SeasonBadgePercentileLabel,
  type SeasonBadgeTierName,
};

export type SeasonSummaryStatus = "planned" | "open" | "closed" | "snapshot" | "anchored";
export type SeasonActivationStatus = "shadow" | "active";
export type SeasonBadgeTierCode =
  | "SEASON_TOP_1"
  | "SEASON_TOP_5"
  | "SEASON_TOP_15"
  | "SEASON_TOP_40"
  | "SEASON_ACTIVE";

export interface SeasonSummary {
  seasonId: string;
  label: string;
  startsAt: string;
  endsAt: string;
  status: SeasonSummaryStatus;
  policyVersion: string;
  totalEligible: number | null;
  anchorTxHash: string | null;
  explorerUrl: string | null;
  activationStatus: SeasonActivationStatus;
}

export interface SeasonBadgeItem {
  seasonId: string;
  seasonLabel: string;
  tierCode: SeasonBadgeTierCode;
  tierName?: SeasonBadgeTierName;
  percentileLabel?: SeasonBadgePercentileLabel;
  tierLabel: string;
  rankPercentile: number | null;
  completedCount: number;
  verified: boolean;
  anchoredAt: string | null;
  anchorTxHash: string | null;
  explorerUrl: string | null;
}

export interface SeasonBadgeList {
  items: SeasonBadgeItem[];
}

export const SEASON_BADGE_DISCLAIMER =
  "이번 시즌 활동량 기준 상대 순위이며, 교육 품질 점수가 아닙니다. 수수료 감면이나 금전적 혜택과는 연동되지 않습니다.";

export const SEASON_BADGE_INACTIVE_LABEL = "이번 시즌 활동 대기";

export function formatSeasonBadgeDisplayLabel(
  badge: Pick<SeasonBadgeItem, "tierName" | "percentileLabel" | "tierLabel">,
): string {
  if (badge.tierName && badge.percentileLabel) {
    return `${badge.tierName} · ${badge.percentileLabel}`;
  }
  return badge.tierLabel;
}

export function formatShortVerificationCode(code: string | null): string | null {
  if (!code) return null;
  const trimmed = code.trim();
  if (trimmed.length <= 16) return trimmed;
  return `${trimmed.slice(0, 10)}…${trimmed.slice(-6)}`;
}

export function formatSeasonReferenceDate(iso: string | null | undefined): string {
  if (!iso) return "-";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "-";
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}.${month}.${day}`;
}

export async function getCurrentSeason(): Promise<SeasonSummary> {
  return request<SeasonSummary>(apiEndpoint("GET /seasons/current"));
}

export async function getTutorSeasonBadges(tutorId: string): Promise<SeasonBadgeList> {
  return request<SeasonBadgeList>(apiEndpoint("GET /tutors/{id}/season-badges", { id: tutorId }));
}

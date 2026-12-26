export const SEASON_BADGE_TIER_CODES = [
  "SEASON_TOP_1",
  "SEASON_TOP_5",
  "SEASON_TOP_15",
  "SEASON_TOP_40",
  "SEASON_ACTIVE",
] as const;
export type SeasonBadgeTierCode = (typeof SEASON_BADGE_TIER_CODES)[number];

export const SEASON_BADGE_NAMES = ["메이트", "튜터", "프로", "펠로우", "마스터"] as const;
export type SeasonBadgeTierName = (typeof SEASON_BADGE_NAMES)[number];

export const SEASON_BADGE_PERCENTILE_LABELS = [
  "활동 중",
  "상위 40%",
  "상위 15%",
  "상위 5%",
  "상위 1%",
] as const;
export type SeasonBadgePercentileLabel = (typeof SEASON_BADGE_PERCENTILE_LABELS)[number];

export interface SeasonBadgeTierMeta {
  onChainTierCode: 1 | 2 | 3 | 4 | 5;
  name: SeasonBadgeTierName;
  percentileLabel: SeasonBadgePercentileLabel;
  displayLabel: string;
  /** V4 정책 해시(SEASON_BADGE_POLICY_V1_HASH) 불변 유지를 위해 기존 라벨을 보존한다. 공개 표시에는 displayLabel을 사용한다. */
  label: string;
  topRatioPercent: number | null;
}

/**
 * 금속 등급명(브론즈·실버·골드·다이아·플래티넘) 금지 — V3 수수료 등급과의 문자열 충돌 방지(D-C2, D-V51-4).
 * onChainTierCode: 계약 enum 값(1..5). 컨트랙트 고정값이므로 바꾸지 않는다.
 */
export const SEASON_BADGE_TIER_META: Readonly<Record<SeasonBadgeTierCode, SeasonBadgeTierMeta>> = {
  SEASON_TOP_1: {
    onChainTierCode: 5,
    name: "마스터",
    percentileLabel: "상위 1%",
    displayLabel: "마스터 · 상위 1%",
    label: "시즌 상위 1%",
    topRatioPercent: 1,
  },
  SEASON_TOP_5: {
    onChainTierCode: 4,
    name: "펠로우",
    percentileLabel: "상위 5%",
    displayLabel: "펠로우 · 상위 5%",
    label: "시즌 상위 5%",
    topRatioPercent: 5,
  },
  SEASON_TOP_15: {
    onChainTierCode: 3,
    name: "프로",
    percentileLabel: "상위 15%",
    displayLabel: "프로 · 상위 15%",
    label: "시즌 상위 15%",
    topRatioPercent: 15,
  },
  SEASON_TOP_40: {
    onChainTierCode: 2,
    name: "튜터",
    percentileLabel: "상위 40%",
    displayLabel: "튜터 · 상위 40%",
    label: "시즌 상위 40%",
    topRatioPercent: 40,
  },
  SEASON_ACTIVE: {
    onChainTierCode: 1,
    name: "메이트",
    percentileLabel: "활동 중",
    displayLabel: "메이트 · 활동 중",
    label: "시즌 활동",
    topRatioPercent: null,
  },
};

/** D-C2: 활동 튜터 30명 이상부터 비율제 활성. 미만이면 shadow(비공개 리허설)만 */
export const SEASON_BADGE_ACTIVATION_MIN_TUTORS = 30;
export const SEASON_BADGE_DISCLAIMER =
  "이번 시즌 활동량 기준 상대 순위이며, 교육 품질 점수가 아닙니다.";
export const SEASON_BADGE_INACTIVE_LABEL = "이번 시즌 활동 대기";

/** 온체인 seasonId 매핑: 2027-S1 → 20271, 2027-S2 → 20272, 2027-W → 20270 */
export function toOnChainSeasonId(seasonId: string): number {
  const m = /^(\d{4})-(S[12]|W)$/.exec(seasonId);
  if (!m) throw new Error(`Invalid seasonId: ${seasonId}`);
  const year = Number(m[1]);
  const term = m[2] === "S1" ? 1 : m[2] === "S2" ? 2 : 0;
  return year * 10 + term;
}

import { keccak256, toBytes } from "viem";
import {
  SEASON_BADGE_ACTIVATION_MIN_TUTORS,
  SEASON_BADGE_DISCLAIMER,
  SEASON_BADGE_INACTIVE_LABEL,
  SEASON_BADGE_TIER_META,
  type SeasonBadgeTierCode,
} from "../../../common/ports/season-badge.types";

export const SEASON_BADGE_POLICY_VERSION = "season-badge-v1" as const;

export interface SeasonBadgeTierPolicyEntry {
  tierCode: SeasonBadgeTierCode;
  onChainTierCode: 1 | 2 | 3 | 4 | 5;
  label: string;
  topRatioPercent: number | null;
}

export interface SeasonBadgePolicy {
  version: string;
  activationMinTutors: number;
  disclaimer: string;
  inactiveLabel: string;
  feeDiscountCoupled: false;
  tiers: SeasonBadgeTierPolicyEntry[];
  eligibility: {
    minCompletedBookings: number;
    maxOpenDisputes: number;
  };
  weights: {
    durationMinutesBase: number;
    durationWeightCap: number;
    newLearnerPairWeight: number;
    repeatLearnerPairWeight: number;
    repeatPairFullWeightLimit: number;
  };
  exclusions: string[];
  graceRules: {
    disputeResolutionWindowDays: number;
    postSeasonAuditWindowDays: number;
  };
  abuseGuard: {
    spikeMaxDailySessions: number;
    spikeTwoHourBurstSessions: number;
    multiAccountThirtyMinUniqueLearners: number;
    shortSessionMinutesThreshold: number;
    shortSessionMultiLearnerDailyLimit: number;
    topManualReviewRatioPercent: number;
  };
  legalMemo: {
    notLegalAdvice: true;
    transferable: false;
    freeOfCharge: true;
    paymentInstrument: false;
    tradingEnabled: false;
    monetaryValue: false;
  };
}

/**
 * V1 정책 정의 (policyHash 산출 대상).
 * - D-V51-4 / AC-E7: 공개 표시 명칭(meta.name · meta.percentileLabel · meta.displayLabel)은
 *   표시 메타이며 정책 해시 대상이 아니다. 기존 `SEASON_BADGE_POLICY_V1_HASH` 불변을 보장하기 위해
 *   tiers[].label에는 기존 `meta.label`을 유지한다.
 */
export const SEASON_BADGE_POLICY_V1: Readonly<SeasonBadgePolicy> = Object.freeze<SeasonBadgePolicy>({
  version: SEASON_BADGE_POLICY_VERSION,
  activationMinTutors: SEASON_BADGE_ACTIVATION_MIN_TUTORS,
  disclaimer: SEASON_BADGE_DISCLAIMER,
  inactiveLabel: SEASON_BADGE_INACTIVE_LABEL,
  feeDiscountCoupled: false,
  tiers: [
    {
      tierCode: "SEASON_TOP_1",
      onChainTierCode: SEASON_BADGE_TIER_META.SEASON_TOP_1.onChainTierCode,
      label: SEASON_BADGE_TIER_META.SEASON_TOP_1.label,
      topRatioPercent: SEASON_BADGE_TIER_META.SEASON_TOP_1.topRatioPercent,
    },
    {
      tierCode: "SEASON_TOP_5",
      onChainTierCode: SEASON_BADGE_TIER_META.SEASON_TOP_5.onChainTierCode,
      label: SEASON_BADGE_TIER_META.SEASON_TOP_5.label,
      topRatioPercent: SEASON_BADGE_TIER_META.SEASON_TOP_5.topRatioPercent,
    },
    {
      tierCode: "SEASON_TOP_15",
      onChainTierCode: SEASON_BADGE_TIER_META.SEASON_TOP_15.onChainTierCode,
      label: SEASON_BADGE_TIER_META.SEASON_TOP_15.label,
      topRatioPercent: SEASON_BADGE_TIER_META.SEASON_TOP_15.topRatioPercent,
    },
    {
      tierCode: "SEASON_TOP_40",
      onChainTierCode: SEASON_BADGE_TIER_META.SEASON_TOP_40.onChainTierCode,
      label: SEASON_BADGE_TIER_META.SEASON_TOP_40.label,
      topRatioPercent: SEASON_BADGE_TIER_META.SEASON_TOP_40.topRatioPercent,
    },
    {
      tierCode: "SEASON_ACTIVE",
      onChainTierCode: SEASON_BADGE_TIER_META.SEASON_ACTIVE.onChainTierCode,
      label: SEASON_BADGE_TIER_META.SEASON_ACTIVE.label,
      topRatioPercent: SEASON_BADGE_TIER_META.SEASON_ACTIVE.topRatioPercent,
    },
  ],
  eligibility: {
    minCompletedBookings: 1,
    maxOpenDisputes: 0,
  },
  weights: {
    durationMinutesBase: 60,
    durationWeightCap: 1.0,
    newLearnerPairWeight: 1.0,
    repeatLearnerPairWeight: 0.5,
    repeatPairFullWeightLimit: 2,
  },
  exclusions: ["canceled", "refunded", "open_dispute"],
  graceRules: {
    disputeResolutionWindowDays: 7,
    postSeasonAuditWindowDays: 3,
  },
  abuseGuard: {
    spikeMaxDailySessions: 6,
    spikeTwoHourBurstSessions: 4,
    multiAccountThirtyMinUniqueLearners: 5,
    shortSessionMinutesThreshold: 15,
    shortSessionMultiLearnerDailyLimit: 5,
    topManualReviewRatioPercent: 5,
  },
  legalMemo: {
    notLegalAdvice: true,
    transferable: false,
    freeOfCharge: true,
    paymentInstrument: false,
    tradingEnabled: false,
    monetaryValue: false,
  },
});

function sortKeysDeep(value: unknown): unknown {
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sortKeysDeep(item));
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

  const sorted: Record<string, unknown> = {};
  for (const [key, val] of entries) {
    sorted[key] = sortKeysDeep(val);
  }
  return sorted;
}

/**
 * 키 정렬을 강제한 결정론적 Canonical JSON 직렬화.
 */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortKeysDeep(value));
}

/**
 * 시즌 정책 해시: keccak256(toBytes(canonicalJson(policy)))
 * 동일 정책이면 키 순서와 무관하게 항상 같은 해시를 반환하며, 정책 변경 시 해시가 바뀐다.
 */
export function computePolicyHash(policy: unknown): `0x${string}` {
  return keccak256(toBytes(canonicalJson(policy)));
}

export const SEASON_BADGE_POLICY_V1_HASH: `0x${string}` = computePolicyHash(SEASON_BADGE_POLICY_V1);

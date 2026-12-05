export type TutorTier = "standard" | "bronze" | "silver" | "gold";

export const BASE_TUTOR_FEE_BPS = 1500;

export interface TutorTierPolicyRule {
  tier: TutorTier;
  tierLabel: string;
  stepDiscountBps: number;
  discountBps: number;
  effectiveFeeBps: number;
  minCompletedCount: number;
  minAverageRating: number;
}

export interface NextTutorTierInfo {
  tier: TutorTier;
  tierLabel: string;
  discountBps: number;
  effectiveFeeBps: number;
  requiredCompletedCount: number;
  requiredAverageRating: number;
}

export interface TutorTierSummary {
  tutorId: string;
  tier: TutorTier;
  tierLabel: string;
  baseFeeBps: number;
  discountBps: number;
  effectiveFeeBps: number;
  completedCount: number;
  averageRating: number | null;
  nextTier: NextTutorTierInfo | null;
}

/**
 * 튜터 등급별 누적 수수료 감면 정책 테이블 (순수 상수).
 *
 * - 기본 수수료: 15% (1500 bps)
 * - 일반(standard): 감면 없음 -> 15% (1500 bps)
 * - 브론즈(bronze): +2% 감면 (누적 2%) -> 13% (1300 bps) | 완료 3건+ & 평점 4.0+
 * - 실버(silver): +3% 추가 (누적 5%) -> 10% (1000 bps) | 완료 10건+ & 평점 4.3+
 * - 골드(gold): +5% 추가 (누적 10%) -> 5% (500 bps) | 완료 25건+ & 평점 4.6+
 */
export const TUTOR_TIER_TABLE: readonly TutorTierPolicyRule[] = [
  {
    tier: "standard",
    tierLabel: "일반",
    stepDiscountBps: 0,
    discountBps: 0,
    effectiveFeeBps: 1500,
    minCompletedCount: 0,
    minAverageRating: 0,
  },
  {
    tier: "bronze",
    tierLabel: "브론즈",
    stepDiscountBps: 200,
    discountBps: 200,
    effectiveFeeBps: 1300,
    minCompletedCount: 3,
    minAverageRating: 4.0,
  },
  {
    tier: "silver",
    tierLabel: "실버",
    stepDiscountBps: 300,
    discountBps: 500,
    effectiveFeeBps: 1000,
    minCompletedCount: 10,
    minAverageRating: 4.3,
  },
  {
    tier: "gold",
    tierLabel: "골드",
    stepDiscountBps: 500,
    discountBps: 1000,
    effectiveFeeBps: 500,
    minCompletedCount: 25,
    minAverageRating: 4.6,
  },
];

export function getTutorTierRule(tier: TutorTier): TutorTierPolicyRule {
  return TUTOR_TIER_TABLE.find((rule) => rule.tier === tier) ?? TUTOR_TIER_TABLE[0];
}

export function resolveTutorTierRule(
  completedCount: number,
  averageRating: number | null,
): TutorTierPolicyRule {
  const safeCount = Math.max(0, Math.floor(completedCount));
  for (let i = TUTOR_TIER_TABLE.length - 1; i >= 0; i -= 1) {
    const rule = TUTOR_TIER_TABLE[i];
    if (safeCount < rule.minCompletedCount) {
      continue;
    }
    if (rule.minAverageRating === 0) {
      return rule;
    }
    if (averageRating !== null && Number.isFinite(averageRating) && averageRating >= rule.minAverageRating) {
      return rule;
    }
  }
  return TUTOR_TIER_TABLE[0];
}

export function getNextTutorTierInfo(currentTier: TutorTier): NextTutorTierInfo | null {
  const idx = TUTOR_TIER_TABLE.findIndex((rule) => rule.tier === currentTier);
  if (idx < 0 || idx >= TUTOR_TIER_TABLE.length - 1) {
    return null;
  }
  const next = TUTOR_TIER_TABLE[idx + 1];
  return {
    tier: next.tier,
    tierLabel: next.tierLabel,
    discountBps: next.discountBps,
    effectiveFeeBps: next.effectiveFeeBps,
    requiredCompletedCount: next.minCompletedCount,
    requiredAverageRating: next.minAverageRating,
  };
}

export function evaluateTutorTier(input: {
  tutorId: string;
  completedCount: number;
  averageRating: number | null;
}): TutorTierSummary {
  const completedCount = Math.max(0, Math.floor(input.completedCount));
  const averageRating =
    input.averageRating !== null && Number.isFinite(input.averageRating)
      ? Math.round(input.averageRating * 10) / 10
      : null;
  const rule = resolveTutorTierRule(completedCount, averageRating);

  return {
    tutorId: input.tutorId,
    tier: rule.tier,
    tierLabel: rule.tierLabel,
    baseFeeBps: BASE_TUTOR_FEE_BPS,
    discountBps: rule.discountBps,
    effectiveFeeBps: rule.effectiveFeeBps,
    completedCount,
    averageRating,
    nextTier: getNextTutorTierInfo(rule.tier),
  };
}

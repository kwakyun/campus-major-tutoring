import { randomUUID } from "node:crypto";
import {
  SEASON_BADGE_TIER_CODES,
  SEASON_BADGE_TIER_META,
  type SeasonBadgeTierCode,
} from "../../../common/ports/season-badge.types";
import {
  buildSortedMerkleTree,
  computeSeasonBadgeLeaf,
  computeTutorPseudoId,
} from "../merkle/season-merkle";
import {
  computePolicyHash,
  SEASON_BADGE_POLICY_V1,
  type SeasonBadgePolicy,
} from "../policy/season-badge-policy";
import { parseSeasonDefinition } from "../policy/season-calendar";
import type {
  AbuseHoldReason,
  ComputedSeasonSnapshotBundle,
  ComputedTutorAward,
  HeldTutorEntry,
  SeasonBookingActivity,
  SeasonReviewActivity,
  SeasonTierDistributionItem,
} from "./badge-ledger.types";

const TWO_HOURS_MS = 2 * 60 * 60 * 1000;
const THIRTY_MINUTES_MS = 30 * 60 * 1000;

export interface ComputeSeasonSnapshotInput {
  seasonId: string;
  bookings: readonly SeasonBookingActivity[];
  reviews?: readonly SeasonReviewActivity[];
  rehearsal?: boolean;
  policy?: SeasonBadgePolicy;
  pseudoPepper?: string;
  computedAt?: string;
  snapshotId?: string;
}

interface TutorActivityAccumulator {
  tutorId: string;
  bookings: SeasonBookingActivity[];
  completedCount: number;
  uniqueLearnerCount: number;
  weightedScore: number;
  holdReasons: AbuseHoldReason[];
}

function roundScore(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function detectAbuseHoldReasons(
  bookings: readonly SeasonBookingActivity[],
  policy: SeasonBadgePolicy,
): AbuseHoldReason[] {
  const reasons = new Set<AbuseHoldReason>();
  const sorted = [...bookings].sort(
    (a, b) => Date.parse(a.completedAt) - Date.parse(b.completedAt) || a.bookingId.localeCompare(b.bookingId),
  );

  // 1) 일별 급증 감지 및 단시간 다계정 패턴 감지
  const dailyCounts = new Map<string, number>();
  const dailyShortSessionLearners = new Map<string, Set<string>>();

  for (const booking of sorted) {
    if (booking.suspiciousMultiAccount) {
      reasons.add("MULTI_ACCOUNT_SIGNAL");
    }

    const dayKey = new Date(booking.completedAt).toISOString().slice(0, 10);
    const nextDaily = (dailyCounts.get(dayKey) ?? 0) + 1;
    dailyCounts.set(dayKey, nextDaily);
    if (nextDaily >= policy.abuseGuard.spikeMaxDailySessions) {
      reasons.add("ACTIVITY_SPIKE");
    }

    if (booking.totalMinutes <= policy.abuseGuard.shortSessionMinutesThreshold) {
      let shortSet = dailyShortSessionLearners.get(dayKey);
      if (!shortSet) {
        shortSet = new Set<string>();
        dailyShortSessionLearners.set(dayKey, shortSet);
      }
      shortSet.add(booking.learnerId);
      if (shortSet.size >= policy.abuseGuard.shortSessionMultiLearnerDailyLimit) {
        reasons.add("MULTI_ACCOUNT_SIGNAL");
      }
    }
  }

  // 2) 슬라이딩 윈도우: 2시간 내 급증 / 30분 내 다수 고유 학습자 집중
  for (let i = 0; i < sorted.length; i += 1) {
    const startMs = Date.parse(sorted[i].completedAt);
    let twoHourCount = 0;
    const thirtyMinLearners = new Set<string>();

    for (let j = i; j < sorted.length; j += 1) {
      const currMs = Date.parse(sorted[j].completedAt);
      const diff = currMs - startMs;
      if (diff <= TWO_HOURS_MS) {
        twoHourCount += 1;
      }
      if (diff <= THIRTY_MINUTES_MS) {
        thirtyMinLearners.add(sorted[j].learnerId);
      }
      if (diff > TWO_HOURS_MS) {
        break;
      }
    }

    if (twoHourCount >= policy.abuseGuard.spikeTwoHourBurstSessions) {
      reasons.add("ACTIVITY_SPIKE");
    }
    if (thirtyMinLearners.size >= policy.abuseGuard.multiAccountThirtyMinUniqueLearners) {
      reasons.add("MULTI_ACCOUNT_SIGNAL");
    }
  }

  return [...reasons];
}

function assignTierCode(rank: number, totalEligible: number): SeasonBadgeTierCode {
  const top1Cutoff = Math.max(1, Math.ceil(totalEligible * 0.01));
  const top5Cutoff = Math.max(top1Cutoff, Math.ceil(totalEligible * 0.05));
  const top15Cutoff = Math.max(top5Cutoff, Math.ceil(totalEligible * 0.15));
  const top40Cutoff = Math.max(top15Cutoff, Math.ceil(totalEligible * 0.4));

  if (rank <= top1Cutoff) return "SEASON_TOP_1";
  if (rank <= top5Cutoff) return "SEASON_TOP_5";
  if (rank <= top15Cutoff) return "SEASON_TOP_15";
  if (rank <= top40Cutoff) return "SEASON_TOP_40";
  return "SEASON_ACTIVE";
}

/**
 * 오프체인 시즌 스냅샷 계산기 (순수 함수).
 * - V3 수수료 감면(1500/1300/1000/500 bps)과 완전 분리
 * - 활동 조건: 시즌 내 완료 1건+ 및 미해결 분쟁 0
 * - 가중치: min(1, totalMinutes/60) * (동일 학습자-튜터 쌍 2회까지 1.0, 2회 초과 0.5)
 * - 제외: 취소·환불·미해결 분쟁
 * - 어뷰징 가드: 급증·다계정 신호 -> held(보류) 목록 분리
 * - shadow 모드: activityTutorCount < 30이면 rehearsal=true 강제 (공개 배지 0건)
 */
export function computeSeasonSnapshot(
  input: ComputeSeasonSnapshotInput,
): ComputedSeasonSnapshotBundle {
  const policy = input.policy ?? SEASON_BADGE_POLICY_V1;
  const policyHash = computePolicyHash(policy);
  const season = parseSeasonDefinition(input.seasonId);
  const startMs = Date.parse(season.startsAt);
  const endMs = Date.parse(season.endsAt);

  // 1) 시즌 기간 내 예약 필터 및 미해결 분쟁 보유 튜터 식별
  const tutorsWithOpenDispute = new Set<string>();
  const validBookingsByTutor = new Map<string, SeasonBookingActivity[]>();

  for (const booking of input.bookings) {
    const ts = Date.parse(booking.completedAt);
    if (Number.isNaN(ts) || ts < startMs || ts > endMs) {
      continue;
    }
    if (booking.hasOpenDispute) {
      tutorsWithOpenDispute.add(booking.tutorId);
      continue;
    }
    if (booking.status !== "completed" || booking.refunded) {
      continue;
    }

    const list = validBookingsByTutor.get(booking.tutorId) ?? [];
    list.push(booking);
    validBookingsByTutor.set(booking.tutorId, list);
  }

  // 2) 튜터별 가중 활동 점수 계산 및 어뷰징 가드 판정
  const eligibleAccumulators: TutorActivityAccumulator[] = [];
  const heldTutors: HeldTutorEntry[] = [];

  for (const [tutorId, tutorBookings] of validBookingsByTutor.entries()) {
    if (tutorsWithOpenDispute.has(tutorId)) {
      continue;
    }
    if (tutorBookings.length < policy.eligibility.minCompletedBookings) {
      continue;
    }

    const ordered = [...tutorBookings].sort(
      (a, b) => Date.parse(a.completedAt) - Date.parse(b.completedAt) || a.bookingId.localeCompare(b.bookingId),
    );

    const pairCounts = new Map<string, number>();
    const uniqueLearners = new Set<string>();
    let totalScore = 0;

    for (const booking of ordered) {
      uniqueLearners.add(booking.learnerId);
      const pairCount = (pairCounts.get(booking.learnerId) ?? 0) + 1;
      pairCounts.set(booking.learnerId, pairCount);

      const durationWeight = Math.min(
        policy.weights.durationWeightCap,
        Math.max(0, booking.totalMinutes) / policy.weights.durationMinutesBase,
      );
      const pairWeight =
        pairCount <= policy.weights.repeatPairFullWeightLimit
          ? policy.weights.newLearnerPairWeight
          : policy.weights.repeatLearnerPairWeight;

      totalScore += durationWeight * pairWeight;
    }

    const weightedScore = roundScore(totalScore);
    const holdReasons = detectAbuseHoldReasons(ordered, policy);

    if (holdReasons.length > 0) {
      heldTutors.push({
        tutorId,
        reasons: holdReasons,
        completedCount: ordered.length,
        weightedScore,
      });
    } else {
      eligibleAccumulators.push({
        tutorId,
        bookings: ordered,
        completedCount: ordered.length,
        uniqueLearnerCount: uniqueLearners.size,
        weightedScore,
        holdReasons: [],
      });
    }
  }

  heldTutors.sort((a, b) => a.tutorId.localeCompare(b.tutorId));

  // 3) 적격 활동 튜터 정렬 (결정론적 tie-breaker 포함)
  eligibleAccumulators.sort(
    (a, b) =>
      b.weightedScore - a.weightedScore ||
      b.uniqueLearnerCount - a.uniqueLearnerCount ||
      b.completedCount - a.completedCount ||
      a.tutorId.localeCompare(b.tutorId),
  );

  const activityTutorCount = eligibleAccumulators.length + heldTutors.length;
  const totalEligible = eligibleAccumulators.length;
  const isShadow = activityTutorCount < policy.activationMinTutors;
  const rehearsal = isShadow ? true : Boolean(input.rehearsal);

  // 4) 백분위 등급 배정 및 PII 0 리프 생성
  const countsByTier = new Map<SeasonBadgeTierCode, number>(
    SEASON_BADGE_TIER_CODES.map((code) => [code, 0]),
  );

  const preliminaryAwards = eligibleAccumulators.map((acc, idx) => {
    const rank = idx + 1;
    const rankPercentile = Math.round(((rank / totalEligible) * 100) * 100) / 100;
    const tierCode = assignTierCode(rank, totalEligible);
    const meta = SEASON_BADGE_TIER_META[tierCode];
    countsByTier.set(tierCode, (countsByTier.get(tierCode) ?? 0) + 1);

    const tutorPseudoId = computeTutorPseudoId({
      seasonId: season.seasonId,
      tutorId: acc.tutorId,
      pepper: input.pseudoPepper,
    });
    const leaf = computeSeasonBadgeLeaf({
      seasonIdOnChain: season.seasonIdOnChain,
      tutorPseudoId,
      tierCode,
    });

    const requiresManualReview =
      rankPercentile <= policy.abuseGuard.topManualReviewRatioPercent ||
      tierCode === "SEASON_TOP_1" ||
      tierCode === "SEASON_TOP_5";

    return {
      tutorId: acc.tutorId,
      tutorPseudoId,
      tierCode,
      onChainTierCode: meta.onChainTierCode,
      tierName: meta.name,
      percentileLabel: meta.percentileLabel,
      tierLabel: meta.displayLabel,
      rank,
      rankPercentile,
      completedCount: acc.completedCount,
      uniqueLearnerCount: acc.uniqueLearnerCount,
      weightedScore: acc.weightedScore,
      requiresManualReview,
      leaf,
    };
  });

  // 5) Sorted-pair 머클 트리 빌드 및 증명 부착
  const tree = buildSortedMerkleTree(preliminaryAwards.map((a) => a.leaf));
  const awards: ComputedTutorAward[] = preliminaryAwards.map((a) => ({
    ...a,
    merkleProof: tree.proofsByLeaf[a.leaf.toLowerCase()] ?? [],
  }));

  const distribution: SeasonTierDistributionItem[] = SEASON_BADGE_TIER_CODES.map((tierCode) => ({
    tierCode,
    count: countsByTier.get(tierCode) ?? 0,
  }));

  const computedAt = input.computedAt ?? new Date().toISOString();
  const snapshotId = input.snapshotId ?? `snap-${season.seasonId}-${randomUUID().slice(0, 8)}`;

  return {
    seasonIdOnChain: season.seasonIdOnChain,
    seasonLabel: season.label,
    snapshot: {
      seasonId: season.seasonId,
      snapshotId,
      status: "computed",
      rehearsal,
      activityTutorCount,
      totalEligible,
      merkleRoot: tree.root,
      policyVersion: policy.version,
      policyHash,
      computedAt,
      heldCount: heldTutors.length,
      distribution,
      anchor: null,
    },
    awards,
    heldTutors,
  };
}

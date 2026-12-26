import type {
  SeasonBadgePercentileLabel,
  SeasonBadgeTierCode,
  SeasonBadgeTierName,
} from "../../../common/ports/season-badge.types";

export type SeasonSummaryStatus = "planned" | "open" | "closed" | "snapshot" | "anchored";
export type SeasonActivationStatus = "shadow" | "active";
export type SeasonSnapshotStatus = "computed" | "anchored";
export type AbuseHoldReason = "ACTIVITY_SPIKE" | "MULTI_ACCOUNT_SIGNAL";

export interface SeasonSummaryResponse {
  seasonId: string;
  label: string;
  startsAt: string;
  endsAt: string;
  status: SeasonSummaryStatus;
  policyVersion: string;
  policyHash: string;
  totalEligible: number | null;
  anchorTxHash: string | null;
  explorerUrl: string | null;
  activationStatus: SeasonActivationStatus;
}

/**
 * 공개 시즌 배지 응답(SeasonBadge).
 * 지갑 주소·토큰 ID·정책 문서 원문·PII를 절대 포함하지 않는다.
 */
export interface SeasonBadgeItem {
  seasonId: string;
  seasonLabel: string;
  tierCode: SeasonBadgeTierCode;
  tierName: SeasonBadgeTierName;
  percentileLabel: SeasonBadgePercentileLabel;
  tierLabel: string;
  rankPercentile: number | null;
  completedCount: number;
  verified: boolean;
  anchoredAt: string | null;
  anchorTxHash: string | null;
  explorerUrl: string | null;
}

export interface SeasonBadgeListResponse {
  items: SeasonBadgeItem[];
}

export interface SeasonTierDistributionItem {
  tierCode: SeasonBadgeTierCode;
  count: number;
}

export interface SeasonSnapshotAnchorInfo {
  txHash: string;
  chainId: number;
  anchoredAt: string;
  explorerUrl: string | null;
}

export interface SeasonSnapshotResponse {
  seasonId: string;
  snapshotId: string;
  status: SeasonSnapshotStatus;
  rehearsal: boolean;
  activityTutorCount: number;
  totalEligible: number;
  merkleRoot: string;
  policyVersion: string;
  policyHash: string;
  computedAt: string;
  heldCount: number;
  distribution: SeasonTierDistributionItem[];
  anchor: SeasonSnapshotAnchorInfo | null;
}

export interface SeasonBookingActivity {
  bookingId: string;
  tutorId: string;
  learnerId: string;
  status: "pending_payment" | "confirmed" | "completed" | "canceled" | "disputed";
  totalMinutes: number;
  completedAt: string;
  refunded?: boolean;
  hasOpenDispute?: boolean;
  suspiciousMultiAccount?: boolean;
}

export interface SeasonReviewActivity {
  reviewId: string;
  bookingId: string;
  tutorId: string;
  learnerId: string;
  rating: number;
  isHidden: boolean;
  createdAt: string;
}

export interface HeldTutorEntry {
  tutorId: string;
  reasons: AbuseHoldReason[];
  completedCount: number;
  weightedScore: number;
}

export interface ComputedTutorAward {
  tutorId: string;
  tutorPseudoId: `0x${string}`;
  tierCode: SeasonBadgeTierCode;
  onChainTierCode: 1 | 2 | 3 | 4 | 5;
  tierName: SeasonBadgeTierName;
  percentileLabel: SeasonBadgePercentileLabel;
  tierLabel: string;
  rank: number;
  rankPercentile: number;
  completedCount: number;
  uniqueLearnerCount: number;
  weightedScore: number;
  requiresManualReview: boolean;
  leaf: `0x${string}`;
  merkleProof: `0x${string}`[];
}

export interface ComputedSeasonSnapshotBundle {
  seasonIdOnChain: number;
  seasonLabel: string;
  snapshot: SeasonSnapshotResponse;
  awards: ComputedTutorAward[];
  heldTutors: HeldTutorEntry[];
}

export type BadgeAdminAuditActionType = "season_snapshot" | "season_anchor";

export interface BadgeAdminAuditEntry {
  id: string;
  actionType: BadgeAdminAuditActionType;
  seasonId: string;
  actorId: string;
  decision: string;
  reason: string | null;
  metadata: Record<string, string | number | boolean | null>;
  createdAt: string;
}

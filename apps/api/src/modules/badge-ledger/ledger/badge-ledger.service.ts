import { Inject, Injectable, Optional } from "@nestjs/common";
import { DomainError } from "../../../common/errors";
import {
  type AnchorPayload,
  type AnchorReceipt,
  BASE_SEPOLIA_CHAIN_ID,
  MERKLE_ANCHOR,
  type MerkleAnchorPort,
} from "../../../common/ports/merkle-anchor.port";
import {
  SEASON_BADGE_ACTIVATION_MIN_TUTORS,
  SEASON_BADGE_TIER_META,
} from "../../../common/ports/season-badge.types";
import { AdminService } from "../../admin/admin.service";
import { BookingService } from "../../booking/booking.service";
import type { BookingRecord } from "../../booking/booking.types";
import { ReviewsService } from "../../reviews/reviews.service";
import type { ReviewRecord } from "../../reviews/reviews.types";
import {
  assertAllowedAnchorChainId,
  BASE_SEPOLIA_EXPLORER_TX_BASE,
} from "../anchor/merkle-anchor.adapter";
import {
  SEASON_BADGE_POLICY_V1,
  SEASON_BADGE_POLICY_V1_HASH,
} from "../policy/season-badge-policy";
import {
  parseSeasonDefinition,
  resolveCurrentSeasonDefinition,
} from "../policy/season-calendar";
import { BadgeLedgerRepository } from "./badge-ledger.repository";
import type {
  BadgeAdminAuditEntry,
  ComputedSeasonSnapshotBundle,
  SeasonBadgeItem,
  SeasonBadgeListResponse,
  SeasonBookingActivity,
  SeasonReviewActivity,
  SeasonSnapshotResponse,
  SeasonSummaryResponse,
  SeasonSummaryStatus,
} from "./badge-ledger.types";
import { computeSeasonSnapshot } from "./season-snapshot.calculator";

const TX_HASH_REGEX = /^0x[0-9a-fA-F]{64}$/;

export interface ComputeSnapshotRequestOptions {
  rehearsal?: unknown;
  reason?: string;
  activitiesOverride?: readonly SeasonBookingActivity[];
  reviewsOverride?: readonly SeasonReviewActivity[];
}

export interface RecordAnchorRequestInput {
  txHash?: unknown;
  chainId?: unknown;
  reason?: string;
}

@Injectable()
export class BadgeLedgerService {
  constructor(
    private readonly repo: BadgeLedgerRepository,
    @Inject(MERKLE_ANCHOR) private readonly anchorPort: MerkleAnchorPort,
    @Optional() private readonly adminService?: AdminService,
    @Optional() private readonly bookingService?: BookingService,
    @Optional() private readonly reviewsService?: ReviewsService,
  ) {}

  /**
   * B1 경계 준수: 타 모듈 repository를 직접 import하지 않고
   * export된 AdminService / BookingService / ReviewsService만 통해 예약·후기를 수집한다.
   */
  private async collectLiveActivities(): Promise<{
    bookings: SeasonBookingActivity[];
    reviews: SeasonReviewActivity[];
  }> {
    const bookingsById = new Map<string, BookingRecord>();

    // 1) AdminService.listBookings()
    if (this.adminService) {
      for (const b of await this.adminService.listBookings()) {
        bookingsById.set(b.id, b);
      }
    }

    // 2) ReviewsService.listAllForAdmin() + BookingService.getBookingForReview()
    const rawReviews: ReviewRecord[] = this.reviewsService
      ? await this.reviewsService.listAllForAdmin()
      : [];

    const discoveredUserIds = new Set<string>();
    for (const review of rawReviews) {
      discoveredUserIds.add(review.tutorId);
      discoveredUserIds.add(review.learnerId);
      if (this.bookingService && !bookingsById.has(review.bookingId)) {
        const linked = await this.bookingService.getBookingForReview(review.bookingId);
        if (linked) {
          bookingsById.set(linked.id, linked);
        }
      }
    }

    // 3) AdminService.listCourses()로 모든 튜터 ID 수집 후 BookingService.listBookingsByUser() 호출
    if (this.adminService) {
      for (const course of await this.adminService.listCourses()) {
        discoveredUserIds.add(course.tutorId);
      }
    }

    if (this.bookingService) {
      for (const userId of discoveredUserIds) {
        for (const booking of await this.bookingService.listBookingsByUser(userId)) {
          bookingsById.set(booking.id, booking);
        }
      }
    }

    const bookings: SeasonBookingActivity[] = [...bookingsById.values()].map((b) => ({
      bookingId: b.id,
      tutorId: b.tutorId,
      learnerId: b.learnerId,
      status: b.status,
      totalMinutes: b.totalMinutes,
      completedAt: b.completedAt ?? b.scheduledEnd ?? b.updatedAt,
      refunded: b.status === "canceled",
      hasOpenDispute: false,
    }));

    const reviews: SeasonReviewActivity[] = rawReviews.map((r) => ({
      reviewId: r.id,
      bookingId: r.bookingId,
      tutorId: r.tutorId,
      learnerId: r.learnerId,
      rating: r.rating,
      isHidden: r.isHidden,
      createdAt: r.createdAt,
    }));

    return { bookings, reviews };
  }

  /**
   * 공개 API: GET /seasons/current
   */
  getCurrentSeasonSummary(now: Date = new Date()): SeasonSummaryResponse {
    const season = resolveCurrentSeasonDefinition(now);
    const bundle = this.repo.findSnapshotBySeason(season.seasonId);

    const nowMs = now.getTime();
    const startMs = Date.parse(season.startsAt);
    const endMs = Date.parse(season.endsAt);

    let status: SeasonSummaryStatus;
    if (bundle?.snapshot.status === "anchored") {
      status = "anchored";
    } else if (bundle) {
      status = "snapshot";
    } else if (nowMs < startMs) {
      status = "planned";
    } else if (nowMs > endMs) {
      status = "closed";
    } else {
      status = "open";
    }

    const isActive =
      Boolean(bundle) &&
      !bundle!.snapshot.rehearsal &&
      bundle!.snapshot.activityTutorCount >= SEASON_BADGE_ACTIVATION_MIN_TUTORS;

    return {
      seasonId: season.seasonId,
      label: season.label,
      startsAt: season.startsAt,
      endsAt: season.endsAt,
      status,
      policyVersion: bundle?.snapshot.policyVersion ?? SEASON_BADGE_POLICY_V1.version,
      policyHash: bundle?.snapshot.policyHash ?? SEASON_BADGE_POLICY_V1_HASH,
      totalEligible: isActive ? bundle!.snapshot.totalEligible : null,
      anchorTxHash: isActive ? (bundle!.snapshot.anchor?.txHash ?? null) : null,
      explorerUrl: isActive ? (bundle!.snapshot.anchor?.explorerUrl ?? null) : null,
      activationStatus: isActive ? "active" : "shadow",
    };
  }

  /**
   * 공개 API: GET /tutors/{id}/season-badges
   * - shadow 모드(activityTutorCount < 30 또는 rehearsal=true) 시즌은 items에서 제외한다.
   * - 지갑 주소·토큰 ID·정책 문서 원문·PII를 절대 포함하지 않는다.
   */
  getTutorPublicBadges(tutorId: string): SeasonBadgeListResponse {
    const trimmed = tutorId?.trim();
    if (!trimmed) {
      throw new DomainError("NOT_FOUND", "교육자를 찾을 수 없습니다.");
    }

    const items: SeasonBadgeItem[] = [];

    for (const bundle of this.repo.listSnapshots()) {
      const { snapshot } = bundle;
      const isPublicActive =
        !snapshot.rehearsal &&
        snapshot.activityTutorCount >= SEASON_BADGE_ACTIVATION_MIN_TUTORS;

      if (!isPublicActive) {
        continue;
      }

      const award = bundle.awards.find((a) => a.tutorId === trimmed);
      if (!award) {
        continue;
      }

      const meta = SEASON_BADGE_TIER_META[award.tierCode];
      const verified = snapshot.status === "anchored" && Boolean(snapshot.anchor?.txHash);
      items.push({
        seasonId: snapshot.seasonId,
        seasonLabel: bundle.seasonLabel,
        tierCode: award.tierCode,
        tierName: award.tierName ?? meta.name,
        percentileLabel: award.percentileLabel ?? meta.percentileLabel,
        tierLabel: award.tierLabel || meta.displayLabel,
        rankPercentile: award.rankPercentile,
        completedCount: award.completedCount,
        verified,
        anchoredAt: verified ? (snapshot.anchor?.anchoredAt ?? null) : null,
        anchorTxHash: verified ? (snapshot.anchor?.txHash ?? null) : null,
        explorerUrl: verified ? (snapshot.anchor?.explorerUrl ?? null) : null,
      });
    }

    return { items };
  }

  /**
   * 운영자 API(ops.badge_admin): POST /admin/seasons/{seasonId}/snapshot
   */
  async computeAndSaveSnapshot(
    seasonId: string,
    actorId: string,
    options: ComputeSnapshotRequestOptions = {},
  ): Promise<SeasonSnapshotResponse> {
    parseSeasonDefinition(seasonId);

    if (options.rehearsal !== undefined && typeof options.rehearsal !== "boolean") {
      throw new DomainError("VALIDATION_ERROR", "rehearsal 필드는 boolean이어야 합니다.");
    }

    const live =
      options.activitiesOverride !== undefined
        ? { bookings: [...options.activitiesOverride], reviews: [...(options.reviewsOverride ?? [])] }
        : await this.collectLiveActivities();

    const bundle = computeSeasonSnapshot({
      seasonId,
      bookings: live.bookings,
      reviews: live.reviews,
      rehearsal: options.rehearsal,
    });

    this.repo.saveSnapshot(bundle);
    this.repo.recordAudit({
      actionType: "season_snapshot",
      seasonId,
      actorId,
      decision: bundle.snapshot.rehearsal ? "computed_rehearsal" : "computed_active",
      reason: options.reason?.trim() || null,
      metadata: {
        snapshotId: bundle.snapshot.snapshotId,
        activityTutorCount: bundle.snapshot.activityTutorCount,
        totalEligible: bundle.snapshot.totalEligible,
        heldCount: bundle.snapshot.heldCount,
        rehearsal: bundle.snapshot.rehearsal,
        merkleRoot: bundle.snapshot.merkleRoot,
        policyHash: bundle.snapshot.policyHash,
      },
    });

    return bundle.snapshot;
  }

  /**
   * 운영자 API(ops.badge_admin): GET /admin/seasons/{seasonId}/snapshot
   */
  getAdminSnapshot(seasonId: string): SeasonSnapshotResponse {
    parseSeasonDefinition(seasonId);
    const bundle = this.repo.findSnapshotBySeason(seasonId);
    if (!bundle) {
      throw new DomainError("NOT_FOUND", `${seasonId} 시즌 스냅샷이 존재하지 않습니다.`);
    }
    return bundle.snapshot;
  }

  /**
   * 내부/운영 검증용 스냅샷 상세(보류 목록·머클 증명 포함). 공개 API에 노출하지 않는다.
   */
  getAdminSnapshotDetail(seasonId: string): ComputedSeasonSnapshotBundle {
    parseSeasonDefinition(seasonId);
    const bundle = this.repo.findSnapshotBySeason(seasonId);
    if (!bundle) {
      throw new DomainError("NOT_FOUND", `${seasonId} 시즌 스냅샷이 존재하지 않습니다.`);
    }
    return bundle;
  }

  /**
   * 앵커 페이로드(calldata 포함) 생성 — 순수 계산, 네트워크 0.
   */
  buildAnchorPayloadForSeason(seasonId: string): AnchorPayload {
    const bundle = this.getAdminSnapshotDetail(seasonId);
    return this.anchorPort.buildPayload({
      seasonId: bundle.snapshot.seasonId,
      seasonIdOnChain: bundle.seasonIdOnChain,
      merkleRoot: bundle.snapshot.merkleRoot as `0x${string}`,
      policyHash: bundle.snapshot.policyHash as `0x${string}`,
      totalEligible: bundle.snapshot.totalEligible,
    });
  }

  /**
   * 운영자 API(ops.badge_admin): POST /admin/seasons/{seasonId}/anchor
   * 사람이 Base Sepolia(84532)에 커밋한 txHash를 검증·기록한다. 메인넷(8453)은 즉시 거부한다.
   */
  async recordAnchorReceipt(
    seasonId: string,
    actorId: string,
    input: RecordAnchorRequestInput,
  ): Promise<SeasonSnapshotResponse> {
    parseSeasonDefinition(seasonId);

    const txHash = typeof input?.txHash === "string" ? input.txHash.trim() : "";
    if (!TX_HASH_REGEX.test(txHash)) {
      throw new DomainError(
        "VALIDATION_ERROR",
        "txHash는 0x로 시작하는 64자리 16진수 해시여야 합니다.",
      );
    }

    if (typeof input?.chainId !== "number" || !Number.isInteger(input.chainId)) {
      throw new DomainError("VALIDATION_ERROR", "chainId는 정수여야 합니다.");
    }
    assertAllowedAnchorChainId(input.chainId);

    const bundle = this.repo.findSnapshotBySeason(seasonId);
    if (!bundle) {
      throw new DomainError("NOT_FOUND", `${seasonId} 시즌 스냅샷이 존재하지 않습니다.`);
    }
    if (bundle.snapshot.status === "anchored") {
      throw new DomainError("CONDITION_NOT_MET", `${seasonId} 시즌은 이미 온체인 앵커가 기록되었습니다.`);
    }

    const payload = this.anchorPort.buildPayload({
      seasonId: bundle.snapshot.seasonId,
      seasonIdOnChain: bundle.seasonIdOnChain,
      merkleRoot: bundle.snapshot.merkleRoot as `0x${string}`,
      policyHash: bundle.snapshot.policyHash as `0x${string}`,
      totalEligible: bundle.snapshot.totalEligible,
    });

    const anchoredAt = new Date().toISOString();
    const explorerUrl = `${BASE_SEPOLIA_EXPLORER_TX_BASE}${txHash}`;
    const receipt: AnchorReceipt = {
      txHash: txHash as `0x${string}`,
      chainId: BASE_SEPOLIA_CHAIN_ID,
      blockNumber: null,
      explorerUrl,
      anchoredAt,
    };

    const verified = await this.anchorPort.verifyReceipt(receipt, payload);
    if (!verified) {
      throw new DomainError(
        "CONDITION_NOT_MET",
        "온체인 앵커 영수증 검증에 실패했습니다. txHash와 커밋된 merkleRoot/policyHash를 확인하세요.",
      );
    }

    const updated = this.repo.markAnchored(seasonId, {
      txHash,
      chainId: BASE_SEPOLIA_CHAIN_ID,
      anchoredAt,
      explorerUrl,
    });
    if (!updated) {
      throw new DomainError("NOT_FOUND", `${seasonId} 시즌 스냅샷을 갱신할 수 없습니다.`);
    }

    this.repo.recordAudit({
      actionType: "season_anchor",
      seasonId,
      actorId,
      decision: "anchored",
      reason: input.reason?.trim() || null,
      metadata: {
        txHash,
        chainId: BASE_SEPOLIA_CHAIN_ID,
        merkleRoot: updated.snapshot.merkleRoot,
        policyHash: updated.snapshot.policyHash,
      },
    });

    return updated.snapshot;
  }

  listAuditLogs(): BadgeAdminAuditEntry[] {
    return this.repo.listAuditLogs();
  }
}

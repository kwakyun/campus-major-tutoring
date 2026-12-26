import { readFileSync } from "node:fs";
import path from "node:path";
import { decodeFunctionData } from "viem";
import { describe, expect, it } from "vitest";
import { DomainError } from "../../apps/api/src/common/errors";
import {
  BASE_MAINNET_CHAIN_ID,
  BASE_SEPOLIA_CHAIN_ID,
} from "../../apps/api/src/common/ports/merkle-anchor.port";
import {
  SEASON_BADGE_ACTIVATION_MIN_TUTORS,
  SEASON_BADGE_DISCLAIMER,
  SEASON_BADGE_INACTIVE_LABEL,
  toOnChainSeasonId,
} from "../../apps/api/src/common/ports/season-badge.types";
import { DisabledSbtIssuer } from "../../apps/api/src/modules/badge-ledger/anchor/disabled-sbt-issuer.adapter";
import {
  assertAllowedAnchorChainId,
  encodeCommitSeasonCalldata,
  SeasonMerkleAnchorAdapter,
} from "../../apps/api/src/modules/badge-ledger/anchor/merkle-anchor.adapter";
import { SEASON_ANCHOR_ABI } from "../../apps/api/src/modules/badge-ledger/anchor/season-anchor.abi";
import { BadgeLedgerRepository } from "../../apps/api/src/modules/badge-ledger/ledger/badge-ledger.repository";
import { BadgeLedgerService } from "../../apps/api/src/modules/badge-ledger/ledger/badge-ledger.service";
import type { SeasonBookingActivity } from "../../apps/api/src/modules/badge-ledger/ledger/badge-ledger.types";
import { computeSeasonSnapshot } from "../../apps/api/src/modules/badge-ledger/ledger/season-snapshot.calculator";
import {
  buildSortedMerkleTree,
  computeSeasonBadgeLeaf,
  computeTutorPseudoId,
  verifySortedMerkleProof,
} from "../../apps/api/src/modules/badge-ledger/merkle/season-merkle";
import {
  canonicalJson,
  computePolicyHash,
  SEASON_BADGE_POLICY_V1,
  SEASON_BADGE_POLICY_V1_HASH,
} from "../../apps/api/src/modules/badge-ledger/policy/season-badge-policy";

function makeBooking(overrides: Partial<SeasonBookingActivity> = {}): SeasonBookingActivity {
  return {
    bookingId: `bk-${Math.random().toString(36).slice(2, 10)}`,
    tutorId: "tutor-001",
    learnerId: "learner-001",
    status: "completed",
    totalMinutes: 60,
    completedAt: "2027-04-10T10:00:00.000Z",
    refunded: false,
    hasOpenDispute: false,
    ...overrides,
  };
}

describe("V4 W2-F 시즌 배지 원장 통합 검증 (정책·집계·어뷰징·머클·앵커·PII 0)", () => {
  it("V4F-W2F-01: policyHash는 키 순서에 무관하게 결정론적이며 정책 변경 시 즉시 해시가 바뀐다", () => {
    const hash1 = computePolicyHash(SEASON_BADGE_POLICY_V1);
    const reordered = {
      legalMemo: { ...SEASON_BADGE_POLICY_V1.legalMemo },
      tiers: [...SEASON_BADGE_POLICY_V1.tiers],
      version: SEASON_BADGE_POLICY_V1.version,
      weights: { ...SEASON_BADGE_POLICY_V1.weights },
      abuseGuard: { ...SEASON_BADGE_POLICY_V1.abuseGuard },
      activationMinTutors: SEASON_BADGE_POLICY_V1.activationMinTutors,
      disclaimer: SEASON_BADGE_POLICY_V1.disclaimer,
      eligibility: { ...SEASON_BADGE_POLICY_V1.eligibility },
      exclusions: [...SEASON_BADGE_POLICY_V1.exclusions],
      feeDiscountCoupled: SEASON_BADGE_POLICY_V1.feeDiscountCoupled,
      graceRules: { ...SEASON_BADGE_POLICY_V1.graceRules },
      inactiveLabel: SEASON_BADGE_POLICY_V1.inactiveLabel,
    };
    const hash2 = computePolicyHash(reordered);

    expect(hash1).toBe(SEASON_BADGE_POLICY_V1_HASH);
    expect(hash1).toBe(hash2);
    expect(hash1).toMatch(/^0x[0-9a-f]{64}$/);
    expect(canonicalJson({ b: 1, a: 2 })).toBe('{"a":2,"b":1}');

    const modifiedPolicy = {
      ...SEASON_BADGE_POLICY_V1,
      activationMinTutors: 31,
    };
    expect(computePolicyHash(modifiedPolicy)).not.toBe(hash1);

    // 정책 문서에 금속 등급명이 0건이고 필수 고지문이 포함되어 있는지 확인
    const policyDocPath = path.resolve(process.cwd(), "docs/policies/season-badge-policy-v1.md");
    const policyDoc = readFileSync(policyDocPath, "utf8");
    expect(policyDoc).toContain(SEASON_BADGE_DISCLAIMER);
    expect(policyDoc).toContain(SEASON_BADGE_INACTIVE_LABEL);
    expect(policyDoc).toContain("30명");
    for (const forbidden of ["브론즈", "실버", "골드", "다이아", "플래티넘"]) {
      expect(policyDoc).not.toContain(forbidden);
    }
  });

  it("V4F-W2F-02: 가중치(분/60 상한1 × 쌍 1.0/0.5)·제외(취소·환불·분쟁)·어뷰징 held·비율(1/5/15/40/ACTIVE)을 정확히 계산한다", () => {
    const bookings: SeasonBookingActivity[] = [];

    // 1) 정상 활동 튜터 100명 생성 (점수 내림차순 구분 가능하도록 차등 부여)
    for (let i = 1; i <= 100; i += 1) {
      const tutorId = `tutor-${String(i).padStart(3, "0")}`;
      // tutor-001이 가장 높고, tutor-100이 가장 낮음
      const sessionCount = Math.max(1, Math.ceil((101 - i) / 20)); // 5, 4, 3, 2, 1건
      for (let s = 1; s <= sessionCount; s += 1) {
        const day = String(1 + s * 3).padStart(2, "0");
        // tutor-001은 120분 수업(상한 1.0 검증), 나머지는 60분
        const minutes = i === 1 ? 120 : i === 100 ? 30 : 60;
        bookings.push(
          makeBooking({
            bookingId: `bk-${tutorId}-${s}`,
            tutorId,
            learnerId: `learner-${tutorId}-${s}`, // 서로 다른 학습자 -> 1.0
            totalMinutes: minutes,
            completedAt: `2027-04-${day}T10:00:00.000Z`,
          }),
        );
      }
    }

    // 2) 동일 학습자-튜터 쌍 4회 반복 튜터: 1회(1.0) + 2회(1.0) + 3회(0.5) + 4회(0.5) = 3.0
    for (let s = 1; s <= 4; s += 1) {
      bookings.push(
        makeBooking({
          bookingId: `bk-repeat-${s}`,
          tutorId: "tutor-repeat",
          learnerId: "learner-same",
          totalMinutes: 60,
          completedAt: `2027-05-0${s}T10:00:00.000Z`,
        }),
      );
    }

    // 3) 제외 대상: 취소·환불·미해결 분쟁
    bookings.push(
      makeBooking({
        bookingId: "bk-canceled",
        tutorId: "tutor-canceled-only",
        status: "canceled",
        completedAt: "2027-04-15T10:00:00.000Z",
      }),
      makeBooking({
        bookingId: "bk-refunded",
        tutorId: "tutor-refunded-only",
        status: "completed",
        refunded: true,
        completedAt: "2027-04-15T10:00:00.000Z",
      }),
      makeBooking({
        bookingId: "bk-dispute-ok",
        tutorId: "tutor-disputed",
        status: "completed",
        completedAt: "2027-04-10T10:00:00.000Z",
      }),
      makeBooking({
        bookingId: "bk-dispute-open",
        tutorId: "tutor-disputed",
        status: "completed",
        hasOpenDispute: true,
        completedAt: "2027-04-12T10:00:00.000Z",
      }),
    );

    // 4) 어뷰징 가드 held 대상 1: 1일 6건 급증 (ACTIVITY_SPIKE)
    for (let s = 1; s <= 6; s += 1) {
      bookings.push(
        makeBooking({
          bookingId: `bk-spike-${s}`,
          tutorId: "tutor-spike",
          learnerId: `learner-spike-${s}`,
          totalMinutes: 60,
          completedAt: `2027-06-01T0${s}:00:00.000Z`,
        }),
      );
    }

    // 5) 어뷰징 가드 held 대상 2: 30분 내 5명 고유 학습자 (MULTI_ACCOUNT_SIGNAL)
    for (let s = 1; s <= 5; s += 1) {
      bookings.push(
        makeBooking({
          bookingId: `bk-multi-${s}`,
          tutorId: "tutor-multi-acct",
          learnerId: `learner-multi-${s}`,
          totalMinutes: 15,
          completedAt: `2027-06-02T10:0${s}:00.000Z`,
        }),
      );
    }

    const bundle = computeSeasonSnapshot({
      seasonId: "2027-S1",
      bookings,
      rehearsal: false,
      pseudoPepper: "unit-test-pepper",
    });

    // 활동 튜터: 정상 100 + 반복 1 + held 2 = 103명 / 적격: 101명 / held: 2명
    expect(bundle.snapshot.activityTutorCount).toBe(103);
    expect(bundle.snapshot.totalEligible).toBe(101);
    expect(bundle.snapshot.heldCount).toBe(2);
    expect(bundle.snapshot.rehearsal).toBe(false);

    // 제외된 튜터는 awards에도 held에도 없어야 함
    const allTrackedTutors = new Set([
      ...bundle.awards.map((a) => a.tutorId),
      ...bundle.heldTutors.map((h) => h.tutorId),
    ]);
    expect(allTrackedTutors.has("tutor-canceled-only")).toBe(false);
    expect(allTrackedTutors.has("tutor-refunded-only")).toBe(false);
    expect(allTrackedTutors.has("tutor-disputed")).toBe(false);

    // held 목록 사유 검증
    const spikeHeld = bundle.heldTutors.find((h) => h.tutorId === "tutor-spike");
    expect(spikeHeld?.reasons).toContain("ACTIVITY_SPIKE");
    const multiHeld = bundle.heldTutors.find((h) => h.tutorId === "tutor-multi-acct");
    expect(multiHeld?.reasons).toContain("MULTI_ACCOUNT_SIGNAL");

    // 가중치 검증: tutor-001(5회 * 120분 -> 상한 1.0 * 5 = 5.0), tutor-repeat(1+1+0.5+0.5 = 3.0), tutor-100(30분/60 = 0.5)
    expect(bundle.awards.find((a) => a.tutorId === "tutor-001")?.weightedScore).toBe(5);
    expect(bundle.awards.find((a) => a.tutorId === "tutor-repeat")?.weightedScore).toBe(3);
    expect(bundle.awards.find((a) => a.tutorId === "tutor-100")?.weightedScore).toBe(0.5);

    // 상위 후보 수동 검토 표식 및 V5-E 5등급 명칭 검증
    const top1 = bundle.awards.filter((a) => a.tierCode === "SEASON_TOP_1");
    expect(top1.length).toBeGreaterThanOrEqual(1);
    expect(top1.every((a) => a.requiresManualReview)).toBe(true);
    expect(top1.every((a) => a.tierName === "마스터")).toBe(true);
    expect(top1.every((a) => a.percentileLabel === "상위 1%")).toBe(true);
    expect(top1.every((a) => a.tierLabel === "마스터 · 상위 1%")).toBe(true);

    // distribution 합 === totalEligible
    const distTotal = bundle.snapshot.distribution.reduce((sum, d) => sum + d.count, 0);
    expect(distTotal).toBe(bundle.snapshot.totalEligible);
  });

  it("V4F-W2F-02 shadow 모드: 활동 튜터 30명 미만이면 rehearsal=true 강제 및 공개 배지 API items=[]", async () => {
    const repo = new BadgeLedgerRepository();
    const anchor = new SeasonMerkleAnchorAdapter({ mode: "dry-run" });
    const service = new BadgeLedgerService(repo, anchor);

    // 29명(30명 미만) 활동 튜터
    const bookings: SeasonBookingActivity[] = Array.from(
      { length: SEASON_BADGE_ACTIVATION_MIN_TUTORS - 1 },
      (_, idx) =>
        makeBooking({
          bookingId: `bk-shadow-${idx}`,
          tutorId: `shadow-tutor-${idx}`,
          learnerId: `shadow-learner-${idx}`,
          completedAt: "2027-04-10T10:00:00.000Z",
        }),
    );

    const snapshot = await service.computeAndSaveSnapshot("2027-S1", "badge-admin-1", {
      rehearsal: false, // false로 요청해도 30명 미만이면 shadow 강제
      activitiesOverride: bookings,
    });

    expect(snapshot.activityTutorCount).toBe(29);
    expect(snapshot.rehearsal).toBe(true);

    const publicBadges = service.getTutorPublicBadges("shadow-tutor-0");
    expect(publicBadges.items).toEqual([]);
  });

  it("V4F-W2F-03: 머클 리프/증명 통과·실패, PII 0건, 앵커 off/dry-run calldata 및 Base Mainnet(8453) 거부", async () => {
    const piiSampleTutorId = "tutor-real-홍길동-hong@campus.ac.kr-20231234-01012345678";
    const pseudo1 = computeTutorPseudoId({
      seasonId: "2027-S1",
      tutorId: piiSampleTutorId,
      pepper: "test-pepper-1",
    });
    const pseudo2 = computeTutorPseudoId({
      seasonId: "2027-S1",
      tutorId: "tutor-002",
      pepper: "test-pepper-1",
    });
    const pseudo3 = computeTutorPseudoId({
      seasonId: "2027-S1",
      tutorId: "tutor-003",
      pepper: "test-pepper-1",
    });

    const seasonIdOnChain = toOnChainSeasonId("2027-S1");
    expect(seasonIdOnChain).toBe(20271);

    const leaf1 = computeSeasonBadgeLeaf({ seasonIdOnChain, tutorPseudoId: pseudo1, tierCode: "SEASON_TOP_1" });
    const leaf2 = computeSeasonBadgeLeaf({ seasonIdOnChain, tutorPseudoId: pseudo2, tierCode: "SEASON_TOP_5" });
    const leaf3 = computeSeasonBadgeLeaf({ seasonIdOnChain, tutorPseudoId: pseudo3, tierCode: "SEASON_ACTIVE" });

    const tree = buildSortedMerkleTree([leaf1, leaf2, leaf3]);
    expect(verifySortedMerkleProof(leaf1, tree.proofsByLeaf[leaf1], tree.root)).toBe(true);
    expect(verifySortedMerkleProof(leaf2, tree.proofsByLeaf[leaf2], tree.root)).toBe(true);
    expect(verifySortedMerkleProof(leaf3, tree.proofsByLeaf[leaf3], tree.root)).toBe(true);

    // 변조된 등급 리프는 검증 실패해야 함
    const forgedLeaf = computeSeasonBadgeLeaf({
      seasonIdOnChain,
      tutorPseudoId: pseudo3,
      tierCode: "SEASON_TOP_1",
    });
    expect(verifySortedMerkleProof(forgedLeaf, tree.proofsByLeaf[leaf3], tree.root)).toBe(false);

    // off 모드: anchor()는 DomainError throw
    const offAdapter = new SeasonMerkleAnchorAdapter({ mode: "off", contractAddress: null });
    const offPayload = offAdapter.buildPayload({
      seasonId: "2027-S1",
      seasonIdOnChain,
      merkleRoot: tree.root,
      policyHash: SEASON_BADGE_POLICY_V1_HASH,
      totalEligible: 3,
    });
    expect(offPayload.calldata).toBeNull();
    await expect(offAdapter.anchor(offPayload)).rejects.toThrow(DomainError);

    // dry-run 모드: Foundry ABI와 정확히 일치하는 calldata 생성 + 네트워크 0 가짜 영수증
    const dryAdapter = new SeasonMerkleAnchorAdapter({ mode: "dry-run" });
    const dryPayload = dryAdapter.buildPayload({
      seasonId: "2027-S1",
      seasonIdOnChain,
      merkleRoot: tree.root,
      policyHash: SEASON_BADGE_POLICY_V1_HASH,
      totalEligible: 3,
    });
    expect(dryPayload.chainId).toBe(BASE_SEPOLIA_CHAIN_ID);
    expect(dryPayload.calldata).toBe(
      encodeCommitSeasonCalldata({
        seasonId: "2027-S1",
        seasonIdOnChain,
        merkleRoot: tree.root,
        policyHash: SEASON_BADGE_POLICY_V1_HASH,
        totalEligible: 3,
      }),
    );

    const decoded = decodeFunctionData({
      abi: SEASON_ANCHOR_ABI,
      data: dryPayload.calldata!,
    });
    expect(decoded.functionName).toBe("commitSeason");
    expect(decoded.args).toEqual([20271, tree.root, SEASON_BADGE_POLICY_V1_HASH, 3]);

    const receipt = await dryAdapter.anchor(dryPayload);
    expect(receipt.chainId).toBe(BASE_SEPOLIA_CHAIN_ID);
    expect(receipt.txHash).toMatch(/^0x[0-9a-f]{64}$/);
    expect(await dryAdapter.verifyReceipt(receipt, dryPayload)).toBe(true);

    // Base Mainnet(8453) 즉시 거부 검증
    expect(() => assertAllowedAnchorChainId(BASE_MAINNET_CHAIN_ID)).toThrow(DomainError);
    await expect(
      dryAdapter.anchor({
        ...dryPayload,
        chainId: BASE_MAINNET_CHAIN_ID as unknown as typeof BASE_SEPOLIA_CHAIN_ID,
      }),
    ).rejects.toThrow(DomainError);

    // DisabledSbtIssuer 검증
    const sbtIssuer = new DisabledSbtIssuer();
    expect(sbtIssuer.available).toBe(false);
    await expect(sbtIssuer.prepareClaim("tutor-1", "2027-S1")).rejects.toThrow(DomainError);

    // PII 0건 검증: 직렬화된 리프·증명·앵커 페이로드·calldata에 개인정보/후기/금액/지갑 없음
    const serialized = JSON.stringify({
      leaves: tree.leaves,
      proofs: tree.proofsByLeaf,
      payload: dryPayload,
      receipt,
    });
    for (const forbidden of [
      "홍길동",
      "hong@campus.ac.kr",
      "20231234",
      "01012345678",
      "이메일",
      "이름",
      "학번",
      "연락처",
      "금액",
      "후기",
      "walletAddress",
      "tokenId",
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
  });
});

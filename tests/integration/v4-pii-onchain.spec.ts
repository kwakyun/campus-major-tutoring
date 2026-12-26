import { decodeFunctionData } from "viem";
import { afterEach, describe, expect, it } from "vitest";
import { DomainError } from "../../apps/api/src/common/errors";
import { BASE_SEPOLIA_CHAIN_ID } from "../../apps/api/src/common/ports/merkle-anchor.port";
import { toOnChainSeasonId } from "../../apps/api/src/common/ports/season-badge.types";
import {
  DRY_RUN_PLACEHOLDER_CONTRACT,
  encodeCommitSeasonCalldata,
  SeasonMerkleAnchorAdapter,
} from "../../apps/api/src/modules/badge-ledger/anchor/merkle-anchor.adapter";
import { SEASON_ANCHOR_ABI } from "../../apps/api/src/modules/badge-ledger/anchor/season-anchor.abi";
import type {
  SeasonBookingActivity,
  SeasonReviewActivity,
} from "../../apps/api/src/modules/badge-ledger/ledger/badge-ledger.types";
import { computeSeasonSnapshot } from "../../apps/api/src/modules/badge-ledger/ledger/season-snapshot.calculator";
import {
  buildSortedMerkleTree,
  computeSeasonBadgeLeaf,
  computeTutorPseudoId,
  resolveSeasonPseudoPepper,
  verifySortedMerkleProof,
} from "../../apps/api/src/modules/badge-ledger/merkle/season-merkle";
import { SEASON_BADGE_POLICY_V1_HASH } from "../../apps/api/src/modules/badge-ledger/policy/season-badge-policy";

// 20바이트 EVM 지갑 주소 패턴 (32바이트 bytes32 해시와 구분)
const WALLET_ADDRESS_PATTERN = /(?<![0-9a-fA-F])0x[0-9a-fA-F]{40}(?![0-9a-fA-F])/g;

// 전부 허구 시드 데이터 (실명·실연락처·실학번·실지갑 없음)
const FICTIONAL_PII_TOKENS = [
  "김가상",
  "이허구",
  "박테스트",
  "virtual.kim@fake-campus.ac.kr",
  "fictional.lee@example.edu",
  "010-9876-5432",
  "01098765432",
  "202499887",
  "202311223",
  "정보컴퓨터공학부",
  "경영학과",
  "260000",
  "45000원",
  "시험 족보를 잘 정리해 주셨습니다",
  "자료구조 중간고사 비공개 수업 원문",
  "0x71C7656EC7ab88b098defB751B7401B5f6d8976F",
  "0xAb5801a7D398351b8bE11C439e05C5B3259aeC9B",
] as const;

describe("V4 최종 W3 온체인 PII 0건 강제 검증 (스냅샷 · 머클 리프/proof · AnchorPayload · commitSeason calldata)", () => {
  const savedAppEnv = process.env.APP_ENV;
  const savedPepper = process.env.SEASON_PSEUDO_PEPPER;

  afterEach(() => {
    if (savedAppEnv === undefined) delete process.env.APP_ENV;
    else process.env.APP_ENV = savedAppEnv;

    if (savedPepper === undefined) delete process.env.SEASON_PSEUDO_PEPPER;
    else process.env.SEASON_PSEUDO_PEPPER = savedPepper;
  });

  it("허수 PII 시드로 생성한 스냅샷·머클 리프·proof·AnchorPayload·commitSeason calldata 전체에 PII 문자열과 지갑 주소가 0건이다", async () => {
    const seasonId = "2027-S1";
    const seasonIdOnChain = toOnChainSeasonId(seasonId);
    const pepper = "w3-pii-test-pepper-2027";

    // 의도적으로 PII 유사 문자열을 식별자·후기·예약 필드에 섞은 35명 허구 시드
    const piiTutorIds = [
      "tutor-김가상-virtual.kim@fake-campus.ac.kr-010-9876-5432-202499887-정보컴퓨터공학부-260000-0x71C7656EC7ab88b098defB751B7401B5f6d8976F",
      "tutor-이허구-fictional.lee@example.edu-01098765432-202311223-경영학과-45000원-0xAb5801a7D398351b8bE11C439e05C5B3259aeC9B",
      "tutor-박테스트-자료구조 중간고사 비공개 수업 원문",
    ];

    const bookings: SeasonBookingActivity[] = [];
    const reviews: SeasonReviewActivity[] = [];

    for (let i = 0; i < 35; i += 1) {
      const tutorId = i < piiTutorIds.length ? piiTutorIds[i] : `fictional-tutor-${i + 1}`;
      const learnerId =
        i === 0
          ? "learner-김가상-010-9876-5432-202499887"
          : `fictional-learner-${i + 1}`;
      const sessionCount = i < 3 ? 4 : i < 10 ? 2 : 1;

      for (let s = 1; s <= sessionCount; s += 1) {
        const bookingId = `bk-260000-45000원-${i}-${s}`;
        bookings.push({
          bookingId,
          tutorId,
          learnerId: `${learnerId}-${s}`,
          status: "completed",
          totalMinutes: 60,
          completedAt: `2027-04-0${s}T10:00:00.000Z`,
          refunded: false,
          hasOpenDispute: false,
        });

        if (s === 1) {
          reviews.push({
            reviewId: `rev-시험 족보를 잘 정리해 주셨습니다-${i}`,
            bookingId,
            tutorId,
            learnerId: `${learnerId}-${s}`,
            rating: 5,
            isHidden: false,
            createdAt: "2027-04-05T12:00:00.000Z",
          });
        }
      }
    }

    const bundle = computeSeasonSnapshot({
      seasonId,
      bookings,
      reviews,
      rehearsal: false,
      pseudoPepper: pepper,
    });

    expect(bundle.snapshot.rehearsal).toBe(false);
    expect(bundle.snapshot.totalEligible).toBe(35);
    expect(bundle.awards).toHaveLength(35);

    // 머클 리프 및 proof 재검증
    const leaves = bundle.awards.map((award) =>
      computeSeasonBadgeLeaf({
        seasonIdOnChain,
        tutorPseudoId: award.tutorPseudoId,
        tierCode: award.tierCode,
      }),
    );
    const tree = buildSortedMerkleTree(leaves);
    expect(tree.root).toBe(bundle.snapshot.merkleRoot);
    for (const leaf of tree.leaves) {
      expect(verifySortedMerkleProof(leaf, tree.proofsByLeaf[leaf], tree.root)).toBe(true);
    }

    // commitSeason calldata 및 AnchorPayload 생성 (contractAddress=null 버전 + dry-run 버전 둘 다 점검)
    const calldata = encodeCommitSeasonCalldata({
      seasonId,
      seasonIdOnChain,
      merkleRoot: bundle.snapshot.merkleRoot as `0x${string}`,
      policyHash: bundle.snapshot.policyHash as `0x${string}`,
      totalEligible: bundle.snapshot.totalEligible,
    });

    const decoded = decodeFunctionData({
      abi: SEASON_ANCHOR_ABI,
      data: calldata,
    });
    expect(decoded.functionName).toBe("commitSeason");
    expect(decoded.args).toEqual([
      seasonIdOnChain,
      bundle.snapshot.merkleRoot,
      SEASON_BADGE_POLICY_V1_HASH,
      35,
    ]);

    const dryAdapter = new SeasonMerkleAnchorAdapter({
      mode: "dry-run",
    });
    const dryPayload = dryAdapter.buildPayload({
      seasonId,
      seasonIdOnChain,
      merkleRoot: bundle.snapshot.merkleRoot as `0x${string}`,
      policyHash: bundle.snapshot.policyHash as `0x${string}`,
      totalEligible: bundle.snapshot.totalEligible,
    });
    expect(dryPayload.contractAddress).toBe(DRY_RUN_PLACEHOLDER_CONTRACT);
    expect(dryPayload.calldata).toBe(calldata);

    const dryReceipt = await dryAdapter.anchor(dryPayload);
    expect(dryReceipt.chainId).toBe(BASE_SEPOLIA_CHAIN_ID);

    // contractAddress(시스템 SeasonAnchor 컨트랙트 주소)를 제외한 순수 온체인 페이로드·스냅샷·리프·proof·calldata·영수증
    const { contractAddress: _systemContractAddress, ...payloadWithoutSystemContract } = dryPayload;
    const onChainExportSurface = {
      snapshot: bundle.snapshot,
      seasonIdOnChain: bundle.seasonIdOnChain,
      onChainAwards: bundle.awards.map((a) => ({
        tutorPseudoId: a.tutorPseudoId,
        tierCode: a.tierCode,
        onChainTierCode: a.onChainTierCode,
        leaf: a.leaf,
        merkleProof: a.merkleProof,
      })),
      merkleTree: {
        root: tree.root,
        leaves: tree.leaves,
        proofsByLeaf: tree.proofsByLeaf,
      },
      anchorPayload: payloadWithoutSystemContract,
      commitSeasonCalldata: calldata,
      anchorReceipt: dryReceipt,
    };

    const serialized = JSON.stringify(onChainExportSurface);
    const serializedLower = serialized.toLowerCase();
    const fullSerializedWithContract = JSON.stringify({
      ...onChainExportSurface,
      anchorPayload: dryPayload,
    });

    // 1) 모든 허구 PII 문자열 및 사용자 지갑 주소 0건 (대소문자 무시 포함)
    for (const pii of FICTIONAL_PII_TOKENS) {
      expect(serialized).not.toContain(pii);
      expect(serializedLower).not.toContain(pii.toLowerCase());
      expect(fullSerializedWithContract.toLowerCase()).not.toContain(pii.toLowerCase());
    }

    // 2) 시스템 컨트랙트 주소를 제외한 온체인 데이터 전체에서 지갑 주소 패턴(0x + 40 hex) 0건
    const addressMatches = serialized.match(WALLET_ADDRESS_PATTERN) ?? [];
    expect(addressMatches).toEqual([]);
  });

  it("tutorPseudoId는 keccak256 해시(^0x[0-9a-f]{64}$)이며 원본 tutorId 미포함 · pepper 변경 시 상이 · 미설정 시 테스트 전용 값으로만 동작한다", () => {
    const rawTutorId = "tutor-김가상-202499887-virtual.kim@fake-campus.ac.kr";

    // 1) 명시적 pepper A vs pepper B
    const hashA1 = computeTutorPseudoId({
      seasonId: "2027-S1",
      tutorId: rawTutorId,
      pepper: "pepper-alpha",
    });
    const hashA2 = computeTutorPseudoId({
      seasonId: "2027-S1",
      tutorId: rawTutorId,
      pepper: "pepper-alpha",
    });
    const hashB = computeTutorPseudoId({
      seasonId: "2027-S1",
      tutorId: rawTutorId,
      pepper: "pepper-beta",
    });
    const hashOtherSeason = computeTutorPseudoId({
      seasonId: "2027-S2",
      tutorId: rawTutorId,
      pepper: "pepper-alpha",
    });

    expect(hashA1).toMatch(/^0x[0-9a-f]{64}$/);
    expect(hashA1).toBe(hashA2); // 결정론
    expect(hashA1).not.toBe(hashB); // pepper 변경 시 해시 변경
    expect(hashA1).not.toBe(hashOtherSeason); // 시즌 변경 시 해시 변경
    expect(hashA1).not.toContain("tutor");
    expect(hashA1).not.toContain("202499887");
    expect(hashA1).not.toContain("virtual.kim");

    // 2) pepper 미설정 시: 비-production에서는 테스트 전용 값으로만 동작, production에서는 즉시 거부
    delete process.env.SEASON_PSEUDO_PEPPER;
    process.env.APP_ENV = "local";
    const testOnlyPepper = resolveSeasonPseudoPepper();
    expect(testOnlyPepper).toContain("test-only");

    const hashDefault = computeTutorPseudoId({
      seasonId: "2027-S1",
      tutorId: rawTutorId,
    });
    expect(hashDefault).toMatch(/^0x[0-9a-f]{64}$/);
    expect(hashDefault).not.toBe(hashA1);

    process.env.APP_ENV = "production";
    expect(() => resolveSeasonPseudoPepper()).toThrow(DomainError);
    expect(() =>
      computeTutorPseudoId({
        seasonId: "2027-S1",
        tutorId: rawTutorId,
      }),
    ).toThrow(DomainError);
  });
});

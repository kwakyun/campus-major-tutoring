import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  SEASON_BADGE_ACTIVATION_MIN_TUTORS,
  SEASON_BADGE_DISCLAIMER,
  SEASON_BADGE_INACTIVE_LABEL,
  SEASON_BADGE_NAMES,
  SEASON_BADGE_PERCENTILE_LABELS,
  SEASON_BADGE_TIER_CODES,
  SEASON_BADGE_TIER_META,
  type SeasonBadgeTierCode,
} from "../../apps/api/src/common/ports/season-badge.types";
import { SeasonMerkleAnchorAdapter } from "../../apps/api/src/modules/badge-ledger/anchor/merkle-anchor.adapter";
import { BadgeLedgerRepository } from "../../apps/api/src/modules/badge-ledger/ledger/badge-ledger.repository";
import { BadgeLedgerService } from "../../apps/api/src/modules/badge-ledger/ledger/badge-ledger.service";
import type { SeasonBookingActivity } from "../../apps/api/src/modules/badge-ledger/ledger/badge-ledger.types";
import {
  computeSeasonBadgeLeaf,
  computeTutorPseudoId,
} from "../../apps/api/src/modules/badge-ledger/merkle/season-merkle";
import {
  computePolicyHash,
  SEASON_BADGE_POLICY_V1,
  SEASON_BADGE_POLICY_V1_HASH,
} from "../../apps/api/src/modules/badge-ledger/policy/season-badge-policy";

const METAL_FORBIDDEN = ["브론즈", "실버", "골드", "플래티넘", "다이아"] as const;
const WEB3_FORBIDDEN = ["NFT", "SBT", "지갑", "가스", "토큰", "블록체인", "온체인"] as const;

describe("V5-E 시즌 배지 5등급 명칭 · 불변 조건 · 금지어 0건 검증", () => {
  it("AC-E1: 5등급 이름·백분위·표시 라벨·tierCode(1..5) 매핑이 D-V51-4와 정확히 일치한다", () => {
    expect(SEASON_BADGE_NAMES).toEqual(["메이트", "튜터", "프로", "펠로우", "마스터"]);
    expect(SEASON_BADGE_PERCENTILE_LABELS).toEqual([
      "활동 중",
      "상위 40%",
      "상위 15%",
      "상위 5%",
      "상위 1%",
    ]);
    expect(SEASON_BADGE_TIER_CODES).toEqual([
      "SEASON_TOP_1",
      "SEASON_TOP_5",
      "SEASON_TOP_15",
      "SEASON_TOP_40",
      "SEASON_ACTIVE",
    ]);

    const expected: Record<
      SeasonBadgeTierCode,
      { onChainTierCode: number; name: string; percentileLabel: string; displayLabel: string }
    > = {
      SEASON_ACTIVE: {
        onChainTierCode: 1,
        name: "메이트",
        percentileLabel: "활동 중",
        displayLabel: "메이트 · 활동 중",
      },
      SEASON_TOP_40: {
        onChainTierCode: 2,
        name: "튜터",
        percentileLabel: "상위 40%",
        displayLabel: "튜터 · 상위 40%",
      },
      SEASON_TOP_15: {
        onChainTierCode: 3,
        name: "프로",
        percentileLabel: "상위 15%",
        displayLabel: "프로 · 상위 15%",
      },
      SEASON_TOP_5: {
        onChainTierCode: 4,
        name: "펠로우",
        percentileLabel: "상위 5%",
        displayLabel: "펠로우 · 상위 5%",
      },
      SEASON_TOP_1: {
        onChainTierCode: 5,
        name: "마스터",
        percentileLabel: "상위 1%",
        displayLabel: "마스터 · 상위 1%",
      },
    };

    for (const [tierCode, exp] of Object.entries(expected) as Array<
      [SeasonBadgeTierCode, (typeof expected)[SeasonBadgeTierCode]]
    >) {
      const meta = SEASON_BADGE_TIER_META[tierCode];
      expect(meta.onChainTierCode).toBe(exp.onChainTierCode);
      expect(meta.name).toBe(exp.name);
      expect(meta.percentileLabel).toBe(exp.percentileLabel);
      expect(meta.displayLabel).toBe(exp.displayLabel);
    }
  });

  it("AC-E2 & AC-E3: 100명 활성 스냅샷 공개 응답이 5등급 전체에 tierName·percentileLabel·tierLabel을 반환하고 금지어가 0건이다", async () => {
    const repo = new BadgeLedgerRepository();
    const anchor = new SeasonMerkleAnchorAdapter({ mode: "dry-run" });
    const service = new BadgeLedgerService(repo, anchor);

    const bookings: SeasonBookingActivity[] = [];
    for (let i = 1; i <= 100; i += 1) {
      const tutorId = `naming-tutor-${String(i).padStart(3, "0")}`;
      const sessions = i <= 1 ? 6 : i <= 5 ? 5 : i <= 15 ? 4 : i <= 40 ? 2 : 1;
      for (let s = 1; s <= sessions; s += 1) {
        const day = String(1 + s * 2).padStart(2, "0");
        bookings.push({
          bookingId: `naming-bk-${i}-${s}`,
          tutorId,
          learnerId: `naming-learner-${i}-${s}`,
          status: "completed",
          totalMinutes: 60,
          completedAt: `2027-04-${day}T10:00:00.000Z`,
        });
      }
    }

    await service.computeAndSaveSnapshot("2027-S1", "badge-admin-1", {
      rehearsal: false,
      activitiesOverride: bookings,
    });

    const txHash = "0x" + "7".repeat(64);
    await service.recordAnchorReceipt("2027-S1", "badge-admin-1", {
      txHash,
      chainId: 84532,
      reason: "5등급 명칭 검증용 앵커",
    });

    const sampleTutors: Array<{
      tutorId: string;
      tierCode: SeasonBadgeTierCode;
      tierName: string;
      percentileLabel: string;
      tierLabel: string;
    }> = [
      {
        tutorId: "naming-tutor-001",
        tierCode: "SEASON_TOP_1",
        tierName: "마스터",
        percentileLabel: "상위 1%",
        tierLabel: "마스터 · 상위 1%",
      },
      {
        tutorId: "naming-tutor-003",
        tierCode: "SEASON_TOP_5",
        tierName: "펠로우",
        percentileLabel: "상위 5%",
        tierLabel: "펠로우 · 상위 5%",
      },
      {
        tutorId: "naming-tutor-010",
        tierCode: "SEASON_TOP_15",
        tierName: "프로",
        percentileLabel: "상위 15%",
        tierLabel: "프로 · 상위 15%",
      },
      {
        tutorId: "naming-tutor-025",
        tierCode: "SEASON_TOP_40",
        tierName: "튜터",
        percentileLabel: "상위 40%",
        tierLabel: "튜터 · 상위 40%",
      },
      {
        tutorId: "naming-tutor-080",
        tierCode: "SEASON_ACTIVE",
        tierName: "메이트",
        percentileLabel: "활동 중",
        tierLabel: "메이트 · 활동 중",
      },
    ];

    for (const sample of sampleTutors) {
      const res = service.getTutorPublicBadges(sample.tutorId);
      expect(res.items).toHaveLength(1);
      const badge = res.items[0];

      expect(badge.tierCode).toBe(sample.tierCode);
      expect(badge.tierName).toBe(sample.tierName);
      expect(badge.percentileLabel).toBe(sample.percentileLabel);
      expect(badge.tierLabel).toBe(sample.tierLabel);
      expect(badge.verified).toBe(true);
      expect(badge.anchorTxHash).toBe(txHash);
      expect(badge.explorerUrl).toContain(txHash);

      const serialized = JSON.stringify(res);
      for (const word of [...METAL_FORBIDDEN, ...WEB3_FORBIDDEN]) {
        expect(serialized).not.toContain(word);
      }
    }
  });

  it("AC-E7: policyHash·enum 키·onChainTierCode·머클 리프 산식·임계값(30명)·고지문이 불변이다", () => {
    expect(SEASON_BADGE_ACTIVATION_MIN_TUTORS).toBe(30);
    expect(SEASON_BADGE_INACTIVE_LABEL).toBe("이번 시즌 활동 대기");
    expect(SEASON_BADGE_DISCLAIMER).toBe(
      "이번 시즌 활동량 기준 상대 순위이며, 교육 품질 점수가 아닙니다.",
    );

    // V4 정책 해시 기준선(meta.label 기반)과 SEASON_BADGE_POLICY_V1_HASH가 100% 동일해야 함
    const v4CanonicalBaseline = {
      ...SEASON_BADGE_POLICY_V1,
      tiers: [
        { tierCode: "SEASON_TOP_1", onChainTierCode: 5, label: "시즌 상위 1%", topRatioPercent: 1 },
        { tierCode: "SEASON_TOP_5", onChainTierCode: 4, label: "시즌 상위 5%", topRatioPercent: 5 },
        { tierCode: "SEASON_TOP_15", onChainTierCode: 3, label: "시즌 상위 15%", topRatioPercent: 15 },
        { tierCode: "SEASON_TOP_40", onChainTierCode: 2, label: "시즌 상위 40%", topRatioPercent: 40 },
        { tierCode: "SEASON_ACTIVE", onChainTierCode: 1, label: "시즌 활동", topRatioPercent: null },
      ],
    };
    expect(computePolicyHash(v4CanonicalBaseline)).toBe(SEASON_BADGE_POLICY_V1_HASH);

    // 머클 리프는 onChainTierCode(1..5)만 인코딩하며 표시 명칭 변경과 무관하게 동일
    const pseudoId = computeTutorPseudoId({
      seasonId: "2027-S1",
      tutorId: "tutor-invariant-1",
      pepper: "invariant-pepper",
    });
    const codePairs: Array<[SeasonBadgeTierCode, 1 | 2 | 3 | 4 | 5]> = [
      ["SEASON_ACTIVE", 1],
      ["SEASON_TOP_40", 2],
      ["SEASON_TOP_15", 3],
      ["SEASON_TOP_5", 4],
      ["SEASON_TOP_1", 5],
    ];
    for (const [enumCode, numericCode] of codePairs) {
      const leafByEnum = computeSeasonBadgeLeaf({
        seasonIdOnChain: 20271,
        tutorPseudoId: pseudoId,
        tierCode: enumCode,
      });
      const leafByNumeric = computeSeasonBadgeLeaf({
        seasonIdOnChain: 20271,
        tutorPseudoId: pseudoId,
        tierCode: numericCode,
      });
      expect(leafByEnum).toBe(leafByNumeric);
    }
  });

  it("AC-E3 & AC-E8: 배지 UI·튜터 프로필·정책 v3 문서에 금속명·Web3 7용어·시간당·fontWeight 800·v4 hex가 0건이다", () => {
    const uiFiles = [
      "apps/web/src/components/season-badge-chip.tsx",
      "apps/web/src/lib/api/badge-claim.ts",
      "apps/web/src/app/tutors/[id]/page.tsx",
    ];
    const v4Hexes = [
      "#D2F824",
      "#1E5B45",
      "#174837",
      "#E6F0EA",
      "#B45309",
      "#FAFAF7",
      "#F3F2EC",
      "#E5E3DB",
      "#14161A",
    ];

    for (const relPath of uiFiles) {
      const content = readFileSync(path.resolve(process.cwd(), relPath), "utf8");
      for (const word of [...METAL_FORBIDDEN, ...WEB3_FORBIDDEN, "선배", "후배", "/시간", "시간당", "시급"]) {
        expect(content, `${relPath} must not contain "${word}"`).not.toContain(word);
      }
      expect(content).not.toMatch(/fontWeight:\s*(800|900)/);
      expect(content).not.toMatch(/font-weight:\s*(800|900)/);
      for (const hex of v4Hexes) {
        expect(content.toUpperCase()).not.toContain(hex);
      }
    }

    const chipContent = readFileSync(
      path.resolve(process.cwd(), "apps/web/src/components/season-badge-chip.tsx"),
      "utf8",
    );
    expect(chipContent).toContain("시즌 활동 배지 안내");
    expect(chipContent).toContain("기록 검증됨");
    expect(chipContent).toContain("고급 검증 정보 보기");
    expect(chipContent).toContain("외부 원장에서 기록 확인 ↗");

    const profileContent = readFileSync(
      path.resolve(process.cwd(), "apps/web/src/app/tutors/[id]/page.tsx"),
      "utf8",
    );
    expect(profileContent).toContain("tutor-trust-metrics");
    expect(profileContent).toContain("tutor-season-activity");
    expect(profileContent).toContain("총 {course.askingPrice.toLocaleString()}원");

    const policyDoc = readFileSync(
      path.resolve(process.cwd(), "docs/policies/season-badge-policy-v3-naming.md"),
      "utf8",
    );
    for (const tierName of SEASON_BADGE_NAMES) {
      expect(policyDoc).toContain(tierName);
    }
    for (const word of [...METAL_FORBIDDEN, ...WEB3_FORBIDDEN]) {
      expect(policyDoc).not.toContain(word);
    }
  });
});

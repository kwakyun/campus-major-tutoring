import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  calculateCancelRefundPolicy,
  calculateDisputeGraceStatus,
  calculateLearnerNoShowSettlement,
  evaluateTutorNoShowEligibility,
  resolveNoShowStrikeStep,
} from "../../apps/api/src/modules/safety/safety-policy.calculator";

function walkTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkTsFiles(full));
    } else if (full.endsWith(".ts") && !full.endsWith(".spec.ts")) {
      results.push(full);
    }
  }
  return results;
}

describe("V5-C 체크인·노쇼 정책 파라미터 env 반응 검증 (AC-C8)", () => {
  it("POLICY_DEPOSIT_RATE_PERCENT를 20에서 30으로 변경하면 튜터 보상과 학습자 환불 계산이 즉시 따라 바뀐다", () => {
    const agreedPrice = 50000;

    const atDefault = calculateLearnerNoShowSettlement(agreedPrice, {
      APP_ENV: "test",
      POLICY_DEPOSIT_RATE_PERCENT: "20",
    });
    expect(atDefault.depositRatePercent).toBe(20);
    expect(atDefault.tutorCompensationAmount).toBe(10000);
    expect(atDefault.learnerRefundAmount).toBe(40000);
    expect(atDefault.tutorCompensationAmount + atDefault.learnerRefundAmount).toBe(agreedPrice);
    expect(atDefault.duplicateForfeiturePrevented).toBe(true);

    const atThirty = calculateLearnerNoShowSettlement(agreedPrice, {
      APP_ENV: "test",
      POLICY_DEPOSIT_RATE_PERCENT: "30",
    });
    expect(atThirty.depositRatePercent).toBe(30);
    expect(atThirty.tutorCompensationAmount).toBe(15000);
    expect(atThirty.learnerRefundAmount).toBe(35000);
    expect(atThirty.tutorCompensationAmount + atThirty.learnerRefundAmount).toBe(agreedPrice);
    expect(atThirty.policySource).toBe("env");
  });

  it("POLICY_CANCEL_FREE_HOURS_BEFORE env 변경에 따라 무료 취소 판정이 달라진다", () => {
    const startIso = "2027-03-10T12:00:00.000Z";
    const nowIso = "2027-03-09T18:00:00.000Z"; // 시작 18시간 전

    const strict24 = calculateCancelRefundPolicy(40000, startIso, nowIso, {
      APP_ENV: "test",
      POLICY_CANCEL_FREE_HOURS_BEFORE: "24",
      POLICY_DEPOSIT_RATE_PERCENT: "20",
    });
    expect(strict24.isFreeCancel).toBe(false);
    expect(strict24.tutorCompensationAmount).toBe(8000);
    expect(strict24.learnerRefundAmount).toBe(32000);

    const relaxed12 = calculateCancelRefundPolicy(40000, startIso, nowIso, {
      APP_ENV: "test",
      POLICY_CANCEL_FREE_HOURS_BEFORE: "12",
      POLICY_DEPOSIT_RATE_PERCENT: "20",
    });
    expect(relaxed12.isFreeCancel).toBe(true);
    expect(relaxed12.tutorCompensationAmount).toBe(0);
    expect(relaxed12.learnerRefundAmount).toBe(40000);
  });

  it("POLICY_TUTOR_NOSHOW_GRACE_MIN 및 POLICY_NOSHOW_STRIKE_LADDER env 변경을 반영한다", () => {
    const startIso = "2027-03-10T10:00:00.000Z";
    const nowIso = "2027-03-10T10:12:00.000Z"; // 12분 경과

    const grace15 = evaluateTutorNoShowEligibility(startIso, false, nowIso, {
      APP_ENV: "test",
      POLICY_TUTOR_NOSHOW_GRACE_MIN: "15",
    });
    expect(grace15.eligible).toBe(false);

    const grace10 = evaluateTutorNoShowEligibility(startIso, false, nowIso, {
      APP_ENV: "test",
      POLICY_TUTOR_NOSHOW_GRACE_MIN: "10",
    });
    expect(grace10.eligible).toBe(true);

    const customLadder = JSON.stringify([
      { strike: 1, action: "soft_notice" },
      { strike: 2, action: "temp_ban_7d" },
    ]);
    expect(
      resolveNoShowStrikeStep(0, { APP_ENV: "test", POLICY_NOSHOW_STRIKE_LADDER: customLadder }),
    ).toEqual({ strike: 1, action: "soft_notice" });
    expect(
      resolveNoShowStrikeStep(1, { APP_ENV: "test", POLICY_NOSHOW_STRIKE_LADDER: customLadder }),
    ).toEqual({ strike: 2, action: "temp_ban_7d" });
  });

  it("POLICY_DISPUTE_GRACE_HOURS env 변경에 따라 분쟁 유예 종료 시각과 정산 가능 상태가 바뀐다", () => {
    const decidedAt = "2027-03-10T12:00:00.000Z";
    const nowAt30h = "2027-03-11T18:00:00.000Z";

    const grace48 = calculateDisputeGraceStatus(decidedAt, nowAt30h, {
      APP_ENV: "test",
      POLICY_DISPUTE_GRACE_HOURS: "48",
    });
    expect(grace48.withinGracePeriod).toBe(true);
    expect(grace48.settlementReleasable).toBe(false);

    const grace24 = calculateDisputeGraceStatus(decidedAt, nowAt30h, {
      APP_ENV: "test",
      POLICY_DISPUTE_GRACE_HOURS: "24",
    });
    expect(grace24.withinGracePeriod).toBe(false);
    expect(grace24.settlementReleasable).toBe(true);
  });

  it("safety 모듈 코드에 폐기된 12500 리터럴이 0건이다", () => {
    const safetyDir = path.resolve(process.cwd(), "apps/api/src/modules/safety");
    for (const file of walkTsFiles(safetyDir)) {
      const content = readFileSync(file, "utf8");
      expect(content).not.toContain("12500");
    }
  });
});

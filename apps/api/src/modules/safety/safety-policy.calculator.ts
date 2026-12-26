import { getPolicyParams, type NoShowStrikeStep, type PolicyParams } from "../../common/policy/policy-params";

const MS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;
const MINUTES_PER_HOUR = 60;
export const MS_PER_MINUTE = SECONDS_PER_MINUTE * MS_PER_SECOND;
export const MS_PER_HOUR = MINUTES_PER_HOUR * MS_PER_MINUTE;
const PERCENT_DIVISOR = 100;

export interface LearnerNoShowSettlement {
  depositRatePercent: number;
  agreedPriceAmount: number;
  tutorCompensationAmount: number;
  learnerRefundAmount: number;
  duplicateForfeiturePrevented: true;
  policySource: PolicyParams["sources"]["depositRatePercent"];
}

export interface CancelRefundPolicyResult {
  isFreeCancel: boolean;
  cancelFreeHoursBefore: number;
  hoursUntilStart: number;
  depositRatePercent: number;
  tutorCompensationAmount: number;
  learnerRefundAmount: number;
}

export interface TutorNoShowEvaluation {
  eligible: boolean;
  elapsedMinutes: number;
  graceMinutes: number;
  tutorCheckedInStart: boolean;
}

export interface DisputeGraceStatus {
  decidedAt: string;
  graceHours: number;
  graceEndsAt: string;
  withinGracePeriod: boolean;
  settlementReleasable: boolean;
}

/**
 * 학습자 노쇼(또는 무료 취소 기한 경과 취소) 시 정산 계산.
 * 반드시 getPolicyParams()에서 POLICY_DEPOSIT_RATE_PERCENT를 읽으며,
 * 동일 손실에 대한 보증금·수업료 중복 몰수를 방지(합계 === agreedPriceAmount)한다.
 */
export function calculateLearnerNoShowSettlement(
  agreedPriceAmount: number,
  env: NodeJS.ProcessEnv = process.env,
): LearnerNoShowSettlement {
  const policy = getPolicyParams(env);
  const safeTotal = Math.max(0, Math.floor(agreedPriceAmount));
  const tutorCompensationAmount = Math.floor(
    (safeTotal * policy.depositRatePercent) / PERCENT_DIVISOR,
  );
  const learnerRefundAmount = safeTotal - tutorCompensationAmount;

  return {
    depositRatePercent: policy.depositRatePercent,
    agreedPriceAmount: safeTotal,
    tutorCompensationAmount,
    learnerRefundAmount,
    duplicateForfeiturePrevented: true,
    policySource: policy.sources.depositRatePercent,
  };
}

/**
 * 수업 시작 전 취소 시 무료 취소 기준(POLICY_CANCEL_FREE_HOURS_BEFORE) 적용 계산.
 */
export function calculateCancelRefundPolicy(
  agreedPriceAmount: number,
  scheduledStartIso: string,
  nowIso: string = new Date().toISOString(),
  env: NodeJS.ProcessEnv = process.env,
): CancelRefundPolicyResult {
  const policy = getPolicyParams(env);
  const safeTotal = Math.max(0, Math.floor(agreedPriceAmount));
  const hoursUntilStart = (Date.parse(scheduledStartIso) - Date.parse(nowIso)) / MS_PER_HOUR;

  if (hoursUntilStart >= policy.cancelFreeHoursBefore) {
    return {
      isFreeCancel: true,
      cancelFreeHoursBefore: policy.cancelFreeHoursBefore,
      hoursUntilStart,
      depositRatePercent: policy.depositRatePercent,
      tutorCompensationAmount: 0,
      learnerRefundAmount: safeTotal,
    };
  }

  const settlement = calculateLearnerNoShowSettlement(safeTotal, env);
  return {
    isFreeCancel: false,
    cancelFreeHoursBefore: policy.cancelFreeHoursBefore,
    hoursUntilStart,
    depositRatePercent: settlement.depositRatePercent,
    tutorCompensationAmount: settlement.tutorCompensationAmount,
    learnerRefundAmount: settlement.learnerRefundAmount,
  };
}

/**
 * 튜터 노쇼 요건(시작 유예 경과 + 시작 체크인 없음) 평가.
 */
export function evaluateTutorNoShowEligibility(
  scheduledStartIso: string,
  tutorCheckedInStart: boolean,
  nowIso: string = new Date().toISOString(),
  env: NodeJS.ProcessEnv = process.env,
): TutorNoShowEvaluation {
  const policy = getPolicyParams(env);
  const elapsedMinutes = (Date.parse(nowIso) - Date.parse(scheduledStartIso)) / MS_PER_MINUTE;
  return {
    eligible: !tutorCheckedInStart && elapsedMinutes >= policy.tutorNoShowGraceMin,
    elapsedMinutes,
    graceMinutes: policy.tutorNoShowGraceMin,
    tutorCheckedInStart,
  };
}

/**
 * 노쇼 누적 제재 단계(POLICY_NOSHOW_STRIKE_LADDER) 산출.
 */
export function resolveNoShowStrikeStep(
  priorStrikeCount: number,
  env: NodeJS.ProcessEnv = process.env,
): NoShowStrikeStep {
  const policy = getPolicyParams(env);
  const nextStrikeNumber = Math.max(1, priorStrikeCount + 1);
  const exact = policy.noShowStrikeLadder.find((step) => step.strike === nextStrikeNumber);
  if (exact) {
    return exact;
  }
  const sorted = [...policy.noShowStrikeLadder].sort((a, b) => a.strike - b.strike);
  return sorted[sorted.length - 1];
}

/**
 * 완료 확인 후 분쟁 유예 타이머(POLICY_DISPUTE_GRACE_HOURS) 상태 계산.
 * 자동 정산/자동 캡처 스케줄러를 두지 않고 조건 확인 가능한 계산형 상태를 반환한다.
 */
export function calculateDisputeGraceStatus(
  decidedAtIso: string,
  nowIso: string = new Date().toISOString(),
  env: NodeJS.ProcessEnv = process.env,
): DisputeGraceStatus {
  const policy = getPolicyParams(env);
  const decidedMs = Date.parse(decidedAtIso);
  const graceEndsMs = decidedMs + policy.disputeGraceHours * MS_PER_HOUR;
  const nowMs = Date.parse(nowIso);
  const withinGracePeriod = nowMs < graceEndsMs;

  return {
    decidedAt: decidedAtIso,
    graceHours: policy.disputeGraceHours,
    graceEndsAt: new Date(graceEndsMs).toISOString(),
    withinGracePeriod,
    settlementReleasable: !withinGracePeriod,
  };
}

/**
 * ISO 타임스탬프로부터 시즌 키(YYYY-S1 | YYYY-S2 | YYYY-W) 계산.
 */
export function deriveSeasonKeyFromIso(iso: string): string {
  const d = new Date(iso);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1;
  const FIRST_SEMESTER_START = 3;
  const FIRST_SEMESTER_END = 8;
  const SECOND_SEMESTER_END = 11;
  if (month >= FIRST_SEMESTER_START && month <= FIRST_SEMESTER_END) {
    return `${year}-S1`;
  }
  if (month > FIRST_SEMESTER_END && month <= SECOND_SEMESTER_END) {
    return `${year}-S2`;
  }
  return `${year}-W`;
}

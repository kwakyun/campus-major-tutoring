export interface AiQuotaRule {
  monthlyLimit: number;
  hardCap: number;
}

/** D-C4 확정: 월 초안 20(하드캡 30) · 교재 2(하드캡 3) */
export const AI_QUOTA_POLICY: Readonly<Record<"curriculumDraft" | "textbook", AiQuotaRule>> = {
  curriculumDraft: { monthlyLimit: 20, hardCap: 30 },
  textbook: { monthlyLimit: 2, hardCap: 3 },
};

export const AI_RATE_LIMITS = {
  curriculumDraftPerHour: 5,
  concurrentTextbookJobs: 1,
} as const;

export const AI_TEXTBOOK_LIMITS = {
  minUnits: 2,
  maxUnits: 8,
  maxSourceMaterialChars: 20000,
} as const;

/**
 * 차감 규칙(확정): 월 한도(20/2) 도달 시 429 AI_QUOTA_EXCEEDED.
 * 하드캡(30/3)은 어떤 경우에도 넘지 않는다(보너스·정책 변경 포함 상한).
 * 실패·타임아웃·재시도·규칙 기반 폴백은 차감하지 않는다.
 */
export type AiUsageKind = "curriculumDraft" | "textbook";

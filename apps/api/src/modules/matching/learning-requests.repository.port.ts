export type LearningRequestStatus = "open" | "matched" | "waitlisted" | "expired" | "withdrawn";
export type AcquisitionChannel =
  | "organic"
  | "community_post"
  | "referral_manual"
  | "paid_ad"
  | "direct";
/** events.yaml acquisition_and_matching.matching_failure_reason */
export type MatchingFailureReason =
  | "time_mismatch"
  | "price_gap"
  | "subject_or_level_mismatch"
  | "quality_concern"
  | "no_candidate";

export interface LearningRequestRecord {
  id: string;
  learnerId: string;
  goal: string;
  level: string | null; // 값 없음 = "수준 확인 필요", 부적격 처리 아님(data-model.md §7)
  deadline: string | null;
  /** @deprecated 레거시 최소/최대(1시간 기준). 전환기 동안만 유지 — 임의 총액 변환 금지 */
  budgetRange: { min?: number; max?: number } | null;
  /** D-C4/PLAN: 총 지불 희망 금액(원). 1 이상 정수, 미입력 null */
  totalBudgetAmount: number | null;
  desiredWindows: { start: string; end: string }[];
  lifeZoneId: string;
  acquisitionChannel: AcquisitionChannel | null;
  status: LearningRequestStatus;
  matchingFailureReason: MatchingFailureReason | null;
  operatorNote: string | null;
  createdAt: string;
}

export interface CreateLearningRequestInput {
  goal: string;
  level?: string | null;
  deadline?: string | null;
  /** @deprecated 레거시 — 전환기 동안만 수용 */
  budgetRange?: { min?: number; max?: number } | null;
  totalBudgetAmount?: number | null; // 1 이상 정수만
  desiredWindows?: { start: string; end: string }[];
  lifeZoneId: string;
  acquisitionChannel?: AcquisitionChannel | null;
}

export interface LearningRequestsRepositoryPort {
  create(learnerId: string, input: CreateLearningRequestInput): Promise<LearningRequestRecord>;
  findById(id: string): Promise<LearningRequestRecord | undefined>;
  requireOwnedOrOperator(
    id: string,
    user: { userId: string; roles: string[]; operatorPermissions?: string[] },
  ): Promise<LearningRequestRecord>;
  listByLearner(learnerId: string): Promise<LearningRequestRecord[]>;
  listForAdmin(status?: string): Promise<LearningRequestRecord[]>;
  withdraw(id: string, learnerId: string): Promise<LearningRequestRecord>;
  assist(
    id: string,
    nextStatus: LearningRequestStatus,
    reason: MatchingFailureReason | null,
    note: string | null,
  ): Promise<LearningRequestRecord>;
}

export const LEARNING_REQUESTS_REPOSITORY = Symbol("LEARNING_REQUESTS_REPOSITORY");

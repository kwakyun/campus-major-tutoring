export type VerificationType = "school_enrollment" | "major" | "career" | "certification";
export type VerificationStatus = "self_reported" | "pending" | "verified" | "rejected";

export interface VerificationRecord {
  id: string;
  userId: string;
  type: VerificationType;
  status: VerificationStatus;
  evidenceKey: string | null;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  rejectionReason: string | null;
  createdAt?: string;
}

export const VERIFICATION_REPOSITORY = Symbol("VERIFICATION_REPOSITORY");

/**
 * 신원·학력 확인(Verification) 저장소 포트.
 */
export interface VerificationRepositoryPort {
  create(userId: string, type: VerificationType, evidenceKey: string): VerificationRecord;
  listByUser(userId: string): VerificationRecord[];
  findById(id: string): VerificationRecord | undefined;
  listAll(status?: VerificationStatus): VerificationRecord[];
  updateReview(
    id: string,
    reviewerId: string,
    decision: "verified" | "rejected",
    rejectionReason?: string | null,
  ): VerificationRecord | undefined;
}

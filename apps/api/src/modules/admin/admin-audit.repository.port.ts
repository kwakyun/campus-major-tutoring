export type AdminAuditActionType =
  | "verification_review"
  | "course_review"
  | "review_moderation"
  | "safety_queue_resolve";

export interface AdminAuditRecord {
  id: string;
  actionType: AdminAuditActionType;
  targetId: string;
  reviewerId: string;
  decision: string;
  reason: string | null;
  reviewedAt: string;
}

export interface CreateAdminAuditInput {
  actionType: AdminAuditActionType;
  targetId: string;
  reviewerId: string;
  decision: string;
  reason?: string | null;
}

export const ADMIN_AUDIT_REPOSITORY = Symbol("ADMIN_AUDIT_REPOSITORY");

/**
 * 관리자 심사·모더레이션 감사 로그 저장소 포트.
 * course_review_audits 및 운영 감사 이력을 Postgres 어댑터로 교체 가능하게 분리한다.
 */
export interface AdminAuditRepositoryPort {
  record(input: CreateAdminAuditInput): Promise<AdminAuditRecord>;
  listAll(): Promise<AdminAuditRecord[]>;
  listByTarget(targetId: string): Promise<AdminAuditRecord[]>;
}

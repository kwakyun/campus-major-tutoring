import { Inject, Injectable, Optional } from "@nestjs/common";
import { DomainError } from "../../common/errors";
import { SessionUser } from "../auth/session-user";
import { USER_REPOSITORY, type UserRepositoryPort } from "../auth/user.repository.port";
import {
  VERIFICATION_REPOSITORY,
  type VerificationRecord,
  type VerificationRepositoryPort,
  type VerificationStatus,
  type VerificationType,
} from "./verification.repository.port";

export interface VerificationBadge {
  type: VerificationType;
  status: "verified";
}

const TYPES: VerificationType[] = ["school_enrollment", "major", "career", "certification"];

@Injectable()
export class VerificationsService {
  constructor(
    @Inject(VERIFICATION_REPOSITORY) private readonly repo: VerificationRepositoryPort,
    @Optional() @Inject(USER_REPOSITORY) private readonly users?: UserRepositoryPort,
  ) {}

  async create(
    user: SessionUser,
    body: { type?: VerificationType; evidenceKey?: string },
  ): Promise<VerificationRecord> {
    if (!body?.type || !body?.evidenceKey) {
      throw new DomainError("VALIDATION_ERROR", "type과 evidenceKey는 필수입니다.");
    }
    if (!TYPES.includes(body.type)) {
      throw new DomainError("VALIDATION_ERROR", `지원하지 않는 인증 유형입니다: ${body.type}`);
    }
    return this.repo.create(user.userId, body.type, body.evidenceKey);
  }

  async listMine(user: SessionUser): Promise<VerificationRecord[]> {
    return this.repo.listByUser(user.userId);
  }

  /** 본인 또는 심사 담당 운영자만 조회할 수 있다(authorization.md §2). */
  async getOne(user: SessionUser, id: string): Promise<VerificationRecord> {
    const record = await this.repo.findById(id);
    if (!record) throw new DomainError("NOT_FOUND", "인증 신청을 찾을 수 없습니다.");
    const isOwner = record.userId === user.userId;
    const isReviewer = user.roles.includes("operator") && user.operatorPermissions?.includes("ops.verification_review");
    if (!isOwner && !isReviewer) {
      throw new DomainError("FORBIDDEN", "본인 또는 심사 담당 운영자만 조회할 수 있습니다.");
    }
    return record;
  }

  /**
   * 공개 배지: status=verified인 기록만 내보낸다(IMP-01-R9).
   */
  async listVerifiedBadges(userId: string): Promise<VerificationBadge[]> {
    const records = await this.repo.listByUser(userId);
    return records
      .filter((r) => r.status === "verified")
      .map((r) => ({ type: r.type, status: "verified" as const }));
  }

  /** Track F(AdminModule) 전용 전체 인증 신청 목록 조회 */
  async listAllForAdmin(status?: VerificationStatus): Promise<VerificationRecord[]> {
    return this.repo.listAll(status);
  }

  /** Track F(AdminModule) 전용 인증 심사 승인/반려 */
  async reviewVerification(
    id: string,
    reviewerId: string,
    decision: "verified" | "rejected",
    reason?: string,
  ): Promise<VerificationRecord> {
    if (decision !== "verified" && decision !== "rejected") {
      throw new DomainError("VALIDATION_ERROR", "심사 결정은 verified 또는 rejected여야 합니다.");
    }
    const trimmedReason = reason?.trim() ?? "";
    if (decision === "rejected" && !trimmedReason) {
      throw new DomainError("VALIDATION_ERROR", "인증 반려 시 반려 사유(rejectionReason)를 입력해야 합니다.");
    }

    const updated = await this.repo.updateReview(id, reviewerId, decision, trimmedReason || null);
    if (!updated) {
      throw new DomainError("NOT_FOUND", "인증 신청을 찾을 수 없습니다.");
    }

    if (decision === "verified" && this.users) {
      await this.users.updateVerificationStatus(updated.userId, "verified");
    }

    return updated;
  }
}

import { Injectable } from "@nestjs/common";
import { DomainError } from "../../common/errors";
import { SessionUser } from "../auth/session-user";
import { VerificationRecord, VerificationsRepository } from "./verifications.repository";

export interface VerificationBadge {
  type: VerificationRecord["type"];
  status: "verified";
}

const TYPES: VerificationRecord["type"][] = ["school_enrollment", "major", "career", "certification"];

@Injectable()
export class VerificationsService {
  constructor(private readonly repo: VerificationsRepository) {}

  create(user: SessionUser, body: { type?: VerificationRecord["type"]; evidenceKey?: string }): VerificationRecord {
    if (!body?.type || !body?.evidenceKey) {
      throw new DomainError("VALIDATION_ERROR", "type과 evidenceKey는 필수입니다.");
    }
    if (!TYPES.includes(body.type)) {
      throw new DomainError("VALIDATION_ERROR", `지원하지 않는 인증 유형입니다: ${body.type}`);
    }
    return this.repo.create(user.userId, body.type, body.evidenceKey);
  }

  listMine(user: SessionUser): VerificationRecord[] {
    return this.repo.listByUser(user.userId);
  }

  /** 본인 또는 심사 담당 운영자만 조회할 수 있다(authorization.md §2). */
  getOne(user: SessionUser, id: string): VerificationRecord {
    const record = this.repo.findById(id);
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
   * pending·self_reported·rejected는 반려 사유 같은 내부 정보가 새지 않도록 공개하지 않는다.
   */
  listVerifiedBadges(userId: string): VerificationBadge[] {
    return this.repo
      .listByUser(userId)
      .filter((r) => r.status === "verified")
      .map((r) => ({ type: r.type, status: "verified" as const }));
  }
}

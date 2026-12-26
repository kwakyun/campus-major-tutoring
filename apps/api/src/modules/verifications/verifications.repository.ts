import { Injectable } from "@nestjs/common";
import { ResettableForTest } from "../../common/resettable";
import {
  VerificationRecord,
  VerificationRepositoryPort,
  VerificationStatus,
  VerificationType,
} from "./verification.repository.port";

export type { VerificationRecord, VerificationStatus, VerificationType };

@Injectable()
export class VerificationsRepository implements VerificationRepositoryPort, ResettableForTest {
  private records: VerificationRecord[] = [];
  private seq = 1;

  constructor() {
    this.resetForTest();
  }

  /**
   * 시드 상태로 되돌린다.
   * IMP-01-R6: APP_ENV=local에서만 seed-tutor-0003의 재학 인증 1건을 verified로 둔다.
   */
  resetForTest(): void {
    this.records = [];
    this.seq = 1;
    if ((process.env.APP_ENV ?? "local") === "local") {
      this.records.push({
        id: "verification-seed-0003",
        userId: "seed-tutor-0003",
        type: "school_enrollment",
        status: "verified",
        evidenceKey: null,
        reviewedBy: "seed-operator-0001",
        reviewedAt: "2026-09-01T00:00:00.000Z",
        rejectionReason: null,
        createdAt: "2026-09-01T00:00:00.000Z",
      });
    }
  }

  async create(userId: string, type: VerificationType, evidenceKey: string): Promise<VerificationRecord> {
    const record: VerificationRecord = {
      id: `verification-${this.seq++}`,
      userId,
      type,
      status: "pending",
      evidenceKey,
      reviewedBy: null,
      reviewedAt: null,
      rejectionReason: null,
      createdAt: new Date().toISOString(),
    };
    this.records.push(record);
    return record;
  }

  async listByUser(userId: string): Promise<VerificationRecord[]> {
    return this.records.filter((r) => r.userId === userId);
  }

  async findById(id: string): Promise<VerificationRecord | undefined> {
    return this.records.find((r) => r.id === id);
  }

  async listAll(status?: VerificationStatus): Promise<VerificationRecord[]> {
    if (!status) return [...this.records];
    return this.records.filter((r) => r.status === status);
  }

  async updateReview(
    id: string,
    reviewerId: string,
    decision: "verified" | "rejected",
    rejectionReason?: string | null,
  ): Promise<VerificationRecord | undefined> {
    const record = this.records.find((r) => r.id === id);
    if (!record) return undefined;

    record.status = decision;
    record.reviewedBy = reviewerId;
    record.reviewedAt = new Date().toISOString();
    record.rejectionReason = decision === "rejected" ? (rejectionReason ?? null) : null;
    return record;
  }
}

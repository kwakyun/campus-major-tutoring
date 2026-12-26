import { Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { ResettableForTest } from "../../common/resettable";
import { hashPassword } from "./password.util";
import type { SessionUser } from "./session-user";
import {
  AuthSessionRepositoryPort,
  CreateUserInput,
  FREELANCER_POLICY_VERSION,
  FreelancerConsentRecord,
  UserRecord,
  UserRepositoryPort,
} from "./user.repository.port";

export const SEED_DEMO_PASSWORD = "Password123!";
const SEED_PASSWORD_HASH = hashPassword(SEED_DEMO_PASSWORD);
const SEED_TIMESTAMP = "2026-01-01T00:00:00.000Z";

function createSeedUsers(): UserRecord[] {
  return [
    {
      userId: "seed-learner-prep-0001",
      email: "learner-prep@campus.ac.kr",
      displayName: "학생 학습자",
      passwordHash: SEED_PASSWORD_HASH,
      roles: ["learner"],
      identityVerificationStatus: "self_reported",
      schoolAffiliation: { campusId: null, affiliationType: "prep" },
      freelancerAcknowledgedAt: null,
      freelancerPolicyVersion: null,
      createdAt: SEED_TIMESTAMP,
    },
    {
      userId: "seed-learner-enrolled-0001",
      email: "learner-enrolled@campus.ac.kr",
      displayName: "재학생 학습자",
      passwordHash: SEED_PASSWORD_HASH,
      roles: ["learner"],
      identityVerificationStatus: "verified",
      schoolAffiliation: { campusId: "campus-dev-1", affiliationType: "enrolled" },
      freelancerAcknowledgedAt: null,
      freelancerPolicyVersion: null,
      createdAt: SEED_TIMESTAMP,
    },
    {
      userId: "seed-tutor-0001",
      email: "tutor@campus.ac.kr",
      displayName: "전공 튜터",
      passwordHash: SEED_PASSWORD_HASH,
      roles: ["tutor"],
      identityVerificationStatus: "pending",
      schoolAffiliation: { campusId: "campus-dev-1", affiliationType: "enrolled" },
      freelancerAcknowledgedAt: SEED_TIMESTAMP,
      freelancerPolicyVersion: FREELANCER_POLICY_VERSION,
      createdAt: SEED_TIMESTAMP,
    },
    {
      userId: "seed-tutor-0003",
      email: "tutor-verified@campus.ac.kr",
      displayName: "인증된 튜터",
      passwordHash: SEED_PASSWORD_HASH,
      roles: ["tutor"],
      identityVerificationStatus: "verified",
      schoolAffiliation: { campusId: "campus-dev-1", affiliationType: "enrolled" },
      freelancerAcknowledgedAt: SEED_TIMESTAMP,
      freelancerPolicyVersion: FREELANCER_POLICY_VERSION,
      createdAt: SEED_TIMESTAMP,
    },
    {
      userId: "seed-operator-0001",
      email: "operator@campus.ac.kr",
      displayName: "플랫폼 운영자",
      passwordHash: SEED_PASSWORD_HASH,
      roles: ["operator"],
      identityVerificationStatus: "verified",
      schoolAffiliation: { campusId: null, affiliationType: "none" },
      operatorPermissions: [
        "ops.verification_review",
        "ops.matching",
        "ops.course_review",
        "ops.dispute_resolution",
        "ops.finance",
        "ops.content_moderation",
      ],
      freelancerAcknowledgedAt: null,
      freelancerPolicyVersion: null,
      createdAt: SEED_TIMESTAMP,
    },
  ];
}

@Injectable()
export class InMemoryUserRepository implements UserRepositoryPort, ResettableForTest {
  private usersById = new Map<string, UserRecord>();
  private userIdByEmail = new Map<string, string>();
  private freelancerConsents: FreelancerConsentRecord[] = [];

  constructor() {
    this.seed();
  }

  private seed(): void {
    this.usersById.clear();
    this.userIdByEmail.clear();
    this.freelancerConsents = [];

    for (const user of createSeedUsers()) {
      this.usersById.set(user.userId, user);
      this.userIdByEmail.set(user.email.toLowerCase(), user.userId);
      if (user.freelancerAcknowledgedAt && user.freelancerPolicyVersion) {
        this.freelancerConsents.push({
          userId: user.userId,
          policyVersion: user.freelancerPolicyVersion,
          acknowledgedAt: user.freelancerAcknowledgedAt,
        });
      }
    }
  }

  resetForTest(): void {
    this.seed();
  }

  async findByEmail(email: string): Promise<UserRecord | null> {
    const normalized = email.trim().toLowerCase();
    const userId = this.userIdByEmail.get(normalized);
    if (!userId) return null;
    return this.usersById.get(userId) ?? null;
  }

  async findById(userId: string): Promise<UserRecord | null> {
    return this.usersById.get(userId) ?? null;
  }

  async createUser(input: CreateUserInput): Promise<UserRecord> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const userId = `user-${randomUUID()}`;
    const record: UserRecord = {
      userId,
      email: normalizedEmail,
      displayName: input.displayName.trim(),
      passwordHash: input.passwordHash,
      roles: [...input.roles],
      identityVerificationStatus: input.identityVerificationStatus,
      schoolAffiliation: { ...input.schoolAffiliation },
      freelancerAcknowledgedAt: input.freelancerAcknowledgedAt ?? null,
      freelancerPolicyVersion: input.freelancerPolicyVersion ?? null,
      ...(input.operatorPermissions ? { operatorPermissions: [...input.operatorPermissions] } : {}),
      createdAt: new Date().toISOString(),
    };

    this.usersById.set(record.userId, record);
    this.userIdByEmail.set(normalizedEmail, record.userId);
    return record;
  }

  async recordFreelancerConsent(
    userId: string,
    policyVersion: string,
    acknowledgedAt: string,
  ): Promise<void> {
    const user = this.usersById.get(userId);
    if (user) {
      user.freelancerAcknowledgedAt = acknowledgedAt;
      user.freelancerPolicyVersion = policyVersion;
    }
    this.freelancerConsents.push({ userId, policyVersion, acknowledgedAt });
  }

  async updateVerificationStatus(
    userId: string,
    status: SessionUser["identityVerificationStatus"],
  ): Promise<UserRecord | null> {
    const user = this.usersById.get(userId);
    if (!user) return null;
    user.identityVerificationStatus = status;
    return user;
  }

  getFreelancerConsents(): ReadonlyArray<FreelancerConsentRecord> {
    return this.freelancerConsents;
  }
}

@Injectable()
export class InMemoryAuthSessionRepository implements AuthSessionRepositoryPort, ResettableForTest {
  private revokedTokens = new Map<string, number>();

  resetForTest(): void {
    this.revokedTokens.clear();
  }

  async revokeToken(sessionId: string, expiresAtMs: number): Promise<void> {
    this.revokedTokens.set(sessionId, expiresAtMs);
    this.pruneExpired();
  }

  async isRevoked(sessionId: string): Promise<boolean> {
    this.pruneExpired();
    return this.revokedTokens.has(sessionId);
  }

  private pruneExpired(): void {
    const now = Date.now();
    for (const [sid, expMs] of this.revokedTokens.entries()) {
      if (expMs <= now) {
        this.revokedTokens.delete(sid);
      }
    }
  }
}

/**
 * AuthModule이 아직 import되지 않은 타 모듈의 @UseGuards(SessionGuard)에서도
 * 동일한 인메모리 저장소를 공유하기 위한 기본 싱글톤.
 */
export const sharedFallbackUserRepository = new InMemoryUserRepository();
export const sharedFallbackSessionRepository = new InMemoryAuthSessionRepository();

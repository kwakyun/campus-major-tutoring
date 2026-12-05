import { SessionUser } from "./session-user";

export const FREELANCER_POLICY_VERSION = "2026-01-freelancer-v1";

export interface UserRecord extends SessionUser {
  email: string;
  displayName: string;
  passwordHash: string;
  freelancerAcknowledgedAt: string | null;
  freelancerPolicyVersion: string | null;
  createdAt: string;
}

export interface AuthUserView {
  userId: string;
  email: string;
  displayName: string;
  roles: Array<"learner" | "tutor" | "operator">;
  identityVerificationStatus: "self_reported" | "pending" | "verified" | "rejected";
  schoolAffiliation: {
    campusId: string | null;
    affiliationType: "enrolled" | "prep" | "none";
  };
  freelancerAcknowledgedAt: string | null;
  operatorPermissions?: SessionUser["operatorPermissions"];
}

export interface FreelancerConsentRecord {
  userId: string;
  policyVersion: string;
  acknowledgedAt: string;
}

export interface CreateUserInput {
  email: string;
  displayName: string;
  passwordHash: string;
  roles: Array<"learner" | "tutor" | "operator">;
  identityVerificationStatus: SessionUser["identityVerificationStatus"];
  schoolAffiliation: SessionUser["schoolAffiliation"];
  freelancerAcknowledgedAt?: string | null;
  freelancerPolicyVersion?: string | null;
  operatorPermissions?: SessionUser["operatorPermissions"];
}

export interface UserRepositoryPort {
  findByEmail(email: string): Promise<UserRecord | null>;
  findById(userId: string): Promise<UserRecord | null>;
  createUser(input: CreateUserInput): Promise<UserRecord>;
  recordFreelancerConsent(
    userId: string,
    policyVersion: string,
    acknowledgedAt: string,
  ): Promise<void>;
  updateVerificationStatus(
    userId: string,
    status: SessionUser["identityVerificationStatus"],
  ): Promise<UserRecord | null>;
}

export interface AuthSessionRepositoryPort {
  revokeToken(sessionId: string, expiresAtMs: number): Promise<void>;
  isRevoked(sessionId: string): Promise<boolean>;
}

export const USER_REPOSITORY = Symbol("USER_REPOSITORY");
export const AUTH_SESSION_REPOSITORY = Symbol("AUTH_SESSION_REPOSITORY");

export function toAuthUserView(record: UserRecord): AuthUserView {
  return {
    userId: record.userId,
    email: record.email,
    displayName: record.displayName,
    roles: [...record.roles],
    identityVerificationStatus: record.identityVerificationStatus,
    schoolAffiliation: { ...record.schoolAffiliation },
    freelancerAcknowledgedAt: record.freelancerAcknowledgedAt,
    ...(record.operatorPermissions ? { operatorPermissions: [...record.operatorPermissions] } : {}),
  };
}

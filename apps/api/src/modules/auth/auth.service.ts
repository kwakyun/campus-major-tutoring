import { Inject, Injectable } from "@nestjs/common";
import { DomainError } from "../../common/errors";
import { hashPassword, verifyPassword } from "./password.util";
import { signSessionToken, verifySessionToken } from "./session-token.util";
import type { SessionUser } from "./session-user";
import {
  AUTH_SESSION_REPOSITORY,
  type AuthSessionRepositoryPort,
  type AuthUserView,
  FREELANCER_POLICY_VERSION,
  toAuthUserView,
  USER_REPOSITORY,
  type UserRepositoryPort,
} from "./user.repository.port";

export interface RegisterInput {
  email?: unknown;
  password?: unknown;
  displayName?: unknown;
  role?: unknown;
  affiliationType?: unknown;
  campusId?: unknown;
  schoolAffiliation?: {
    campusId?: unknown;
    affiliationType?: unknown;
  };
  freelancerNoticeAccepted?: unknown;
  freelancerAgreementAccepted?: unknown;
}

export interface LoginInput {
  email?: unknown;
  password?: unknown;
}

export interface AuthResult {
  user: AuthUserView;
  sessionToken: string;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

@Injectable()
export class AuthService {
  constructor(
    @Inject(USER_REPOSITORY) private readonly userRepo: UserRepositoryPort,
    @Inject(AUTH_SESSION_REPOSITORY) private readonly sessionRepo: AuthSessionRepositoryPort,
  ) {}

  async register(input: RegisterInput): Promise<AuthResult> {
    if (input.role === "operator") {
      throw new DomainError("FORBIDDEN", "운영자 계정은 일반 회원가입으로 생성할 수 없습니다.");
    }

    if (input.role !== "learner" && input.role !== "tutor") {
      throw new DomainError("VALIDATION_ERROR", "역할은 learner 또는 tutor여야 합니다.");
    }

    if (typeof input.email !== "string" || !EMAIL_REGEX.test(input.email.trim())) {
      throw new DomainError("VALIDATION_ERROR", "유효한 이메일 주소를 입력해주세요.");
    }

    if (typeof input.password !== "string" || input.password.length < 8) {
      throw new DomainError("VALIDATION_ERROR", "비밀번호는 8자 이상이어야 합니다.");
    }

    if (typeof input.displayName !== "string" || input.displayName.trim().length === 0) {
      throw new DomainError("VALIDATION_ERROR", "이름(닉네임)을 입력해주세요.");
    }

    const acceptedFreelancer =
      input.freelancerAgreementAccepted === true || input.freelancerNoticeAccepted === true;

    if (input.role === "tutor" && !acceptedFreelancer) {
      throw new DomainError(
        "VALIDATION_ERROR",
        "튜터 회원가입 시 독립 프리랜서 고지 동의가 필요합니다.",
      );
    }

    const rawAffiliationType =
      input.schoolAffiliation?.affiliationType ?? input.affiliationType ?? "none";
    if (
      rawAffiliationType !== "enrolled" &&
      rawAffiliationType !== "prep" &&
      rawAffiliationType !== "none"
    ) {
      throw new DomainError("VALIDATION_ERROR", "유효하지 않은 학교 소속 유형입니다.");
    }

    const rawCampusId = input.schoolAffiliation?.campusId ?? input.campusId ?? null;
    const campusId =
      typeof rawCampusId === "string" && rawCampusId.trim().length > 0
        ? rawCampusId.trim()
        : null;

    const existing = await this.userRepo.findByEmail(input.email);
    if (existing) {
      throw new DomainError("CONDITION_NOT_MET", "이미 가입된 이메일입니다.");
    }

    const nowIso = new Date().toISOString();
    const passwordHash = hashPassword(input.password);

    const created = await this.userRepo.createUser({
      email: input.email,
      displayName: input.displayName,
      passwordHash,
      roles: [input.role],
      identityVerificationStatus: "self_reported",
      schoolAffiliation: {
        campusId,
        affiliationType: rawAffiliationType,
      },
      freelancerAcknowledgedAt: input.role === "tutor" ? nowIso : null,
      freelancerPolicyVersion: input.role === "tutor" ? FREELANCER_POLICY_VERSION : null,
    });

    if (input.role === "tutor") {
      await this.userRepo.recordFreelancerConsent(
        created.userId,
        FREELANCER_POLICY_VERSION,
        nowIso,
      );
    }

    const sessionToken = signSessionToken(created.userId);
    return {
      user: toAuthUserView(created),
      sessionToken,
    };
  }

  async login(input: LoginInput): Promise<AuthResult> {
    if (typeof input.email !== "string" || typeof input.password !== "string") {
      throw new DomainError("VALIDATION_ERROR", "이메일과 비밀번호를 입력해주세요.");
    }

    const user = await this.userRepo.findByEmail(input.email);
    if (!user || !verifyPassword(input.password, user.passwordHash)) {
      throw new DomainError("UNAUTHENTICATED", "이메일 또는 비밀번호가 올바르지 않습니다.");
    }

    const sessionToken = signSessionToken(user.userId);
    return {
      user: toAuthUserView(user),
      sessionToken,
    };
  }

  async logout(sessionCookieValue: string | undefined): Promise<void> {
    const payload = verifySessionToken(sessionCookieValue);
    if (payload) {
      await this.sessionRepo.revokeToken(payload.sid, payload.exp * 1000);
    }
  }

  async getMe(sessionUser: SessionUser): Promise<AuthUserView> {
    const record = await this.userRepo.findById(sessionUser.userId);
    if (record) {
      return toAuthUserView(record);
    }

    return {
      userId: sessionUser.userId,
      email: `${sessionUser.userId}@local.invalid`,
      displayName: sessionUser.userId,
      roles: [...sessionUser.roles],
      identityVerificationStatus: sessionUser.identityVerificationStatus,
      schoolAffiliation: { ...sessionUser.schoolAffiliation },
      freelancerAcknowledgedAt: null,
      ...(sessionUser.operatorPermissions
        ? { operatorPermissions: [...sessionUser.operatorPermissions] }
        : {}),
    };
  }
}

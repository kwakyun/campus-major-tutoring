import { Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { DomainError } from "../../common/errors";
import { isPgErrorCode, isUuid, toIsoOrNull, toIsoString } from "../../common/persistence/pg-id.util";
import { PgPoolService } from "../../common/persistence/postgres";
import type { SessionUser } from "./session-user";
import {
  CreateUserInput,
  UserRecord,
  UserRepositoryPort,
} from "./user.repository.port";

type UserRow = {
  id: string;
  email: string;
  display_name: string;
  password_hash: string | null;
  identity_verification_status: SessionUser["identityVerificationStatus"] | null;
  created_at: Date | string;
}

type RoleRow = {
  role: "learner" | "tutor" | "operator";
}

type OperatorPermissionRow = {
  permission: NonNullable<SessionUser["operatorPermissions"]>[number];
}

type AffiliationRow = {
  campus_id: string | null;
  affiliation_type: "enrolled" | "prep" | "none";
  verified_status: SessionUser["identityVerificationStatus"];
}

type FreelancerConsentRow = {
  policy_version: string;
  acknowledged_at: Date | string;
}

/**
 * 사용자·인증자격·역할·운영권한·프리랜서 동의 PostgreSQL 저장소 어댑터.
 * UserRepositoryPort가 이미 Promise 기반이므로 네이티브 async 쿼리로 직접 구현한다.
 */
@Injectable()
export class PgUserRepository implements UserRepositoryPort {
  constructor(private readonly pool: PgPoolService) {}

  private async hydrateUserRow(row: UserRow): Promise<UserRecord> {
    const [rolesRes, permsRes, affRes, consentRes] = await Promise.all([
      this.pool.query<RoleRow>(
        `SELECT role FROM user_roles WHERE user_id = $1 ORDER BY role ASC`,
        [row.id],
      ),
      this.pool.query<OperatorPermissionRow>(
        `SELECT permission FROM operator_permissions WHERE user_id = $1 ORDER BY permission ASC`,
        [row.id],
      ),
      this.pool.query<AffiliationRow>(
        `SELECT campus_id, affiliation_type, verified_status
           FROM user_campus_affiliations
          WHERE user_id = $1
          ORDER BY self_reported_at DESC
          LIMIT 1`,
        [row.id],
      ),
      this.pool.query<FreelancerConsentRow>(
        `SELECT policy_version, acknowledged_at
           FROM freelancer_consents
          WHERE user_id = $1
          ORDER BY acknowledged_at DESC
          LIMIT 1`,
        [row.id],
      ),
    ]);

    const roles = rolesRes.rows.map((r) => r.role);
    const operatorPermissions = permsRes.rows.map((p) => p.permission);
    const affiliation = affRes.rows[0];
    const consent = consentRes.rows[0];

    const identityVerificationStatus: SessionUser["identityVerificationStatus"] =
      row.identity_verification_status ?? affiliation?.verified_status ?? "self_reported";

    return {
      userId: row.id,
      email: row.email,
      displayName: row.display_name,
      passwordHash: row.password_hash ?? "",
      roles,
      identityVerificationStatus,
      schoolAffiliation: {
        campusId: affiliation?.campus_id ?? null,
        affiliationType: affiliation?.affiliation_type ?? "none",
      },
      freelancerAcknowledgedAt: consent ? toIsoOrNull(consent.acknowledged_at) : null,
      freelancerPolicyVersion: consent?.policy_version ?? null,
      ...(operatorPermissions.length > 0 ? { operatorPermissions } : {}),
      createdAt: toIsoString(row.created_at),
    };
  }

  async findByEmail(email: string): Promise<UserRecord | null> {
    const normalized = email.trim().toLowerCase();
    const { rows } = await this.pool.query<UserRow>(
      `SELECT u.id, u.email, u.display_name, c.password_hash,
              u.identity_verification_status, u.created_at
         FROM users u
         LEFT JOIN auth_credentials c ON c.user_id = u.id
        WHERE lower(u.email) = $1
        LIMIT 1`,
      [normalized],
    );
    const row = rows[0];
    if (!row) return null;
    return this.hydrateUserRow(row);
  }

  async findById(userId: string): Promise<UserRecord | null> {
    if (!isUuid(userId)) {
      return null;
    }
    const { rows } = await this.pool.query<UserRow>(
      `SELECT u.id, u.email, u.display_name, c.password_hash,
              u.identity_verification_status, u.created_at
         FROM users u
         LEFT JOIN auth_credentials c ON c.user_id = u.id
        WHERE u.id = $1
        LIMIT 1`,
      [userId],
    );
    const row = rows[0];
    if (!row) return null;
    return this.hydrateUserRow(row);
  }

  async createUser(input: CreateUserInput): Promise<UserRecord> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const displayName = input.displayName.trim();
    const userId = randomUUID();
    const createdAt = new Date().toISOString();

    try {
      return await this.pool.withTransaction(async () => {
        await this.pool.query(
          `INSERT INTO users (id, email, display_name, identity_verification_status, created_at)
           VALUES ($1, $2, $3, $4, $5)`,
          [userId, normalizedEmail, displayName, input.identityVerificationStatus, createdAt],
        );

        await this.pool.query(
          `INSERT INTO auth_credentials (user_id, email, password_hash, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $4)`,
          [userId, normalizedEmail, input.passwordHash, createdAt],
        );

        for (const role of input.roles) {
          await this.pool.query(
            `INSERT INTO user_roles (user_id, role)
             VALUES ($1, $2::user_role)
             ON CONFLICT (user_id, role) DO NOTHING`,
            [userId, role],
          );
        }

        for (const permission of input.operatorPermissions ?? []) {
          await this.pool.query(
            `INSERT INTO operator_permissions (user_id, permission)
             VALUES ($1, $2::operator_permission)
             ON CONFLICT (user_id, permission) DO NOTHING`,
            [userId, permission],
          );
        }

        let resolvedCampusId: string | null = null;
        if (isUuid(input.schoolAffiliation.campusId)) {
          const campusRes = await this.pool.query<{ id: string }>(
            `SELECT id FROM campuses WHERE id = $1 LIMIT 1`,
            [input.schoolAffiliation.campusId],
          );
          resolvedCampusId = campusRes.rows[0]?.id ?? null;
        }

        const resolvedAffiliationType: "enrolled" | "prep" | "none" =
          input.schoolAffiliation.affiliationType === "enrolled" && !resolvedCampusId
            ? "none"
            : input.schoolAffiliation.affiliationType;

        await this.pool.query(
          `INSERT INTO user_campus_affiliations
             (user_id, campus_id, affiliation_type, self_reported_at, verified_status)
           VALUES ($1, $2, $3::affiliation_type, $4, $5)`,
          [
            userId,
            resolvedCampusId,
            resolvedAffiliationType,
            createdAt,
            input.identityVerificationStatus,
          ],
        );

        if (input.freelancerAcknowledgedAt && input.freelancerPolicyVersion) {
          await this.pool.query(
            `INSERT INTO freelancer_consents (user_id, policy_version, acknowledged_at)
             VALUES ($1, $2, $3)
             ON CONFLICT (user_id, policy_version)
             DO UPDATE SET acknowledged_at = EXCLUDED.acknowledged_at`,
            [userId, input.freelancerPolicyVersion, input.freelancerAcknowledgedAt],
          );
        }

        return {
          userId,
          email: normalizedEmail,
          displayName,
          passwordHash: input.passwordHash,
          roles: [...input.roles],
          identityVerificationStatus: input.identityVerificationStatus,
          schoolAffiliation: {
            campusId: resolvedCampusId,
            affiliationType: resolvedAffiliationType,
          },
          freelancerAcknowledgedAt: input.freelancerAcknowledgedAt ?? null,
          freelancerPolicyVersion: input.freelancerPolicyVersion ?? null,
          ...(input.operatorPermissions
            ? { operatorPermissions: [...input.operatorPermissions] }
            : {}),
          createdAt,
        };
      });
    } catch (error) {
      if (isPgErrorCode(error, "23505")) {
        throw new DomainError("CONDITION_NOT_MET", "이미 가입된 이메일입니다.");
      }
      throw error;
    }
  }

  async recordFreelancerConsent(
    userId: string,
    policyVersion: string,
    acknowledgedAt: string,
  ): Promise<void> {
    if (!isUuid(userId)) return;
    await this.pool.query(
      `INSERT INTO freelancer_consents (user_id, policy_version, acknowledged_at)
       VALUES ($1, $2, $3)
       ON CONFLICT (user_id, policy_version)
       DO UPDATE SET acknowledged_at = EXCLUDED.acknowledged_at`,
      [userId, policyVersion, acknowledgedAt],
    );
  }

  async updateVerificationStatus(
    userId: string,
    status: SessionUser["identityVerificationStatus"],
  ): Promise<UserRecord | null> {
    if (!isUuid(userId)) return null;
    const updated = await this.pool.withTransaction(async () => {
      const { rowCount } = await this.pool.query(
        `UPDATE users SET identity_verification_status = $2 WHERE id = $1`,
        [userId, status],
      );
      if (rowCount === 0) return false;
      await this.pool.query(
        `UPDATE user_campus_affiliations SET verified_status = $2 WHERE user_id = $1`,
        [userId, status],
      );
      return true;
    });
    if (!updated) return null;
    return this.findById(userId);
  }
}

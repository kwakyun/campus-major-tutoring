import { Injectable } from "@nestjs/common";
import { PgPoolService } from "../../common/persistence/postgres";
import type { AuthSessionRepositoryPort } from "./user.repository.port";

/**
 * 서명 세션 철회(auth_sessions) PostgreSQL 저장소 어댑터.
 */
@Injectable()
export class PgAuthSessionRepository implements AuthSessionRepositoryPort {
  constructor(private readonly pool: PgPoolService) {}

  async revokeToken(sessionId: string, expiresAtMs: number): Promise<void> {
    const safeExpiryIso = new Date(Math.max(expiresAtMs, Date.now() + 1000)).toISOString();
    await this.pool.query(
      `INSERT INTO auth_sessions (token_id, expires_at, revoked_at)
       VALUES ($1, $2, now())
       ON CONFLICT (token_id)
       DO UPDATE SET
         revoked_at = COALESCE(auth_sessions.revoked_at, EXCLUDED.revoked_at),
         expires_at = GREATEST(auth_sessions.expires_at, EXCLUDED.expires_at)`,
      [sessionId, safeExpiryIso],
    );
  }

  async isRevoked(sessionId: string): Promise<boolean> {
    const { rows } = await this.pool.query<{ revoked: number }>(
      `SELECT 1 AS revoked
         FROM auth_sessions
        WHERE token_id = $1
          AND revoked_at IS NOT NULL
          AND expires_at > now()
        LIMIT 1`,
      [sessionId],
    );
    return rows.length > 0;
  }
}

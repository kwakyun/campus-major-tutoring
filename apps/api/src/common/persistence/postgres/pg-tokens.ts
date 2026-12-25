import { isPostgresPersistence } from "../repository-mode";

/**
 * PgQueryable 호환 인스턴스(PgPoolService)를 주입하기 위한 DI 토큰.
 * Wave 1 Track 1·2의 모든 PG 어댑터는 이 토큰 또는 PgPoolService를 통해 쿼리한다.
 */
export const PG_POOL = Symbol("PG_POOL");

/** 선택적 PostgreSQL 풀 설정(PgPoolConfig) 오버라이드 DI 토큰. */
export const PG_POOL_CONFIG = Symbol("PG_POOL_CONFIG");

export function getDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const raw = env.DATABASE_URL?.trim();
  return raw && raw.length > 0 ? raw : undefined;
}

export function assertPostgresPersistenceConfig(env: NodeJS.ProcessEnv = process.env): string {
  const databaseUrl = getDatabaseUrl(env);
  if (!databaseUrl) {
    throw new Error(
      "PERSISTENCE_MODE=postgres requires DATABASE_URL to be configured.",
    );
  }
  return databaseUrl;
}

export function selectPersistenceAdapter<T>(
  memoryImpl: T,
  postgresImpl: T,
  env: NodeJS.ProcessEnv = process.env,
): T {
  return isPostgresPersistence(env) ? postgresImpl : memoryImpl;
}

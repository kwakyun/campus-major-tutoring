export type PersistenceMode = "memory" | "postgres";

/**
 * 영속화 백엔드 모드를 결정한다.
 * 기본값은 테스트/로컬 개발 호환을 위해 "memory"를 사용하며,
 * 상용 PostgreSQL 연결 시 PERSISTENCE_MODE=postgres 로 전환한다.
 */
export function getPersistenceMode(env: NodeJS.ProcessEnv = process.env): PersistenceMode {
  const raw = env.PERSISTENCE_MODE?.trim().toLowerCase();
  if (raw === "postgres") {
    return "postgres";
  }
  return "memory";
}

export function isPostgresPersistence(env: NodeJS.ProcessEnv = process.env): boolean {
  return getPersistenceMode(env) === "postgres";
}

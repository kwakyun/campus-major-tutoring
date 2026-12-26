#!/usr/bin/env node
/**
 * 개발·데모용 시드 실행기.
 *
 * - 인자가 없으면 기본 시드(`db/seeds/dev.sql`)를 실행한다.
 * - 인자가 주어지면 `db/seeds/` 하위의 `.sql` 파일인지 검증한 뒤 실행한다
 *   (경로 탈출 `..` 및 비-`.sql` 파일은 즉시 거부한다).
 * - 시드 데이터는 모두 허구다 — 실제 개인정보·운영 데이터를 담지 않으며 운영 DB에 실행하지 않는다
 *   (docs/decisions/policies.md).
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import pg from "pg";

const { Client } = pg;
const SEEDS_DIR = path.resolve(process.cwd(), "db/seeds");

function resolveSeedPath(rawArg) {
  if (rawArg === undefined) {
    return path.join(SEEDS_DIR, "dev.sql");
  }

  const trimmed = String(rawArg).trim();
  if (!trimmed) {
    throw new Error("시드 파일 경로가 비어 있습니다. db/seeds/ 하위의 .sql 파일만 허용됩니다.");
  }

  // 명시적 상위 디렉터리 세그먼트(..) 포함 시 즉시 차단
  if (trimmed.split(/[\\/]/).includes("..")) {
    throw new Error(
      `허용되지 않은 시드 파일 경로입니다: ${rawArg} (경로 탈출 '..'은 금지되어 있습니다.)`,
    );
  }

  const resolved = path.resolve(process.cwd(), trimmed);
  const relative = path.relative(SEEDS_DIR, resolved);

  if (
    !relative ||
    relative === ".." ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative) ||
    !resolved.toLowerCase().endsWith(".sql")
  ) {
    throw new Error(
      `허용되지 않은 시드 파일 경로입니다: ${rawArg} (db/seeds/ 하위의 .sql 파일만 실행할 수 있습니다.)`,
    );
  }

  return resolved;
}

async function main() {
  const seedPath = resolveSeedPath(process.argv[2]);
  const displayPath = path.relative(process.cwd(), seedPath).split(path.sep).join("/");

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error("[db:seed] DATABASE_URL이 설정되지 않았습니다.");
    process.exit(1);
  }

  const sql = await readFile(seedPath, "utf8");
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query(sql);
    console.log(`[db:seed] 완료 — ${displayPath} 적용됨 (허구 데이터)`);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("[db:seed] 실패:", error.message);
  process.exit(1);
});

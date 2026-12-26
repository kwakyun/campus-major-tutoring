import { randomBytes } from "node:crypto";
import {
  DEFAULT_MAX_FILE_BYTES,
  DEFAULT_MAX_ROOM_BYTES,
  DEFAULT_SIGNED_URL_TTL_SECONDS,
  resolveStorageMode,
  type StorageMode,
} from "../ports/object-storage.port";

export interface LocalStorageConfig {
  mode: "local";
  localDir: string;
  signingSecret: string;
  maxFileBytes: number;
  maxRoomBytes: number;
  signedUrlTtlSeconds: number;
}

export interface R2StorageConfig {
  mode: "r2";
  accountId: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  endpoint: string;
  region: string;
  maxFileBytes: number;
  maxRoomBytes: number;
  signedUrlTtlSeconds: number;
}

export type StorageConfig = LocalStorageConfig | R2StorageConfig;

export const STORAGE_CONFIG = Symbol("STORAGE_CONFIG");

const EPHEMERAL_LOCAL_SIGNING_SECRET = randomBytes(32).toString("hex");

function readTrimmedEnv(env: NodeJS.ProcessEnv, key: string): string {
  return (env[key] ?? "").trim();
}

function readPositiveIntEnv(
  env: NodeJS.ProcessEnv,
  key: string,
  fallback: number,
  bounds: { min: number; max?: number },
): number {
  const raw = readTrimmedEnv(env, key);
  if (!raw) return fallback;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < bounds.min) {
    throw new Error(`Invalid integer for ${key}="${raw}" (expected >= ${bounds.min})`);
  }
  if (bounds.max !== undefined && parsed > bounds.max) {
    throw new Error(`Invalid integer for ${key}="${raw}" (expected <= ${bounds.max})`);
  }
  return parsed;
}

/**
 * 환경 변수에서 스토리지 설정을 해석·검증한다.
 * - staging/production + STORAGE_MODE=local(또는 미설정) → resolveStorageMode에서 즉시 예외
 * - STORAGE_MODE=r2 시 필수 R2 자격증명 4종 누락 → 즉시 예외
 */
export function resolveStorageConfig(env: NodeJS.ProcessEnv = process.env): StorageConfig {
  const mode: StorageMode = resolveStorageMode(env);
  const maxFileBytes = readPositiveIntEnv(env, "STORAGE_MAX_FILE_BYTES", DEFAULT_MAX_FILE_BYTES, {
    min: 1024,
  });
  const maxRoomBytes = readPositiveIntEnv(env, "STORAGE_MAX_ROOM_BYTES", DEFAULT_MAX_ROOM_BYTES, {
    min: 1024,
  });
  const signedUrlTtlSeconds = readPositiveIntEnv(
    env,
    "STORAGE_SIGNED_URL_TTL_SECONDS",
    DEFAULT_SIGNED_URL_TTL_SECONDS,
    { min: 10, max: 3600 },
  );

  if (mode === "local") {
    const localDir = readTrimmedEnv(env, "STORAGE_LOCAL_DIR") || "var/room-storage";
    const signingSecret =
      readTrimmedEnv(env, "STORAGE_LOCAL_SIGNING_SECRET") ||
      readTrimmedEnv(env, "SESSION_COOKIE_SECRET") ||
      EPHEMERAL_LOCAL_SIGNING_SECRET;

    return {
      mode: "local",
      localDir,
      signingSecret,
      maxFileBytes,
      maxRoomBytes,
      signedUrlTtlSeconds,
    };
  }

  const accountId = readTrimmedEnv(env, "R2_ACCOUNT_ID");
  const bucket = readTrimmedEnv(env, "R2_BUCKET");
  const accessKeyId = readTrimmedEnv(env, "R2_ACCESS_KEY_ID");
  const secretAccessKey = readTrimmedEnv(env, "R2_SECRET_ACCESS_KEY");

  const missing: string[] = [];
  if (!accountId) missing.push("R2_ACCOUNT_ID");
  if (!bucket) missing.push("R2_BUCKET");
  if (!accessKeyId) missing.push("R2_ACCESS_KEY_ID");
  if (!secretAccessKey) missing.push("R2_SECRET_ACCESS_KEY");

  if (missing.length > 0) {
    throw new Error(
      `STORAGE_MODE=r2 requires Cloudflare R2 configuration. Missing env: ${missing.join(", ")}`,
    );
  }

  const endpoint =
    readTrimmedEnv(env, "R2_ENDPOINT") || `https://${accountId}.r2.cloudflarestorage.com`;

  return {
    mode: "r2",
    accountId,
    bucket,
    accessKeyId,
    secretAccessKey,
    endpoint,
    region: "auto",
    maxFileBytes,
    maxRoomBytes,
    signedUrlTtlSeconds,
  };
}

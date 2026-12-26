/**
 * 학습방 첨부파일 오브젝트 스토리지 공용 포트 (V5.1 D-V51-6).
 * B2 규칙: @nestjs/*, pg, modules/** 값 import 금지 (순수 타입·상수·Symbol·순수 함수).
 */

export type StorageMode = "local" | "r2";

export const DEFAULT_MAX_FILE_BYTES = 20_971_520 as const; // 20 MiB
export const DEFAULT_MAX_ROOM_BYTES = 209_715_200 as const; // 200 MiB
export const DEFAULT_SIGNED_URL_TTL_SECONDS = 300 as const; // 5 min

export interface PutObjectInput {
  key: string;
  body: Buffer;
  contentType: string;
}

export interface SignedDownloadUrl {
  url: string;
  expiresAt: string;
}

export interface ObjectHeadResult {
  sizeBytes: number;
}

export interface ObjectStoragePort {
  putObject(input: PutObjectInput): Promise<void>;
  getSignedDownloadUrl(key: string, ttlSeconds: number): Promise<SignedDownloadUrl>;
  deleteObject(key: string): Promise<void>;
  headObject(key: string): Promise<ObjectHeadResult | null>;
}

export const OBJECT_STORAGE = Symbol("OBJECT_STORAGE");

/**
 * 실행 환경(APP_ENV)과 STORAGE_MODE를 검증해 스토리지 모드를 결정한다.
 * staging/production 환경에서 STORAGE_MODE=local 사용은 부팅 시 즉시 거부한다.
 */
export function resolveStorageMode(env: NodeJS.ProcessEnv = process.env): StorageMode {
  const appEnv = (env.APP_ENV ?? "local").trim().toLowerCase();
  const rawMode = (env.STORAGE_MODE ?? "local").trim().toLowerCase();

  if (rawMode !== "local" && rawMode !== "r2") {
    throw new Error(
      `Invalid STORAGE_MODE="${env.STORAGE_MODE ?? ""}". Expected "local" or "r2".`,
    );
  }

  if ((appEnv === "staging" || appEnv === "production") && rawMode === "local") {
    throw new Error(
      `STORAGE_MODE=local is forbidden when APP_ENV=${appEnv}. Configure STORAGE_MODE=r2 with Cloudflare R2 credentials.`,
    );
  }

  return rawMode;
}

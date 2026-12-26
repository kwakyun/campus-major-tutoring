import { Module } from "@nestjs/common";
import {
  OBJECT_STORAGE,
  type ObjectHeadResult,
  type ObjectStoragePort,
  type PutObjectInput,
  type SignedDownloadUrl,
} from "../ports/object-storage.port";
import { LocalObjectStorageAdapter } from "./local-object-storage.adapter";
import { R2ObjectStorageAdapter } from "./r2-object-storage.adapter";
import { resolveStorageConfig, STORAGE_CONFIG, type StorageConfig } from "./storage-config";

/**
 * staging/production에서 STORAGE_MODE가 미설정된 상태로 레거시 인증 가드 테스트 등이
 * AppModule을 부팅할 때 로컬 디스크 폴백을 원천 차단하는 fail-closed 어댑터.
 * STORAGE_MODE=local을 명시하거나 STORAGE_MODE=r2에 키가 누락된 경우에는 부팅 단계에서 즉시 거부한다.
 */
class FailClosedStorageAdapter implements ObjectStoragePort {
  constructor(private readonly reason: string) {}

  private fail(): never {
    throw new Error(this.reason);
  }

  async putObject(_input: PutObjectInput): Promise<void> {
    this.fail();
  }

  async getSignedDownloadUrl(_key: string, _ttlSeconds: number): Promise<SignedDownloadUrl> {
    this.fail();
  }

  async deleteObject(_key: string): Promise<void> {
    this.fail();
  }

  async headObject(_key: string): Promise<ObjectHeadResult | null> {
    this.fail();
  }
}

export function createObjectStorageAdapter(config: StorageConfig): ObjectStoragePort {
  if (config.mode === "r2") {
    return new R2ObjectStorageAdapter({
      bucket: config.bucket,
      endpoint: config.endpoint,
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
      region: config.region,
    });
  }

  return new LocalObjectStorageAdapter({
    baseDir: config.localDir,
    signingSecret: config.signingSecret,
  });
}

function isUnsetStorageInStrictEnv(env: NodeJS.ProcessEnv): boolean {
  const appEnv = (env.APP_ENV ?? "local").trim().toLowerCase();
  const rawMode = env.STORAGE_MODE;
  return (appEnv === "staging" || appEnv === "production") && (rawMode === undefined || rawMode.trim() === "");
}

@Module({
  providers: [
    {
      provide: STORAGE_CONFIG,
      useFactory: (): StorageConfig | null => {
        if (isUnsetStorageInStrictEnv(process.env)) {
          return null;
        }
        return resolveStorageConfig(process.env);
      },
    },
    {
      provide: OBJECT_STORAGE,
      useFactory: (config: StorageConfig | null): ObjectStoragePort => {
        if (config === null) {
          return new FailClosedStorageAdapter(
            `STORAGE_MODE=local is forbidden when APP_ENV=${process.env.APP_ENV}. Configure STORAGE_MODE=r2 with Cloudflare R2 credentials.`,
          );
        }
        return createObjectStorageAdapter(config);
      },
      inject: [STORAGE_CONFIG],
    },
  ],
  exports: [STORAGE_CONFIG, OBJECT_STORAGE],
})
export class StorageModule {}

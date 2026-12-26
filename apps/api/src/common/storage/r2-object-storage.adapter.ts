import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type {
  ObjectHeadResult,
  ObjectStoragePort,
  PutObjectInput,
  SignedDownloadUrl,
} from "../ports/object-storage.port";

export interface R2S3ClientLike {
  send(command: unknown): Promise<unknown>;
}

export type R2PresignerFn = (
  client: R2S3ClientLike,
  command: GetObjectCommand,
  options: { expiresIn: number },
) => Promise<string>;

export interface R2ObjectStorageAdapterOptions {
  bucket: string;
  endpoint: string;
  accessKeyId: string;
  secretAccessKey: string;
  region?: string;
  client?: R2S3ClientLike;
  presigner?: R2PresignerFn;
}

function isNotFoundError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const err = error as {
    name?: string;
    Code?: string;
    code?: string;
    $metadata?: { httpStatusCode?: number };
  };
  if (err.$metadata?.httpStatusCode === 404) return true;
  const name = err.name ?? err.Code ?? err.code ?? "";
  return name === "NotFound" || name === "NoSuchKey";
}

/**
 * Cloudflare R2(S3 호환) 비공개 버킷 어댑터.
 * - 업로드는 서버 경유(PutObject), 다운로드는 단기 서명 URL(getSignedUrl)만 발급한다.
 * - 테스트에서는 client/presigner를 주입해 외부 네트워크 호출 0건으로 검증한다.
 */
export class R2ObjectStorageAdapter implements ObjectStoragePort {
  private readonly bucket: string;
  private readonly client: R2S3ClientLike;
  private readonly presigner: R2PresignerFn;

  constructor(options: R2ObjectStorageAdapterOptions) {
    if (!options.bucket.trim()) {
      throw new Error("R2ObjectStorageAdapter requires a non-empty bucket.");
    }
    this.bucket = options.bucket.trim();

    if (options.client) {
      this.client = options.client;
    } else {
      this.client = new S3Client({
        region: options.region ?? "auto",
        endpoint: options.endpoint,
        forcePathStyle: true,
        credentials: {
          accessKeyId: options.accessKeyId,
          secretAccessKey: options.secretAccessKey,
        },
      });
    }

    this.presigner =
      options.presigner ??
      ((client, command, opts) => getSignedUrl(client as S3Client, command, opts));
  }

  async putObject(input: PutObjectInput): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: input.key,
        Body: input.body,
        ContentType: input.contentType,
      }),
    );
  }

  async getSignedDownloadUrl(key: string, ttlSeconds: number): Promise<SignedDownloadUrl> {
    const safeTtl = Math.max(1, Math.floor(ttlSeconds));
    const expiresAt = new Date(Date.now() + safeTtl * 1000).toISOString();
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
    });
    const url = await this.presigner(this.client, command, { expiresIn: safeTtl });
    return { url, expiresAt };
  }

  async deleteObject(key: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: key,
      }),
    );
  }

  async headObject(key: string): Promise<ObjectHeadResult | null> {
    try {
      const response = (await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key: key,
        }),
      )) as { ContentLength?: number } | undefined;
      return { sizeBytes: Number(response?.ContentLength ?? 0) };
    } catch (err) {
      if (isNotFoundError(err)) {
        return null;
      }
      throw err;
    }
  }
}

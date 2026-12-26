import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LocalObjectStorageAdapter } from "../../apps/api/src/common/storage/local-object-storage.adapter";
import {
  R2ObjectStorageAdapter,
  type R2S3ClientLike,
} from "../../apps/api/src/common/storage/r2-object-storage.adapter";
import { resolveStorageConfig } from "../../apps/api/src/common/storage/storage-config";

const PROD_POLICY_ENV: NodeJS.ProcessEnv = {
  POLICY_CHECKIN_MIN_ELAPSED_MIN: "45",
  POLICY_CHECKIN_REMINDER_BEFORE_MIN: "5",
  POLICY_CHECKIN_REMINDER_AFTER_MIN: "10",
  POLICY_TUTOR_NOSHOW_GRACE_MIN: "15",
  POLICY_DEPOSIT_RATE_PERCENT: "20",
  POLICY_POST_CONFIRM_WINDOW_HOURS: "24",
  POLICY_DISPUTE_GRACE_HOURS: "48",
  POLICY_CANCEL_FREE_HOURS_BEFORE: "24",
  POLICY_REPEAT_PAIR_BOOKING_CAP_PER_SEASON: "2",
  POLICY_NOSHOW_STRIKE_LADDER: JSON.stringify([{ strike: 1, action: "warning_public" }]),
};

describe("V5-D ObjectStoragePort 어댑터 (Local + Cloudflare R2 스텁 + 부팅 가드)", () => {
  let tempDir: string;

  beforeAll(async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), "cmt-v5-storage-test-"));
  });

  afterAll(async () => {
    if (tempDir) {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("1. LocalObjectStorageAdapter: put / head / read / 단기 HMAC 서명 URL / delete / 경로 탈출 차단", async () => {
    const adapter = new LocalObjectStorageAdapter({
      baseDir: tempDir,
      signingSecret: "test-ephemeral-signing-secret-only",
    });

    const key = "rooms/rm_test123/rfile_abc/blob.pdf";
    const payload = Buffer.from("%PDF-1.7\nhello learning room\n");

    expect(await adapter.headObject(key)).toBeNull();

    await adapter.putObject({
      key,
      body: payload,
      contentType: "application/pdf",
    });

    const head = await adapter.headObject(key);
    expect(head).toEqual({ sizeBytes: payload.length });

    const readBack = await adapter.readObject(key);
    expect(readBack?.equals(payload)).toBe(true);

    const signed = await adapter.getSignedDownloadUrl(key, 300);
    expect(signed.url).toContain("/rooms/rm_test123/files/rfile_abc/download-url?download=1&exp=");
    expect(signed.url).toContain("&sig=");
    expect(signed.url).not.toMatch(/^https?:\/\//i); // 공개 외부 URL 금지
    expect(Date.parse(signed.expiresAt)).toBeGreaterThan(Date.now());

    const parsedUrl = new URL(`http://local.invalid${signed.url}`);
    const exp = parsedUrl.searchParams.get("exp") ?? "";
    const sig = parsedUrl.searchParams.get("sig") ?? "";

    expect(adapter.verifySignedParams(key, exp, sig)).toBe(true);
    expect(adapter.verifySignedParams(key, exp, "tampered-sig")).toBe(false);
    expect(adapter.verifySignedParams(key, exp, sig, Number(exp) * 1000 + 1000)).toBe(false);

    await expect(adapter.putObject({ key: "../escape.txt", body: payload, contentType: "text/plain" })).rejects.toThrow();

    await adapter.deleteObject(key);
    expect(await adapter.headObject(key)).toBeNull();
  });

  it("2. R2ObjectStorageAdapter: 스텁 S3Client + 스텁 presigner로 네트워크 호출 0건 검증", async () => {
    const sentCommands: Array<{ name: string; input: Record<string, unknown> }> = [];
    const stubClient: R2S3ClientLike = {
      async send(command: unknown) {
        const cmd = command as { constructor: { name: string }; input: Record<string, unknown> };
        sentCommands.push({ name: cmd.constructor.name, input: cmd.input });
        if (cmd.constructor.name === "HeadObjectCommand") {
          if (cmd.input.Key === "missing/key.pdf") {
            const err = new Error("NotFound") as Error & { $metadata?: { httpStatusCode: number } };
            err.$metadata = { httpStatusCode: 404 };
            throw err;
          }
          return { ContentLength: 1024 };
        }
        return {};
      },
    };

    const presignCalls: Array<{ bucket?: string; key?: string; expiresIn: number }> = [];
    const adapter = new R2ObjectStorageAdapter({
      bucket: "private-room-bucket",
      endpoint: "https://acct-stub.r2.cloudflarestorage.com",
      accessKeyId: "stub-access-key",
      secretAccessKey: "stub-secret-key",
      client: stubClient,
      presigner: async (_client, command, opts) => {
        presignCalls.push({
          bucket: command.input.Bucket,
          key: command.input.Key,
          expiresIn: opts.expiresIn,
        });
        return `https://acct-stub.r2.cloudflarestorage.com/${command.input.Bucket}/${command.input.Key}?X-Amz-Expires=${opts.expiresIn}&X-Amz-Signature=stub`;
      },
    });

    const key = "rooms/rm_r2/rfile_1/blob.pdf";
    const body = Buffer.from("%PDF-1.7\nstub");

    await adapter.putObject({ key, body, contentType: "application/pdf" });
    expect(sentCommands[0]?.name).toBe("PutObjectCommand");
    expect(sentCommands[0]?.input).toMatchObject({
      Bucket: "private-room-bucket",
      Key: key,
      ContentType: "application/pdf",
    });

    const head = await adapter.headObject(key);
    expect(head).toEqual({ sizeBytes: 1024 });

    const missing = await adapter.headObject("missing/key.pdf");
    expect(missing).toBeNull();

    const signed = await adapter.getSignedDownloadUrl(key, 180);
    expect(presignCalls).toEqual([
      {
        bucket: "private-room-bucket",
        key,
        expiresIn: 180,
      },
    ]);
    expect(signed.url).toContain("X-Amz-Expires=180");
    expect(signed.url).not.toContain("r2.dev");
    expect(Date.parse(signed.expiresAt)).toBeGreaterThan(Date.now());

    await adapter.deleteObject(key);
    expect(sentCommands.at(-1)?.name).toBe("DeleteObjectCommand");
    expect(sentCommands.at(-1)?.input).toMatchObject({
      Bucket: "private-room-bucket",
      Key: key,
    });
  });

  it("3. 부팅 거부 가드: staging/production + STORAGE_MODE=local 거부 및 r2 설정 누락 거부", () => {
    expect(() =>
      resolveStorageConfig({
        ...PROD_POLICY_ENV,
        APP_ENV: "staging",
        STORAGE_MODE: "local",
      }),
    ).toThrow(/STORAGE_MODE=local is forbidden/i);

    expect(() =>
      resolveStorageConfig({
        ...PROD_POLICY_ENV,
        APP_ENV: "production",
        STORAGE_MODE: "local",
      }),
    ).toThrow(/STORAGE_MODE=local is forbidden/i);

    expect(() =>
      resolveStorageConfig({
        APP_ENV: "local",
        STORAGE_MODE: "r2",
        R2_ACCOUNT_ID: "acct-only",
      }),
    ).toThrow(/Missing env:.*R2_BUCKET.*R2_ACCESS_KEY_ID.*R2_SECRET_ACCESS_KEY/);

    const r2Cfg = resolveStorageConfig({
      APP_ENV: "production",
      STORAGE_MODE: "r2",
      R2_ACCOUNT_ID: "demo-account-id",
      R2_BUCKET: "demo-private-bucket",
      R2_ACCESS_KEY_ID: "demo-access-key",
      R2_SECRET_ACCESS_KEY: "demo-secret-key",
    });
    expect(r2Cfg.mode).toBe("r2");
    if (r2Cfg.mode === "r2") {
      expect(r2Cfg.endpoint).toBe("https://demo-account-id.r2.cloudflarestorage.com");
      expect(r2Cfg.bucket).toBe("demo-private-bucket");
    }

    // staging/production에서 STORAGE_MODE 미설정(기본 local)도 resolveStorageConfig는 즉시 거부
    expect(() =>
      resolveStorageConfig({
        APP_ENV: "production",
      }),
    ).toThrow(/STORAGE_MODE=local is forbidden/i);
  });
});

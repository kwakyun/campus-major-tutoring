import { createHmac, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type {
  ObjectHeadResult,
  ObjectStoragePort,
  PutObjectInput,
  SignedDownloadUrl,
} from "../ports/object-storage.port";

const ROOM_KEY_PATTERN = /^rooms\/([^/]+)\/([^/]+)\/[^/]+$/;

export interface LocalObjectStorageOptions {
  baseDir: string;
  signingSecret: string;
}

export class LocalObjectStorageAdapter implements ObjectStoragePort {
  private readonly resolvedBaseDir: string;
  private readonly signingSecret: string;

  constructor(options: LocalObjectStorageOptions) {
    if (!options.baseDir || !options.baseDir.trim()) {
      throw new Error("LocalObjectStorageAdapter requires a non-empty baseDir.");
    }
    if (!options.signingSecret || !options.signingSecret.trim()) {
      throw new Error("LocalObjectStorageAdapter requires a non-empty signingSecret.");
    }
    this.resolvedBaseDir = path.resolve(options.baseDir);
    this.signingSecret = options.signingSecret;
  }

  getBaseDir(): string {
    return this.resolvedBaseDir;
  }

  private resolveSafePath(key: string): string {
    if (!key || key.includes("\0") || key.startsWith("/") || key.startsWith("\\")) {
      throw new Error(`Invalid object storage key: "${key}"`);
    }
    const normalized = path.posix.normalize(key.replace(/\\/g, "/"));
    if (
      normalized === "." ||
      normalized === ".." ||
      normalized.startsWith("../") ||
      normalized.includes("/../")
    ) {
      throw new Error(`Path traversal rejected in storage key: "${key}"`);
    }

    const fullPath = path.resolve(this.resolvedBaseDir, normalized);
    const relative = path.relative(this.resolvedBaseDir, fullPath);
    if (relative.startsWith("..") || path.isAbsolute(relative)) {
      throw new Error(`Storage key escapes base directory: "${key}"`);
    }
    return fullPath;
  }

  private computeSignature(key: string, expEpochSec: number): string {
    return createHmac("sha256", this.signingSecret)
      .update(`${key}\n${expEpochSec}`)
      .digest("hex");
  }

  async putObject(input: PutObjectInput): Promise<void> {
    const filePath = this.resolveSafePath(input.key);
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, input.body);
  }

  async getSignedDownloadUrl(key: string, ttlSeconds: number): Promise<SignedDownloadUrl> {
    this.resolveSafePath(key);
    const safeTtl = Math.max(1, Math.floor(ttlSeconds));
    const expEpochSec = Math.floor(Date.now() / 1000) + safeTtl;
    const expiresAt = new Date(expEpochSec * 1000).toISOString();
    const sig = this.computeSignature(key, expEpochSec);

    const roomMatch = ROOM_KEY_PATTERN.exec(key);
    if (roomMatch) {
      const [, roomId, fileId] = roomMatch;
      const url = `/rooms/${encodeURIComponent(roomId)}/files/${encodeURIComponent(fileId)}/download-url?download=1&exp=${expEpochSec}&sig=${sig}`;
      return { url, expiresAt };
    }

    const url = `/local-storage/signed?key=${encodeURIComponent(key)}&exp=${expEpochSec}&sig=${sig}`;
    return { url, expiresAt };
  }

  verifySignedParams(key: string, exp: number | string, sig: string, nowMs = Date.now()): boolean {
    if (!key || !sig || typeof sig !== "string") return false;
    const expNum = typeof exp === "number" ? exp : Number(exp);
    if (!Number.isInteger(expNum) || expNum * 1000 <= nowMs) {
      return false;
    }

    let expected: string;
    try {
      this.resolveSafePath(key);
      expected = this.computeSignature(key, expNum);
    } catch {
      return false;
    }

    const expectedBuf = Buffer.from(expected, "utf8");
    const actualBuf = Buffer.from(sig, "utf8");
    if (expectedBuf.length !== actualBuf.length) {
      return false;
    }
    return timingSafeEqual(expectedBuf, actualBuf);
  }

  async readObject(key: string): Promise<Buffer | null> {
    const filePath = this.resolveSafePath(key);
    try {
      return await readFile(filePath);
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code === "ENOENT") {
        return null;
      }
      throw err;
    }
  }

  async deleteObject(key: string): Promise<void> {
    const filePath = this.resolveSafePath(key);
    await rm(filePath, { force: true });
  }

  async headObject(key: string): Promise<ObjectHeadResult | null> {
    const filePath = this.resolveSafePath(key);
    try {
      const info = await stat(filePath);
      if (!info.isFile()) return null;
      return { sizeBytes: info.size };
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code === "ENOENT") {
        return null;
      }
      throw err;
    }
  }
}

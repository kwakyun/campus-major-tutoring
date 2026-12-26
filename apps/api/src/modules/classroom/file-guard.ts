import path from "node:path";
import { DomainError } from "../../common/errors";
import type { RoomFilePreviewKind } from "../../common/ports/checkin.types";

/**
 * 학습방 파일 업로드 보안 가드 (V5.1 D-V51-6, AC-D4).
 * - 확장자 화이트리스트 + 실행파일/스크립트 차단
 * - 매직바이트 및 MIME 일치 확인
 * - 단일 파일(20MB) 및 방 누적(200MB) 용량 상한 검증
 */

export const ALLOWED_FILE_EXTENSIONS = [
  "pdf",
  "ppt",
  "pptx",
  "doc",
  "docx",
  "xls",
  "xlsx",
  "jpg",
  "jpeg",
  "png",
  "webp",
  "heic",
  "txt",
  "md",
  "ipynb",
  "py",
  "java",
  "c",
  "cpp",
  "sql",
  "zip",
] as const;

export type AllowedFileExtension = (typeof ALLOWED_FILE_EXTENSIONS)[number];

const ALLOWED_EXTENSION_SET: ReadonlySet<string> = new Set(ALLOWED_FILE_EXTENSIONS);

const TEXT_LIKE_EXTENSIONS: ReadonlySet<AllowedFileExtension> = new Set([
  "txt",
  "md",
  "ipynb",
  "py",
  "java",
  "c",
  "cpp",
  "sql",
]);

const ZIP_CONTAINER_EXTENSIONS: ReadonlySet<AllowedFileExtension> = new Set([
  "zip",
  "pptx",
  "docx",
  "xlsx",
]);

const OLE2_EXTENSIONS: ReadonlySet<AllowedFileExtension> = new Set(["ppt", "doc", "xls"]);

const CANONICAL_MIME_BY_EXTENSION: Record<AllowedFileExtension, string> = {
  pdf: "application/pdf",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  txt: "text/plain; charset=utf-8",
  md: "text/markdown; charset=utf-8",
  ipynb: "application/x-ipynb+json",
  py: "text/x-python; charset=utf-8",
  java: "text/x-java-source; charset=utf-8",
  c: "text/x-c; charset=utf-8",
  cpp: "text/x-c++; charset=utf-8",
  sql: "application/sql; charset=utf-8",
  zip: "application/zip",
};

const ALLOWED_MIMES_BY_EXTENSION: Record<AllowedFileExtension, ReadonlySet<string>> = {
  pdf: new Set(["application/pdf", "application/x-pdf"]),
  ppt: new Set(["application/vnd.ms-powerpoint", "application/mspowerpoint", "application/octet-stream"]),
  pptx: new Set([
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "application/zip",
    "application/octet-stream",
  ]),
  doc: new Set(["application/msword", "application/octet-stream"]),
  docx: new Set([
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/zip",
    "application/octet-stream",
  ]),
  xls: new Set(["application/vnd.ms-excel", "application/octet-stream"]),
  xlsx: new Set([
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/zip",
    "application/octet-stream",
  ]),
  jpg: new Set(["image/jpeg", "image/jpg", "image/pjpeg"]),
  jpeg: new Set(["image/jpeg", "image/jpg", "image/pjpeg"]),
  png: new Set(["image/png"]),
  webp: new Set(["image/webp"]),
  heic: new Set(["image/heic", "image/heif", "image/heic-sequence", "application/octet-stream"]),
  txt: new Set(["text/plain", "application/octet-stream"]),
  md: new Set(["text/markdown", "text/x-markdown", "text/plain", "application/octet-stream"]),
  ipynb: new Set([
    "application/x-ipynb+json",
    "application/json",
    "text/plain",
    "application/octet-stream",
  ]),
  py: new Set(["text/x-python", "text/x-python-script", "application/x-python-code", "text/plain", "application/octet-stream"]),
  java: new Set(["text/x-java-source", "text/x-java", "text/plain", "application/octet-stream"]),
  c: new Set(["text/x-c", "text/x-csrc", "text/plain", "application/octet-stream"]),
  cpp: new Set(["text/x-c++", "text/x-c++src", "text/x-c", "text/plain", "application/octet-stream"]),
  sql: new Set(["application/sql", "text/x-sql", "text/plain", "application/octet-stream"]),
  zip: new Set([
    "application/zip",
    "application/x-zip-compressed",
    "multipart/x-zip",
    "application/octet-stream",
  ]),
};

export interface FileGuardInput {
  filename: string;
  mimeType: string;
  buffer: Buffer;
  currentRoomUsageBytes: number;
  maxFileBytes: number;
  maxRoomBytes: number;
}

export interface ValidatedFileResult {
  safeOriginalName: string;
  extension: AllowedFileExtension;
  canonicalMimeType: string;
  sizeBytes: number;
  previewKind: RoomFilePreviewKind;
}

export function sanitizeFilename(rawName: string): string {
  const base = path.posix.basename((rawName ?? "").replace(/\\/g, "/")).trim();
  let withoutControl = "";
  for (let i = 0; i < base.length; i += 1) {
    const code = base.charCodeAt(i);
    if (code >= 0x20 && code !== 0x7f) {
      withoutControl += base[i];
    }
  }
  const cleaned = withoutControl.replace(/[<>:"|?*]/g, "_").trim();
  if (!cleaned || cleaned === "." || cleaned === "..") {
    throw new DomainError("VALIDATION_ERROR", "올바른 파일 이름이 필요합니다.");
  }
  return cleaned.slice(0, 180);
}

export function extractExtension(filename: string): string {
  const idx = filename.lastIndexOf(".");
  if (idx <= 0 || idx === filename.length - 1) return "";
  return filename.slice(idx + 1).toLowerCase();
}

export function derivePreviewKind(ext: AllowedFileExtension): RoomFilePreviewKind {
  if (ext === "jpg" || ext === "jpeg" || ext === "png" || ext === "webp" || ext === "heic") {
    return "image";
  }
  if (ext === "pdf") {
    return "pdf";
  }
  if (TEXT_LIKE_EXTENSIONS.has(ext)) {
    return "text";
  }
  return "none";
}

function normalizeMime(rawMime: string): string {
  return (rawMime ?? "").split(";")[0].trim().toLowerCase();
}

function hasExecutableMagic(buf: Buffer): boolean {
  if (buf.length < 2) return false;
  // Windows PE/MZ executable
  if (buf[0] === 0x4d && buf[1] === 0x5a) return true;
  // ELF executable (\x7fELF)
  if (buf.length >= 4 && buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46) {
    return true;
  }
  // Mach-O executables
  if (
    buf.length >= 4 &&
    ((buf[0] === 0xfe && buf[1] === 0xed && buf[2] === 0xfa && (buf[3] === 0xce || buf[3] === 0xcf)) ||
      ((buf[0] === 0xce || buf[0] === 0xcf) && buf[1] === 0xfa && buf[2] === 0xed && buf[3] === 0xfe) ||
      (buf[0] === 0xca && buf[1] === 0xfe && buf[2] === 0xba && buf[3] === 0xbe))
  ) {
    return true;
  }
  return false;
}

function hasPdfMagic(buf: Buffer): boolean {
  return (
    buf.length >= 5 &&
    buf[0] === 0x25 && // %
    buf[1] === 0x50 && // P
    buf[2] === 0x44 && // D
    buf[3] === 0x46 && // F
    buf[4] === 0x2d // -
  );
}

function hasPngMagic(buf: Buffer): boolean {
  return (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  );
}

function hasJpegMagic(buf: Buffer): boolean {
  return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
}

function hasWebpMagic(buf: Buffer): boolean {
  return (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  );
}

function hasHeicMagic(buf: Buffer): boolean {
  if (buf.length < 12) return false;
  if (buf.subarray(4, 8).toString("ascii") !== "ftyp") return false;
  const brand = buf.subarray(8, 12).toString("ascii");
  return (
    brand === "heic" ||
    brand === "heix" ||
    brand === "hevc" ||
    brand === "hevx" ||
    brand === "mif1" ||
    brand === "msf1"
  );
}

function hasZipMagic(buf: Buffer): boolean {
  if (buf.length < 4) return false;
  return (
    buf[0] === 0x50 &&
    buf[1] === 0x4b &&
    ((buf[2] === 0x03 && buf[3] === 0x04) ||
      (buf[2] === 0x05 && buf[3] === 0x06) ||
      (buf[2] === 0x07 && buf[3] === 0x08))
  );
}

function hasOle2Magic(buf: Buffer): boolean {
  return (
    buf.length >= 8 &&
    buf[0] === 0xd0 &&
    buf[1] === 0xcf &&
    buf[2] === 0x11 &&
    buf[3] === 0xe0 &&
    buf[4] === 0xa1 &&
    buf[5] === 0xb1 &&
    buf[6] === 0x1a &&
    buf[7] === 0xe1
  );
}

function isPlainTextBuffer(buf: Buffer): boolean {
  if (hasExecutableMagic(buf) || hasPdfMagic(buf) || hasPngMagic(buf) || hasJpegMagic(buf) || hasZipMagic(buf)) {
    return false;
  }
  const sampleLen = Math.min(buf.length, 8192);
  let controlCount = 0;
  for (let i = 0; i < sampleLen; i += 1) {
    const byte = buf[i];
    if (byte === 0x00) return false;
    // 허용 제어문자: \t (9), \n (10), \r (13)
    if (byte < 0x20 && byte !== 0x09 && byte !== 0x0a && byte !== 0x0d) {
      controlCount += 1;
    }
  }
  return controlCount / Math.max(sampleLen, 1) < 0.05;
}

export function matchesMagicBytes(ext: AllowedFileExtension, buf: Buffer): boolean {
  if (buf.length === 0) return false;
  if (hasExecutableMagic(buf)) return false;

  if (ext === "pdf") return hasPdfMagic(buf);
  if (ext === "png") return hasPngMagic(buf);
  if (ext === "jpg" || ext === "jpeg") return hasJpegMagic(buf);
  if (ext === "webp") return hasWebpMagic(buf);
  if (ext === "heic") return hasHeicMagic(buf);
  if (ZIP_CONTAINER_EXTENSIONS.has(ext)) return hasZipMagic(buf);
  if (OLE2_EXTENSIONS.has(ext)) return hasOle2Magic(buf);

  if (TEXT_LIKE_EXTENSIONS.has(ext)) {
    if (!isPlainTextBuffer(buf)) return false;
    if (ext === "ipynb") {
      try {
        const parsed = JSON.parse(buf.toString("utf8"));
        return typeof parsed === "object" && parsed !== null;
      } catch {
        return false;
      }
    }
    return true;
  }

  return false;
}

export function validateUploadedFile(input: FileGuardInput): ValidatedFileResult {
  const safeOriginalName = sanitizeFilename(input.filename);
  const extRaw = extractExtension(safeOriginalName);

  if (!extRaw || !ALLOWED_EXTENSION_SET.has(extRaw)) {
    throw new DomainError(
      "UNSUPPORTED_FILE_TYPE",
      `허용되지 않는 파일 형식입니다(.${extRaw || "없음"}). 문서·이미지·코드·압축 파일만 업로드할 수 있습니다.`,
    );
  }

  const ext = extRaw as AllowedFileExtension;
  const sizeBytes = input.buffer.length;

  if (sizeBytes <= 0) {
    throw new DomainError("VALIDATION_ERROR", "빈 파일은 업로드할 수 없습니다.");
  }

  if (sizeBytes > input.maxFileBytes) {
    const maxMb = Math.round(input.maxFileBytes / (1024 * 1024));
    throw new DomainError(
      "FILE_TOO_LARGE",
      `파일 크기가 단일 파일 최대 한도(${maxMb}MB)를 초과했습니다.`,
    );
  }

  if (input.currentRoomUsageBytes + sizeBytes > input.maxRoomBytes) {
    const maxRoomMb = Math.round(input.maxRoomBytes / (1024 * 1024));
    throw new DomainError(
      "ROOM_STORAGE_QUOTA_EXCEEDED",
      `학습방 누적 저장 용량 한도(${maxRoomMb}MB)를 초과했습니다.`,
    );
  }

  const normalizedMime = normalizeMime(input.mimeType);
  if (normalizedMime) {
    const allowedMimes = ALLOWED_MIMES_BY_EXTENSION[ext];
    if (!allowedMimes.has(normalizedMime)) {
      throw new DomainError(
        "FILE_TYPE_MISMATCH",
        `파일 확장자(.${ext})와 MIME 형식(${normalizedMime})이 일치하지 않습니다.`,
      );
    }
  }

  if (!matchesMagicBytes(ext, input.buffer)) {
    throw new DomainError(
      "FILE_TYPE_MISMATCH",
      `파일 내용(매직바이트)이 확장자(.${ext}) 형식과 일치하지 않습니다.`,
    );
  }

  return {
    safeOriginalName,
    extension: ext,
    canonicalMimeType: CANONICAL_MIME_BY_EXTENSION[ext],
    sizeBytes,
    previewKind: derivePreviewKind(ext),
  };
}

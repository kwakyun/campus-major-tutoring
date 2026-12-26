import type { Request } from "express";
import { DomainError } from "../../common/errors";

export interface ParsedMultipartFile {
  fieldName: string;
  filename: string;
  mimeType: string;
  buffer: Buffer;
}

export interface ParsedMultipartPayload {
  fields: Record<string, string>;
  file: ParsedMultipartFile | null;
}

const CRLF = Buffer.from("\r\n");
const HEADER_BODY_SEP = Buffer.from("\r\n\r\n");

function extractBoundary(contentType: string): string | null {
  const match = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType);
  return match ? (match[1] ?? match[2] ?? "").trim() : null;
}

function decodeDispositionParam(headerValue: string, paramName: string): string | null {
  // RFC 5987 filename*=UTF-8''... 우선
  const extRe = new RegExp(`${paramName}\\*\\s*=\\s*(?:UTF-8|utf-8)''([^;]+)`, "i");
  const extMatch = extRe.exec(headerValue);
  if (extMatch?.[1]) {
    try {
      return decodeURIComponent(extMatch[1].trim());
    } catch {
      return extMatch[1].trim();
    }
  }

  const quotedRe = new RegExp(`${paramName}\\s*=\\s*"((?:\\\\.|[^"\\\\])*)"`, "i");
  const quotedMatch = quotedRe.exec(headerValue);
  if (quotedMatch?.[1] !== undefined) {
    return quotedMatch[1].replace(/\\(.)/g, "$1");
  }

  const plainRe = new RegExp(`${paramName}\\s*=\\s*([^;\\s]+)`, "i");
  const plainMatch = plainRe.exec(headerValue);
  return plainMatch?.[1] ?? null;
}

/**
 * 외부 의존성 없는 Express multipart/form-data 버퍼 파서.
 * - 단일 파일 상한(maxFileBytes) + 오버헤드(2 MiB) 초과 시 스트림 즉시 중단 및 FILE_TOO_LARGE(413) 반환.
 */
export async function parseMultipartRequest(
  req: Request,
  maxFileBytes: number,
): Promise<ParsedMultipartPayload> {
  const contentType = req.headers["content-type"] ?? "";
  if (!contentType.toLowerCase().includes("multipart/form-data")) {
    throw new DomainError(
      "VALIDATION_ERROR",
      "파일 업로드는 multipart/form-data 형식이어야 합니다.",
    );
  }

  const boundary = extractBoundary(contentType);
  if (!boundary) {
    throw new DomainError("VALIDATION_ERROR", "multipart boundary 헤더가 누락되었습니다.");
  }

  // multipart 헤더·텍스트 필드 여유분 2 MiB 포함 총 페이로드 한도
  const hardPayloadCap = maxFileBytes + 2 * 1024 * 1024;
  const rawBody = await readRequestBuffer(req, hardPayloadCap);

  const delimiter = Buffer.from(`--${boundary}`);
  const fields: Record<string, string> = {};
  let uploadedFile: ParsedMultipartFile | null = null;

  let cursor = rawBody.indexOf(delimiter);
  if (cursor < 0) {
    throw new DomainError("VALIDATION_ERROR", "올바른 multipart 본문이 아닙니다.");
  }

  while (cursor >= 0) {
    let partStart = cursor + delimiter.length;
    if (partStart + 2 <= rawBody.length && rawBody[partStart] === 0x2d && rawBody[partStart + 1] === 0x2d) {
      // 종료 경계(--boundary--)
      break;
    }

    if (rawBody.subarray(partStart, partStart + 2).equals(CRLF)) {
      partStart += 2;
    } else if (rawBody[partStart] === 0x0a) {
      partStart += 1;
    }

    const nextDelimiter = rawBody.indexOf(delimiter, partStart);
    if (nextDelimiter < 0) {
      break;
    }

    let partEnd = nextDelimiter;
    if (partEnd >= 2 && rawBody.subarray(partEnd - 2, partEnd).equals(CRLF)) {
      partEnd -= 2;
    } else if (partEnd >= 1 && rawBody[partEnd - 1] === 0x0a) {
      partEnd -= 1;
    }

    const partBuf = rawBody.subarray(partStart, partEnd);
    const sepIdx = partBuf.indexOf(HEADER_BODY_SEP);
    if (sepIdx >= 0) {
      const headerText = partBuf.subarray(0, sepIdx).toString("utf8");
      const bodyBuf = partBuf.subarray(sepIdx + HEADER_BODY_SEP.length);

      const headerLines = headerText.split(/\r?\n/);
      let contentDisposition = "";
      let partContentType = "";
      for (const line of headerLines) {
        const colonIdx = line.indexOf(":");
        if (colonIdx < 0) continue;
        const key = line.slice(0, colonIdx).trim().toLowerCase();
        const val = line.slice(colonIdx + 1).trim();
        if (key === "content-disposition") contentDisposition = val;
        if (key === "content-type") partContentType = val;
      }

      const fieldName = decodeDispositionParam(contentDisposition, "name");
      const filename = decodeDispositionParam(contentDisposition, "filename");

      if (fieldName) {
        if (filename !== null) {
          if (fieldName === "file" || !uploadedFile) {
            if (bodyBuf.length > maxFileBytes) {
              const maxMb = Math.round(maxFileBytes / (1024 * 1024));
              throw new DomainError(
                "FILE_TOO_LARGE",
                `파일 크기가 단일 파일 최대 한도(${maxMb}MB)를 초과했습니다.`,
              );
            }
            uploadedFile = {
              fieldName,
              filename,
              mimeType: partContentType || "application/octet-stream",
              buffer: Buffer.from(bodyBuf),
            };
          }
        } else {
          fields[fieldName] = bodyBuf.toString("utf8");
        }
      }
    }

    cursor = nextDelimiter;
  }

  return { fields, file: uploadedFile };
}

function readRequestBuffer(req: Request, maxBytes: number): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;

    const failTooLarge = () => {
      if (settled) return;
      settled = true;
      req.pause();
      req.removeAllListeners("data");
      req.removeAllListeners("end");
      reject(
        new DomainError(
          "FILE_TOO_LARGE",
          "업로드 크기가 허용 한도를 초과했습니다.",
        ),
      );
    };

    req.on("data", (chunk: Buffer | string) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > maxBytes) {
        failTooLarge();
        return;
      }
      chunks.push(buf);
    });

    req.on("end", () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks, total));
    });

    req.on("error", (err: Error) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

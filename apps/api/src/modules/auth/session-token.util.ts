import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60; // 7일

export interface SignedSessionPayload {
  sub: string;
  sid: string;
  iat: number;
  exp: number;
}

const DEV_FALLBACK_SECRET = "campus-major-tutoring-local-dev-session-secret";

export function resolveSessionSecret(): string {
  const secret = process.env.SESSION_COOKIE_SECRET?.trim();
  const appEnv = process.env.APP_ENV ?? "local";

  if (appEnv === "production" && !secret) {
    throw new Error("SESSION_COOKIE_SECRET은 production 환경에서 필수입니다.");
  }

  return secret || DEV_FALLBACK_SECRET;
}

function encodeBase64Url(input: string | Buffer): string {
  return Buffer.from(input).toString("base64url");
}

function signHmac(data: string, secret: string): string {
  return createHmac("sha256", secret).update(data).digest("base64url");
}

/**
 * HMAC-SHA256 서명 세션 토큰(`v1.<payload>.<hmac>`)을 생성한다.
 */
export function signSessionToken(
  userId: string,
  ttlSeconds = SESSION_TTL_SECONDS,
): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload: SignedSessionPayload = {
    sub: userId,
    sid: randomUUID(),
    iat: nowSec,
    exp: nowSec + ttlSeconds,
  };

  const payloadEncoded = encodeBase64Url(JSON.stringify(payload));
  const signingInput = `v1.${payloadEncoded}`;
  const signature = signHmac(signingInput, resolveSessionSecret());
  return `${signingInput}.${signature}`;
}

/**
 * `v1.<payload>.<hmac>` 토큰의 서명과 만료 시간을 검증한다.
 */
export function verifySessionToken(token: string | undefined): SignedSessionPayload | null {
  if (!token) return null;

  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return null;

  const [, payloadEncoded, signature] = parts;
  if (!payloadEncoded || !signature) return null;

  try {
    const signingInput = `v1.${payloadEncoded}`;
    const expectedSig = signHmac(signingInput, resolveSessionSecret());

    const sigBuf = Buffer.from(signature, "utf8");
    const expectedBuf = Buffer.from(expectedSig, "utf8");
    if (sigBuf.length !== expectedBuf.length || !timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }

    const parsed = JSON.parse(Buffer.from(payloadEncoded, "base64url").toString("utf8")) as SignedSessionPayload;
    if (!parsed || typeof parsed.sub !== "string" || typeof parsed.sid !== "string" || typeof parsed.exp !== "number") {
      return null;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (parsed.exp <= nowSec) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

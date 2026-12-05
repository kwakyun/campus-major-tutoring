import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const SCRYPT_KEY_LEN = 64;
const SALT_BYTES = 16;

/**
 * scryptSync + 랜덤 16바이트 솔트로 비밀번호를 해싱한다.
 * 저장 형식: "<saltHex>:<derivedKeyHex>"
 */
export function hashPassword(password: string): string {
  const salt = randomBytes(SALT_BYTES).toString("hex");
  const derived = scryptSync(password, salt, SCRYPT_KEY_LEN).toString("hex");
  return `${salt}:${derived}`;
}

/**
 * 저장된 scrypt 해시와 평문 비밀번호를 timingSafeEqual로 상수 시간 비교한다.
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;

  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;

  try {
    const expectedKey = Buffer.from(keyHex, "hex");
    const derivedKey = scryptSync(password, salt, SCRYPT_KEY_LEN);
    if (expectedKey.length !== derivedKey.length) return false;
    return timingSafeEqual(expectedKey, derivedKey);
  } catch {
    return false;
  }
}

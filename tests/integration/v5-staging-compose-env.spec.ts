import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

/**
 * W6-B: docker-compose.yml(스테이징)이 V5.1 환경변수를 api 서비스에 전달하는지 고정하는 정적 회귀 테스트.
 * Docker 없이 파일만 읽는다.
 */
const compose = parse(
  readFileSync(resolve(__dirname, "../../docker-compose.yml"), "utf8"),
) as { services: { api: { environment: Record<string, string> } } };
const env = compose.services.api.environment;

const POLICY_REQUIRED = [
  "POLICY_CHECKIN_MIN_ELAPSED_MIN",
  "POLICY_CHECKIN_REMINDER_BEFORE_MIN",
  "POLICY_CHECKIN_REMINDER_AFTER_MIN",
  "POLICY_TUTOR_NOSHOW_GRACE_MIN",
  "POLICY_DEPOSIT_RATE_PERCENT",
  "POLICY_POST_CONFIRM_WINDOW_HOURS",
  "POLICY_DISPUTE_GRACE_HOURS",
  "POLICY_CANCEL_FREE_HOURS_BEFORE",
  "POLICY_NOSHOW_STRIKE_LADDER",
  "POLICY_REPEAT_PAIR_BOOKING_CAP_PER_SEASON",
];
const POLICY_OPTIONAL = ["POLICY_MIN_TOTAL_PRICE_KRW", "POLICY_ARCHIVE_RETENTION_MONTHS"];

/** 비밀값·운영 확정값: 저장소에 기본값을 두지 않고 빈 pass-through여야 한다. */
const EMPTY_PASS_THROUGH = [
  ...POLICY_REQUIRED,
  ...POLICY_OPTIONAL,
  "R2_ACCOUNT_ID",
  "R2_BUCKET",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "R2_ENDPOINT",
  "CHECKIN_CODE_SECRET",
  "COMPLETION_PSEUDO_PEPPER",
  "COMPLETION_ANCHOR_CONTRACT_ADDRESS",
  "COMPLETION_ANCHOR_RPC_URL",
];

const WITH_DEFAULT: Record<string, string> = {
  STORAGE_MODE: "r2",
  STORAGE_MAX_FILE_BYTES: "20971520",
  STORAGE_MAX_ROOM_BYTES: "209715200",
  STORAGE_SIGNED_URL_TTL_SECONDS: "300",
  COMPLETION_ANCHOR_MODE: "off",
  COMPLETION_ANCHOR_CHAIN_ID: "84532",
};

describe("W6-B 스테이징 Compose V5.1 환경변수 정합", () => {
  it.each(EMPTY_PASS_THROUGH)("%s는 기본값 없이 그대로 전달된다", (key) => {
    expect(env[key]).toBe(`\${${key}:-}`);
  });

  it.each(Object.entries(WITH_DEFAULT))("%s의 기본값은 %s다", (key, fallback) => {
    expect(env[key]).toBe(`\${${key}:-${fallback}}`);
  });

  it("policy-params.ts가 읽는 POLICY_* 키가 compose에 모두 있다", () => {
    const source = readFileSync(
      resolve(__dirname, "../../apps/api/src/common/policy/policy-params.ts"),
      "utf8",
    );
    const used = [...new Set(source.match(/POLICY_[A-Z_]+[A-Z]/g) ?? [])].sort();
    expect(used).toEqual([...POLICY_REQUIRED, ...POLICY_OPTIONAL].sort());
    expect(Object.keys(env).filter((key) => key.startsWith("POLICY_")).sort()).toEqual(used);
  });

  it("기존 안전 가드 값이 유지된다", () => {
    expect(env.PAYMENT_MODE).toBe("fake");
    expect(env.APP_ENV).toBe("${APP_ENV:-staging}");
    expect(env.AI_PROVIDER_MODE).toBe("${AI_PROVIDER_MODE:-disabled}");
    expect(env.PERSISTENCE_MODE).toBe("postgres");
  });
});

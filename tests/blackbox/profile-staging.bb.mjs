// APP_ENV=staging 프로필: 로컬 전용 기능이 막혀 있는지 확인
import { test } from "node:test";
import assert from "node:assert/strict";
import { call, expectError } from "./lib.mjs";

test("TC-00-03 테스트 전용 경로는 404", async () => {
  expectError(await call("POST", "/internal/test/reset"), 404, "NOT_FOUND");
  expectError(await call("GET", "/internal/test/error"), 404, "NOT_FOUND");
});

test("TC-01-04 local이 아니면 인증 시드가 없다", async () => {
  const r = await call("GET", "/tutors/seed-tutor-0003");
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.verificationBadges, []);
});

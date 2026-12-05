// IMP-01 신뢰 표시 정상화 (API로 검증 가능한 TC)
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { call, reset, expectError } from "./lib.mjs";

beforeEach(reset);
const VERIFIED = [{ type: "school_enrollment", status: "verified" }];

test("TC-01-01 인증 시드 튜터의 verificationBadges", async () => {
  const r = await call("GET", "/tutors/seed-tutor-0003");
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.verificationBadges, VERIFIED);
});

test("TC-01-02 미인증 튜터는 빈 배지", async () => {
  const r = await call("GET", "/tutors/seed-tutor-0001");
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.verificationBadges, []);
});

test("TC-01-03 pending 신청은 배지에 노출되지 않는다", async () => {
  const v = await call("POST", "/verifications", { session: "dev-tutor", body: { type: "major", evidenceKey: "test-key" } });
  assert.equal(v.body.status, "pending");
  const r = await call("GET", "/tutors/seed-tutor-0001");
  assert.deepEqual(r.body.verificationBadges, []);
});

test("TC-01-15 dev-tutor-verified 개발 세션", async () => {
  const r = await call("GET", "/health/whoami", { session: "dev-tutor-verified" });
  assert.equal(r.status, 200);
  assert.equal(r.body.userId, "seed-tutor-0003");
  assert.deepEqual(r.body.roles, ["tutor"]);
});

test("TC-01-16 배치 조회는 요청 순서대로 배지를 돌려준다", async () => {
  const r = await call("GET", "/tutors?ids=seed-tutor-0003,seed-tutor-0001");
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.items.map((i) => i.id), ["seed-tutor-0003", "seed-tutor-0001"]);
  assert.deepEqual(r.body.items[0].verificationBadges, VERIFIED);
  assert.deepEqual(r.body.items[1].verificationBadges, []);
  assert.equal(typeof r.body.items[0].displayName, "string");
});

test("TC-01-17 배치 조회 중복 제거", async () => {
  const r = await call("GET", "/tutors?ids=seed-tutor-0001,seed-tutor-0001");
  assert.equal(r.status, 200);
  assert.equal(r.body.items.length, 1);
});

test("TC-01-18 ids 누락·빈 값은 400", async () => {
  expectError(await call("GET", "/tutors"), 400, "VALIDATION_ERROR");
  expectError(await call("GET", "/tutors?ids="), 400, "VALIDATION_ERROR");
});

test("TC-01-19 ids는 최대 50개", async () => {
  const ids = (n) => Array.from({ length: n }, (_, i) => `t${i + 1}`).join(",");
  const ok = await call("GET", `/tutors?ids=${ids(50)}`);
  assert.equal(ok.status, 200);
  expectError(await call("GET", `/tutors?ids=${ids(51)}`), 400, "VALIDATION_ERROR");
});

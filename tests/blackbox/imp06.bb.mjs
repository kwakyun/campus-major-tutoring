// IMP-06 계약 정합성 (API·명세 파일로 검증 가능한 TC)
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { call, reset, expectError } from "./lib.mjs";
import { compareContract } from "../../scripts/check-contract.mjs";

beforeEach(reset);

test("TC-06-01 / TC-06-02 명세와 구현의 operation 일치", async () => {
  const r = await compareContract();
  assert.deepEqual(r.missingInSpec, [], "명세에 없는 구현");
  assert.deepEqual(r.missingInImpl, [], "구현에 없는 명세(planned 제외)");
  assert.equal(r.implemented.length, 44);
  assert.ok(!r.specOps.includes("POST /proposals/{}/accept"));
  assert.ok(!r.specOps.includes("POST /bookings/{}/payment-attempts"));
  assert.equal(r.payReplacedIn, "M3");
});

test("TC-06-03 planned 경로 → 404 NOT_FOUND", async () => {
  for (const [m, p] of [["POST", "/admin/verifications/x/decision"], ["POST", "/bookings/x/reviews"], ["POST", "/webhooks/payments"]]) {
    expectError(await call(m, p, { session: "dev-operator", body: {} }), 404, "NOT_FOUND");
  }
});

test("TC-06-05 오류 응답은 Error 스키마", async () => {
  const r = await call("GET", "/conversations/nope", { session: "dev-learner-prep" });
  assert.deepEqual(Object.keys(r.body).sort(), ["code", "message", "requestId"]);
});

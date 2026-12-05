// APP_ENV=local, PAYMENT_MODE=test 프로필
import { test } from "node:test";
import assert from "node:assert/strict";
import { call, expectError, s1 } from "./lib.mjs";

test("TC-07-03 fake가 아니면 모의 결제 → 409, 상태 유지", async () => {
  const { BK } = await s1(4);
  expectError(await call("POST", `/bookings/${BK}/pay`, { session: "dev-learner-prep" }), 409, "CONDITION_NOT_MET");
  const r = await call("GET", `/bookings/${BK}`, { session: "dev-learner-prep" });
  assert.equal(r.body.status, "pending_payment");
});

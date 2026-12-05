// IMP-07 범위 제외 항목
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { call, reset, expectError, s1 } from "./lib.mjs";

beforeEach(reset);

const PLANNED = [
  ["GET", "/admin/bookings"], ["GET", "/admin/payout-attempts"], ["GET", "/admin/settlements"], ["GET", "/admin/verifications"],
  ["POST", "/admin/verifications/x/decision"], ["POST", "/admin/disputes/x/resolve"], ["POST", "/admin/settlements/x/release"],
  ["GET", "/tutors/x/activity-summary"], ["GET", "/tutors/x/settlements"], ["POST", "/bookings/x/rebooking-requests"],
  ["POST", "/bookings/x/reviews"], ["POST", "/sessions/x/completion-confirmations"], ["GET", "/sessions/x/learning-outcomes"],
  ["POST", "/sessions/x/learning-outcomes"], ["PUT", "/users/x/portfolio-consents"], ["POST", "/reports"],
  ["POST", "/webhooks/payments"], ["POST", "/internal/jobs/run"],
];

test("TC-07-01 planned 18개 → 404 NOT_FOUND", async () => {
  assert.equal(PLANNED.length, 18);
  for (const [m, p] of PLANNED) {
    const body = m === "GET" ? undefined : {};
    expectError(await call(m, p, { session: "dev-operator", body }), 404, "NOT_FOUND");
  }
});

test("TC-07-02 예약 상태는 두 가지만", async () => {
  const { BK } = await s1(5);
  const r = await call("GET", `/bookings/${BK}`, { session: "dev-learner-prep" });
  assert.equal(r.body.status, "confirmed");
  for (const k of ["completedAt", "cancelledAt", "refundedAt"]) assert.ok(!(k in r.body), k);
});

test("TC-07-04 로컬 fake 모드 결제", async () => {
  const { pay } = await s1(5);
  assert.equal(pay.status, "confirmed");
});

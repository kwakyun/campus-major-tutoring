// IMP-02 서비스 계층 도입과 오류 응답 정합성
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { call, reset, expectError, s1, P, bookOn, reservationMessages } from "./lib.mjs";

beforeEach(reset);
const L = "dev-learner-prep";
const L2 = "dev-learner-enrolled";

test("TC-02-01 없는 협의방 → 404 NOT_FOUND", async () => {
  expectError(await call("GET", "/conversations/nope", { session: L }), 404, "NOT_FOUND");
});

test("TC-02-02 없는 협의방으로 예약 → 404 NOT_FOUND", async () => {
  expectError(await call("POST", "/bookings", { session: L, body: { conversationId: "nope", proposalId: "x" } }), 404, "NOT_FOUND");
});

test("TC-02-03 튜터가 협의 시작 → 403 FORBIDDEN", async () => {
  expectError(await call("POST", "/conversations", { session: "dev-tutor", body: { courseId: "course-seed-econ-1" } }), 403, "FORBIDDEN");
});

test("TC-02-04 비공개 수업으로 협의 시작 → 404 NOT_FOUND", async () => {
  expectError(await call("POST", "/conversations", { session: L, body: { courseId: "course-seed-econ-2" } }), 404, "NOT_FOUND");
});

test("TC-02-05 없는 인증 신청 → 404 NOT_FOUND", async () => {
  expectError(await call("GET", "/verifications/nope", { session: "dev-tutor" }), 404, "NOT_FOUND");
});

test("TC-02-06 비당사자의 협의방 조회 → 403 FORBIDDEN", async () => {
  const { C } = await s1(1);
  expectError(await call("GET", `/conversations/${C}`, { session: L2 }), 403, "FORBIDDEN");
});

test("TC-02-07 비당사자의 예약 → 403 FORBIDDEN", async () => {
  const { C, PR } = await s1(3);
  expectError(await call("POST", "/bookings", { session: L2, body: { conversationId: C, proposalId: PR } }), 403, "FORBIDDEN");
});

test("TC-02-08 튜터 미동의 상태 예약 → 409 CONDITION_NOT_MET", async () => {
  const { C, PR } = await s1(2);
  expectError(await call("POST", "/bookings", { session: L, body: { conversationId: C, proposalId: PR } }), 409, "CONDITION_NOT_MET");
});

test("TC-02-09 시간 충돌 → 409 SCHEDULE_CONFLICT", async () => {
  await s1(4);
  const { res } = await bookOn("course-seed-econ-1", "2026-12-21T19:30:00+09:00", "2026-12-21T20:30:00+09:00");
  expectError(res, 409, "SCHEDULE_CONFLICT");
});

test("TC-02-10 최신이 아닌 제안서 → 409 STALE_PROPOSAL", async () => {
  const c = await call("POST", "/conversations", { session: L2, body: { courseId: "course-seed-english-1" } });
  const body = { ...P, scheduledStart: "2026-12-22T19:00:00+09:00", scheduledEnd: "2026-12-22T20:00:00+09:00" };
  const a = await call("POST", `/conversations/${c.body.id}/proposals`, { session: L2, body });
  await call("POST", `/conversations/${c.body.id}/proposals`, { session: L2, body: { ...body, agreedPriceAmount: 28000 } });
  expectError(await call("POST", `/conversations/${c.body.id}/proposals/${a.body.id}/agree`, { session: L2 }), 409, "STALE_PROPOSAL");
  expectError(await call("POST", "/bookings", { session: L2, body: { conversationId: c.body.id, proposalId: a.body.id } }), 409, "STALE_PROPOSAL");
});

test("TC-02-11 예약된 협의방에 제안 → 409 CONDITION_NOT_MET", async () => {
  const { C } = await s1(4);
  expectError(await call("POST", `/conversations/${C}/proposals`, { session: L, body: P }), 409, "CONDITION_NOT_MET");
});

test("TC-02-12 같은 협의방 재예약은 기존 예약을 돌려준다 (R9)", async () => {
  const { C, PR, BK, booking } = await s1(4);
  const again = await call("POST", "/bookings", { session: L, body: { conversationId: C, proposalId: PR } });
  assert.equal(again.status, 200, JSON.stringify(again.body));
  assert.equal(again.body.booking.id, BK);
  assert.equal(again.body.obligation.id, booking.obligation.id);
  const msgs = await call("GET", `/conversations/${C}/messages`, { session: L });
  assert.equal(reservationMessages(msgs.body).length, 1);
});

test("TC-02-13 기준 시나리오 S-1 전체", async () => {
  const out = await s1(5);
  assert.equal(out.proposal.status, "proposed");
  assert.equal(out.proposal.version, 1);
  assert.equal(out.proposal.totalMinutes, 60);
  assert.equal(out.proposal.agreedByLearner, true);
  assert.equal(out.proposal.agreedByTutor, false);
  assert.deepEqual(Object.keys(out.booking).sort(), ["booking", "obligation"]);
  assert.equal(out.booking.booking.status, "pending_payment");
  assert.equal(out.pay.status, "confirmed");
});

test("TC-02-14 납부 의무 금액", async () => {
  const { booking } = await s1(4);
  const o = booking.obligation;
  assert.deepEqual(
    [o.totalAmount, o.learnerFeeAmount, o.educatorFeeBps, o.educatorFeeAmount, o.tutorPayoutAmount, o.depositAmount, o.status],
    [30000, 0, 1500, 4500, 25500, 0, "pending"],
  );
});

test("TC-02-15 결제 재요청은 confirmed 유지", async () => {
  const { BK } = await s1(5);
  const r = await call("POST", `/bookings/${BK}/pay`, { session: L });
  assert.equal(r.status, 201);
  assert.equal(r.body.status, "confirmed");
});

test("TC-02-16 튜터는 결제할 수 없다", async () => {
  const { BK } = await s1(4);
  expectError(await call("POST", `/bookings/${BK}/pay`, { session: "dev-tutor" }), 403, "FORBIDDEN");
});

test("TC-02-17 비당사자는 예약을 볼 수 없다", async () => {
  const { BK } = await s1(4);
  expectError(await call("GET", `/bookings/${BK}`, { session: L2 }), 403, "FORBIDDEN");
});

test("TC-02-18 비로그인 → 401", async () => {
  expectError(await call("GET", "/health/whoami"), 401, "UNAUTHENTICATED");
  expectError(await call("GET", "/bookings"), 401, "UNAUTHENTICATED");
});

test("TC-02-19 알 수 없는 세션 키 → 401", async () => {
  expectError(await call("GET", "/bookings", { session: "garbage" }), 401, "UNAUTHENTICATED");
});

test("TC-02-20 학습자의 가능 시간 저장 → 403", async () => {
  expectError(await call("PUT", "/tutor/availability", { session: L, body: { windows: [] } }), 403, "FORBIDDEN");
});

test("TC-02-21 학습자의 관리자 조회 → 403", async () => {
  expectError(await call("GET", "/admin/learning-requests", { session: L }), 403, "FORBIDDEN");
});

test("TC-02-22 추천 필수값 누락 → 400", async () => {
  expectError(await call("POST", "/recommendations/query", { body: {} }), 400, "VALIDATION_ERROR");
});

test("TC-02-23 없는 수업 → 404", async () => {
  expectError(await call("GET", "/courses/nope"), 404, "NOT_FOUND");
});

test("TC-02-24 제안서·메시지 입력 검증 → 400", async () => {
  const c = await call("POST", "/conversations", { session: L2, body: { courseId: "course-seed-econ-1" } });
  const base = { ...P, scheduledStart: "2026-12-22T19:00:00+09:00", scheduledEnd: "2026-12-22T20:00:00+09:00" };
  expectError(await call("POST", `/conversations/${c.body.id}/proposals`, { session: L2, body: { ...base, scheduledEnd: "2026-12-22T18:00:00+09:00" } }), 400, "VALIDATION_ERROR");
  expectError(await call("POST", `/conversations/${c.body.id}/proposals`, { session: L2, body: { ...base, totalMinutes: 90 } }), 400, "VALIDATION_ERROR");
  expectError(await call("POST", `/conversations/${c.body.id}/messages`, { session: L2, body: { text: "" } }), 400, "VALIDATION_ERROR");
});

test("TC-02-25 requestId는 요청마다 다르다", async () => {
  const a = await call("GET", "/health/whoami");
  const b = await call("GET", "/health/whoami");
  assert.ok(a.body.requestId && b.body.requestId);
  assert.notEqual(a.body.requestId, b.body.requestId);
});

test("TC-02-27 처리되지 않은 오류 → 500 INTERNAL_ERROR", async () => {
  const r = await call("GET", "/internal/test/error");
  expectError(r, 500, "INTERNAL_ERROR");
  assert.ok(!/Error|\n\s*at /.test(r.body.message), r.body.message);
});

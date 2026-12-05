// IMP-05 BookingCreated 도메인 이벤트 — 외부 관찰 결과 보존
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { call, reset, expectError, s1, P, bookOn, reservationMessages } from "./lib.mjs";

beforeEach(reset);
const L = "dev-learner-prep";
const conv = async (C) => (await call("GET", `/conversations/${C}`, { session: L })).body;

test("TC-05-01 동의만 한 협의방은 active", async () => {
  const { C } = await s1(3);
  const d = await conv(C);
  assert.equal(d.conversation.status, "active");
  assert.equal(d.currentProposal.status, "agreed");
});

test("TC-05-02 예약 직후 협의방은 agreed", async () => {
  const { C } = await s1(4);
  assert.equal((await conv(C)).conversation.status, "agreed");
});

test("TC-05-03 시스템 메시지 1개", async () => {
  const { C, BK } = await s1(4);
  const msgs = (await call("GET", `/conversations/${C}/messages`, { session: L })).body;
  const last = msgs[msgs.length - 1];
  assert.equal(last.senderRole, "system");
  assert.ok(last.text.includes(BK));
  assert.equal(reservationMessages(msgs).length, 1);
});

test("TC-05-04 예약 후 새 제안 → 409", async () => {
  const { C } = await s1(4);
  expectError(await call("POST", `/conversations/${C}/proposals`, { session: L, body: P }), 409, "CONDITION_NOT_MET");
});

test("TC-05-05 협의방 목록에도 agreed", async () => {
  const { C } = await s1(4);
  const list = (await call("GET", "/conversations", { session: L })).body;
  assert.equal(list.find((c) => c.id === C).status, "agreed");
});

test("TC-05-06 미동의 예약 실패 시 상태 유지", async () => {
  const { C, PR } = await s1(2);
  expectError(await call("POST", "/bookings", { session: L, body: { conversationId: C, proposalId: PR } }), 409, "CONDITION_NOT_MET");
  assert.equal((await conv(C)).conversation.status, "active");
  const msgs = (await call("GET", `/conversations/${C}/messages`, { session: L })).body;
  assert.equal(reservationMessages(msgs).length, 0);
});

test("TC-05-07 시간 충돌 실패 시 상태 유지", async () => {
  await s1(4);
  const { C, res } = await bookOn("course-seed-econ-1", "2026-12-21T19:30:00+09:00", "2026-12-21T20:30:00+09:00");
  expectError(res, 409, "SCHEDULE_CONFLICT");
  const S = "dev-learner-enrolled";
  assert.equal((await call("GET", `/conversations/${C}`, { session: S })).body.conversation.status, "active");
  const msgs = (await call("GET", `/conversations/${C}/messages`, { session: S })).body;
  assert.equal(reservationMessages(msgs).length, 0);
  const np = await call("POST", `/conversations/${C}/proposals`, { session: S, body: { ...P, scheduledStart: "2026-12-23T19:00:00+09:00", scheduledEnd: "2026-12-23T20:00:00+09:00" } });
  assert.equal(np.status, 201);
});

test("TC-05-08 권한 실패 시 상태 유지", async () => {
  const { C, PR } = await s1(3);
  expectError(await call("POST", "/bookings", { session: "dev-learner-enrolled", body: { conversationId: C, proposalId: PR } }), 403, "FORBIDDEN");
  assert.equal((await conv(C)).conversation.status, "active");
});

test("TC-05-09 튜터가 예약해도 같은 결과", async () => {
  const { C, PR } = await s1(3);
  const b = await call("POST", "/bookings", { session: "dev-tutor", body: { conversationId: C, proposalId: PR } });
  assert.equal(b.status, 201);
  assert.equal(b.body.booking.learnerId, "seed-learner-prep-0001");
  assert.equal((await conv(C)).conversation.status, "agreed");
});

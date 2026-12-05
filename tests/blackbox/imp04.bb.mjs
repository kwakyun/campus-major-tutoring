// IMP-04 시간 겹침 판정 단일화 — 경계값
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { call, reset, expectError, s1, bookOn, P } from "./lib.mjs";

beforeEach(async () => {
  await reset();
});
const k = (h) => `2026-12-21T${h}:00+09:00`;
const conflictCases = [
  ["TC-04-01", k("19:30"), k("20:30")],
  ["TC-04-02", k("18:30"), k("19:30")],
  ["TC-04-03", k("19:15"), k("19:45")],
  ["TC-04-04", k("18:00"), k("21:00")],
  ["TC-04-05", k("19:00"), k("20:00")],
  ["TC-04-08", "2026-12-21T10:30:00Z", "2026-12-21T11:30:00Z"],
];
for (const [id, s, e] of conflictCases) {
  test(`${id} 겹침 → 409 SCHEDULE_CONFLICT (${s}~${e})`, async () => {
    await s1(4);
    const { res } = await bookOn("course-seed-econ-1", s, e);
    expectError(res, 409, "SCHEDULE_CONFLICT");
  });
}
const okCases = [
  ["TC-04-06", k("20:00"), k("21:00")],
  ["TC-04-07", k("18:00"), k("19:00")],
  ["TC-04-09", "2026-12-21T11:00:00Z", "2026-12-21T12:00:00Z"],
];
for (const [id, s, e] of okCases) {
  test(`${id} 맞닿음 → 201 (${s}~${e})`, async () => {
    await s1(4);
    const { res } = await bookOn("course-seed-econ-1", s, e);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.booking.status, "pending_payment");
  });
}

test("TC-04-10 다른 튜터의 같은 시간 → 201", async () => {
  await s1(4);
  const { res } = await bookOn("course-seed-0-python", k("19:00"), k("20:00"), { tutor: "dev-tutor-verified" });
  assert.equal(res.status, 201, JSON.stringify(res.body));
});

test("TC-04-11 길이 0 가능 시간 → 400", async () => {
  const body = { windows: [{ start: "2026-12-10T10:00:00+09:00", end: "2026-12-10T10:00:00+09:00" }] };
  expectError(await call("PUT", "/tutor/availability", { session: "dev-tutor", body }), 400, "VALIDATION_ERROR");
});

test("TC-04-12 / TC-04-13 길이 0·역전 제안서 → 400", async () => {
  const c = await call("POST", "/conversations", { session: "dev-learner-enrolled", body: { courseId: "course-seed-econ-1" } });
  const t = (h) => `2026-12-22T${h}:00+09:00`;
  for (const [s, e] of [[t("19:00"), t("19:00")], [t("19:00"), t("18:00")]]) {
    const r = await call("POST", `/conversations/${c.body.id}/proposals`, { session: "dev-learner-enrolled", body: { ...P, scheduledStart: s, scheduledEnd: e } });
    expectError(r, 400, "VALIDATION_ERROR");
  }
});

test("TC-04-14 떨어진 구간은 따로, 시작 시각 순", async () => {
  const w = (s, e) => ({ start: `2026-12-10T${s}:00+09:00`, end: `2026-12-10T${e}:00+09:00` });
  const r = await call("PUT", "/tutor/availability", { session: "dev-tutor", body: { windows: [w("11:30", "12:00"), w("10:00", "11:00")] } });
  assert.deepEqual(r.body.windows, [w("10:00", "11:00"), w("11:30", "12:00")]);
});

test("TC-04-15 맞닿은 구간은 합친다", async () => {
  const w = (s, e) => ({ start: `2026-12-10T${s}:00+09:00`, end: `2026-12-10T${e}:00+09:00` });
  const r = await call("PUT", "/tutor/availability", { session: "dev-tutor", body: { windows: [w("11:00", "12:00"), w("10:00", "11:00")] } });
  assert.deepEqual(r.body.windows, [w("10:00", "12:00")]);
});

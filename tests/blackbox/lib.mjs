// 블랙박스 테스트 공용 도구 — docs: 전공한시간 구조 개선 명세서 (블랙박스 테스트 기준)
import assert from "node:assert/strict";

export const API = process.env.API_URL ?? "http://localhost:4000";
export const ID = (n) => `00000000-0000-0000-0000-000000000${n}`;
export const SUBJECT_ECON = ID("201");
export const LIFE_ZONE_MAIN = ID("101");

export async function call(method, path, { session, body, headers } = {}) {
  const h = { "content-type": "application/json", ...(headers ?? {}) };
  if (session) h.cookie = `session=${session}`;
  const res = await fetch(API + path, {
    method,
    headers: h,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: res.status, body: json };
}

/** 1.6 T-R1: 모든 데이터를 시드 상태로 되돌린다. */
export async function reset() {
  const r = await call("POST", "/internal/test/reset");
  assert.equal(r.status, 204, `reset 실패: ${r.status} ${JSON.stringify(r.body)}`);
}

export function expectError(res, status, code) {
  assert.equal(res.status, status, `상태 코드: ${JSON.stringify(res.body)}`);
  assert.equal(res.body?.code, code, `code: ${JSON.stringify(res.body)}`);
  assert.equal(typeof res.body?.message, "string");
  assert.ok(typeof res.body?.requestId === "string" && res.body.requestId.length > 0, "requestId 누락");
}

export const P = {
  scheduledStart: "2026-12-21T19:00:00+09:00",
  scheduledEnd: "2026-12-21T20:00:00+09:00",
  location: "부산대 도서관",
  agreedPriceAmount: 30000,
};

/** 3.3 기준 시나리오 S-1을 upTo 단계까지 실행한다. */
export async function s1(upTo = 5) {
  const out = {};
  const c = await call("POST", "/conversations", { session: "dev-learner-prep", body: { courseId: "course-seed-econ-1" } });
  assert.equal(c.status, 201);
  assert.equal(c.body.status, "active");
  out.C = c.body.id;
  if (upTo < 2) return out;
  const p = await call("POST", `/conversations/${out.C}/proposals`, { session: "dev-learner-prep", body: P });
  assert.equal(p.status, 201);
  out.proposal = p.body;
  out.PR = p.body.id;
  if (upTo < 3) return out;
  const a = await call("POST", `/conversations/${out.C}/proposals/${out.PR}/agree`, { session: "dev-tutor" });
  assert.equal(a.status, 201);
  assert.equal(a.body.status, "agreed");
  if (upTo < 4) return out;
  const b = await call("POST", "/bookings", { session: "dev-learner-prep", body: { conversationId: out.C, proposalId: out.PR } });
  assert.equal(b.status, 201, JSON.stringify(b.body));
  out.booking = b.body;
  out.BK = b.body.booking.id;
  if (upTo < 5) return out;
  const pay = await call("POST", `/bookings/${out.BK}/pay`, { session: "dev-learner-prep" });
  assert.equal(pay.status, 201);
  out.pay = pay.body;
  return out;
}

/** 새 협의방 → 제안 → 양측 동의 → 예약 시도. 예약 응답을 돌려준다. */
export async function bookOn(courseId, start, end, { learner = "dev-learner-enrolled", tutor = "dev-tutor" } = {}) {
  const c = await call("POST", "/conversations", { session: learner, body: { courseId } });
  assert.equal(c.status, 201, JSON.stringify(c.body));
  const p = await call("POST", `/conversations/${c.body.id}/proposals`, {
    session: learner,
    body: { ...P, scheduledStart: start, scheduledEnd: end },
  });
  assert.equal(p.status, 201, JSON.stringify(p.body));
  const a = await call("POST", `/conversations/${c.body.id}/proposals/${p.body.id}/agree`, { session: tutor });
  assert.equal(a.status, 201, JSON.stringify(a.body));
  const res = await call("POST", "/bookings", { session: learner, body: { conversationId: c.body.id, proposalId: p.body.id } });
  return { C: c.body.id, PR: p.body.id, res };
}

export const reservationMessages = (msgs) => msgs.filter((m) => m.text.includes("예약번호"));

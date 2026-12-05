// IMP-03 catalog 모듈 분리 — 외부 동작 보존
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { call, reset, expectError, ID, s1 } from "./lib.mjs";

beforeEach(reset);
const T = "dev-tutor";
const B = { learningGoal: "테스트 수업", subjectId: ID("201"), lifeZoneId: ID("101"), askingPrice: 20000, totalMinutes: 60 };
const key = (k) => ({ "idempotency-key": k });

test("TC-03-01 공개 수업 목록", async () => {
  const r = await call("GET", "/courses");
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(r.body).sort(), ["items", "nextCursor"]);
  assert.deepEqual(r.body.items.map((c) => c.id), ["course-seed-0-python", "course-seed-cs-1", "course-seed-econ-1", "course-seed-english-1"]);
  assert.equal(r.body.nextCursor, null);
});

test("TC-03-02 과목 필터", async () => {
  const r = await call("GET", `/courses?subject=${ID("201")}`);
  assert.deepEqual(r.body.items.map((c) => c.id), ["course-seed-econ-1"]);
});

test("TC-03-03 없는 생활권 필터", async () => {
  const r = await call("GET", `/courses?lifeZoneId=${ID("999")}`);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.items, []);
});

test("TC-03-04 비공개 수업 상세 → 404", async () => {
  expectError(await call("GET", "/courses/course-seed-econ-2"), 404, "NOT_FOUND");
});

test("TC-03-05 과목·생활권 참조 데이터", async () => {
  const s = await call("GET", "/subjects");
  const z = await call("GET", "/life-zones");
  assert.equal(s.status, 200);
  assert.equal(z.status, 200);
  assert.equal(s.body.length, 4);
  assert.equal(z.body.length, 1);
});

test("TC-03-06 튜터 본인 수업 목록", async () => {
  const r = await call("GET", "/tutor/courses", { session: T });
  assert.deepEqual(r.body.map((c) => c.id).sort(), ["course-seed-econ-1", "course-seed-econ-2"]);
});

test("TC-03-07 멱등 키 누락 → 400", async () => {
  expectError(await call("POST", "/tutor/courses", { session: T, body: B }), 400, "VALIDATION_ERROR");
});

test("TC-03-08 멱등 키 동작", async () => {
  const a = await call("POST", "/tutor/courses", { session: T, body: B, headers: key("k1") });
  assert.equal(a.status, 201);
  assert.equal(a.body.status, "draft");
  assert.equal(a.body.tutorId, "seed-tutor-0001");
  const b = await call("POST", "/tutor/courses", { session: T, body: B, headers: key("k1") });
  assert.equal(b.status, 201);
  assert.equal(b.body.id, a.body.id);
  expectError(await call("POST", "/tutor/courses", { session: T, body: { ...B, askingPrice: 1 }, headers: key("k1") }), 409, "IDEMPOTENCY_KEY_CONFLICT");
});

test("TC-03-09 음수 가격 → 400", async () => {
  expectError(await call("POST", "/tutor/courses", { session: T, body: { ...B, askingPrice: -1 }, headers: key("k2") }), 400, "VALIDATION_ERROR");
});

test("TC-03-10 학습자의 수업 개설 → 403", async () => {
  expectError(await call("POST", "/tutor/courses", { session: "dev-learner-prep", body: B, headers: key("k3") }), 403, "FORBIDDEN");
});

test("TC-03-11 수업 상태 변경", async () => {
  const a = await call("POST", "/tutor/courses", { session: T, body: B, headers: key("k4") });
  const r = await call("PATCH", `/tutor/courses/${a.body.id}`, { session: T, body: { status: "pending_review" } });
  assert.equal(r.status, 200);
  assert.equal(r.body.status, "pending_review");
});

test("TC-03-12 다른 튜터 수업 수정 → 403", async () => {
  expectError(await call("PATCH", "/tutor/courses/course-seed-0-python", { session: T, body: { askingPrice: 1 } }), 403, "FORBIDDEN");
});

test("TC-03-13 커리큘럼 버전 복제·조회", async () => {
  const c = await call("POST", "/tutor/courses/course-seed-econ-1/versions", { session: T, body: {} });
  assert.equal(c.status, 201);
  assert.deepEqual(Object.keys(c.body).sort(), ["clonedFromCourseId", "contentSnapshot", "courseId", "createdAt", "createdBy", "id", "version"]);
  const l = await call("GET", "/tutor/courses/course-seed-econ-1/versions", { session: T });
  assert.equal(l.status, 200);
  assert.equal(l.body.length, 2);
});

test("TC-03-14 AI 커리큘럼 초안", async () => {
  const r = await call("POST", "/tutor/courses/curriculum/draft", { session: T, body: { topic: "파이썬 기초", sessionCount: 3 } });
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(r.body).sort(), ["curriculumSource", "expectedOutcome", "generatorVersion", "learningGoal", "topic", "totalMinutes", "unitBreakdown"]);
  assert.equal(r.body.generatorVersion, "rule-based-template-v1");
});

test("TC-03-15 초안 입력 검증 → 400", async () => {
  expectError(await call("POST", "/tutor/courses/curriculum/draft", { session: T, body: { topic: "  " } }), 400, "VALIDATION_ERROR");
  expectError(await call("POST", "/tutor/courses/curriculum/draft", { session: T, body: { topic: "x", subjectId: "bad" } }), 400, "VALIDATION_ERROR");
});

test("TC-03-16 학습자의 초안 생성 → 403", async () => {
  expectError(await call("POST", "/tutor/courses/curriculum/draft", { session: "dev-learner-prep", body: { topic: "x" } }), 403, "FORBIDDEN");
});

test("TC-03-17 공개 가능 시간", async () => {
  const r = await call("GET", "/tutors/seed-tutor-0003/availability");
  assert.equal(r.status, 200);
  assert.equal(r.body.tutorId, "seed-tutor-0003");
  assert.deepEqual(r.body.windows, [
    { start: "2026-09-25T18:00:00+09:00", end: "2026-09-25T21:00:00+09:00" },
    { start: "2026-09-26T14:00:00+09:00", end: "2026-09-26T18:00:00+09:00" },
  ]);
});

test("TC-03-18 가능 시간 병합", async () => {
  const w = (s, e) => ({ start: `2026-12-10T${s}:00+09:00`, end: `2026-12-10T${e}:00+09:00` });
  const expected = [w("10:00", "13:00")];
  const put = await call("PUT", "/tutor/availability", { session: T, body: { windows: [w("10:00", "12:00"), w("12:00", "13:00"), w("11:00", "11:30")] } });
  assert.equal(put.status, 200);
  assert.deepEqual(put.body.windows, expected);
  const get = await call("GET", "/tutor/availability", { session: T });
  assert.deepEqual(get.body.windows, expected);
});

test("TC-03-19 역전된 가능 시간 → 400", async () => {
  const body = { windows: [{ start: "2026-12-10T10:00:00+09:00", end: "2026-12-10T09:00:00+09:00" }] };
  expectError(await call("PUT", "/tutor/availability", { session: T, body }), 400, "VALIDATION_ERROR");
});

test("TC-03-20 추천 조회", async () => {
  const r = await call("POST", "/recommendations/query", { body: { lifeZoneId: ID("101"), subjectId: ID("201") } });
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(r.body).sort(), ["candidates", "totalEligible"]);
});

test("TC-03-21 협의방 생성(수업 조회 의존)", async () => {
  await s1(1);
});

test("TC-03-22 튜터 프로필의 교육 근거", async () => {
  const course = await call("GET", "/courses/course-seed-econ-1");
  const r = await call("GET", "/tutors/seed-tutor-0001");
  assert.equal(r.status, 200);
  assert.ok(r.body.teachingEvidence.expectedOutcomes.includes(course.body.expectedOutcome));
});

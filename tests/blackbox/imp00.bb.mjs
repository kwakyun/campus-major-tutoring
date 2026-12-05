// 1.6 테스트 지원 기능
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { call, reset, ID } from "./lib.mjs";

beforeEach(reset);

test("TC-00-01 reset은 생성한 협의방을 지운다", async () => {
  const c = await call("POST", "/conversations", { session: "dev-learner-prep", body: { courseId: "course-seed-econ-1" } });
  assert.equal(c.status, 201);
  const r = await call("POST", "/internal/test/reset");
  assert.equal(r.status, 204);
  const list = await call("GET", "/conversations", { session: "dev-learner-prep" });
  assert.equal(list.status, 200);
  assert.deepEqual(list.body, []);
});

test("TC-00-02 reset 후 수업 데이터가 시드 상태로 돌아온다", async () => {
  const created = await call("POST", "/tutor/courses", {
    session: "dev-tutor",
    headers: { "idempotency-key": "k-reset" },
    body: { learningGoal: "테스트 수업", subjectId: ID("201"), lifeZoneId: ID("101"), askingPrice: 20000, totalMinutes: 60 },
  });
  assert.equal(created.status, 201);
  await call("PATCH", `/tutor/courses/${created.body.id}`, { session: "dev-tutor", body: { status: "pending_review" } });
  await reset();
  const pub = await call("GET", "/courses");
  assert.deepEqual(pub.body.items.map((c) => c.id), ["course-seed-0-python", "course-seed-cs-1", "course-seed-econ-1", "course-seed-english-1"]);
  const mine = await call("GET", "/tutor/courses", { session: "dev-tutor" });
  assert.deepEqual(mine.body.map((c) => c.id).sort(), ["course-seed-econ-1", "course-seed-econ-2"]);
});

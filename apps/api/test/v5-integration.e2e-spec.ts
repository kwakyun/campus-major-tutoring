import "reflect-metadata";
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import type { INestApplication } from "@nestjs/common";
import { Test, type TestingModule } from "@nestjs/testing";
import cookieParser from "cookie-parser";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { BadgeLedgerService } from "../src/modules/badge-ledger/ledger/badge-ledger.service";
import type { SeasonBookingActivity } from "../src/modules/badge-ledger/ledger/badge-ledger.types";
import type { SafetyRepositoryPort } from "../src/modules/safety/safety.repository.port";

const require = createRequire(import.meta.url);
const { AppModule } = require("../dist_app/app.module.js");
const { AllExceptionsFilter } = require("../dist_app/common/http-exception.filter.js");
const { SAFETY_REPOSITORY } = require("../dist_app/modules/safety/safety.repository.port.js");
const { BadgeLedgerService: BadgeLedgerServiceCtor } = require(
  "../dist_app/modules/badge-ledger/ledger/badge-ledger.service.js",
);

const SEED_LIFE_ZONE_MAIN = "00000000-0000-0000-0000-000000000101";
const SEED_TUTOR_VERIFIED_ID = "seed-tutor-0003";
const SEED_TUTOR_VERIFIED_COOKIE = "session=dev-tutor-verified";
const SAMPLE_PDF = Buffer.from(
  "%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n",
  "utf8",
);

function extractSessionCookie(setCookieHeader: string | string[] | undefined): string {
  const cookies = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : setCookieHeader
      ? [setCookieHeader]
      : [];
  const match = cookies.find((c) => c.startsWith("session="));
  if (!match) {
    throw new Error(`세션 쿠키를 찾을 수 없습니다: ${JSON.stringify(cookies)}`);
  }
  return match.split(";")[0];
}

describe("V5-INT 전 구간 통합 E2E (AC-I8: 검색→상세→요청서→채팅→결제→학습방→체크인→완료·dry-run 앵커→시즌 배지)", () => {
  let app: INestApplication;
  let moduleRef: TestingModule;
  let safetyRepo: SafetyRepositoryPort;
  let badgeLedgerService: BadgeLedgerService;
  let tempStorageDir: string;
  let fetchSpy: ReturnType<typeof vi.spyOn>;

  const savedEnv = {
    APP_ENV: process.env.APP_ENV,
    AUTH_TEST_BYPASS: process.env.AUTH_TEST_BYPASS,
    PAYMENT_MODE: process.env.PAYMENT_MODE,
    AI_PROVIDER_MODE: process.env.AI_PROVIDER_MODE,
    STORAGE_MODE: process.env.STORAGE_MODE,
    STORAGE_LOCAL_DIR: process.env.STORAGE_LOCAL_DIR,
    COMPLETION_ANCHOR_MODE: process.env.COMPLETION_ANCHOR_MODE,
    COMPLETION_ANCHOR_CHAIN_ID: process.env.COMPLETION_ANCHOR_CHAIN_ID,
  };

  beforeAll(async () => {
    delete process.env.APP_ENV;
    delete process.env.AUTH_TEST_BYPASS;
    process.env.PAYMENT_MODE = "fake";
    process.env.AI_PROVIDER_MODE = "disabled";
    process.env.STORAGE_MODE = "local";
    process.env.COMPLETION_ANCHOR_MODE = "dry-run";
    process.env.COMPLETION_ANCHOR_CHAIN_ID = "84532";

    tempStorageDir = await mkdtemp(path.join(os.tmpdir(), "cmt-v5-int-e2e-"));
    process.env.STORAGE_LOCAL_DIR = tempStorageDir;

    fetchSpy = vi.spyOn(globalThis, "fetch");

    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.listen(0, "127.0.0.1");

    safetyRepo = moduleRef.get<SafetyRepositoryPort>(SAFETY_REPOSITORY, { strict: false });
    badgeLedgerService = moduleRef.get<BadgeLedgerService>(BadgeLedgerServiceCtor, {
      strict: false,
    });
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();

    if (tempStorageDir) {
      await rm(tempStorageDir, { recursive: true, force: true });
    }

    for (const [key, val] of Object.entries(savedEnv)) {
      if (val === undefined) delete process.env[key];
      else process.env[key] = val;
    }
  });

  it("전체 v5.1 핵심 여정: 검색('자구') → 상세(총액) → 요청서(총액) → 채팅(연락처 필터) → 결제 → 학습방(메시지·스레드·파일·검색·서명URL) → 체크인 → 양측 확인(dry-run leaf) → 아카이브 → 시즌 배지 새 명칭", async () => {
    const server = app.getHttpServer();

    // 0) 신규 학습자 가입
    const learnerReg = await request(server)
      .post("/auth/register")
      .send({
        email: "v5-int-learner@example.com",
        password: "Password123!",
        displayName: "허구통합학습자",
        role: "learner",
      })
      .expect(201);
    const learnerCookie = extractSessionCookie(learnerReg.headers["set-cookie"]);

    // 1) 검색: GET /courses?q=자구 -> 자료구조 노출, 비관련 수업 미노출
    const searchRes = await request(server).get("/courses").query({ q: "자구" }).expect(200);
    expect(Array.isArray(searchRes.body.items)).toBe(true);
    const dsCourse = searchRes.body.items.find(
      (c: { id: string; learningGoal: string }) =>
        c.id === "course-seed-cs-1" || c.learningGoal.includes("자료구조"),
    );
    expect(dsCourse).toBeDefined();
    expect(
      searchRes.body.items.some((c: { id: string }) => c.id === "course-seed-econ-1"),
    ).toBe(false);
    const courseId: string = dsCourse.id;

    // 2) 상세: 총액(askingPrice) 확인
    const detailRes = await request(server).get(`/courses/${courseId}`).expect(200);
    expect(detailRes.body.id).toBe(courseId);
    expect(detailRes.body.askingPrice).toBeGreaterThan(0);

    // 3) 학습 요청서: 총 지불 희망 금액(totalBudgetAmount) 단일 필드
    const lrRes = await request(server)
      .post("/learning-requests")
      .set("Cookie", [learnerCookie])
      .send({
        goal: "자료구조 중간고사 이진탐색트리·그래프 정리",
        lifeZoneId: SEED_LIFE_ZONE_MAIN,
        totalBudgetAmount: 50000,
      })
      .expect(201);
    expect(lrRes.body.totalBudgetAmount).toBe(50000);

    // 4) 협의 채팅 생성 + 연락처 필터 422 차단 확인 후 정상 메시지 전송
    const convRes = await request(server)
      .post("/conversations")
      .set("Cookie", [learnerCookie])
      .send({ courseId })
      .expect(201);
    const conversationId: string = convRes.body.id;

    const blockedContactRes = await request(server)
      .post(`/conversations/${conversationId}/messages`)
      .set("Cookie", [learnerCookie])
      .send({ text: "카톡 아이디로 연락해요 010-1234-5678" })
      .expect(422);
    expect(blockedContactRes.body.code).toBe("CONTACT_INFO_BLOCKED");

    await request(server)
      .post(`/conversations/${conversationId}/messages`)
      .set("Cookie", [learnerCookie])
      .send({ text: "트리 순회와 그래프 탐색 위주로 1시간 수업 희망합니다." })
      .expect(201);

    // 5) 제안·양측 동의 (현재 시점이 시작 체크인 창 안에 들도록 시작=now, 종료=+60분)
    const nowMs = Date.now();
    const scheduledStart = new Date(nowMs).toISOString();
    const scheduledEnd = new Date(nowMs + 60 * 60 * 1000).toISOString();

    const propRes = await request(server)
      .post(`/conversations/${conversationId}/proposals`)
      .set("Cookie", [learnerCookie])
      .send({
        scheduledStart,
        scheduledEnd,
        totalMinutes: 60,
        location: "부산대 정문 스터디룸",
        agreedPriceAmount: 45000,
        learningGoal: "자료구조 핵심 문제 풀이",
      })
      .expect(201);
    const proposalId: string = propRes.body.id;

    await request(server)
      .post(`/conversations/${conversationId}/proposals/${proposalId}/agree`)
      .set("Cookie", [SEED_TUTOR_VERIFIED_COOKIE])
      .expect(201);

    // 6) 예약 생성 -> 결제 전 학습방 locked 확인 -> 모의결제 -> confirmed + 학습방 active
    const bookingRes = await request(server)
      .post("/bookings")
      .set("Cookie", [learnerCookie])
      .send({ conversationId, proposalId })
      .expect(201);
    const bookingId: string = bookingRes.body.booking.id;

    const lockedRoomRes = await request(server)
      .get(`/bookings/${bookingId}/room`)
      .set("Cookie", [learnerCookie])
      .expect(200);
    expect(lockedRoomRes.body.state).toBe("locked");
    expect(lockedRoomRes.body.roomId).toBeNull();

    const payRes = await request(server)
      .post(`/bookings/${bookingId}/pay`)
      .set("Cookie", [learnerCookie])
      .set("Idempotency-Key", "v5-int-pay-001")
      .send({ paymentMethod: "card", freelancerNoticeAccepted: true })
      .expect(201);
    expect(payRes.body.booking.status).toBe("confirmed");
    expect(payRes.body.booking.receiptNo).toMatch(/^RCP-/);

    const activeRoomRes = await request(server)
      .get(`/bookings/${bookingId}/room`)
      .set("Cookie", [learnerCookie])
      .expect(200);
    expect(activeRoomRes.body.state).toBe("active");
    const roomId: string = activeRoomRes.body.roomId;
    expect(roomId).toMatch(/^rm_[A-Za-z0-9_-]{20,}$/);

    // 7) 학습방 메시지 · 스레드 답글 · 리액션 · 파일 업로드(local) · 자료함 검색 · 서명 다운로드 URL
    const rootMsgRes = await request(server)
      .post(`/rooms/${roomId}/messages`)
      .set("Cookie", [learnerCookie])
      .send({ text: "오늘 수업에서 다룰 기출 문제 PDF 공유합니다." })
      .expect(201);
    const rootMsgId: string = rootMsgRes.body.id;

    const replyRes = await request(server)
      .post(`/rooms/${roomId}/messages`)
      .set("Cookie", [SEED_TUTOR_VERIFIED_COOKIE])
      .send({
        text: "확인했습니다! 3번 트리 문제부터 같이 풀어봐요.",
        parentMessageId: rootMsgId,
      })
      .expect(201);
    expect(replyRes.body.parentMessageId).toBe(rootMsgId);

    const reactRes = await request(server)
      .post(`/rooms/${roomId}/messages/${rootMsgId}/reactions`)
      .set("Cookie", [SEED_TUTOR_VERIFIED_COOKIE])
      .send({ type: "ack" })
      .expect(201);
    expect(reactRes.body.reactions.ack).toBe(1);

    const uploadRes = await request(server)
      .post(`/rooms/${roomId}/files`)
      .set("Cookie", [learnerCookie])
      .field("note", "자료구조 중간고사 기출 요약")
      .attach("file", SAMPLE_PDF, {
        filename: "ds-midterm.pdf",
        contentType: "application/pdf",
      })
      .expect(201);
    const fileId: string = uploadRes.body.id;
    expect(uploadRes.body.extension).toBe("pdf");
    expect(uploadRes.body.previewKind).toBe("pdf");

    const fileSearchRes = await request(server)
      .get(`/rooms/${roomId}/files`)
      .query({ q: "기출", uploaderRole: "learner" })
      .set("Cookie", [SEED_TUTOR_VERIFIED_COOKIE])
      .expect(200);
    expect(fileSearchRes.body.items).toHaveLength(1);
    expect(fileSearchRes.body.items[0].id).toBe(fileId);

    const dlUrlRes = await request(server)
      .get(`/rooms/${roomId}/files/${fileId}/download-url`)
      .set("Cookie", [SEED_TUTOR_VERIFIED_COOKIE])
      .expect(200);
    expect(dlUrlRes.body.url).toContain(`/rooms/${roomId}/files/${fileId}/download-url`);
    expect(dlUrlRes.body.expiresAt).toBeTruthy();

    const dlBinaryRes = await request(server)
      .get(dlUrlRes.body.url)
      .set("Cookie", [SEED_TUTOR_VERIFIED_COOKIE])
      .expect(200);
    expect(dlBinaryRes.headers["content-type"]).toContain("application/pdf");
    expect(Buffer.from(dlBinaryRes.body).toString("utf8")).toContain("%PDF-1.7");

    // 8) 시작 체크인 -> 최소 경과 미달 409 -> 50분 경과 후 종료 체크인
    const ciStatusBefore = await request(server)
      .get(`/bookings/${bookingId}/check-ins/status`)
      .set("Cookie", [learnerCookie])
      .expect(200);
    const startCode: string = ciStatusBefore.body.start.code;
    expect(startCode).toMatch(/^\d{6}$/);

    await request(server)
      .post(`/bookings/${bookingId}/check-ins`)
      .set("Cookie", [learnerCookie])
      .send({ kind: "start", code: startCode })
      .expect(201);

    // 최소 경과 시간 미달 -> 409 CHECKIN_TOO_EARLY
    const earlyEndRes = await request(server)
      .post(`/bookings/${bookingId}/check-ins`)
      .set("Cookie", [learnerCookie])
      .send({ kind: "end", code: "000000" })
      .expect(409);
    expect(earlyEndRes.body.code).toBe("CHECKIN_TOO_EARLY");

    // 튜터 시작 체크인을 50분 전으로 기록하여 최소 경과 만족 후 종료 체크인 완료
    await safetyRepo.saveCheckIn({
      id: `chk-int-tutor-start-${bookingId}`,
      bookingId,
      kind: "start",
      userId: SEED_TUTOR_VERIFIED_ID,
      role: "tutor",
      checkedInAt: new Date(nowMs - 50 * 60 * 1000).toISOString(),
    });

    const ciStatusElapsed = await request(server)
      .get(`/bookings/${bookingId}/check-ins/status`)
      .set("Cookie", [learnerCookie])
      .expect(200);
    expect(ciStatusElapsed.body.minElapsedSatisfied).toBe(true);
    const endCode: string = ciStatusElapsed.body.end.code;
    expect(endCode).toMatch(/^\d{6}$/);

    await request(server)
      .post(`/bookings/${bookingId}/check-ins`)
      .set("Cookie", [learnerCookie])
      .send({ kind: "end", code: endCode })
      .expect(201);

    await request(server)
      .post(`/bookings/${bookingId}/check-ins`)
      .set("Cookie", [SEED_TUTOR_VERIFIED_COOKIE])
      .send({ kind: "end", code: endCode })
      .expect(201);

    // 9) 양측 '정상 진행했어요'(positive) -> dry-run leaf 생성 (네트워크 0)
    await request(server)
      .post(`/sessions/${bookingId}/completion-confirmations`)
      .set("Cookie", [learnerCookie])
      .send({ decision: "positive" })
      .expect(201);

    await request(server)
      .post(`/sessions/${bookingId}/completion-confirmations`)
      .set("Cookie", [SEED_TUTOR_VERIFIED_COOKIE])
      .send({ decision: "positive" })
      .expect(201);

    const compStatusRes = await request(server)
      .get(`/bookings/${bookingId}/completion-status`)
      .set("Cookie", [learnerCookie])
      .expect(200);
    expect(compStatusRes.body.state).toBe("both_positive");
    expect(compStatusRes.body.anchor).not.toBeNull();
    expect(compStatusRes.body.anchor.mode).toBe("dry-run");
    expect(compStatusRes.body.anchor.leafHash).toMatch(/^0x[0-9a-fA-F]{64}$/);
    expect(compStatusRes.body.anchor.txHash).toBeNull();

    // 10) 명시 완료 전이 -> 학습방 archived (쓰기 409, 다운로드 200 유지)
    await request(server)
      .post(`/bookings/${bookingId}/complete`)
      .set("Cookie", [SEED_TUTOR_VERIFIED_COOKIE])
      .expect(201);

    const archivedRoomRes = await request(server)
      .get(`/bookings/${bookingId}/room`)
      .set("Cookie", [learnerCookie])
      .expect(200);
    expect(archivedRoomRes.body.state).toBe("archived");

    const archivedWriteRes = await request(server)
      .post(`/rooms/${roomId}/messages`)
      .set("Cookie", [learnerCookie])
      .send({ text: "아카이브 후 쓰기 시도" })
      .expect(409);
    expect(archivedWriteRes.body.code).toBe("ROOM_ARCHIVED");

    await request(server)
      .get(`/rooms/${roomId}/files/${fileId}/download-url`)
      .set("Cookie", [learnerCookie])
      .expect(200);

    // 11) 시즌 배지 새 명칭('마스터 · 상위 1%') 조회 확인 (금속명·Web3 용어 0건)
    const activities: SeasonBookingActivity[] = [];
    for (let s = 1; s <= 5; s += 1) {
      activities.push({
        bookingId: `v5-int-top-${s}`,
        tutorId: SEED_TUTOR_VERIFIED_ID,
        learnerId: `v5-int-top-learner-${s}`,
        status: "completed",
        totalMinutes: 60,
        completedAt: `2027-03-0${s}T10:00:00.000Z`,
      });
    }
    for (let i = 1; i <= 31; i += 1) {
      activities.push({
        bookingId: `v5-int-peer-${i}`,
        tutorId: `v5-int-peer-tutor-${i}`,
        learnerId: `v5-int-peer-learner-${i}`,
        status: "completed",
        totalMinutes: 60,
        completedAt: "2027-03-10T10:00:00.000Z",
      });
    }

    await badgeLedgerService.computeAndSaveSnapshot("2027-S1", "v5-int-admin", {
      rehearsal: false,
      activitiesOverride: activities,
    });
    await badgeLedgerService.recordAnchorReceipt("2027-S1", "v5-int-admin", {
      txHash: `0x${"a".repeat(64)}`,
      chainId: 84532,
    });

    const badgeRes = await request(server)
      .get(`/tutors/${SEED_TUTOR_VERIFIED_ID}/season-badges`)
      .expect(200);
    expect(badgeRes.body.items.length).toBeGreaterThanOrEqual(1);
    const topBadge = badgeRes.body.items.find(
      (b: { seasonId: string }) => b.seasonId === "2027-S1",
    );
    expect(topBadge).toBeDefined();
    expect(topBadge.tierCode).toBe("SEASON_TOP_1");
    expect(topBadge.tierName).toBe("마스터");
    expect(topBadge.percentileLabel).toBe("상위 1%");
    expect(topBadge.tierLabel).toBe("마스터 · 상위 1%");
    expect(topBadge.verified).toBe(true);

    const badgeSerialized = JSON.stringify(badgeRes.body);
    for (const forbidden of ["브론즈", "실버", "골드", "플래티넘", "다이아", "NFT", "SBT", "지갑", "가스", "토큰", "블록체인", "온체인"]) {
      expect(badgeSerialized).not.toContain(forbidden);
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

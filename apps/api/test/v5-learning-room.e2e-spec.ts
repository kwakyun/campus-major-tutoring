import "reflect-metadata";
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import type { INestApplication } from "@nestjs/common";
import { Test, type TestingModule } from "@nestjs/testing";
import cookieParser from "cookie-parser";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { BookingRepositoryPort } from "../src/modules/booking/booking.repository.port";
import type { ClassroomService } from "../src/modules/classroom/classroom.service";

const require = createRequire(import.meta.url);
const { AppModule } = require("../dist_app/app.module.js");
const { AllExceptionsFilter } = require("../dist_app/common/http-exception.filter.js");
const { BOOKING_REPOSITORY } = require("../dist_app/modules/booking/booking.repository.port.js");
const { ClassroomService: ClassroomServiceCtor } = require(
  "../dist_app/modules/classroom/classroom.service.js",
);

const SEED_COURSE_ECON = "course-seed-econ-1";
const SEED_COURSE_PYTHON = "course-seed-0-python";
const LEARNER_COOKIE = "session=dev-learner-enrolled";
const LEARNER2_COOKIE = "session=dev-learner-prep";
const TUTOR_COOKIE = "session=dev-tutor";
const TUTOR_CS_COOKIE = "session=dev-tutor-verified";
const OUTSIDER_COOKIE = "session=dev-learner-prep";
const OPERATOR_COOKIE = "session=dev-operator";

const SAMPLE_PDF = Buffer.from("%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n");
const SAMPLE_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

async function createBookingFlow(
  server: unknown,
  opts: {
    courseId: string;
    learnerCookie: string;
    tutorCookie: string;
    startOffsetHours: number;
  },
): Promise<{ bookingId: string; conversationId: string }> {
  const convRes = await request(server as Parameters<typeof request>[0])
    .post("/conversations")
    .set("Cookie", opts.learnerCookie)
    .send({ courseId: opts.courseId })
    .expect((res) => {
      if (res.status !== 200 && res.status !== 201) {
        throw new Error(`unexpected conversation status: ${res.status} ${JSON.stringify(res.body)}`);
      }
    });
  const conversationId = convRes.body.id as string;

  const start = new Date(Date.now() + opts.startOffsetHours * 3600 * 1000);
  const end = new Date(start.getTime() + 60 * 60 * 1000);

  const propRes = await request(server as Parameters<typeof request>[0])
    .post(`/conversations/${conversationId}/proposals`)
    .set("Cookie", opts.learnerCookie)
    .send({
      scheduledStart: start.toISOString(),
      scheduledEnd: end.toISOString(),
      totalMinutes: 60,
      location: "부산대 정문 스터디카페",
      agreedPriceAmount: 30000,
      learningGoal: "자료구조 중간고사 기출 풀이",
    })
    .expect(201);
  const proposalId = propRes.body.id as string;

  await request(server as Parameters<typeof request>[0])
    .post(`/conversations/${conversationId}/proposals/${proposalId}/agree`)
    .set("Cookie", opts.learnerCookie)
    .expect(201);

  await request(server as Parameters<typeof request>[0])
    .post(`/conversations/${conversationId}/proposals/${proposalId}/agree`)
    .set("Cookie", opts.tutorCookie)
    .expect(201);

  const bookingRes = await request(server as Parameters<typeof request>[0])
    .post("/bookings")
    .set("Cookie", opts.learnerCookie)
    .send({ conversationId, proposalId })
    .expect(201);

  return {
    bookingId: bookingRes.body.booking.id as string,
    conversationId,
  };
}

describe("V5-D 슬랙형 1:1 학습방 & 스토리지 E2E (상태 연동 · 메시지 · 자료함 · 가드 · 기록 · 감사 로그)", () => {
  let app: INestApplication;
  let moduleRef: TestingModule;
  let tempStorageDir: string;
  let bookingRepo: BookingRepositoryPort;
  let classroomService: ClassroomService;

  const prevStorageMode = process.env.STORAGE_MODE;
  const prevStorageLocalDir = process.env.STORAGE_LOCAL_DIR;
  const prevMaxFileBytes = process.env.STORAGE_MAX_FILE_BYTES;
  const prevMaxRoomBytes = process.env.STORAGE_MAX_ROOM_BYTES;

  beforeAll(async () => {
    delete process.env.APP_ENV;
    delete process.env.AUTH_TEST_BYPASS;

    tempStorageDir = await mkdtemp(path.join(os.tmpdir(), "cmt-v5-room-e2e-"));
    process.env.STORAGE_MODE = "local";
    process.env.STORAGE_LOCAL_DIR = tempStorageDir;

    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.listen(0, "127.0.0.1");

    bookingRepo = moduleRef.get<BookingRepositoryPort>(BOOKING_REPOSITORY, { strict: false });
    classroomService = moduleRef.get<ClassroomService>(ClassroomServiceCtor, { strict: false });
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
    if (tempStorageDir) {
      await rm(tempStorageDir, { recursive: true, force: true });
    }
    if (prevStorageMode === undefined) delete process.env.STORAGE_MODE;
    else process.env.STORAGE_MODE = prevStorageMode;

    if (prevStorageLocalDir === undefined) delete process.env.STORAGE_LOCAL_DIR;
    else process.env.STORAGE_LOCAL_DIR = prevStorageLocalDir;

    if (prevMaxFileBytes === undefined) delete process.env.STORAGE_MAX_FILE_BYTES;
    else process.env.STORAGE_MAX_FILE_BYTES = prevMaxFileBytes;

    if (prevMaxRoomBytes === undefined) delete process.env.STORAGE_MAX_ROOM_BYTES;
    else process.env.STORAGE_MAX_ROOM_BYTES = prevMaxRoomBytes;
  });

  it("1. 전체 학습방 수명주기: pending_payment(locked) → confirmed(active) → 메시지·스레드·자료함·기록 → completed(archived)", async () => {
    const server = app.getHttpServer();
    const { bookingId } = await createBookingFlow(server, {
      courseId: SEED_COURSE_ECON,
      learnerCookie: LEARNER_COOKIE,
      tutorCookie: TUTOR_COOKIE,
      startOffsetHours: 48,
    });

    // 1) 미인증 401, 타인 403
    await request(server).get(`/bookings/${bookingId}/room`).expect(401);
    const outsiderRes = await request(server)
      .get(`/bookings/${bookingId}/room`)
      .set("Cookie", OUTSIDER_COOKIE)
      .expect(403);
    expect(outsiderRes.body.code).toBe("FORBIDDEN");

    // 2) 결제 전 pending_payment → locked, roomId=null, 첨부 403 ROOM_LOCKED
    const lockedRes = await request(server)
      .get(`/bookings/${bookingId}/room`)
      .set("Cookie", LEARNER_COOKIE)
      .expect(200);
    expect(lockedRes.body.state).toBe("locked");
    expect(lockedRes.body.roomId).toBeNull();

    const lockedUpload = await request(server)
      .post(`/rooms/${bookingId}/files`)
      .set("Cookie", LEARNER_COOKIE)
      .attach("file", SAMPLE_PDF, { filename: "prepay.pdf", contentType: "application/pdf" })
      .expect(403);
    expect(lockedUpload.body.code).toBe("ROOM_LOCKED");

    // 3) 결제 완료 → confirmed → active + 추측 불가 난수 roomId 자동 생성
    await request(server)
      .post(`/bookings/${bookingId}/pay`)
      .set("Cookie", LEARNER_COOKIE)
      .send({ paymentMethod: "card", freelancerNoticeAccepted: true })
      .expect(201);

    const activeRes = await request(server)
      .get(`/bookings/${bookingId}/room`)
      .set("Cookie", LEARNER_COOKIE)
      .expect(200);
    expect(activeRes.body.state).toBe("active");
    const roomId = activeRes.body.roomId as string;
    expect(roomId).toMatch(/^rm_[A-Za-z0-9_-]{20,}$/);
    expect(roomId).not.toContain(bookingId);

    // 타인 방 접근 403
    await request(server)
      .get(`/rooms/${roomId}/messages`)
      .set("Cookie", OUTSIDER_COOKIE)
      .expect(403);

    // 4) 메시지 작성 + 연락처 필터 422 + 1단계 스레드 + ack 토글 + 소프트 삭제 tombstone
    const contactBlocked = await request(server)
      .post(`/rooms/${roomId}/messages`)
      .set("Cookie", LEARNER_COOKIE)
      .send({ text: "제 번호 010-1234-5678로 연락 주세요" })
      .expect(422);
    expect(contactBlocked.body.code).toBe("CONTACT_INFO_BLOCKED");

    const msg1Res = await request(server)
      .post(`/rooms/${roomId}/messages`)
      .set("Cookie", TUTOR_COOKIE)
      .send({ text: "오늘 1주차 연결 리스트 예제부터 시작할게요." })
      .expect(201);
    const msg1Id = msg1Res.body.id as string;

    // 1단계 스레드 답글
    const reply1Res = await request(server)
      .post(`/rooms/${roomId}/messages`)
      .set("Cookie", LEARNER_COOKIE)
      .send({ text: "네! 시간 복잡도도 같이 질문드려요.", parentMessageId: msg1Id })
      .expect(201);
    const reply1Id = reply1Res.body.id as string;

    // 2단계 스레드 답글 거부
    await request(server)
      .post(`/rooms/${roomId}/messages`)
      .set("Cookie", TUTOR_COOKIE)
      .send({ text: "중첩 답글 시도", parentMessageId: reply1Id })
      .expect(400);

    // ack 리액션 토글 (on -> off)
    const ackOn = await request(server)
      .post(`/rooms/${roomId}/messages/${msg1Id}/reactions`)
      .set("Cookie", LEARNER_COOKIE)
      .send({ type: "ack" })
      .expect(201);
    expect(ackOn.body.reactions).toEqual({ ack: 1, reactedByMe: true });

    const ackOff = await request(server)
      .post(`/rooms/${roomId}/messages/${msg1Id}/reactions`)
      .set("Cookie", LEARNER_COOKIE)
      .send({ type: "ack" })
      .expect(201);
    expect(ackOff.body.reactions).toEqual({ ack: 0, reactedByMe: false });

    // 타인 메시지 삭제 403, 본인 삭제 tombstone + 감사 로그 원문 보존
    await request(server)
      .delete(`/rooms/${roomId}/messages/${msg1Id}`)
      .set("Cookie", LEARNER_COOKIE)
      .expect(403);

    const toDeleteRes = await request(server)
      .post(`/rooms/${roomId}/messages`)
      .set("Cookie", LEARNER_COOKIE)
      .send({ text: "삭제될 원본 메시지 내용" })
      .expect(201);
    const deletedMsg = await request(server)
      .delete(`/rooms/${roomId}/messages/${toDeleteRes.body.id}`)
      .set("Cookie", LEARNER_COOKIE)
      .expect(200);
    expect(deletedMsg.body.deleted).toBe(true);
    expect(deletedMsg.body.text).toBe("삭제된 메시지입니다.");

    const auditLogsAfterDelete = await classroomService.listAccessLogsForBooking(bookingId);
    const deleteAudit = auditLogsAfterDelete.find((l) => l.action === "message_deleted_audit");
    expect(deleteAudit?.metadata.originalText).toBe("삭제될 원본 메시지 내용");

    // 5) 파일 업로드 가드 + 검색 + 서명 URL 발급·로컬 다운로드 + 삭제 권한
    const badExt = await request(server)
      .post(`/rooms/${roomId}/files`)
      .set("Cookie", TUTOR_COOKIE)
      .attach("file", Buffer.from("MZ\x90\x00"), {
        filename: "virus.exe",
        contentType: "application/octet-stream",
      })
      .expect(415);
    expect(badExt.body.code).toBe("UNSUPPORTED_FILE_TYPE");

    const mismatch = await request(server)
      .post(`/rooms/${roomId}/files`)
      .set("Cookie", TUTOR_COOKIE)
      .attach("file", SAMPLE_PNG, { filename: "fake.pdf", contentType: "application/pdf" })
      .expect(415);
    expect(mismatch.body.code).toBe("FILE_TYPE_MISMATCH");

    const badNote = await request(server)
      .post(`/rooms/${roomId}/files`)
      .set("Cookie", TUTOR_COOKIE)
      .field("note", "카톡: mykakao123 으로 연락")
      .attach("file", SAMPLE_PDF, { filename: "midterm.pdf", contentType: "application/pdf" })
      .expect(422);
    expect(badNote.body.code).toBe("CONTACT_INFO_BLOCKED");

    const pdfUpload = await request(server)
      .post(`/rooms/${roomId}/files`)
      .set("Cookie", TUTOR_COOKIE)
      .field("note", "중간고사 핵심 요약")
      .attach("file", SAMPLE_PDF, { filename: "midterm.pdf", contentType: "application/pdf" })
      .expect(201);
    const pdfFileId = pdfUpload.body.id as string;
    expect(pdfUpload.body.previewKind).toBe("pdf");
    expect(pdfUpload.body.extension).toBe("pdf");

    const pngUpload = await request(server)
      .post(`/rooms/${roomId}/files`)
      .set("Cookie", LEARNER_COOKIE)
      .attach("file", SAMPLE_PNG, { filename: "question.png", contentType: "image/png" })
      .expect(201);
    const pngFileId = pngUpload.body.id as string;
    expect(pngUpload.body.previewKind).toBe("image");

    const searchedFiles = await request(server)
      .get(`/rooms/${roomId}/files?q=midterm&uploaderRole=tutor`)
      .set("Cookie", LEARNER_COOKIE)
      .expect(200);
    expect(searchedFiles.body.items).toHaveLength(1);
    expect(searchedFiles.body.items[0].id).toBe(pdfFileId);

    // 서명 다운로드 URL 발급 + 로컬 서명 다운로드 스트리밍
    const signedRes = await request(server)
      .get(`/rooms/${roomId}/files/${pdfFileId}/download-url`)
      .set("Cookie", LEARNER_COOKIE)
      .expect(200);
    expect(signedRes.body.url).toContain("sig=");
    expect(Date.parse(signedRes.body.expiresAt)).toBeGreaterThan(Date.now());

    const downloadStream = await request(server)
      .get(signedRes.body.url)
      .set("Cookie", LEARNER_COOKIE)
      .buffer(true)
      .expect(200);
    expect(Buffer.from(downloadStream.body).equals(SAMPLE_PDF)).toBe(true);

    // 비업로더 파일 삭제 403, 업로더 삭제 200
    await request(server)
      .delete(`/rooms/${roomId}/files/${pngFileId}`)
      .set("Cookie", TUTOR_COOKIE)
      .expect(403);
    await request(server)
      .delete(`/rooms/${roomId}/files/${pngFileId}`)
      .set("Cookie", LEARNER_COOKIE)
      .expect(200);

    // 6) 용량 가드 (env 임시 축소로 413 FILE_TOO_LARGE & ROOM_STORAGE_QUOTA_EXCEEDED 검증)
    process.env.STORAGE_MAX_FILE_BYTES = "1024";
    const bigText = Buffer.alloc(1500, 0x61); // 1500 bytes > 1024
    const tooLargeRes = await request(server)
      .post(`/rooms/${roomId}/files`)
      .set("Cookie", TUTOR_COOKIE)
      .attach("file", bigText, { filename: "big.txt", contentType: "text/plain" })
      .expect(413);
    expect(tooLargeRes.body.code).toBe("FILE_TOO_LARGE");

    process.env.STORAGE_MAX_FILE_BYTES = "2048";
    process.env.STORAGE_MAX_ROOM_BYTES = "1024";
    const quotaRes = await request(server)
      .post(`/rooms/${roomId}/files`)
      .set("Cookie", TUTOR_COOKIE)
      .attach("file", Buffer.alloc(1024, 0x61), { filename: "quota.txt", contentType: "text/plain" })
      .expect(413);
    expect(quotaRes.body.code).toBe("ROOM_STORAGE_QUOTA_EXCEEDED");

    delete process.env.STORAGE_MAX_FILE_BYTES;
    delete process.env.STORAGE_MAX_ROOM_BYTES;

    // 7) 체크리스트 & Pin (최대 5개)
    const checklistRes = await request(server)
      .put(`/rooms/${roomId}/records/checklist`)
      .set("Cookie", TUTOR_COOKIE)
      .send({
        items: [
          { label: "1주차 연결 리스트", done: true },
          { label: "2주차 스택·큐", done: false },
        ],
      })
      .expect(200);
    expect(checklistRes.body.checklist).toHaveLength(2);
    expect(checklistRes.body.checklist[0].done).toBe(true);

    // 메시지 5개 추가 후 5개 고정 + 6번째 409
    const extraMsgIds: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      const m = await request(server)
        .post(`/rooms/${roomId}/messages`)
        .set("Cookie", TUTOR_COOKIE)
        .send({ text: `고정 테스트 메시지 #${i + 1}` })
        .expect(201);
      extraMsgIds.push(m.body.id as string);
    }

    const pin1 = await request(server)
      .post(`/rooms/${roomId}/records/pins`)
      .set("Cookie", TUTOR_COOKIE)
      .send({ targetType: "file", targetId: pdfFileId })
      .expect(201);

    for (let i = 0; i < 4; i += 1) {
      await request(server)
        .post(`/rooms/${roomId}/records/pins`)
        .set("Cookie", TUTOR_COOKIE)
        .send({ targetType: "message", targetId: extraMsgIds[i] })
        .expect(201);
    }

    const sixthPin = await request(server)
      .post(`/rooms/${roomId}/records/pins`)
      .set("Cookie", TUTOR_COOKIE)
      .send({ targetType: "message", targetId: extraMsgIds[4] })
      .expect(409);
    expect(sixthPin.body.code).toBe("CONDITION_NOT_MET");

    await request(server)
      .delete(`/rooms/${roomId}/records/pins/${pin1.body.id}`)
      .set("Cookie", TUTOR_COOKIE)
      .expect(200);

    // 8) 수업 완료 → completed → archived (쓰기 409 ROOM_ARCHIVED, 다운로드 200)
    await request(server)
      .post(`/bookings/${bookingId}/complete`)
      .set("Cookie", LEARNER_COOKIE)
      .expect(201);

    const archivedRoom = await request(server)
      .get(`/bookings/${bookingId}/room`)
      .set("Cookie", LEARNER_COOKIE)
      .expect(200);
    expect(archivedRoom.body.state).toBe("archived");

    const archivedMsgWrite = await request(server)
      .post(`/rooms/${roomId}/messages`)
      .set("Cookie", LEARNER_COOKIE)
      .send({ text: "완료 후 작성 시도" })
      .expect(409);
    expect(archivedMsgWrite.body.code).toBe("ROOM_ARCHIVED");

    const archivedFileWrite = await request(server)
      .post(`/rooms/${roomId}/files`)
      .set("Cookie", TUTOR_COOKIE)
      .attach("file", SAMPLE_PDF, { filename: "after.pdf", contentType: "application/pdf" })
      .expect(409);
    expect(archivedFileWrite.body.code).toBe("ROOM_ARCHIVED");

    // 아카이브에서도 다운로드는 200 허용
    await request(server)
      .get(`/rooms/${roomId}/files/${pdfFileId}/download-url`)
      .set("Cookie", LEARNER_COOKIE)
      .expect(200);
  });

  it("2. disputed(frozen) 스냅샷 동결 + canceled 운영자 전용 열람 + 운영자 감사 로그", async () => {
    const server = app.getHttpServer();
    const { bookingId: disputedBookingId } = await createBookingFlow(server, {
      courseId: SEED_COURSE_PYTHON,
      learnerCookie: LEARNER_COOKIE,
      tutorCookie: TUTOR_CS_COOKIE,
      startOffsetHours: 72,
    });

    await request(server)
      .post(`/bookings/${disputedBookingId}/pay`)
      .set("Cookie", LEARNER_COOKIE)
      .send({ paymentMethod: "card", freelancerNoticeAccepted: true })
      .expect(201);

    const activeView = await request(server)
      .get(`/bookings/${disputedBookingId}/room`)
      .set("Cookie", LEARNER_COOKIE)
      .expect(200);
    const frozenRoomId = activeView.body.roomId as string;

    const uploaded = await request(server)
      .post(`/rooms/${frozenRoomId}/files`)
      .set("Cookie", TUTOR_CS_COOKIE)
      .attach("file", SAMPLE_PDF, { filename: "evidence.pdf", contentType: "application/pdf" })
      .expect(201);

    // 예약을 disputed 상태로 전환
    const record = await bookingRepo.findById(disputedBookingId);
    expect(record).toBeDefined();
    if (record) {
      record.status = "disputed";
      await bookingRepo.save(record);
    }

    const frozenView = await request(server)
      .get(`/bookings/${disputedBookingId}/room`)
      .set("Cookie", LEARNER_COOKIE)
      .expect(200);
    expect(frozenView.body.state).toBe("frozen");

    const frozenWrite = await request(server)
      .post(`/rooms/${frozenRoomId}/messages`)
      .set("Cookie", LEARNER_COOKIE)
      .send({ text: "동결 상태 메시지 시도" })
      .expect(409);
    expect(frozenWrite.body.code).toBe("ROOM_FROZEN");

    // 동결 상태에서도 다운로드는 200
    await request(server)
      .get(`/rooms/${frozenRoomId}/files/${uploaded.body.id}/download-url`)
      .set("Cookie", LEARNER_COOKIE)
      .expect(200);

    // 운영자 열람 및 감사 로그 기록 확인
    const opView = await request(server)
      .get(`/bookings/${disputedBookingId}/room`)
      .set("Cookie", OPERATOR_COOKIE)
      .expect(200);
    expect(opView.body.state).toBe("frozen");

    const opLogs = await classroomService.listAccessLogsForBooking(disputedBookingId);
    expect(opLogs.some((l) => l.action === "operator_view")).toBe(true);

    // canceled 예약: 참여자 403, 운영자만 열람 200
    const { bookingId: canceledBookingId } = await createBookingFlow(server, {
      courseId: SEED_COURSE_PYTHON,
      learnerCookie: LEARNER2_COOKIE,
      tutorCookie: TUTOR_CS_COOKIE,
      startOffsetHours: 96,
    });
    await request(server)
      .post(`/bookings/${canceledBookingId}/cancel`)
      .set("Cookie", LEARNER2_COOKIE)
      .send({ reason: "일정 변경" })
      .expect(201);

    await request(server)
      .get(`/bookings/${canceledBookingId}/room`)
      .set("Cookie", LEARNER2_COOKIE)
      .expect(403);

    const opCanceled = await request(server)
      .get(`/bookings/${canceledBookingId}/room`)
      .set("Cookie", OPERATOR_COOKIE)
      .expect(200);
    expect(opCanceled.body.state).toBe("archived");
  });

  it("3. 부팅 거부: staging/production + STORAGE_MODE=local 및 R2 키 누락 시 StorageModule 부팅 차단", async () => {
    const { StorageModule } = require("../dist_app/common/storage/storage.module.js");
    const savedAppEnv = process.env.APP_ENV;
    const savedMode = process.env.STORAGE_MODE;

    try {
      process.env.APP_ENV = "production";
      process.env.STORAGE_MODE = "local";
      await expect(
        Test.createTestingModule({ imports: [StorageModule] }).compile(),
      ).rejects.toThrow(/STORAGE_MODE=local is forbidden/i);

      process.env.APP_ENV = "staging";
      process.env.STORAGE_MODE = "local";
      await expect(
        Test.createTestingModule({ imports: [StorageModule] }).compile(),
      ).rejects.toThrow(/STORAGE_MODE=local is forbidden/i);

      process.env.APP_ENV = "local";
      process.env.STORAGE_MODE = "r2";
      await expect(
        Test.createTestingModule({ imports: [StorageModule] }).compile(),
      ).rejects.toThrow(/Missing env:/i);
    } finally {
      if (savedAppEnv === undefined) delete process.env.APP_ENV;
      else process.env.APP_ENV = savedAppEnv;
      if (savedMode === undefined) delete process.env.STORAGE_MODE;
      else process.env.STORAGE_MODE = savedMode;
    }
  });
});

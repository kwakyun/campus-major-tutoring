import { Inject, Injectable } from "@nestjs/common";
import { randomBytes, randomUUID } from "node:crypto";
import { assertNoContactInfo } from "../../common/contact-filter/contact-filter";
import { DomainError } from "../../common/errors";
import { getPolicyParams } from "../../common/policy/policy-params";
import type {
  ChecklistItem,
  LearningRoomState,
  LearningRoomView,
  ParticipantRole,
  RoomFile,
  RoomMessage,
  RoomPin,
  RoomPinTargetType,
  RoomRecordsView,
} from "../../common/ports/checkin.types";
import { OBJECT_STORAGE, type ObjectStoragePort } from "../../common/ports/object-storage.port";
import { LocalObjectStorageAdapter } from "../../common/storage/local-object-storage.adapter";
import type { SessionUser } from "../auth/session-user";
import { BookingService } from "../booking/booking.service";
import type { BookingRecord, BookingStatus } from "../booking/booking.types";
import { CourseService } from "../course/course.service";
import { CLASSROOM_REPOSITORY, type ClassroomRepositoryPort } from "./classroom.repository.port";
import {
  type ChecklistUpdateItemInput,
  DELETED_MESSAGE_TOMBSTONE,
  type LearningRoomRecord,
  type ListRoomFilesQuery,
  type ListRoomMessagesQuery,
  MAX_ROOM_PINS,
  type RoomAccessAction,
  type StoredRoomFile,
  type StoredRoomMessage,
} from "./classroom.types";
import { validateUploadedFile } from "./file-guard";

interface ResolvedRoomContext {
  room: LearningRoomRecord;
  booking: BookingRecord;
  state: LearningRoomState;
  actorRole: ParticipantRole | "operator";
  isOperator: boolean;
}

function deriveRoomState(bookingStatus: BookingStatus): LearningRoomState {
  switch (bookingStatus) {
    case "pending_payment":
      return "locked";
    case "confirmed":
      return "active";
    case "completed":
      return "archived";
    case "disputed":
      return "frozen";
    case "canceled":
    default:
      return "archived";
  }
}

function generateUnpredictableRoomId(): string {
  // 144-bit URL-safe 난수 ID (추측 불가)
  return `rm_${randomBytes(18).toString("base64url")}`;
}

function toPublicFile(file: StoredRoomFile): RoomFile {
  return {
    id: file.id,
    roomId: file.roomId,
    name: file.name,
    extension: file.extension,
    sizeBytes: file.sizeBytes,
    mimeType: file.mimeType,
    uploaderRole: file.uploaderRole,
    uploaderUserId: file.uploaderUserId,
    uploadedAt: file.uploadedAt,
    note: file.note,
    messageId: file.messageId,
    previewKind: file.previewKind,
  };
}

@Injectable()
export class ClassroomService {
  constructor(
    @Inject(CLASSROOM_REPOSITORY) private readonly repo: ClassroomRepositoryPort,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStoragePort,
    private readonly bookingService: BookingService,
    private readonly courseService: CourseService,
  ) {}

  private isOperator(user: SessionUser): boolean {
    return user.roles.includes("operator");
  }

  private async loadBookingWithAccess(
    bookingId: string,
    user: SessionUser,
  ): Promise<{ booking: BookingRecord; actorRole: ParticipantRole | "operator"; isOperator: boolean }> {
    const isOp = this.isOperator(user);
    let booking: BookingRecord;

    if (isOp) {
      const found = await this.bookingService.getBookingForReview(bookingId);
      if (!found) {
        throw new DomainError("NOT_FOUND", "예약을 찾을 수 없습니다.");
      }
      booking = found;
    } else {
      booking = await this.bookingService.requireParticipant(bookingId, user.userId);
    }

    if (booking.status === "canceled" && !isOp) {
      throw new DomainError("FORBIDDEN", "취소된 예약의 학습방은 운영자만 열람할 수 있습니다.");
    }

    const actorRole: ParticipantRole | "operator" =
      booking.learnerId === user.userId
        ? "learner"
        : booking.tutorId === user.userId
          ? "tutor"
          : "operator";

    return { booking, actorRole, isOperator: isOp && actorRole === "operator" };
  }

  private async ensureRoomForBooking(booking: BookingRecord): Promise<LearningRoomRecord | null> {
    if (booking.status === "pending_payment") {
      return null;
    }

    let room = await this.repo.findRoomByBookingId(booking.id);
    const now = new Date().toISOString();

    if (!room) {
      const openedAt = booking.paidAt ?? booking.createdAt ?? now;
      const archivedAt =
        booking.status === "completed"
          ? booking.completedAt ?? now
          : booking.status === "canceled"
            ? booking.canceledAt ?? now
            : null;

      room = await this.repo.createRoom({
        id: generateUnpredictableRoomId(),
        bookingId: booking.id,
        openedAt,
        archivedAt,
        createdAt: now,
        updatedAt: now,
      });

      // 수업 커리큘럼 단원이 있으면 초기 체크리스트를 자동 시드한다.
      const existingChecklist = await this.repo.listChecklist(room.id);
      if (existingChecklist.length === 0) {
        const course = await this.courseService.findById(booking.courseId);
        if (course && Array.isArray(course.unitBreakdown) && course.unitBreakdown.length > 0) {
          const seeded: ChecklistItem[] = course.unitBreakdown.map((unit, idx) => ({
            id: `chk-${randomUUID().slice(0, 8)}`,
            label: `${idx + 1}단원 · ${unit.title}`,
            done: false,
            updatedAt: now,
          }));
          await this.repo.replaceChecklist(room.id, seeded);
        }
      }
    } else if (
      (booking.status === "completed" || booking.status === "canceled") &&
      !room.archivedAt
    ) {
      const archivedAt =
        booking.status === "completed"
          ? booking.completedAt ?? now
          : booking.canceledAt ?? now;
      room = (await this.repo.markRoomArchived(room.id, archivedAt)) ?? room;
    }

    return room;
  }

  private async resolveRoomContext(roomId: string, user: SessionUser): Promise<ResolvedRoomContext> {
    const room = await this.repo.findRoomById(roomId);
    if (!room) {
      // 결제 전(pending_payment) 예약 ID로 직접 첨부·작성을 시도한 경우 ROOM_LOCKED(403) 반환
      const maybeBooking = await this.bookingService.getBookingForReview(roomId);
      if (maybeBooking) {
        const isOp = this.isOperator(user);
        const isParticipant =
          maybeBooking.learnerId === user.userId || maybeBooking.tutorId === user.userId;
        if (!isParticipant && !isOp) {
          throw new DomainError("FORBIDDEN", "본인이 참여한 학습방만 접근할 수 있습니다.");
        }
        if (maybeBooking.status === "pending_payment") {
          throw new DomainError("ROOM_LOCKED", "결제 완료 전에는 학습방 기능을 이용할 수 없습니다.");
        }
      }
      throw new DomainError("NOT_FOUND", "학습방을 찾을 수 없습니다.");
    }

    const { booking, actorRole, isOperator } = await this.loadBookingWithAccess(room.bookingId, user);
    const state = deriveRoomState(booking.status);

    if (state === "locked") {
      throw new DomainError("ROOM_LOCKED", "결제 완료 전에는 학습방 기능을 이용할 수 없습니다.");
    }

    let syncedRoom = room;
    if ((booking.status === "completed" || booking.status === "canceled") && !room.archivedAt) {
      const archivedAt =
        booking.status === "completed"
          ? booking.completedAt ?? new Date().toISOString()
          : booking.canceledAt ?? new Date().toISOString();
      syncedRoom = (await this.repo.markRoomArchived(room.id, archivedAt)) ?? room;
    }

    return {
      room: syncedRoom,
      booking,
      state,
      actorRole,
      isOperator,
    };
  }

  private assertWritable(ctx: ResolvedRoomContext): ParticipantRole {
    if (ctx.state === "locked") {
      throw new DomainError("ROOM_LOCKED", "결제 완료 전에는 작성하거나 첨부할 수 없습니다.");
    }
    if (ctx.state === "archived") {
      throw new DomainError(
        "ROOM_ARCHIVED",
        "읽기 전용 아카이브 상태의 학습방에서는 작성·수정·삭제할 수 없습니다.",
      );
    }
    if (ctx.state === "frozen") {
      throw new DomainError(
        "ROOM_FROZEN",
        "분쟁 스냅샷 동결 상태의 학습방에서는 작성·수정·삭제할 수 없습니다.",
      );
    }
    if (ctx.actorRole === "operator") {
      throw new DomainError("FORBIDDEN", "운영자는 학습방을 열람만 할 수 있습니다.");
    }
    return ctx.actorRole;
  }

  private async logAudit(
    bookingId: string,
    roomId: string | null,
    user: SessionUser,
    actorRole: string,
    action: RoomAccessAction,
    metadata: Record<string, unknown> = {},
  ): Promise<void> {
    await this.repo.recordAccessLog({
      id: `rlog-${randomUUID()}`,
      roomId,
      bookingId,
      actorUserId: user.userId,
      actorRole,
      action,
      metadata,
      createdAt: new Date().toISOString(),
    });
  }

  private async hydrateMessages(
    roomId: string,
    stored: StoredRoomMessage[],
    viewerUserId: string,
  ): Promise<RoomMessage[]> {
    if (stored.length === 0) return [];

    const messageIds = stored.map((m) => m.id);
    const allAttachmentIds = Array.from(
      new Set(stored.flatMap((m) => m.attachmentFileIds)),
    );

    const [replyStats, reactionsMap, attachedFiles] = await Promise.all([
      this.repo.getReplyStats(roomId, messageIds),
      this.repo.getReactionsForMessages(roomId, messageIds, viewerUserId),
      this.repo.findFilesByIds(roomId, allAttachmentIds),
    ]);

    const filesById = new Map(attachedFiles.map((f) => [f.id, toPublicFile(f)]));

    return stored.map((m) => {
      const stats = replyStats.get(m.id) ?? { replyCount: 0, lastReplyAt: null };
      const reactions = reactionsMap.get(m.id) ?? { ack: 0, reactedByMe: false };
      const attachments = m.attachmentFileIds
        .map((fid) => filesById.get(fid))
        .filter((f): f is RoomFile => Boolean(f));

      return {
        id: m.id,
        roomId: m.roomId,
        parentMessageId: m.parentMessageId,
        replyCount: stats.replyCount,
        lastReplyAt: stats.lastReplyAt,
        authorRole: m.authorRole,
        authorUserId: m.authorUserId,
        text: m.deleted ? DELETED_MESSAGE_TOMBSTONE : m.text,
        deleted: m.deleted,
        attachments,
        reactions,
        createdAt: m.createdAt,
      };
    });
  }

  // =========================================================================
  // 1. GET /bookings/{id}/room
  // =========================================================================
  async getBookingRoom(bookingId: string, user: SessionUser): Promise<LearningRoomView> {
    const { booking, actorRole, isOperator } = await this.loadBookingWithAccess(bookingId, user);
    const state = deriveRoomState(booking.status);
    const policy = getPolicyParams(process.env);
    const course = await this.courseService.findById(booking.courseId);
    const courseTitle =
      course?.customTopic?.trim() ||
      course?.learningGoal?.trim() ||
      booking.learningGoal ||
      "1:1 전공 학습방";

    const room = await this.ensureRoomForBooking(booking);
    const usageBytes = room ? await this.repo.getRoomUsageBytes(room.id) : 0;

    if (isOperator) {
      await this.logAudit(booking.id, room?.id ?? null, user, actorRole, "operator_view", {
        endpoint: "GET /bookings/:id/room",
        bookingStatus: booking.status,
      });
    }

    return {
      bookingId: booking.id,
      roomId: room?.id ?? null,
      state,
      bookingStatus: booking.status,
      courseId: booking.courseId,
      courseTitle,
      scheduledStart: booking.scheduledStart,
      scheduledEnd: booking.scheduledEnd,
      location: booking.location,
      totalAmount: booking.agreedPriceAmount,
      totalMinutes: booking.totalMinutes,
      usageBytes,
      maxRoomBytes: policy.storageMaxRoomBytes,
      maxFileBytes: policy.storageMaxFileBytes,
      openedAt: room?.openedAt ?? null,
      archivedAt: room?.archivedAt ?? null,
    };
  }

  // =========================================================================
  // 2. GET /rooms/{roomId}/messages
  // =========================================================================
  async listMessages(
    roomId: string,
    user: SessionUser,
    query: ListRoomMessagesQuery,
  ): Promise<{ items: RoomMessage[]; nextCursor: string | null }> {
    const ctx = await this.resolveRoomContext(roomId, user);
    if (ctx.isOperator) {
      await this.logAudit(ctx.booking.id, ctx.room.id, user, ctx.actorRole, "operator_view", {
        endpoint: "GET /rooms/:roomId/messages",
      });
    }

    const { items: rawItems, nextCursor } = await this.repo.listMessages(ctx.room.id, query);
    const items = await this.hydrateMessages(ctx.room.id, rawItems, user.userId);
    return { items, nextCursor };
  }

  // =========================================================================
  // 3. POST /rooms/{roomId}/messages
  // =========================================================================
  async createMessage(
    roomId: string,
    user: SessionUser,
    body: { text?: string; parentMessageId?: string; attachmentFileIds?: string[] },
  ): Promise<RoomMessage> {
    const ctx = await this.resolveRoomContext(roomId, user);
    const authorRole = this.assertWritable(ctx);

    const text = typeof body?.text === "string" ? body.text.trim() : "";
    if (text.length < 1 || text.length > 4000) {
      throw new DomainError(
        "VALIDATION_ERROR",
        "메시지는 1자 이상 4,000자 이하로 입력해주세요.",
      );
    }

    assertNoContactInfo(text);

    let parentMessageId: string | null = null;
    if (body.parentMessageId && body.parentMessageId.trim()) {
      const parent = await this.repo.findMessageById(ctx.room.id, body.parentMessageId.trim());
      if (!parent) {
        throw new DomainError("NOT_FOUND", "답글 대상 메시지를 찾을 수 없습니다.");
      }
      if (parent.parentMessageId !== null) {
        throw new DomainError(
          "VALIDATION_ERROR",
          "스레드 답글은 1단계 깊이로만 작성할 수 있습니다.",
        );
      }
      parentMessageId = parent.id;
    }

    const attachmentFileIds = Array.isArray(body.attachmentFileIds)
      ? Array.from(new Set(body.attachmentFileIds.map((id) => String(id).trim()).filter(Boolean)))
      : [];

    if (attachmentFileIds.length > 0) {
      const files = await this.repo.findFilesByIds(ctx.room.id, attachmentFileIds);
      if (files.length !== attachmentFileIds.length) {
        throw new DomainError("NOT_FOUND", "첨부할 파일 중 일부를 찾을 수 없습니다.");
      }
    }

    const now = new Date().toISOString();
    const messageId = `rmsg-${randomUUID()}`;
    const created = await this.repo.createMessage({
      id: messageId,
      roomId: ctx.room.id,
      parentMessageId,
      authorRole,
      authorUserId: user.userId,
      text,
      originalText: text,
      deleted: false,
      deletedAt: null,
      deletedBy: null,
      attachmentFileIds,
      createdAt: now,
    });

    if (attachmentFileIds.length > 0) {
      await this.repo.attachFilesToMessage(ctx.room.id, attachmentFileIds, created.id);
    }

    const [hydrated] = await this.hydrateMessages(ctx.room.id, [created], user.userId);
    return hydrated;
  }

  // =========================================================================
  // 4. DELETE /rooms/{roomId}/messages/{messageId}
  // =========================================================================
  async deleteMessage(
    roomId: string,
    messageId: string,
    user: SessionUser,
  ): Promise<RoomMessage> {
    const ctx = await this.resolveRoomContext(roomId, user);
    const actorRole = this.assertWritable(ctx);

    const target = await this.repo.findMessageById(ctx.room.id, messageId);
    if (!target) {
      throw new DomainError("NOT_FOUND", "메시지를 찾을 수 없습니다.");
    }
    if (target.authorUserId !== user.userId) {
      throw new DomainError("FORBIDDEN", "본인이 작성한 메시지만 삭제할 수 있습니다.");
    }

    const now = new Date().toISOString();
    const updated = await this.repo.softDeleteMessage(
      ctx.room.id,
      target.id,
      DELETED_MESSAGE_TOMBSTONE,
      user.userId,
      now,
    );

    await this.repo.deletePinsByTarget(ctx.room.id, "message", target.id);

    // 운영자 분쟁 감사 로그에 원문 보존
    await this.logAudit(ctx.booking.id, ctx.room.id, user, actorRole, "message_deleted_audit", {
      messageId: target.id,
      originalText: target.originalText,
      deletedAt: now,
    });

    const [hydrated] = await this.hydrateMessages(ctx.room.id, [updated ?? target], user.userId);
    return hydrated;
  }

  // =========================================================================
  // 5. POST /rooms/{roomId}/messages/{messageId}/reactions
  // =========================================================================
  async toggleMessageReaction(
    roomId: string,
    messageId: string,
    user: SessionUser,
    body: { type?: string },
  ): Promise<RoomMessage> {
    const ctx = await this.resolveRoomContext(roomId, user);
    this.assertWritable(ctx);

    if (body?.type !== "ack") {
      throw new DomainError("VALIDATION_ERROR", "지원하는 리액션 유형은 'ack'뿐입니다.");
    }

    const target = await this.repo.findMessageById(ctx.room.id, messageId);
    if (!target) {
      throw new DomainError("NOT_FOUND", "메시지를 찾을 수 없습니다.");
    }

    await this.repo.toggleReaction(ctx.room.id, target.id, user.userId, "ack");
    const [hydrated] = await this.hydrateMessages(ctx.room.id, [target], user.userId);
    return hydrated;
  }

  // =========================================================================
  // 6. GET /rooms/{roomId}/files
  // =========================================================================
  async listFiles(
    roomId: string,
    user: SessionUser,
    query: ListRoomFilesQuery,
  ): Promise<{ items: RoomFile[]; nextCursor: string | null }> {
    const ctx = await this.resolveRoomContext(roomId, user);
    if (ctx.isOperator) {
      await this.logAudit(ctx.booking.id, ctx.room.id, user, ctx.actorRole, "operator_view", {
        endpoint: "GET /rooms/:roomId/files",
      });
    }

    const res = await this.repo.listFiles(ctx.room.id, query);
    return {
      items: res.items.map(toPublicFile),
      nextCursor: res.nextCursor,
    };
  }

  // =========================================================================
  // 7. POST /rooms/{roomId}/files
  // =========================================================================
  async assertRoomCanUpload(roomId: string, user: SessionUser): Promise<void> {
    const ctx = await this.resolveRoomContext(roomId, user);
    this.assertWritable(ctx);
  }

  async uploadFile(
    roomId: string,
    user: SessionUser,
    input: {
      filename: string;
      mimeType: string;
      buffer: Buffer;
      note?: string;
      messageId?: string;
    },
  ): Promise<RoomFile> {
    const ctx = await this.resolveRoomContext(roomId, user);
    const uploaderRole = this.assertWritable(ctx);
    const policy = getPolicyParams(process.env);

    const trimmedNote = input.note?.trim() ? input.note.trim().slice(0, 300) : null;
    if (trimmedNote) {
      assertNoContactInfo(trimmedNote);
    }

    let linkedMessageId: string | null = null;
    if (input.messageId && input.messageId.trim()) {
      const msg = await this.repo.findMessageById(ctx.room.id, input.messageId.trim());
      if (!msg) {
        throw new DomainError("NOT_FOUND", "연결할 메시지를 찾을 수 없습니다.");
      }
      linkedMessageId = msg.id;
    }

    const currentUsageBytes = await this.repo.getRoomUsageBytes(ctx.room.id);
    const validated = validateUploadedFile({
      filename: input.filename,
      mimeType: input.mimeType,
      buffer: input.buffer,
      currentRoomUsageBytes: currentUsageBytes,
      maxFileBytes: policy.storageMaxFileBytes,
      maxRoomBytes: policy.storageMaxRoomBytes,
    });

    const fileId = `rfile-${randomUUID()}`;
    const storageKey = `rooms/${ctx.room.id}/${fileId}/blob.${validated.extension}`;

    await this.storage.putObject({
      key: storageKey,
      body: input.buffer,
      contentType: validated.canonicalMimeType,
    });

    const now = new Date().toISOString();
    const saved = await this.repo.createFile({
      id: fileId,
      roomId: ctx.room.id,
      storageKey,
      name: validated.safeOriginalName,
      extension: validated.extension,
      sizeBytes: validated.sizeBytes,
      mimeType: validated.canonicalMimeType,
      uploaderRole,
      uploaderUserId: user.userId,
      note: trimmedNote,
      messageId: linkedMessageId,
      previewKind: validated.previewKind,
      deleted: false,
      deletedAt: null,
      uploadedAt: now,
    });

    return toPublicFile(saved);
  }

  // =========================================================================
  // 8. GET /rooms/{roomId}/files/{fileId}/download-url
  // =========================================================================
  async getFileDownloadUrl(
    roomId: string,
    fileId: string,
    user: SessionUser,
  ): Promise<{ url: string; expiresAt: string }> {
    const ctx = await this.resolveRoomContext(roomId, user);
    const file = await this.repo.findFileById(ctx.room.id, fileId);
    if (!file) {
      throw new DomainError("NOT_FOUND", "파일을 찾을 수 없습니다.");
    }

    const policy = getPolicyParams(process.env);
    const signed = await this.storage.getSignedDownloadUrl(
      file.storageKey,
      policy.storageSignedUrlTtlSeconds,
    );

    await this.logAudit(
      ctx.booking.id,
      ctx.room.id,
      user,
      ctx.actorRole,
      ctx.isOperator ? "operator_view" : "download_url_issued",
      {
        fileId: file.id,
        expiresAt: signed.expiresAt,
      },
    );

    return signed;
  }

  /**
   * 로컬 스토리지 모드에서 서명 파라미터 검증 후 실제 파일 바이트를 반환한다.
   */
  async readLocalSignedFile(
    roomId: string,
    fileId: string,
    user: SessionUser,
    exp: string,
    sig: string,
  ): Promise<{ buffer: Buffer; mimeType: string; filename: string }> {
    if (!(this.storage instanceof LocalObjectStorageAdapter)) {
      throw new DomainError("FORBIDDEN", "로컬 서명 다운로드가 활성화된 모드가 아닙니다.");
    }

    const ctx = await this.resolveRoomContext(roomId, user);
    const file = await this.repo.findFileById(ctx.room.id, fileId);
    if (!file) {
      throw new DomainError("NOT_FOUND", "파일을 찾을 수 없습니다.");
    }

    const valid = this.storage.verifySignedParams(file.storageKey, exp, sig);
    if (!valid) {
      throw new DomainError("FORBIDDEN", "서명 URL이 만료되었거나 유효하지 않습니다.");
    }

    const buffer = await this.storage.readObject(file.storageKey);
    if (!buffer) {
      throw new DomainError("NOT_FOUND", "저장된 파일을 찾을 수 없습니다.");
    }

    return {
      buffer,
      mimeType: file.mimeType,
      filename: file.name,
    };
  }

  // =========================================================================
  // 9. DELETE /rooms/{roomId}/files/{fileId}
  // =========================================================================
  async deleteFile(roomId: string, fileId: string, user: SessionUser): Promise<RoomFile> {
    const ctx = await this.resolveRoomContext(roomId, user);
    const actorRole = this.assertWritable(ctx);

    const file = await this.repo.findFileById(ctx.room.id, fileId);
    if (!file) {
      throw new DomainError("NOT_FOUND", "파일을 찾을 수 없습니다.");
    }
    if (file.uploaderUserId !== user.userId) {
      throw new DomainError("FORBIDDEN", "파일을 업로드한 본인만 삭제할 수 있습니다.");
    }

    await this.storage.deleteObject(file.storageKey);
    const now = new Date().toISOString();
    const deleted = await this.repo.markFileDeleted(ctx.room.id, file.id, now);
    await this.repo.deletePinsByTarget(ctx.room.id, "file", file.id);

    await this.logAudit(ctx.booking.id, ctx.room.id, user, actorRole, "file_deleted_audit", {
      fileId: file.id,
      fileName: file.name,
      sizeBytes: file.sizeBytes,
      deletedAt: now,
    });

    return toPublicFile(deleted ?? file);
  }

  // =========================================================================
  // 10. GET /rooms/{roomId}/records
  // =========================================================================
  async getRecords(roomId: string, user: SessionUser): Promise<RoomRecordsView> {
    const ctx = await this.resolveRoomContext(roomId, user);
    if (ctx.isOperator) {
      await this.logAudit(ctx.booking.id, ctx.room.id, user, ctx.actorRole, "operator_view", {
        endpoint: "GET /rooms/:roomId/records",
      });
    }

    return this.buildRecordsView(ctx.room.id);
  }

  private async buildRecordsView(roomId: string): Promise<RoomRecordsView> {
    const policy = getPolicyParams(process.env);
    const [checklist, storedPins, usageBytes] = await Promise.all([
      this.repo.listChecklist(roomId),
      this.repo.listPins(roomId),
      this.repo.getRoomUsageBytes(roomId),
    ]);

    const pins: RoomPin[] = storedPins.map((p) => ({
      id: p.id,
      targetType: p.targetType,
      targetId: p.targetId,
      label: p.label,
      pinnedByRole: p.pinnedByRole,
      pinnedAt: p.pinnedAt,
    }));

    return {
      roomId,
      checklist,
      pins,
      usageBytes,
      maxRoomBytes: policy.storageMaxRoomBytes,
      maxFileBytes: policy.storageMaxFileBytes,
    };
  }

  // =========================================================================
  // 11. PUT /rooms/{roomId}/records/checklist
  // =========================================================================
  async updateChecklist(
    roomId: string,
    user: SessionUser,
    body: { items?: ChecklistUpdateItemInput[] },
  ): Promise<RoomRecordsView> {
    const ctx = await this.resolveRoomContext(roomId, user);
    this.assertWritable(ctx);

    if (!body || !Array.isArray(body.items)) {
      throw new DomainError("VALIDATION_ERROR", "items 배열이 필요합니다.");
    }
    if (body.items.length > 100) {
      throw new DomainError("VALIDATION_ERROR", "체크리스트 항목은 최대 100개까지 등록할 수 있습니다.");
    }

    const now = new Date().toISOString();
    const normalized: ChecklistItem[] = body.items.map((item, idx) => {
      const label = typeof item?.label === "string" ? item.label.trim() : "";
      if (!label || label.length > 200) {
        throw new DomainError(
          "VALIDATION_ERROR",
          `체크리스트 ${idx + 1}번째 항목의 라벨은 1자 이상 200자 이하이어야 합니다.`,
        );
      }
      return {
        id: item.id?.trim() || `chk-${randomUUID().slice(0, 8)}`,
        label,
        done: Boolean(item.done),
        updatedAt: now,
      };
    });

    await this.repo.replaceChecklist(ctx.room.id, normalized);
    return this.buildRecordsView(ctx.room.id);
  }

  // =========================================================================
  // 12. POST /rooms/{roomId}/records/pins
  // =========================================================================
  async createPin(
    roomId: string,
    user: SessionUser,
    body: { targetType?: RoomPinTargetType; targetId?: string },
  ): Promise<RoomPin> {
    const ctx = await this.resolveRoomContext(roomId, user);
    const actorRole = this.assertWritable(ctx);

    const targetType = body?.targetType;
    const targetId = typeof body?.targetId === "string" ? body.targetId.trim() : "";
    if ((targetType !== "message" && targetType !== "file") || !targetId) {
      throw new DomainError(
        "VALIDATION_ERROR",
        "targetType('message'|'file')과 targetId가 필요합니다.",
      );
    }

    let label: string;
    if (targetType === "file") {
      const file = await this.repo.findFileById(ctx.room.id, targetId);
      if (!file) {
        throw new DomainError("NOT_FOUND", "고정할 파일을 찾을 수 없습니다.");
      }
      label = file.name;
    } else {
      const msg = await this.repo.findMessageById(ctx.room.id, targetId);
      if (!msg || msg.deleted) {
        throw new DomainError("NOT_FOUND", "고정할 메시지를 찾을 수 없습니다.");
      }
      label = msg.text.length > 80 ? `${msg.text.slice(0, 80)}…` : msg.text;
    }

    const existingPins = await this.repo.listPins(ctx.room.id);
    const duplicate = existingPins.find(
      (p) => p.targetType === targetType && p.targetId === targetId,
    );
    if (duplicate) {
      return {
        id: duplicate.id,
        targetType: duplicate.targetType,
        targetId: duplicate.targetId,
        label: duplicate.label,
        pinnedByRole: duplicate.pinnedByRole,
        pinnedAt: duplicate.pinnedAt,
      };
    }

    if (existingPins.length >= MAX_ROOM_PINS) {
      throw new DomainError(
        "CONDITION_NOT_MET",
        `고정 항목은 최대 ${MAX_ROOM_PINS}개까지 등록할 수 있습니다.`,
      );
    }

    const saved = await this.repo.createPin({
      id: `rpin-${randomUUID()}`,
      roomId: ctx.room.id,
      targetType,
      targetId,
      label,
      pinnedByRole: actorRole,
      pinnedByUserId: user.userId,
      pinnedAt: new Date().toISOString(),
    });

    return {
      id: saved.id,
      targetType: saved.targetType,
      targetId: saved.targetId,
      label: saved.label,
      pinnedByRole: saved.pinnedByRole,
      pinnedAt: saved.pinnedAt,
    };
  }

  // =========================================================================
  // 13. DELETE /rooms/{roomId}/records/pins/{pinId}
  // =========================================================================
  async deletePin(
    roomId: string,
    pinId: string,
    user: SessionUser,
  ): Promise<{ deleted: true }> {
    const ctx = await this.resolveRoomContext(roomId, user);
    this.assertWritable(ctx);

    const removed = await this.repo.deletePin(ctx.room.id, pinId);
    if (!removed) {
      throw new DomainError("NOT_FOUND", "고정 항목을 찾을 수 없습니다.");
    }
    return { deleted: true };
  }

  /** 감사 로그 조회(테스트·내부 확인용) */
  async listAccessLogsForBooking(bookingId: string) {
    return this.repo.listAccessLogsByBooking(bookingId);
  }
}

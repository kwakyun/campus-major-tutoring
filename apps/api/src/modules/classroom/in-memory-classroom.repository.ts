import { Injectable } from "@nestjs/common";
import type { ChecklistItem } from "../../common/ports/checkin.types";
import type { ResettableForTest } from "../../common/resettable";
import type { ClassroomRepositoryPort } from "./classroom.repository.port";
import type {
  CreateRoomPinRecordInput,
  LearningRoomRecord,
  ListRoomFilesQuery,
  ListRoomMessagesQuery,
  RoomAccessLogRecord,
  StoredRoomFile,
  StoredRoomMessage,
  StoredRoomPin,
} from "./classroom.types";

@Injectable()
export class InMemoryClassroomRepository implements ClassroomRepositoryPort, ResettableForTest {
  private readonly roomsById = new Map<string, LearningRoomRecord>();
  private readonly roomIdByBookingId = new Map<string, string>();
  private readonly messagesByRoom = new Map<string, StoredRoomMessage[]>();
  private readonly reactionsByMessage = new Map<string, Set<string>>();
  private readonly filesByRoom = new Map<string, StoredRoomFile[]>();
  private readonly checklistByRoom = new Map<string, ChecklistItem[]>();
  private readonly pinsByRoom = new Map<string, StoredRoomPin[]>();
  private readonly accessLogs: RoomAccessLogRecord[] = [];

  resetForTest(): void {
    this.roomsById.clear();
    this.roomIdByBookingId.clear();
    this.messagesByRoom.clear();
    this.reactionsByMessage.clear();
    this.filesByRoom.clear();
    this.checklistByRoom.clear();
    this.pinsByRoom.clear();
    this.accessLogs.length = 0;
  }

  async findRoomById(roomId: string): Promise<LearningRoomRecord | undefined> {
    const found = this.roomsById.get(roomId);
    return found ? { ...found } : undefined;
  }

  async findRoomByBookingId(bookingId: string): Promise<LearningRoomRecord | undefined> {
    const roomId = this.roomIdByBookingId.get(bookingId);
    if (!roomId) return undefined;
    return this.findRoomById(roomId);
  }

  async createRoom(room: LearningRoomRecord): Promise<LearningRoomRecord> {
    const existingId = this.roomIdByBookingId.get(room.bookingId);
    if (existingId) {
      const existing = this.roomsById.get(existingId);
      if (existing) return { ...existing };
    }
    const copy: LearningRoomRecord = { ...room };
    this.roomsById.set(copy.id, copy);
    this.roomIdByBookingId.set(copy.bookingId, copy.id);
    return { ...copy };
  }

  async markRoomArchived(
    roomId: string,
    archivedAt: string,
  ): Promise<LearningRoomRecord | undefined> {
    const found = this.roomsById.get(roomId);
    if (!found) return undefined;
    if (!found.archivedAt) {
      found.archivedAt = archivedAt;
      found.updatedAt = archivedAt;
    }
    return { ...found };
  }

  async createMessage(message: StoredRoomMessage): Promise<StoredRoomMessage> {
    const list = this.messagesByRoom.get(message.roomId) ?? [];
    const copy: StoredRoomMessage = {
      ...message,
      attachmentFileIds: [...message.attachmentFileIds],
    };
    list.push(copy);
    this.messagesByRoom.set(message.roomId, list);
    return { ...copy, attachmentFileIds: [...copy.attachmentFileIds] };
  }

  async findMessageById(roomId: string, messageId: string): Promise<StoredRoomMessage | undefined> {
    const list = this.messagesByRoom.get(roomId) ?? [];
    const found = list.find((m) => m.id === messageId);
    return found ? { ...found, attachmentFileIds: [...found.attachmentFileIds] } : undefined;
  }

  async listMessages(
    roomId: string,
    query: ListRoomMessagesQuery,
  ): Promise<{ items: StoredRoomMessage[]; nextCursor: string | null }> {
    const limit = Math.min(Math.max(query.limit ?? 50, 1), 100);
    const qLower = query.q?.trim().toLowerCase() ?? "";
    const all = [...(this.messagesByRoom.get(roomId) ?? [])];

    // 시간순 정렬 (최신이 뒤가 아니라 페이지네이션 기준 최신순 slice 후 정순/일관 반환)
    // createdAt 오름차순이 기본 채팅 순서이지만 before 커서로 이전 메시지 로드 지원
    let filtered = all;
    if (qLower) {
      filtered = filtered.filter((m) => !m.deleted && m.text.toLowerCase().includes(qLower));
    }

    // 내림차순(최신 우선)으로 커서 슬라이스한 뒤 클라이언트가 읽기 편한 시간 오름차순 반환
    const desc = [...filtered].sort((a, b) => {
      const diff = Date.parse(b.createdAt) - Date.parse(a.createdAt);
      return diff !== 0 ? diff : b.id.localeCompare(a.id);
    });

    let startIndex = 0;
    if (query.before) {
      const idx = desc.findIndex((m) => m.id === query.before);
      if (idx >= 0) {
        startIndex = idx + 1;
      } else {
        const beforeMs = Date.parse(query.before);
        if (Number.isFinite(beforeMs)) {
          startIndex = desc.findIndex((m) => Date.parse(m.createdAt) < beforeMs);
          if (startIndex < 0) startIndex = desc.length;
        }
      }
    }

    const slice = desc.slice(startIndex, startIndex + limit + 1);
    const hasMore = slice.length > limit;
    const pageDesc = hasMore ? slice.slice(0, limit) : slice;
    const nextCursor = hasMore ? pageDesc[pageDesc.length - 1]?.id ?? null : null;

    const items = [...pageDesc]
      .reverse()
      .map((m) => ({ ...m, attachmentFileIds: [...m.attachmentFileIds] }));

    return { items, nextCursor };
  }

  async getReplyStats(
    roomId: string,
    parentIds: string[],
  ): Promise<Map<string, { replyCount: number; lastReplyAt: string | null }>> {
    const result = new Map<string, { replyCount: number; lastReplyAt: string | null }>();
    const targetSet = new Set(parentIds);
    const list = this.messagesByRoom.get(roomId) ?? [];

    for (const msg of list) {
      if (!msg.parentMessageId || !targetSet.has(msg.parentMessageId)) continue;
      const cur = result.get(msg.parentMessageId) ?? { replyCount: 0, lastReplyAt: null };
      cur.replyCount += 1;
      if (!cur.lastReplyAt || Date.parse(msg.createdAt) > Date.parse(cur.lastReplyAt)) {
        cur.lastReplyAt = msg.createdAt;
      }
      result.set(msg.parentMessageId, cur);
    }

    return result;
  }

  async softDeleteMessage(
    roomId: string,
    messageId: string,
    tombstoneText: string,
    deletedBy: string,
    deletedAt: string,
  ): Promise<StoredRoomMessage | undefined> {
    const list = this.messagesByRoom.get(roomId) ?? [];
    const found = list.find((m) => m.id === messageId);
    if (!found) return undefined;
    found.deleted = true;
    found.text = tombstoneText;
    found.deletedAt = deletedAt;
    found.deletedBy = deletedBy;
    return { ...found, attachmentFileIds: [...found.attachmentFileIds] };
  }

  async toggleReaction(
    _roomId: string,
    messageId: string,
    userId: string,
    _reactionType: "ack",
  ): Promise<{ ack: number; reactedByMe: boolean }> {
    const set = this.reactionsByMessage.get(messageId) ?? new Set<string>();
    let reactedByMe: boolean;
    if (set.has(userId)) {
      set.delete(userId);
      reactedByMe = false;
    } else {
      set.add(userId);
      reactedByMe = true;
    }
    this.reactionsByMessage.set(messageId, set);
    return { ack: set.size, reactedByMe };
  }

  async getReactionsForMessages(
    _roomId: string,
    messageIds: string[],
    viewerUserId: string,
  ): Promise<Map<string, { ack: number; reactedByMe: boolean }>> {
    const map = new Map<string, { ack: number; reactedByMe: boolean }>();
    for (const id of messageIds) {
      const set = this.reactionsByMessage.get(id);
      map.set(id, {
        ack: set ? set.size : 0,
        reactedByMe: set ? set.has(viewerUserId) : false,
      });
    }
    return map;
  }

  async createFile(file: StoredRoomFile): Promise<StoredRoomFile> {
    const list = this.filesByRoom.get(file.roomId) ?? [];
    const copy: StoredRoomFile = { ...file };
    list.push(copy);
    this.filesByRoom.set(file.roomId, list);
    return { ...copy };
  }

  async findFileById(roomId: string, fileId: string): Promise<StoredRoomFile | undefined> {
    const list = this.filesByRoom.get(roomId) ?? [];
    const found = list.find((f) => f.id === fileId && !f.deleted);
    return found ? { ...found } : undefined;
  }

  async findFilesByIds(roomId: string, fileIds: string[]): Promise<StoredRoomFile[]> {
    if (fileIds.length === 0) return [];
    const idSet = new Set(fileIds);
    const list = this.filesByRoom.get(roomId) ?? [];
    return list.filter((f) => !f.deleted && idSet.has(f.id)).map((f) => ({ ...f }));
  }

  async listFiles(
    roomId: string,
    query: ListRoomFilesQuery,
  ): Promise<{ items: StoredRoomFile[]; nextCursor: string | null }> {
    const limit = Math.min(Math.max(query.limit ?? 50, 1), 100);
    const qLower = query.q?.trim().toLowerCase() ?? "";
    const fromMs = query.from ? Date.parse(query.from) : NaN;
    const toMs = query.to ? Date.parse(query.to) : NaN;

    let list = (this.filesByRoom.get(roomId) ?? []).filter((f) => !f.deleted);
    if (qLower) {
      list = list.filter(
        (f) =>
          f.name.toLowerCase().includes(qLower) ||
          (f.note ?? "").toLowerCase().includes(qLower) ||
          f.extension.toLowerCase().includes(qLower),
      );
    }
    if (query.uploaderRole) {
      list = list.filter((f) => f.uploaderRole === query.uploaderRole);
    }
    if (Number.isFinite(fromMs)) {
      list = list.filter((f) => Date.parse(f.uploadedAt) >= fromMs);
    }
    if (Number.isFinite(toMs)) {
      list = list.filter((f) => Date.parse(f.uploadedAt) <= toMs);
    }

    const sorted = [...list].sort((a, b) => {
      const diff = Date.parse(b.uploadedAt) - Date.parse(a.uploadedAt);
      return diff !== 0 ? diff : b.id.localeCompare(a.id);
    });

    let startIndex = 0;
    if (query.cursor) {
      const idx = sorted.findIndex((f) => f.id === query.cursor);
      if (idx >= 0) startIndex = idx + 1;
    }

    const slice = sorted.slice(startIndex, startIndex + limit + 1);
    const hasMore = slice.length > limit;
    const page = hasMore ? slice.slice(0, limit) : slice;
    const nextCursor = hasMore ? page[page.length - 1]?.id ?? null : null;

    return {
      items: page.map((f) => ({ ...f })),
      nextCursor,
    };
  }

  async markFileDeleted(
    roomId: string,
    fileId: string,
    deletedAt: string,
  ): Promise<StoredRoomFile | undefined> {
    const list = this.filesByRoom.get(roomId) ?? [];
    const found = list.find((f) => f.id === fileId && !f.deleted);
    if (!found) return undefined;
    found.deleted = true;
    found.deletedAt = deletedAt;
    return { ...found };
  }

  async attachFilesToMessage(roomId: string, fileIds: string[], messageId: string): Promise<void> {
    if (fileIds.length === 0) return;
    const idSet = new Set(fileIds);
    const list = this.filesByRoom.get(roomId) ?? [];
    for (const file of list) {
      if (!file.deleted && idSet.has(file.id) && !file.messageId) {
        file.messageId = messageId;
      }
    }
  }

  async getRoomUsageBytes(roomId: string): Promise<number> {
    const list = this.filesByRoom.get(roomId) ?? [];
    return list.reduce((sum, f) => (f.deleted ? sum : sum + f.sizeBytes), 0);
  }

  async listChecklist(roomId: string): Promise<ChecklistItem[]> {
    return (this.checklistByRoom.get(roomId) ?? []).map((item) => ({ ...item }));
  }

  async replaceChecklist(roomId: string, items: ChecklistItem[]): Promise<ChecklistItem[]> {
    const copy = items.map((item) => ({ ...item }));
    this.checklistByRoom.set(roomId, copy);
    return copy.map((item) => ({ ...item }));
  }

  async listPins(roomId: string): Promise<StoredRoomPin[]> {
    return [...(this.pinsByRoom.get(roomId) ?? [])]
      .sort((a, b) => Date.parse(b.pinnedAt) - Date.parse(a.pinnedAt))
      .map((p) => ({ ...p }));
  }

  async findPinById(roomId: string, pinId: string): Promise<StoredRoomPin | undefined> {
    const found = (this.pinsByRoom.get(roomId) ?? []).find((p) => p.id === pinId);
    return found ? { ...found } : undefined;
  }

  async createPin(input: CreateRoomPinRecordInput): Promise<StoredRoomPin> {
    const list = this.pinsByRoom.get(input.roomId) ?? [];
    const existing = list.find(
      (p) => p.targetType === input.targetType && p.targetId === input.targetId,
    );
    if (existing) {
      return { ...existing };
    }
    const record: StoredRoomPin = {
      id: input.id,
      roomId: input.roomId,
      targetType: input.targetType,
      targetId: input.targetId,
      label: input.label,
      pinnedByRole: input.pinnedByRole,
      pinnedByUserId: input.pinnedByUserId,
      pinnedAt: input.pinnedAt,
    };
    list.push(record);
    this.pinsByRoom.set(input.roomId, list);
    return { ...record };
  }

  async deletePin(roomId: string, pinId: string): Promise<boolean> {
    const list = this.pinsByRoom.get(roomId) ?? [];
    const idx = list.findIndex((p) => p.id === pinId);
    if (idx < 0) return false;
    list.splice(idx, 1);
    return true;
  }

  async deletePinsByTarget(
    roomId: string,
    targetType: "message" | "file",
    targetId: string,
  ): Promise<void> {
    const list = this.pinsByRoom.get(roomId);
    if (!list) return;
    const filtered = list.filter(
      (p) => !(p.targetType === targetType && p.targetId === targetId),
    );
    this.pinsByRoom.set(roomId, filtered);
  }

  async recordAccessLog(log: RoomAccessLogRecord): Promise<RoomAccessLogRecord> {
    const copy: RoomAccessLogRecord = {
      ...log,
      metadata: { ...log.metadata },
    };
    this.accessLogs.push(copy);
    return { ...copy, metadata: { ...copy.metadata } };
  }

  async listAccessLogsByBooking(bookingId: string): Promise<RoomAccessLogRecord[]> {
    return this.accessLogs
      .filter((l) => l.bookingId === bookingId)
      .map((l) => ({ ...l, metadata: { ...l.metadata } }));
  }
}

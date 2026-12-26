import { Injectable } from "@nestjs/common";
import { toIsoOrNull, toIsoString } from "../../common/persistence/pg-id.util";
import { PgPoolService } from "../../common/persistence/postgres";
import type {
  ChecklistItem,
  ParticipantRole,
  RoomAuthorRole,
  RoomFilePreviewKind,
  RoomPinTargetType,
} from "../../common/ports/checkin.types";
import type { ClassroomRepositoryPort } from "./classroom.repository.port";
import type {
  CreateRoomPinRecordInput,
  LearningRoomRecord,
  ListRoomFilesQuery,
  ListRoomMessagesQuery,
  RoomAccessAction,
  RoomAccessLogRecord,
  StoredRoomFile,
  StoredRoomMessage,
  StoredRoomPin,
} from "./classroom.types";

type RoomRow = {
  id: string;
  booking_id: string;
  opened_at: Date | string;
  archived_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
};

type MessageRow = {
  id: string;
  room_id: string;
  parent_message_id: string | null;
  author_role: RoomAuthorRole;
  author_user_id: string;
  body_text: string;
  original_text: string;
  deleted: boolean;
  deleted_at: Date | string | null;
  deleted_by: string | null;
  attachment_file_ids_json: string[] | null;
  created_at: Date | string;
};

type FileRow = {
  id: string;
  room_id: string;
  storage_key: string;
  original_name: string;
  extension: string;
  size_bytes: string | number;
  mime_type: string;
  uploader_role: ParticipantRole;
  uploader_user_id: string;
  note: string | null;
  message_id: string | null;
  preview_kind: RoomFilePreviewKind;
  deleted: boolean;
  deleted_at: Date | string | null;
  uploaded_at: Date | string;
};

type ChecklistRow = {
  id: string;
  label: string;
  done: boolean;
  updated_at: Date | string;
};

type PinRow = {
  id: string;
  room_id: string;
  target_type: RoomPinTargetType;
  target_id: string;
  label: string;
  pinned_by_role: ParticipantRole;
  pinned_by_user_id: string;
  pinned_at: Date | string;
};

type AccessLogRow = {
  id: string;
  room_id: string | null;
  booking_id: string;
  actor_user_id: string;
  actor_role: string;
  action: RoomAccessAction;
  metadata_json: Record<string, unknown> | null;
  created_at: Date | string;
};

function rowToRoom(row: RoomRow): LearningRoomRecord {
  return {
    id: row.id,
    bookingId: row.booking_id,
    openedAt: toIsoString(row.opened_at),
    archivedAt: toIsoOrNull(row.archived_at),
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };
}

function rowToMessage(row: MessageRow): StoredRoomMessage {
  return {
    id: row.id,
    roomId: row.room_id,
    parentMessageId: row.parent_message_id,
    authorRole: row.author_role,
    authorUserId: row.author_user_id,
    text: row.body_text,
    originalText: row.original_text,
    deleted: Boolean(row.deleted),
    deletedAt: toIsoOrNull(row.deleted_at),
    deletedBy: row.deleted_by,
    attachmentFileIds: Array.isArray(row.attachment_file_ids_json)
      ? row.attachment_file_ids_json.map(String)
      : [],
    createdAt: toIsoString(row.created_at),
  };
}

function rowToFile(row: FileRow): StoredRoomFile {
  return {
    id: row.id,
    roomId: row.room_id,
    storageKey: row.storage_key,
    name: row.original_name,
    extension: row.extension,
    sizeBytes: Number(row.size_bytes),
    mimeType: row.mime_type,
    uploaderRole: row.uploader_role,
    uploaderUserId: row.uploader_user_id,
    note: row.note,
    messageId: row.message_id,
    previewKind: row.preview_kind,
    deleted: Boolean(row.deleted),
    deletedAt: toIsoOrNull(row.deleted_at),
    uploadedAt: toIsoString(row.uploaded_at),
  };
}

function rowToPin(row: PinRow): StoredRoomPin {
  return {
    id: row.id,
    roomId: row.room_id,
    targetType: row.target_type,
    targetId: row.target_id,
    label: row.label,
    pinnedByRole: row.pinned_by_role,
    pinnedByUserId: row.pinned_by_user_id,
    pinnedAt: toIsoString(row.pinned_at),
  };
}

@Injectable()
export class PgClassroomRepository implements ClassroomRepositoryPort {
  constructor(private readonly pool: PgPoolService) {}

  async findRoomById(roomId: string): Promise<LearningRoomRecord | undefined> {
    const res = await this.pool.query<RoomRow>(
      `SELECT id, booking_id, opened_at, archived_at, created_at, updated_at
       FROM learning_rooms
       WHERE id = $1`,
      [roomId],
    );
    return res.rows[0] ? rowToRoom(res.rows[0]) : undefined;
  }

  async findRoomByBookingId(bookingId: string): Promise<LearningRoomRecord | undefined> {
    const res = await this.pool.query<RoomRow>(
      `SELECT id, booking_id, opened_at, archived_at, created_at, updated_at
       FROM learning_rooms
       WHERE booking_id = $1`,
      [bookingId],
    );
    return res.rows[0] ? rowToRoom(res.rows[0]) : undefined;
  }

  async createRoom(room: LearningRoomRecord): Promise<LearningRoomRecord> {
    const res = await this.pool.query<RoomRow>(
      `INSERT INTO learning_rooms (id, booking_id, opened_at, archived_at, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (booking_id) DO UPDATE SET updated_at = learning_rooms.updated_at
       RETURNING id, booking_id, opened_at, archived_at, created_at, updated_at`,
      [room.id, room.bookingId, room.openedAt, room.archivedAt, room.createdAt, room.updatedAt],
    );
    return rowToRoom(res.rows[0]);
  }

  async markRoomArchived(
    roomId: string,
    archivedAt: string,
  ): Promise<LearningRoomRecord | undefined> {
    const res = await this.pool.query<RoomRow>(
      `UPDATE learning_rooms
       SET archived_at = COALESCE(archived_at, $2),
           updated_at = $2
       WHERE id = $1
       RETURNING id, booking_id, opened_at, archived_at, created_at, updated_at`,
      [roomId, archivedAt],
    );
    return res.rows[0] ? rowToRoom(res.rows[0]) : undefined;
  }

  async createMessage(message: StoredRoomMessage): Promise<StoredRoomMessage> {
    const res = await this.pool.query<MessageRow>(
      `INSERT INTO room_messages (
         id, room_id, parent_message_id, author_role, author_user_id,
         body_text, original_text, deleted, deleted_at, deleted_by,
         attachment_file_ids_json, created_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12)
       RETURNING id, room_id, parent_message_id, author_role, author_user_id,
                 body_text, original_text, deleted, deleted_at, deleted_by,
                 attachment_file_ids_json, created_at`,
      [
        message.id,
        message.roomId,
        message.parentMessageId,
        message.authorRole,
        message.authorUserId,
        message.text,
        message.originalText,
        message.deleted,
        message.deletedAt,
        message.deletedBy,
        JSON.stringify(message.attachmentFileIds),
        message.createdAt,
      ],
    );
    return rowToMessage(res.rows[0]);
  }

  async findMessageById(roomId: string, messageId: string): Promise<StoredRoomMessage | undefined> {
    const res = await this.pool.query<MessageRow>(
      `SELECT id, room_id, parent_message_id, author_role, author_user_id,
              body_text, original_text, deleted, deleted_at, deleted_by,
              attachment_file_ids_json, created_at
       FROM room_messages
       WHERE room_id = $1 AND id = $2`,
      [roomId, messageId],
    );
    return res.rows[0] ? rowToMessage(res.rows[0]) : undefined;
  }

  async listMessages(
    roomId: string,
    query: ListRoomMessagesQuery,
  ): Promise<{ items: StoredRoomMessage[]; nextCursor: string | null }> {
    const limit = Math.min(Math.max(query.limit ?? 50, 1), 100);
    const params: unknown[] = [roomId];
    const conditions: string[] = ["room_id = $1"];

    if (query.q?.trim()) {
      params.push(`%${query.q.trim()}%`);
      conditions.push(`deleted = false AND body_text ILIKE $${params.length}`);
    }

    if (query.before) {
      const beforeMsg = await this.findMessageById(roomId, query.before);
      if (beforeMsg) {
        params.push(beforeMsg.createdAt, beforeMsg.id);
        conditions.push(
          `(created_at < $${params.length - 1} OR (created_at = $${params.length - 1} AND id < $${params.length}))`,
        );
      } else {
        const parsed = Date.parse(query.before);
        if (Number.isFinite(parsed)) {
          params.push(new Date(parsed).toISOString());
          conditions.push(`created_at < $${params.length}`);
        }
      }
    }

    params.push(limit + 1);
    const res = await this.pool.query<MessageRow>(
      `SELECT id, room_id, parent_message_id, author_role, author_user_id,
              body_text, original_text, deleted, deleted_at, deleted_by,
              attachment_file_ids_json, created_at
       FROM room_messages
       WHERE ${conditions.join(" AND ")}
       ORDER BY created_at DESC, id DESC
       LIMIT $${params.length}`,
      params,
    );

    const hasMore = res.rows.length > limit;
    const pageDesc = hasMore ? res.rows.slice(0, limit) : res.rows;
    const nextCursor = hasMore ? pageDesc[pageDesc.length - 1]?.id ?? null : null;

    return {
      items: [...pageDesc].reverse().map(rowToMessage),
      nextCursor,
    };
  }

  async getReplyStats(
    roomId: string,
    parentIds: string[],
  ): Promise<Map<string, { replyCount: number; lastReplyAt: string | null }>> {
    const map = new Map<string, { replyCount: number; lastReplyAt: string | null }>();
    if (parentIds.length === 0) return map;

    const res = await this.pool.query<{
      parent_message_id: string;
      reply_count: string | number;
      last_reply_at: Date | string | null;
    }>(
      `SELECT parent_message_id,
              COUNT(*)::int AS reply_count,
              MAX(created_at) AS last_reply_at
       FROM room_messages
       WHERE room_id = $1 AND parent_message_id = ANY($2::text[])
       GROUP BY parent_message_id`,
      [roomId, parentIds],
    );

    for (const row of res.rows) {
      map.set(row.parent_message_id, {
        replyCount: Number(row.reply_count),
        lastReplyAt: toIsoOrNull(row.last_reply_at),
      });
    }
    return map;
  }

  async softDeleteMessage(
    roomId: string,
    messageId: string,
    tombstoneText: string,
    deletedBy: string,
    deletedAt: string,
  ): Promise<StoredRoomMessage | undefined> {
    const res = await this.pool.query<MessageRow>(
      `UPDATE room_messages
       SET deleted = true,
           body_text = $3,
           deleted_by = $4,
           deleted_at = $5
       WHERE room_id = $1 AND id = $2
       RETURNING id, room_id, parent_message_id, author_role, author_user_id,
                 body_text, original_text, deleted, deleted_at, deleted_by,
                 attachment_file_ids_json, created_at`,
      [roomId, messageId, tombstoneText, deletedBy, deletedAt],
    );
    return res.rows[0] ? rowToMessage(res.rows[0]) : undefined;
  }

  async toggleReaction(
    roomId: string,
    messageId: string,
    userId: string,
    reactionType: "ack",
  ): Promise<{ ack: number; reactedByMe: boolean }> {
    const deleted = await this.pool.query(
      `DELETE FROM room_message_reactions
       WHERE message_id = $1 AND user_id = $2 AND reaction_type = $3`,
      [messageId, userId, reactionType],
    );

    let reactedByMe = false;
    if ((deleted.rowCount ?? 0) === 0) {
      await this.pool.query(
        `INSERT INTO room_message_reactions (message_id, room_id, user_id, reaction_type)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (message_id, user_id, reaction_type) DO NOTHING`,
        [messageId, roomId, userId, reactionType],
      );
      reactedByMe = true;
    }

    const countRes = await this.pool.query<{ cnt: string | number }>(
      `SELECT COUNT(*)::int AS cnt
       FROM room_message_reactions
       WHERE message_id = $1 AND reaction_type = $2`,
      [messageId, reactionType],
    );

    return {
      ack: Number(countRes.rows[0]?.cnt ?? 0),
      reactedByMe,
    };
  }

  async getReactionsForMessages(
    roomId: string,
    messageIds: string[],
    viewerUserId: string,
  ): Promise<Map<string, { ack: number; reactedByMe: boolean }>> {
    const map = new Map<string, { ack: number; reactedByMe: boolean }>();
    for (const id of messageIds) {
      map.set(id, { ack: 0, reactedByMe: false });
    }
    if (messageIds.length === 0) return map;

    const res = await this.pool.query<{
      message_id: string;
      ack_count: string | number;
      reacted_by_me: boolean;
    }>(
      `SELECT message_id,
              COUNT(*)::int AS ack_count,
              BOOL_OR(user_id = $3) AS reacted_by_me
       FROM room_message_reactions
       WHERE room_id = $1 AND message_id = ANY($2::text[]) AND reaction_type = 'ack'
       GROUP BY message_id`,
      [roomId, messageIds, viewerUserId],
    );

    for (const row of res.rows) {
      map.set(row.message_id, {
        ack: Number(row.ack_count),
        reactedByMe: Boolean(row.reacted_by_me),
      });
    }
    return map;
  }

  async createFile(file: StoredRoomFile): Promise<StoredRoomFile> {
    const res = await this.pool.query<FileRow>(
      `INSERT INTO room_files (
         id, room_id, storage_key, original_name, extension, size_bytes,
         mime_type, uploader_role, uploader_user_id, note, message_id,
         preview_kind, deleted, deleted_at, uploaded_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
       RETURNING id, room_id, storage_key, original_name, extension, size_bytes,
                 mime_type, uploader_role, uploader_user_id, note, message_id,
                 preview_kind, deleted, deleted_at, uploaded_at`,
      [
        file.id,
        file.roomId,
        file.storageKey,
        file.name,
        file.extension,
        file.sizeBytes,
        file.mimeType,
        file.uploaderRole,
        file.uploaderUserId,
        file.note,
        file.messageId,
        file.previewKind,
        file.deleted,
        file.deletedAt,
        file.uploadedAt,
      ],
    );
    return rowToFile(res.rows[0]);
  }

  async findFileById(roomId: string, fileId: string): Promise<StoredRoomFile | undefined> {
    const res = await this.pool.query<FileRow>(
      `SELECT id, room_id, storage_key, original_name, extension, size_bytes,
              mime_type, uploader_role, uploader_user_id, note, message_id,
              preview_kind, deleted, deleted_at, uploaded_at
       FROM room_files
       WHERE room_id = $1 AND id = $2 AND deleted = false`,
      [roomId, fileId],
    );
    return res.rows[0] ? rowToFile(res.rows[0]) : undefined;
  }

  async findFilesByIds(roomId: string, fileIds: string[]): Promise<StoredRoomFile[]> {
    if (fileIds.length === 0) return [];
    const res = await this.pool.query<FileRow>(
      `SELECT id, room_id, storage_key, original_name, extension, size_bytes,
              mime_type, uploader_role, uploader_user_id, note, message_id,
              preview_kind, deleted, deleted_at, uploaded_at
       FROM room_files
       WHERE room_id = $1 AND id = ANY($2::text[]) AND deleted = false`,
      [roomId, fileIds],
    );
    return res.rows.map(rowToFile);
  }

  async listFiles(
    roomId: string,
    query: ListRoomFilesQuery,
  ): Promise<{ items: StoredRoomFile[]; nextCursor: string | null }> {
    const limit = Math.min(Math.max(query.limit ?? 50, 1), 100);
    const params: unknown[] = [roomId];
    const conditions: string[] = ["room_id = $1", "deleted = false"];

    if (query.q?.trim()) {
      params.push(`%${query.q.trim()}%`);
      conditions.push(
        `(original_name ILIKE $${params.length} OR COALESCE(note, '') ILIKE $${params.length} OR extension ILIKE $${params.length})`,
      );
    }
    if (query.uploaderRole) {
      params.push(query.uploaderRole);
      conditions.push(`uploader_role = $${params.length}`);
    }
    if (query.from && Number.isFinite(Date.parse(query.from))) {
      params.push(new Date(query.from).toISOString());
      conditions.push(`uploaded_at >= $${params.length}`);
    }
    if (query.to && Number.isFinite(Date.parse(query.to))) {
      params.push(new Date(query.to).toISOString());
      conditions.push(`uploaded_at <= $${params.length}`);
    }
    if (query.cursor) {
      const cursorFile = await this.findFileById(roomId, query.cursor);
      if (cursorFile) {
        params.push(cursorFile.uploadedAt, cursorFile.id);
        conditions.push(
          `(uploaded_at < $${params.length - 1} OR (uploaded_at = $${params.length - 1} AND id < $${params.length}))`,
        );
      }
    }

    params.push(limit + 1);
    const res = await this.pool.query<FileRow>(
      `SELECT id, room_id, storage_key, original_name, extension, size_bytes,
              mime_type, uploader_role, uploader_user_id, note, message_id,
              preview_kind, deleted, deleted_at, uploaded_at
       FROM room_files
       WHERE ${conditions.join(" AND ")}
       ORDER BY uploaded_at DESC, id DESC
       LIMIT $${params.length}`,
      params,
    );

    const hasMore = res.rows.length > limit;
    const page = hasMore ? res.rows.slice(0, limit) : res.rows;
    const nextCursor = hasMore ? page[page.length - 1]?.id ?? null : null;

    return {
      items: page.map(rowToFile),
      nextCursor,
    };
  }

  async markFileDeleted(
    roomId: string,
    fileId: string,
    deletedAt: string,
  ): Promise<StoredRoomFile | undefined> {
    const res = await this.pool.query<FileRow>(
      `UPDATE room_files
       SET deleted = true, deleted_at = $3
       WHERE room_id = $1 AND id = $2 AND deleted = false
       RETURNING id, room_id, storage_key, original_name, extension, size_bytes,
                 mime_type, uploader_role, uploader_user_id, note, message_id,
                 preview_kind, deleted, deleted_at, uploaded_at`,
      [roomId, fileId, deletedAt],
    );
    return res.rows[0] ? rowToFile(res.rows[0]) : undefined;
  }

  async attachFilesToMessage(roomId: string, fileIds: string[], messageId: string): Promise<void> {
    if (fileIds.length === 0) return;
    await this.pool.query(
      `UPDATE room_files
       SET message_id = COALESCE(message_id, $3)
       WHERE room_id = $1 AND id = ANY($2::text[]) AND deleted = false`,
      [roomId, fileIds, messageId],
    );
  }

  async getRoomUsageBytes(roomId: string): Promise<number> {
    const res = await this.pool.query<{ total: string | number }>(
      `SELECT COALESCE(SUM(size_bytes), 0)::bigint AS total
       FROM room_files
       WHERE room_id = $1 AND deleted = false`,
      [roomId],
    );
    return Number(res.rows[0]?.total ?? 0);
  }

  async listChecklist(roomId: string): Promise<ChecklistItem[]> {
    const res = await this.pool.query<ChecklistRow>(
      `SELECT id, label, done, updated_at
       FROM room_checklist_items
       WHERE room_id = $1
       ORDER BY sort_order ASC, id ASC`,
      [roomId],
    );
    return res.rows.map((row) => ({
      id: row.id,
      label: row.label,
      done: Boolean(row.done),
      updatedAt: toIsoString(row.updated_at),
    }));
  }

  async replaceChecklist(roomId: string, items: ChecklistItem[]): Promise<ChecklistItem[]> {
    return this.pool.withTransaction(async () => {
      await this.pool.query(`DELETE FROM room_checklist_items WHERE room_id = $1`, [roomId]);
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        await this.pool.query(
          `INSERT INTO room_checklist_items (id, room_id, sort_order, label, done, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [item.id, roomId, i, item.label, item.done, item.updatedAt],
        );
      }
      return this.listChecklist(roomId);
    });
  }

  async listPins(roomId: string): Promise<StoredRoomPin[]> {
    const res = await this.pool.query<PinRow>(
      `SELECT id, room_id, target_type, target_id, label, pinned_by_role, pinned_by_user_id, pinned_at
       FROM room_pins
       WHERE room_id = $1
       ORDER BY pinned_at DESC`,
      [roomId],
    );
    return res.rows.map(rowToPin);
  }

  async findPinById(roomId: string, pinId: string): Promise<StoredRoomPin | undefined> {
    const res = await this.pool.query<PinRow>(
      `SELECT id, room_id, target_type, target_id, label, pinned_by_role, pinned_by_user_id, pinned_at
       FROM room_pins
       WHERE room_id = $1 AND id = $2`,
      [roomId, pinId],
    );
    return res.rows[0] ? rowToPin(res.rows[0]) : undefined;
  }

  async createPin(input: CreateRoomPinRecordInput): Promise<StoredRoomPin> {
    const res = await this.pool.query<PinRow>(
      `INSERT INTO room_pins (
         id, room_id, target_type, target_id, label,
         pinned_by_role, pinned_by_user_id, pinned_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (room_id, target_type, target_id)
       DO UPDATE SET label = EXCLUDED.label
       RETURNING id, room_id, target_type, target_id, label, pinned_by_role, pinned_by_user_id, pinned_at`,
      [
        input.id,
        input.roomId,
        input.targetType,
        input.targetId,
        input.label,
        input.pinnedByRole,
        input.pinnedByUserId,
        input.pinnedAt,
      ],
    );
    return rowToPin(res.rows[0]);
  }

  async deletePin(roomId: string, pinId: string): Promise<boolean> {
    const res = await this.pool.query(
      `DELETE FROM room_pins WHERE room_id = $1 AND id = $2`,
      [roomId, pinId],
    );
    return (res.rowCount ?? 0) > 0;
  }

  async deletePinsByTarget(
    roomId: string,
    targetType: "message" | "file",
    targetId: string,
  ): Promise<void> {
    await this.pool.query(
      `DELETE FROM room_pins WHERE room_id = $1 AND target_type = $2 AND target_id = $3`,
      [roomId, targetType, targetId],
    );
  }

  async recordAccessLog(log: RoomAccessLogRecord): Promise<RoomAccessLogRecord> {
    const res = await this.pool.query<AccessLogRow>(
      `INSERT INTO room_access_logs (
         id, room_id, booking_id, actor_user_id, actor_role, action, metadata_json, created_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)
       RETURNING id, room_id, booking_id, actor_user_id, actor_role, action, metadata_json, created_at`,
      [
        log.id,
        log.roomId,
        log.bookingId,
        log.actorUserId,
        log.actorRole,
        log.action,
        JSON.stringify(log.metadata),
        log.createdAt,
      ],
    );
    const row = res.rows[0];
    return {
      id: row.id,
      roomId: row.room_id,
      bookingId: row.booking_id,
      actorUserId: row.actor_user_id,
      actorRole: row.actor_role,
      action: row.action,
      metadata: row.metadata_json ?? {},
      createdAt: toIsoString(row.created_at),
    };
  }

  async listAccessLogsByBooking(bookingId: string): Promise<RoomAccessLogRecord[]> {
    const res = await this.pool.query<AccessLogRow>(
      `SELECT id, room_id, booking_id, actor_user_id, actor_role, action, metadata_json, created_at
       FROM room_access_logs
       WHERE booking_id = $1
       ORDER BY created_at DESC`,
      [bookingId],
    );
    return res.rows.map((row) => ({
      id: row.id,
      roomId: row.room_id,
      bookingId: row.booking_id,
      actorUserId: row.actor_user_id,
      actorRole: row.actor_role,
      action: row.action,
      metadata: row.metadata_json ?? {},
      createdAt: toIsoString(row.created_at),
    }));
  }
}

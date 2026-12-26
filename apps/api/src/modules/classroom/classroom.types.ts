import type {
  ChecklistItem,
  ParticipantRole,
  RoomAuthorRole,
  RoomFilePreviewKind,
  RoomPin,
  RoomPinTargetType,
} from "../../common/ports/checkin.types";

export const DELETED_MESSAGE_TOMBSTONE = "삭제된 메시지입니다." as const;
export const MAX_ROOM_PINS = 5 as const;

export interface LearningRoomRecord {
  id: string;
  bookingId: string;
  openedAt: string;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StoredRoomMessage {
  id: string;
  roomId: string;
  parentMessageId: string | null;
  authorRole: RoomAuthorRole;
  authorUserId: string;
  text: string;
  originalText: string;
  deleted: boolean;
  deletedAt: string | null;
  deletedBy: string | null;
  attachmentFileIds: string[];
  createdAt: string;
}

export interface StoredRoomFile {
  id: string;
  roomId: string;
  storageKey: string;
  name: string;
  extension: string;
  sizeBytes: number;
  mimeType: string;
  uploaderRole: ParticipantRole;
  uploaderUserId: string;
  note: string | null;
  messageId: string | null;
  previewKind: RoomFilePreviewKind;
  deleted: boolean;
  deletedAt: string | null;
  uploadedAt: string;
}

export interface StoredRoomPin extends RoomPin {
  roomId: string;
  pinnedByUserId: string;
}

export type RoomAccessAction =
  | "operator_view"
  | "message_deleted_audit"
  | "file_deleted_audit"
  | "download_url_issued";

export interface RoomAccessLogRecord {
  id: string;
  roomId: string | null;
  bookingId: string;
  actorUserId: string;
  actorRole: string;
  action: RoomAccessAction;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface ListRoomMessagesQuery {
  before?: string;
  limit?: number;
  q?: string;
}

export interface ListRoomFilesQuery {
  q?: string;
  uploaderRole?: ParticipantRole;
  from?: string;
  to?: string;
  limit?: number;
  cursor?: string;
}

export type ChecklistUpdateItemInput = {
  id?: string;
  label: string;
  done: boolean;
};

export type StoredChecklistItem = ChecklistItem & {
  roomId: string;
  sortOrder: number;
};

export type CreateRoomPinRecordInput = {
  id: string;
  roomId: string;
  targetType: RoomPinTargetType;
  targetId: string;
  label: string;
  pinnedByRole: ParticipantRole;
  pinnedByUserId: string;
  pinnedAt: string;
};

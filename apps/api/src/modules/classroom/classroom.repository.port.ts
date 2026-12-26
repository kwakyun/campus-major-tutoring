import type { ChecklistItem } from "../../common/ports/checkin.types";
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

export const CLASSROOM_REPOSITORY = Symbol("CLASSROOM_REPOSITORY");

export interface ClassroomRepositoryPort {
  findRoomById(roomId: string): Promise<LearningRoomRecord | undefined>;
  findRoomByBookingId(bookingId: string): Promise<LearningRoomRecord | undefined>;
  createRoom(room: LearningRoomRecord): Promise<LearningRoomRecord>;
  markRoomArchived(roomId: string, archivedAt: string): Promise<LearningRoomRecord | undefined>;

  createMessage(message: StoredRoomMessage): Promise<StoredRoomMessage>;
  findMessageById(roomId: string, messageId: string): Promise<StoredRoomMessage | undefined>;
  listMessages(
    roomId: string,
    query: ListRoomMessagesQuery,
  ): Promise<{ items: StoredRoomMessage[]; nextCursor: string | null }>;
  getReplyStats(
    roomId: string,
    parentIds: string[],
  ): Promise<Map<string, { replyCount: number; lastReplyAt: string | null }>>;
  softDeleteMessage(
    roomId: string,
    messageId: string,
    tombstoneText: string,
    deletedBy: string,
    deletedAt: string,
  ): Promise<StoredRoomMessage | undefined>;

  toggleReaction(
    roomId: string,
    messageId: string,
    userId: string,
    reactionType: "ack",
  ): Promise<{ ack: number; reactedByMe: boolean }>;
  getReactionsForMessages(
    roomId: string,
    messageIds: string[],
    viewerUserId: string,
  ): Promise<Map<string, { ack: number; reactedByMe: boolean }>>;

  createFile(file: StoredRoomFile): Promise<StoredRoomFile>;
  findFileById(roomId: string, fileId: string): Promise<StoredRoomFile | undefined>;
  findFilesByIds(roomId: string, fileIds: string[]): Promise<StoredRoomFile[]>;
  listFiles(
    roomId: string,
    query: ListRoomFilesQuery,
  ): Promise<{ items: StoredRoomFile[]; nextCursor: string | null }>;
  markFileDeleted(
    roomId: string,
    fileId: string,
    deletedAt: string,
  ): Promise<StoredRoomFile | undefined>;
  attachFilesToMessage(roomId: string, fileIds: string[], messageId: string): Promise<void>;
  getRoomUsageBytes(roomId: string): Promise<number>;

  listChecklist(roomId: string): Promise<ChecklistItem[]>;
  replaceChecklist(roomId: string, items: ChecklistItem[]): Promise<ChecklistItem[]>;

  listPins(roomId: string): Promise<StoredRoomPin[]>;
  findPinById(roomId: string, pinId: string): Promise<StoredRoomPin | undefined>;
  createPin(input: CreateRoomPinRecordInput): Promise<StoredRoomPin>;
  deletePin(roomId: string, pinId: string): Promise<boolean>;
  deletePinsByTarget(roomId: string, targetType: "message" | "file", targetId: string): Promise<void>;

  recordAccessLog(log: RoomAccessLogRecord): Promise<RoomAccessLogRecord>;
  listAccessLogsByBooking(bookingId: string): Promise<RoomAccessLogRecord[]>;
}

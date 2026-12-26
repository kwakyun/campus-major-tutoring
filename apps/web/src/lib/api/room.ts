import { apiEndpoint } from "../generated/api-operations";
import { ApiError, getApiBaseUrl, parseErrorBody, request } from "./http";
import type {
  CheckInRecord,
  CheckInStatusView,
  CompletionConfirmationRecord,
  CompletionStatusView,
  CreateRoomMessageInput,
  CreateRoomPinInput,
  DeleteRoomPinResponse,
  LearningRoomView,
  ParticipantRole,
  RoomFile,
  RoomFileDownloadUrlResponse,
  RoomFileListResponse,
  RoomMessage,
  RoomMessageListResponse,
  RoomPin,
  RoomRecordsView,
  SubmitCheckInInput,
  SubmitCompletionConfirmationInput,
  UpdateRoomChecklistInput,
} from "./v5-types";

// ==========================================
// 1. 학습방 메타 · 메시지 · 자료함 · 수업 기록 (V5-D)
// ==========================================

export async function getBookingRoom(bookingId: string): Promise<LearningRoomView> {
  return request<LearningRoomView>(apiEndpoint("GET /bookings/{id}/room", { id: bookingId }));
}

export interface ListRoomMessagesParams {
  before?: string;
  limit?: number;
  q?: string;
}

export async function listRoomMessages(
  roomId: string,
  params?: ListRoomMessagesParams,
): Promise<RoomMessageListResponse> {
  const query = new URLSearchParams();
  if (params?.before) query.set("before", params.before);
  if (params?.limit) query.set("limit", String(params.limit));
  if (params?.q?.trim()) query.set("q", params.q.trim());
  return request<RoomMessageListResponse>(
    apiEndpoint("GET /rooms/{roomId}/messages", { roomId }),
    {},
    query.toString(),
  );
}

export async function createRoomMessage(
  roomId: string,
  input: CreateRoomMessageInput,
): Promise<RoomMessage> {
  return request<RoomMessage>(apiEndpoint("POST /rooms/{roomId}/messages", { roomId }), {
    body: JSON.stringify(input),
  });
}

export async function deleteRoomMessage(
  roomId: string,
  messageId: string,
): Promise<RoomMessage> {
  return request<RoomMessage>(
    apiEndpoint("DELETE /rooms/{roomId}/messages/{messageId}", { roomId, messageId }),
  );
}

export async function toggleRoomMessageAck(
  roomId: string,
  messageId: string,
): Promise<RoomMessage> {
  return request<RoomMessage>(
    apiEndpoint("POST /rooms/{roomId}/messages/{messageId}/reactions", { roomId, messageId }),
    {
      body: JSON.stringify({ type: "ack" }),
    },
  );
}

export interface ListRoomFilesParams {
  q?: string;
  uploaderRole?: ParticipantRole;
  from?: string;
  to?: string;
  limit?: number;
  cursor?: string;
}

export async function listRoomFiles(
  roomId: string,
  params?: ListRoomFilesParams,
): Promise<RoomFileListResponse> {
  const query = new URLSearchParams();
  if (params?.q?.trim()) query.set("q", params.q.trim());
  if (params?.uploaderRole) query.set("uploaderRole", params.uploaderRole);
  if (params?.from) query.set("from", params.from);
  if (params?.to) query.set("to", params.to);
  if (params?.limit) query.set("limit", String(params.limit));
  if (params?.cursor) query.set("cursor", params.cursor);
  return request<RoomFileListResponse>(
    apiEndpoint("GET /rooms/{roomId}/files", { roomId }),
    {},
    query.toString(),
  );
}

export async function uploadRoomFile(
  roomId: string,
  file: File,
  options?: { note?: string; messageId?: string },
): Promise<RoomFile> {
  const endpoint = apiEndpoint("POST /rooms/{roomId}/files", { roomId });
  const formData = new FormData();
  formData.append("file", file);
  if (options?.note?.trim()) {
    formData.append("note", options.note.trim());
  }
  if (options?.messageId?.trim()) {
    formData.append("messageId", options.messageId.trim());
  }

  const response = await fetch(`${getApiBaseUrl()}${endpoint.path}`, {
    method: endpoint.method,
    credentials: "include",
    cache: "no-store",
    body: formData,
  });

  if (!response.ok) {
    const { code, message } = await parseErrorBody(response);
    throw new ApiError(response.status, code, message);
  }

  return (await response.json()) as RoomFile;
}

export async function getRoomFileDownloadUrl(
  roomId: string,
  fileId: string,
): Promise<RoomFileDownloadUrlResponse> {
  return request<RoomFileDownloadUrlResponse>(
    apiEndpoint("GET /rooms/{roomId}/files/{fileId}/download-url", { roomId, fileId }),
  );
}

export function resolveSignedDownloadHref(signedUrl: string, forceDownload = false): string {
  const base = signedUrl.startsWith("/") ? `${getApiBaseUrl()}${signedUrl}` : signedUrl;
  if (!forceDownload || !signedUrl.startsWith("/")) {
    return base;
  }
  const sep = base.includes("?") ? "&" : "?";
  return `${base}${sep}disposition=attachment`;
}

export async function deleteRoomFile(roomId: string, fileId: string): Promise<RoomFile> {
  return request<RoomFile>(
    apiEndpoint("DELETE /rooms/{roomId}/files/{fileId}", { roomId, fileId }),
  );
}

export async function getRoomRecords(roomId: string): Promise<RoomRecordsView> {
  return request<RoomRecordsView>(apiEndpoint("GET /rooms/{roomId}/records", { roomId }));
}

export async function updateRoomChecklist(
  roomId: string,
  input: UpdateRoomChecklistInput,
): Promise<RoomRecordsView> {
  return request<RoomRecordsView>(
    apiEndpoint("PUT /rooms/{roomId}/records/checklist", { roomId }),
    {
      body: JSON.stringify(input),
    },
  );
}

export async function createRoomPin(
  roomId: string,
  input: CreateRoomPinInput,
): Promise<RoomPin> {
  return request<RoomPin>(apiEndpoint("POST /rooms/{roomId}/records/pins", { roomId }), {
    body: JSON.stringify(input),
  });
}

export async function deleteRoomPin(
  roomId: string,
  pinId: string,
): Promise<DeleteRoomPinResponse> {
  return request<DeleteRoomPinResponse>(
    apiEndpoint("DELETE /rooms/{roomId}/records/pins/{pinId}", { roomId, pinId }),
  );
}

// ==========================================
// 2. 체크인 · 원탭 완료 확인 (V5-C HTTP API 직접 호출)
// ==========================================

export async function getBookingCheckInStatus(bookingId: string): Promise<CheckInStatusView> {
  return request<CheckInStatusView>(
    apiEndpoint("GET /bookings/{id}/check-ins/status", { id: bookingId }),
  );
}

export async function submitBookingCheckIn(
  bookingId: string,
  input: SubmitCheckInInput,
): Promise<CheckInRecord> {
  return request<CheckInRecord>(apiEndpoint("POST /bookings/{id}/check-ins", { id: bookingId }), {
    body: JSON.stringify(input),
  });
}

export async function getBookingCompletionStatus(
  bookingId: string,
): Promise<CompletionStatusView> {
  return request<CompletionStatusView>(
    apiEndpoint("GET /bookings/{id}/completion-status", { id: bookingId }),
  );
}

export async function submitCompletionConfirmation(
  bookingId: string,
  input: SubmitCompletionConfirmationInput,
): Promise<CompletionConfirmationRecord> {
  return request<CompletionConfirmationRecord>(
    apiEndpoint("POST /sessions/{id}/completion-confirmations", { id: bookingId }),
    {
      body: JSON.stringify(input),
    },
  );
}

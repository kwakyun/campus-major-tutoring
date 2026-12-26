"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Button } from "@campus-major-tutoring/ui";
import { useOptionalAuth } from "../../../components/auth-provider";
import { ApiError } from "../../../lib/api/http";
import {
  createRoomMessage,
  createRoomPin,
  deleteRoomFile,
  deleteRoomMessage,
  deleteRoomPin,
  getBookingCheckInStatus,
  getBookingCompletionStatus,
  getBookingRoom,
  getRoomFileDownloadUrl,
  getRoomRecords,
  listRoomFiles,
  listRoomMessages,
  resolveSignedDownloadHref,
  submitBookingCheckIn,
  submitCompletionConfirmation,
  toggleRoomMessageAck,
  updateRoomChecklist,
  uploadRoomFile,
} from "../../../lib/api/room";
import type {
  CheckInStatusView,
  CompletionStatusView,
  LearningRoomState,
  LearningRoomView,
  ParticipantRole,
  RoomFile,
  RoomMessage,
  RoomRecordsView,
} from "../../../lib/api/v5-types";
import "./rooms.css";

type SectionTab = "chat" | "files" | "records";

const PINNED_NOTICE_MAIN =
  "수업 시작 5분 전에 시작 코드가 표시돼요. 외부 메신저·직거래는 이용할 수 없어요.";
const PINNED_NOTICE_EVIDENCE = "자료와 대화는 분쟁 시 증거로 보관됩니다.";

function getStatePillLabel(state: LearningRoomState): string {
  switch (state) {
    case "active":
      return "결제 완료 · 에스크로 보관 중";
    case "archived":
      return "읽기 전용 아카이브";
    case "frozen":
      return "분쟁 스냅샷 동결";
    case "locked":
    default:
      return "결제 전 잠금";
  }
}

function formatBytesToMb(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb >= 10) return `${mb.toFixed(1)}MB`;
  return `${mb.toFixed(2)}MB`;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" });
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("ko-KR", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatSixDigitCode(code: string): string {
  const cleaned = code.replace(/\s+/g, "");
  if (cleaned.length === 6) {
    return `${cleaned.slice(0, 3)} ${cleaned.slice(3)}`;
  }
  return cleaned;
}

interface MessageSegment {
  type: "text" | "code";
  lang?: string;
  content: string;
}

function parseCodeSegments(text: string): MessageSegment[] {
  const segments: MessageSegment[] = [];
  const regex = /```([a-zA-Z0-9_+-]*)\n?([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: "text", content: text.slice(lastIndex, match.index) });
    }
    segments.push({
      type: "code",
      lang: match[1] || "code",
      content: match[2].replace(/\n$/, ""),
    });
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    segments.push({ type: "text", content: text.slice(lastIndex) });
  }
  return segments.length > 0 ? segments : [{ type: "text", content: text }];
}

function MessageBodyWithCode({
  text,
  copiedKey,
  onCopyCode,
  messageId,
}: {
  text: string;
  copiedKey: string | null;
  onCopyCode: (key: string, code: string) => void;
  messageId: string;
}) {
  const segments = useMemo(() => parseCodeSegments(text), [text]);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
      {segments.map((seg, idx) => {
        if (seg.type === "code") {
          const key = `${messageId}-${idx}`;
          const isCopied = copiedKey === key;
          return (
            <div key={key} className="cmt-room-code-block">
              <div className="cmt-room-code-block__head">
                <span>{seg.lang || "code"}</span>
                <button
                  type="button"
                  onClick={() => onCopyCode(key, seg.content)}
                  style={{
                    border: "1px solid rgba(255,255,255,0.28)",
                    background: "transparent",
                    color: "inherit",
                    borderRadius: "9999px",
                    padding: "2px 10px",
                    fontSize: "0.75rem",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  {isCopied ? "복사됨" : "복사"}
                </button>
              </div>
              <pre className="cmt-room-code-block__pre">
                <code>{seg.content}</code>
              </pre>
            </div>
          );
        }
        return (
          <p key={`${messageId}-t-${idx}`} className="cmt-room-msg__text">
            {seg.content}
          </p>
        );
      })}
    </div>
  );
}

export default function LearningRoomPage() {
  const params = useParams();
  const bookingId = typeof params?.bookingId === "string" ? params.bookingId : "";
  const { user, isLoading: authLoading } = useOptionalAuth();

  const [activeTab, setActiveTab] = useState<SectionTab>("chat");
  const [room, setRoom] = useState<LearningRoomView | null>(null);
  const [messages, setMessages] = useState<RoomMessage[]>([]);
  const [files, setFiles] = useState<RoomFile[]>([]);
  const [records, setRecords] = useState<RoomRecordsView | null>(null);
  const [checkInStatus, setCheckInStatus] = useState<CheckInStatusView | null>(null);
  const [completionStatus, setCompletionStatus] = useState<CompletionStatusView | null>(null);
  const [safetyUnavailable, setSafetyUnavailable] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // 채팅 입력 · 검색 · 스레드 상태
  const [messageInput, setMessageInput] = useState("");
  const [chatSearchQuery, setChatSearchQuery] = useState("");
  const [showChatSearch, setShowChatSearch] = useState(false);
  const [openThreadId, setOpenThreadId] = useState<string | null>(null);
  const [threadReplyInput, setThreadReplyInput] = useState("");
  const [copiedCodeKey, setCopiedCodeKey] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);

  // 자료함 검색 · 업로드 · 미리보기 상태
  const [fileSearchQuery, setFileSearchQuery] = useState("");
  const [fileUploaderFilter, setFileUploaderFilter] = useState<"" | ParticipantRole>("");
  const [uploadNote, setUploadNote] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [previewFile, setPreviewFile] = useState<{
    file: RoomFile;
    url: string;
    textContent?: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // 수업 기록 (체크인 · 완료 · 체크리스트)
  const [startCodeInput, setStartCodeInput] = useState("");
  const [endCodeInput, setEndCodeInput] = useState("");
  const [newChecklistLabel, setNewChecklistLabel] = useState("");
  const [isSafetySubmitting, setIsSafetySubmitting] = useState(false);

  const loadSafetyStatus = useCallback(async (targetBookingId: string) => {
    try {
      const [ci, comp] = await Promise.all([
        getBookingCheckInStatus(targetBookingId),
        getBookingCompletionStatus(targetBookingId),
      ]);
      setCheckInStatus(ci);
      setCompletionStatus(comp);
      setSafetyUnavailable(false);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 501 || err.status === 404)) {
        setSafetyUnavailable(true);
      }
    }
  }, []);

  const loadRoomData = useCallback(async () => {
    if (!bookingId || !user) return;
    setErrorText(null);

    try {
      const roomView = await getBookingRoom(bookingId);
      setRoom(roomView);

      if (roomView.roomId && roomView.state !== "locked") {
        const [msgRes, fileRes, recRes] = await Promise.all([
          listRoomMessages(roomView.roomId, {
            q: chatSearchQuery.trim() || undefined,
            limit: 100,
          }),
          listRoomFiles(roomView.roomId, {
            q: fileSearchQuery.trim() || undefined,
            uploaderRole: fileUploaderFilter || undefined,
            limit: 100,
          }),
          getRoomRecords(roomView.roomId),
        ]);
        setMessages(msgRes.items);
        setFiles(fileRes.items);
        setRecords(recRes);
        void loadSafetyStatus(bookingId);
      }
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : "학습방 정보를 불러오지 못했습니다.");
    }
  }, [bookingId, user, chatSearchQuery, fileSearchQuery, fileUploaderFilter, loadSafetyStatus]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setIsLoading(false);
      return;
    }
    let mounted = true;
    setIsLoading(true);
    loadRoomData().finally(() => {
      if (mounted) setIsLoading(false);
    });
    return () => {
      mounted = false;
    };
  }, [authLoading, user, loadRoomData]);

  const isWritable = room?.state === "active";

  // 스레드 묶음 계산
  const { rootMessages, repliesByParent } = useMemo(() => {
    const roots: RoomMessage[] = [];
    const byParent = new Map<string, RoomMessage[]>();
    for (const msg of messages) {
      if (msg.parentMessageId) {
        const arr = byParent.get(msg.parentMessageId) ?? [];
        arr.push(msg);
        byParent.set(msg.parentMessageId, arr);
      } else {
        roots.push(msg);
      }
    }
    return { rootMessages: roots, repliesByParent: byParent };
  }, [messages]);

  const handleCopyCode = async (key: string, code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCodeKey(key);
      setTimeout(() => {
        setCopiedCodeKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      setStatusNotice("클립보드 복사를 지원하지 않는 환경입니다.");
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!room?.roomId || !isWritable || !messageInput.trim() || isSending) return;

    setIsSending(true);
    setErrorText(null);
    setStatusNotice(null);
    try {
      const created = await createRoomMessage(room.roomId, {
        text: messageInput.trim(),
      });
      setMessages((prev) => [...prev, created]);
      setMessageInput("");
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : "메시지를 전송하지 못했습니다.");
    } finally {
      setIsSending(false);
    }
  };

  const handleSendThreadReply = async (parentMessageId: string) => {
    if (!room?.roomId || !isWritable || !threadReplyInput.trim() || isSending) return;
    setIsSending(true);
    setErrorText(null);
    try {
      await createRoomMessage(room.roomId, {
        text: threadReplyInput.trim(),
        parentMessageId,
      });
      setThreadReplyInput("");
      await loadRoomData();
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : "스레드 답글을 작성하지 못했습니다.");
    } finally {
      setIsSending(false);
    }
  };

  const handleDeleteMessage = async (messageId: string) => {
    if (!room?.roomId || !isWritable) return;
    setErrorText(null);
    try {
      const updated = await deleteRoomMessage(room.roomId, messageId);
      setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      setStatusNotice("메시지가 삭제 처리되었습니다(분쟁 감사 로그에 원문 보존).");
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : "메시지를 삭제하지 못했습니다.");
    }
  };

  const handleToggleAck = async (messageId: string) => {
    if (!room?.roomId || !isWritable) return;
    setErrorText(null);
    try {
      const updated = await toggleRoomMessageAck(room.roomId, messageId);
      setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : "확인 리액션을 처리하지 못했습니다.");
    }
  };

  const handleUploadSingleFile = useCallback(
    async (file: File) => {
      if (!room?.roomId || !isWritable) return;
      setIsUploading(true);
      setErrorText(null);
      setStatusNotice(null);
      try {
        const uploaded = await uploadRoomFile(room.roomId, file, {
          note: uploadNote.trim() || undefined,
        });
        setUploadNote("");
        setFiles((prev) => [uploaded, ...prev]);
        const updatedRecords = await getRoomRecords(room.roomId);
        setRecords(updatedRecords);
        setRoom((prev) => (prev ? { ...prev, usageBytes: updatedRecords.usageBytes } : prev));
        setStatusNotice(`'${uploaded.name}' 파일이 자료함에 안전하게 업로드되었습니다.`);
      } catch (err) {
        setErrorText(err instanceof Error ? err.message : "파일 업로드에 실패했습니다.");
      } finally {
        setIsUploading(false);
      }
    },
    [room?.roomId, isWritable, uploadNote],
  );

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (selected) {
      void handleUploadSingleFile(selected);
    }
    e.target.value = "";
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (!isWritable) return;
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) {
      void handleUploadSingleFile(dropped);
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    if (!isWritable) return;
    const pastedFile = e.clipboardData.files?.[0];
    if (pastedFile) {
      e.preventDefault();
      void handleUploadSingleFile(pastedFile);
    }
  };

  const handleOpenPreview = async (file: RoomFile) => {
    if (!room?.roomId) return;
    setErrorText(null);
    try {
      const signed = await getRoomFileDownloadUrl(room.roomId, file.id);
      const href = resolveSignedDownloadHref(signed.url, false);
      if (file.previewKind === "text") {
        const res = await fetch(href, { credentials: "include" });
        const textContent = res.ok ? await res.text() : "미리보기를 불러올 수 없습니다.";
        setPreviewFile({ file, url: href, textContent });
      } else {
        setPreviewFile({ file, url: href });
      }
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : "파일 미리보기 URL을 발급하지 못했습니다.");
    }
  };

  const handleDownloadFile = async (fileId: string) => {
    if (!room?.roomId) return;
    setErrorText(null);
    try {
      const signed = await getRoomFileDownloadUrl(room.roomId, fileId);
      const href = resolveSignedDownloadHref(signed.url, true);
      window.open(href, "_blank", "noopener,noreferrer");
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : "다운로드 URL을 발급하지 못했습니다.");
    }
  };

  const handleDeleteFile = async (fileId: string) => {
    if (!room?.roomId || !isWritable) return;
    setErrorText(null);
    try {
      await deleteRoomFile(room.roomId, fileId);
      setFiles((prev) => prev.filter((f) => f.id !== fileId));
      const updatedRecords = await getRoomRecords(room.roomId);
      setRecords(updatedRecords);
      setRoom((prev) => (prev ? { ...prev, usageBytes: updatedRecords.usageBytes } : prev));
      setStatusNotice("파일을 삭제했습니다.");
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : "파일을 삭제하지 못했습니다.");
    }
  };

  const handleToggleChecklistItem = async (itemId: string) => {
    if (!room?.roomId || !records || !isWritable) return;
    setErrorText(null);
    try {
      const nextItems = records.checklist.map((item) => ({
        id: item.id,
        label: item.label,
        done: item.id === itemId ? !item.done : item.done,
      }));
      const updated = await updateRoomChecklist(room.roomId, { items: nextItems });
      setRecords(updated);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : "체크리스트를 저장하지 못했습니다.");
    }
  };

  const handleAddChecklistItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!room?.roomId || !records || !isWritable || !newChecklistLabel.trim()) return;
    setErrorText(null);
    try {
      const nextItems = [
        ...records.checklist.map((item) => ({
          id: item.id,
          label: item.label,
          done: item.done,
        })),
        { label: newChecklistLabel.trim(), done: false },
      ];
      const updated = await updateRoomChecklist(room.roomId, { items: nextItems });
      setRecords(updated);
      setNewChecklistLabel("");
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : "체크리스트 항목을 추가하지 못했습니다.");
    }
  };

  const handlePinTarget = async (targetType: "message" | "file", targetId: string) => {
    if (!room?.roomId || !isWritable) return;
    setErrorText(null);
    try {
      await createRoomPin(room.roomId, { targetType, targetId });
      const updated = await getRoomRecords(room.roomId);
      setRecords(updated);
      setStatusNotice("고정 자료(Pin)에 추가되었습니다.");
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : "고정 항목을 추가하지 못했습니다.");
    }
  };

  const handleUnpin = async (pinId: string) => {
    if (!room?.roomId || !isWritable) return;
    setErrorText(null);
    try {
      await deleteRoomPin(room.roomId, pinId);
      const updated = await getRoomRecords(room.roomId);
      setRecords(updated);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : "고정을 해제하지 못했습니다.");
    }
  };

  const handleSubmitCheckIn = async (kind: "start" | "end") => {
    const code = (kind === "start" ? startCodeInput : endCodeInput).replace(/\s+/g, "");
    if (!bookingId || code.length !== 6 || isSafetySubmitting) {
      setErrorText("6자리 체크인 코드를 입력해주세요.");
      return;
    }
    setIsSafetySubmitting(true);
    setErrorText(null);
    try {
      await submitBookingCheckIn(bookingId, { kind, code });
      if (kind === "start") setStartCodeInput("");
      else setEndCodeInput("");
      setStatusNotice(kind === "start" ? "시작 체크인이 완료되었습니다." : "종료 체크인이 완료되었습니다.");
      await loadSafetyStatus(bookingId);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : "체크인 처리에 실패했습니다.");
    } finally {
      setIsSafetySubmitting(false);
    }
  };

  const handleCompletionDecision = async (decision: "positive" | "issue") => {
    if (!bookingId || isSafetySubmitting) return;
    setIsSafetySubmitting(true);
    setErrorText(null);
    try {
      await submitCompletionConfirmation(bookingId, { decision });
      setStatusNotice(
        decision === "positive"
          ? "수업 정상 진행 확인을 기록했습니다."
          : "문제 신고가 접수되어 운영 검토 대기열에 전달됩니다.",
      );
      await loadSafetyStatus(bookingId);
      await loadRoomData();
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : "완료 확인 처리에 실패했습니다.");
    } finally {
      setIsSafetySubmitting(false);
    }
  };

  const insertCodeTemplate = () => {
    setMessageInput((prev) => `${prev}${prev ? "\n" : ""}\`\`\`py\n# 코드를 입력하세요\n\`\`\``);
  };

  if (!authLoading && !user) {
    return (
      <div className="cmt-empty-state" style={{ marginTop: "32px" }}>
        <h1 style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--ink)", margin: 0 }}>
          로그인 후 1:1 학습방에 입장할 수 있어요
        </h1>
        <p style={{ color: "var(--ink-2)", fontSize: "0.9375rem", margin: 0 }}>
          예약 참여자 본인만 학습방 대화와 자료함에 접근할 수 있습니다.
        </p>
        <Link href={`/login?next=${encodeURIComponent(`/rooms/${bookingId}`)}`}>
          <Button variant="primary">로그인하러 가기</Button>
        </Link>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div style={{ padding: "56px 0", textAlign: "center", color: "var(--ink-2)" }}>
        1:1 학습방을 불러오는 중입니다...
      </div>
    );
  }

  if (!room) {
    return (
      <div className="cmt-empty-state" style={{ marginTop: "32px" }}>
        <h1 style={{ fontSize: "1.2rem", fontWeight: 700, color: "var(--ink)", margin: 0 }}>
          학습방을 열 수 없습니다
        </h1>
        <p style={{ color: "var(--ink-2)", fontSize: "0.9375rem", margin: 0 }}>
          {errorText ?? "예약 참여 권한을 확인해주세요."}
        </p>
        <Link href="/student/my-classes">
          <Button variant="secondary">내 수업으로 돌아가기</Button>
        </Link>
      </div>
    );
  }

  // 결제 전 잠금 화면
  if (room.state === "locked") {
    return (
      <div className="cmt-room-shell">
        <div className="cmt-room-side-card" style={{ maxWidth: "640px", margin: "24px auto", width: "100%" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
            <span className="cmt-room-state-pill cmt-room-state-pill--locked">
              <span className="material-symbols-outlined" style={{ fontSize: "15px" }} aria-hidden="true">
                lock
              </span>
              {getStatePillLabel("locked")}
            </span>
            <span style={{ fontSize: "0.875rem", fontWeight: 600, color: "var(--ink)", fontVariantNumeric: "tabular-nums" }}>
              총 {room.totalAmount.toLocaleString()}원
            </span>
          </div>

          <h1 style={{ fontSize: "1.35rem", fontWeight: 700, color: "var(--ink)", margin: 0 }}>
            {room.courseTitle}
          </h1>
          <p style={{ fontSize: "0.9375rem", color: "var(--ink-2)", margin: 0 }}>
            결제가 완료되면 1:1 학습방이 자동으로 열리고, 자료함 파일 첨부와 체크인·수업 기록 기능을 이용할 수 있어요.
          </p>

          <div className="cmt-room-notice-card">
            <p className="cmt-room-notice-card__text">{PINNED_NOTICE_MAIN}</p>
            <p className="cmt-room-notice-card__text">{PINNED_NOTICE_EVIDENCE}</p>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
            <Link href={`/bookings/${encodeURIComponent(room.bookingId)}/checkout`}>
              <Button variant="primary">에스크로 결제 진행하기</Button>
            </Link>
            <Link href="/student/my-classes">
              <Button variant="secondary">내 수업 목록</Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const usageBytes = records?.usageBytes ?? room.usageBytes;
  const maxRoomBytes = records?.maxRoomBytes ?? room.maxRoomBytes;
  const usagePercent = Math.min(100, Math.round((usageBytes / Math.max(maxRoomBytes, 1)) * 100));
  const checklist = records?.checklist ?? [];
  const checklistDoneCount = checklist.filter((c) => c.done).length;
  const checklistPercent =
    checklist.length > 0 ? Math.round((checklistDoneCount / checklist.length) * 100) : 0;
  const pins = records?.pins ?? [];

  const renderRecordsCards = () => (
    <div style={{ display: "flex", flexDirection: "column", gap: "14px", minWidth: 0 }}>
      {/* Card 1: 체크인 & 원탭 완료 확인 */}
      <section aria-labelledby="room-checkin-heading" className="cmt-room-side-card">
        <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
          <h2 id="room-checkin-heading" style={{ fontSize: "1rem", fontWeight: 700, color: "var(--ink)", margin: 0 }}>
            체크인
          </h2>
          <p style={{ fontSize: "0.8125rem", color: "var(--ink-2)", margin: 0 }}>
            6자리 코드로 시작·종료를 확인해요
          </p>
        </div>

        {safetyUnavailable && (
          <p style={{ fontSize: "0.8125rem", color: "var(--ink-3)", margin: 0 }}>
            체크인·완료 상태 API가 아직 활성화되지 않았습니다. 수업 시작 5분 전에 코드가 표시됩니다.
          </p>
        )}

        {/* 시작 코드 */}
        <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
            <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--ink-2)" }}>시작 코드</span>
            <span style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--positive)" }}>
              {checkInStatus?.start.completedAt ? "시작 완료" : "시작 5분 전 표시"}
            </span>
          </div>
          <div className="cmt-room-code-display">
            {checkInStatus?.start.code ? formatSixDigitCode(checkInStatus.start.code) : "— — —"}
          </div>
          {isWritable && (
            <div style={{ display: "flex", gap: "6px" }}>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={startCodeInput}
                onChange={(e) => setStartCodeInput(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="시작 6자리 입력"
                aria-label="시작 체크인 코드"
                style={{
                  flex: 1,
                  minWidth: 0,
                  padding: "8px 12px",
                  borderRadius: "9999px",
                  border: "1px solid var(--line-strong)",
                  fontSize: "0.875rem",
                  background: "var(--surface)",
                  color: "var(--ink)",
                }}
              />
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={isSafetySubmitting || startCodeInput.length !== 6}
                onClick={() => void handleSubmitCheckIn("start")}
              >
                확인
              </Button>
            </div>
          )}
        </div>

        {/* 종료 코드 */}
        <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
            <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--ink-2)" }}>종료 코드</span>
            <span style={{ fontSize: "0.75rem", color: "var(--ink-3)" }}>
              {checkInStatus?.end.completedAt ? "종료 완료" : "수업 종료 후 입력"}
            </span>
          </div>
          <div className="cmt-room-code-display">
            {checkInStatus?.end.code ? formatSixDigitCode(checkInStatus.end.code) : "— — —"}
          </div>
          {isWritable && (
            <div style={{ display: "flex", gap: "6px" }}>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={endCodeInput}
                onChange={(e) => setEndCodeInput(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="종료 6자리 입력"
                aria-label="종료 체크인 코드"
                style={{
                  flex: 1,
                  minWidth: 0,
                  padding: "8px 12px",
                  borderRadius: "9999px",
                  border: "1px solid var(--line-strong)",
                  fontSize: "0.875rem",
                  background: "var(--surface)",
                  color: "var(--ink)",
                }}
              />
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={isSafetySubmitting || endCodeInput.length !== 6}
                onClick={() => void handleSubmitCheckIn("end")}
              >
                확인
              </Button>
            </div>
          )}
        </div>

        <hr style={{ border: 0, borderTop: "1px solid var(--line)", margin: "2px 0" }} />

        {/* 사후 원탭 확인 */}
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          <div>
            <p style={{ fontSize: "0.875rem", fontWeight: 600, color: "var(--ink)", margin: 0 }}>
              수업은 정상 진행됐나요?
            </p>
            <p style={{ fontSize: "0.75rem", color: "var(--ink-2)", margin: "2px 0 0" }}>
              총액 결제금은 완료 확인 후 정산돼요
              {completionStatus ? ` · 현재 상태: ${completionStatus.state}` : ""}
            </p>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={!isWritable || isSafetySubmitting}
              onClick={() => void handleCompletionDecision("positive")}
            >
              정상 진행했어요
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={!isWritable || isSafetySubmitting}
              onClick={() => void handleCompletionDecision("issue")}
            >
              문제가 있었어요
            </Button>
          </div>
        </div>
      </section>

      {/* Card 2: 커리큘럼 체크리스트 */}
      <section aria-labelledby="room-checklist-heading" className="cmt-room-side-card">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
          <h2 id="room-checklist-heading" style={{ fontSize: "1rem", fontWeight: 700, color: "var(--ink)", margin: 0 }}>
            커리큘럼 체크리스트
          </h2>
          <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--accent)", fontVariantNumeric: "tabular-nums" }}>
            {checklistDoneCount} / {checklist.length} 완료
          </span>
        </div>

        <div
          className="cmt-room-progress-track"
          role="progressbar"
          aria-valuenow={checklistPercent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="커리큘럼 진행률"
        >
          <div className="cmt-room-progress-fill" style={{ width: `${checklistPercent}%` }} />
        </div>

        {checklist.length === 0 ? (
          <p style={{ fontSize: "0.8125rem", color: "var(--ink-3)", margin: 0 }}>
            아직 등록된 체크리스트가 없습니다.
          </p>
        ) : (
          <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: "6px", margin: 0, padding: 0 }}>
            {checklist.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  aria-pressed={item.done}
                  disabled={!isWritable}
                  onClick={() => void handleToggleChecklistItem(item.id)}
                  style={{
                    width: "100%",
                    textAlign: "left",
                    display: "flex",
                    alignItems: "flex-start",
                    gap: "8px",
                    padding: "8px",
                    borderRadius: "12px",
                    border: "1px solid transparent",
                    background: item.done ? "var(--surface-subtle)" : "transparent",
                    cursor: isWritable ? "pointer" : "default",
                    color: item.done ? "var(--ink)" : "var(--ink-2)",
                    fontSize: "0.8125rem",
                  }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: "18px",
                      height: "18px",
                      minWidth: "18px",
                      borderRadius: "9999px",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      background: item.done ? "var(--brand-soft)" : "var(--surface)",
                      border: "1px solid var(--line-strong)",
                      color: "var(--ink)",
                      fontSize: "0.75rem",
                      fontWeight: 700,
                    }}
                  >
                    {item.done ? "✓" : ""}
                  </span>
                  <span>{item.label}</span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {isWritable && (
          <form onSubmit={handleAddChecklistItem} style={{ display: "flex", gap: "6px" }}>
            <input
              type="text"
              value={newChecklistLabel}
              onChange={(e) => setNewChecklistLabel(e.target.value)}
              placeholder="새 학습 항목 추가"
              aria-label="새 체크리스트 항목"
              style={{
                flex: 1,
                minWidth: 0,
                padding: "8px 12px",
                borderRadius: "9999px",
                border: "1px solid var(--line-strong)",
                fontSize: "0.8125rem",
                background: "var(--surface)",
                color: "var(--ink)",
              }}
            />
            <Button type="submit" size="sm" variant="secondary" disabled={!newChecklistLabel.trim()}>
              추가
            </Button>
          </form>
        )}
      </section>

      {/* Card 3: 고정 자료 (Pin) */}
      <section aria-labelledby="room-pins-heading" className="cmt-room-side-card">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
          <h2 id="room-pins-heading" style={{ fontSize: "1rem", fontWeight: 700, color: "var(--ink)", margin: 0 }}>
            고정 자료 (Pin)
          </h2>
          <span style={{ fontSize: "0.75rem", color: "var(--ink-3)", fontVariantNumeric: "tabular-nums" }}>
            {pins.length} / 5
          </span>
        </div>

        {pins.length === 0 ? (
          <p style={{ fontSize: "0.8125rem", color: "var(--ink-3)", margin: 0 }}>
            중요한 메시지나 자료를 최대 5개까지 고정해둘 수 있어요.
          </p>
        ) : (
          <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: "8px", margin: 0, padding: 0 }}>
            {pins.map((pin) => (
              <li
                key={pin.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "8px",
                  padding: "10px 12px",
                  borderRadius: "14px",
                  background: "var(--surface-subtle)",
                  border: "1px solid var(--line)",
                  minWidth: 0,
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--ink)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {pin.label}
                  </div>
                  <div style={{ fontSize: "0.75rem", color: "var(--ink-3)" }}>
                    {pin.targetType === "file" ? "자료" : "메시지"}
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "4px", flexShrink: 0 }}>
                  {pin.targetType === "file" && (
                    <button
                      type="button"
                      className="cmt-room-chip-btn"
                      onClick={() => void handleDownloadFile(pin.targetId)}
                    >
                      다운로드
                    </button>
                  )}
                  {isWritable && (
                    <button
                      type="button"
                      className="cmt-room-chip-btn"
                      aria-label={`${pin.label} 고정 해제`}
                      onClick={() => void handleUnpin(pin.id)}
                    >
                      해제
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}

        {/* 저장 용량 요약 */}
        <div style={{ paddingTop: "10px", borderTop: "1px solid var(--line)", display: "flex", flexDirection: "column", gap: "6px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.8125rem", fontWeight: 600, color: "var(--ink)" }}>
            <span>파일함 용량</span>
            <span style={{ fontVariantNumeric: "tabular-nums" }}>
              {formatBytesToMb(usageBytes)} / {Math.round(maxRoomBytes / (1024 * 1024))}MB
            </span>
          </div>
          <div
            className="cmt-room-progress-track"
            role="progressbar"
            aria-valuenow={usagePercent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="파일함 사용량"
          >
            <div className="cmt-room-progress-fill" style={{ width: `${usagePercent}%` }} />
          </div>
        </div>
      </section>
    </div>
  );

  return (
    <div
      className="cmt-room-shell"
      onDragOver={(e) => {
        if (!isWritable) return;
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={handleDrop}
      onPaste={handlePaste}
    >
      {/* 숨김 파일 선택 입력 */}
      <input
        ref={fileInputRef}
        type="file"
        onChange={handleFileInputChange}
        style={{ display: "none" }}
        aria-label="학습방 파일 선택"
      />

      {/* 상단 요약 바 */}
      <div className="cmt-room-top-bar">
        <div className="cmt-room-top-bar__meta">
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <Link
              href="/student/my-classes"
              style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--accent)" }}
            >
              ← 내 수업
            </Link>
            <span style={{ color: "var(--line-strong)" }}>·</span>
            <span className={`cmt-room-state-pill cmt-room-state-pill--${room.state}`}>
              {getStatePillLabel(room.state)}
            </span>
          </div>
          <h1 className="cmt-room-top-bar__title">{room.courseTitle}</h1>
          <div className="cmt-room-top-bar__sub">
            <span>{formatDateTime(room.scheduledStart)}</span>
            <span>·</span>
            <span>{room.location}</span>
            <span>·</span>
            <span style={{ fontWeight: 600, color: "var(--ink)", fontVariantNumeric: "tabular-nums" }}>
              총 {room.totalAmount.toLocaleString()}원 ({room.totalMinutes}분)
            </span>
          </div>
        </div>

        {room.state === "archived" && (
          <Link href={`/courses/${encodeURIComponent(room.courseId)}`}>
            <Button variant="primary" size="sm">
              같은 튜터로 재수강
            </Button>
          </Link>
        )}
      </div>

      {/* 아카이브 / 동결 안내 배너 */}
      {room.state === "archived" && (
        <div className="cmt-notice cmt-notice--info" role="status">
          수업이 완료되어 읽기 전용 아카이브로 전환되었습니다. 대화와 자료를 열람하거나 다운로드할 수 있어요.
        </div>
      )}
      {room.state === "frozen" && (
        <div className="cmt-notice cmt-notice--critical" role="status">
          분쟁 검토 중이라 학습방이 스냅샷 동결 상태입니다. 편집·삭제가 제한되며 다운로드와 열람만 가능합니다.
        </div>
      )}

      {errorText && (
        <div className="cmt-notice cmt-notice--critical" role="alert">
          {errorText}
        </div>
      )}
      {statusNotice && (
        <div className="cmt-notice cmt-notice--info" role="status">
          {statusNotice}
        </div>
      )}

      {/* 모바일 고정 안내 */}
      <div className="cmt-room-mobile-notice">
        <div className="cmt-room-notice-card">
          <div className="cmt-room-notice-card__head">
            <span>고정 안내</span>
            <span className="cmt-room-notice-card__badge">고정됨</span>
          </div>
          <p className="cmt-room-notice-card__text">{PINNED_NOTICE_MAIN}</p>
          <p className="cmt-room-notice-card__text">{PINNED_NOTICE_EVIDENCE}</p>
        </div>
      </div>

      {/* 3-Column Slack Workspace */}
      <div className="cmt-room-grid">
        {/* LEFT SIDEBAR (Desktop) */}
        <aside aria-label="학습방 메뉴" className="cmt-room-sidebar">
          <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
            <div className="cmt-room-notice-card">
              <div className="cmt-room-notice-card__head">
                <span>고정 안내</span>
                <span className="cmt-room-notice-card__badge">고정됨</span>
              </div>
              <p className="cmt-room-notice-card__text">{PINNED_NOTICE_MAIN}</p>
            </div>

            <nav aria-label="학습방 구획" className="cmt-room-channel-list">
              <button
                type="button"
                aria-current={activeTab === "chat" ? "page" : undefined}
                className={`cmt-room-channel-btn ${activeTab === "chat" ? "cmt-room-channel-btn--active" : ""}`}
                onClick={() => setActiveTab("chat")}
              >
                <span className="cmt-room-channel-btn__row">
                  <span>#수업-채팅</span>
                </span>
                <span className="cmt-room-channel-btn__sub">일정·질문·답변</span>
              </button>

              <button
                type="button"
                aria-current={activeTab === "files" ? "page" : undefined}
                className={`cmt-room-channel-btn ${activeTab === "files" ? "cmt-room-channel-btn--active" : ""}`}
                onClick={() => setActiveTab("files")}
              >
                <span className="cmt-room-channel-btn__row">
                  <span>#자료함</span>
                  <span className="cmt-room-count-pill">{files.length}</span>
                </span>
                <span className="cmt-room-channel-btn__sub">PDF·이미지·코드</span>
              </button>

              <button
                type="button"
                aria-current={activeTab === "records" ? "page" : undefined}
                className={`cmt-room-channel-btn ${activeTab === "records" ? "cmt-room-channel-btn--active" : ""}`}
                onClick={() => setActiveTab("records")}
              >
                <span className="cmt-room-channel-btn__row">
                  <span>#수업-기록</span>
                </span>
                <span className="cmt-room-channel-btn__sub">체크인·커리큘럼</span>
              </button>
            </nav>
          </div>

          <div style={{ paddingTop: "14px", borderTop: "1px solid var(--line)", display: "flex", flexDirection: "column", gap: "8px" }}>
            <div style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--ink)", fontVariantNumeric: "tabular-nums" }}>
              파일함 {formatBytesToMb(usageBytes)} / {Math.round(maxRoomBytes / (1024 * 1024))}MB
            </div>
            <div className="cmt-room-progress-track">
              <div className="cmt-room-progress-fill" style={{ width: `${usagePercent}%` }} />
            </div>
            <p style={{ fontSize: "0.75rem", color: "var(--ink-2)", margin: 0 }}>
              {PINNED_NOTICE_EVIDENCE}
            </p>
          </div>
        </aside>

        {/* CENTER WORKSPACE */}
        <section
          aria-label="학습방 본문"
          className={`cmt-room-center ${isDragOver ? "cmt-room-center--dragover" : ""}`}
        >
          {/* TAB 1: #수업-채팅 */}
          {activeTab === "chat" && (
            <>
              <div className="cmt-room-center__header">
                <div style={{ minWidth: 0 }}>
                  <h2 style={{ fontSize: "1.0625rem", fontWeight: 700, color: "var(--ink)", margin: 0 }}>
                    #수업-채팅
                  </h2>
                  <p style={{ fontSize: "0.8125rem", color: "var(--ink-2)", margin: 0 }}>
                    1:1 학습방 · 드래그&드롭 또는 Ctrl+V로 파일 첨부
                  </p>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                  <button
                    type="button"
                    className="cmt-room-chip-btn"
                    onClick={() => setShowChatSearch((prev) => !prev)}
                  >
                    검색
                  </button>
                  <button
                    type="button"
                    className="cmt-room-chip-btn"
                    onClick={() => setActiveTab("files")}
                  >
                    자료함 ({files.length})
                  </button>
                </div>
              </div>

              {showChatSearch && (
                <div style={{ padding: "10px 18px", borderBottom: "1px solid var(--line)", display: "flex", gap: "8px" }}>
                  <input
                    type="search"
                    value={chatSearchQuery}
                    onChange={(e) => setChatSearchQuery(e.target.value)}
                    placeholder="대화 내용 검색"
                    aria-label="대화 내용 검색"
                    style={{
                      flex: 1,
                      minWidth: 0,
                      padding: "8px 14px",
                      borderRadius: "9999px",
                      border: "1px solid var(--line-strong)",
                      fontSize: "0.875rem",
                      background: "var(--surface)",
                      color: "var(--ink)",
                    }}
                  />
                  {chatSearchQuery && (
                    <Button type="button" size="sm" variant="ghost" onClick={() => setChatSearchQuery("")}>
                      초기화
                    </Button>
                  )}
                </div>
              )}

              <div className="cmt-room-center__body">
                {rootMessages.length === 0 ? (
                  <div style={{ padding: "40px 12px", textAlign: "center", color: "var(--ink-2)", fontSize: "0.9375rem" }}>
                    {chatSearchQuery
                      ? "검색어와 일치하는 메시지가 없습니다."
                      : "아직 주고받은 메시지가 없어요. 첫 인사나 수업 자료를 남겨보세요."}
                  </div>
                ) : (
                  rootMessages.map((msg) => {
                    const isMe = msg.authorUserId === user?.userId;
                    const replies = repliesByParent.get(msg.id) ?? [];
                    const isThreadOpen = openThreadId === msg.id;

                    return (
                      <article key={msg.id} className="cmt-room-msg">
                        <span className={`cmt-room-avatar ${isMe ? "cmt-room-avatar--me" : ""}`} aria-hidden="true">
                          {isMe ? "나" : msg.authorRole === "tutor" ? "튜" : "학"}
                        </span>
                        <div className="cmt-room-msg__content">
                          <div className="cmt-room-msg__meta">
                            <span className="cmt-room-msg__author">
                              {isMe ? "나" : msg.authorRole === "tutor" ? "전공 튜터" : "학습자"}
                            </span>
                            <span className="cmt-room-msg__time">{formatTime(msg.createdAt)}</span>
                          </div>

                          {msg.deleted ? (
                            <p className="cmt-room-msg__deleted">{msg.text}</p>
                          ) : (
                            <MessageBodyWithCode
                              text={msg.text}
                              copiedKey={copiedCodeKey}
                              onCopyCode={(key, code) => void handleCopyCode(key, code)}
                              messageId={msg.id}
                            />
                          )}

                          {/* 인라인 첨부 파일 카드 */}
                          {msg.attachments.length > 0 && (
                            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                              {msg.attachments.map((att) => (
                                <div key={att.id} className="cmt-room-file-card">
                                  <div className="cmt-room-file-card__info">
                                    <div style={{ minWidth: 0 }}>
                                      <div className="cmt-room-file-card__name">{att.name}</div>
                                      <div className="cmt-room-file-card__meta">
                                        {formatFileSize(att.sizeBytes)} · {att.extension.toUpperCase()}
                                      </div>
                                    </div>
                                  </div>
                                  <div style={{ display: "flex", gap: "6px", flexShrink: 0 }}>
                                    {att.previewKind !== "none" && (
                                      <button
                                        type="button"
                                        className="cmt-room-chip-btn"
                                        onClick={() => void handleOpenPreview(att)}
                                      >
                                        미리보기
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      className="cmt-room-chip-btn"
                                      onClick={() => void handleDownloadFile(att.id)}
                                    >
                                      다운로드
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}

                          {/* 액션 바 */}
                          {!msg.deleted && (
                            <div className="cmt-room-msg__actions">
                              <button
                                type="button"
                                disabled={!isWritable}
                                className={`cmt-room-chip-btn ${msg.reactions.reactedByMe ? "cmt-room-chip-btn--active" : ""}`}
                                onClick={() => void handleToggleAck(msg.id)}
                              >
                                ✅ 확인 {msg.reactions.ack > 0 ? msg.reactions.ack : ""}
                              </button>

                              <button
                                type="button"
                                className="cmt-room-chip-btn"
                                onClick={() => setOpenThreadId(isThreadOpen ? null : msg.id)}
                              >
                                ↳ 답글 {msg.replyCount > 0 ? `${msg.replyCount}개` : ""}
                              </button>

                              {isWritable && (
                                <button
                                  type="button"
                                  className="cmt-room-chip-btn"
                                  onClick={() => void handlePinTarget("message", msg.id)}
                                >
                                  고정
                                </button>
                              )}

                              {isWritable && isMe && (
                                <button
                                  type="button"
                                  className="cmt-room-chip-btn"
                                  onClick={() => void handleDeleteMessage(msg.id)}
                                >
                                  삭제
                                </button>
                              )}
                            </div>
                          )}

                          {/* 1단계 스레드 영역 */}
                          {(isThreadOpen || replies.length > 0) && (
                            <div className="cmt-room-thread-box">
                              <div style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--accent)" }}>
                                스레드 · 답글 {replies.length}개
                              </div>
                              {replies.map((rep) => (
                                <div key={rep.id} style={{ fontSize: "0.8125rem", color: "var(--ink)" }}>
                                  <span style={{ fontWeight: 600 }}>
                                    {rep.authorUserId === user?.userId
                                      ? "나"
                                      : rep.authorRole === "tutor"
                                        ? "전공 튜터"
                                        : "학습자"}
                                    :{" "}
                                  </span>
                                  <span>{rep.deleted ? rep.text : rep.text}</span>
                                </div>
                              ))}
                              {isThreadOpen && isWritable && (
                                <div style={{ display: "flex", gap: "6px", marginTop: "4px" }}>
                                  <input
                                    type="text"
                                    value={threadReplyInput}
                                    onChange={(e) => setThreadReplyInput(e.target.value)}
                                    placeholder="스레드 답글 입력"
                                    aria-label="스레드 답글 입력"
                                    style={{
                                      flex: 1,
                                      minWidth: 0,
                                      padding: "8px 12px",
                                      borderRadius: "9999px",
                                      border: "1px solid var(--line-strong)",
                                      fontSize: "0.8125rem",
                                      background: "var(--surface)",
                                      color: "var(--ink)",
                                    }}
                                  />
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="primary"
                                    disabled={!threadReplyInput.trim() || isSending}
                                    onClick={() => void handleSendThreadReply(msg.id)}
                                  >
                                    답글
                                  </Button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </article>
                    );
                  })
                )}
              </div>

              {/* Composer */}
              {isWritable ? (
                <div className="cmt-room-composer">
                  <form onSubmit={handleSendMessage} className="cmt-room-composer__row">
                    <button
                      type="button"
                      className="cmt-room-icon-btn"
                      aria-label="파일 첨부"
                      disabled={isUploading}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <span className="material-symbols-outlined" aria-hidden="true">
                        attach_file
                      </span>
                    </button>
                    <button
                      type="button"
                      className="cmt-room-icon-btn"
                      aria-label="코드 블록 삽입"
                      onClick={insertCodeTemplate}
                    >
                      <span className="material-symbols-outlined" aria-hidden="true">
                        code
                      </span>
                    </button>
                    <textarea
                      rows={1}
                      value={messageInput}
                      onChange={(e) => setMessageInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                          e.preventDefault();
                          void handleSendMessage(e);
                        }
                      }}
                      placeholder="메시지 보내기 (Shift+Enter 줄바꿈)"
                      aria-label="학습방 메시지 입력"
                      className="cmt-room-composer__textarea"
                    />
                    <Button type="submit" variant="primary" size="sm" disabled={!messageInput.trim() || isSending}>
                      보내기
                    </Button>
                  </form>
                  <p style={{ fontSize: "0.75rem", color: "var(--ink-3)", margin: 0, paddingLeft: "8px" }}>
                    파일당 최대 20MB · PDF, PPT, 이미지, 코드 {isUploading ? "· 업로드 중..." : ""}
                  </p>
                </div>
              ) : (
                <div className="cmt-room-composer">
                  <p style={{ fontSize: "0.875rem", color: "var(--ink-2)", margin: 0, textAlign: "center" }}>
                    {room.state === "archived"
                      ? "읽기 전용 아카이브 상태입니다. 메시지 작성과 파일 업로드는 비활성화되어 있습니다."
                      : "분쟁 스냅샷 동결 상태입니다. 새로운 작성이나 수정이 제한됩니다."}
                  </p>
                </div>
              )}
            </>
          )}

          {/* TAB 2: #자료함 */}
          {activeTab === "files" && (
            <>
              <div className="cmt-room-center__header">
                <div>
                  <h2 style={{ fontSize: "1.0625rem", fontWeight: 700, color: "var(--ink)", margin: 0 }}>
                    #자료함
                  </h2>
                  <p style={{ fontSize: "0.8125rem", color: "var(--ink-2)", margin: 0 }}>
                    파일당 최대 20MB · 방당 최대 200MB · 비공개 서명 다운로드
                  </p>
                </div>
                {isWritable && (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    disabled={isUploading}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    {isUploading ? "업로드 중..." : "파일 올리기"}
                  </Button>
                )}
              </div>

              <div className="cmt-room-center__body">
                {/* 검색 & 필터 */}
                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                  <input
                    type="search"
                    value={fileSearchQuery}
                    onChange={(e) => setFileSearchQuery(e.target.value)}
                    placeholder="파일명·메모 검색"
                    aria-label="자료함 검색"
                    style={{
                      flex: "1 1 160px",
                      minWidth: 0,
                      padding: "8px 14px",
                      borderRadius: "9999px",
                      border: "1px solid var(--line-strong)",
                      fontSize: "0.875rem",
                      background: "var(--surface)",
                      color: "var(--ink)",
                    }}
                  />
                  <select
                    value={fileUploaderFilter}
                    onChange={(e) => setFileUploaderFilter(e.target.value as "" | ParticipantRole)}
                    aria-label="업로더 필터"
                    style={{
                      padding: "8px 14px",
                      borderRadius: "9999px",
                      border: "1px solid var(--line-strong)",
                      fontSize: "0.875rem",
                      background: "var(--surface)",
                      color: "var(--ink)",
                    }}
                  >
                    <option value="">전체 보낸사람</option>
                    <option value="tutor">전공 튜터</option>
                    <option value="learner">학습자</option>
                  </select>
                </div>

                {/* 드래그&드롭 업로드 존 + 한 줄 메모 */}
                {isWritable && (
                  <div
                    style={{
                      padding: "14px",
                      borderRadius: "16px",
                      border: "1px dashed var(--line-strong)",
                      background: "var(--surface-subtle)",
                      display: "flex",
                      flexDirection: "column",
                      gap: "8px",
                    }}
                  >
                    <input
                      type="text"
                      value={uploadNote}
                      onChange={(e) => setUploadNote(e.target.value)}
                      placeholder="파일 한 줄 메모 (선택 · 연락처 입력 금지)"
                      aria-label="파일 한 줄 메모"
                      style={{
                        width: "100%",
                        padding: "8px 14px",
                        borderRadius: "9999px",
                        border: "1px solid var(--line)",
                        fontSize: "0.875rem",
                        background: "var(--surface)",
                        color: "var(--ink)",
                      }}
                    />
                    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                      <span style={{ fontSize: "0.8125rem", color: "var(--ink-2)" }}>
                        여기로 파일을 끌어다 놓거나 Ctrl+V로 붙여넣으세요.
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={isUploading}
                        onClick={() => fileInputRef.current?.click()}
                      >
                        파일 선택
                      </Button>
                    </div>
                  </div>
                )}

                {files.length === 0 ? (
                  <div style={{ padding: "36px 12px", textAlign: "center", color: "var(--ink-2)", fontSize: "0.9375rem" }}>
                    조건에 맞는 자료가 없습니다.
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                    {files.map((file) => {
                      const isOwner = file.uploaderUserId === user?.userId;
                      return (
                        <div key={file.id} className="cmt-room-file-card">
                          <div className="cmt-room-file-card__info">
                            <div style={{ minWidth: 0 }}>
                              <div className="cmt-room-file-card__name">{file.name}</div>
                              <div className="cmt-room-file-card__meta">
                                {formatFileSize(file.sizeBytes)} · {file.extension.toUpperCase()} ·{" "}
                                {file.uploaderRole === "tutor" ? "전공 튜터" : "학습자"} ·{" "}
                                {formatDateTime(file.uploadedAt)}
                              </div>
                              {file.note && (
                                <div style={{ fontSize: "0.8125rem", color: "var(--ink)", marginTop: "4px" }}>
                                  {file.note}
                                </div>
                              )}
                            </div>
                          </div>
                          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                            {file.previewKind !== "none" && (
                              <button
                                type="button"
                                className="cmt-room-chip-btn"
                                onClick={() => void handleOpenPreview(file)}
                              >
                                미리보기
                              </button>
                            )}
                            <button
                              type="button"
                              className="cmt-room-chip-btn"
                              onClick={() => void handleDownloadFile(file.id)}
                            >
                              다운로드
                            </button>
                            {isWritable && (
                              <button
                                type="button"
                                className="cmt-room-chip-btn"
                                onClick={() => void handlePinTarget("file", file.id)}
                              >
                                고정
                              </button>
                            )}
                            {isWritable && isOwner && (
                              <button
                                type="button"
                                className="cmt-room-chip-btn"
                                onClick={() => void handleDeleteFile(file.id)}
                              >
                                삭제
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}

          {/* TAB 3: #수업-기록 */}
          {activeTab === "records" && (
            <>
              <div className="cmt-room-center__header">
                <div>
                  <h2 style={{ fontSize: "1.0625rem", fontWeight: 700, color: "var(--ink)", margin: 0 }}>
                    #수업-기록
                  </h2>
                  <p style={{ fontSize: "0.8125rem", color: "var(--ink-2)", margin: 0 }}>
                    체크인 코드 · 원탭 완료 확인 · 커리큘럼 체크리스트 · 고정 자료
                  </p>
                </div>
              </div>
              <div className="cmt-room-center__body">{renderRecordsCards()}</div>
            </>
          )}
        </section>

        {/* RIGHT PANEL (Desktop) */}
        <aside aria-label="체크인 및 학습 현황" className="cmt-room-right">
          {renderRecordsCards()}
        </aside>
      </div>

      {/* 모바일 하단 3탭 (in-flow, 전역 플로팅 nav 위 2겹 fixed 바 없음) */}
      <nav aria-label="학습방 모바일 탭" className="cmt-room-mobile-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "chat"}
          className={`cmt-room-mobile-tab ${activeTab === "chat" ? "cmt-room-mobile-tab--active" : ""}`}
          onClick={() => setActiveTab("chat")}
        >
          #수업-채팅
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "files"}
          className={`cmt-room-mobile-tab ${activeTab === "files" ? "cmt-room-mobile-tab--active" : ""}`}
          onClick={() => setActiveTab("files")}
        >
          #자료함 ({files.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "records"}
          className={`cmt-room-mobile-tab ${activeTab === "records" ? "cmt-room-mobile-tab--active" : ""}`}
          onClick={() => setActiveTab("records")}
        >
          #수업-기록
        </button>
      </nav>

      {/* 인라인 미리보기 모달 */}
      {previewFile && (
        <div
          className="cmt-room-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`${previewFile.file.name} 미리보기`}
          onClick={() => setPreviewFile(null)}
        >
          <div className="cmt-room-modal" onClick={(e) => e.stopPropagation()}>
            <div className="cmt-room-modal__head">
              <strong style={{ fontSize: "0.9375rem", fontWeight: 700, color: "var(--ink)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {previewFile.file.name}
              </strong>
              <div style={{ display: "flex", gap: "8px", flexShrink: 0 }}>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => void handleDownloadFile(previewFile.file.id)}
                >
                  다운로드
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setPreviewFile(null)}>
                  닫기
                </Button>
              </div>
            </div>
            <div className="cmt-room-modal__body">
              {previewFile.file.previewKind === "image" && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewFile.url}
                  alt={previewFile.file.name}
                  style={{ maxWidth: "100%", height: "auto", borderRadius: "12px", display: "block", margin: "0 auto" }}
                />
              )}
              {previewFile.file.previewKind === "pdf" && (
                <iframe
                  src={previewFile.url}
                  title={previewFile.file.name}
                  style={{ width: "100%", height: "65vh", border: "1px solid var(--line)", borderRadius: "12px" }}
                />
              )}
              {previewFile.file.previewKind === "text" && (
                <pre
                  style={{
                    margin: 0,
                    padding: "14px",
                    borderRadius: "12px",
                    background: "var(--surface-subtle)",
                    color: "var(--ink)",
                    overflow: "auto",
                    fontSize: "0.8125rem",
                    lineHeight: 1.55,
                  }}
                >
                  {previewFile.textContent ?? ""}
                </pre>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Button, StatusBadge } from "@campus-major-tutoring/ui";
import { Avatar } from "../../../components/avatar";
import { useOptionalAuth } from "../../../components/auth-provider";
import { FreelancerNotice } from "../../../components/freelancer-notice";
import { VerificationBadges } from "../../../components/verification-badges";
import { getTutorPublicProfile, type VerificationBadge } from "../../../lib/api-client";
import {
  agreeProposal,
  createBookingFromProposal,
  getConversation,
  listMessages,
  markConversationRead,
  sendMessage,
  type ChatMessageRecord,
  type ConversationRecord,
  type ProposalRecord,
} from "../../../lib/api/chat";

function ChatRoomPageContent() {
  const params = useParams();
  const router = useRouter();
  const { user, isLoading: authLoading } = useOptionalAuth();

  const chatId = typeof params?.id === "string" ? params.id : "";

  const [conversation, setConversation] = useState<ConversationRecord | null>(null);
  const [currentProposal, setCurrentProposal] = useState<ProposalRecord | null>(null);
  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
  const [inputMessage, setInputMessage] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [tutorBadges, setTutorBadges] = useState<VerificationBadge[] | null>(null);
  const [tutorDisplayName, setTutorDisplayName] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const prevMsgCountRef = useRef<number>(0);

  const refreshRoom = useCallback(
    async (markAsRead: boolean) => {
      if (!chatId || !user) return;
      const [detail, msgs] = await Promise.all([
        getConversation(chatId),
        listMessages(chatId),
      ]);
      setConversation(detail.conversation);
      setCurrentProposal(detail.currentProposal);
      setMessages(msgs);

      if (markAsRead || msgs.length > prevMsgCountRef.current) {
        void markConversationRead(chatId).catch(() => {});
      }
      prevMsgCountRef.current = msgs.length;
    },
    [chatId, user],
  );

  // 초기 로딩
  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setIsLoading(false);
      return;
    }

    let isMounted = true;
    async function loadInitial() {
      setIsLoading(true);
      setErrorText(null);
      try {
        const [detail, msgs] = await Promise.all([
          getConversation(chatId),
          listMessages(chatId),
        ]);
        if (!isMounted) return;
        setConversation(detail.conversation);
        setCurrentProposal(detail.currentProposal);
        setMessages(msgs);
        prevMsgCountRef.current = msgs.length;

        void markConversationRead(chatId).catch(() => {});

        getTutorPublicProfile(detail.conversation.tutorId)
          .then((p) => {
            if (!isMounted) return;
            setTutorBadges(p.verificationBadges);
            setTutorDisplayName(p.displayName);
          })
          .catch(() => {
            if (isMounted) setTutorBadges(null);
          });
      } catch (err) {
        if (!isMounted) return;
        setErrorText(err instanceof Error ? err.message : "협의방 정보를 불러오지 못했습니다.");
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }

    void loadInitial();
    return () => {
      isMounted = false;
    };
  }, [authLoading, chatId, user]);

  // 가시성 인식 3초 폴링
  useEffect(() => {
    if (!user || !chatId) return;
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        void refreshRoom(false).catch(() => {});
      }
    }, 3000);
    return () => clearInterval(interval);
  }, [chatId, refreshRoom, user]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!inputMessage.trim() || isSubmitting || !user) return;

    const text = inputMessage.trim();
    setInputMessage("");
    setErrorText(null);

    try {
      const newMsg = await sendMessage(chatId, text);
      setMessages((prev) => [...prev, newMsg]);
      prevMsgCountRef.current += 1;
    } catch (err) {
      setInputMessage(text);
      setErrorText(err instanceof Error ? err.message : "메시지를 보내지 못했습니다.");
    }
  }

  async function handleAgreeProposal() {
    if (!currentProposal || isSubmitting) return;
    setIsSubmitting(true);
    setErrorText(null);
    try {
      const updated = await agreeProposal(chatId, currentProposal.id);
      setCurrentProposal(updated);
      await refreshRoom(true);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : "제안 동의를 처리하지 못했습니다.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleCreateBooking() {
    if (!currentProposal || isSubmitting) return;
    setIsSubmitting(true);
    setErrorText(null);
    try {
      const res = await createBookingFromProposal(chatId, currentProposal.id);
      router.push(`/bookings/${res.booking.id}/checkout`);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : "예약을 생성하지 못했습니다.");
    } finally {
      setIsSubmitting(false);
    }
  }

  if (!authLoading && !user) {
    return (
      <div className="cmt-empty-state" style={{ marginTop: "40px" }}>
        <h2 style={{ fontSize: "1.2rem", fontWeight: 800, color: "var(--charcoal-deep)", margin: 0 }}>
          로그인이 필요합니다
        </h2>
        <p style={{ color: "var(--text-muted)", fontSize: "0.92rem", margin: 0 }}>
          1:1 협의방에 입장하려면 먼저 로그인해주세요.
        </p>
        <Link href={`/login?next=${encodeURIComponent(`/chat/${chatId}`)}`}>
          <Button variant="primary">로그인하러 가기</Button>
        </Link>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div style={{ padding: "60px 0", textAlign: "center", color: "var(--text-muted)" }}>
        협의방 대화와 제안서를 불러오는 중입니다...
      </div>
    );
  }

  const isTutor = Boolean(user && conversation && user.userId === conversation.tutorId);
  const isLearner = Boolean(user && conversation && user.userId === conversation.learnerId);
  const isTutorView =
    isTutor || (!conversation && Boolean(user?.roles.includes("tutor") && !user.roles.includes("learner")));
  const myClassesHref = isTutorView ? "/tutor/dashboard" : "/student/my-classes";
  const myClassesLabel = isTutorView ? "튜터 센터" : "내 수업";
  const counterpartName = isTutor
    ? `학습자-${conversation?.learnerId.slice(-4) ?? ""}`
    : tutorDisplayName || `튜터-${conversation?.tutorId.slice(-4) ?? ""}`;
  const isAgreed = Boolean(
    currentProposal?.status === "agreed" ||
      (currentProposal?.agreedByLearner && currentProposal?.agreedByTutor),
  );
  const alreadyAgreedByMe = Boolean(
    currentProposal && (isTutor ? currentProposal.agreedByTutor : currentProposal.agreedByLearner),
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", minHeight: "82vh", paddingBottom: "80px" }}>
      {errorText && (
        <div role="alert" className="cmt-notice cmt-notice--critical" style={{ marginBottom: "12px" }}>
          {errorText}
        </div>
      )}

      {/* Top Header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
          paddingBottom: "16px",
          borderBottom: "1px solid var(--border-subtle)",
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <Link
            href="/chat"
            style={{
              background: "var(--bg-ivory)",
              color: "var(--charcoal-deep)",
              width: "36px",
              height: "36px",
              borderRadius: "50%",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
            aria-label="채팅 목록으로"
          >
            <span className="material-symbols-outlined" style={{ fontSize: "20px" }}>
              arrow_back
            </span>
          </Link>

          <Avatar name={counterpartName} role={isTutor ? "learner" : "tutor"} size="md" />

          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              <span style={{ fontSize: "1rem", fontWeight: 800, color: "var(--charcoal-deep)" }}>
                {counterpartName}
              </span>
              {!isTutor && <VerificationBadges badges={tutorBadges} />}
              {!isTutor && <FreelancerNotice variant="badge" />}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "6px", marginTop: "2px" }}>
              <span style={{ fontSize: "0.8rem", color: "var(--text-muted)", fontWeight: 600 }}>
                {conversation?.courseTitle ?? "1:1 전공 협의"}
              </span>
              <span style={{ color: "var(--text-dim)" }}>·</span>
              <span
                style={{
                  fontSize: "0.78rem",
                  fontWeight: 700,
                  color: isAgreed ? "var(--tone-positive-text)" : "var(--primary-olive)",
                }}
              >
                {conversation?.status === "agreed"
                  ? "예약 생성 완료"
                  : isAgreed
                  ? "양측 합의 완료"
                  : "조건 조율 중"}
              </span>
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          {conversation?.status === "active" && !isAgreed && (
            <Link href={`/chat/${chatId}/proposal-edit`}>
              <Button variant="outline" size="sm">
                {currentProposal ? "조건 수정 제안" : "제안서 작성"}
              </Button>
            </Link>
          )}
          <Link href={myClassesHref}>
            <Button variant="ghost" size="sm">
              {myClassesLabel}
            </Button>
          </Link>
        </div>
      </div>

      {/* Messages Scroll Area */}
      <div
        style={{
          flex: 1,
          overflowY: "auto",
          padding: "20px 0",
          display: "flex",
          flexDirection: "column",
          gap: "14px",
        }}
      >
        {messages.map((m) => {
          const isSystem = m.senderRole === "system";
          const isMe = Boolean(user && m.senderId === user.userId);

          if (isSystem) {
            return (
              <div
                key={m.id}
                style={{
                  alignSelf: "center",
                  background: "var(--bg-ivory)",
                  color: "var(--text-muted)",
                  padding: "6px 14px",
                  borderRadius: "var(--radius-full)",
                  fontSize: "0.8rem",
                  margin: "4px 0",
                  textAlign: "center",
                  maxWidth: "90%",
                }}
              >
                {m.text}
              </div>
            );
          }

          return (
            <div
              key={m.id}
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: isMe ? "flex-end" : "flex-start",
                gap: "4px",
              }}
            >
              <span style={{ fontSize: "0.75rem", color: "var(--text-muted)", padding: "0 4px", fontWeight: 600 }}>
                {isMe ? "나" : m.senderRole === "tutor" ? "튜터" : "학습자"}
              </span>
              <div
                style={{
                  maxWidth: "75%",
                  padding: "10px 16px",
                  borderRadius: isMe ? "16px 16px 4px 16px" : "16px 16px 16px 4px",
                  background: isMe ? "var(--charcoal-deep)" : "var(--bg-surface)",
                  color: isMe ? "var(--bg-surface)" : "var(--charcoal-deep)",
                  boxShadow: "var(--shadow-xs)",
                  border: isMe ? "none" : "1px solid var(--border-subtle)",
                }}
              >
                <p style={{ margin: 0, fontSize: "0.94rem", lineHeight: 1.55 }}>{m.text}</p>
              </div>
              <span style={{ fontSize: "0.75rem", color: "var(--text-dim)", padding: "0 4px" }}>
                {new Date(m.createdAt).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" })}
              </span>
            </div>
          );
        })}

        {/* Proposal Card or Empty Proposal Prompt */}
        {!currentProposal ? (
          <div className="cmt-notice cmt-notice--info" style={{ margin: "12px 0", justifyContent: "space-between", flexWrap: "wrap" }}>
            <span>아직 발행된 공식 수업 조건 제안서가 없습니다. 일정·장소·수업료를 제안해보세요.</span>
            <Link href={`/chat/${chatId}/proposal-edit`}>
              <Button variant="primary" size="sm">
                제안서 작성하기
              </Button>
            </Link>
          </div>
        ) : (
          <div
            style={{
              margin: "12px 0",
              padding: "20px",
              background: "var(--charcoal-deep)",
              color: "var(--bg-surface)",
              borderRadius: "var(--radius-lg)",
              boxShadow: "var(--shadow-md)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px", marginBottom: "14px" }}>
              <div
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  background: "var(--electric-chartreuse)",
                  color: "var(--charcoal-deep)",
                  padding: "4px 12px",
                  borderRadius: "var(--radius-full)",
                  fontSize: "0.78rem",
                  fontWeight: 800,
                }}
              >
                <span className="material-symbols-outlined" style={{ fontSize: "16px" }}>
                  bolt
                </span>
                공식 수업 조건 제안서 (v{currentProposal.version})
              </div>
              <StatusBadge
                label={isAgreed ? "양측 합의 완료" : "동의 대기 중"}
                tone={isAgreed ? "positive" : "warning"}
                size="sm"
              />
            </div>

            <h3 style={{ fontSize: "1.125rem", fontWeight: 800, color: "var(--bg-surface)", marginBottom: "12px" }}>
              {currentProposal.learningGoal}
            </h3>

            {/* Details Grid */}
            <div
              style={{
                background: "rgba(255, 255, 255, 0.08)",
                borderRadius: "var(--radius-md)",
                padding: "14px",
                display: "flex",
                flexDirection: "column",
                gap: "10px",
                marginBottom: "14px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: "0.875rem" }}>
                <span style={{ color: "rgba(255,255,255,0.82)" }}>일정 및 시간</span>
                <span style={{ fontWeight: 700 }}>
                  {new Date(currentProposal.scheduledStart).toLocaleDateString("ko-KR")}{" "}
                  {new Date(currentProposal.scheduledStart).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" })} ({currentProposal.totalMinutes}분)
                </span>
              </div>

              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: "0.875rem" }}>
                <span style={{ color: "rgba(255,255,255,0.82)" }}>진행 장소</span>
                <span style={{ fontWeight: 700 }}>{currentProposal.location}</span>
              </div>

              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: "0.875rem" }}>
                <span style={{ color: "rgba(255,255,255,0.82)" }}>수업료 (학습자 수수료 0원)</span>
                <span style={{ fontWeight: 800, fontSize: "1.1rem", color: "var(--electric-chartreuse)" }}>
                  ₩{currentProposal.agreedPriceAmount.toLocaleString()}원
                </span>
              </div>

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  paddingTop: "8px",
                  borderTop: "1px solid rgba(255,255,255,0.12)",
                  fontSize: "0.8rem",
                  color: "rgba(255,255,255,0.85)",
                }}
              >
                <span>학습자 동의: {currentProposal.agreedByLearner ? "완료 ✓" : "대기 중"}</span>
                <span>튜터 동의: {currentProposal.agreedByTutor ? "완료 ✓" : "대기 중"}</span>
              </div>
            </div>

            {/* Actions */}
            {!isAgreed ? (
              <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                {!alreadyAgreedByMe ? (
                  <button
                    type="button"
                    onClick={handleAgreeProposal}
                    disabled={isSubmitting}
                    style={{
                      flex: 1,
                      minWidth: "200px",
                      padding: "12px 16px",
                      borderRadius: "var(--radius-full)",
                      background: "var(--electric-chartreuse)",
                      color: "var(--charcoal-deep)",
                      border: "none",
                      fontSize: "0.9rem",
                      fontWeight: 800,
                      cursor: isSubmitting ? "wait" : "pointer",
                    }}
                  >
                    {isSubmitting ? "처리 중..." : "제안서 조건 동의하기"}
                  </button>
                ) : (
                  <div
                    style={{
                      flex: 1,
                      padding: "12px 16px",
                      borderRadius: "var(--radius-full)",
                      background: "rgba(255,255,255,0.12)",
                      color: "rgba(255,255,255,0.9)",
                      fontSize: "0.875rem",
                      fontWeight: 700,
                      textAlign: "center",
                    }}
                  >
                    상대방의 동의를 기다리고 있습니다
                  </div>
                )}

                {conversation?.status === "active" && (
                  <Link
                    href={`/chat/${chatId}/proposal-edit`}
                    style={{
                      padding: "12px 18px",
                      borderRadius: "var(--radius-full)",
                      border: "1px solid rgba(255,255,255,0.3)",
                      color: "var(--bg-surface)",
                      fontSize: "0.875rem",
                      fontWeight: 700,
                      textAlign: "center",
                    }}
                  >
                    조건 수정 / 새 제안 작성
                  </Link>
                )}
              </div>
            ) : conversation?.bookingId ? (
              <div style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
                {isLearner ? (
                  <Link
                    href={`/bookings/${conversation.bookingId}/checkout`}
                    style={{
                      flex: 1,
                      padding: "12px 18px",
                      borderRadius: "var(--radius-full)",
                      background: "var(--electric-chartreuse)",
                      color: "var(--charcoal-deep)",
                      fontWeight: 800,
                      fontSize: "0.92rem",
                      textAlign: "center",
                    }}
                  >
                    결제 체크아웃으로 이동하기 →
                  </Link>
                ) : (
                  <Link
                    href={`/bookings/${conversation.bookingId}/confirmation`}
                    style={{
                      flex: 1,
                      padding: "12px 18px",
                      borderRadius: "var(--radius-full)",
                      background: "rgba(255,255,255,0.14)",
                      color: "var(--bg-surface)",
                      fontWeight: 700,
                      fontSize: "0.9rem",
                      textAlign: "center",
                    }}
                  >
                    학생 결제 대기 중 · 예약 확인하기
                  </Link>
                )}
              </div>
            ) : isLearner ? (
              <button
                type="button"
                onClick={handleCreateBooking}
                disabled={isSubmitting}
                style={{
                  width: "100%",
                  padding: "13px 18px",
                  borderRadius: "var(--radius-full)",
                  background: "var(--electric-chartreuse)",
                  color: "var(--charcoal-deep)",
                  border: "none",
                  fontSize: "0.92rem",
                  fontWeight: 800,
                  cursor: isSubmitting ? "wait" : "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "6px",
                }}
              >
                <span className="material-symbols-outlined" style={{ fontSize: "18px" }}>
                  event_available
                </span>
                {isSubmitting ? "예약 생성 중..." : "합의서로 예약 생성 및 결제하기"}
              </button>
            ) : (
              <div
                style={{
                  padding: "12px 16px",
                  borderRadius: "var(--radius-full)",
                  background: "rgba(255,255,255,0.12)",
                  color: "rgba(255,255,255,0.92)",
                  fontSize: "0.875rem",
                  fontWeight: 700,
                  textAlign: "center",
                }}
              >
                양측 합의 완료 · 학생이 예약을 생성하고 결제를 진행하면 확정됩니다
              </div>
            )}
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Message Input Bar */}
      <form
        onSubmit={handleSendMessage}
        style={{
          display: "flex",
          alignItems: "center",
          gap: "8px",
          paddingTop: "12px",
          borderTop: "1px solid var(--border-subtle)",
        }}
      >
        <input
          type="text"
          value={inputMessage}
          onChange={(e) => setInputMessage(e.target.value)}
          placeholder="메시지 또는 일정/장소 협의 내용을 입력하세요..."
          aria-label="메시지 입력"
          style={{
            flex: 1,
            padding: "12px 16px",
            borderRadius: "var(--radius-full)",
            border: "1px solid var(--border-subtle)",
            outline: "none",
            fontSize: "0.95rem",
            background: "var(--bg-surface)",
            color: "var(--charcoal-deep)",
          }}
        />
        <button
          type="submit"
          disabled={!inputMessage.trim()}
          style={{
            width: "44px",
            height: "44px",
            borderRadius: "50%",
            background: "var(--charcoal-deep)",
            color: "var(--electric-chartreuse)",
            border: "none",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: inputMessage.trim() ? "pointer" : "not-allowed",
            opacity: inputMessage.trim() ? 1 : 0.5,
          }}
          aria-label="전송"
        >
          <span className="material-symbols-outlined" style={{ fontSize: "20px" }}>
            send
          </span>
        </button>
      </form>
    </div>
  );
}

export default function ChatRoomPage() {
  return (
    <Suspense fallback={<div style={{ padding: "40px", textAlign: "center" }}>채팅방을 불러오는 중...</div>}>
      <ChatRoomPageContent />
    </Suspense>
  );
}

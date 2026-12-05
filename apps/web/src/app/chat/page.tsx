"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Button, StatusBadge } from "@campus-major-tutoring/ui";
import { Avatar } from "../../components/avatar";
import { useOptionalAuth } from "../../components/auth-provider";
import { FreelancerNotice } from "../../components/freelancer-notice";
import { listConversations, type ConversationSummary } from "../../lib/api/chat";

type ChatFilter = "all" | "active" | "agreed";

function formatRelativeTime(isoString?: string | null): string {
  if (!isoString) return "";
  const ts = Date.parse(isoString);
  if (!Number.isFinite(ts)) return "";
  const diffMin = Math.floor((Date.now() - ts) / 60000);
  if (diffMin < 1) return "방금 전";
  if (diffMin < 60) return `${diffMin}분 전`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour}시간 전`;
  return new Date(ts).toLocaleDateString("ko-KR", { month: "short", day: "numeric" });
}

export default function ChatListPage() {
  const { user, isLoading: authLoading } = useOptionalAuth();
  const [rooms, setRooms] = useState<ConversationSummary[]>([]);
  const [filter, setFilter] = useState<ChatFilter>("all");
  const [isLoading, setIsLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);

  const loadConversations = useCallback(async (silent = false) => {
    if (!user) {
      setRooms([]);
      setIsLoading(false);
      return;
    }
    if (!silent) setIsLoading(true);
    try {
      const data = await listConversations();
      setRooms(data);
      setErrorText(null);
    } catch (err) {
      if (!silent) {
        setErrorText(err instanceof Error ? err.message : "대화 목록을 불러오지 못했습니다.");
      }
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (authLoading) return;
    void loadConversations(false);
  }, [authLoading, loadConversations]);

  // 가시성 인식 5초 목록 갱신
  useEffect(() => {
    if (!user) return;
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        void loadConversations(true);
      }
    }, 5000);
    return () => clearInterval(interval);
  }, [user, loadConversations]);

  const counts = useMemo(() => {
    let active = 0;
    let agreed = 0;
    for (const room of rooms) {
      if (room.status === "active") active += 1;
      else if (room.status === "agreed") agreed += 1;
    }
    return {
      all: rooms.length,
      active,
      agreed,
    };
  }, [rooms]);

  const filteredRooms = useMemo(() => {
    if (filter === "all") return rooms;
    return rooms.filter((r) => r.status === filter);
  }, [rooms, filter]);

  const totalUnread = useMemo(
    () => rooms.reduce((acc, r) => acc + (r.unreadCount || 0), 0),
    [rooms],
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "24px", paddingBottom: "80px" }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "12px" }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px" }}>
            <span
              style={{
                width: "8px",
                height: "8px",
                borderRadius: "50%",
                background: "var(--electric-chartreuse)",
              }}
            />
            <span style={{ fontSize: "0.75rem", fontWeight: 700, letterSpacing: "0.05em", color: "var(--text-muted)" }}>
              1:1 DIRECT CHAT
            </span>
          </div>
          <h1 style={{ fontSize: "1.75rem", fontWeight: 800, color: "var(--charcoal-deep)", letterSpacing: "-0.02em", margin: 0 }}>
            과외 조율 채팅
          </h1>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
          <FreelancerNotice variant="badge" />
          <div
            style={{
              background: "var(--bg-ivory)",
              border: "1px solid var(--border-subtle)",
              borderRadius: "var(--radius-full)",
              padding: "6px 14px",
              fontSize: "0.82rem",
              fontWeight: 700,
              color: "var(--charcoal-deep)",
              whiteSpace: "nowrap",
            }}
          >
            전체 {rooms.length}건{totalUnread > 0 ? ` · 안 읽음 ${totalUnread}` : ""}
          </div>
        </div>
      </div>

      {/* Notice Banner */}
      <div className="cmt-notice cmt-notice--info">
        채팅창에서 독립 프리랜서 튜터와 수업 일시, 장소, 커리큘럼을 협의하고 공식 조건 제안서에 양측이 합의하면 에스크로 안전 결제로 이어집니다.
      </div>

      {/* Filter Tabs */}
      {user && (
        <div className="cmt-chat-filter-bar">
          <div className="cmt-tabs" role="tablist" aria-label="협의방 상태 필터">
            {[
              { key: "all" as const, label: "전체", count: counts.all },
              { key: "active" as const, label: "조율 중", count: counts.active },
              { key: "agreed" as const, label: "합의 완료", count: counts.agreed },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={filter === tab.key}
                onClick={() => setFilter(tab.key)}
                className={`cmt-tab ${filter === tab.key ? "cmt-tab--active" : ""}`}
              >
                <span>{tab.label}</span>
                <span className="cmt-tab__count">{tab.count}</span>
              </button>
            ))}
          </div>
          <span className="cmt-chat-filter-bar__meta">
            {filter === "all"
              ? `총 ${rooms.length}개의 1:1 협의`
              : `${filteredRooms.length}개 표시 중`}
          </span>
        </div>
      )}

      {errorText && (
        <div className="cmt-notice cmt-notice--critical" role="alert">
          {errorText}
        </div>
      )}

      {!authLoading && !user ? (
        <div className="cmt-empty-state">
          <h2 style={{ fontSize: "1.15rem", fontWeight: 800, color: "var(--charcoal-deep)", margin: 0 }}>
            로그인 후 1:1 채팅을 이용할 수 있습니다
          </h2>
          <p style={{ color: "var(--text-muted)", fontSize: "0.92rem", margin: 0 }}>
            진행 중인 수업 협의 내역과 공식 제안서를 확인하려면 로그인해주세요.
          </p>
          <Link href="/login?next=/chat">
            <Button variant="primary">로그인하러 가기</Button>
          </Link>
        </div>
      ) : isLoading ? (
        <div style={{ padding: "48px 0", textAlign: "center", color: "var(--text-muted)" }}>
          협의방 목록을 불러오는 중입니다...
        </div>
      ) : filteredRooms.length === 0 ? (
        <div className="cmt-empty-state">
          <h2 style={{ fontSize: "1.15rem", fontWeight: 800, color: "var(--charcoal-deep)", margin: 0 }}>
            {filter === "all" ? "아직 시작한 1:1 협의가 없습니다" : "해당 상태의 협의방이 없습니다"}
          </h2>
          <p style={{ color: "var(--text-muted)", fontSize: "0.92rem", margin: 0 }}>
            원하는 전공 수업을 탐색하고 튜터에게 1:1 문의를 보내보세요.
          </p>
          <Link href="/courses">
            <Button variant="primary">개설 수업 둘러보기</Button>
          </Link>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          {filteredRooms.map((room) => (
            <Link key={room.id} href={`/chat/${room.id}`} style={{ display: "block", textDecoration: "none" }}>
              <div
                className="cmt-card cmt-card--interactive"
                style={{
                  background: "var(--bg-surface)",
                  borderRadius: "var(--radius-lg)",
                  padding: "20px",
                  display: "flex",
                  alignItems: "center",
                  gap: "16px",
                  boxShadow: "var(--shadow-sm)",
                  border: "1px solid var(--border-subtle)",
                }}
              >
                <Avatar name={room.counterpartName} role={room.counterpartRole} size="lg" />

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", marginBottom: "4px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                      <span style={{ fontSize: "1rem", fontWeight: 800, color: "var(--charcoal-deep)" }}>
                        {room.counterpartName}
                      </span>
                      <span className="cmt-role-pill">
                        {room.counterpartRole === "tutor" ? "독립 프리랜서 튜터" : "학습자"}
                      </span>
                      <StatusBadge
                        label={room.status === "agreed" ? "합의 완료" : "조율 중"}
                        tone={room.status === "agreed" ? "positive" : "info"}
                        size="sm"
                      />
                    </div>
                    <span style={{ fontSize: "0.78rem", color: "var(--text-dim)", flexShrink: 0 }}>
                      {formatRelativeTime(room.lastMessageAt)}
                    </span>
                  </div>

                  <div style={{ fontSize: "0.875rem", fontWeight: 700, color: "var(--primary-olive)", marginBottom: "4px" }}>
                    {room.courseTitle}
                  </div>

                  <p
                    style={{
                      fontSize: "0.875rem",
                      color: "var(--text-muted)",
                      margin: 0,
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {room.lastMessageText ?? "새로운 협의가 시작되었습니다."}
                  </p>
                </div>

                {room.unreadCount > 0 && (
                  <div
                    aria-label={`안 읽은 메시지 ${room.unreadCount}건`}
                    style={{
                      minWidth: "24px",
                      height: "24px",
                      borderRadius: "50%",
                      background: "var(--electric-chartreuse)",
                      color: "var(--charcoal-deep)",
                      fontSize: "0.75rem",
                      fontWeight: 800,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      padding: "0 6px",
                      flexShrink: 0,
                    }}
                  >
                    {room.unreadCount}
                  </div>
                )}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

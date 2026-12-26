"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getTutorBadgeSummaries, listMyBookings } from "../../lib/api-client";
import { Button, StatusBadge } from "@campus-major-tutoring/ui";
import { useOptionalAuth } from "../../components/auth-provider";

interface ScheduleSlot {
  id: string;
  day: string;
  time: string;
  title: string;
  type: "class" | "free" | "requested";
  tutor?: string;
  location?: string;
  bookingId?: string;
  status?: string;
}

const DAYS = ["월", "화", "수", "목", "금", "토", "일"];
const DAY_MAP: Record<number, string> = {
  0: "일",
  1: "월",
  2: "화",
  3: "수",
  4: "목",
  5: "금",
  6: "토",
};

export default function ScheduleDashboardPage() {
  const { user } = useOptionalAuth();
  const isTutor = Boolean(user?.roles.includes("tutor"));
  const [selectedDay, setSelectedDay] = useState<string>("목");
  const [slots, setSlots] = useState<ScheduleSlot[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    async function loadBookings() {
      setIsLoading(true);
      try {
        const bookings = await listMyBookings();
        if (bookings && bookings.length > 0) {
          const summaries = await getTutorBadgeSummaries(bookings.map((b) => b.tutorId)).catch(() => []);
          const summaryMap = Object.fromEntries(summaries.map((t) => [t.id, t]));

          const mappedClassSlots: ScheduleSlot[] = bookings.map((b) => {
            const start = new Date(b.scheduledStart);
            const end = new Date(b.scheduledEnd);
            const dayStr = DAY_MAP[start.getDay()] ?? "목";
            const startStr = start.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
            const endStr = end.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
            const resolvedTutorName = summaryMap[b.tutorId]?.displayName?.trim() || "프로필 준비 중 튜터";

            return {
              id: b.id,
              bookingId: b.id,
              day: dayStr,
              time: `${startStr} - ${endStr}`,
              title: b.learningGoal || "전공 1:1 튜터링 수업",
              type: "class",
              tutor: resolvedTutorName,
              location: b.location,
              status: b.status,
            };
          });

          setSlots(mappedClassSlots);
        } else {
          setSlots([]);
        }
      } catch (err) {
        console.error("예약 목록 조회 실패:", err);
      } finally {
        setIsLoading(false);
      }
    }

    void loadBookings();
  }, []);

  const daySlots = slots.filter((s) => s.day === selectedDay);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "28px", paddingBottom: "80px" }}>
      {/* Header */}
      <div>
        <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "6px" }}>
          <span
            style={{
              width: "8px",
              height: "8px",
              borderRadius: "50%",
              background: "var(--brand-soft)",
              border: "1px solid var(--lime-border)",
            }}
            aria-hidden="true"
          />
          <span style={{ fontSize: "0.8125rem", fontWeight: 600, letterSpacing: "0.04em", color: "var(--accent)" }}>
            CAMPUS TIMETABLE
          </span>
        </div>
        <h1 className="cmt-section-title" style={{ marginBottom: "6px" }}>
          공강 및 수업 일정
        </h1>
        <p style={{ fontSize: "0.9375rem", color: "var(--ink-2)", margin: 0 }}>
          양측 합의 및 예약 확정된 전공 수업 일정을 요일별로 확인하세요.
        </p>
      </div>

      {/* Days Selector Tabs */}
      <div
        role="tablist"
        aria-label="요일 선택"
        style={{
          display: "flex",
          gap: "6px",
          background: "var(--surface-subtle)",
          border: "1px solid var(--line)",
          padding: "6px",
          borderRadius: "var(--radius-full)",
          overflowX: "auto",
        }}
      >
        {DAYS.map((d) => {
          const isSelected = selectedDay === d;
          const hasClass = slots.some((s) => s.day === d && s.type === "class");
          return (
            <button
              key={d}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setSelectedDay(d)}
              style={{
                flex: 1,
                minWidth: "44px",
                minHeight: "44px",
                padding: "8px 0",
                borderRadius: "var(--radius-full)",
                border: "none",
                background: isSelected ? "var(--brand)" : "transparent",
                color: isSelected ? "#FFFFFF" : "var(--ink)",
                fontWeight: isSelected ? 600 : 500,
                fontSize: "0.9375rem",
                cursor: "pointer",
                position: "relative",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: "4px",
              }}
            >
              <span>{d}</span>
              {hasClass && (
                <span
                  style={{
                    width: "5px",
                    height: "5px",
                    borderRadius: "50%",
                    background: isSelected ? "var(--brand-soft)" : "var(--accent)",
                  }}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Slots List for Selected Day */}
      <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "12px" }}>
          <h2 style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--ink)", margin: 0 }}>
            {selectedDay}요일 일정 ({daySlots.length}개)
          </h2>
          <Link href="/courses">
            <Button variant="secondary" size="sm">
              새 수업 탐색하기
            </Button>
          </Link>
        </div>

        {isLoading ? (
          <div className="cmt-card" style={{ padding: "32px", textAlign: "center", color: "var(--ink-2)" }}>
            일정을 불러오는 중입니다...
          </div>
        ) : daySlots.length === 0 ? (
          <div className="cmt-empty-state">
            <span className="material-symbols-outlined" style={{ fontSize: "36px", color: "var(--ink-3)" }} aria-hidden="true">
              event_busy
            </span>
            <p style={{ margin: "4px 0 8px 0", fontSize: "0.9375rem", color: "var(--ink-2)" }}>
              이 날에는 등록된 일정이 없습니다.
            </p>
            <Link href="/courses">
              <Button size="sm">공강 시간에 전공 수업 찾기</Button>
            </Link>
          </div>
        ) : (
          daySlots.map((slot) => {
            if (slot.type === "class") {
              return (
                <div
                  key={slot.id}
                  className="cmt-card"
                  style={{
                    padding: "24px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "14px",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
                    <StatusBadge label={slot.status ?? "confirmed"} size="sm" />
                    <span style={{ fontSize: "0.875rem", fontWeight: 600, color: "var(--accent)" }}>
                      {slot.time}
                    </span>
                  </div>

                  <div>
                    <h3 style={{ fontSize: "1.25rem", fontWeight: 600, color: "var(--ink)", margin: "0 0 6px 0" }}>
                      {slot.title}
                    </h3>
                    <p style={{ margin: 0, fontSize: "0.875rem", color: "var(--ink-2)" }}>
                      담당: {slot.tutor} · {slot.location}
                    </p>
                  </div>

                  <div style={{ display: "flex", gap: "10px", paddingTop: "12px", borderTop: "1px solid var(--line)", flexWrap: "wrap" }}>
                    {isTutor ? (
                      <>
                        <Link href="/chat">
                          <Button variant="secondary" size="sm">조율 채팅 이동</Button>
                        </Link>
                        {slot.status === "confirmed" && (
                          <Link href="/tutor/dashboard">
                            <Button variant="primary" size="sm">수업 완료 처리</Button>
                          </Link>
                        )}
                      </>
                    ) : slot.status === "completed" ? (
                      <Link href={`/student/reviews/new?bookingId=${encodeURIComponent(slot.bookingId || slot.id)}`}>
                        <Button variant="primary" size="sm">수강 후기 작성하기</Button>
                      </Link>
                    ) : slot.status === "pending_payment" ? (
                      <Link href={`/bookings/${encodeURIComponent(slot.bookingId || slot.id)}/checkout`}>
                        <Button variant="primary" size="sm">수업료 결제하기</Button>
                      </Link>
                    ) : (
                      <Link href="/student/my-classes">
                        <Button variant="secondary" size="sm">내 수업에서 완료/관리</Button>
                      </Link>
                    )}
                  </div>
                </div>
              );
            }

            return (
              <div
                key={slot.id}
                className="cmt-card"
                style={{
                  padding: "16px 20px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <div>
                  <div style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--accent)", marginBottom: "2px" }}>
                    {slot.time}
                  </div>
                  <div style={{ fontSize: "0.9375rem", fontWeight: 600, color: "var(--ink)" }}>
                    {slot.title}
                  </div>
                </div>
                <Link href="/courses">
                  <Button variant="secondary" size="sm">
                    수업 찾기
                  </Button>
                </Link>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

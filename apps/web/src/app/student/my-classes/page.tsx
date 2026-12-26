"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Button, Card, CardBody, StatusBadge } from "@campus-major-tutoring/ui";
import { FreelancerNotice } from "../../../components/freelancer-notice";
import { RoleGuard } from "../../../components/role-guard";
import {
  cancelBooking,
  completeBooking,
  listMyBookings,
  type BookingRecord,
} from "../../../lib/api/bookings";
import { ApiError } from "../../../lib/api/http";

type ClassesTab = "pending_payment" | "upcoming" | "completed";

export default function StudentMyClassesPage() {
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [activeTab, setActiveTab] = useState<ClassesTab>("pending_payment");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadBookings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await listMyBookings();
      setBookings(list);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "내 수업 목록을 불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBookings();
  }, [loadBookings]);

  const pendingList = useMemo(
    () => bookings.filter((b) => b.status === "pending_payment"),
    [bookings],
  );
  const upcomingList = useMemo(
    () => bookings.filter((b) => b.status === "confirmed"),
    [bookings],
  );
  const completedList = useMemo(
    () =>
      bookings.filter(
        (b) => b.status === "completed" || b.status === "canceled" || b.status === "disputed",
      ),
    [bookings],
  );

  const visibleList =
    activeTab === "pending_payment"
      ? pendingList
      : activeTab === "upcoming"
        ? upcomingList
        : completedList;

  async function handleComplete(bookingId: string) {
    setBusyId(bookingId);
    setError(null);
    try {
      await completeBooking(bookingId);
      await loadBookings();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "수업 완료 처리에 실패했습니다.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleCancel(bookingId: string) {
    setBusyId(bookingId);
    setError(null);
    try {
      await cancelBooking(bookingId, "학습자 요청 취소");
      await loadBookings();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "예약 취소에 실패했습니다.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <RoleGuard allowedRoles={["learner"]}>
      <div style={{ display: "flex", flexDirection: "column", gap: "24px", minWidth: 0 }}>
        <div className="cmt-section-header" style={{ marginBottom: 0 }}>
          <div style={{ minWidth: 0 }}>
            <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--accent)", letterSpacing: "0.02em" }}>
              MY CLASSES
            </span>
            <h1 className="cmt-section-title" style={{ marginTop: "4px" }}>내 수업 관리</h1>
            <p className="cmt-section-subtitle">
              결제 대기 중인 예약부터 확정된 수업 학습방, 완료 후 아카이브·후기 작성까지 한 곳에서 관리합니다.
            </p>
          </div>
        </div>

        <FreelancerNotice variant="banner" />

        {error ? (
          <div className="cmt-notice cmt-notice--critical" role="alert">
            <span>{error}</span>
          </div>
        ) : null}

        <div className="cmt-tabs">
          <div className="cmt-tabs__list" role="tablist" aria-label="내 수업 상태 필터">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "pending_payment"}
              className={`cmt-tabs__tab ${activeTab === "pending_payment" ? "cmt-tabs__tab--active" : ""}`}
              onClick={() => setActiveTab("pending_payment")}
            >
              결제 대기 ({pendingList.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "upcoming"}
              className={`cmt-tabs__tab ${activeTab === "upcoming" ? "cmt-tabs__tab--active" : ""}`}
              onClick={() => setActiveTab("upcoming")}
            >
              예정된 수업 ({upcomingList.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "completed"}
              className={`cmt-tabs__tab ${activeTab === "completed" ? "cmt-tabs__tab--active" : ""}`}
              onClick={() => setActiveTab("completed")}
            >
              완료 · 취소된 수업 ({completedList.length})
            </button>
          </div>

          <div className="cmt-tabs__panel" role="tabpanel">
            {loading ? (
              <Card padding="lg">
                <CardBody>
                  <p style={{ color: "var(--ink-2)" }}>수업 목록을 불러오는 중입니다...</p>
                </CardBody>
              </Card>
            ) : visibleList.length === 0 ? (
              <div className="cmt-empty-state">
                <h2 className="cmt-empty-state__title">해당 상태의 수업이 없습니다</h2>
                <p className="cmt-empty-state__desc">
                  개설된 수업을 탐색하거나 전공 튜터와의 채팅에서 수업 조건에 합의해 예약을 시작해 보세요.
                </p>
                <div className="cmt-empty-state__actions">
                  <Link href="/courses">
                    <Button type="button">개설 수업 찾아보기</Button>
                  </Link>
                  <Link href="/chat">
                    <Button type="button" variant="secondary">채팅 목록으로 이동</Button>
                  </Link>
                </div>
              </div>
            ) : (
              <div style={{ display: "grid", gap: "16px" }}>
                {visibleList.map((b) => (
                  <Card key={b.id} padding="md" bordered>
                    <CardBody>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px", flexWrap: "wrap" }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", marginBottom: "6px" }}>
                            {b.status === "disputed" ? (
                              <StatusBadge label="분쟁 검토 중" tone="warning" dot />
                            ) : (
                              <StatusBadge label={b.status} dot />
                            )}
                            <FreelancerNotice variant="badge" />
                          </div>
                          <h3 style={{ fontSize: "1.125rem", fontWeight: 600, color: "var(--ink)" }}>
                            {b.learningGoal}
                          </h3>
                        </div>
                        <strong
                          style={{
                            fontSize: "1.0625rem",
                            fontWeight: 700,
                            color: "var(--ink)",
                            fontFeatureSettings: '"tnum"',
                            whiteSpace: "nowrap",
                          }}
                        >
                          총 {b.agreedPriceAmount.toLocaleString("ko-KR")}원
                        </strong>
                      </div>

                      <div style={{ marginTop: "12px", display: "grid", gap: "6px", fontSize: "0.875rem", color: "var(--ink-2)" }}>
                        <div>
                          일시: {new Date(b.scheduledStart).toLocaleString("ko-KR")} ({b.totalMinutes}분)
                        </div>
                        <div style={{ overflowWrap: "anywhere" }}>장소: {b.location}</div>
                        {b.receiptNo ? (
                          <div style={{ overflowWrap: "anywhere", fontFeatureSettings: '"tnum"' }}>
                            영수증 번호: {b.receiptNo}
                          </div>
                        ) : null}
                      </div>

                      <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", marginTop: "16px" }}>
                        {b.status === "pending_payment" ? (
                          <>
                            <Link href={`/bookings/${encodeURIComponent(b.id)}/checkout`}>
                              <Button type="button" size="sm">결제하기</Button>
                            </Link>
                            <Button
                              type="button"
                              size="sm"
                              variant="danger"
                              isLoading={busyId === b.id}
                              disabled={busyId === b.id}
                              onClick={() => handleCancel(b.id)}
                            >
                              예약 취소
                            </Button>
                          </>
                        ) : null}

                        {b.status === "confirmed" ? (
                          <>
                            <Link href={`/rooms/${encodeURIComponent(b.id)}`}>
                              <Button type="button" size="sm">학습방 가기</Button>
                            </Link>
                            <Link href={`/bookings/${encodeURIComponent(b.id)}/confirmation`}>
                              <Button type="button" size="sm" variant="secondary">티켓 · 영수증</Button>
                            </Link>
                            <Link href={`/chat/${encodeURIComponent(b.conversationId)}`}>
                              <Button type="button" size="sm" variant="outline">채팅방</Button>
                            </Link>
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              isLoading={busyId === b.id}
                              disabled={busyId === b.id}
                              onClick={() => handleComplete(b.id)}
                            >
                              수업 완료 처리
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="danger"
                              isLoading={busyId === b.id}
                              disabled={busyId === b.id}
                              onClick={() => handleCancel(b.id)}
                            >
                              예약 취소
                            </Button>
                          </>
                        ) : null}

                        {b.status === "completed" ? (
                          <>
                            <Link href={`/rooms/${encodeURIComponent(b.id)}`}>
                              <Button type="button" size="sm" variant="outline">학습방 아카이브</Button>
                            </Link>
                            <Link href={`/bookings/${encodeURIComponent(b.id)}/confirmation`}>
                              <Button type="button" size="sm" variant="secondary">영수증 보기</Button>
                            </Link>
                            <Link href={`/student/reviews/new?bookingId=${encodeURIComponent(b.id)}`}>
                              <Button type="button" size="sm">후기 작성하기</Button>
                            </Link>
                          </>
                        ) : null}

                        {b.status === "disputed" ? (
                          <>
                            <Link href={`/rooms/${encodeURIComponent(b.id)}`}>
                              <Button type="button" size="sm" variant="secondary">학습방 기록 보기</Button>
                            </Link>
                            <Link href={`/bookings/${encodeURIComponent(b.id)}/confirmation`}>
                              <Button type="button" size="sm" variant="outline">영수증 보기</Button>
                            </Link>
                          </>
                        ) : null}
                      </div>
                    </CardBody>
                  </Card>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </RoleGuard>
  );
}

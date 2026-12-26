"use client";

import { useCallback, useEffect, useState } from "react";
import { StatusBadge } from "@campus-major-tutoring/ui";
import { listAdminBookings, type AdminBookingRecord } from "../../../lib/api/admin";

const BOOKING_TABS = [
  { key: "all", label: "전체" },
  { key: "pending_payment", label: "결제 대기" },
  { key: "confirmed", label: "예약 확정" },
  { key: "disputed", label: "분쟁 검토 중" },
  { key: "completed", label: "수업 완료" },
  { key: "canceled", label: "취소/환불" },
] as const;

export default function AdminBookingsPage() {
  const [filter, setFilter] = useState<(typeof BOOKING_TABS)[number]["key"]>("all");
  const [bookings, setBookings] = useState<AdminBookingRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);

  const loadBookings = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await listAdminBookings(filter);
      setBookings(data);
      setErrorText(null);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : "예약 목록을 불러오지 못했습니다.");
    } finally {
      setIsLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    void loadBookings();
  }, [loadBookings]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "12px" }}>
        <h2 style={{ margin: 0, fontSize: "1.35rem", fontWeight: 700, color: "var(--ink)" }}>
          전체 예약 · 에스크로 거래 모니터링
        </h2>
        <div className="cmt-tabs" role="tablist" aria-label="예약 상태 필터">
          {BOOKING_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={filter === tab.key}
              onClick={() => setFilter(tab.key)}
              className={`cmt-tab ${filter === tab.key ? "cmt-tab--active" : ""}`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {errorText && (
        <div className="cmt-notice cmt-notice--critical" role="alert">
          {errorText}
        </div>
      )}

      {isLoading ? (
        <div style={{ padding: "40px 0", textAlign: "center", color: "var(--text-muted)" }}>
          거래 내역을 불러오는 중입니다...
        </div>
      ) : bookings.length === 0 ? (
        <div className="cmt-empty-state">
          <p style={{ margin: 0, color: "var(--text-muted)" }}>해당 상태의 예약/거래 내역이 없습니다.</p>
        </div>
      ) : (
        <div className="cmt-table-wrap">
          <table className="cmt-table">
            <thead>
              <tr>
                <th>예약 ID</th>
                <th>수업 목표</th>
                <th>학습자 / 프리랜서 튜터</th>
                <th>일시</th>
                <th>총 수업료</th>
                <th>결제/영수증</th>
                <th>상태</th>
              </tr>
            </thead>
            <tbody>
              {bookings.map((b) => (
                <tr key={b.id}>
                  <td>{b.id}</td>
                  <td>{b.learningGoal}</td>
                  <td>
                    {b.learnerId} → {b.tutorId}
                  </td>
                  <td>
                    {new Date(b.scheduledStart).toLocaleDateString("ko-KR")} ({b.totalMinutes}분)
                  </td>
                  <td>총 {b.agreedPriceAmount.toLocaleString()}원</td>
                  <td>{b.receiptNo ? `${b.paymentMethod ?? "escrow"} (${b.receiptNo})` : "미결제"}</td>
                  <td>
                    <StatusBadge label={b.status} size="sm" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

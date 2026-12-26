"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Button, StatusBadge } from "@campus-major-tutoring/ui";
import { FreelancerNotice } from "../../../../components/freelancer-notice";
import { RoleGuard } from "../../../../components/role-guard";
import {
  getBookingDetail,
  type BookingDetailResponse,
  type PaymentMethod,
} from "../../../../lib/api/bookings";
import { ApiError } from "../../../../lib/api/http";

const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  card: "신용 · 체크카드 · 모의 결제(테스트 환경)",
  bank_transfer: "계좌이체 · 모의 결제(테스트 환경)",
  easy_pay: "간편결제 · 모의 결제(테스트 환경)",
};

function toIcsTimestamp(iso: string): string {
  return new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function downloadBookingIcs(detail: BookingDetailResponse) {
  const { booking } = detail;
  const icsContent = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//CampusMajorTutoring//BookingTicket//KO",
    "BEGIN:VEVENT",
    `UID:${booking.id}@campus-major-tutoring`,
    `DTSTAMP:${toIcsTimestamp(new Date().toISOString())}`,
    `DTSTART:${toIcsTimestamp(booking.scheduledStart)}`,
    `DTEND:${toIcsTimestamp(booking.scheduledEnd)}`,
    `SUMMARY:전공한시간 1:1 튜터링 (${booking.learningGoal})`,
    `LOCATION:${booking.location}`,
    `DESCRIPTION:예약번호 ${booking.id} / 영수증 ${booking.receiptNo ?? "-"}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");

  const blob = new Blob([icsContent], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `전공한시간-수업-${booking.id}.ics`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export default function BookingConfirmationPage() {
  const params = useParams();
  const bookingId = typeof params?.id === "string" ? params.id : "";

  const [detail, setDetail] = useState<BookingDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!bookingId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    getBookingDetail(bookingId)
      .then((res) => {
        if (!cancelled) setDetail(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof ApiError ? err.message : "예약 티켓 정보를 불러오지 못했습니다.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [bookingId]);

  return (
    <RoleGuard allowedRoles={["learner", "tutor"]}>
      <div style={{ display: "flex", flexDirection: "column", gap: "24px", maxWidth: "640px", margin: "0 auto" }}>
        <div style={{ textAlign: "center" }}>
          <span className="cmt-hero-badge">예약 및 에스크로 보호 확정</span>
          <h1 style={{ fontSize: "1.75rem", fontWeight: 700, marginTop: "10px", color: "var(--ink)" }}>
            수업 확정 티켓 · 영수증
          </h1>
          <p style={{ color: "var(--text-muted)", fontSize: "0.9375rem", marginTop: "4px" }}>
            결제 내역과 수업 일정을 확인하고 캘린더(.ics)에 추가하세요.
          </p>
        </div>

        <div className="cmt-notice cmt-notice--info" role="status">
          <span className="cmt-notice__title">모의 결제(테스트 환경)</span>
          <span>실제 카드 승인·계좌 출금이 일어나지 않는 모의 결제입니다.</span>
        </div>

        <ol className="cmt-stepper" aria-label="결제 완료 단계">
          <li className="cmt-stepper__step cmt-stepper__step--done">
            <span className="cmt-stepper__marker">1</span>
            <span className="cmt-stepper__label">합의서 확인</span>
          </li>
          <li className="cmt-stepper__step cmt-stepper__step--done">
            <span className="cmt-stepper__marker">2</span>
            <span className="cmt-stepper__label">결제 · 동의</span>
          </li>
          <li className="cmt-stepper__step cmt-stepper__step--done">
            <span className="cmt-stepper__marker">3</span>
            <span className="cmt-stepper__label">확정 티켓 발급</span>
          </li>
        </ol>

        {loading ? (
          <div className="cmt-notice cmt-notice--info">티켓 정보를 불러오는 중입니다...</div>
        ) : error || !detail ? (
          <div className="cmt-notice cmt-notice--critical" role="alert">
            <span>{error ?? "예약 정보를 찾을 수 없습니다."}</span>
            <Link href="/student/my-classes">
              <Button size="sm" variant="secondary">내 수업 목록으로 이동</Button>
            </Link>
          </div>
        ) : (
          <div className="cmt-ticket-card" style={{ padding: "24px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <StatusBadge label={detail.booking.status} dot />
                <FreelancerNotice variant="badge" />
              </div>
              <span style={{ fontSize: "0.875rem", fontWeight: 700, color: "var(--text-muted)" }}>
                영수증 {detail.booking.receiptNo ?? detail.latestTransaction?.receiptNo ?? "발급 대기"}
              </span>
            </div>

            <h2 style={{ fontSize: "1.25rem", fontWeight: 700, marginTop: "14px", color: "var(--ink)" }}>
              {detail.booking.learningGoal}
            </h2>

            <div className="cmt-ticket-notch-container">
              <div className="cmt-ticket-notch-left" />
              <div className="cmt-ticket-perforation" />
              <div className="cmt-ticket-notch-right" />
            </div>

            <div style={{ display: "grid", gap: "10px", fontSize: "0.9375rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: "12px" }}>
                <span style={{ color: "var(--text-muted)" }}>예약 번호</span>
                <strong>{detail.booking.id}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", gap: "12px" }}>
                <span style={{ color: "var(--text-muted)" }}>수업 일시</span>
                <strong>
                  {new Date(detail.booking.scheduledStart).toLocaleString("ko-KR")} ({detail.booking.totalMinutes}분)
                </strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", gap: "12px" }}>
                <span style={{ color: "var(--text-muted)" }}>수업 장소</span>
                <strong>{detail.booking.location}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", gap: "12px" }}>
                <span style={{ color: "var(--text-muted)" }}>결제 수단</span>
                <strong>
                  {detail.booking.paymentMethod
                    ? PAYMENT_METHOD_LABELS[detail.booking.paymentMethod]
                    : "미결제"}
                </strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", gap: "12px" }}>
                <span style={{ color: "var(--text-muted)" }}>총 결제 금액 (학습자 수수료 0원)</span>
                <strong>총 {detail.booking.agreedPriceAmount.toLocaleString("ko-KR")}원</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", gap: "12px" }}>
                <span style={{ color: "var(--text-muted)" }}>에스크로 보호 상태</span>
                <strong>{detail.obligation?.status ?? "pending"}</strong>
              </div>
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", marginTop: "24px" }}>
              {(detail.booking.status === "confirmed" ||
                detail.booking.status === "completed" ||
                detail.booking.status === "disputed") && (
                <Link href={`/rooms/${encodeURIComponent(detail.booking.id)}`}>
                  <Button type="button">학습방 가기</Button>
                </Link>
              )}
              <Button type="button" variant="secondary" onClick={() => downloadBookingIcs(detail)}>
                캘린더(.ics) 다운로드
              </Button>
              <Link href="/student/my-classes">
                <Button type="button" variant="outline">내 수업 목록</Button>
              </Link>
              <Link href={`/chat/${encodeURIComponent(detail.booking.conversationId)}`}>
                <Button type="button" variant="outline">협의 채팅방</Button>
              </Link>
            </div>
          </div>
        )}
      </div>
    </RoleGuard>
  );
}

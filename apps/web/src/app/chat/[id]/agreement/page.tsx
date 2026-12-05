"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Button } from "@campus-major-tutoring/ui";
import { listMyBookings, type BookingRecord } from "../../../../lib/api/bookings";
import { ApiError } from "../../../../lib/api/http";

/**
 * 협의방 ID와 연결된 실예약을 조회해 결제 또는 티켓 화면으로 연결한다.
 */
export default function AgreementConfirmationPage() {
  const params = useParams();
  const router = useRouter();
  const chatId = typeof params?.id === "string" ? params.id : "";

  const [booking, setBooking] = useState<BookingRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!chatId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    listMyBookings()
      .then((list) => {
        if (cancelled) return;
        const matched = list.find((item) => item.conversationId === chatId) ?? null;
        setBooking(matched);
        if (matched?.status === "pending_payment") {
          router.replace(`/bookings/${encodeURIComponent(matched.id)}/checkout`);
        } else if (matched?.status === "confirmed" || matched?.status === "completed") {
          router.replace(`/bookings/${encodeURIComponent(matched.id)}/confirmation`);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof ApiError ? err.message : "예약 정보를 조회하지 못했습니다.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [chatId, router]);

  if (loading) {
    return (
      <div className="cmt-notice cmt-notice--info" role="status">
        <span>협의와 연결된 예약 정보를 확인하고 있습니다...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="cmt-notice cmt-notice--critical" role="alert">
        <span>{error}</span>
        <Link href={`/chat/${encodeURIComponent(chatId)}`}>
          <Button size="sm" variant="secondary">채팅방으로 돌아가기</Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="cmt-empty-state">
      <h1 className="cmt-empty-state__title">
        {booking ? `예약 상태: ${booking.status}` : "아직 생성된 예약이 없습니다"}
      </h1>
      <p className="cmt-empty-state__desc">
        채팅방에서 최종 제안서에 양측이 모두 동의한 뒤 예약을 생성하면 결제 및 티켓 화면으로 이동할 수 있습니다.
      </p>
      <div className="cmt-empty-state__actions">
        <Link href={`/chat/${encodeURIComponent(chatId)}`}>
          <Button type="button">채팅방으로 돌아가기</Button>
        </Link>
        <Link href="/student/my-classes">
          <Button type="button" variant="secondary">내 수업 목록</Button>
        </Link>
      </div>
    </div>
  );
}

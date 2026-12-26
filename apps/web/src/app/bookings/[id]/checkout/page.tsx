"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Button, Card, CardBody, StatusBadge } from "@campus-major-tutoring/ui";
import { FreelancerNotice } from "../../../../components/freelancer-notice";
import { RoleGuard } from "../../../../components/role-guard";
import {
  getBookingDetail,
  payBooking,
  type BookingDetailResponse,
  type PaymentMethod,
} from "../../../../lib/api/bookings";
import { ApiError } from "../../../../lib/api/http";

const PAYMENT_METHODS: { value: PaymentMethod; label: string; desc: string }[] = [
  {
    value: "card",
    label: "신용 · 체크카드 · 모의 결제(테스트 환경)",
    desc: "실제 카드 승인·계좌 출금이 일어나지 않는 모의 결제입니다",
  },
  {
    value: "bank_transfer",
    label: "계좌이체 · 모의 결제(테스트 환경)",
    desc: "실제 카드 승인·계좌 출금이 일어나지 않는 모의 결제입니다",
  },
  {
    value: "easy_pay",
    label: "간편결제 · 모의 결제(테스트 환경)",
    desc: "실제 카드 승인·계좌 출금이 일어나지 않는 모의 결제입니다",
  },
];

function formatDateTimeRange(startIso: string, endIso: string): string {
  const start = new Date(startIso);
  const end = new Date(endIso);
  const dateStr = start.toLocaleDateString("ko-KR", {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "short",
  });
  const startTime = start.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" });
  const endTime = end.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" });
  return `${dateStr} ${startTime} ~ ${endTime}`;
}

export default function BookingCheckoutPage() {
  const params = useParams();
  const router = useRouter();
  const bookingId = typeof params?.id === "string" ? params.id : "";

  const [detail, setDetail] = useState<BookingDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("card");
  const [escrowAgreed, setEscrowAgreed] = useState(false);
  const [freelancerAgreed, setFreelancerAgreed] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const idempotencyKey = useMemo(() => {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return `pay-${bookingId}-${crypto.randomUUID()}`;
    }
    return `pay-${bookingId}-${Date.now()}`;
  }, [bookingId]);

  useEffect(() => {
    if (!bookingId) return;
    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    getBookingDetail(bookingId)
      .then((res) => {
        if (!cancelled) setDetail(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(
            err instanceof ApiError ? err.message : "예약 정보를 불러오지 못했습니다.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [bookingId]);

  async function handlePay() {
    setSubmitError(null);
    if (!escrowAgreed) {
      setSubmitError("에스크로 결제 보호 및 환불 규정에 동의해주세요.");
      return;
    }
    if (!freelancerAgreed) {
      setSubmitError("튜터가 독립 프리랜서임을 확인하고 동의해야 결제를 진행할 수 있습니다.");
      return;
    }

    setSubmitting(true);
    try {
      await payBooking(
        bookingId,
        {
          paymentMethod,
          freelancerNoticeAccepted: true,
        },
        idempotencyKey,
      );
      router.push(`/bookings/${encodeURIComponent(bookingId)}/confirmation`);
    } catch (err) {
      setSubmitError(
        err instanceof ApiError ? err.message : "결제 처리 중 오류가 발생했습니다.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <RoleGuard allowedRoles={["learner"]}>
      <div style={{ display: "flex", flexDirection: "column", gap: "24px", maxWidth: "780px", margin: "0 auto" }}>
        <div>
          <span className="cmt-hero-badge">모의 결제(테스트 환경)</span>
          <h1 style={{ fontSize: "1.75rem", fontWeight: 700, marginTop: "10px", color: "var(--ink)" }}>
            수업 에스크로 결제
          </h1>
          <p style={{ color: "var(--text-muted)", fontSize: "0.9375rem", marginTop: "4px" }}>
            실제 카드 승인·계좌 출금이 일어나지 않는 모의 결제입니다.
          </p>
        </div>

        {/* 3단계 Stepper */}
        <ol className="cmt-stepper" aria-label="결제 진행 단계">
          <li className="cmt-stepper__step cmt-stepper__step--done">
            <span className="cmt-stepper__marker">1</span>
            <span className="cmt-stepper__label">합의서 · 일정 확인</span>
            <span className="cmt-stepper__desc">제안서 조건 확정 완료</span>
          </li>
          <li className="cmt-stepper__step cmt-stepper__step--active">
            <span className="cmt-stepper__marker">2</span>
            <span className="cmt-stepper__label">결제 · 필수 동의</span>
            <span className="cmt-stepper__desc">에스크로 예치 및 고지 확인</span>
          </li>
          <li className="cmt-stepper__step">
            <span className="cmt-stepper__marker">3</span>
            <span className="cmt-stepper__label">예약 확정 · 티켓</span>
            <span className="cmt-stepper__desc">영수증 및 캘린더 발급</span>
          </li>
        </ol>

        {loading ? (
          <Card padding="lg">
            <CardBody>
              <p style={{ color: "var(--text-muted)" }}>예약 및 납부 정보를 불러오는 중입니다...</p>
            </CardBody>
          </Card>
        ) : loadError || !detail ? (
          <div className="cmt-notice cmt-notice--critical" role="alert">
            <strong>예약 조회 실패</strong>
            <span>{loadError ?? "예약 정보를 찾을 수 없습니다."}</span>
            <div style={{ marginTop: "8px" }}>
              <Link href="/student/my-classes">
                <Button variant="secondary" size="sm">내 수업 목록으로 이동</Button>
              </Link>
            </div>
          </div>
        ) : detail.booking.status !== "pending_payment" ? (
          <div className="cmt-notice cmt-notice--info" role="status">
            <strong>이미 처리된 예약입니다</strong>
            <span>현재 상태: {detail.booking.status}</span>
            <div style={{ display: "flex", gap: "10px", marginTop: "8px" }}>
              <Link href={`/bookings/${encodeURIComponent(detail.booking.id)}/confirmation`}>
                <Button size="sm">예약 티켓 확인하기</Button>
              </Link>
              <Link href="/student/my-classes">
                <Button variant="secondary" size="sm">내 수업 목록</Button>
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div className="cmt-notice cmt-notice--info" role="status">
              <span className="cmt-notice__title">모의 결제(테스트 환경)</span>
              <span>
                실제 카드 승인·계좌 출금이 일어나지 않는 모의 결제입니다. 현재{" "}
                <strong>TestEscrowPaymentGateway</strong> 모드로 동작 중이며 에스크로 승인(`authorized`) 상태와 모의 영수증이 발급됩니다.
              </span>
            </div>

            {/* 수업 정보 확인 */}
            <Card padding="md" bordered>
              <CardBody>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", marginBottom: "14px", flexWrap: "wrap" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    <h2 style={{ fontSize: "1.125rem", fontWeight: 700, color: "var(--ink)" }}>수업 및 튜터 정보</h2>
                    <FreelancerNotice variant="badge" />
                  </div>
                  <StatusBadge label={detail.booking.status} />
                </div>

                <div style={{ display: "grid", gap: "10px", fontSize: "0.9375rem" }}>
                  <div>
                    <strong style={{ color: "var(--text-muted)" }}>수업 일시: </strong>
                    <span>{formatDateTimeRange(detail.booking.scheduledStart, detail.booking.scheduledEnd)} ({detail.booking.totalMinutes}분)</span>
                  </div>
                  <div>
                    <strong style={{ color: "var(--text-muted)" }}>수업 장소: </strong>
                    <span>{detail.booking.location}</span>
                  </div>
                  <div>
                    <strong style={{ color: "var(--text-muted)" }}>학습 목표: </strong>
                    <span>{detail.booking.learningGoal}</span>
                  </div>
                  <div>
                    <strong style={{ color: "var(--text-muted)" }}>담당 튜터 ID: </strong>
                    <span>{detail.booking.tutorId}</span>
                  </div>
                </div>
              </CardBody>
            </Card>

            {/* 금액 명세 */}
            <Card padding="md" bordered>
              <CardBody>
                <h2 style={{ fontSize: "1.125rem", fontWeight: 700, marginBottom: "14px", color: "var(--ink)" }}>결제 금액 명세</h2>
                <div style={{ display: "flex", flexDirection: "column", gap: "10px", fontSize: "0.9375rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "var(--text-muted)" }}>합의된 총 수업료</span>
                    <strong>총 {detail.booking.agreedPriceAmount.toLocaleString("ko-KR")}원</strong>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "var(--text-muted)" }}>학습자 플랫폼 수수료</span>
                    <strong style={{ color: "var(--tone-positive-text)" }}>0원 (무료)</strong>
                  </div>
                  <hr style={{ border: "none", borderTop: "1px solid var(--border-subtle)", margin: "4px 0" }} />
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "1.125rem" }}>
                    <strong>최종 에스크로 결제 금액 (총액)</strong>
                    <strong>
                      총 {(detail.obligation?.totalAmount ?? detail.booking.agreedPriceAmount).toLocaleString("ko-KR")}원
                    </strong>
                  </div>
                </div>
              </CardBody>
            </Card>

            {/* 결제 수단 선택 */}
            <Card padding="md" bordered>
              <CardBody>
                <h2 style={{ fontSize: "1.125rem", fontWeight: 700, marginBottom: "14px", color: "var(--ink)" }}>모의 결제 수단 선택</h2>
                <div style={{ display: "grid", gap: "10px" }}>
                  {PAYMENT_METHODS.map((item) => (
                    <label
                      key={item.value}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "12px",
                        padding: "14px 16px",
                        borderRadius: "var(--radius-md)",
                        border:
                          paymentMethod === item.value
                            ? "2px solid var(--ink)"
                            : "1px solid var(--line)",
                        background:
                          paymentMethod === item.value ? "var(--surface-subtle)" : "var(--surface)",
                        cursor: "pointer",
                      }}
                    >
                      <input
                        type="radio"
                        name="paymentMethod"
                        value={item.value}
                        checked={paymentMethod === item.value}
                        onChange={() => setPaymentMethod(item.value)}
                      />
                      <div>
                        <div style={{ fontWeight: 700 }}>{item.label}</div>
                        <div style={{ fontSize: "0.875rem", color: "var(--text-muted)" }}>{item.desc}</div>
                      </div>
                    </label>
                  ))}
                </div>
              </CardBody>
            </Card>

            {/* 필수 동의 2종 */}
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              <div className="cmt-freelancer-agreement">
                <label htmlFor="escrow-refund-agreement" className="cmt-freelancer-agreement__check">
                  <input
                    id="escrow-refund-agreement"
                    type="checkbox"
                    className="cmt-freelancer-agreement__checkbox"
                    checked={escrowAgreed}
                    onChange={(e) => setEscrowAgreed(e.target.checked)}
                  />
                  <span>
                    [필수] 에스크로 결제 보호 및 취소·환불 규정에 동의합니다. 결제 대금은 수업 완료 확정 전까지 플랫폼 에스크로에 안전하게 보관되며, 수업 시작 전 취소 시 전액 환불됩니다.
                  </span>
                </label>
              </div>

              <FreelancerNotice
                variant="agreement"
                checked={freelancerAgreed}
                onCheckedChange={setFreelancerAgreed}
              />
            </div>

            {submitError ? (
              <div className="cmt-notice cmt-notice--critical" role="alert">
                <span>{submitError}</span>
              </div>
            ) : null}

            <div style={{ display: "flex", justifyContent: "space-between", gap: "12px", flexWrap: "wrap" }}>
              <Link href="/student/my-classes">
                <Button type="button" variant="secondary">내 수업으로 돌아가기</Button>
              </Link>
              <Button
                type="button"
                size="lg"
                isLoading={submitting}
                disabled={submitting}
                onClick={handlePay}
              >
                {(detail.obligation?.totalAmount ?? detail.booking.agreedPriceAmount).toLocaleString("ko-KR")}원 모의 결제 진행하기
              </Button>
            </div>
          </>
        )}
      </div>
    </RoleGuard>
  );
}

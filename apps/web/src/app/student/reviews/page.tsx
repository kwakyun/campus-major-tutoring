"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button, Card, CardBody, StatusBadge } from "@campus-major-tutoring/ui";
import { listMyBookings, type BookingRecord } from "../../../lib/api-client";
import { listStudentReviews, type ReviewRecord } from "../../../lib/api/reviews";
import { RoleGuard } from "../../../components/role-guard";

function StudentReviewsContent() {
  const [reviews, setReviews] = useState<ReviewRecord[]>([]);
  const [completedBookings, setCompletedBookings] = useState<BookingRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      setIsLoading(true);
      setErrorText(null);
      try {
        const [myReviews, myBookings] = await Promise.all([
          listStudentReviews(),
          listMyBookings(),
        ]);
        setReviews(myReviews);
        setCompletedBookings(myBookings.filter((b) => (b.status as string) === "completed"));
      } catch (err) {
        setErrorText(err instanceof Error ? err.message : "후기 목록을 불러오지 못했습니다.");
      } finally {
        setIsLoading(false);
      }
    }
    void load();
  }, []);

  const reviewedBookingIds = new Set(reviews.map((r) => r.bookingId));
  const pendingReviewBookings = completedBookings.filter(
    (b) => !reviewedBookingIds.has(b.id),
  );

  return (
    <div style={{ maxWidth: "820px", margin: "0 auto", display: "flex", flexDirection: "column", gap: "28px", minWidth: 0 }}>
      <div className="cmt-section-header" style={{ marginBottom: 0 }}>
        <div style={{ minWidth: 0 }}>
          <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--accent)", letterSpacing: "0.02em" }}>
            STUDENT REVIEWS
          </span>
          <h1 style={{ margin: "4px 0 6px 0", fontSize: "1.75rem", fontWeight: 700, color: "var(--ink)" }}>
            내 수강 후기 관리
          </h1>
          <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--ink-2)" }}>
            완료된 1:1 수업에 대해 후기를 작성하고 내가 남긴 평가를 확인할 수 있습니다.
          </p>
        </div>
        <Link href="/student/my-classes">
          <Button variant="secondary" size="sm">
            내 수업으로 돌아가기
          </Button>
        </Link>
      </div>

      {errorText && (
        <div
          role="alert"
          style={{
            padding: "12px 16px",
            borderRadius: "var(--radius-md)",
            background: "var(--tone-critical-bg)",
            color: "var(--tone-critical-text)",
            fontSize: "0.86rem",
          }}
        >
          {errorText}
        </div>
      )}

      {isLoading ? (
        <Card>
          <CardBody>
            <p style={{ margin: 0, color: "var(--ink-2)" }}>후기 및 완료된 수업을 불러오는 중...</p>
          </CardBody>
        </Card>
      ) : (
        <>
          <section style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <h2 style={{ margin: 0, fontSize: "1.25rem", fontWeight: 700, color: "var(--ink)" }}>
              후기 작성 대기 중인 완료 수업 ({pendingReviewBookings.length})
            </h2>
            {pendingReviewBookings.length === 0 ? (
              <Card>
                <CardBody>
                  <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--ink-2)" }}>
                    현재 후기 작성이 필요한 완료 수업이 없습니다.
                  </p>
                </CardBody>
              </Card>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                {pendingReviewBookings.map((booking) => (
                  <Card key={booking.id}>
                    <CardBody>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "16px", flexWrap: "wrap" }}>
                        <div style={{ display: "flex", flexDirection: "column", gap: "4px", minWidth: 0 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                            <strong style={{ fontSize: "0.98rem", fontWeight: 600, color: "var(--ink)" }}>
                              {booking.learningGoal || "전공 1:1 튜터링"}
                            </strong>
                            <StatusBadge label="수업 완료" tone="positive" size="sm" />
                          </div>
                          <span style={{ fontSize: "0.82rem", color: "var(--ink-2)", fontFeatureSettings: '"tnum"' }}>
                            일정: {new Date(booking.scheduledStart).toLocaleString("ko-KR")} · 장소: {booking.location} · 총 {booking.agreedPriceAmount.toLocaleString("ko-KR")}원
                          </span>
                        </div>
                        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                          <Link href={`/rooms/${encodeURIComponent(booking.id)}`}>
                            <Button size="sm" variant="outline">학습방 아카이브</Button>
                          </Link>
                          <Link href={`/student/reviews/new?bookingId=${encodeURIComponent(booking.id)}`}>
                            <Button size="sm">후기 작성하기</Button>
                          </Link>
                        </div>
                      </div>
                    </CardBody>
                  </Card>
                ))}
              </div>
            )}
          </section>

          <section style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <h2 style={{ margin: 0, fontSize: "1.25rem", fontWeight: 700, color: "var(--ink)" }}>
              내가 작성한 후기 ({reviews.length})
            </h2>
            {reviews.length === 0 ? (
              <Card>
                <CardBody>
                  <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--ink-2)" }}>
                    아직 작성한 후기가 없습니다.
                  </p>
                </CardBody>
              </Card>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                {reviews.map((review) => (
                  <Card key={review.id}>
                    <CardBody>
                      <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                          <span style={{ fontWeight: 600, color: "var(--accent)", fontFeatureSettings: '"tnum"' }}>
                            {"★".repeat(review.rating)}{"☆".repeat(5 - review.rating)} ({review.rating}/5)
                          </span>
                          <span style={{ fontSize: "0.8125rem", color: "var(--ink-3)" }}>
                            {new Date(review.createdAt).toLocaleDateString()}
                          </span>
                        </div>
                        {review.tags.length > 0 && (
                          <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                            {review.tags.map((tag) => (
                              <span
                                key={tag}
                                style={{
                                  fontSize: "0.8125rem",
                                  fontWeight: 500,
                                  padding: "4px 12px",
                                  borderRadius: "var(--radius-full)",
                                  background: "var(--surface-subtle)",
                                  border: "1px solid var(--line)",
                                  color: "var(--ink-2)",
                                }}
                              >
                                #{tag}
                              </span>
                            ))}
                          </div>
                        )}
                        {review.comment && (
                          <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--ink)", lineHeight: 1.6 }}>
                            {review.comment}
                          </p>
                        )}
                      </div>
                    </CardBody>
                  </Card>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

export default function StudentReviewsPage() {
  return (
    <RoleGuard allowedRoles={["learner"]}>
      <StudentReviewsContent />
    </RoleGuard>
  );
}

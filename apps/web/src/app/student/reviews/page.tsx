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
    <div style={{ maxWidth: "820px", margin: "0 auto", display: "flex", flexDirection: "column", gap: "28px" }}>
      <div className="cmt-section-header">
        <div>
          <span style={{ fontSize: "0.78rem", fontWeight: 800, color: "var(--primary-olive)", letterSpacing: "0.04em" }}>
            STUDENT REVIEWS
          </span>
          <h1 style={{ margin: "4px 0 6px 0", fontSize: "1.9rem", fontWeight: 800, color: "var(--charcoal-deep)" }}>
            내 수강 후기 관리
          </h1>
          <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--text-muted)" }}>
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
            <p style={{ margin: 0, color: "var(--text-muted)" }}>후기 및 완료된 수업을 불러오는 중...</p>
          </CardBody>
        </Card>
      ) : (
        <>
          <section style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <h2 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 800, color: "var(--charcoal-deep)" }}>
              후기 작성 대기 중인 완료 수업 ({pendingReviewBookings.length})
            </h2>
            {pendingReviewBookings.length === 0 ? (
              <Card>
                <CardBody>
                  <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--text-muted)" }}>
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
                        <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                            <strong style={{ fontSize: "0.98rem", color: "var(--charcoal-deep)" }}>
                              {booking.learningGoal || "전공 1:1 튜터링"}
                            </strong>
                            <StatusBadge label="수업 완료" tone="positive" size="sm" />
                          </div>
                          <span style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>
                            일정: {new Date(booking.scheduledStart).toLocaleString()} · 장소: {booking.location}
                          </span>
                        </div>
                        <Link href={`/student/reviews/new?bookingId=${encodeURIComponent(booking.id)}`}>
                          <Button size="sm">후기 작성하기</Button>
                        </Link>
                      </div>
                    </CardBody>
                  </Card>
                ))}
              </div>
            )}
          </section>

          <section style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <h2 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 800, color: "var(--charcoal-deep)" }}>
              내가 작성한 후기 ({reviews.length})
            </h2>
            {reviews.length === 0 ? (
              <Card>
                <CardBody>
                  <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--text-muted)" }}>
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
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <span style={{ fontWeight: 800, color: "var(--charcoal-deep)" }}>
                            {"★".repeat(review.rating)}{"☆".repeat(5 - review.rating)} ({review.rating}/5)
                          </span>
                          <span style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>
                            {new Date(review.createdAt).toLocaleDateString()}
                          </span>
                        </div>
                        {review.tags.length > 0 && (
                          <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                            {review.tags.map((tag) => (
                              <span
                                key={tag}
                                style={{
                                  fontSize: "0.76rem",
                                  fontWeight: 700,
                                  padding: "3px 10px",
                                  borderRadius: "var(--radius-full)",
                                  background: "var(--bg-ivory)",
                                  color: "var(--charcoal-deep)",
                                }}
                              >
                                #{tag}
                              </span>
                            ))}
                          </div>
                        )}
                        {review.comment && (
                          <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--charcoal-deep)", lineHeight: 1.55 }}>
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

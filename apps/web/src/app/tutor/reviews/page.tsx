"use client";

import { useEffect, useState } from "react";
import { Card, CardBody, StatusBadge } from "@campus-major-tutoring/ui";
import { listMyTutorReviews, type ReviewRecord } from "../../../lib/api/reviews";
import { RoleGuard } from "../../../components/role-guard";
import { TutorSubnav } from "../_components/tutor-subnav";

function TutorReviewsContent() {
  const [reviews, setReviews] = useState<ReviewRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      setIsLoading(true);
      setErrorText(null);
      try {
        const list = await listMyTutorReviews();
        setReviews(list);
      } catch (err) {
        setErrorText(err instanceof Error ? err.message : "후기 목록을 불러오지 못했습니다.");
      } finally {
        setIsLoading(false);
      }
    }
    void load();
  }, []);

  const averageRating =
    reviews.length > 0
      ? (reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1)
      : "-";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "24px", minWidth: 0 }}>
      <TutorSubnav />

      <div className="cmt-section-header" style={{ marginBottom: 0 }}>
        <div style={{ minWidth: 0 }}>
          <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--accent)", letterSpacing: "0.02em" }}>
            TUTOR REVIEWS (READ ONLY)
          </span>
          <h1 style={{ margin: "4px 0 6px 0", fontSize: "1.75rem", fontWeight: 700, color: "var(--ink)" }}>
            내가 받은 수강 후기
          </h1>
          <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--ink-2)" }}>
            수업을 완료한 수강생(학생)이 남긴 후기를 열람할 수 있습니다. (후기 작성은 수강생 전용 기능입니다)
          </p>
        </div>
        <StatusBadge label="열람 전용" tone="neutral" />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "16px" }}>
        <Card>
          <CardBody>
            <div style={{ fontSize: "0.8125rem", fontWeight: 500, color: "var(--ink-3)" }}>총 받은 후기</div>
            <div style={{ fontSize: "1.75rem", fontWeight: 700, color: "var(--ink)", marginTop: "6px", fontFeatureSettings: '"tnum"' }}>
              {isLoading ? "-" : `${reviews.length}건`}
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div style={{ fontSize: "0.8125rem", fontWeight: 500, color: "var(--ink-3)" }}>평균 평점</div>
            <div style={{ fontSize: "1.75rem", fontWeight: 700, color: "var(--ink)", marginTop: "6px", fontFeatureSettings: '"tnum"' }}>
              ★ {isLoading ? "-" : averageRating}
            </div>
          </CardBody>
        </Card>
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
            <p style={{ margin: 0, color: "var(--ink-2)" }}>후기 목록을 불러오는 중...</p>
          </CardBody>
        </Card>
      ) : reviews.length === 0 ? (
        <Card>
          <CardBody>
            <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--ink-2)" }}>
              아직 등록된 수강 후기가 없습니다.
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
                    <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                      <strong style={{ color: "var(--ink)", fontWeight: 600 }}>{review.learnerDisplayName}</strong>
                      <span style={{ fontWeight: 600, color: "var(--accent)", fontFeatureSettings: '"tnum"' }}>
                        {"★".repeat(review.rating)}{"☆".repeat(5 - review.rating)} ({review.rating}/5)
                      </span>
                    </div>
                    <span style={{ fontSize: "0.8rem", color: "var(--ink-3)" }}>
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
    </div>
  );
}

export default function TutorReviewsPage() {
  return (
    <RoleGuard allowedRoles={["tutor"]}>
      <TutorReviewsContent />
    </RoleGuard>
  );
}

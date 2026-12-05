"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Card, StatusBadge } from "@campus-major-tutoring/ui";
import {
  listAdminReviews,
  updateAdminReviewVisibility,
  type AdminReviewRecord,
} from "../../../lib/api/admin";

const REVIEW_TABS = [
  { key: "all", label: "전체 후기" },
  { key: "visible", label: "공개 중" },
  { key: "hidden", label: "숨김 처리됨" },
] as const;

export default function AdminReviewsPage() {
  const [filter, setFilter] = useState<(typeof REVIEW_TABS)[number]["key"]>("all");
  const [reviews, setReviews] = useState<AdminReviewRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);

  const loadReviews = useCallback(async () => {
    setIsLoading(true);
    try {
      const isHiddenParam = filter === "all" ? undefined : filter === "hidden";
      const data = await listAdminReviews(isHiddenParam);
      setReviews(data);
      setErrorText(null);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : "후기 목록을 불러오지 못했습니다.");
    } finally {
      setIsLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    void loadReviews();
  }, [loadReviews]);

  async function handleToggleVisibility(review: AdminReviewRecord) {
    const nextHidden = !review.isHidden;
    setProcessingId(review.id);
    setErrorText(null);
    try {
      await updateAdminReviewVisibility(
        review.id,
        nextHidden,
        nextHidden ? "운영자 정책 검토에 따른 블라인드 처리" : "운영자 검토 후 공개 복구",
      );
      await loadReviews();
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : "후기 노출 상태 변경에 실패했습니다.");
    } finally {
      setProcessingId(null);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "12px" }}>
        <h2 style={{ margin: 0, fontSize: "1.35rem", fontWeight: 800, color: "var(--charcoal-deep)" }}>
          수업 후기 블라인드 모더레이션
        </h2>
        <div className="cmt-tabs" role="tablist" aria-label="후기 노출 필터">
          {REVIEW_TABS.map((tab) => (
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
          후기 목록을 불러오는 중입니다...
        </div>
      ) : reviews.length === 0 ? (
        <div className="cmt-empty-state">
          <p style={{ margin: 0, color: "var(--text-muted)" }}>해당 조건의 후기가 없습니다.</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          {reviews.map((review) => (
            <Card key={review.id} padding="md">
              <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: "16px" }}>
                <div style={{ display: "flex", flexDirection: "column", gap: "6px", flex: 1 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    <span style={{ fontWeight: 800, color: "var(--charcoal-deep)" }}>
                      ★ {review.rating}.0
                    </span>
                    <span style={{ fontSize: "0.92rem", fontWeight: 700, color: "var(--charcoal-deep)" }}>
                      {review.learnerDisplayName}
                    </span>
                    <StatusBadge label={review.isHidden ? "hidden" : "visible"} size="sm" />
                  </div>

                  <p style={{ margin: 0, fontSize: "0.92rem", color: "var(--charcoal-deep)", lineHeight: 1.55 }}>
                    {review.comment ?? "(코멘트 없음)"}
                  </p>

                  <div style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>
                    수업: {review.courseId} · 튜터: {review.tutorId} · 예약: {review.bookingId}
                  </div>
                </div>

                <Button
                  variant={review.isHidden ? "primary" : "outline"}
                  size="sm"
                  disabled={processingId === review.id}
                  onClick={() => void handleToggleVisibility(review)}
                >
                  {processingId === review.id
                    ? "처리 중..."
                    : review.isHidden
                    ? "공개로 복구"
                    : "블라인드 숨김"}
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

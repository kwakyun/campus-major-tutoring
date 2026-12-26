"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Button, Card, CardBody, StatusBadge } from "@campus-major-tutoring/ui";
import { ApiError, listMyBookings, type BookingRecord } from "../../../../lib/api-client";
import { createBookingReview } from "../../../../lib/api/reviews";
import { RoleGuard } from "../../../../components/role-guard";

const KEYWORD_TAGS = [
  "친절한 설명",
  "핵심 개념 정리",
  "실습 중심",
  "시간 엄수",
  "맞춤 피드백",
  "재수강 의향",
] as const;

function NewStudentReviewContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const bookingId = searchParams.get("bookingId") ?? "";

  const [booking, setBooking] = useState<BookingRecord | null>(null);
  const [rating, setRating] = useState<number>(5);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [comment, setComment] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    async function loadBooking() {
      if (!bookingId) {
        setIsLoading(false);
        return;
      }
      setIsLoading(true);
      try {
        const list = await listMyBookings();
        const found = list.find((b) => b.id === bookingId) ?? null;
        setBooking(found);
      } catch (err) {
        setErrorText(err instanceof Error ? err.message : "예약 정보를 불러오지 못했습니다.");
      } finally {
        setIsLoading(false);
      }
    }
    void loadBooking();
  }, [bookingId]);

  function toggleTag(tag: string) {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorText(null);

    if (!bookingId) {
      setErrorText("후기를 작성할 예약(bookingId)이 지정되지 않았습니다.");
      return;
    }

    if (comment.trim().length < 10) {
      setErrorText("후기 내용은 최소 10자 이상 작성해주세요.");
      return;
    }

    setIsSubmitting(true);
    try {
      await createBookingReview(bookingId, {
        rating,
        tags: selectedTags,
        comment: comment.trim(),
      });
      router.push("/student/reviews");
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorText(`${err.code}: ${err.message}`);
      } else {
        setErrorText("후기 등록 중 오류가 발생했습니다.");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div style={{ maxWidth: "640px", margin: "0 auto", display: "flex", flexDirection: "column", gap: "24px", minWidth: 0 }}>
      <div>
        <Link href="/student/reviews" style={{ fontSize: "0.875rem", fontWeight: 600, color: "var(--accent)" }}>
          ← 내 후기 목록으로
        </Link>
        <h1 style={{ margin: "8px 0 6px 0", fontSize: "1.75rem", fontWeight: 700, color: "var(--ink)" }}>
          수강 후기 작성
        </h1>
        <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--ink-2)" }}>
          완료된 수업에 대한 솔직한 후기는 다른 학습자의 수업 선택에 큰 도움이 됩니다.
        </p>
      </div>

      {isLoading ? (
        <Card>
          <CardBody>
            <p style={{ margin: 0, color: "var(--ink-2)" }}>예약 정보를 확인하고 있습니다...</p>
          </CardBody>
        </Card>
      ) : !bookingId ? (
        <Card>
          <CardBody>
            <p style={{ margin: "0 0 12px 0", color: "var(--ink-2)" }}>
              예약 ID가 필요합니다. 내 후기 목록에서 완료된 수업을 선택해주세요.
            </p>
            <Link href="/student/reviews">
              <Button size="sm">내 후기 관리로 이동</Button>
            </Link>
          </CardBody>
        </Card>
      ) : (
        <form onSubmit={handleSubmit} className="cmt-card" style={{ padding: "24px", background: "var(--surface)", display: "flex", flexDirection: "column", gap: "20px" }}>
          {booking && (
            <div style={{ padding: "14px 16px", borderRadius: "var(--radius-md)", background: "var(--surface-subtle)", border: "1px solid var(--line)", display: "flex", flexDirection: "column", gap: "4px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                <strong style={{ color: "var(--ink)", fontWeight: 600 }}>{booking.learningGoal}</strong>
                {booking.status === "disputed" ? (
                  <StatusBadge label="분쟁 검토 중" tone="warning" size="sm" />
                ) : (
                  <StatusBadge label={booking.status} size="sm" />
                )}
              </div>
              <span style={{ fontSize: "0.82rem", color: "var(--ink-2)", fontFeatureSettings: '"tnum"', overflowWrap: "anywhere" }}>
                예약 ID: {booking.id} · {new Date(booking.scheduledStart).toLocaleString("ko-KR")} · 총 {booking.agreedPriceAmount.toLocaleString("ko-KR")}원
              </span>
            </div>
          )}

          <div>
            <div style={{ fontSize: "0.86rem", fontWeight: 600, color: "var(--ink)", marginBottom: "8px" }}>
              별점 선택 (1~5점)
            </div>
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              {[1, 2, 3, 4, 5].map((score) => (
                <button
                  key={score}
                  type="button"
                  aria-pressed={rating === score}
                  onClick={() => setRating(score)}
                  style={{
                    minHeight: "44px",
                    padding: "8px 16px",
                    borderRadius: "var(--radius-full)",
                    border: rating === score ? "1.5px solid var(--ink)" : "1px solid var(--line-strong)",
                    background: rating === score ? "var(--brand-soft)" : "var(--surface)",
                    color: "var(--ink)",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  ★ {score}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div style={{ fontSize: "0.86rem", fontWeight: 600, color: "var(--ink)", marginBottom: "8px" }}>
              키워드 태그 (선택)
            </div>
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              {KEYWORD_TAGS.map((tag) => {
                const active = selectedTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleTag(tag)}
                    style={{
                      minHeight: "40px",
                      padding: "6px 14px",
                      borderRadius: "var(--radius-full)",
                      border: active ? "1.5px solid var(--ink)" : "1px solid var(--line)",
                      background: active ? "var(--brand-soft)" : "var(--surface-subtle)",
                      color: active ? "var(--ink)" : "var(--ink-2)",
                      fontSize: "0.8125rem",
                      fontWeight: active ? 600 : 500,
                      cursor: "pointer",
                    }}
                  >
                    #{tag}
                  </button>
                );
              })}
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            <label htmlFor="review-comment" style={{ fontSize: "0.86rem", fontWeight: 600, color: "var(--ink)" }}>
              후기 내용 (10자 이상)
            </label>
            <textarea
              id="review-comment"
              rows={4}
              required
              minLength={10}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="수업에서 좋았던 점, 이해가 잘 된 부분 등을 10자 이상 작성해주세요."
              className="cmt-form-field__textarea"
              style={{
                resize: "vertical",
              }}
            />
          </div>

          {errorText && (
            <div
              role="alert"
              style={{
                padding: "12px 16px",
                borderRadius: "var(--radius-md)",
                background: "var(--tone-critical-bg)",
                color: "var(--tone-critical-text)",
                fontSize: "0.85rem",
              }}
            >
              {errorText}
            </div>
          )}

          <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
            <Button type="submit" disabled={isSubmitting} isLoading={isSubmitting}>
              후기 등록하기
            </Button>
            <Link href="/student/reviews">
              <Button type="button" variant="secondary">
                취소
              </Button>
            </Link>
          </div>
        </form>
      )}
    </div>
  );
}

export default function StudentReviewNewPage() {
  return (
    <RoleGuard allowedRoles={["learner"]}>
      <Suspense fallback={<div style={{ padding: "40px", textAlign: "center" }}>로딩 중...</div>}>
        <NewStudentReviewContent />
      </Suspense>
    </RoleGuard>
  );
}

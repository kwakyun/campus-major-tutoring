"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Card, StatusBadge } from "@campus-major-tutoring/ui";
import { FreelancerNotice } from "../../../components/freelancer-notice";
import {
  listAdminCourses,
  reviewAdminCourse,
  type AdminCourseRecord,
} from "../../../lib/api/admin";

const COURSE_TABS = [
  { key: "pending_review", label: "심사 대기" },
  { key: "published", label: "공개 중" },
  { key: "draft", label: "초안/반려" },
  { key: "all", label: "전체" },
] as const;

export default function AdminCoursesPage() {
  const [filter, setFilter] = useState<(typeof COURSE_TABS)[number]["key"]>("pending_review");
  const [courses, setCourses] = useState<AdminCourseRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);

  const [rejectTarget, setRejectTarget] = useState<AdminCourseRecord | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  const loadCourses = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await listAdminCourses(filter);
      setCourses(data);
      setErrorText(null);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : "수업 목록을 불러오지 못했습니다.");
    } finally {
      setIsLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    void loadCourses();
  }, [loadCourses]);

  async function handleApprove(course: AdminCourseRecord) {
    setProcessingId(course.id);
    setErrorText(null);
    try {
      await reviewAdminCourse(course.id, "published");
      await loadCourses();
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : "수업 공개 승인에 실패했습니다.");
    } finally {
      setProcessingId(null);
    }
  }

  async function handleRejectSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!rejectTarget) return;
    if (!rejectReason.trim()) {
      setErrorText("반려 사유를 입력해주세요.");
      return;
    }

    setProcessingId(rejectTarget.id);
    setErrorText(null);
    try {
      await reviewAdminCourse(rejectTarget.id, "unpublished", rejectReason.trim());
      setRejectTarget(null);
      setRejectReason("");
      await loadCourses();
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : "수업 반려에 실패했습니다.");
    } finally {
      setProcessingId(null);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "12px" }}>
        <h2 style={{ margin: 0, fontSize: "1.35rem", fontWeight: 800, color: "var(--charcoal-deep)" }}>
          튜터 개설 수업 공개 심사
        </h2>
        <div className="cmt-tabs" role="tablist" aria-label="수업 상태 필터">
          {COURSE_TABS.map((tab) => (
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
          수업 심사 목록을 불러오는 중입니다...
        </div>
      ) : courses.length === 0 ? (
        <div className="cmt-empty-state">
          <p style={{ margin: 0, color: "var(--text-muted)" }}>해당 상태의 수업이 없습니다.</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          {courses.map((course) => (
            <Card key={course.id} padding="md">
              <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: "12px" }}>
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px", flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                      <span style={{ fontWeight: 800, fontSize: "1.05rem", color: "var(--charcoal-deep)" }}>
                        {course.learningGoal}
                      </span>
                      <StatusBadge label={course.status} size="sm" />
                      <FreelancerNotice variant="badge" />
                    </div>
                    <div style={{ fontSize: "0.875rem", color: "var(--text-muted)" }}>
                      튜터 ID: <strong>{course.tutorId}</strong> · 수업료{" "}
                      <strong>₩{course.askingPrice.toLocaleString()}원</strong> ({course.totalMinutes}분)
                    </div>
                  </div>

                  {course.status !== "published" && (
                    <div style={{ display: "flex", gap: "8px" }}>
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={processingId === course.id}
                        onClick={() => void handleApprove(course)}
                      >
                        {processingId === course.id ? "처리 중..." : "공개 승인 (published)"}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={processingId === course.id}
                        onClick={() => {
                          setRejectTarget(course);
                          setRejectReason("");
                        }}
                      >
                        반려 (초안 회송)
                      </Button>
                    </div>
                  )}
                </div>

                {course.sampleDescription && (
                  <div style={{ background: "var(--bg-ivory)", padding: "12px 14px", borderRadius: "var(--radius-md)", fontSize: "0.875rem", color: "var(--charcoal-deep)" }}>
                    <strong>커리큘럼 설명:</strong> {course.sampleDescription}
                  </div>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      {rejectTarget && (
        <div className="cmt-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="reject-course-title">
          <form onSubmit={handleRejectSubmit} className="cmt-modal-content" style={{ maxWidth: "440px" }}>
            <h3 id="reject-course-title" style={{ margin: "0 0 12px 0", fontSize: "1.15rem", fontWeight: 800 }}>
              수업 공개 반려 사유 입력
            </h3>
            <p style={{ margin: "0 0 12px 0", fontSize: "0.875rem", color: "var(--text-muted)" }}>
              튜터가 수업을 보완할 수 있도록 반려 사유를 입력해주세요. 반려 시 상태는 초안(draft)으로 전환됩니다.
            </p>
            <textarea
              rows={3}
              required
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="예: 학습 목표 및 회차별 커리큘럼 설명을 더 구체적으로 작성해주세요."
              style={{
                width: "100%",
                padding: "12px",
                borderRadius: "var(--radius-md)",
                border: "1px solid var(--border-subtle)",
                fontSize: "0.92rem",
                marginBottom: "16px",
              }}
            />
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px" }}>
              <Button type="button" variant="outline" size="sm" onClick={() => setRejectTarget(null)}>
                취소
              </Button>
              <Button type="submit" variant="primary" size="sm" disabled={processingId === rejectTarget.id}>
                반려 확정
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

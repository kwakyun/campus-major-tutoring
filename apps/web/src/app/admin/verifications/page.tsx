"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Card, StatusBadge } from "@campus-major-tutoring/ui";
import {
  listAdminVerifications,
  reviewAdminVerification,
  type AdminVerificationRecord,
} from "../../../lib/api/admin";

const TYPE_LABELS: Record<AdminVerificationRecord["type"], string> = {
  school_enrollment: "학교/재학 증빙",
  major: "전공 증빙",
  career: "경력 증빙",
  certification: "자격증 증빙",
};

const FILTER_TABS = [
  { key: "pending", label: "심사 대기" },
  { key: "verified", label: "승인됨" },
  { key: "rejected", label: "반려됨" },
  { key: "all", label: "전체" },
] as const;

export default function AdminVerificationsPage() {
  const [filter, setFilter] = useState<(typeof FILTER_TABS)[number]["key"]>("pending");
  const [items, setItems] = useState<AdminVerificationRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);

  // 반려 모달 상태
  const [rejectTarget, setRejectTarget] = useState<AdminVerificationRecord | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  const loadItems = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await listAdminVerifications(filter);
      setItems(data);
      setErrorText(null);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : "인증 신청 목록을 불러오지 못했습니다.");
    } finally {
      setIsLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    void loadItems();
  }, [loadItems]);

  async function handleApprove(item: AdminVerificationRecord) {
    setProcessingId(item.id);
    setErrorText(null);
    try {
      await reviewAdminVerification(item.id, "verified");
      await loadItems();
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : "인증 승인에 실패했습니다.");
    } finally {
      setProcessingId(null);
    }
  }

  async function handleConfirmReject(e: React.FormEvent) {
    e.preventDefault();
    if (!rejectTarget) return;
    if (!rejectReason.trim()) {
      setErrorText("반려 사유를 입력해주세요.");
      return;
    }

    setProcessingId(rejectTarget.id);
    setErrorText(null);
    try {
      await reviewAdminVerification(rejectTarget.id, "rejected", rejectReason.trim());
      setRejectTarget(null);
      setRejectReason("");
      await loadItems();
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : "인증 반려에 실패했습니다.");
    } finally {
      setProcessingId(null);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "12px" }}>
        <h2 style={{ margin: 0, fontSize: "1.35rem", fontWeight: 800, color: "var(--charcoal-deep)" }}>
          튜터 신원·학력 증빙 심사
        </h2>
        <div className="cmt-tabs" role="tablist" aria-label="인증 상태 필터">
          {FILTER_TABS.map((tab) => (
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
          인증 목록을 불러오는 중입니다...
        </div>
      ) : items.length === 0 ? (
        <div className="cmt-empty-state">
          <p style={{ margin: 0, color: "var(--text-muted)" }}>해당 상태의 인증 신청이 없습니다.</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          {items.map((item) => (
            <Card key={item.id} padding="md">
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "16px" }}>
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    <span style={{ fontWeight: 800, color: "var(--charcoal-deep)", fontSize: "1rem" }}>
                      {TYPE_LABELS[item.type] ?? item.type}
                    </span>
                    <StatusBadge label={item.status} size="sm" />
                  </div>
                  <div style={{ fontSize: "0.875rem", color: "var(--text-muted)" }}>
                    신청자 ID: <strong>{item.userId}</strong> · 증빙 키:{" "}
                    <code>{item.evidenceKey ?? "(없음)"}</code>
                  </div>
                  {item.rejectionReason && (
                    <div className="cmt-notice cmt-notice--warning" style={{ padding: "8px 12px" }}>
                      반려 사유: {item.rejectionReason}
                    </div>
                  )}
                </div>

                {item.status === "pending" && (
                  <div style={{ display: "flex", gap: "8px" }}>
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={processingId === item.id}
                      onClick={() => void handleApprove(item)}
                    >
                      {processingId === item.id ? "처리 중..." : "승인 (verified)"}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={processingId === item.id}
                      onClick={() => {
                        setRejectTarget(item);
                        setRejectReason("");
                      }}
                    >
                      반려
                    </Button>
                  </div>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      {rejectTarget && (
        <div className="cmt-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="reject-verif-title">
          <form onSubmit={handleConfirmReject} className="cmt-modal-content" style={{ maxWidth: "440px" }}>
            <h3 id="reject-verif-title" style={{ margin: "0 0 12px 0", fontSize: "1.15rem", fontWeight: 800 }}>
              인증 신청 반려 사유 입력
            </h3>
            <p style={{ margin: "0 0 12px 0", fontSize: "0.875rem", color: "var(--text-muted)" }}>
              신청자({rejectTarget.userId})에게 안내될 반려 사유를 구체적으로 입력해주세요.
            </p>
            <textarea
              rows={3}
              required
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="예: 학생증 학번 및 재학 일자 식별이 불가합니다."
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

"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Card, StatusBadge } from "@campus-major-tutoring/ui";
import {
  listAdminSafetyQueue,
  resolveAdminSafetyQueueItem,
} from "../../../lib/api/admin";
import type {
  SafetyQueueItem,
  SafetyQueueKind,
  SafetyQueueResolutionDecision,
} from "../../../lib/api/v5-types";

const QUEUE_TABS = [
  { key: "open", label: "처리 대기" },
  { key: "resolved", label: "해결 완료" },
  { key: "all", label: "전체" },
] as const;

const KIND_LABELS: Record<SafetyQueueKind, string> = {
  checkin_missing: "체크인 · 완료 확인 누락",
  completion_mismatch: "완료 확인 의견 불일치",
  tutor_noshow: "튜터 노쇼 의심",
  learner_noshow: "학습자 노쇼 의심",
  change_abuse: "일정·장소 변경 남용",
  wash_trade: "워시 트레이딩 의심",
};

const RESOLUTION_LABELS: Record<SafetyQueueResolutionDecision, string> = {
  complete: "수업 완료 처리 (정산 확정)",
  refund: "전액 환불 (취소 전이)",
  partial_refund: "부분 환불 (보증금 비율 보상)",
};

export default function AdminSafetyQueuePage() {
  const [filter, setFilter] = useState<(typeof QUEUE_TABS)[number]["key"]>("open");
  const [items, setItems] = useState<SafetyQueueItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);

  const [resolveTarget, setResolveTarget] = useState<SafetyQueueItem | null>(null);
  const [resolution, setResolution] = useState<SafetyQueueResolutionDecision>("complete");
  const [note, setNote] = useState("");
  const [refundAmountInput, setRefundAmountInput] = useState("");

  const loadQueue = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await listAdminSafetyQueue(filter);
      setItems(res.items ?? []);
      setErrorText(null);
    } catch (err) {
      setErrorText(
        err instanceof Error ? err.message : "안전·분쟁 운영 대기열을 불러오지 못했습니다.",
      );
    } finally {
      setIsLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  function openResolveModal(item: SafetyQueueItem) {
    setResolveTarget(item);
    if (item.kind === "tutor_noshow") {
      setResolution("refund");
    } else if (item.kind === "learner_noshow") {
      setResolution("partial_refund");
    } else {
      setResolution("complete");
    }
    setNote("");
    setRefundAmountInput("");
  }

  async function handleResolveSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!resolveTarget) return;
    if (!note.trim()) {
      setErrorText("운영자 해결 사유를 입력해주세요.");
      return;
    }

    let parsedRefundAmount: number | undefined;
    if (resolution === "partial_refund" && refundAmountInput.trim() !== "") {
      const parsed = Number(refundAmountInput.trim());
      if (!Number.isFinite(parsed) || parsed < 0) {
        setErrorText("부분 환불 금액은 0 이상의 숫자로 입력해주세요.");
        return;
      }
      parsedRefundAmount = Math.floor(parsed);
    }

    setProcessingId(resolveTarget.id);
    setErrorText(null);
    try {
      await resolveAdminSafetyQueueItem(resolveTarget.id, {
        resolution,
        note: note.trim(),
        ...(parsedRefundAmount !== undefined ? { refundAmount: parsedRefundAmount } : {}),
      });
      setResolveTarget(null);
      setNote("");
      setRefundAmountInput("");
      await loadQueue();
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : "대기열 해결 처리에 실패했습니다.");
    } finally {
      setProcessingId(null);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "20px", maxWidth: "100%", overflowX: "hidden" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "12px",
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: "1.35rem", fontWeight: 700, color: "var(--ink)" }}>
            안전 · 분쟁 운영 대기열
          </h2>
          <p style={{ margin: "4px 0 0 0", fontSize: "0.875rem", color: "var(--text-muted)" }}>
            자동 완료·자동 환불 없이 내부 채팅·체크인 기록을 검토한 뒤 운영자가 최종 결정합니다.
          </p>
        </div>

        <div className="cmt-tabs" role="tablist" aria-label="안전 대기열 상태 필터">
          {QUEUE_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={filter === tab.key}
              onClick={() => setFilter(tab.key)}
              className={`cmt-tab ${filter === tab.key ? "cmt-tab--active" : ""}`}
              style={{ minHeight: "44px" }}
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
          안전·분쟁 대기열을 불러오는 중입니다...
        </div>
      ) : items.length === 0 ? (
        <div className="cmt-empty-state">
          <p style={{ margin: 0, color: "var(--text-muted)" }}>
            해당 상태의 안전·분쟁 대기열 항목이 없습니다.
          </p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          {items.map((item) => (
            <Card key={item.id} padding="md">
              <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: "12px",
                  }}
                >
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px", flex: 1, minWidth: "220px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                      <span
                        style={{
                          padding: "4px 10px",
                          borderRadius: "var(--radius-full)",
                          background: "var(--brand-soft)",
                          color: "var(--ink)",
                          fontSize: "0.78rem",
                          fontWeight: 600,
                        }}
                      >
                        {KIND_LABELS[item.kind] ?? item.kind}
                      </span>
                      <StatusBadge
                        label={item.state === "open" ? "처리 대기" : "해결 완료"}
                        tone={item.state === "open" ? "warning" : "positive"}
                        size="sm"
                      />
                    </div>

                    <p
                      style={{
                        margin: 0,
                        fontSize: "0.95rem",
                        fontWeight: 600,
                        color: "var(--ink)",
                        lineHeight: 1.5,
                        wordBreak: "keep-all",
                      }}
                    >
                      {item.summary}
                    </p>

                    <div style={{ fontSize: "0.84rem", color: "var(--text-muted)", wordBreak: "break-all" }}>
                      항목 ID: <code>{item.id}</code> · 예약 ID: <code>{item.bookingId}</code> · 접수:{" "}
                      {new Date(item.openedAt).toLocaleString("ko-KR")}
                    </div>
                  </div>

                  {item.state === "open" && (
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={processingId === item.id}
                      onClick={() => openResolveModal(item)}
                      style={{ minHeight: "44px" }}
                    >
                      해결 결정하기
                    </Button>
                  )}
                </div>

                {item.evidenceRefs && Object.keys(item.evidenceRefs).length > 0 && (
                  <div
                    style={{
                      background: "var(--surface-subtle)",
                      padding: "10px 12px",
                      borderRadius: "var(--radius-md)",
                      fontSize: "0.82rem",
                      color: "var(--ink)",
                      overflowX: "auto",
                    }}
                  >
                    <strong>증거 요약: </strong>
                    <code style={{ wordBreak: "break-all" }}>{JSON.stringify(item.evidenceRefs)}</code>
                  </div>
                )}

                {item.resolution && (
                  <div className="cmt-notice cmt-notice--info" style={{ padding: "10px 14px" }}>
                    <strong>
                      해결 결과: {RESOLUTION_LABELS[item.resolution.decision] ?? item.resolution.decision}
                    </strong>
                    <span>
                      사유: {item.resolution.note}
                      {item.resolution.refundAmount !== null && item.resolution.refundAmount !== undefined
                        ? ` · 환불액 총 ${item.resolution.refundAmount.toLocaleString("ko-KR")}원`
                        : ""}
                      {" · 처리자: "}
                      {item.resolution.resolvedBy}
                    </span>
                  </div>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      {resolveTarget && (
        <div
          className="cmt-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="resolve-safety-title"
        >
          <form
            onSubmit={handleResolveSubmit}
            className="cmt-modal-content"
            style={{ maxWidth: "480px", width: "100%" }}
          >
            <h3
              id="resolve-safety-title"
              style={{ margin: "0 0 8px 0", fontSize: "1.15rem", fontWeight: 700, color: "var(--ink)" }}
            >
              안전·분쟁 대기열 해결 결정
            </h3>
            <p style={{ margin: "0 0 16px 0", fontSize: "0.875rem", color: "var(--text-muted)" }}>
              {KIND_LABELS[resolveTarget.kind]} · 예약 <code>{resolveTarget.bookingId}</code>
            </p>

            <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginBottom: "16px" }}>
              {(["complete", "refund", "partial_refund"] as SafetyQueueResolutionDecision[]).map(
                (opt) => (
                  <label
                    key={opt}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "10px",
                      padding: "10px 12px",
                      borderRadius: "var(--radius-md)",
                      border:
                        resolution === opt ? "2px solid var(--ink)" : "1px solid var(--line)",
                      background:
                        resolution === opt ? "var(--surface-subtle)" : "var(--surface)",
                      cursor: "pointer",
                      minHeight: "44px",
                    }}
                  >
                    <input
                      type="radio"
                      name="safetyResolution"
                      value={opt}
                      checked={resolution === opt}
                      onChange={() => setResolution(opt)}
                    />
                    <span style={{ fontSize: "0.9rem", fontWeight: 600, color: "var(--ink)" }}>
                      {RESOLUTION_LABELS[opt]}
                    </span>
                  </label>
                ),
              )}
            </div>

            {resolution === "partial_refund" && (
              <div style={{ marginBottom: "14px" }}>
                <label
                  htmlFor="safety-refund-amount"
                  style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, marginBottom: "6px" }}
                >
                  학습자 환불 금액 (원, 비워두면 정책 보증금율 자동 계산)
                </label>
                <input
                  id="safety-refund-amount"
                  type="number"
                  min={0}
                  value={refundAmountInput}
                  onChange={(e) => setRefundAmountInput(e.target.value)}
                  placeholder="비워두면 정책 파라미터 기준 자동 산정"
                  style={{
                    width: "100%",
                    padding: "10px 12px",
                    borderRadius: "var(--radius-md)",
                    border: "1px solid var(--line)",
                    fontSize: "0.9rem",
                  }}
                />
              </div>
            )}

            <div style={{ marginBottom: "16px" }}>
              <label
                htmlFor="safety-resolve-note"
                style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, marginBottom: "6px" }}
              >
                운영자 판단 근거 및 감사 기록 (필수)
              </label>
              <textarea
                id="safety-resolve-note"
                rows={3}
                required
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="내부 채팅·체크인 기록 확인 결과를 간략히 입력하세요."
                style={{
                  width: "100%",
                  padding: "12px",
                  borderRadius: "var(--radius-md)",
                  border: "1px solid var(--line)",
                  fontSize: "0.9rem",
                }}
              />
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px" }}>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setResolveTarget(null)}
                style={{ minHeight: "44px" }}
              >
                취소
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={processingId === resolveTarget.id}
                style={{ minHeight: "44px" }}
              >
                {processingId === resolveTarget.id ? "처리 중..." : "결정 확정"}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

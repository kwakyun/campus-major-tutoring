"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Card, StatusBadge } from "@campus-major-tutoring/ui";
import {
  assistAdminLearningRequest,
  listAdminLearningRequests,
  listAdminWaitlistEntries,
  type AdminLearningRequestRecord,
  type AdminWaitlistEntryRecord,
} from "../../../lib/api/admin";

export default function AdminMatchingPage() {
  const [requests, setRequests] = useState<AdminLearningRequestRecord[]>([]);
  const [waitlists, setWaitlists] = useState<AdminWaitlistEntryRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [noteById, setNoteById] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [reqs, waits] = await Promise.all([
        listAdminLearningRequests(),
        listAdminWaitlistEntries(),
      ]);
      setRequests(reqs);
      setWaitlists(waits);
      setErrorText(null);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : "매칭 대기열을 불러오지 못했습니다.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleAssist(
    req: AdminLearningRequestRecord,
    nextStatus: AdminLearningRequestRecord["status"],
  ) {
    setSavingId(req.id);
    setErrorText(null);
    try {
      await assistAdminLearningRequest(req.id, {
        status: nextStatus,
        note: noteById[req.id] ?? req.adminNote ?? null,
      });
      await loadData();
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : "매칭 보조 업데이트에 실패했습니다.");
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
      <h2 style={{ margin: 0, fontSize: "1.35rem", fontWeight: 800, color: "var(--charcoal-deep)" }}>
        학습 요청 · 대기열 매칭 보조
      </h2>

      {errorText && (
        <div className="cmt-notice cmt-notice--critical" role="alert">
          {errorText}
        </div>
      )}

      {isLoading ? (
        <div style={{ padding: "40px 0", textAlign: "center", color: "var(--text-muted)" }}>
          학습 요청 및 대기열을 불러오는 중입니다...
        </div>
      ) : (
        <>
          <section style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <h3 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 800, color: "var(--charcoal-deep)" }}>
              학습 요청 대기열 ({requests.length}건)
            </h3>
            {requests.length === 0 ? (
              <div className="cmt-empty-state">
                <p style={{ margin: 0, color: "var(--text-muted)" }}>등록된 학습 요청이 없습니다.</p>
              </div>
            ) : (
              requests.map((req) => (
                <Card key={req.id} padding="md">
                  <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        <strong style={{ fontSize: "1rem", color: "var(--charcoal-deep)" }}>{req.goal}</strong>
                        <StatusBadge
                          label={req.status}
                          tone={req.status === "matched" ? "positive" : req.status === "open" ? "info" : "neutral"}
                          size="sm"
                        />
                      </div>
                      <span style={{ fontSize: "0.84rem", color: "var(--text-muted)" }}>
                        요청자: {req.learnerId} · 수준: {req.level || "수준 확인 필요"}
                      </span>
                    </div>

                    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                      <input
                        type="text"
                        placeholder="운영자 매칭 보조 메모 입력..."
                        value={noteById[req.id] ?? req.adminNote ?? ""}
                        onChange={(e) => setNoteById((prev) => ({ ...prev, [req.id]: e.target.value }))}
                        style={{
                          flex: 1,
                          minWidth: "220px",
                          padding: "8px 12px",
                          borderRadius: "var(--radius-md)",
                          border: "1px solid var(--border-subtle)",
                          fontSize: "0.875rem",
                        }}
                      />
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={savingId === req.id}
                        onClick={() => void handleAssist(req, "matched")}
                      >
                        매칭 완료 처리
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={savingId === req.id}
                        onClick={() => void handleAssist(req, "waitlisted")}
                      >
                        대기 전환
                      </Button>
                    </div>
                  </div>
                </Card>
              ))
            )}
          </section>

          <section style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <h3 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 800, color: "var(--charcoal-deep)" }}>
              대기 신청 목록 ({waitlists.length}건)
            </h3>
            {waitlists.length === 0 ? (
              <div className="cmt-empty-state">
                <p style={{ margin: 0, color: "var(--text-muted)" }}>등록된 대기 신청이 없습니다.</p>
              </div>
            ) : (
              <div className="cmt-table-wrap">
                <table className="cmt-table">
                  <thead>
                    <tr>
                      <th>대기 ID</th>
                      <th>요청 ID</th>
                      <th>학습자</th>
                      <th>대체 시간 허용</th>
                      <th>알림 동의</th>
                      <th>상태</th>
                    </tr>
                  </thead>
                  <tbody>
                    {waitlists.map((w) => (
                      <tr key={w.id}>
                        <td>{w.id}</td>
                        <td>{w.learningRequestId}</td>
                        <td>{w.learnerId}</td>
                        <td>{w.alternativeTimeAccepted ? "허용" : "미허용"}</td>
                        <td>{w.notifyConsent ? "동의" : "미동의"}</td>
                        <td>{w.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

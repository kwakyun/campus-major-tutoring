"use client";

import Link from "next/link";

/**
 * 후기 작성 (IMP-01-R7).
 * 후기 저장 API가 아직 없으므로(M5에서 뱃지 발급 조건과 함께 설계) 제출을 막고 안내만 보여준다.
 * 서버 호출 없이 "완료"를 보여주던 MVP 동작은 제거했다.
 */
export default function ReviewNewPage() {
  return (
    <div style={{ maxWidth: "600px", margin: "0 auto", display: "flex", flexDirection: "column", gap: "20px" }}>
      <h1 style={{ fontSize: "1.6rem", fontWeight: 800, color: "var(--charcoal-deep)", margin: 0 }}>수업 후기</h1>
      <div
        role="status"
        className="cmt-card"
        style={{ padding: "20px", background: "var(--bg-surface)", display: "flex", gap: "12px", alignItems: "flex-start" }}
      >
        <span className="material-symbols-outlined" style={{ fontSize: "22px", color: "var(--primary-olive)" }} aria-hidden="true">
          construction
        </span>
        <div>
          <p style={{ margin: 0, fontWeight: 800, color: "var(--charcoal-deep)" }}>후기 기능은 준비 중입니다</p>
          <p style={{ margin: "6px 0 0 0", fontSize: "0.88rem", color: "var(--text-muted)", lineHeight: 1.6 }}>
            후기는 수업 완료 확인과 함께 열리며, 튜터 뱃지 발급 기준으로 쓰일 예정입니다.
          </p>
        </div>
      </div>
      <button
        type="button"
        disabled
        aria-disabled="true"
        style={{
          width: "100%",
          padding: "16px",
          borderRadius: "var(--radius-full)",
          background: "var(--border-subtle)",
          color: "var(--text-muted)",
          border: "none",
          fontSize: "1rem",
          fontWeight: 700,
          cursor: "not-allowed",
        }}
      >
        후기 제출 (준비 중)
      </button>
      <Link href="/my-classes" style={{ textAlign: "center", fontSize: "0.88rem", color: "var(--text-muted)" }}>
        내 수업으로 돌아가기
      </Link>
    </div>
  );
}

"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Button, FormField, StatusBadge } from "@campus-major-tutoring/ui";
import { ApiError } from "../../lib/api-client";
import { getDashboardPathForRoles, login } from "../../lib/api/auth";
import { useOptionalAuth } from "../../components/auth-provider";

const DEMO_ACCOUNTS = [
  {
    label: "학생",
    email: "learner-enrolled@campus.ac.kr",
    password: "Password123!",
  },
  {
    label: "튜터",
    email: "tutor@campus.ac.kr",
    password: "Password123!",
  },
  {
    label: "인증 튜터",
    email: "tutor-verified@campus.ac.kr",
    password: "Password123!",
  },
  {
    label: "관리자",
    email: "operator@campus.ac.kr",
    password: "Password123!",
  },
] as const;

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next");

  const { user: currentUser, setUser, signOut } = useOptionalAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errorText, setErrorText] = useState<string | undefined>(undefined);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showDevPanel, setShowDevPanel] = useState(false);

  const isLocalDev = process.env.NODE_ENV !== "production";

  async function performLogin(targetEmail: string, targetPassword: string) {
    setIsSubmitting(true);
    setErrorText(undefined);
    try {
      const loggedInUser = await login({
        email: targetEmail.trim(),
        password: targetPassword,
      });
      setUser(loggedInUser);
      const destination =
        nextPath && nextPath.startsWith("/")
          ? nextPath
          : getDashboardPathForRoles(loggedInUser.roles);
      router.push(destination);
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorText(`${error.code}: ${error.message}`);
      } else {
        setErrorText("로그인 중 알 수 없는 오류가 발생했습니다.");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void performLogin(email, password);
  }

  async function handleSignOut() {
    setIsSubmitting(true);
    try {
      await signOut();
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div style={{ maxWidth: "560px", margin: "0 auto", display: "flex", flexDirection: "column", gap: "24px" }}>
      <div>
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            padding: "4px 12px",
            borderRadius: "var(--radius-full)",
            background: "var(--brand-soft)",
            color: "var(--brand)",
            fontSize: "0.8125rem",
            fontWeight: 600,
            marginBottom: "10px",
          }}
        >
          <span className="material-symbols-outlined" style={{ fontSize: "16px" }} aria-hidden="true">
            verified_user
          </span>
          전공한시간 계정 로그인
        </div>
        <h1
          style={{
            fontSize: "clamp(1.75rem, 4vw, 2.25rem)",
            fontWeight: 700,
            color: "var(--ink)",
            letterSpacing: "-0.02em",
            margin: "0 0 8px 0",
          }}
        >
          로그인
        </h1>
        <p style={{ fontSize: "0.9rem", color: "var(--text-muted)", lineHeight: 1.6, margin: 0 }}>
          가입하신 이메일과 비밀번호로 로그인해 맞춤형 수업 탐색, 조율 채팅, 튜터링 관리를 이용하세요.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="cmt-card"
        style={{
          padding: "28px",
          background: "var(--bg-surface)",
          display: "flex",
          flexDirection: "column",
          gap: "18px",
        }}
      >
        <FormField
          label="이메일"
          fieldId="login-email"
          type="email"
          required
          value={email}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEmail(e.target.value)}
          placeholder="example@campus.ac.kr"
        />

        <FormField
          label="비밀번호"
          fieldId="login-password"
          type="password"
          required
          value={password}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setPassword(e.target.value)}
          placeholder="비밀번호를 입력하세요"
        />

        {errorText && (
          <div
            style={{
              padding: "12px 16px",
              borderRadius: "var(--radius-md)",
              background: "var(--tone-critical-bg)",
              color: "var(--tone-critical-text)",
              fontSize: "0.85rem",
            }}
            role="alert"
          >
            {errorText}
          </div>
        )}

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", paddingTop: "4px" }}>
          <Button type="submit" disabled={isSubmitting} isLoading={isSubmitting}>
            <span>로그인</span>
            <span className="material-symbols-outlined" style={{ fontSize: "16px" }}>
              login
            </span>
          </Button>
          <Link
            href="/signup"
            style={{
              fontSize: "0.875rem",
              fontWeight: 600,
              color: "var(--brand)",
              textDecoration: "underline",
            }}
          >
            아직 계정이 없으신가요? 회원가입
          </Link>
        </div>
      </form>

      {isLocalDev && (
        <div
          className="cmt-card"
          style={{
            padding: "18px 22px",
            background: "var(--surface-subtle)",
            border: "1px dashed var(--line-strong)",
            display: "flex",
            flexDirection: "column",
            gap: "12px",
          }}
        >
          <button
            type="button"
            onClick={() => setShowDevPanel((prev) => !prev)}
            style={{
              background: "transparent",
              border: "none",
              padding: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              cursor: "pointer",
              color: "var(--ink)",
              fontWeight: 600,
              fontSize: "0.875rem",
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
              <span className="material-symbols-outlined" style={{ fontSize: "18px" }} aria-hidden="true">
                developer_mode
              </span>
              개발자 도구
            </span>
            <span className="material-symbols-outlined" style={{ fontSize: "18px" }} aria-hidden="true">
              {showDevPanel ? "expand_less" : "expand_more"}
            </span>
          </button>

          {showDevPanel && (
            <div style={{ display: "flex", flexDirection: "column", gap: "10px", paddingTop: "4px" }}>
              <span style={{ fontSize: "0.8125rem", color: "var(--ink-3)" }}>
                로컬 개발 환경 전용 빠른 로그인
              </span>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                {DEMO_ACCOUNTS.map((account) => (
                  <Button
                    key={account.email}
                    size="sm"
                    variant="secondary"
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => {
                      setEmail(account.email);
                      setPassword(account.password);
                      void performLogin(account.email, account.password);
                    }}
                  >
                    {account.label}
                  </Button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {currentUser && (
        <div
          className="cmt-card"
          style={{
            padding: "22px",
            background: "var(--bg-surface)",
            display: "flex",
            flexDirection: "column",
            gap: "12px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <h2 style={{ fontSize: "1.125rem", fontWeight: 600, color: "var(--ink)", margin: 0 }}>
              현재 로그인된 계정
            </h2>
            <StatusBadge label={currentUser.identityVerificationStatus} dot />
          </div>
          <div style={{ fontSize: "0.86rem", color: "var(--charcoal-deep)", display: "flex", flexDirection: "column", gap: "4px" }}>
            <div>
              <strong>이름:</strong> {currentUser.displayName} ({currentUser.email})
            </div>
            <div>
              <strong>역할:</strong> {currentUser.roles.join(", ")}
            </div>
          </div>
          <div>
            <Button type="button" variant="secondary" size="sm" onClick={() => void handleSignOut()} disabled={isSubmitting}>
              로그아웃
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div style={{ padding: "40px", textAlign: "center" }}>로딩 중...</div>}>
      <LoginFormContent />
    </Suspense>
  );
}

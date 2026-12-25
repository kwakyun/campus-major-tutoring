"use client";

import { useEffect, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Button } from "@campus-major-tutoring/ui";
import { getDashboardPathForRoles, type UserRole } from "../lib/api/auth";
import { useOptionalAuth } from "./auth-provider";

const ROLE_LABELS: Record<UserRole, string> = {
  learner: "학생(학습자)",
  tutor: "프리랜서 튜터",
  operator: "운영자(관리자)",
};

export interface RoleGuardProps {
  allowedRoles: UserRole[];
  redirectTo?: string;
  children: ReactNode;
}

export function RoleGuard({ allowedRoles, redirectTo, children }: RoleGuardProps) {
  const { user, isLoading } = useOptionalAuth();
  const pathname = usePathname();
  const router = useRouter();

  const hasAccess =
    Boolean(user) && allowedRoles.some((role) => user?.roles.includes(role));

  useEffect(() => {
    if (isLoading) return;
    if (!user && redirectTo) {
      router.replace(redirectTo);
    }
  }, [isLoading, user, redirectTo, router]);

  if (isLoading) {
    return (
      <div
        className="cmt-card"
        style={{
          maxWidth: "560px",
          margin: "40px auto",
          padding: "32px",
          textAlign: "center",
          background: "var(--bg-surface)",
        }}
      >
        <p style={{ margin: 0, color: "var(--text-muted)", fontSize: "0.92rem" }}>
          사용자 권한을 확인하고 있습니다...
        </p>
      </div>
    );
  }

  if (!user) {
    const loginHref = `/login?next=${encodeURIComponent(pathname || "/")}`;
    return (
      <div
        className="cmt-card"
        style={{
          maxWidth: "560px",
          margin: "40px auto",
          padding: "32px",
          background: "var(--bg-surface)",
          display: "flex",
          flexDirection: "column",
          gap: "16px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <span
            className="material-symbols-outlined"
            style={{ fontSize: "24px", color: "var(--brand)" }}
            aria-hidden="true"
          >
            lock
          </span>
          <h2 style={{ margin: 0, fontSize: "1.25rem", fontWeight: 700, color: "var(--ink)" }}>
            로그인이 필요합니다
          </h2>
        </div>
        <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--text-muted)", lineHeight: 1.6 }}>
          이 페이지를 이용하려면 먼저 계정으로 로그인해주세요.
        </p>
        <div style={{ display: "flex", gap: "10px" }}>
          <Link href={loginHref}>
            <Button type="button">로그인 페이지로 이동</Button>
          </Link>
          <Link href="/signup">
            <Button type="button" variant="secondary">
              회원가입
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  if (!hasAccess) {
    const requiredText = allowedRoles.map((r) => ROLE_LABELS[r] ?? r).join(", ");
    const currentText = user.roles.map((r) => ROLE_LABELS[r] ?? r).join(", ");
    const dashboardHref = getDashboardPathForRoles(user.roles);

    return (
      <div
        className="cmt-card"
        role="alert"
        style={{
          maxWidth: "560px",
          margin: "40px auto",
          padding: "32px",
          background: "var(--bg-surface)",
          border: "1px solid var(--tone-critical-border)",
          display: "flex",
          flexDirection: "column",
          gap: "16px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <span
            className="material-symbols-outlined"
            style={{ fontSize: "24px", color: "var(--danger)" }}
            aria-hidden="true"
          >
            gpp_maybe
          </span>
          <h2 style={{ margin: 0, fontSize: "1.25rem", fontWeight: 700, color: "var(--ink)" }}>
            접근 권한이 없습니다
          </h2>
        </div>
        <div
          style={{
            padding: "14px 16px",
            borderRadius: "var(--radius-md)",
            background: "var(--bg-ivory)",
            fontSize: "0.88rem",
            color: "var(--charcoal-deep)",
            display: "flex",
            flexDirection: "column",
            gap: "6px",
          }}
        >
          <div>
            <strong>필요 역할:</strong> {requiredText}
          </div>
          <div>
            <strong>현재 역할:</strong> {currentText}
          </div>
        </div>
        <div style={{ display: "flex", gap: "10px" }}>
          <Link href={dashboardHref}>
            <Button type="button">내 대시보드로 이동</Button>
          </Link>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

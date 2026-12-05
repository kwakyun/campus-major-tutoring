"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { StatusBadge } from "@campus-major-tutoring/ui";
import { useOptionalAuth } from "./auth-provider";

interface NavLinkItem {
  href: string;
  label: string;
}

const GUEST_LINKS: NavLinkItem[] = [
  { href: "/courses", label: "수업 탐색" },
  { href: "/recommendations", label: "맞춤 추천" },
];

const LEARNER_LINKS: NavLinkItem[] = [
  { href: "/courses", label: "수업 탐색" },
  { href: "/recommendations", label: "맞춤 추천" },
  { href: "/chat", label: "조율 채팅" },
  { href: "/my-classes", label: "내 수업" },
  { href: "/learning-requests", label: "학습 요청" },
  { href: "/schedule", label: "시간표" },
];

const TUTOR_LINKS: NavLinkItem[] = [
  { href: "/tutor/courses", label: "튜터 홈" },
  { href: "/tutor/courses/new", label: "내 수업 관리" },
  { href: "/chat", label: "조율 채팅" },
  { href: "/tutor/availability", label: "가능 시간" },
  { href: "/tutor/reviews", label: "받은 후기" },
  { href: "/tutor/settlements", label: "정산" },
  { href: "/tutor/profile", label: "프로필/인증" },
];

const OPERATOR_LINKS: NavLinkItem[] = [
  { href: "/admin", label: "운영 대시보드" },
  { href: "/admin/verifications", label: "인증 심사" },
  { href: "/admin/courses", label: "수업 심사" },
  { href: "/admin/matching", label: "매칭 보조" },
  { href: "/admin/reviews", label: "거래/후기 관리" },
];

function getRoleBadgeText(roles: string[]): string {
  if (roles.includes("operator")) return "관리자";
  if (roles.includes("tutor")) return "튜터";
  return "학생";
}

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user: currentUser, signOut } = useOptionalAuth(pathname);

  let navLinks: NavLinkItem[] = GUEST_LINKS;
  if (currentUser) {
    if (currentUser.roles.includes("operator")) {
      navLinks = OPERATOR_LINKS;
    } else if (currentUser.roles.includes("tutor")) {
      navLinks = TUTOR_LINKS;
    } else {
      navLinks = LEARNER_LINKS;
    }
  }

  async function handleLogout() {
    await signOut();
    router.push("/login");
  }

  return (
    <header className="cmt-header">
      <div className="cmt-container cmt-header__inner">
        <div style={{ display: "flex", alignItems: "center", gap: "24px" }}>
          <Link href="/" className="cmt-brand">
            <div className="cmt-brand__icon">
              <span className="material-symbols-outlined" style={{ fontSize: "18px" }}>
                school
              </span>
            </div>
            <span>전공한시간</span>
            <span className="cmt-brand__badge">1:1 캠퍼스</span>
          </Link>

          <nav className="cmt-nav" aria-label="메인 네비게이션">
            {navLinks.map((link) => {
              const isActive =
                pathname === link.href ||
                (link.href !== "/admin" && pathname.startsWith(`${link.href}/`));
              return (
                <Link
                  key={`${link.href}-${link.label}`}
                  href={link.href}
                  className={`cmt-nav__link ${isActive ? "cmt-nav__link--active" : ""}`}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="cmt-header__actions">
          {currentUser ? (
            <div className="cmt-session-pill">
              <span className="material-symbols-outlined" style={{ fontSize: "16px", color: "var(--charcoal-deep)" }}>
                person
              </span>
              <span style={{ fontWeight: 700 }}>{currentUser.displayName || currentUser.userId}</span>
              <span
                style={{
                  fontSize: "0.74rem",
                  fontWeight: 800,
                  padding: "2px 8px",
                  borderRadius: "var(--radius-full)",
                  background: "var(--soft-lime)",
                  color: "var(--charcoal-deep)",
                }}
              >
                {getRoleBadgeText(currentUser.roles)}
              </span>
              <StatusBadge label={currentUser.identityVerificationStatus} size="sm" dot />
              <button
                type="button"
                onClick={() => void handleLogout()}
                style={{
                  fontSize: "0.78rem",
                  color: "var(--charcoal-deep)",
                  fontWeight: 700,
                  marginLeft: "4px",
                  padding: "3px 10px",
                  borderRadius: "var(--radius-full)",
                  background: "var(--bg-ivory)",
                  border: "1px solid var(--border-subtle)",
                  cursor: "pointer",
                }}
              >
                로그아웃
              </button>
            </div>
          ) : (
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <Link
                href="/login"
                style={{
                  fontSize: "0.85rem",
                  color: "var(--charcoal-deep)",
                  fontWeight: 700,
                  padding: "8px 16px",
                  background: "var(--bg-ivory)",
                  borderRadius: "var(--radius-full)",
                  border: "1px solid var(--border-subtle)",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                }}
              >
                로그인
              </Link>
              <Link
                href="/signup"
                style={{
                  fontSize: "0.85rem",
                  color: "var(--charcoal-deep)",
                  fontWeight: 700,
                  padding: "8px 16px",
                  background: "var(--electric-chartreuse)",
                  borderRadius: "var(--radius-full)",
                  boxShadow: "0 2px 8px rgba(210, 248, 36, 0.3)",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                }}
              >
                회원가입
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

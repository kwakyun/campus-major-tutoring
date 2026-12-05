"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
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
  { href: "/chat", label: "채팅" },
  { href: "/student/my-classes", label: "내 수업" },
  { href: "/learning-requests", label: "학습 요청" },
];

const TUTOR_LINKS: NavLinkItem[] = [
  { href: "/tutor/dashboard", label: "튜터 센터" },
  { href: "/chat", label: "채팅" },
];

const OPERATOR_LINKS: NavLinkItem[] = [
  { href: "/admin", label: "운영 콘솔" },
];

function getRoleBadgeText(roles: string[]): string {
  if (roles.includes("operator")) return "관리자";
  if (roles.includes("tutor")) return "튜터";
  return "학생";
}

function isNavItemActive(pathname: string, href: string): boolean {
  if (href === "/tutor/dashboard") {
    return pathname === "/tutor/dashboard" || pathname.startsWith("/tutor/");
  }
  if (href === "/admin") {
    return pathname === "/admin" || pathname.startsWith("/admin/");
  }
  return pathname === href || pathname.startsWith(`${href}/`);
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
        <div className="cmt-header__left">
          <Link href="/" className="cmt-brand">
            <div className="cmt-brand__icon">
              <span className="material-symbols-outlined" style={{ fontSize: "18px" }}>
                school
              </span>
            </div>
            <span>전공한시간</span>
          </Link>

          <nav className="cmt-nav" aria-label="메인 네비게이션">
            {navLinks.map((link) => {
              const isActive = isNavItemActive(pathname, link.href);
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
              <span
                className="material-symbols-outlined cmt-session-pill__icon"
                style={{ fontSize: "16px", color: "var(--charcoal-deep)" }}
                aria-hidden="true"
              >
                person
              </span>
              <span className="cmt-session-pill__name" title={currentUser.displayName || currentUser.userId}>
                {currentUser.displayName || currentUser.userId}
              </span>
              <span
                style={{
                  fontSize: "0.74rem",
                  fontWeight: 800,
                  padding: "2px 8px",
                  borderRadius: "var(--radius-full)",
                  background: "var(--soft-lime)",
                  color: "var(--charcoal-deep)",
                  whiteSpace: "nowrap",
                  flexShrink: 0,
                }}
              >
                {getRoleBadgeText(currentUser.roles)}
              </span>
              <button
                type="button"
                onClick={() => void handleLogout()}
                style={{
                  fontSize: "0.78rem",
                  color: "var(--charcoal-deep)",
                  fontWeight: 700,
                  marginLeft: "2px",
                  padding: "3px 10px",
                  borderRadius: "var(--radius-full)",
                  background: "var(--bg-ivory)",
                  border: "1px solid var(--border-subtle)",
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                  flexShrink: 0,
                }}
              >
                로그아웃
              </button>
            </div>
          ) : (
            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
              <Link
                href="/login"
                style={{
                  fontSize: "0.85rem",
                  color: "var(--charcoal-deep)",
                  fontWeight: 700,
                  padding: "7px 14px",
                  background: "var(--bg-ivory)",
                  borderRadius: "var(--radius-full)",
                  border: "1px solid var(--border-subtle)",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  whiteSpace: "nowrap",
                  flexShrink: 0,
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
                  padding: "7px 14px",
                  background: "var(--electric-chartreuse)",
                  borderRadius: "var(--radius-full)",
                  boxShadow: "0 2px 8px rgba(210, 248, 36, 0.3)",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  whiteSpace: "nowrap",
                  flexShrink: 0,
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

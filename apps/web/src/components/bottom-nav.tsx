"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useOptionalAuth } from "./auth-provider";

interface BottomNavItem {
  href: string;
  label: string;
  icon: string;
}

const GUEST_BOTTOM_NAV: BottomNavItem[] = [
  { href: "/", label: "홈", icon: "home" },
  { href: "/courses", label: "수업찾기", icon: "search" },
  { href: "/recommendations", label: "맞춤추천", icon: "auto_awesome" },
  { href: "/login", label: "로그인", icon: "login" },
  { href: "/signup", label: "회원가입", icon: "person_add" },
];

const LEARNER_BOTTOM_NAV: BottomNavItem[] = [
  { href: "/", label: "홈", icon: "home" },
  { href: "/courses", label: "수업찾기", icon: "search" },
  { href: "/chat", label: "채팅", icon: "chat_bubble" },
  { href: "/my-classes", label: "내수업", icon: "local_library" },
  { href: "/student/my-classes", label: "프로필", icon: "account_circle" },
];

const TUTOR_BOTTOM_NAV: BottomNavItem[] = [
  { href: "/tutor/courses", label: "튜터홈", icon: "dashboard" },
  { href: "/chat", label: "채팅", icon: "chat_bubble" },
  { href: "/tutor/availability", label: "가능시간", icon: "schedule" },
  { href: "/tutor/settlements", label: "정산", icon: "payments" },
  { href: "/tutor/profile", label: "프로필", icon: "account_circle" },
];

const OPERATOR_BOTTOM_NAV: BottomNavItem[] = [
  { href: "/admin", label: "대시보드", icon: "admin_panel_settings" },
  { href: "/admin/verifications", label: "인증심사", icon: "verified_user" },
  { href: "/admin/courses", label: "수업심사", icon: "fact_check" },
  { href: "/admin/matching", label: "매칭보조", icon: "handshake" },
  { href: "/admin/reviews", label: "거래/후기", icon: "rate_review" },
];

export function BottomNav() {
  const pathname = usePathname();
  const { user } = useOptionalAuth(pathname);

  let navItems: BottomNavItem[] = GUEST_BOTTOM_NAV;
  if (user) {
    if (user.roles.includes("operator")) {
      navItems = OPERATOR_BOTTOM_NAV;
    } else if (user.roles.includes("tutor")) {
      navItems = TUTOR_BOTTOM_NAV;
    } else {
      navItems = LEARNER_BOTTOM_NAV;
    }
  }

  return (
    <div className="cmt-floating-nav-wrapper">
      <nav className="cmt-floating-nav" aria-label="하단 모바일 네비게이션">
        {navItems.map((item) => {
          const isActive =
            item.href === "/" || item.href === "/admin"
              ? pathname === item.href
              : pathname === item.href || pathname.startsWith(`${item.href}/`);

          return (
            <Link
              key={`${item.href}-${item.label}`}
              href={item.href}
              className={`cmt-floating-nav__item ${
                isActive ? "cmt-floating-nav__item--active" : ""
              }`}
            >
              <div style={{ position: "relative", display: "inline-flex" }}>
                <span className="material-symbols-outlined">{item.icon}</span>
              </div>
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

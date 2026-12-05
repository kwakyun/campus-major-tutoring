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
];

const LEARNER_BOTTOM_NAV: BottomNavItem[] = [
  { href: "/", label: "홈", icon: "home" },
  { href: "/courses", label: "수업찾기", icon: "search" },
  { href: "/chat", label: "채팅", icon: "chat_bubble" },
  { href: "/student/my-classes", label: "내수업", icon: "local_library" },
  { href: "/learning-requests", label: "요청", icon: "assignment" },
];

const TUTOR_BOTTOM_NAV: BottomNavItem[] = [
  { href: "/", label: "홈", icon: "home" },
  { href: "/tutor/dashboard", label: "튜터센터", icon: "dashboard" },
  { href: "/chat", label: "채팅", icon: "chat_bubble" },
];

const OPERATOR_BOTTOM_NAV: BottomNavItem[] = [
  { href: "/", label: "홈", icon: "home" },
  { href: "/admin", label: "운영콘솔", icon: "admin_panel_settings" },
];

function isBottomNavActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  if (href === "/tutor/dashboard") {
    return pathname === "/tutor/dashboard" || pathname.startsWith("/tutor/");
  }
  if (href === "/admin") {
    return pathname === "/admin" || pathname.startsWith("/admin/");
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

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
          const isActive = isBottomNavActive(pathname, item.href);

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

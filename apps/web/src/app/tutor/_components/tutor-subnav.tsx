"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TUTOR_SUBNAV_ITEMS = [
  { href: "/tutor/dashboard", label: "대시보드" },
  { href: "/tutor/courses", label: "개설 수업" },
  { href: "/tutor/availability", label: "가능 시간" },
  { href: "/tutor/reviews", label: "받은 후기" },
  { href: "/tutor/settlements", label: "정산 내역" },
  { href: "/tutor/profile", label: "프로필/인증" },
] as const;

export function TutorSubnav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="튜터 센터 메뉴"
      className="cmt-subnav"
      style={{
        maxWidth: "100%",
        paddingBottom: "12px",
        borderBottom: "1px solid var(--line)",
      }}
    >
      {TUTOR_SUBNAV_ITEMS.map((item) => {
        const isActive =
          pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            className="cmt-subnav__item"
            style={{
              display: "inline-flex",
              alignItems: "center",
              minHeight: "40px",
              padding: "8px 16px",
              borderRadius: "var(--radius-full)",
              fontSize: "0.875rem",
              fontWeight: isActive ? 600 : 500,
              background: isActive ? "var(--brand)" : "var(--surface)",
              color: isActive ? "#FFFFFF" : "var(--ink-2)",
              border: isActive ? "1px solid var(--brand)" : "1px solid var(--line)",
              transition: "background-color 160ms ease-out, color 160ms ease-out, border-color 160ms ease-out",
            }}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

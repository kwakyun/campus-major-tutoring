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
      style={{
        display: "flex",
        gap: "8px",
        flexWrap: "wrap",
        paddingBottom: "8px",
        borderBottom: "1px solid var(--border-subtle)",
      }}
    >
      {TUTOR_SUBNAV_ITEMS.map((item) => {
        const isActive =
          pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            style={{
              padding: "6px 14px",
              borderRadius: "var(--radius-full)",
              fontSize: "0.84rem",
              fontWeight: 700,
              background: isActive ? "var(--charcoal-deep)" : "var(--bg-ivory)",
              color: isActive ? "var(--electric-chartreuse)" : "var(--charcoal-deep)",
              border: "1px solid var(--border-subtle)",
              transition: "all 0.15s ease",
            }}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

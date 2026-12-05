"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { RoleGuard } from "../../components/role-guard";

const ADMIN_NAV_ITEMS = [
  { href: "/admin", label: "운영 홈" },
  { href: "/admin/verifications", label: "인증 심사" },
  { href: "/admin/courses", label: "수업 심사" },
  { href: "/admin/matching", label: "매칭 보조" },
  { href: "/admin/bookings", label: "거래 모니터링" },
  { href: "/admin/reviews", label: "후기 관리" },
];

export default function AdminLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  return (
    <RoleGuard allowedRoles={["operator"]}>
      <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
        <header
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "14px",
            padding: "20px 24px",
            background: "var(--charcoal-deep)",
            color: "var(--bg-surface)",
            borderRadius: "var(--radius-lg)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "12px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
              <span
                style={{
                  background: "var(--electric-chartreuse)",
                  color: "var(--charcoal-deep)",
                  padding: "4px 10px",
                  borderRadius: "var(--radius-full)",
                  fontSize: "0.75rem",
                  fontWeight: 800,
                  whiteSpace: "nowrap",
                  flexShrink: 0,
                }}
              >
                OPERATOR CONSOLE
              </span>
              <h1 style={{ margin: 0, fontSize: "1.25rem", fontWeight: 800, color: "var(--bg-surface)" }}>
                전공한시간 운영 관리 포털
              </h1>
            </div>
            <span style={{ fontSize: "0.84rem", color: "rgba(255,255,255,0.82)" }}>
              인증·수업 심사·매칭·정산 모니터링
            </span>
          </div>

          <nav aria-label="관리자 메뉴" className="cmt-subnav">
            {ADMIN_NAV_ITEMS.map((item) => {
              const isActive =
                item.href === "/admin"
                  ? pathname === "/admin"
                  : pathname?.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="cmt-subnav__item"
                  style={{
                    padding: "8px 14px",
                    borderRadius: "var(--radius-full)",
                    fontSize: "0.875rem",
                    fontWeight: 700,
                    background: isActive ? "var(--electric-chartreuse)" : "rgba(255,255,255,0.1)",
                    color: isActive ? "var(--charcoal-deep)" : "var(--bg-surface)",
                    transition: "all 0.15s ease",
                  }}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </header>

        <section>{children}</section>
      </div>
    </RoleGuard>
  );
}

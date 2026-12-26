"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button, Card } from "@campus-major-tutoring/ui";
import { getAdminOverview, type AdminOverview } from "../../lib/api/admin";

export default function AdminDashboardPage() {
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      setIsLoading(true);
      try {
        const data = await getAdminOverview();
        setOverview(data);
        setErrorText(null);
      } catch (err) {
        setErrorText(err instanceof Error ? err.message : "운영 현황을 불러오지 못했습니다.");
      } finally {
        setIsLoading(false);
      }
    }
    void load();
  }, []);

  if (isLoading) {
    return (
      <div style={{ padding: "48px 0", textAlign: "center", color: "var(--text-muted)" }}>
        운영 대시보드 지표를 불러오는 중입니다...
      </div>
    );
  }

  if (errorText || !overview) {
    return (
      <div className="cmt-notice cmt-notice--critical" role="alert">
        {errorText ?? "지표를 불러올 수 없습니다."}
      </div>
    );
  }

  const kpiCards = [
    {
      label: "인증 심사 대기",
      value: overview.pendingVerificationsCount,
      unit: "건",
      href: "/admin/verifications",
      cta: "인증 심사하기",
    },
    {
      label: "수업 공개 심사 대기",
      value: overview.pendingCoursesCount,
      unit: "건",
      href: "/admin/courses",
      cta: "수업 심사하기",
    },
    {
      label: "진행 중 예약·에스크로",
      value: overview.activeBookingsCount,
      unit: "건",
      href: "/admin/bookings",
      cta: "거래 모니터링",
    },
    {
      label: "분쟁·안전 검토 대기",
      value: overview.disputedBookingsCount,
      unit: "건",
      href: "/admin/safety",
      cta: "안전 대기열 열기",
    },
    {
      label: "전체 후기 (숨김 포함)",
      value: overview.totalReviewsCount,
      unit: `건 (숨김 ${overview.hiddenReviewsCount})`,
      href: "/admin/reviews",
      cta: "후기 관리하기",
    },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: "16px",
        }}
      >
        {kpiCards.map((item) => (
          <Card key={item.label} padding="md">
            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              <span style={{ fontSize: "0.875rem", fontWeight: 700, color: "var(--text-muted)" }}>
                {item.label}
              </span>
              <div style={{ fontSize: "1.8rem", fontWeight: 700, color: "var(--ink)" }}>
                {item.value}
                <span style={{ fontSize: "0.95rem", fontWeight: 600, color: "var(--text-muted)", marginLeft: "6px" }}>
                  {item.unit}
                </span>
              </div>
              <Link href={item.href}>
                <Button variant="outline" size="sm">
                  {item.cta} →
                </Button>
              </Link>
            </div>
          </Card>
        ))}
      </div>

      <Card padding="lg">
        <h2 style={{ margin: "0 0 12px 0", fontSize: "1.125rem", fontWeight: 700, color: "var(--ink)" }}>
          빠른 운영 작업
        </h2>
        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
          <Link href="/admin/safety">
            <Button variant="primary" size="sm">
              안전·분쟁 대기열 처리 ({overview.disputedBookingsCount})
            </Button>
          </Link>
          <Link href="/admin/verifications">
            <Button variant="primary" size="sm">
              대기 중 인증 심사 ({overview.pendingVerificationsCount})
            </Button>
          </Link>
          <Link href="/admin/courses">
            <Button variant="primary" size="sm">
              대기 중 수업 심사 ({overview.pendingCoursesCount})
            </Button>
          </Link>
          <Link href="/admin/matching">
            <Button variant="outline" size="sm">
              학습 요청·대기열 매칭 보조 ({overview.openLearningRequestsCount ?? 0})
            </Button>
          </Link>
          <Link href="/admin/bookings">
            <Button variant="outline" size="sm">
              전체 예약·결제 상태 조회
            </Button>
          </Link>
          <Link href="/admin/reviews">
            <Button variant="outline" size="sm">
              후기 블라인드 모더레이션
            </Button>
          </Link>
        </div>
      </Card>
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button, Card, CardBody, StatusBadge } from "@campus-major-tutoring/ui";
import { listMyBookings, listTutorCourses, type BookingRecord, type CourseRecord } from "../../../lib/api-client";
import { listMyTutorReviews, type ReviewRecord } from "../../../lib/api/reviews";
import { FreelancerNotice } from "../../../components/freelancer-notice";
import { RoleGuard } from "../../../components/role-guard";
import { TutorSubnav } from "../_components/tutor-subnav";

function TutorDashboardContent() {
  const [courses, setCourses] = useState<CourseRecord[]>([]);
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [reviews, setReviews] = useState<ReviewRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    async function load() {
      setIsLoading(true);
      try {
        const [c, b, r] = await Promise.all([
          listTutorCourses().catch(() => [] as CourseRecord[]),
          listMyBookings().catch(() => [] as BookingRecord[]),
          listMyTutorReviews().catch(() => [] as ReviewRecord[]),
        ]);
        setCourses(c);
        setBookings(b);
        setReviews(r);
      } finally {
        setIsLoading(false);
      }
    }
    void load();
  }, []);

  const publishedCount = courses.filter((c) => c.status === "published").length;
  const pendingReviewCount = courses.filter((c) => c.status === "pending_review").length;
  const completedBookings = bookings.filter((b) => (b.status as string) === "completed").length;
  const avgRating =
    reviews.length > 0
      ? (reviews.reduce((acc, r) => acc + r.rating, 0) / reviews.length).toFixed(1)
      : "-";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
      <TutorSubnav />

      <div className="cmt-section-header">
        <div>
          <span style={{ fontSize: "0.78rem", fontWeight: 800, color: "var(--primary-olive)", letterSpacing: "0.04em" }}>
            TUTOR PORTAL
          </span>
          <h1 style={{ margin: "4px 0 6px 0", fontSize: "1.9rem", fontWeight: 800, color: "var(--charcoal-deep)" }}>
            프리랜서 튜터 대시보드
          </h1>
          <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--text-muted)" }}>
            개설 수업 심사 현황, 진행 중인 1:1 매칭, 받은 후기 및 정산 내역을 한눈에 확인하세요.
          </p>
        </div>
        <Link href="/tutor/courses/new">
          <Button size="sm">+ 신규 수업 등록</Button>
        </Link>
      </div>

      <FreelancerNotice variant="banner" />

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "16px" }}>
        <Card>
          <CardBody>
            <div style={{ fontSize: "0.82rem", color: "var(--text-muted)", fontWeight: 700 }}>개설 수업</div>
            <div style={{ fontSize: "1.8rem", fontWeight: 800, color: "var(--charcoal-deep)", margin: "6px 0" }}>
              {isLoading ? "-" : courses.length}건
            </div>
            <div style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>
              공개 {publishedCount}건 · 심사대기 {pendingReviewCount}건
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <div style={{ fontSize: "0.82rem", color: "var(--text-muted)", fontWeight: 700 }}>전체 예약 / 완료</div>
            <div style={{ fontSize: "1.8rem", fontWeight: 800, color: "var(--charcoal-deep)", margin: "6px 0" }}>
              {isLoading ? "-" : bookings.length}건
            </div>
            <div style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>
              수업 완료 {completedBookings}건
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <div style={{ fontSize: "0.82rem", color: "var(--text-muted)", fontWeight: 700 }}>받은 수강 후기</div>
            <div style={{ fontSize: "1.8rem", fontWeight: 800, color: "var(--charcoal-deep)", margin: "6px 0" }}>
              {isLoading ? "-" : `${reviews.length}건`}
            </div>
            <div style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>
              평균 평점 ★ {avgRating}
            </div>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardBody>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
            <h2 style={{ margin: 0, fontSize: "1.05rem", fontWeight: 800, color: "var(--charcoal-deep)" }}>
              최근 내 수업 현황
            </h2>
            <Link href="/tutor/courses" style={{ fontSize: "0.84rem", fontWeight: 700, color: "var(--primary-olive)" }}>
              전체 관리 →
            </Link>
          </div>
          {courses.length === 0 ? (
            <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--text-muted)" }}>
              아직 등록한 수업이 없습니다. 신규 수업을 등록해 관리자 심사를 요청해보세요.
            </p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              {courses.slice(0, 4).map((c) => (
                <div
                  key={c.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "10px 14px",
                    borderRadius: "var(--radius-sm)",
                    background: "var(--bg-ivory)",
                  }}
                >
                  <span style={{ fontWeight: 700, fontSize: "0.9rem", color: "var(--charcoal-deep)" }}>
                    {c.learningGoal}
                  </span>
                  <StatusBadge label={c.status} size="sm" />
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}

export default function TutorDashboardPage() {
  return (
    <RoleGuard allowedRoles={["tutor"]}>
      <TutorDashboardContent />
    </RoleGuard>
  );
}

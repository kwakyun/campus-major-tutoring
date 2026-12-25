"use client";

import { Suspense, useEffect } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Button, Card, CardBody } from "@campus-major-tutoring/ui";
import { useOptionalAuth } from "../../../components/auth-provider";

function ReviewsNewRedirectContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const bookingId = searchParams.get("bookingId");
  const { user, isLoading } = useOptionalAuth();

  useEffect(() => {
    if (isLoading || !user) return;
    if (user.roles.includes("learner")) {
      const query = bookingId ? `?bookingId=${encodeURIComponent(bookingId)}` : "";
      router.replace(`/student/reviews/new${query}`);
    }
  }, [isLoading, user, bookingId, router]);

  if (isLoading) {
    return (
      <div style={{ padding: "40px", textAlign: "center", color: "var(--text-muted)" }}>
        사용자 권한을 확인하고 있습니다...
      </div>
    );
  }

  if (!user) {
    return (
      <div style={{ maxWidth: "560px", margin: "40px auto" }}>
        <Card>
          <CardBody>
            <h1 style={{ margin: "0 0 8px 0", fontSize: "1.25rem", fontWeight: 700, color: "var(--ink)" }}>
              로그인이 필요합니다
            </h1>
            <p style={{ margin: "0 0 16px 0", fontSize: "0.9rem", color: "var(--text-muted)" }}>
              수강 후기는 수업을 완료한 학습자(학생) 계정으로 로그인 후 작성할 수 있습니다.
            </p>
            <Link href="/login">
              <Button size="sm">로그인 페이지로 이동</Button>
            </Link>
          </CardBody>
        </Card>
      </div>
    );
  }

  if (user.roles.includes("tutor")) {
    return (
      <div style={{ maxWidth: "560px", margin: "40px auto" }}>
        <Card>
          <CardBody>
            <h1 style={{ margin: "0 0 8px 0", fontSize: "1.25rem", fontWeight: 700, color: "var(--ink)" }}>
              후기는 수강생(학생)만 작성할 수 있습니다
            </h1>
            <p style={{ margin: "0 0 16px 0", fontSize: "0.9rem", color: "var(--text-muted)", lineHeight: 1.6 }}>
              프리랜서 튜터 계정은 후기를 직접 작성할 수 없으며, 내 수업에 달린 수강생 후기를 열람만 할 수 있습니다.
            </p>
            <Link href="/tutor/reviews">
              <Button size="sm">내가 받은 후기 보러가기</Button>
            </Link>
          </CardBody>
        </Card>
      </div>
    );
  }

  return (
    <div style={{ padding: "40px", textAlign: "center", color: "var(--text-muted)" }}>
      학생 후기 작성 페이지로 이동 중...
    </div>
  );
}

export default function ReviewsNewPage() {
  return (
    <Suspense fallback={<div style={{ padding: "40px", textAlign: "center" }}>로딩 중...</div>}>
      <ReviewsNewRedirectContent />
    </Suspense>
  );
}

"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useOptionalAuth } from "../../components/auth-provider";

/**
 * 레거시 /bookings 경로 호환 리다이렉트.
 * 비로그인 → /login, 튜터(학습자 역할 없음) → /tutor/dashboard, 그 외 → /student/my-classes로 이동한다.
 */
export default function BookingsRedirectPage() {
  const router = useRouter();
  const { user, isLoading } = useOptionalAuth();

  useEffect(() => {
    if (isLoading) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    if (user.roles.includes("tutor") && !user.roles.includes("learner")) {
      router.replace("/tutor/dashboard");
      return;
    }
    router.replace("/student/my-classes");
  }, [isLoading, user, router]);

  return (
    <div className="cmt-notice cmt-notice--info" role="status">
      <span>내 수업 페이지로 이동 중입니다...</span>
    </div>
  );
}

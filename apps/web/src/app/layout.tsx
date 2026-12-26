import type { ReactNode } from "react";
import Link from "next/link";
import "./globals.css";
import { Navbar } from "../components/navbar";
import { BottomNav } from "../components/bottom-nav";
import { PageTransition } from "../components/page-transition";
import { AuthProvider } from "../components/auth-provider";

export const metadata = {
  title: "전공한시간 — 캠퍼스 1:1 전공 튜터링",
  description: "부산대학교 정문~부산대역 생활권 중심, 전공자에게 배우는 1:1·소규모 전공 튜터링",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <head>
        <link rel="preconnect" href="https://cdn.jsdelivr.net" crossOrigin="" />
        <link
          rel="stylesheet"
          as="style"
          crossOrigin=""
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <AuthProvider>
          <Navbar />
          <main className="cmt-main-content">
            <div className="cmt-container">
              <PageTransition>{children}</PageTransition>
            </div>
          </main>
          <BottomNav />
          <footer className="cmt-footer">
            <div className="cmt-container">
              <div className="cmt-footer__top">
                <div className="cmt-footer__brand">
                  <span
                    style={{
                      width: "28px",
                      height: "28px",
                      borderRadius: "var(--radius-full)",
                      background: "var(--ink)",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: "var(--brand-soft)",
                      flexShrink: 0,
                    }}
                  >
                    <span className="material-symbols-outlined" style={{ fontSize: "16px" }} aria-hidden="true">
                      school
                    </span>
                  </span>
                  <span>전공한시간</span>
                </div>

                <nav aria-label="푸터 바로가기" className="cmt-footer__links">
                  <Link href="/courses">수업 탐색</Link>
                  <Link href="/recommendations">맞춤 추천</Link>
                  <Link href="/learning-requests">학습 요청</Link>
                  <Link href="/tutor/dashboard">튜터 센터</Link>
                </nav>

                <span className="cmt-footer__fee">
                  학습자 수수료 0원 · 프리랜서 튜터 15% · 에스크로 보호
                </span>
              </div>

              <p className="cmt-footer__disclaimer">
                모든 튜터는 플랫폼 소속 직원이 아닌 독립 프리랜서 교육자이며, 전공한시간은 수업 매칭과 에스크로 안전결제를 제공하는 통신판매중개자입니다.
                &apos;학교·신원 인증됨&apos; 표시는 재학·신원 서류의 진위 확인 상태를 의미하며 강의 능력이나 학업 성취를 보증하지 않고, 자기기재 경력은 튜터 본인이 작성한 내용입니다.
              </p>
            </div>
          </footer>
        </AuthProvider>
      </body>
    </html>
  );
}

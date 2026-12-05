import type { ReactNode } from "react";

/**
 * 라우트 전환 시 불필요한 재마운트나 상하 출렁임 애니메이션 없이 콘텐츠를 감싸는 정적 래퍼.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  return <div className="cmt-page-transition">{children}</div>;
}

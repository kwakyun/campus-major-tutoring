/**
 * 테스트 초기화 대상 표시 (명세서 1.6 T-R1).
 * 상태를 가진 저장소·서비스가 구현하며, APP_ENV=local에서만 등록되는 POST /internal/test/reset이 호출한다.
 */
export interface ResettableForTest {
  resetForTest(): void;
}

export function isResettable(value: unknown): value is ResettableForTest {
  return typeof (value as ResettableForTest | null)?.resetForTest === "function";
}

# 전공한시간 — 인증 기반 구현 개요 (`auth-foundation`)

최초 작성: 2026-09-19 (S03-T03) · 현행화: 2026-12-26 (V4 W2-D) · 관련: `docs/decisions/policies.md`, `docs/api/authorization.md`, `docs/architecture/persistence-adapter-contract.md`

## 1. 현재 구현 범위

**구현 완료:**
- 이메일/비밀번호 회원가입(`POST /auth/register`), 로그인(`POST /auth/login`), 로그아웃(`POST /auth/logout`), 본인 조회(`GET /auth/me`)
- HMAC-SHA256 서명 HttpOnly 세션 쿠키(`v1.<payload>.<hmac>`) 발급·검증 (`SignedSessionVerifier`, `session-token.util.ts`)
- 로그아웃 시 세션 토큰 철회 목록 저장 (`AUTH_SESSION_REPOSITORY`: `InMemoryAuthSessionRepository` / `PgAuthSessionRepository` — `auth_sessions` 테이블)
- 사용자·자격증명·역할·운영권한·프리랜서 동의 저장 (`USER_REPOSITORY`: `InMemoryUserRepository` / `PgUserRepository` — `users`, `auth_credentials`, `user_roles`, `operator_permissions`, `user_campus_affiliations`, `freelancer_consents`)
- `SessionGuard`(인증: 누구인가) / `RolesGuard` / `OperatorPermissionGuard`(인가: 무엇을 할 수 있는가) 분리
- 운영 환경(`APP_ENV=production`) 테스트 우회 이중 차단 (`main.ts` + `SessionGuard`)
- 자원 소유자 기반 접근 제어(`VerificationsController` 등)

**향후 과제(계약 확정 시 확장):**
- 외부 IdP(OAuth/Supabase Auth 등) 연동 및 리프레시 토큰 순환
- DB 레벨 Row-Level Security(RLS) 도입 여부 결정 (현재는 애플리케이션 계층 가드로 접근 제어)

## 2. 인증(Authentication) — `SessionGuard`

`apps/api/src/modules/auth/session.guard.ts` · `apps/api/src/modules/auth/session-verifier.ts`

- **운영(`APP_ENV=production`):** `SignedSessionVerifier`만 활성화한다. 회원가입·로그인으로 발급된 유효한 HMAC-SHA256 서명 세션 쿠키(`session`)를 검증하고, `AUTH_SESSION_REPOSITORY.isRevoked(sid)`로 로그아웃 철회 여부를 확인한 뒤 `USER_REPOSITORY.findById(sub)`로 최신 사용자 권한·인증 상태를 조회한다. `DevSessionVerifier`는 절대 활성화되지 않는다.
- **로컬/개발(`APP_ENV != production`):** `CompositeSessionVerifier`를 사용해 서명 세션 쿠키(`SignedSessionVerifier`)를 최우선으로 검증하고, 기존 통합·블랙박스 테스트 호환을 위해 `dev-*` 개발용 쿠키(`DevSessionVerifier`)만 폴백으로 허용한다.
- **`AUTH_TEST_BYPASS=true` 이중 차단:** `APP_ENV=production`과 `AUTH_TEST_BYPASS=true` 조합은 (1) `main.ts` 부팅 단계와 (2) `SessionGuard` 생성자 양쪽에서 예외를 던져 이중으로 차단한다.

## 3. 영속화 모드별 동작 (`PERSISTENCE_MODE`)

- **`PERSISTENCE_MODE=memory` (기본):** `AuthModule`의 `useFactory`가 `sharedFallbackUserRepository`·`sharedFallbackSessionRepository`를 바인딩한다. DB 커넥션을 생성하지 않으며 기존 인메모리 시드 계정과 100% 호환된다.
- **`PERSISTENCE_MODE=postgres`:** `AuthModule`의 `useFactory`가 네이티브 async `PgUserRepository`·`PgAuthSessionRepository`를 바인딩한다. 서버 재시작 후에도 가입 계정, 비밀번호 해시, 프리랜서 동의 감사 기록, 철회된 세션 토큰이 PostgreSQL에 유지된다.

## 4. 인가(Authorization) — 세 겹의 권한 검사

1. **역할(role) 기반 (`RolesGuard`):** `SessionUser.roles` (`learner` / `tutor` / `operator`) — 컨트롤러 단위의 역할 접근 제어.
2. **운영자 세부 권한 (`OperatorPermissionGuard`):** `@RequireOperatorPermission(...)` 데코레이터 — `ops.verification_review`, `ops.matching`, `ops.dispute_resolution`, `ops.finance`, `ops.audit`, `ops.course_review`, `ops.content_moderation` 7종. 분쟁 심의자와 정산 집행자를 분리하는 `docs/api/authorization.md` 원칙을 구현한다.
3. **자원 소유자 기반:** 본인 증빙 조회(`VerificationsController.getOne`), 학습 요청/대기 신청, 협의방·예약 접근 등에서 `record.userId === user.userId` 소유권 검사를 병행한다.

## 5. SRC-01 준수 확인

`SessionUser.schoolAffiliation.affiliationType`이 `'prep'` 또는 `'none'`이어도 `AuthService.register`와 `SessionGuard`는 가입·인증을 거절하지 않는다. 로그인 가능 여부는 유효한 세션 여부만으로 판정하며, 대학 재학 여부는 별도 정보로 취급한다(`auth-and-verifications.e2e-spec.ts` 및 `tests/integration/pg-core-auth.spec.ts`에서 검증).

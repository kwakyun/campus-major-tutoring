# V4 Wave 0 기준선 감사 보고서 (`6e1f276`)

- **감사 일시:** 2026-12-25 (KST)
- **기준 커밋:** `main` @ `6e1f276e41429fb0d6552828d2193f4ca51be24f` ("V3 비즈니스 모델 및 UX 업그레이드 구현과 전체 오케스트레이션 완료", 2026-12-06)
- **로컬 실행 환경:** Windows, Node `v26.15.0` (`package.json` engines는 `>=20 <23`이며 pnpm이 `Unsupported engine` 경고를 출력함 — CI에서는 Node 22 고정), `pnpm@10.28.0`
- **성격:** 기준 커밋 `6e1f276`의 코드 수정 전 상태에서 6개 검증 게이트를 실제로 실행해 기록한 기준선이다.

---

## 1. 기준선 6개 검증 게이트 실제 실행 결과 (`6e1f276`)

| # | 명령 | 종료 코드 | 결과 요약 / 테스트 수 | 소요 시간 | 비고 |
|---|---|---|---|---|---|
| 1 | `pnpm contracts:check` | `0` | 구현 69개, 명세 85개(`planned` 16개 포함) 일치 | 1.07s | PASS |
| 2 | `pnpm typecheck` | `0` | 워크스페이스 4개 프로젝트 통과 (`domain/time`, `ui`, `web`, `api`) | 6.59s | PASS |
| 3 | `pnpm lint` | `0` | `apps/api` 오류 0, `apps/web` 오류 0 (경고 2건) | 6.50s | `layout.tsx` 폰트 경고, `avatar.tsx` `<img>` 경고 (기존 경고) |
| 4 | `pnpm build` | `0` | `domain/time`, `apps/api`, `apps/web` (30개 라우트) 빌드 성공 | 27.03s | PASS |
| 5 | `pnpm --filter @campus-major-tutoring/api test` | `0` | **6개 파일 / 36개 테스트 통과** (스킵 0, 실패 0) | 9.56s | `vitest` 실행 3.83s + 사전 빌드 포함 |
| 6 | `pnpm test:unit` | `0` | **5개 파일 / 84개 테스트 통과** (스킵 0, 실패 0) | 3.27s | `vitest` 실행 1.92s |

### 1-1. API E2E 테스트 파일별 상세 (36건)

- `apps/api/test/auth-and-verifications.e2e-spec.ts` — 7 passed
- `apps/api/test/curriculum-draft.e2e-spec.ts` — 7 passed
- `apps/api/test/web-client.e2e-spec.ts` — 4 passed
- `apps/api/test/role-separation-and-business-flow.e2e-spec.ts` — 2 passed
- `apps/api/test/transaction-access.e2e-spec.ts` — 13 passed
- `apps/api/test/v3-tier-group-subscription.e2e-spec.ts` — 3 passed (Windows 로컬 통과; 단, Linux CI Node 22 최초 실행에서 `await app.init()` 미바인딩 서버에 `Promise.all` 4건 동시 Supertest 요청 시 `read ECONNRESET` 레이스가 2/2 재현됨 → 테스트 어설션 변경 없이 `await app.listen(0, "127.0.0.1")` 바인딩으로 안정화, 도메인 코드 변경 0)

### 1-2. 단위·통합 테스트 파일별 상세 (84건)

- `tests/integration/frontend-and-events.spec.ts` — 11 passed
- `packages/domain/time/src/interval-overlap.test.ts` — 14 passed
- `tests/integration/negotiation-and-booking.spec.ts` — 10 passed
- `apps/api/src/modules/billing/billing-tier.spec.ts` — 4 passed
- `tests/integration/discovery-and-matching.spec.ts` — 45 passed

### 1-3. 기준선 감사에서 로컬 미실행 항목 및 사유

| 명령 / 항목 | 상태 | 사유 |
|---|---|---|
| `pnpm db:migrate` / `pnpm db:seed` | 로컬 미실행 (CI `db-schema` job에서 실행) | 로컬 감사 시점에 PostgreSQL 인스턴스 미기동. Wave 0 CI(`.github/workflows/ci.yml`)의 `postgres:16` 서비스로 자동 검증 |
| `pnpm test:blackbox` | 미실행 | Wave 0 필수 게이트 6종 외 보조 검증(별도 API 서버 기동 필요) |
| `tests/e2e/*.spec.mjs` (Playwright 2종) | 미실행 | Playwright가 `package.json` 의존성에 포함되지 않음 |

---

## 2. OpenAPI `x-status: planned` 미구현 목록 (16개 operation / 15개 고유 경로)

`packages/contracts/openapi.yaml` 기준(`GET`·`POST` 2개가 같은 경로 `/sessions/{id}/learning-outcomes` 사용):

| # | Method | Path | 마일스톤 | 요약 |
|---|---|---|---|---|
| 1 | `POST` | `/admin/verifications/{id}/decision` | M6 | 확인 신청 승인/반려 (구 스펙 경로 — 현재 active는 `/admin/verifications/{id}/review`) |
| 2 | `GET` | `/tutors/{id}/activity-summary` | M3 | 교육 활동 집계 조회 (`portfolio_consents` 동의 시 공개) |
| 3 | `GET` | `/tutors/{id}/settlements` | M3 | 본인 정산 내역 조회 |
| 4 | `GET` | `/admin/settlements` | M3 | 정산 목록·대사 (`ops.finance`) |
| 5 | `GET` | `/admin/payout-attempts` | M3 | 지급 시도 목록·실패 재처리 대상 (`ops.finance`) |
| 6 | `POST` | `/tutor/courses/{id}/textbook-pdf` | M7 | Pro 월구독 튜터용 AI PDF 교재 생성 (포트 인터페이스만 존재) |
| 7 | `POST` | `/sessions/{id}/completion-confirmations` | M3 | 완료 확인·이의 제기 |
| 8 | `POST` | `/sessions/{id}/learning-outcomes` | M3 | 학습 목표 달성 응답 제출 (학습자 본인) |
| 9 | `GET` | `/sessions/{id}/learning-outcomes` | M3 | 학습 결과 조회 |
| 10 | `POST` | `/bookings/{id}/rebooking-requests` | M5 | 동일 교육자에게 재예약 요청 |
| 11 | `PUT` | `/users/{id}/portfolio-consents` | M5 | 공개 포트폴리오 노출 동의 설정/철회 |
| 12 | `POST` | `/reports` | M5 | 신고 (신고자 본인, 증거 접근 제한) |
| 13 | `POST` | `/admin/disputes/{id}/resolve` | M3 | 분쟁 결정 (`ops.dispute_resolution`) |
| 14 | `POST` | `/admin/settlements/{id}/release` | M3 | 정산 승인 (`ops.finance`) |
| 15 | `POST` | `/webhooks/payments` | M3 | 외부 결제 상태 수신 |
| 16 | `POST` | `/internal/jobs/run` | M3 | 짧은 배치 실행 (스케줄러 전용 인증) |

---

## 3. 인메모리 저장소 전체 목록 및 영속화 갭

`6e1f276` 시점에 런타임 도메인 저장소는 **전부 인메모리**이며 서버 재시작 시 데이터가 초기화된다.

| # | 모듈 | 파일 | 클래스 | 포트 / DI 토큰 현황 | Wave 1 담당 |
|---|---|---|---|---|---|
| 1 | `auth` | `apps/api/src/modules/auth/in-memory-user.repository.ts` | `InMemoryUserRepository` | `UserRepositoryPort` / `USER_REPOSITORY` | Track 1 |
| 2 | `auth` | `apps/api/src/modules/auth/in-memory-user.repository.ts` | `InMemoryAuthSessionRepository` | `AuthSessionRepositoryPort` / `AUTH_SESSION_REPOSITORY` | Track 1 |
| 3 | `identity` | `apps/api/src/modules/identity/tutor-profile.repository.ts` | `TutorProfileRepository` | 포트 미분리 (구체 클래스 직접 주입) | Track 1 |
| 4 | `verifications` | `apps/api/src/modules/verifications/verifications.repository.ts` | `VerificationsRepository` | `VerificationRepositoryPort` / `VERIFICATION_REPOSITORY` | Track 1 |
| 5 | `course` | `apps/api/src/modules/course/courses.repository.ts` | `CoursesRepository` | 포트 미분리 (구체 클래스 직접 주입) | Track 1 |
| 6 | `availability` | `apps/api/src/modules/availability/tutor-availability.repository.ts` | `TutorAvailabilityRepository` | 포트 미분리 (구체 클래스 직접 주입) | Track 1 |
| 7 | `reference` | `apps/api/src/modules/reference/reference-data.repository.ts` | `ReferenceDataRepository` | 정적 카탈로그 (정적 시드 유지 가능) | Track 1 |
| 8 | `matching` | `apps/api/src/modules/matching/learning-requests.repository.ts` | `LearningRequestsRepository` | 포트 미분리 (구체 클래스 직접 주입) | Track 2 |
| 9 | `matching` | `apps/api/src/modules/matching/waitlist-entries.repository.ts` | `WaitlistEntriesRepository` | 포트 미분리 (구체 클래스 직접 주입) | Track 2 |
| 10 | `negotiation` | `apps/api/src/modules/negotiation/negotiation.repository.ts` | `NegotiationRepository` | `NegotiationRepositoryPort` / `NEGOTIATION_REPOSITORY` | Track 2 |
| 11 | `booking` | `apps/api/src/modules/booking/booking.repository.ts` | `BookingRepository` | `BookingRepositoryPort` / `BOOKING_REPOSITORY` | Track 2 |
| 12 | `billing` | `apps/api/src/modules/billing/billing.repository.ts` | `InMemoryBillingRepository` | `BillingRepositoryPort` / `BILLING_REPOSITORY` | Track 2 |
| 13 | `reviews` | `apps/api/src/modules/reviews/review.repository.ts` | `InMemoryReviewRepository` | `ReviewRepositoryPort` / `REVIEW_REPOSITORY` | Track 2 |
| 14 | `subscription` | `apps/api/src/modules/subscription/subscription.repository.ts` | `InMemorySubscriptionRepository` | `SubscriptionRepositoryPort` / `SUBSCRIPTION_REPOSITORY` | Track 2 |
| 15 | `admin` | `apps/api/src/modules/admin/admin-audit.repository.ts` | `AdminAuditRepository` | `AdminAuditRepositoryPort` / `ADMIN_AUDIT_REPOSITORY` | Track 2 |
| 16 | `common` | `apps/api/src/common/idempotency.store.ts` | `IdempotencyStore` | 포트 미분리 (구체 클래스 직접 주입) | Track 2 |

### 추가 영속화·의존성 갭

- `apps/api/src/common/persistence/repository-mode.ts`의 `getPersistenceMode` / `isPostgresPersistence`는 기준선에서 참조 0건이다.
- `apps/api/src/common/persistence/unit-of-work.ts`의 `InMemoryUnitOfWork`는 실제 DB 트랜잭션과 연결되어 있지 않다.
- `pg@8.13.1`은 루트 `package.json` `devDependencies`에만 선언되어 있고 `apps/api/package.json`에는 없다(`.npmrc`의 `node-linker=hoisted` 덕분에 개발/CI에서는 해석되지만, Track 3 프로덕션 Docker 이미지 빌드 시 `pg` 런타임 포함을 반드시 확인해야 한다).
- 시드 삼중 분리: `db/seeds/dev.sql`(PostgreSQL용) ↔ 각 인메모리 저장소 초기 시드 ↔ `DevSessionVerifier` 픽스처가 서로 연결되어 있지 않다.

---

## 4. 문서-코드 불일치 목록

| # | 문서 경로 | 문서 서술 | 실제 코드 (`6e1f276`) | 비고 |
|---|---|---|---|---|
| 1 | `docs/backend/auth-foundation.md` | "`APP_ENV=production`에서는 항상 `null`을 반환 — 아직 아무도 로그인할 수 없다" | 이메일/비밀번호 가입·로그인과 HMAC-SHA256 서명 세션 쿠키(`SESSION_COOKIE_SECRET` 필수) 구현됨 | 구식 문서 (후속 문서 정비 필요) |
| 2 | `README.md` | "MVP 시점 전체 코드와 문서는 git 태그 `mvp-final`에 보관" | 원격 저장소 태그 0개 (`mvp-final` 태그 미존재), "저장소 일부 로컬 구현" 표현도 실제로는 도메인 저장소 전체 인메모리 | 구식 서술 |
| 3 | `docs/operations/development.md` | `docs/qa/S03-foundation.md` 참조 | `docs/qa/` 디렉터리 및 해당 파일 미존재 (Wave 0에서 `docs/qa/` 신설) | 깨진 참조 |
| 4 | `docs/decisions/policies.md` vs 코드 | 보증금 20%·24시간 전 취소·가격 하한 12,500원·결제 대기 만료 등은 "제안(미정)" | 보증금은 입력값(`depositAmount`, 기본 0)만 계산하고 자동 부과/24시간 기준 없음 | 미정 정책을 코드로 확정하지 않음 유지 |
| 5 | 노션 PLAN vs V3 코드 | 노션 PLAN(5단계 비율제 NFT·시즌 강등) ↔ 코드(완료 건수+평점 3단계 수수료 감면 13/10/5%) | 이름(브론즈/실버/골드)만 겹치고 규칙 상이 | `docs/policies/pilot-decision-register.md` D4에 등록 |

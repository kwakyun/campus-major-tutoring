# PostgreSQL 영속화 어댑터 계약 (`persistence-adapter-contract`)

작성: Wave 0 (`wave0-baseline-audit-and-ci`) · 대상: Wave 1 Track 1 (`track-1-pg-persistence-core`) 및 Track 2 (`track-2-pg-persistence-transactions`)

이 문서는 `PERSISTENCE_MODE=postgres`와 기본값 `PERSISTENCE_MODE=memory`를 안전하게 병행하기 위한 공용 스켈레톤 규약, 모듈별 DI 토큰·파일명·트랜잭션 경계·테스트 계약을 동결한다.

---

## 1. 공용 스켈레톤 (`apps/api/src/common/persistence/postgres/**`)

Wave 0가 동결한 공용 모듈이며 **Wave 1 Track 1·2는 이 디렉터리를 수정하지 않는다(read-only)**. 부족한 시그니처가 있으면 수정하지 말고 오케스트레이터에게 보고한다.

### 1-1. Export 목록 (`apps/api/src/common/persistence/postgres/index.ts`)

| 심볼 | 종류 | 역할 |
|---|---|---|
| `PG_POOL` | `Symbol("PG_POOL")` | `PgQueryable` 호환 인스턴스(`PgPoolService`) 주입용 DI 토큰 |
| `PG_POOL_CONFIG` | `Symbol("PG_POOL_CONFIG")` | 선택적 `PgPoolConfig` 오버라이드용 DI 토큰 |
| `PgPoolService` | `@Injectable()` 클래스 | lazy `pg.Pool` 관리, `query()`, `withTransaction()`, `ping()`, `onModuleDestroy()` |
| `PgPersistenceModule` | `@Global() @Module()` | `PgPoolService` 및 `PG_POOL` 프로바이더를 전역 export |
| `PgQueryable` | interface | `query<T extends PgQueryRow = PgQueryRow>(text: string, values?: readonly unknown[]): Promise<PgQueryResult<T>>` |
| `PgPoolClientLike` | interface | `PgQueryable` + `release(err?: Error | boolean): void` |
| `PgPoolLike` | interface | `PgQueryable` + `connect(): Promise<PgPoolClientLike>` + `end(): Promise<void>` |
| `PgPoolConfig` | interface | `connectionString?`, `max?`, `idleTimeoutMillis?`, `connectionTimeoutMillis?` |
| `getDatabaseUrl(env?)` | 함수 | `env.DATABASE_URL`을 trim하여 반환(미설정 시 `undefined`) |
| `assertPostgresPersistenceConfig(env?)` | 함수 | `PERSISTENCE_MODE=postgres`일 때 `DATABASE_URL` 존재를 검증하고 반환 |
| `selectPersistenceAdapter(memoryImpl, postgresImpl, env?)` | 함수 | `isPostgresPersistence(env)`에 따라 구현체 선택 |

### 1-2. Lazy Pool 및 트랜잭션 전파 규약

1. **`memory` 모드 무영향 보장:** `PERSISTENCE_MODE`가 미설정이거나 `memory`이면 `PgPoolService`는 DB 커넥션 풀을 생성하지 않으며 `DATABASE_URL`이 없어도 부팅·테스트가 실패하지 않는다.
2. **트랜잭션 전파 (`AsyncLocalStorage`):** `PgPoolService.withTransaction(fn)`은 `BEGIN` ~ `COMMIT` / `ROLLBACK` 범위 동안 `AsyncLocalStorage`에 현재 `PgPoolClientLike`를 바인딩한다.
   - 트랜잭션 내부에서 호출되는 모든 `pgPoolService.query(...)`는 자동으로 같은 트랜잭션 커넥션(`PgPoolClientLike`)을 사용한다.
   - 이미 트랜잭션 내부에서 `withTransaction(...)`이 중첩 호출되면 새 커넥션을 열지 않고 기존 커넥션을 재사용한다.
3. **클린 종료:** `OnModuleDestroy` 구현으로 NestJS 애플리케이션 종료(`app.close()`) 시 활성 풀이 있으면 `pool.end()`를 호출해 테스트 프로세스가 걸리지 않게 한다.
4. **런타임 `pg` 로딩:** `PgPoolService`는 `createRequire`로 `pg` 패키지를 lazy 로드한다. 루트 `.npmrc`의 `node-linker=hoisted`로 개발/CI 환경에서 루트 `pg@8.13.1`을 해석할 수 있으며, Track 3 프로덕션 Docker 빌드 시 `apps/api` 런타임에 `pg`가 포함되도록 구성한다.

---

## 2. 모듈별 어댑터 소유 및 DI 토큰 규약

### 2-1. 파일 명명 규칙

- 포트 파일: `<domain>.repository.port.ts` (이미 있으면 유지, 없으면 신규 추가)
- 인메모리 구현: 기존 클래스 유지 (`memory` 모드 기본값, 기존 테스트 100% 호환)
- PostgreSQL 구현: `pg-<domain>.repository.ts` (예: `pg-user.repository.ts`, `pg-booking.repository.ts`)

### 2-2. 모듈 DI 스위치 패턴

각 NestJS 모듈은 `useFactory`와 `isPostgresPersistence()`를 사용해 런타임 환경변수 기준으로 저장소를 바인딩한다.

```ts
{
  provide: SOME_REPOSITORY,
  useFactory: (
    memoryRepo: InMemorySomeRepository,
    pgRepo: PgSomeRepository,
  ): SomeRepositoryPort => (isPostgresPersistence() ? pgRepo : memoryRepo),
  inject: [InMemorySomeRepository, PgSomeRepository],
}
```

> 주의: `PgSomeRepository` 생성자에서 DB 연결을 즉시 열지 말고 `PgPoolService`를 주입받아 메서드 호출 시점에만 쿼리를 실행해야 `memory` 모드 부팅이 안전하다.

### 2-3. Track 1 소유 매핑 (`track-1-pg-persistence-core`)

| 모듈 | 대상 테이블(기존 0001~0006 + 필요 시 0007) | DI 토큰 | 비고 |
|---|---|---|---|
| `auth` | `users`, `auth_credentials`, `auth_sessions` | `USER_REPOSITORY`, `AUTH_SESSION_REPOSITORY` (기존) | 이메일·비밀번호 해시·세션 토큰·프리랜서 동의 저장 |
| `identity` | `tutor_profiles` | `TUTOR_PROFILE_REPOSITORY` (신규 포트 권장) | 자기기재 정보와 인증 배지 분리 유지 |
| `verifications` | `verifications` | `VERIFICATION_REPOSITORY` (기존) | `evidenceKey` 문자열만 저장, 원본 파일 금지 |
| `course` | `courses`, `course_versions` | `COURSE_REPOSITORY` (신규 포트 권장) | `category`, `custom_topic`, `capacity`, `class_format` 포함 |
| `availability` | `availability_windows` | `TUTOR_AVAILABILITY_REPOSITORY` (신규 포트 권장) | 주간 타임그리드 슬롯 덮어쓰기(트랜잭션 권장) |
| `reference` | 정적 카탈로그 (`subjects`, `life_zones`) | 기존 유지 가능 | 정적 시드 유지 허용 (비목표 명시) |

- 마이그레이션 소유: **`db/migrations/0007_v4_pg_core.sql`** (꼭 필요한 스키마 보강만 추가, `0001~0006` 수정 금지).
- 통합 테스트 소유: `tests/integration/pg-core-auth.spec.ts`, `tests/integration/pg-core-catalog.spec.ts`.

### 2-4. Track 2 소유 매핑 (`track-2-pg-persistence-transactions`)

| 모듈 | 대상 테이블(기존 0001~0006 + 0008) | DI 토큰 | 핵심 트랜잭션·제약 |
|---|---|---|---|
| `matching` | `learning_requests`, `waitlist_entries` | `LEARNING_REQUEST_REPOSITORY`, `WAITLIST_REPOSITORY` (신규 포트 권장) | 중복 대기·철회 상태 전이 |
| `negotiation` | `conversations`, `messages`, `proposals` | `NEGOTIATION_REPOSITORY` (기존) | 재제안 시 이전 제안 `SUPERSEDED`, 동시 수락 시 1건만 `AGREED` |
| `booking` | `bookings`, `booking_time_holds`(또는 기존 제약) | `BOOKING_REPOSITORY` (기존) | 1:N 정원(capacity) 체크, 동일 학생 중복 409, 타 수업 시간 충돌 409 |
| `billing` | `payment_obligations`, `payment_transactions`, `settlements` | `BILLING_REPOSITORY` (기존) | `effectiveFeeBps` 스냅샷, 원장 무결성 (`TestEscrowPaymentGateway` 유지) |
| `reviews` | `reviews` | `REVIEW_REPOSITORY` (기존) | 완료 예약 1건당 1후기 유니크 제약, 운영자 숨김 |
| `subscription` | `tutor_subscriptions` | `SUBSCRIPTION_REPOSITORY` (기존) | `pro_monthly` 기간·취소 이력 |
| `admin` | `admin_audit_logs` | `ADMIN_AUDIT_REPOSITORY` (기존) | 심사·숨김·매칭 보조 감사 로그 영속화 |
| `common` | `idempotency_keys` | `IDEMPOTENCY_STORE` 또는 기존 `IdempotencyStore` 분기 | 멱등 키 중복 요청 동일 응답 보장 |
| `common/persistence` | `unit-of-work.ts` | `UNIT_OF_WORK` (기존) | `PERSISTENCE_MODE=postgres`일 때 `PgPoolService.withTransaction`에 연결 |

- 마이그레이션 소유: **`db/migrations/0008_v4_pg_tx.sql`** (`0001~0006` 수정 금지).
- 통합 테스트 소유: `tests/integration/pg-tx-booking-billing.spec.ts`, `tests/integration/pg-tx-negotiation.spec.ts`.

---

## 3. 비동기 인터페이스 전환 가이드

기준선의 일부 인메모리 저장소는 동기 반환(`T`)을 사용한다. PostgreSQL 어댑터 도입 시:
1. 포트 메서드 시그니처를 `Promise<T> | T` 또는 `Promise<T>`로 통일하고, 호출 서비스에서 `await`한다.
2. 기존 `memory` 모드 테스트(`apps/api/test/*.e2e-spec.ts`, `tests/integration/*.spec.ts`)는 API 계약과 동작이 100% 동일해야 한다.
3. `resetForTest()`는 `APP_ENV=local`에서만 허용되며, PG 모드에서는 테스트 격리용 `TRUNCATE ... CASCADE` 또는 테스트 전용 데이터 정리 전략을 사용한다(`APP_ENV=production`에서는 절대 실행 불가).

---

## 4. PostgreSQL 통합 테스트 계약 (`pnpm test:pg`)

- 실행 명령: `PERSISTENCE_MODE=postgres DATABASE_URL=postgresql://... pnpm test:pg`
- 스크립트 정의(`package.json`): `"test:pg": "vitest run --passWithNoTests tests/integration/pg-"`
- 환경 가드 규칙:
  - `process.env.DATABASE_URL`이 없으면 테스트 파일은 silent skip하지 말고 사유(`[pg-test] DATABASE_URL 미설정으로 건너뜀`)를 로그로 남긴다.
  - CI `db-schema` job에서는 `DATABASE_URL`이 항상 주입되므로 모든 `pg-*.spec.ts`가 실제 PostgreSQL 16에 대해 실행·통과해야 한다.
- 필수 검증 시나리오:
  - **Track 1:** 앱/저장소 인스턴스 재생성(재시작 시뮬레이션) 후 가입·로그인·세션·프로필·인증·수업·가능시간 데이터 유지 확인.
  - **Track 2:** 동시 더블클릭(동일 제안 동시 수락, 동일 결제 멱등 요청), 1:N 정원 초과(`409 CONDITION_NOT_MET`), 동일 학생 중복 예약(`409 CONDITION_NOT_MET`), 타 수업 시간 충돌(`409 SCHEDULE_CONFLICT`), 재시작 후 예약·결제·후기·구독 유지 확인.

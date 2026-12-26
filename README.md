# 전공한시간 (campus-major-tutoring)

검증된 대학생 튜터와 학습자를 1:1 및 소규모 1:N 그룹으로 연결하는 전공 튜터링 서비스입니다.
수업 탐색·협의·예약·에스크로 정산·후기·Pro 구독·AI 커리큘럼 구성·시즌 배지까지 모듈형 모놀리스 아키텍처로 제공합니다.

> **현재 상태 (V4):**
> - **영속화(`PERSISTENCE_MODE`)**: 기본값 `memory`(DB 커넥션 0, 빠른 로컬 실행·테스트)와 `postgres`(12개 핵심·거래 모듈 16개 PostgreSQL 어댑터, `PgPoolService` + `PgUnitOfWork`, 마이그레이션 `0001~0007`)를 환경 변수로 전환할 수 있습니다.
> - **인증**: 이메일/비밀번호 회원가입·로그인 및 HMAC-SHA256 서명 HttpOnly 세션 쿠키를 사용합니다(`APP_ENV=local`에서만 개발용 `dev-*` 세션 폴백 허용, `APP_ENV=production`에서는 전면 차단).
> - **결제**: 실제 PG 계약 체결 전까지 `TestEscrowPaymentGateway`(`PAYMENT_MODE=fake|test`)를 사용하며 `APP_ENV=production`에서는 테스트 게이트웨이 실행을 차단합니다.
> - 초기 MVP 사업 자료와 디자인 시안은 `archive/mvp/`에 보관되어 있습니다.

## 주요 기능

| 영역 | 내용 |
|---|---|
| 인증·신원확인 | 이메일/비밀번호 가입·서명 세션 로그인, 프리랜서 독립 지위 고지 동의, 항목별 신원·학력 확인(`evidenceKey` 문자열만 저장) |
| 수업·검색·가용시간 | 7대 계열·1:1/1:N 그룹 수업, 동의어 기반 검색(`query-normalizer`), 주간 가능 시간 병합 |
| 매칭·협의·예약 | 학습 요청(`totalBudgetAmount`)·대기 신청, 제안서 버전 관리(`STALE_PROPOSAL`·동시 수락 1건만 `AGREED`), 1:N 정원·중복·시간 충돌 제어 |
| 정산·등급·구독 | 에스크로 테스트 원장·멱등키, V3 튜터 등급 수수료 감면(`1500/1300/1000/500bps`), Pro 월구독(월 9,900원/30일) |
| AI·배지 (V4 확장) | AI 커리큘럼 초안·교재 PDF(`ai-studio`), 시즌 배지·Merkle 앵커링(`badge-ledger`) |

## 디렉터리 구조

```text
campus-major-tutoring/
├── apps/
│   ├── api/            # NestJS 업무 서버 (포트 4000) — 모듈: auth, reference, availability,
│   │                   #   course, curriculum-ai, ai-studio, badge-ledger, subscription,
│   │                   #   verifications, identity, matching, recommendations, negotiation,
│   │                   #   booking, billing, reviews, admin (+ 로컬 전용 test-support)
│   └── web/            # Next.js 14 웹 프론트엔드 (포트 3000)
├── packages/
│   ├── contracts/      # OpenAPI·이벤트 계약 명세 (API 계약의 기준)
│   ├── domain/time/    # 시간대 겹침 판정 등 순수 도메인 로직
│   └── ui/             # 공통 UI 컴포넌트
├── db/
│   ├── migrations/     # PostgreSQL 스키마 마이그레이션 (0001~0007+)
│   └── seeds/          # 로컬 개발용 시드 (허구 데이터)
├── docs/               # 아키텍처·정책·API·QA 게이트 문서
├── tests/              # 통합(인메모리·PG)·e2e·블랙박스 테스트
├── scripts/            # 계약 검사·모듈 경계 검사·마이그레이션·시드 스크립트
└── archive/mvp/        # 초기 사업 자료·디자인 시안 보관
```

## 시작하기

### 요구 사항
- **Node.js 22 LTS** (`.nvmrc` 및 `package.json` `engines` 참고 — CI 기준 Node 22)
- **pnpm 10** (`corepack enable`로 활성화)
- (선택) **PostgreSQL 16** — `PERSISTENCE_MODE=postgres` 실행 및 `pnpm test:pg` 검증 시 필요

### 설치 및 실행 (`PERSISTENCE_MODE=memory`, 기본)
```powershell
corepack enable
pnpm install
Copy-Item .env.example .env

# 터미널 1 — API 서버
pnpm run dev:api

# 터미널 2 — 웹
pnpm run dev:web
```

- 웹: http://localhost:3000
- API 헬스체크: http://localhost:4000/health

### PostgreSQL 영속화 모드 실행 (`PERSISTENCE_MODE=postgres`)
```powershell
$env:PERSISTENCE_MODE = "postgres"
$env:DATABASE_URL = "postgresql://postgres:postgres@localhost:5432/campus_major_tutoring_test"

pnpm db:migrate
pnpm db:seed
pnpm test:pg
```

- `PERSISTENCE_MODE=memory`(미설정 포함)에서는 PostgreSQL 커넥션 풀을 생성하지 않으며 `DATABASE_URL` 없이도 모든 기본 테스트가 실행됩니다.
- `PERSISTENCE_MODE=postgres`에서는 `DATABASE_URL`이 필수이며, `apps/api/src/common/persistence/postgres`의 `PgPoolService`와 `PgUnitOfWork`(`AsyncLocalStorage` 트랜잭션 전파)를 통해 12개 모듈의 16개 PostgreSQL 어댑터가 활성화됩니다.

### 로그인 안내
- **표준 로그인:** `/signup` 또는 `POST /auth/register`로 가입 후 `POST /auth/login`으로 서명된 HttpOnly 세션 쿠키를 발급받습니다.
- **로컬 개발용 폴백 세션(`APP_ENV=local` 전용):** 운영 환경(`APP_ENV=production`)에서는 비활성화됩니다.

| 세션 키 | 역할 |
|---|---|
| `dev-learner-prep` | 학습자 (편입·전과 준비생) |
| `dev-learner-enrolled` | 학습자 (재학생) |
| `dev-tutor` | 튜터 (미인증) |
| `dev-tutor-verified` | 튜터 (재학 인증 완료) |
| `dev-operator` | 운영자 |

## CI 검증 게이트 (G1 ~ G7 + `db-schema`)

| 게이트 | 명령 | 검증 내용 |
|---|---|---|
| **G1** | `pnpm contracts:check` | OpenAPI 명세(`packages/contracts/openapi.yaml`)와 컨트롤러·오류 코드 일치 |
| **G2** | `pnpm typecheck` | 모노레포 전체 TypeScript 타입 검사 |
| **G3** | `pnpm lint` | ESLint 정적 검사 |
| **G4** | `pnpm build` | API·Web·패키지 전체 빌드 |
| **G5** | `pnpm --filter @campus-major-tutoring/api test` | API E2E 테스트 (`memory` 모드) |
| **G6** | `pnpm test:unit` | 단위·통합 테스트 (`memory` 모드, `DATABASE_URL` 미설정 시 `pg-*.spec.ts` 안내 후 skip) |
| **G7** | `pnpm check:boundaries` | 모듈 경계 규칙 B1~B6 검사 (`pg` import는 `common/persistence/postgres/**`로 격리) |
| **db-schema** | `pnpm db:migrate` × 2 · `pnpm db:seed` · `pnpm test:pg` | GitHub Actions PostgreSQL 16 서비스에서 멱등 마이그레이션·시드·PG 동시성 통합 테스트 4종 실행 |

기타 유용한 스크립트:
```powershell
pnpm contracts:generate     # OpenAPI 명세 → apps/web/src/lib/generated/api-operations.ts 생성
pnpm test:blackbox          # 블랙박스 테스트 (환경별 API 서버 기동 검증)
```

## 개발 규칙

- **모듈 경계(G7):** 다른 모듈의 저장소·컨트롤러를 직접 import하지 않고 export된 서비스·포트(`*.port.ts`)·타입(`*.types.ts`)만 참조합니다. `pg` 패키지는 `apps/api/src/common/persistence/postgres/**` 외부에서 직접 import할 수 없습니다.
- **오류 응답:** `DomainError(code, message)`만 던지면 HTTP 상태는 `common/errors.ts`의 대응표가 결정합니다.
- **API 계약:** 엔드포인트를 추가·변경하면 `packages/contracts/openapi.yaml`을 먼저 갱신하고 `contracts:generate` → `contracts:check`로 검증합니다.
- **테스트 초기화:** 상태를 가진 저장소·서비스는 `resetForTest()`를 구현하며 `APP_ENV=local`에서만 `POST /internal/test/reset`이 등록됩니다.

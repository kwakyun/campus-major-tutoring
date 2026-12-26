# 전공한시간 (campus-major-tutoring)

검증된 대학생 튜터와 학습자를 1:1 및 소규모 1:N 그룹으로 연결하는 전공 튜터링 서비스입니다.
수업 탐색·협의·예약·에스크로 정산·후기·Pro 구독·AI 스튜디오(커리큘럼 초안/교재 PDF/수요 인사이트)·시즌 활동 배지(Merkle 앵커링 & ERC-5192 SBT)까지 모듈형 모놀리스 아키텍처로 제공합니다.

> **현재 상태 (V5.1):**
> - **영속화(`PERSISTENCE_MODE`)**: 기본값 `memory`(DB 커넥션 0, 빠른 로컬 실행·테스트)와 `postgres`(12개 핵심·거래 모듈 16개 PostgreSQL 어댑터, 11개 도메인 서비스·12종 저장소 포트 `async/await` 전환 완료, `PgPoolService` + `PgUnitOfWork`, V5.1 `safety`·`classroom` 어댑터, 마이그레이션 `0001~0012`)를 환경 변수로 전환할 수 있습니다.
> - **AI 스튜디오 (`ai-studio`)**: 프로바이더 포트(`disabled`/`stub`/`gemini`, 기본 `disabled` 외부 호출 0건), Pro 월 쿼터(초안 20·하드캡 30 / 교재 2·하드캡 3), 커리큘럼 초안, Typst 기반 교재 PDF 파이프라인, 수요 인사이트를 제공합니다.
> - **시즌 배지 · 온체인 (`badge-ledger`, `contracts/`)**: V3 수수료 감면(`1500/1300/1000/500bps`)과 완전 분리된 시즌 활동 배지 원장(활동 튜터 30명 미만 `shadow` 리허설, PII 0 머클 트리)과 Foundry 스마트컨트랙트 2종(`contracts/season-anchor` Base Sepolia `84532` 앵커링, `contracts/season-sbt` 2단계 ERC-5192 비양도 SBT)을 포함합니다.
> - **신뢰·안전망 (`safety`, `contracts/completion-anchor`)**: 시작·종료 2회 6자리 코드 체크인, 3겹 안전망(사전 알림 레코드 → 24시간 사후 상호 확인 → 운영 대기열 이관, 자동 완료·자동 환불 없음), 노쇼·일정 변경 승인·연락처 차단, 완료 증명 앵커(기본 `off`, Base Sepolia `84532` 전용)를 제공합니다.
> - **1:1 학습방 (`classroom`, `common/storage`)**: 결제 완료 시 열리는 채팅·자료함·수업 기록과 `ObjectStoragePort`(`local`/Cloudflare `r2`) 첨부 저장소를 제공합니다. `APP_ENV=staging|production`에서는 `STORAGE_MODE=local`을 쓸 수 없습니다.
> - **정책 파라미터 (`common/policy`)**: 미확정 정책 수치는 `POLICY_*` 환경변수로 분리했습니다. 확정값·시크릿·R2·테스트넷 배포 등 사람이 할 일은 [`docs/qa/v5-1-release-checklist.md`](docs/qa/v5-1-release-checklist.md)에 있습니다.
> - **인증**: 이메일/비밀번호 회원가입·로그인 및 HMAC-SHA256 서명 HttpOnly 세션 쿠키를 사용합니다(`APP_ENV=local`에서만 개발용 `dev-*` 세션 폴백 허용, `APP_ENV=production`에서는 전면 차단).
> - **결제**: 실제 PG 계약 체결 및 D1~D3 게이트 충족 전까지 `TestEscrowPaymentGateway`(`PAYMENT_MODE=fake|test`)를 사용하며 `PAYMENT_MODE=live` 및 `APP_ENV=production` 테스트 게이트웨이 실행은 코드상 차단됩니다.
> - 초기 MVP 사업 자료와 디자인 시안은 `archive/mvp/`에 보관되어 있습니다.

## 주요 기능

| 영역 | 내용 |
|---|---|
| 인증·신원확인 | 이메일/비밀번호 가입·서명 세션 로그인, 프리랜서 독립 지위 고지 동의, 항목별 신원·학력 확인(`evidenceKey` 문자열만 저장) |
| 수업·검색·가용시간 | 7대 계열·1:1/1:N 그룹 수업, 동의어 기반 검색(`query-normalizer`), 주간 가능 시간 병합 |
| 매칭·협의·예약 | 학습 요청(`totalBudgetAmount`)·대기 신청, 제안서 버전 관리(`STALE_PROPOSAL`·동시 수락 1건만 `AGREED`), 1:N 정원·중복·시간 충돌 제어 |
| 정산·등급·구독 | 에스크로 테스트 원장·멱등키, V3 튜터 등급 수수료 감면(`1500/1300/1000/500bps`), Pro 월구독(월 9,900원/30일) |
| AI 스튜디오 (V4) | 커리큘럼 초안 에이전트, Typst 교재 PDF 생성·QC 파이프라인, 수요 인사이트, 월 쿼터 가드 (`ai-studio`) |
| 시즌 배지·온체인 (V4) | 시즌 활동 배지 원장·Merkle 앵커링(`badge-ledger`, `contracts/season-anchor`), 2단계 ERC-5192 SBT(`contracts/season-sbt`, `Erc5192SbtIssuer`), 튜터 프로필 배지 칩·"왜 이 등급인지" 모달 |
| 디자인·가격 표기 (V5.1) | Calm v5 디자인 토큰·홈 1단 히어로·360px 반응형, 모든 수업 가격을 총액(`총 N원`)으로 표기 |
| 신뢰·안전망 (V5.1) | 6자리 코드 체크인, 3겹 안전망, 노쇼·분쟁 운영 대기열, 일정 변경 양측 승인, 워시 트레이딩 가드 (`safety`), 완료 증명 앵커 (`contracts/completion-anchor`) |
| 1:1 학습방 (V5.1) | 채팅·스레드·자료함·수업 기록, 완료 후 읽기 전용 보관 (`classroom`), 파일당 20MB·방당 200MB 첨부와 300초 서명 URL (`common/storage`, local·R2) |

## 디렉터리 구조

```text
campus-major-tutoring/
├── apps/
│   ├── api/            # NestJS 업무 서버 (포트 4000) — 모듈: auth, reference, availability,
│   │                   #   course, curriculum-ai, ai-studio, badge-ledger, subscription,
│   │                   #   verifications, identity, matching, recommendations, negotiation,
│   │                   #   booking, safety, classroom, billing, reviews, admin (+ 로컬 전용 test-support)
│   └── web/            # Next.js 14 웹 프론트엔드 (포트 3000)
├── contracts/
│   ├── season-anchor/  # Foundry 1단계 시즌 머클루트 앵커 컨트랙트 (SeasonAnchor.sol, Base Sepolia 84532)
│   ├── season-sbt/     # Foundry 2단계 ERC-5192 비양도 SBT 컨트랙트 (SeasonSbt.sol, Base Sepolia 84532)
│   └── completion-anchor/  # Foundry 수업 완료 증명 앵커 컨트랙트 (CompletionRegistry.sol, Base Sepolia 84532)
├── packages/
│   ├── contracts/      # OpenAPI·이벤트 계약 명세 (API 계약의 기준)
│   ├── domain/time/    # 시간대 겹침 판정 등 순수 도메인 로직
│   └── ui/             # 공통 UI 컴포넌트
├── db/
│   ├── migrations/     # PostgreSQL 스키마 마이그레이션 (0001~0012)
│   └── seeds/          # 로컬 개발 시드 (dev.sql) 및 파일럿 시연용 허구 시드 (demo-pilot.sql)
├── docs/
│   ├── demo/           # 시연 캡처 5장 가이드(demo-walkthrough.md), 50초 숏폼 콘티
│   └── ...             # 아키텍처·정책·API·운영·QA 게이트·릴리스 체크리스트 문서
├── tests/
│   ├── e2e/            # Playwright 브라우저 E2E 스펙 5종 (Chromium)
│   ├── integration/    # 통합 테스트 (인메모리·PG·PII 0 온체인 검증)
│   └── blackbox/       # 블랙박스 테스트
├── scripts/            # 계약 검사·모듈 경계 검사·마이그레이션·시드 스크립트
└── archive/mvp/        # 초기 사업 자료·디자인 시안 보관
```

## 시작하기

### 요구 사항
- **Node.js 22 LTS** (`.nvmrc` 및 `package.json` `engines` 참고 — CI 기준 Node 22)
- **pnpm 10** (`corepack enable`로 활성화)
- (선택) **PostgreSQL 16** — `PERSISTENCE_MODE=postgres` 실행 및 `pnpm test:pg` 검증 시 필요
- (선택) **Foundry (`forge`)** — `contracts/season-anchor`, `contracts/season-sbt`, `contracts/completion-anchor` 스마트컨트랙트 테스트(`forge test -vv`) 시 필요
- (선택) **Playwright Chromium** — 브라우저 E2E(`pnpm test:e2e`) 실행 시 `pnpm exec playwright install chromium` 필요
- (선택) **Docker / Docker Compose** — 스테이징 컨테이너 기동 시 필요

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
- `PERSISTENCE_MODE=postgres`에서는 `DATABASE_URL`이 필수이며, `apps/api/src/common/persistence/postgres`의 `PgPoolService`와 `PgUnitOfWork`(`AsyncLocalStorage` 트랜잭션 전파)를 통해 12개 모듈의 16개 PostgreSQL 어댑터와 비동기(`async/await`) 도메인 서비스 11개가 활성화됩니다.

### 브라우저 E2E 실행 (Playwright)
```powershell
pnpm exec playwright install chromium
pnpm build
pnpm test:e2e
```

- 기본 포트는 웹 `3000`, API `4000`입니다. 호스트에서 `3000`/`4000` 포트가 이미 점유된 경우 아래와 같이 포트를 지정해 우회 실행할 수 있습니다(`tests/e2e/README.md` 참고):
  ```powershell
  $env:NEXT_PUBLIC_API_BASE_URL = "http://localhost:4100"
  pnpm build
  $env:E2E_API_PORT = "4100"
  $env:E2E_WEB_PORT = "3100"
  pnpm test:e2e
  ```
- 이미 기동 중인 서버를 재사용하려면 `E2E_REUSE_SERVER=true`를 함께 설정합니다.

### Docker Compose 스테이징 실행
루트 `docker-compose.yml`로 PostgreSQL 16 + API + Web 스테이징 스택을 한 번에 기동할 수 있습니다. `.env` 준비와 V5.1 필수 환경변수는 [`docs/operations/pilot-staging-compose.md`](docs/operations/pilot-staging-compose.md)를 먼저 확인합니다.
```powershell
docker compose up -d --build
pnpm db:seed:demo   # 허구 파일럿 데모 시드 적재 (개발/스테이징 전용)
```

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

## CI 검증 게이트 (`verify` G1~G7 · `db-schema` · `browser-e2e` · `foundry` · `staging-packaging`)

| 게이트 / 잡 | 워크플로 / 명령 | 검증 내용 |
|---|---|---|
| **G1 (`verify`)** | `pnpm contracts:check` | OpenAPI 명세(`packages/contracts/openapi.yaml`)와 컨트롤러·오류 코드 일치 |
| **G2 (`verify`)** | `pnpm typecheck` | 모노레포 전체 TypeScript 타입 검사 |
| **G3 (`verify`)** | `pnpm lint` | ESLint 정적 검사 |
| **G4 (`verify`)** | `pnpm build` | API·Web·패키지 전체 빌드 |
| **G5 (`verify`)** | `pnpm --filter @campus-major-tutoring/api test` | API E2E 테스트 (`memory` 모드) |
| **G6 (`verify`)** | `pnpm test:unit` | 단위·통합 테스트 (`memory` 모드, `DATABASE_URL` 미설정 시 `pg-*.spec.ts` 안내 후 skip) |
| **G7 (`verify`)** | `pnpm check:boundaries` | 모듈 경계 규칙 B1~B6 검사 (`pg` import는 `common/persistence/postgres/**`로 격리) |
| **`db-schema`** | `.github/workflows/ci.yml` (`pnpm db:migrate` × 2 · `pnpm db:seed` · `pnpm test:pg`) | GitHub Actions PostgreSQL 16 서비스에서 멱등 마이그레이션(`0001~0012`)·시드·PG 동시성 통합 테스트 실행, `demo-pilot.sql` 2회 멱등 검증 |
| **`browser-e2e`** | `.github/workflows/ci.yml` (`pnpm build` · `pnpm test:e2e`) | Chromium 기반 Playwright 브라우저 E2E 스펙 5종(14 tests) 자동 검증 |
| **`foundry`** | `.github/workflows/foundry.yml` (`forge test -vv`) | `contracts/season-anchor`·`contracts/season-sbt`·`contracts/completion-anchor` Foundry 테스트 자동 실행 (`actions/checkout@v6` + `foundryup`) |
| **`staging-packaging`** | `.github/workflows/ci.yml` (`docker compose config -q` · `docker build`) | Compose 설정 검사 + `apps/api`·`apps/web` Docker 이미지 빌드 (컨테이너 기동은 검증하지 않음) |

기타 유용한 스크립트:
```powershell
pnpm contracts:generate                                    # OpenAPI 명세 → apps/web/src/lib/generated/api-operations.ts 생성
pnpm test:e2e                                              # Playwright 브라우저 E2E 스펙 5종 실행 (사전 pnpm build 필요)
pnpm test:blackbox                                         # 블랙박스 테스트 (환경별 API 서버 기동 검증)
Push-Location contracts/season-anchor; forge test -vv; Pop-Location   # SeasonAnchor.sol Foundry 테스트
Push-Location contracts/season-sbt; forge test -vv; Pop-Location      # SeasonSbt.sol Foundry 테스트
Push-Location contracts/completion-anchor; forge test -vv; Pop-Location   # CompletionRegistry.sol Foundry 테스트
```

## 개발 규칙

- **모듈 경계(G7):** 다른 모듈의 저장소·컨트롤러를 직접 import하지 않고 export된 서비스·포트(`*.port.ts`)·타입(`*.types.ts`)만 참조합니다. `pg` 패키지는 `apps/api/src/common/persistence/postgres/**` 외부에서 직접 import할 수 없습니다.
- **오류 응답:** `DomainError(code, message)`만 던지면 HTTP 상태는 `common/errors.ts`의 대응표가 결정합니다.
- **API 계약:** 엔드포인트를 추가·변경하면 `packages/contracts/openapi.yaml`을 먼저 갱신하고 `contracts:generate` → `contracts:check`로 검증합니다.
- **테스트 초기화:** 상태를 가진 저장소·서비스는 `resetForTest()`를 구현하며 `APP_ENV=local`에서만 `POST /internal/test/reset`이 등록됩니다.

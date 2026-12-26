# 전공한시간 V5.1 최종 통합·보안·정적 게이트 검증 보고서 (`v5-1-verification-report.md`)

> 작성일: 2026-12-26 (KST) · 담당 트랙: **Wave 3 — V5-INT (`v5-int-integration-guards`)**  
> 통합 기준 SHA (`BASE_INTEGRATION_SHA`): `385b591fb6cbb4a173a5a272ebfa4cbe10e8ac05` (V5-0 `84709ee` + Wave 2 병렬 6트랙 `V5-A`~`V5-F` 무충돌 병합 완료)  
> 실행 환경: Windows / Node `v26.15.0` (Node 22 호환 코드 준수, CI는 Node 22 고정) / pnpm `10.28.0` / Foundry `forge` (Solc `0.8.35`) / Chromium (Playwright)

---

## 1. Wave 1 → Wave 2 → Wave 3 통합 이력

Wave 2 병렬 6개 트랙(`V5-A`~`V5-F`)은 파일 소유권 교집합 **0건**으로 설계되었으며, `kwakyun/v5-int-integration-guards` 브랜치에 순서대로 병합 시 **머지 충돌 0건**으로 통합되었다.

| 위상 | 트랙 | 브랜치 | 커밋 SHA | 핵심 산출물 |
|---|---|---|---|---|
| Wave 1 | **V5-0** | `kwakyun/v5-0-contract-freeze` | `84709ee` | OpenAPI 101 active / 오류 코드 14종 / 공용 포트·정책 파라미터 레지스트리·연락처 필터·검색 정책·Calm v5 `DESIGN.md`·`.env.example` 스텁 동결 |
| Wave 2 | **V5-A** | `kwakyun/v5-a-design-system-home` | `cca3169` | Calm v5 토큰(`globals.css`)·Pretendard Variable 1순위·홈 C안 1단 히어로·수업 상세 320px sticky 요약 카드(하단 고정 바 제거)·공용 컴포넌트·`packages/ui` |
| Wave 2 | **V5-B** | `kwakyun/v5-b-discovery-search-copy` | `ca808af` | 검색 품질(IME 조합 차단·380ms 디바운스·`score >= 2`·AND·`createdAt desc`)·`/courses`·수업 카드 `총 N원`·학습 요청서 총 지불 희망 금액·`매 시간 N회` |
| Wave 2 | **V5-C** | `kwakyun/v5-c-trust-safety-checkin` | `dfd3b68` | 체크인 6자리 코드·3겹 안전망(자동 완료·환불 0)·노쇼·일정 변경 양측 승인·워시 가드·`CompletionRegistry.sol`·`0011` 마이그레이션·`/admin/safety` |
| Wave 2 | **V5-D** | `kwakyun/v5-d-learning-room-storage` | `65c3815` | `classroom` 모듈·`ObjectStoragePort`(Local + Cloudflare R2)·20MB/200MB·화이트리스트·매직바이트·`/rooms/[bookingId]` 3구획·`0012` 마이그레이션·`/chat` 800 정리 |
| Wave 2 | **V5-E** | `kwakyun/v5-e-season-badge-naming` | `3bbb39f` | 시즌 배지 5등급 명칭(`메이트·튜터·프로·펠로우·마스터`)·백분위 라벨·`기록 검증됨`(Web3 0)·신뢰지표 분리·`/tutors/[id]` v5 |
| Wave 2 | **V5-F** | `kwakyun/v5-f-tutor-center-screens` | `70e4bb4` | `/tutor/**`·`/my-classes`·`/student/**` Calm v5 토큰·총액 표기·`학습방 가기` 링크·`분쟁 검토 중` 배지·800 정리 |
| Wave 3 | **V5-INT** | `kwakyun/v5-int-integration-guards` | (로컬 커밋) | `playwright.config.ts` env 고정·정적 계약 게이트·PII 0 게이트·전 구간 통합 E2E·보안 가드 E2E·Playwright 360px/학습방/배지 E2E·QA 보고서/릴리스 체크리스트 |

---

## 2. 게이트 실제 실행 결과 (G1~G7 · Playwright E2E · Foundry 3종 · `db-schema`)

| 게이트 / 검증 | 실행 명령 | 종료 코드 | 실제 결과 요약 | 비고 |
|---|---|---:|---|---|
| **G1 (계약)** | `pnpm contracts:generate; pnpm contracts:check` | `0` | 구현 **101개**, 명세 **115개**(planned 14 포함) 일치 (`api-operations.ts` diff 0) | OpenAPI 스키마 추가 수정 불필요 |
| **G2 (타입)** | `pnpm typecheck` | `0` | 4개 워크스페이스(`domain/time`, `ui`, `api`, `web`) 타입 오류 **0건** | — |
| **G3 (린트)** | `pnpm lint` | `0` | ESLint error **0건** (기존 경고 2건 유지: `layout.tsx:27`, `avatar.tsx:56`) | 신규 경고 0건 |
| **G4 (빌드)** | `pnpm build` | `0` | `domain/time`, `api`, `web` 빌드 성공 (`web` 39 라우트: Static 32 + Dynamic 7, `/rooms/[bookingId]`·`/admin/safety` 포함) | Playwright 우회 빌드 후 env 제거하여 기본 `pnpm build` 재확인 완료 |
| **G5 (API E2E)** | `pnpm --filter @campus-major-tutoring/api test` | `0` | **14 files, 68 tests passed**, 0 failed, 0 skipped (`9.39s`) | 신규 `v5-integration.e2e-spec.ts`(1) + `v5-security-guards.e2e-spec.ts`(5) 포함 |
| **G6 (단위·정적)** | `pnpm test:unit` | `0` | **19 files passed (168 tests)**, 0 failed; PG 4파일(4건)은 로컬 `DATABASE_URL` 미설정으로 명시적 건너뜀 (`6.63s`) | 신규 `v5-contract-gates.spec.ts`(6) + `v5-pii-completion-anchor.spec.ts`(3) 포함 |
| **G7 (경계)** | `pnpm check:boundaries` | `0` | 검사 파일 **239개**, 위반 **0건** | `safety`·`classroom`·`storage`·`policy`·`contact-filter` 경계 포함 |
| **Browser E2E** | `$env:NEXT_PUBLIC_API_BASE_URL="http://localhost:4100"; pnpm build; $env:E2E_API_PORT="4100"; $env:E2E_WEB_PORT="3100"; pnpm test:e2e` | `0` | **5 files, 14 tests passed**, 0 failed, 0 skipped (`35.0s`) | 호스트 3000/4000 점유 우회 실행, 신규 `v5-mobile-and-flows.spec.ts`(3) 포함 |
| **Foundry ①** | `cd contracts/season-anchor; forge test -vv` | `0` | **12 passed**, 0 failed, 0 skipped (`18.77ms`, Fuzz 256×2 포함) | Solc `0.8.35` |
| **Foundry ②** | `cd contracts/season-sbt; forge test -vv` | `0` | **13 passed**, 0 failed, 0 skipped (`25.91ms`, Fuzz 256×2 포함) | Solc `0.8.35` |
| **Foundry ③** | `cd contracts/completion-anchor; forge test -vv` | `0` | **10 passed**, 0 failed, 0 skipped (`13.12ms`, Fuzz 256×1 포함) | Solc `0.8.35` (`CompletionRegistry.sol`) |
| **`db-schema`** | `pnpm db:migrate && pnpm db:migrate && pnpm db:seed && pnpm test:pg` | **로컬 미실행** | 로컬 PostgreSQL(`DATABASE_URL`) 미기동으로 미실행 (V5-INT는 `db/migrations/**` 무변경). PR CI `db-schema` 잡에서 PostgreSQL 16으로 자동 검증 필요 | 정직 표기(미실행을 PASS로 간주하지 않음) |

---

## 3. V5-INT 신규 검증 테스트 상세 결과

### 3.1 정적 계약 게이트 (`tests/integration/v5-contract-gates.spec.ts`) — **6/6 PASS**

모든 게이트는 위반 발견 시 `파일 경로:줄 번호 [검색어: ...] 스니펫` 형식으로 실패 메시지를 출력한다.

| 수용 기준 | 검증 항목 및 실측치 | 결과 |
|---|---|---|
| **AC-I2 문구 게이트** | `apps/web/src`·`db/seeds/*.sql`·`in-memory-user.repository.ts`에 `선배\|후배\|전공 선배` **0건**; 홈 `page.tsx` H1에 `전공자에게 배우는 딱 필요한 시간` 존재 및 독립 `한 시간` **0건**; `SEARCH_SUGGESTION_KEYWORDS`·홈/검색 placeholder에 `파이썬` **0건** | **PASS** |
| **AC-I3 총액 게이트** | `apps/web/src`에 `시간당\|시급\|/시간\|1시간당` **0건**(허용: `매 시간 N회`/`매 시간`); `apps/api/src`·시드 런타임 코드(주석 제외) **0건**; `12500`/`12,500` 리터럴 **0건**; `docs/decisions/policies.md`에 폐기 표기 및 `POLICY_MIN_TOTAL_PRICE_KRW` 존재; 수업 카드·상세·요청서 `총` 표기 존재 | **PASS** |
| **AC-I4 디자인 게이트** | `apps/web/src` 전체 금지 hex 9종(`#D2F824`, `#1E5B45`, `#174837`, `#B45309`, `#E6F0EA`, `#FAFAF7`, `#F3F2EC`, `#E5E3DB`, `#14161A`) **0건**; `fontWeight`/`font-weight` 800·900 **0건**; `data-theme="brutal"` **0건**; `position: fixed` + `bottom: 72px` **0건**; `--electric-chartreuse` **0건**; `globals.css` Calm v5 토큰(`#FBF9F4`, `#F5F3EC`, `#D8EE6F`, `#566500`, `#121316`, `1240px`, `64px`, `9999px`) 및 `Pretendard Variable` 1순위 폰트 스택 확인 | **PASS** |
| **AC-I5 배지 게이트** | `SEASON_BADGE_TIER_META`(`onChainTierCode` 1~5) 이름 `["메이트","튜터","프로","펠로우","마스터"]`, 백분위 `["활동 중","상위 40%","상위 15%","상위 5%","상위 1%"]` 일치; 배지 영역(`season-badge-chip.tsx`, `tutors/[id]/page.tsx`, `badge-ledger/**`) 금속명 **0건**; `apps/web/src` 전체 Web3 7용어(`NFT\|SBT\|지갑\|가스\|토큰\|블록체인\|온체인`) **0건** | **PASS** |
| **AC-I6 안전망 게이트** | 무응답·마감 경과 시 `SafetyService.getCompletionStatus`가 `ops_queue` 이관 후 `booking.status === "confirmed"` 유지(`completeBooking`·`cancelBooking` 호출 **0건**); `POLICY_DEPOSIT_RATE_PERCENT` 20→35% env 변경 즉시 반영; `assertNoContactInfo` 동작 및 `negotiation.service.ts`·`classroom.service.ts` 적용 확인 | **PASS** |
| **AC-I7 스토리지 게이트** | `APP_ENV=production`/`staging` + `STORAGE_MODE=local` 부팅 거부; `r2` 필수 env 누락 거부; 20MB(`FILE_TOO_LARGE` 413)·200MB(`ROOM_STORAGE_QUOTA_EXCEEDED` 413)·비허용 확장자(`UNSUPPORTED_FILE_TYPE` 415)·매직바이트 불일치(`FILE_TYPE_MISMATCH` 415) 검증; `R2ObjectStorageAdapter` 스텁 검증 시 `globalThis.fetch` **0건** | **PASS** |

> **투명 비고 (AC-I3 정적 스캔 세부 확인)**:
> - `apps/api/src/modules/curriculum-ai/curriculum-draft.service.ts:167`에 비가격 rate-limit 내부 주석(`// 월 한도(20)·하드캡(30)·시간당 제한(5) 초과 시 ...`) 1줄이 남아 있다(런타임 문자열·응답에는 미노출, `apps/api/src/modules/**`는 V5-INT 수정 금지 경로이므로 그대로 유지하고 보고한다).
> - `apps/api/src/modules/recommendations/recommendations.service.ts:114`의 `과목/시간/생활권`은 시간 단가가 아닌 추천 필터 기준 구분 표기다.

### 3.2 완료 증명 PII 0 게이트 (`tests/integration/v5-pii-completion-anchor.spec.ts`) — **3/3 PASS**

- 허구 PII 15종(이름·이메일·학번·학과·전화번호·결제액 `85000`/`85,000원`·채팅 원문·후기 원문·지갑 주소 2종)을 `learnerId`·`tutorId`·`location`·`agreedPriceAmount`·완료확인 `note`에 주입 후 양측 `positive` 확인 실행:
  - DB 앵커 레코드(`storedAnchor`), `CompletionStatusView.anchor`, `anchor(bytes32)` ABI 디코딩 인자 직렬화 전체에서 허구 PII **0건**, EVM 지갑 주소 패턴(`0x[0-9a-fA-F]{40}`) **0건**, `globalThis.fetch` **0건**.
- Base 메인넷(`chainId: 8453`) 및 미지원 체인 ID(`1`) 즉시 거부, `Base Sepolia(84532)`만 허용 확인.
- `computePseudoId`·`buildCompletionLeaf` 결정론 및 `pepper` 변경 민감도 확인.

### 3.3 전 구간 통합 E2E (`apps/api/test/v5-integration.e2e-spec.ts`) — **1/1 PASS**

- `await app.listen(0, "127.0.0.1")` 및 `afterAll` `await app.close()` 적용, 외부 네트워크 호출(`fetch`) **0건**.
- 단일 연속 여정 검증:
  1. `GET /courses?q=자구` → 자료구조(`course-seed-cs-1`) 노출, 비관련 수업 미노출
  2. `GET /courses/:id` → `askingPrice`(총액) 확인
  3. `POST /learning-requests` → `totalBudgetAmount: 50000` 단일 필드 확인
  4. `POST /conversations/:id/messages` → 연락처 필터 `422 CONTACT_INFO_BLOCKED` 차단 후 정상 메시지 `201`
  5. 제안·양측 동의 → `POST /bookings` → 결제 전 학습방 `locked`(`roomId: null`) 확인 → `POST /bookings/:id/pay`(`confirmed`, `RCP-*`) → 학습방 자동 `active`(`rm_*` 난수 ID)
  6. 학습방 메시지·1단계 스레드 답글·`ack` 리액션·PDF 업로드(`local`)·자료함 검색(`q`·`uploaderRole`)·서명 다운로드 URL(`200 application/pdf`, `%PDF-1.7`)
  7. 시작 체크인(6자리 코드) → 최소 경과 미달 `409 CHECKIN_TOO_EARLY` → 50분 경과 후 종료 체크인 `201`
  8. 양측 `정상 진행했어요`(`positive`) → `both_positive` + `dry-run` `leafHash`(32바이트 hex, `txHash: null`, 네트워크 0)
  9. 명시 완료(`POST /bookings/:id/complete`) → 학습방 `archived` 전환, 쓰기 `409 ROOM_ARCHIVED`, 기존 파일 서명 다운로드 URL `200` 유지
  10. 32명 활성 시즌 스냅샷 + Base Sepolia(`84532`) 영수증 기록 후 `GET /tutors/:id/season-badges` → `tierName: "마스터"`, `percentileLabel: "상위 1%"`, `tierLabel: "마스터 · 상위 1%"`, 금속명·Web3 용어 **0건**.

### 3.4 보안 가드 E2E (`apps/api/test/v5-security-guards.e2e-spec.ts`) — **5/5 PASS**

| # | 검증 항목 | 결과 |
|---|---|---|
| 1 | 비참여자 방·체크인·메시지·자료함·기록 접근 전부 `403 FORBIDDEN`, 결제 전 첨부·메시지 `403 ROOM_LOCKED` | **PASS** |
| 2 | `archived`(완료) 쓰기 `409 ROOM_ARCHIVED`·다운로드 `200`, `frozen`(이의 제기 → `disputed`) 쓰기 `409 ROOM_FROZEN`·다운로드 `200` | **PASS** |
| 3 | `/admin/safety-queue` 및 `/admin/safety-queue/:id/resolve`: 학습자·튜터·`ops.finance` 전용 운영자 전부 `403 FORBIDDEN`, `ops.dispute_resolution` 보유 운영자 `200` | **PASS** |
| 4 | `PAYMENT_MODE=live` 예약·구독 결제 모두 `409 CONDITION_NOT_MET` (`TestEscrowPaymentGateway` 단독 바인딩), `AI_PROVIDER_MODE=disabled` 외부 호출 0 (`rule-based-template-v2`), `COMPLETION_ANCHOR_MODE=off` 기본(양측 positive 시에도 `leafHash: null`·DB 앵커 0건) | **PASS** |
| 5 | `APP_ENV=production` + `STORAGE_MODE=local` NestJS `AppModule` 부팅 즉시 거부 | **PASS** |

### 3.5 Playwright 신규 (`tests/e2e/v5-mobile-and-flows.spec.ts` + 기존 4종) — **14/14 PASS**

- `playwright.config.ts` `webServer.env`에 `STORAGE_MODE=local`, `COMPLETION_ANCHOR_MODE=off`, `PERSISTENCE_MODE=memory`, `PAYMENT_MODE=fake`, `AI_PROVIDER_MODE=disabled`, `SEASON_ANCHOR_MODE=off` 명시(기존 `E2E_WEB_PORT`/`E2E_API_PORT`/`E2E_REUSE_SERVER` 유지).
- **360×800 모바일 뷰포트 가로 오버플로 0 + 하단 고정 바 1겹(`bottom: 72px` 고정 바 0)** 검증 완료 라우트(9개 화면 전수):
  - `/` (홈 C안, H1 `전공자에게 배우는 딱 필요한 시간`, 금지 용어 0)
  - `/courses` (검색 목록)
  - `/courses/course-seed-cs-1` (수업 상세, `총 N원`, 하단 고정 바 0)
  - `/learning-requests/new` (학습 요청서, `총 지불 희망 금액`)
  - `/tutors/seed-tutor-0003` (튜터 프로필, `마스터 · 상위 1%`·`기록 검증됨`, 금속명·Web3 금지 용어 0)
  - `/bookings/[id]/checkout` (모의결제 체크아웃)
  - `/my-classes` → `/student/my-classes` (`예정된 수업` 탭 `학습방 가기` 링크)
  - `/rooms/[bookingId]` (`locked` 잠금 · `active` `#수업-채팅`/`#자료함`/`#수업-기록` 3탭·체크인 입력·원탭 `정상 진행했어요` · `archived` 읽기 전용 배너·composer 비활성·`같은 튜터로 재수강`)
  - `/admin/safety` (운영자 로그인 후 안전·분쟁 운영 대기열)

---

## 4. 확정 요구사항 6묶음 (`D-V51-1` ~ `D-V51-7`) 커버리지

| 묶음 | 핵심 요구사항 | 상태 | 증빙 |
|---|---|---|---|
| **D-V51-1** | Calm v5 디자인 토큰·Pretendard 1순위·1240/64/9999·금지 hex/800/brutal/하단고정바 0·360px 반응형 | **PASS** | `v5-contract-gates.spec.ts` (AC-I4), `v5-mobile-and-flows.spec.ts` (9화면 360px) |
| **D-V51-2** | 홈 C안 1단·H1 `전공자에게 배우는 딱 필요한 시간`·`선배/후배` 0·`파이썬` 하드코딩 0·IME/동의어/`score>=2`/`createdAt desc` | **PASS** | `v5-contract-gates.spec.ts` (AC-I2), `v5-search-quality.spec.ts`, `discovery-and-search.spec.ts` |
| **D-V51-3** | 무조건 총액 단위(`총 N원`, `총 지불 희망 금액`), 단가 표현 0(`매 시간 N회` 예외), 12,500원 폐기·`12500` 0 | **PASS** | `v5-contract-gates.spec.ts` (AC-I3), `v5-integration.e2e-spec.ts` |
| **D-V51-4** | 시즌 배지 5등급(`메이트·튜터·프로·펠로우·마스터`, `tierCode 1~5` 불변), 금속명 0, Web3 7용어 0, 신뢰지표 분리 | **PASS** | `v5-contract-gates.spec.ts` (AC-I5), `v5-badge-naming.spec.ts`, `tutor-profile-and-badge-ui.spec.ts`, `v5-mobile-and-flows.spec.ts` |
| **D-V51-5** | 체크인 6자리 코드·3겹 안전망(자동 완료/환불 0)·노쇼·일정 변경 양측 승인·연락처 필터·워시 가드·Base L2 하이브리드 완료 증명(PII 0) | **PASS** | `v5-trust-safety.e2e-spec.ts`, `v5-checkin-policy.spec.ts`, `v5-completion-anchor.spec.ts`, `v5-pii-completion-anchor.spec.ts`, `v5-integration.e2e-spec.ts`, `v5-security-guards.e2e-spec.ts`, `CompletionRegistry.t.sol` (10/10) |
| **D-V51-6** | 슬랙형 1:1 학습방(`locked`/`active`/`archived`/`frozen`)·3구획·`ObjectStoragePort`(Local+R2)·20MB/200MB·화이트리스트·매직바이트·서명 URL·production local 거부 | **PASS** | `v5-learning-room.e2e-spec.ts`, `v5-room-guards.spec.ts`, `v5-storage-adapter.spec.ts`, `v5-contract-gates.spec.ts` (AC-I7), `v5-mobile-and-flows.spec.ts` |
| **D-V51-7** | 미정 정책 파라미터 중앙 레지스트리(`getPolicyParams()`), `staging`/`production` 미설정 부팅 거부, 실키 커밋 0 | **PASS** | `v5-checkin-policy.spec.ts`, `v5-contract-gates.spec.ts` (AC-I6), `v5-security-guards.e2e-spec.ts` |

---

## 5. 미실행 · 미검증 · 위험 및 다음 액션

- **로컬 미실행**:
  1. `db-schema` (`pnpm db:migrate`×2 + `pnpm db:seed` + `pnpm test:pg`): 로컬 PostgreSQL(`DATABASE_URL`) 미기동. GitHub Actions PR CI의 `PostgreSQL 16 Migration, Seed & PG Tests` 잡에서 검증해야 한다.
  2. Cloudflare R2 실버킷 업로드/다운로드 및 Base Sepolia(`84532`) 실트랜잭션 브로드캐스트: 유료/외부 키 및 테스트넷 서명 금지 경계에 따라 사람 실행 전용으로 분리(`docs/qa/v5-1-release-checklist.md` 참조).
- **다음 액션 (3개 이내)**:
  1. 리포 소유자가 `docs/qa/v5-1-release-checklist.md` 순서대로 PR(#15/#16 → V5-0 → V5-A~F → V5-INT) CI 4/4(특히 `db-schema`) 확인 후 머지한다.
  2. 스테이징/파일럿 배포 전 Cloudflare R2 비공개 버킷 키 및 `POLICY_*` 확정값을 Secret Manager에 주입한다.
  3. Base Sepolia(`84532`)에 `CompletionRegistry.sol` 배포 후 dry-run/테스트넷 완료 앵커 검증을 수행한다.

# V4 최종 통합·보안·온체인 PII 0 검증 보고서 (`v4-final-verification-report.md`)

> 작성일: 2026-12-26 (KST) · 담당 트랙: **W3 (`w3-integration-verification`) → 후속 B (`T5-B`, `followup-b-qa-foundry-ci`) 현행화**  
> 기준선: `main @ 7ae22f5dbe76f7fdb19b24f2dd0ba7dbf3234741` (PR #1~#14 머지 완료, PR #15 오픈·CI 4/4 PASS, 후속 B `T5-B` 반영)  
> 실행 환경: Windows / Node `v26.15.0` (Node 22 호환 코드 준수, CI는 Node 22 고정) / pnpm `10.28.0` / Foundry `forge 1.7.1` (Solc `0.8.35`) / `typst` 미설치

---

## 1. 기준선(W0) → W1 → W2 → W3 → W4 → L5(T5-2·T5-3·후속 A/B) 통합 요약

| 단계 | PR | 브랜치 | 머지/헤드 커밋 | 상태 | 핵심 산출물 |
|---|---|---|---|---|---|
| **W0 (기준선)** | #1 | `v4/wave0-baseline-audit-and-ci` | `f766f90` | 머지 완료 | CI 게이트(`verify`·`db-schema`), 게이트 정의, PG 공용 스켈레톤(동결), 결정 등록부(D1~D9) |
| **W1** | #2 | `kwakyun/w1-contract-freeze` | `5831eca` | 머지 완료 | OpenAPI C-01~C-15 동결, 공용 포트 6종, 검색 정규화기, `DESIGN.md`, 경계 검사 G7(`check:boundaries`), `viem` 도입 |
| **W2-B** | #3 | `kwakyun/w2-b-domain-booking` | `15be756` | 머지 완료 | `/bookings` 404 수정, `totalBudgetAmount` 단일화(마이그레이션 `0008`), 모의결제 문구 정리 |
| **W2-C** | #4 | `kwakyun/w2-c-domain-search` | `0625f80` | 머지 완료 | 서버 `GET /courses?q=`(정규화·동의어·가중치), 필터 개편, 서울 지명 하드코딩 제거, 0건 CTA |
| **W2-A** | #5 | `kwakyun/w2-a-ui-design-system` | `a0446f8` | 머지 완료 | 에디토리얼 디자인 토큰 적용, 브루탈 테마·차트루즈 제거, 홈 히어로 재구성, MVP 문구 정리 |
| **W2-D** | #6 | `kwakyun/w2-d-core-persistence` | `1cade32` | 머지 완료 | 12개 모듈 16개 저장소 PostgreSQL 어댑터, 마이그레이션 `0007`, PG 동시성 통합 테스트 4종 |
| **W2-E** | #7 | `kwakyun/w2-e-port-ai-studio` | `f1a7c0f` | 머지 완료 | AI 프로바이더 포트(`disabled`/`stub`/`gemini`), 월 쿼터(20/2·하드캡 30/3), 커리큘럼 에이전트, 교재 PDF 파이프라인, 수요 인사이트, 마이그레이션 `0009` |
| **W2-F** | #8 | `kwakyun/w2-f-port-badge-ledger` | `c7f47f1` | 머지 완료 | 시즌 배지 정책 v1 + `policyHash`, 오프체인 스냅샷·어뷰징 가드·shadow(30명 임계), PII 0 머클 트리, Foundry `SeasonAnchor.sol`(Base Sepolia `84532`), `ops.badge_admin` API, 마이그레이션 `0010` |
| **W3** | #9 | `kwakyun/w3-integration-verification` | `8732523` | 머지 완료 | `contracts:generate` 79개 갱신, 전 구간 통합·보안·온체인 PII 0 E2E, 최종 검증 보고서·릴리스 체크리스트 |
| **W4-C** | #10 | `kwakyun/w4-c-ratio-policy-activation` | `f60d496` | 머지 완료 | `docs/operations/ratio-policy-activation-checklist.md`, `docs/policies/season-badge-policy-v2-ratio.md` (코드·플래그 무변경) |
| **W4-A** | #11 | `kwakyun/w4-a-pilot-demo-capture` | `ade8bd3` | 머지 완료 | `db/seeds/demo-pilot.sql`(완료 예약 2·후기 2로 `uq_reviews_booking_id` 준수), 캡처 5장 가이드, 50초 숏폼 콘티, 신청서 근거 체크리스트 |
| **W4-B** | #12 | `kwakyun/w4-b-sbt-claim-wallet` | `1bdc44b` | 머지 완료 | ERC-5192 `contracts/season-sbt/`(`SeasonSbt.sol` 13 pass), `Erc5192SbtIssuer`(B5 준수), `docs/architecture/embedded-wallet-claim.md`, `SeasonBadgeChip`·모달 UI·`tutors/[id]` 정리(웹 금지어 0건) |
| **T5-3 (옵션 C)** | #13 | `kwakyun/t5-3-playwright-browser-e2e` | `5e2a3b8` | 머지 완료 | `@playwright/test`, 크로스플랫폼 `playwright.config.ts`(포트/재사용 env 지원), V4 E2E 스펙 4종(10 passed), CI `Playwright Browser E2E` 잡 |
| **T5-2 (옵션 B)** | #14 | `kwakyun/t5-2-async-domain-services` | `7ae22f5` | 머지 완료 | 동기 도메인 서비스 11개 + 저장소 포트 12종 `async/await` 전환, `modules/**` `enqueuePgWrite` 0건, 비동기 `DomainEventBus.publish`, PG 16 실검증 통과 |
| **후속 A (`T5-A`)** | #15 | `kwakyun/followup-a-staging-packaging` | `e76f489` | **OPEN · 머지 대기** (CI Run `#51916680153` 4/4 PASS) | `.dockerignore`, `docker-compose.yml`, `apps/api/Dockerfile`, `apps/web/Dockerfile`, `.env.example` V4 현행화, `db:seed:demo`, `docs/operations/pilot-staging-compose.md`, CI `demo-pilot.sql` 2회 멱등 + Docker 실빌드 통과 |
| **후속 B (`T5-B`, 본 PR)** | (오픈 예정) | `kwakyun/followup-b-qa-foundry-ci` | — | 본 트랙 | QA·릴리스 문서·README 현행화 및 `.github/workflows/foundry.yml` 추가(Node 20 deprecation 경고 0건) |

---

## 2. 계약 최종 정합 결과 (V4F-W3-01 · `main @ 7ae22f5` 재검증)

- **`packages/contracts/openapi.yaml` 점검 결과**:
  - **구현(active) operation**: **79개** (W1 기준 69개 + W2-E 5개 + W2-F 5개 전부 active 유지)
    - W2-E active 5개: `GET /tutor/demand-insights`, `POST /tutor/courses/{id}/textbook-pdf`, `GET /tutor/courses/{id}/textbook-pdf/{exportId}`, `GET /tutor/courses/{id}/textbook-pdf/{exportId}/download`, `GET /tutor/ai-usage`
    - W2-F active 5개: `GET /seasons/current`, `GET /tutors/{id}/season-badges`, `POST /admin/seasons/{seasonId}/snapshot`, `GET /admin/seasons/{seasonId}/snapshot`, `POST /admin/seasons/{seasonId}/anchor`
  - **미구현(`x-status: planned`) operation**: **15개** (M3 11개·M5 3개·M6 1개 — 미구현 항목만 `planned` 유지)
  - **명세 총 operation**: **94개** (`Error.code` enum ↔ `apps/api/src/common/errors.ts` `HTTP_STATUS_BY_CODE` 1:1 일치, `AI_QUOTA_EXCEEDED: 429` 포함)
- **`pnpm contracts:check`**: 종료 코드 `0` (`구현 79개, 명세 94개(planned 포함) — 일치`).

---

## 3. 게이트 7종(G1~G7) · Foundry 2종 · Playwright · `db-schema` 최신 실측 결과

> 아래 G1~G7 및 Foundry 2종은 후속 B(`T5-B`) 워커가 `main @ 7ae22f5` 기준선 + 본 PR 변경분 위에서 **직접 실행한 실측 결과**다.

| 게이트 / 검증 | 실행 명령 | 종료 코드 | 테스트 수 / 결과 요약 | 소요 시간 | 비고 |
|---|---|---:|---|---:|---|
| **G1** | `pnpm contracts:check` | `0` | 구현 79개 · 명세 94개(planned 15 포함) 일치 | `1.05s` | — |
| **G2** | `pnpm typecheck` | `0` | 4개 프로젝트 타입 오류 0건 (`domain/time`, `ui`, `web`, `api`) | `11.03s` | — |
| **G3** | `pnpm lint` | `0` | ESLint error 0건 (기존 경고 2건: `layout.tsx` 폰트, `avatar.tsx` `<img>`) | `7.26s` | 신규 경고 0건 |
| **G4** | `pnpm build` | `0` | `domain/time`, `api`, `web` 빌드 성공 (`web` 36 라우트: Static 29 + Dynamic 7, 31 static pages, `/bookings` 포함) | `33.66s` | — |
| **G5** | `pnpm --filter @campus-major-tutoring/api test` | `0` | **10 files, 54 tests passed**, 0 failed, 0 skipped | `15.31s` (Vitest `6.90s`) | `v4-final-integration`(3) + `v4-security-guards`(6) 포함 |
| **G6** | `pnpm test:unit` | `0` | **11 files passed (128 tests)**, 0 failed; PG 테스트 4파일(4건)은 로컬 `DATABASE_URL` 미설정으로 명시적 건너뜀 | `6.95s` (Vitest `5.49s`) | W4-B `erc5192-sbt-issuer.spec.ts`(6) + `v4-pii-onchain`(2) 포함 |
| **G7** | `pnpm check:boundaries` | `0` | 검사 파일 **208개**, 위반 **0건** (규칙 B1~B6 전부 통과) | `1.04s` | `modules/**` `enqueuePgWrite` 0건 병행 확인 |
| **Foundry (`season-anchor`)** | `Push-Location contracts/season-anchor; forge test -vv; Pop-Location` | `0` | **1 suite, 12 tests passed**, 0 failed, 0 skipped (Fuzz 256 runs × 2 포함) | `2.52s` (테스트 `26.30ms`) | `forge 1.7.1`, Solc `0.8.35`; `.github/workflows/foundry.yml` 자동화 |
| **Foundry (`season-sbt`)** | `Push-Location contracts/season-sbt; forge test -vv; Pop-Location` | `0` | **1 suite, 13 tests passed**, 0 failed, 0 skipped (Fuzz 256 runs × 2 포함) | `2.41s` (테스트 `30.68ms`) | `forge 1.7.1`, Solc `0.8.35`; `.github/workflows/foundry.yml` 자동화 |
| **Playwright E2E (`browser-e2e`)** | `pnpm test:e2e` | **로컬 미실행 (CI PASS)** | 문서·CI 변경 트랙 및 호스트 `3000`/`4000` 점유 회피로 로컬 미실행. 기준선 `main @ 7ae22f5` CI Run `#51914294904` (`Playwright Browser E2E` **4 specs / 10 passed**) 및 PR #15 CI Run `#51916680153` PASS; 본 PR CI에서 자동 검증 | — | 앱 코드 변경 0건 |
| **G-PG1~3 (`db-schema`)** | `PERSISTENCE_MODE=postgres DATABASE_URL=... pnpm db:migrate && pnpm db:migrate && pnpm db:seed && pnpm test:pg` | **로컬 미실행 (CI PASS)** | 로컬 PostgreSQL(`DATABASE_URL`) 미기동으로 미실행. 기준선 `main @ 7ae22f5` CI Run `#51914294904` **3/3 PASS** (`verify`·`db-schema`·`browser-e2e`) 및 PR #15 CI Run `#51916680153` **4/4 PASS** (`demo-pilot.sql` 2회 멱등 + Docker 실빌드) 확인; 본 PR CI에서 자동 검증 | — | `db/migrations/**` 변경 없음 |

---

## 4. W3 · W4 · L5(T5-2 · T5-3 · 후속 A/B) 상세 검증 요약

### 4.1 W3 전 구간 통합 · 보안 · 온체인 PII 0 테스트 (PR #9, `8732523`)

#### 전 구간 통합 E2E (`apps/api/test/v4-final-integration.e2e-spec.ts`) — **3/3 PASS**
- 테스트 서버 바인딩: 모든 앱 인스턴스에서 `await app.listen(0, "127.0.0.1")` 및 `afterAll`/`finally`에서 `await app.close()` 적용 (Linux CI Node 22 `ECONNRESET` 방지).
- 외부 네트워크 호출: `globalThis.fetch` 스파이 **0건** 확인. 임시 PDF 저장소(`os.tmpdir()`) 및 `var/textbook-exports/` 잔여 파일 0건 정리.

| 시나리오 | 검증 경로 및 핵심 결과 | 결과 |
|---|---|---|
| **흐름 1 (탐색·예약·모의결제·후기)** | `GET /courses?q=자구` (동의어 확장 → `course-seed-cs-1` 자료구조 노출) → `GET /courses/:id` → `POST /learning-requests` (`totalBudgetAmount: 150000`) → 채팅·메시지·제안·동의 → `POST /bookings` → `POST /bookings/:id/pay` (모의결제, `RCP-*`, `authorized`) → `POST /bookings/:id/complete` (`captured`) → `POST /bookings/:id/reviews` & `GET /courses/:id/reviews` 노출 확인 | **PASS** |
| **흐름 2 (AI 스튜디오)** | 튜터 Pro 구독(`9,900원`, 모의결제) → `AI_PROVIDER_MODE=stub` 커리큘럼 초안(`generatorVersion === "llm-agent-v3"`, `label === "AI 초안"`) → 월 한도 20회 누적 후 21번째 요청 `429 AI_QUOTA_EXCEEDED` → 교재 생성 `POST /tutor/courses/:id/textbook-pdf` (`202`, `qc_passed`) → 상태 조회(`200`) → 비-`ready` 다운로드 `409 CONDITION_NOT_MET` + Mock `PdfRendererPort` 기준 `ready` 다운로드 `200 application/pdf` (`%PDF-`) 확인 | **PASS** |
| **흐름 3 (시즌 배지 원장)** | `ops.badge_admin` 운영자 로그인 → `GET /seasons/current` (`shadow`, `policyHash`) → `POST /admin/seasons/{seasonId}/snapshot` (`rehearsal: true` 강제, 30명 미만) → `SeasonMerkleAnchorAdapter({ mode: "dry-run" })` `commitSeason` calldata ABI 디코딩·영수증(네트워크 0) → 30명 미만 공개 `GET /tutors/:id/season-badges` `{ items: [] }` → 32명 활성 시즌 스냅샷·Base Sepolia(`84532`) 앵커 후 공개 배지(`SEASON_TOP_1`, `시즌 상위 1%`, `verified: true`) 노출 확인 | **PASS** |

#### 보안 가드 E2E (`apps/api/test/v4-security-guards.e2e-spec.ts`) — **6/6 PASS**

| # | 검증 항목 | 결과 |
|---|---|---|
| 1 | `PAYMENT_MODE=live`에서 `POST /bookings/:id/pay`·`POST /tutor/subscription/subscribe` 모두 `409 CONDITION_NOT_MET` 차단, `PAYMENT_GATEWAY`가 `TestEscrowPaymentGateway` 단독 바인딩(실승인 경로 0) | **PASS** |
| 2 | `APP_ENV=production` + `AUTH_TEST_BYPASS=true` 부팅(`SessionGuard` 초기화) 거부, `APP_ENV=production`에서 `dev-*` 세션 쿠키 4종 전부 `401 UNAUTHENTICATED` 거부(정식 서명 세션은 허용), `TestEscrowPaymentGateway` `409 CONDITION_NOT_MET` 차단 유지 | **PASS** |
| 3 | `AI_PROVIDER_MODE=disabled`(및 키 없는 `gemini`)에서 `globalThis.fetch` 호출 0건 + `rule-based-template-v2` 폴백, `SEASON_ANCHOR_MODE=off`에서 `anchor()` `DomainError` throw, Base Mainnet(`chainId: 8453`) 어댑터·env·HTTP API(`400 VALIDATION_ERROR`) 3중 거부 | **PASS** |
| 4 | `ops.badge_admin` 권한 없는 학습자·튜터·일반 운영자(`ops.course_review`·`dev-operator`)의 `POST/GET /admin/seasons/:id/snapshot`, `POST /admin/seasons/:id/anchor` 호출 전부 `403 FORBIDDEN` | **PASS** |
| 5 | V3 수수료 테이블(`1500/1300/1000/500 bps`) 불변 확인 및 `SEASON_TOP_1` 활성 배지 획득 튜터의 정산·신규 납부의무가 여전히 `standard 1500 bps`로 유지됨(시즌 배지 ↔ 수수료 감면 비연동) | **PASS** |
| 6 | `SEASON_BADGE_ACTIVATION_MIN_TUTORS (30)` 미만(29명) 공개 배지 0건(`items: []`), 30명 활성·앵커 후 공개 응답에 `walletAddress`/`tokenId`/`policyDocument`/`tutorPseudoId`/`merkleProof`·지갑 주소 패턴(`0x[0-9a-fA-F]{40}`)·금속 등급명 0건 | **PASS** |

#### 온체인 PII 0 검증 (`tests/integration/v4-pii-onchain.spec.ts`) — **2/2 PASS**
- 허구 PII 시드 17종(실명 유사 허구 이름 3, 이메일 2, 전화번호 2, 학번 2, 학과 2, 금액 2, 후기 원문 1, 수업 원문 1, 사용자 지갑 주소 2)을 주입한 35명 활성 시즌 스냅샷·머클 리프·proof·`AnchorPayload`·`commitSeason` calldata·dry-run 영수증 직렬화 전체에서 허구 PII 17종 **0건**, 컨트랙트 주소 제외 지갑 주소 패턴(`0x[0-9a-fA-F]{40}`) **0건**.
- `tutorPseudoId`: `^0x[0-9a-f]{64}$` 형식, `APP_ENV=production`에서 `SEASON_PSEUDO_PEPPER` 미설정 시 `DomainError("CONDITION_NOT_MET")` 즉시 차단.

### 4.2 W4-A/B/C · T5-2 · T5-3 · 후속 A(PR #15) · 후속 B(Foundry CI) 검증 요약

| 트랙 / PR | 핵심 검증 내용 | 검증 결과 |
|---|---|---|
| **W4-C (PR #10, `f60d496`)** | 30명 임계 충족 시 비율제 공개 활성화 절차(`docs/operations/ratio-policy-activation-checklist.md`) 및 정책 v2 초안(`docs/policies/season-badge-policy-v2-ratio.md`) 작성. 코드·플래그 무변경, 사전 공지 7일·이의신청 72시간·시즌 경계 전환 원칙 명시 | **PASS** (`main` 머지 완료) |
| **W4-A (PR #11, `ade8bd3`)** | 허구 파일럿 데모 시드(`db/seeds/demo-pilot.sql`, 완료 예약 2·후기 2로 `uq_reviews_booking_id` 준수), 캡처 5장 가이드(`docs/demo/demo-walkthrough.md`), 50초 숏폼 콘티(`docs/demo/shortform-30-60s-storyboard.md`), 신청서 근거 체크리스트(`docs/product/submission-evidence-checklist.md`) | **PASS** (`main` 머지 완료 · PR #15 CI에서 `demo-pilot.sql` 2회 멱등 실검증 PASS) |
| **W4-B (PR #12, `1bdc44b`)** | 2단계 ERC-5192 비양도 SBT 컨트랙트(`contracts/season-sbt/src/SeasonSbt.sol`, `forge test -vv` **13/13 PASS**, Base Mainnet `8453` 배포 거부 포함), `Erc5192SbtIssuer` (`erc5192-sbt-issuer.spec.ts` **6/6 PASS**, B5 경계 준수), 임베디드 지갑·ERC-4337 Paymaster 설계(`docs/architecture/embedded-wallet-claim.md`), `SeasonBadgeChip`·"왜 이 등급인지" 모달 UI·`tutors/[id]` 정리(웹 금지어 **0건**) | **PASS** (`main` 머지 완료 · 본 워커 재검증 PASS) |
| **T5-3 옵션 C (PR #13, `5e2a3b8`)** | `@playwright/test` 도입, 크로스플랫폼 `playwright.config.ts`(`E2E_WEB_PORT`/`E2E_API_PORT`/`E2E_REUSE_SERVER` 지원), V4 브라우저 E2E 스펙 4종(`auth-flow`, `discovery-and-search`, `booking-and-mock-checkout`, `tutor-profile-and-badge-ui` — 총 **10 passed**), `.github/workflows/ci.yml` `browser-e2e` 잡 추가 | **PASS** (`main @ 7ae22f5` CI Run `#51914294904` PASS) |
| **T5-2 옵션 B (PR #14, `7ae22f5`)** | 11개 도메인 서비스 및 12종 저장소 포트 전면 `async/await` 전환, `apps/api/src/modules/**` 내 동기 호환 큐 우회(`enqueuePgWrite`) **0건** 재확인, `DomainEventBus.publish` 비동기화, PostgreSQL 16 실검증 통과 | **PASS** (`main @ 7ae22f5` CI Run `#51914294904` 3/3 PASS · 본 워커 grep·G1~G7 재검증 PASS) |
| **후속 A (`T5-A`, PR #15, `e76f489`)** | `.dockerignore`, `docker-compose.yml`, `apps/api/Dockerfile`, `apps/web/Dockerfile`, `.env.example` V4 현행화, `db:seed:demo`, `docs/operations/pilot-staging-compose.md`. CI `staging-packaging` 잡에서 `demo-pilot.sql` 2회 멱등 + Docker 실빌드 검증 | **OPEN · 머지 대기** (CI Run `#51916680153` **4/4 PASS**) |
| **후속 B (`T5-B`, 본 PR)** | `.github/workflows/foundry.yml` 신설(`actions/checkout@v6` + 공식 `foundryup`, Node 20 deprecation 경고 **0건**, `contracts/season-anchor` 12 pass + `contracts/season-sbt` 13 pass 자동 검증), QA 검증 보고서·릴리스 체크리스트·`README.md` 현행화 | **본 PR** (로컬 G1~G7 + Foundry 25/25 PASS · CI 자동 검증 예정) |

---

## 5. AI② Typst PDF 연동 검증 결과 (V4F-W3-05)

- **상태**: **미실행 (로컬 `typst` 바이너리 미설치)** — `Get-Command typst -ErrorAction SilentlyContinue` 결과 없음.
- **정직한 구분**:
  - ❌ **실제 `typst compile` PDF 바이트(`%PDF-`, `pageCount > 0`, 한글 고아 글자 실물 점검)**: `typst` 미설치로 **미실행** (PASS로 표기하지 않음).
  - ✅ **코드 파이프라인 검증 범위**: `TypstPdfRenderer`의 `.typ` 소스 생성 및 `TextbookQcService` QC 게이트 통과(`status: "qc_passed"`, `failureReason: "TYPST_NOT_INSTALLED"`), 비-`ready` 다운로드 `409 CONDITION_NOT_MET`, Mock `PdfRendererPort`를 이용한 `ready` 상태 `200 application/pdf` (`%PDF-`) 다운로드 경로는 `v4-ai-studio.e2e-spec.ts` 및 `v4-final-integration.e2e-spec.ts`에서 통과.
- **사람이 실행할 설치·검증 명령**: `docs/qa/v4-release-checklist.md` §3 참조 (`typst 0.14.2` 설치 후 `typst --version` 및 `POST /tutor/courses/:id/textbook-pdf` 실컴파일 확인).

---

## 6. 보안 · 프라이버시 · 거버넌스 강제 체크리스트 (원본 프롬프트 Part 5.8)

| # | 체크리스트 항목 | 상태 | 증빙 (테스트 · 파일 · grep 결과) |
|---|---|---|---|
| 1 | PII 온체인 0건 테스트 통과 (`tests/integration/v4-pii-onchain.spec.ts`) | [x] PASS | `tests/integration/v4-pii-onchain.spec.ts` (2/2 PASS), `tests/integration/v4-badge-ledger.spec.ts` (4/4 PASS), `contracts/season-sbt/test/SeasonSbt.t.sol` (`test_ClaimSuccessLockedAndPiiZeroMetadata` PASS), `docs/security/onchain-data-classification.md` |
| 2 | `policyHash` 결정론·변경 감지 테스트 통과 | [x] PASS | `tests/integration/v4-badge-ledger.spec.ts`, `apps/api/test/v4-final-integration.e2e-spec.ts` (흐름 3) |
| 3 | `ops.badge_admin` 권한 분리 403 테스트 + 감사 로그 기록 | [x] PASS | `apps/api/test/v4-security-guards.e2e-spec.ts` (#4, 403), `apps/api/test/v4-badge-ledger.e2e-spec.ts` (감사 로그 `season_snapshot`/`season_anchor`) |
| 4 | `PAYMENT_MODE=live` 차단 / production dev-쿠키·`AUTH_TEST_BYPASS` 차단 테스트 | [x] PASS | `apps/api/test/v4-security-guards.e2e-spec.ts` (#1, #2), `apps/api/test/role-separation-and-business-flow.e2e-spec.ts` |
| 5 | 신분증·학생증 원본 수집 경로 0, 시드 허구성 | [x] PASS | `apps/api/src/modules/verifications/**` grep(`multer\|FileInterceptor`) **0건**, `evidenceKey` 자리표시자만 존재; `db/seeds/dev.sql`·`demo-pilot.sql` 허구 시드 확인 |
| 6 | 유료 API·클라우드 과금·메인넷 호출 0, AI 기본 `disabled`·외부 호출 0 | [x] PASS | `apps/api/test/v4-security-guards.e2e-spec.ts` (#3, `fetchSpy` 0회, `chainId: 8453` 거부), `SeasonAnchor.t.sol` & `SeasonSbt.t.sol` (`test_DeployScriptRevertsOnBaseMainnet` PASS), `pnpm check:boundaries` B5 위반 **0건** |
| 7 | `main` 직접 커밋·머지 0, 소유권 위반 0, 테스트 스킵·약화 0 | [x] PASS | PR #1~#14 전부 분기·리뷰 후 사람 머지, 후속 B `git diff --stat` 소유 경로 4파일 외 변경 **0건**, 기존 테스트 변경 **0건** |
| 8 | 게이트 7종(G1~G7) + Foundry 2종 + `db-schema` + `browser-e2e` 통과 | [x] PASS (로컬 G1~G7·Foundry) / CI 검증 (`db-schema`·`browser-e2e`) | 로컬 G1~G7 + Foundry(`season-anchor` 12 + `season-sbt` 13) 전부 exit `0`; `db-schema`·`browser-e2e`는 `main @ 7ae22f5` CI Run `#51914294904` 3/3 PASS 및 본 PR CI에서 재검증 |
| 9 | 문구·UX 금지어 grep 0 (금속 등급명·지갑/SBT 용어 기본 화면·보장 문구) | [x] PASS | 아래 금지어 grep 최신 실측 표 참조 (W4-B 배지 UI 반영 이후에도 웹 노출 **0건**) |
| 10 | 미실행·미검증 항목과 사유, 사람이 할 일이 검증 보고서·릴리스 체크리스트에 있음 | [x] PASS | 본 문서 §5·§8 및 `docs/qa/v4-release-checklist.md`에 명시 |

### 금지어 · 경계 grep 최신 실측 결과 (`main @ 7ae22f5` 기준 직접 재실행)

| 검사 대상 | 검색 패턴 | 검사 범위 | 실측 결과 |
|---|---|---|---|
| 시즌 배지 금속 등급명 | `브론즈\|실버\|골드\|다이아\|플래티넘` | `apps/api/src/modules/badge-ledger/**`, `docs/policies/season-badge-policy-v1.md` | **0건** |
| 기본 화면 지갑·SBT·머클·정책 해시 용어 | `지갑 주소\|가스비\|NFT\|SBT\|머클\|정책 해시\|walletAddress\|merkleRoot` | `apps/web/src/**` | **0건** |
| 합격·취업·자격 보장 / 과장 문구 | `합격 보장\|취업 보장\|자격 보장\|100% 합격\|1위\|전문가 추천` | `apps/web/src/**`, `apps/api/src/**` (`*.spec.ts` 제외) | 웹 **0건** / API **홍보 문구 0건** (AI QC 금칙어 차단 규칙 5줄만 존재: `textbook-pdf.service.ts:356`, `textbook-qc.service.ts:6,7,10`, `curriculum-draft.service.ts:227`) |
| 구 차트루즈/라임 형광 토큰 | `#d2f824\|#d8ee6f\|#566500` | `apps/web/src/**` | **0건** |
| 서울 지명 하드코딩 | `신촌\|홍대\|대학로` | `apps/web/src/**` | **0건** |
| 동기 PG 호환 큐 우회 잔존 | `enqueuePgWrite` | `apps/api/src/modules/**` | **0건** (PR #14 완료 재확인) |
| 신분증·파일 업로드 경로 | `multer\|FileInterceptor` | `apps/api/src/modules/verifications/**` | **0건** |

---

## 7. 고응집 · 저결합 5개 리뷰 체크리스트 (`docs/architecture/module-boundaries.md` §3)

| # | 항목 | 결과 | 근거 |
|---|---|---|---|
| 1 | **모듈 응집성** | **PASS** | `ai-studio`, `badge-ledger`(1단계 앵커 + W4-B `Erc5192SbtIssuer`) 등 도메인 코드가 각 모듈 내부에 격리되어 있으며 `apps/api/src/common/ports/**`는 공유 표준 포트 인터페이스만 유지 |
| 2 | **계약 기반 타입 호출** | **PASS** | `pnpm typecheck` 4개 프로젝트 오류 0건, PR #14 이후 11개 도메인 서비스·12종 저장소 포트가 순수 `async/await` 인터페이스로 통일됨 |
| 3 | **소유 경로(`owned_paths`) 준수** | **PASS** | W1~L5 전 트랙 교집합 0으로 충돌 없이 통합; 후속 B 변경 파일은 `.github/workflows/foundry.yml`, `docs/qa/v4-final-verification-report.md`, `docs/qa/v4-release-checklist.md`, `README.md` 4개뿐이며 `.github/workflows/ci.yml` 무변경 |
| 4 | **계약 사전 등록** | **PASS** | `pnpm contracts:check` 구현 79개 ↔ OpenAPI active 79개 1:1 일치, 공용 포트 시그니처 준수 |
| 5 | **테스트 경계 준수** | **PASS** | `pnpm check:boundaries` 검사 파일 **208개**, 위반 **0건** (B1~B6 전부 통과) |

---

## 8. 미실행 · 미검증 항목 및 사유

> 참고: 기존 W3 보고서에서 미실행이던 **Playwright 브라우저 E2E (`tests/e2e/**`)**는 **PR #13 (`5e2a3b8`, T5-3 옵션 C)**에서 4개 스펙(10 tests)과 CI `browser-e2e` 잡으로 구현·통과 완료되어 본 미실행 목록에서 제거했다. (본 문서·CI 트랙에서의 로컬 미실행 사유는 §3 참조.)

| 항목 | 상태 | 사유 | 다음 확인 방법 |
|---|---|---|---|
| **AI② Typst 실물 PDF 컴파일 (`typst compile`)** | 미실행 | 로컬 환경에 `typst` 바이너리 미설치 (`Get-Command typst` 없음) | 사람이 `typst 0.14.2` 설치 후 `docs/qa/v4-release-checklist.md` §3(`T5-1`) 명령 실행 (`%PDF-`, `pageCount > 0`, 한글 고아 글자 0 확인) |
| **로컬 PostgreSQL `db-schema` / Docker 데몬 실기동** | 로컬 미실행 (CI 검증됨) | 로컬 환경에 PostgreSQL 서버(`DATABASE_URL`) 및 Docker 데몬 미기동 (`test:unit`에서 PG 테스트 4파일 명시적 건너뜀) | `main @ 7ae22f5` CI Run `#51914294904` (`db-schema` PASS) 및 PR #15 CI Run `#51916680153` (`demo-pilot.sql` 2회 멱등 + Docker 실빌드 PASS) 확인; 본 PR CI에서 `db-schema` 재실행 |
| **Base Sepolia 실배포 및 온체인 앵커 트랜잭션 전송** | 미실행 (사람 실행 전용) | 에이전트의 비밀키 보유·faucet·트랜잭션 서명 전송 금지 원칙(D-C1·Part 5.5) | 사람이 `docs/operations/season-anchor-runbook.md` 및 `docs/qa/v4-release-checklist.md` §2(`T5-4`) 절차로 실행 (Base 메인넷 `8453` 절대 금지) |
| **실제 Gemini 유료 LLM API 호출 (`AI_PROVIDER_MODE=gemini`)** | 미실행 (사람 실행 전용) | 에이전트 유료 API 호출 및 키 발급 금지(D-C4·Part 5.5); 기본 `AI_PROVIDER_MODE=disabled` 및 `stub` 검증 | 사람이 `GEMINI_API_KEY`·`AI_PROVIDER_MODE=gemini` 설정 후 스테이징에서 1회 점검 |
| **실결제 (`PAYMENT_MODE=live`) 승인·웹훅** | 의도적 차단 (사람 결정 대기) | D1(사업자·통신판매업)·D2(PG 계약·분리정산)·D3(미정 정책값) 3대 게이트 미완료 (`docs/qa/v4-release-checklist.md` §6) | D1~D3 모두 완료 후 별도 실결제 PG 어댑터 구현·보안 검증 PR에서 해제 |
| **`.github/workflows/ci.yml`의 Node 20 액션(`@v4`) 업그레이드** | 의도적 보류 (충돌 방지) | PR #15(`followup-a-staging-packaging`)가 `.github/workflows/ci.yml`을 수정 중이므로 머지 충돌 방지를 위해 본 PR에서는 미변경. 신설 `.github/workflows/foundry.yml`은 `actions/checkout@v6` + `foundryup`으로 **Node 20 deprecation 경고 0건** 준수 | PR #15 머지 후 별도 정리 PR에서 `ci.yml`의 `@v4` 액션을 Node 24 네이티브 버전으로 일괄 업그레이드 |

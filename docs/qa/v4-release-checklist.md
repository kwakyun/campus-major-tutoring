# V4 파일럿 릴리스 체크리스트 (사람 실행 전용 · `v4-release-checklist.md`)

> 작성일: 2026-12-26 (KST) · 대상 기준선: **V4 W0~W4 + L5 (`T5-2` · `T5-3` · 후속 A/B)**  
> **원칙**: 비밀키·API 키·니모닉·`.env` 파일은 절대 Git에 커밋하지 않는다. 아래 미완료(`[ ]`) 항목은 에이전트가 실행하지 않았으며 리포 소유자(사람)가 직접 확인·실행한다.

---

## 1. PR 검토 및 머지

### 머지 완료 이력 (W0~W4 · `T5-2` · `T5-3`)

- [x] **PR #1 ~ #8** (W0 기준선 · W1 계약 동결 · W2-A~F 도메인/영속화/AI/배지): `main` 머지 완료 (`f766f90` ~ `c7f47f1`)
- [x] **PR #9 (`kwakyun/w3-integration-verification`, W3)**: `main` 머지 완료 (`8732523`) — `contracts:generate` 79개 갱신, 전 구간·보안·PII 0 E2E
- [x] **PR #10 (`kwakyun/w4-c-ratio-policy-activation`, W4-C)**: `main` 머지 완료 (`f60d496`) — 비율제 공개 활성 체크리스트 및 정책 v2 초안
- [x] **PR #11 (`kwakyun/w4-a-pilot-demo-capture`, W4-A)**: `main` 머지 완료 (`ade8bd3`) — `demo-pilot.sql`, 캡처 5장 가이드, 50초 숏폼 콘티, 신청서 근거 체크리스트
- [x] **PR #12 (`kwakyun/w4-b-sbt-claim-wallet`, W4-B)**: `main` 머지 완료 (`1bdc44b`) — ERC-5192 `SeasonSbt.sol`, `Erc5192SbtIssuer`, 임베디드 지갑 클레임 설계, 배지 UI
- [x] **PR #13 (`kwakyun/t5-3-playwright-browser-e2e`, `T5-3` 옵션 C)**: `main` 머지 완료 (`5e2a3b8`) — Playwright E2E 4종(10 passed) 및 CI `browser-e2e` 잡
- [x] **PR #14 (`kwakyun/t5-2-async-domain-services`, `T5-2` 옵션 B)**: `main` 머지 완료 (`7ae22f5`) — 11개 도메인 서비스·12종 저장소 포트 `async/await` 전환 완료

### 현재 머지 대기 PR (사람 검토·머지)

- [ ] **PR #15 (`kwakyun/followup-a-staging-packaging`, 후속 A `T5-A`)** 검토 및 머지:
  - GitHub Actions CI Run `#51916680153` **4/4 PASS** (`verify`, `db-schema`, `browser-e2e`, `staging-packaging` — `demo-pilot.sql` 2회 멱등 + Docker 실빌드) 확인 후 머지한다.
  ```bash
  gh pr checks 15
  gh pr merge 15 --merge
  ```
- [ ] **후속 B PR (`kwakyun/followup-b-qa-foundry-ci`, 본 트랙 `T5-B`)** 검토 및 머지:
  - GitHub Actions CI 4개 잡이 모두 **green**인지 확인한다:
    - `Contracts, Typecheck, Lint, Build & Tests` (`verify`, G1~G7)
    - `PostgreSQL 16 Migration, Seed & PG Tests` (`db-schema`, G-PG1~G-PG3)
    - `Playwright Browser E2E` (`browser-e2e`, 4 specs / 10 passed)
    - `Foundry Contract Tests (season-anchor & season-sbt)` (`foundry-test`, `.github/workflows/foundry.yml` — Node 20 deprecation 경고 0건 확인)
  - `git diff --stat`에 소유 경로 4개 파일(`.github/workflows/foundry.yml`, `docs/qa/v4-final-verification-report.md`, `docs/qa/v4-release-checklist.md`, `README.md`) 외 변경이 없는지 확인한 뒤 머지한다:
  ```bash
  gh pr checks <FOLLOWUP_B_PR_NUMBER>
  gh pr merge <FOLLOWUP_B_PR_NUMBER> --merge
  ```
- [ ] *(PR #15 머지 이후 별도 후속)* `.github/workflows/ci.yml`의 Node 20 기반 액션(`@v4`)을 Node 24 네이티브 버전으로 업그레이드하는 정리 PR을 진행한다(PR #15와의 머지 충돌 방지를 위해 후속 B에서는 미변경).

---

## 2. (`T5-4`) Foundry · Base Sepolia(`chainId: 84532`) 컨트랙트 배포 및 앵커 영수증 기록

> 상세 절차: [`docs/operations/season-anchor-runbook.md`](../operations/season-anchor-runbook.md) · [`docs/architecture/embedded-wallet-claim.md`](../architecture/embedded-wallet-claim.md)  
> **절대 금지**: Base 메인넷(`chainId: 8453`) 배포·민팅·트랜잭션 전송 (법률·보안 검토 및 2-of-3 Safe/Timelock 적용 전 테스트넷 전용).

- [ ] **Foundry 설치 및 2개 컨트랙트 패키지 테스트 재확인** (미설치 머신 기준):
  ```bash
  curl -L https://foundry.paradigm.xyz | bash
  foundryup
  (cd contracts/season-anchor && forge test -vv)
  (cd contracts/season-sbt && forge test -vv)
  ```
- [ ] **Base Sepolia Faucet에서 테스트 ETH 수령** (Coinbase CDP / Alchemy / QuickNode Faucet) 후 잔액 확인:
  ```bash
  export BASE_SEPOLIA_RPC_URL="https://sepolia.base.org"
  export SEASON_ADMIN_ADDRESS="0x<테스트넷_관리자_지갑_주소>"
  cast balance "$SEASON_ADMIN_ADDRESS" --rpc-url "$BASE_SEPOLIA_RPC_URL"
  ```
- [ ] **1단계 `SeasonAnchor.sol` 배포 (Base Sepolia `84532` 전용)**:
  ```bash
  export DEPLOYER_PRIVATE_KEY="0x<테스트넷_배포자_개인키>"
  cd contracts/season-anchor

  # 1) 드라이런 시뮬레이션
  forge script script/Deploy.s.sol:DeploySeasonAnchor --rpc-url "$BASE_SEPOLIA_RPC_URL"

  # 2) 실제 브로드캐스트
  forge script script/Deploy.s.sol:DeploySeasonAnchor --rpc-url "$BASE_SEPOLIA_RPC_URL" --broadcast
  ```
- [ ] *(선택 · 2단계 리허설 시)* **`SeasonSbt.sol` 배포 (Base Sepolia `84532` 전용)**:
  ```bash
  export SEASON_ANCHOR_ADDRESS="0x<배포된_SeasonAnchor_주소>"
  export REVOKER_ADMIN_ADDRESS="0x<테스트넷_회수_관리자_주소>"
  cd contracts/season-sbt

  forge script script/Deploy.s.sol:DeploySeasonSbt --rpc-url "$BASE_SEPOLIA_RPC_URL"
  forge script script/Deploy.s.sol:DeploySeasonSbt --rpc-url "$BASE_SEPOLIA_RPC_URL" --broadcast
  ```
- [ ] **시즌 스냅샷 계산 → `cast send`로 `commitSeason` 전송 → API에 `txHash` 기록**:
  ```bash
  export SEASON_ANCHOR_CONTRACT_ADDRESS="0x<배포된_SeasonAnchor_주소>"
  export SEASON_ADMIN_PRIVATE_KEY="0x<테스트넷_SEASON_ADMIN_개인키>"

  # 1) 운영자(ops.badge_admin) 스냅샷 생성 및 merkleRoot / policyHash / totalEligible 확인
  curl -X POST "https://<api-host>/admin/seasons/2027-S1/snapshot" \
    -H "Content-Type: application/json" \
    -H "Cookie: session=<ops_badge_admin_session>" \
    -d '{"rehearsal": false}'

  # 2) Base Sepolia 온체인 커밋 (2027-S1 -> 20271)
  cast send "$SEASON_ANCHOR_CONTRACT_ADDRESS" \
    "commitSeason(uint16,bytes32,bytes32,uint32)" \
    20271 "$MERKLE_ROOT" "$POLICY_HASH" "$TOTAL_ELIGIBLE" \
    --rpc-url "$BASE_SEPOLIA_RPC_URL" \
    --private-key "$SEASON_ADMIN_PRIVATE_KEY"

  # 3) 확정된 txHash를 API에 기록 (verified=true 전환)
  curl -X POST "https://<api-host>/admin/seasons/2027-S1/anchor" \
    -H "Content-Type: application/json" \
    -H "Cookie: session=<ops_badge_admin_session>" \
    -d '{"txHash": "0x<64자리_txHash>", "chainId": 84532}'
  ```
- [ ] Explorer 확인: `https://sepolia.basescan.org/tx/<txHash>`

---

## 3. (`T5-1`) Typst `0.14.2` 설치 · AI② PDF 실컴파일 점검 및 스테이징 시크릿 주입

- [ ] **Typst `0.14.2` 설치** (OS별 택1):
  ```powershell
  # Windows (winget 또는 cargo)
  winget install --id Typst.Typst --version 0.14.2
  # 또는: cargo install --locked typst-cli --version 0.14.2
  ```
  ```bash
  # macOS / Linux
  # GitHub Release(typst-v0.14.2) 바이너리 배치 또는:
  cargo install --locked typst-cli --version 0.14.2
  ```
- [ ] **버전 및 실컴파일 검증**:
  ```bash
  typst --version
  # 기대 출력: typst 0.14.2 (...)

  # API E2E 재실행으로 실제 typst compile -> status=ready -> %PDF- 다운로드 확인
  pnpm --filter @campus-major-tutoring/api test -- test/v4-final-integration.e2e-spec.ts
  ```
- [ ] 생성된 PDF 실물 점검:
  - 첫 5바이트가 `%PDF-`로 시작함
  - `pageCount > 0`
  - 대표 표본 페이지에서 한글 고아 글자·깨짐(`□`)·오버플로 0건 확인
  - 확인 후 로컬 임시 파일(`var/textbook-exports/`) 정리
- [ ] **스테이징 시크릿 생성 및 주입** (Git 커밋 금지, 배포 플랫폼 Secret Manager 또는 서버 세션 env 전용):
  - `SESSION_COOKIE_SECRET` (32바이트 이상 랜덤 hex)
  - `SEASON_PSEUDO_PEPPER` (32바이트 이상 랜덤 hex — `APP_ENV=production`에서 미설정 시 스냅샷 거부)
  - *(선택)* `GEMINI_API_KEY` (실제 Gemini 호출이 필요할 때만 사람 발급 키 주입; 기본 `AI_PROVIDER_MODE=disabled` 유지)

---

## 4. 환경변수 설정 및 스테이징 기동 (`T6-2`)

> `.env` 파일은 절대 커밋하지 않고 배포 플랫폼 Secret Manager 또는 서버 세션 환경변수로 주입한다.  
> PR #15 머지 후 컨테이너 기반 스테이징 기동 상세 절차는 `docs/operations/pilot-staging-compose.md`를 참고한다.

| 환경변수 | 기본값(안전) | 스테이징 / 파일럿 권장값 | 주의사항 |
|---|---|---|---|
| `APP_ENV` | `local` | `staging` 또는 `production` | `production` 시 `AUTH_TEST_BYPASS=true` 부팅 차단, `dev-*` 쿠키 거부 |
| `SESSION_COOKIE_SECRET` | 개발용 기본값 | 32바이트 이상 랜덤 시크릿 | 운영/스테이징 필수 교체 |
| `PERSISTENCE_MODE` | `memory` | `postgres` | PostgreSQL 16 마이그레이션(`0001`~`0010`) 적용 후 전환 |
| `DATABASE_URL` | 미설정 | `postgresql://user:pass@host:5432/db` | `pnpm db:migrate` 2회 멱등 확인 후 기동 |
| `PAYMENT_MODE` | `fake` | `fake` (유지) | **D1~D3 충족 전까지 `live` 설정 금지** (코드상 차단됨) |
| `AI_PROVIDER_MODE` | `disabled` | `disabled` (기본) 또는 `gemini` | 유료 Gemini 호출을 켤 때만 `gemini` 설정 (월 쿼터 초안 20·교재 2, 하드캡 30·3) |
| `GEMINI_API_KEY` | 미설정 | 사람 발급 키 (선택) | 키 미설정 시 `gemini` 모드여도 자동으로 `disabled`(폴백) 동작 |
| `SEASON_PSEUDO_PEPPER` | 테스트 전용 상수 | 32바이트 이상 랜덤 시크릿 | **`APP_ENV=production`에서 미설정 시 스냅샷 거부됨** (외부 유출 금지) |
| `SEASON_ANCHOR_MODE` | `off` | `off` 또는 `dry-run` (영수증 검증 시 `base-sepolia`) | 에이전트·서버 자동 서명 없음 |
| `SEASON_ANCHOR_CONTRACT_ADDRESS` | 미설정 | 배포된 Base Sepolia `SeasonAnchor` 주소 | `0x` + 40 hex |
| `SEASON_ANCHOR_RPC_URL` | 미설정 | `https://sepolia.base.org` (또는 테스트넷 RPC) | `base-sepolia` 모드에서 `verifyReceipt` 온체인 조회 시 사용 |
| `TEXTBOOK_STORAGE_DIR` | `var/textbook-exports` | 영구 볼륨 로컬 경로 | 주기적 정리 정책 수립 필요 |

```bash
# 1) PostgreSQL 16 마이그레이션 및 멱등성·PG 테스트 수동 검증 예시
export PERSISTENCE_MODE="postgres"
export DATABASE_URL="postgresql://<user>:<pass>@<host>:5432/<db>"
pnpm db:migrate
pnpm db:migrate   # 2차 실행 시 모든 파일 skip(멱등) 확인
pnpm db:seed      # 개발/데모 환경에서만 실행 (운영 DB 실행 금지)
pnpm test:pg

# 2) PR #15 머지 후 Docker Compose 비결제 스테이징 기동 및 파일럿 데모 시드 적재
#    (상세: docs/operations/pilot-staging-compose.md)
docker compose up -d --build
pnpm db:seed:demo # 허구 파일럿 데모 데이터 적재(운영 DB 실행 금지)
```

---

## 5. W4 완료 이력 및 남은 사람 실행 항목 (`T5-5` · `T6-1 ∥ T6-2` · `T7-1 ∥ T7-2 ∥ T7-3` · L8)

### W4 선택 트랙 완료 이력

- [x] **W4-A (`kwakyun/w4-a-pilot-demo-capture`, PR #11 · `ade8bd3`)**: `db/seeds/demo-pilot.sql`(완료 예약 2·후기 2로 `uq_reviews_booking_id` 준수), 캡처 5장 가이드(`docs/demo/demo-walkthrough.md`), 50초 숏폼 콘티(`docs/demo/shortform-30-60s-storyboard.md`), 신청서 근거 체크리스트(`docs/product/submission-evidence-checklist.md`).
- [x] **W4-B (`kwakyun/w4-b-sbt-claim-wallet`, PR #12 · `1bdc44b`)**: 2단계 ERC-5192 비양도 SBT(`contracts/season-sbt/src/SeasonSbt.sol`, 13 pass), `Erc5192SbtIssuer`(B5 준수), 임베디드 지갑 지연 생성·ERC-4337 Paymaster 설계(`docs/architecture/embedded-wallet-claim.md`), `SeasonBadgeChip`·"왜 이 등급인지" 모달 UI·`tutors/[id]` 정리(웹 금지어 0건).
- [x] **W4-C (`kwakyun/w4-c-ratio-policy-activation`, PR #10 · `f60d496`)**: 활동 튜터 30명 이상 도달 시 비율제 공개 활성화 운영 체크리스트(`docs/operations/ratio-policy-activation-checklist.md`) 및 정책 v2 초안(`docs/policies/season-badge-policy-v2-ratio.md`, 코드·플래그 무변경).

### 남은 사람 실행 항목 (L5 ~ L7)

- [ ] **`T5-5` (결정 등록부 미결 항목 및 신청서 빈칸 확정)**:
  - `docs/policies/pilot-decision-register.md`의 **D5**(첫 파일럿·시연 범위), **D6**(배포 인프라·비용), **D8**(재학 인증 심사 방식), **D9**(모두의 창업 3차 본 공고 문항·첨부 규격 대조) 최종 확정.
  - `docs/product/submission-evidence-checklist.md` 기준 도전신청서 빈칸(Q2 본인 경험, 인터뷰 2~3건, Q8 팀 구성·PCCP 등) 작성.
- [ ] **`T6-1 ∥ T6-2` (시연 증빙 제작·제출 ∥ 비결제 스테이징 오픈)**:
  - **`T6-1`**: `docs/demo/demo-walkthrough.md` 기준 시연 캡처 5장 촬영, `docs/demo/shortform-30-60s-storyboard.md` 기준 50초 숏폼 촬영·편집, 모두의 창업 3차 도전신청서 최종 제출.
  - **`T6-2`**: PR #15 머지 후 `PERSISTENCE_MODE=postgres`·`PAYMENT_MODE=fake`·시크릿 주입 상태로 비결제 스테이징/파일럿 오픈 (`docker compose up -d --build`, `docs/operations/pilot-staging-compose.md` 참고).
- [ ] **`T7-1 ∥ T7-2 ∥ T7-3` (비율제 활성 · 실결제 · 온체인 본가동 3대 운영 게이트)**:
  - **`T7-1` (비율제 공개 활성)**: 활동 튜터 30명 이상(`SEASON_BADGE_ACTIVATION_MIN_TUTORS = 30`) 달성 후 `docs/operations/ratio-policy-activation-checklist.md` 절차(사전 공지 7일 · 이의신청 72시간 · 정책 v2 해시 커밋 · 시즌 경계 전환) 실행.
  - **`T7-2` (실결제 `PAYMENT_MODE=live` 전환)**: 아래 §6의 **D1~D3 3대 게이트**가 모두 완료된 뒤에만 실 PG 어댑터·웹훅 구현 및 실결제 활성화 진행.
  - **`T7-3` (온체인 본가동 거버넌스·보안 게이트)**: **2-of-3 Gnosis Safe 멀티시그** 관리자 이관, **48시간 Timelock** 적용, **외부 스마트컨트랙트 보안 감사** 및 **법률·규제 검토**가 모두 완료되기 전까지 Base 메인넷(`chainId: 8453`) 배포·민팅·트랜잭션 전송 금지.

### L8 장기 트랙 선행 게이트

- [ ] **`T8-1` (실결제 어댑터 · 웹훅(`/webhooks/payments`) 및 `PAYMENT_MODE=live` 해제)**: 선행 게이트 — **D1(사업자·통신판매업) + D2(PG 계약·3.3% 분리정산) + D3(미정 정책값 `policy_versions`) 3대 게이트 완료 확인 전 절대 착수 금지** (`T7-2` 완료 후 착수).
- [ ] **`T8-2` (`SbtIssuerPort` 실연동(`badge-ledger.module.ts` DI 전환) · 임베디드 지갑/Paymaster 클레임 오픈)**: [`docs/architecture/embedded-wallet-claim.md`](../architecture/embedded-wallet-claim.md) 기준 — 선행 게이트 — **활동 튜터 ≥ 30명(`T7-1`) + 2-of-3 Safe·48h Timelock·외부 보안감사·법률 검토(`T7-3`) 완료 전 절대 착수 금지**.

---

## 6. 실결제(`PAYMENT_MODE=live`) 재개 차단 조건 (D1 ~ D3)

`docs/policies/pilot-decision-register.md`에 따라 아래 3개 게이트가 **모두** 완료되기 전까지 `PAYMENT_MODE=live`는 차단 상태를 유지한다:

- [ ] **D1 (사업자등록 · 통신판매업 신고)**: 모두의 창업 3차 이후 법인/개인 사업자등록 및 통신판매업 신고 완료.
- [ ] **D2 (실결제 PG 계약 · 정산 흐름 확정)**: 토스페이먼츠 등 PG 계약, 하위 사업자 분리정산 및 프리랜서 3.3% 원천징수 정산 흐름 확정, 실결제 `PaymentGatewayPort` 어댑터·웹훅(`/webhooks/payments`) 구현 및 보안 검증.
- [ ] **D3 (미정 정책값 확정)**: `docs/decisions/policies.md`의 "제안(미정)" 항목(보증금율, 취소 무료 기준 시간, 1:1 가격 하한, 수수료 원 미만 절사, 결제 대기 만료 시간, 후기 공개 시점)을 운영 정책으로 확정하고 `policy_versions` 테이블에 버전 등록.

---

## 7. 아키텍처 이관 완료 이력 — 동기 도메인 서비스 11개 `async/await` 전환 (`T5-2` 옵션 B)

- [x] **PR #14 (`kwakyun/t5-2-async-domain-services`, 머지 커밋 `7ae22f5`)에서 완료**:
  - 저장소 포트 **12종** 및 아래 **11개 도메인 서비스** 전체를 순수 `async/await` 비동기 호출로 전환 완료.
  - `apps/api/src/modules/**` 내 동기 호환 큐 우회(`enqueuePgWrite`) **0건** 확인.
  - `DomainEventBus.publish` 비동기(`Promise<void>`) 전환 및 PostgreSQL 16 CI 실검증 통과.

1. [x] `TutorProfileService`
2. [x] `VerificationsService`
3. [x] `CourseService`
4. [x] `AvailabilityService`
5. [x] `MatchingService`
6. [x] `NegotiationService`
7. [x] `BookingService`
8. [x] `BillingService`
9. [x] `ReviewsService`
10. [x] `SubscriptionService`
11. [x] `AdminService`

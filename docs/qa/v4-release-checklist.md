# V4 파일럿 릴리스 체크리스트 (사람 실행 전용 · `v4-release-checklist.md`)

> 작성일: 2026-12-26 (KST) · 대상 기준선: V4 W1~W3 통합본  
> **원칙**: 비밀키·API 키·니모닉·`.env` 파일은 절대 Git에 커밋하지 않는다. 아래 항목은 에이전트가 실행하지 않았으며 리포 소유자(사람)가 직접 확인·실행한다.

---

## 1. W3 PR 검토 및 머지

- [ ] W3 PR(`kwakyun/w3-integration-verification`)의 GitHub Actions CI 두 잡이 모두 **green**인지 확인한다:
  - `Contracts, Typecheck, Lint, Build & Tests` (G1~G7)
  - `PostgreSQL 16 Migration, Seed & PG Tests` (G-PG1 2회 멱등 · G-PG2 시드 · G-PG3 `test:pg`)
- [ ] `git diff --stat`에 W3 `owned_paths` 외부 변경이 없는지 확인한 뒤 GitHub UI 또는 `gh` CLI로 머지한다:
  ```bash
  gh pr checks <W3_PR_NUMBER>
  gh pr merge <W3_PR_NUMBER> --merge
  ```

---

## 2. Foundry · Base Sepolia(`chainId: 84532`) 컨트랙트 배포 및 앵커 영수증 기록

> 상세 절차: [`docs/operations/season-anchor-runbook.md`](../operations/season-anchor-runbook.md)  
> **절대 금지**: Base 메인넷(`chainId: 8453`) 배포·민팅·트랜잭션 전송 (법률·보안 검토 전 테스트넷 전용).

- [ ] **Foundry 설치 및 테스트 재확인** (미설치 머신 기준):
  ```bash
  curl -L https://foundry.paradigm.xyz | bash
  foundryup
  cd contracts/season-anchor && forge test -vv
  ```
- [ ] **Base Sepolia Faucet에서 테스트 ETH 수령** (Coinbase CDP / Alchemy / QuickNode Faucet) 후 잔액 확인:
  ```bash
  export BASE_SEPOLIA_RPC_URL="https://sepolia.base.org"
  export SEASON_ADMIN_ADDRESS="0x<테스트넷_관리자_지갑_주소>"
  cast balance "$SEASON_ADMIN_ADDRESS" --rpc-url "$BASE_SEPOLIA_RPC_URL"
  ```
- [ ] **`SeasonAnchor.sol` 배포 (Base Sepolia `84532` 전용)**:
  ```bash
  export DEPLOYER_PRIVATE_KEY="0x<테스트넷_배포자_개인키>"
  cd contracts/season-anchor

  # 1) 드라이런 시뮬레이션
  forge script script/Deploy.s.sol:DeploySeasonAnchor --rpc-url "$BASE_SEPOLIA_RPC_URL"

  # 2) 실제 브로드캐스트
  forge script script/Deploy.s.sol:DeploySeasonAnchor --rpc-url "$BASE_SEPOLIA_RPC_URL" --broadcast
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

## 3. Typst `0.14.2` 설치 및 AI② PDF 실컴파일 검증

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

---

## 4. 환경변수 설정 (로컬 / 스테이징 / 운영)

> `.env` 파일은 절대 커밋하지 않고 배포 플랫폼 Secret Manager 또는 서버 세션 환경변수로 주입한다.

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
# PostgreSQL 16 마이그레이션 및 멱등성·PG 테스트 수동 검증 예시
export PERSISTENCE_MODE="postgres"
export DATABASE_URL="postgresql://<user>:<pass>@<host>:5432/<db>"
pnpm db:migrate
pnpm db:migrate   # 2차 실행 시 모든 파일 skip(멱등) 확인
pnpm db:seed      # 데모/개발 환경에서만 실행 (운영 DB 실행 금지)
pnpm test:pg
```

---

## 5. W4 선택 트랙 실행 여부 결정

W3 머지 후 필요에 따라 아래 3개 선택 트랙을 독립 병렬로 진행할 수 있다:

- [ ] **W4-A (`w4-a-pilot-demo-capture`)**: 모두의 창업 3차 첨부용 허구 데모 시드(`db/seeds/demo-pilot.sql`), 시연 캡처 3~5장 체크리스트, 30~60초 숏폼 콘티, 신청서 근거 체크리스트.
- [ ] **W4-B (`w4-b-sbt-claim-wallet`)**: 2단계 ERC-5192 비양도 SBT(`contracts/season-sbt/`), `SbtIssuerPort` 구현, 임베디드 지갑 지연 생성·ERC-4337 Paymaster 설계 문서, 배지 칩·"왜 이 등급인지" 모달 UI(기본 화면 지갑·NFT·SBT·머클 용어 숨김).
- [ ] **W4-C (`w4-c-ratio-policy-activation`)**: 활동 튜터 30명 이상 도달 시 비율제 공개 활성화 절차 체크리스트(사전 공지 7일·이의신청 72시간·정책 v2 해시 커밋).

---

## 6. 실결제(`PAYMENT_MODE=live`) 재개 차단 조건 (D1 ~ D3)

`docs/policies/pilot-decision-register.md`에 따라 아래 3개 게이트가 **모두** 완료되기 전까지 `PAYMENT_MODE=live`는 차단 상태를 유지한다:

- [ ] **D1 (사업자등록 · 통신판매업 신고)**: 모두의 창업 3차 이후 법인/개인 사업자등록 및 통신판매업 신고 완료.
- [ ] **D2 (실결제 PG 계약 · 정산 흐름 확정)**: 토스페이먼츠 등 PG 계약, 하위 사업자 분리정산 및 프리랜서 3.3% 원천징수 정산 흐름 확정, 실결제 `PaymentGatewayPort` 어댑터·웹훅(`/webhooks/payments`) 구현 및 보안 검증.
- [ ] **D3 (미정 정책값 확정)**: `docs/decisions/policies.md`의 "제안(미정)" 항목(보증금율, 취소 무료 기준 시간, 1:1 가격 하한, 수수료 원 미만 절사, 결제 대기 만료 시간, 후기 공개 시점)을 운영 정책으로 확정하고 `policy_versions` 테이블에 버전 등록.

---

## 7. 향후 아키텍처 이관 항목 — 동기 서비스 11개 `async/await` 전환 (W2-D 후속)

W2-D에서 12개 모듈 16개 저장소의 PostgreSQL 어댑터(`pg-*.repository.ts`)를 도입할 때 기존 인메모리 동기 시그니처와 100% 호환을 유지하기 위해 아래 **11개 도메인 서비스**는 동기 인터페이스 상태로 남아 있다. 실트래픽 파일럿 확장 전 각 서비스 메서드와 컨트롤러를 순수 `async/await` 기반 비동기 포트 호출로 단계적 전환하는 별도 리팩터링 PR을 권장한다:

1. `TutorProfileService`
2. `VerificationsService`
3. `CourseService`
4. `AvailabilityService`
5. `MatchingService`
6. `NegotiationService`
7. `BookingService`
8. `BillingService`
9. `ReviewsService`
10. `SubscriptionService`
11. `AdminService`

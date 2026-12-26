# 전공한시간 V5.1 릴리스 체크리스트 (사람 실행 전용 · `v5-1-release-checklist.md`)

> 작성일: 2026-12-26 (KST) · 대상: V5.1 전체 통합본 (`V5-0` → `V5-A`~`V5-F` → `V5-INT`)  
> **절대 원칙**: 비밀키·R2 자격증명·니모닉·`COMPLETION_PSEUDO_PEPPER`·`.env` 파일은 절대 Git에 커밋하지 않는다. Base 메인넷(`chainId: 8453`) 배포·트랜잭션 전송 및 실결제(`PAYMENT_MODE=live`) 전환은 별도 보안·법률 승인 전까지 금지한다.

---

## 1. PR 머지 순서 및 CI 확인 (리포 소유자 실행)

병렬 6트랙(`V5-A`~`V5-F`)은 파일 소유권 교집합이 0건이므로 V5-0 머지 후 순서 무관하게 머지할 수 있다. 최종 통합 검증 PR(`V5-INT`)은 모든 Wave 2 PR이 머지된 뒤 마지막에 머지한다.

- [ ] **0단계 (선행)**: 스테이징 패키징 PR(#15 / #16 등 선행 PR) 상태 확인 및 머지
- [ ] **1단계 (Wave 1)**: `V5-0` (`kwakyun/v5-0-contract-freeze`) PR의 CI 4개 잡(`verify`, `db-schema`, `browser-e2e`, `contracts`) 전부 **green** 확인 후 머지
- [ ] **2단계 (Wave 2 — 순서 무관 6개)**:
  - [ ] `V5-A` (`kwakyun/v5-a-design-system-home`) — CI green 확인 후 머지
  - [ ] `V5-B` (`kwakyun/v5-b-discovery-search-copy`) — CI green 확인 후 머지
  - [ ] `V5-C` (`kwakyun/v5-c-trust-safety-checkin`) — CI green (`0011` 마이그레이션 2회 멱등 포함) 확인 후 머지
  - [ ] `V5-D` (`kwakyun/v5-d-learning-room-storage`) — CI green (`0012` 마이그레이션 2회 멱등 포함) 확인 후 머지
  - [ ] `V5-E` (`kwakyun/v5-e-season-badge-naming`) — CI green 확인 후 머지
  - [ ] `V5-F` (`kwakyun/v5-f-tutor-center-screens`) — CI green 확인 후 머지
- [ ] **3단계 (Wave 3 — 최종)**: `V5-INT` (`kwakyun/v5-int-integration-guards`) PR 생성·CI 4개 잡(특히 `db-schema` PostgreSQL 16 + `browser-e2e` 14개) 전부 **green** 확인 후 머지:
  ```bash
  gh pr checks <V5_INT_PR_NUMBER>
  gh pr merge <V5_INT_PR_NUMBER> --merge
  ```

---

## 2. Cloudflare R2 비공개 버킷 생성 및 env 주입

> 상세 아키텍처: [`docs/architecture/learning-room-and-storage.md`](../architecture/learning-room-and-storage.md)  
> **주의**: `APP_ENV=staging` 또는 `APP_ENV=production`에서 `STORAGE_MODE=local`이면 API 부팅이 즉시 거부된다.

- [ ] Cloudflare 대시보드 → **R2 Object Storage**에서 비공개 버킷 생성 (예: `cmt-learning-room-private`)
- [ ] **Public Access (`r2.dev` / Custom Public Domain) 비활성** 확인 (서명 URL 다운로드 전용)
- [ ] R2 API Token 발급 (**Object Read & Write** 최소 권한, 해당 버킷 단일 범위로 제한)
- [ ] 배포 플랫폼 Secret Manager에 아래 env 주입 (Git 커밋 금지):
  ```dotenv
  STORAGE_MODE=r2
  R2_ACCOUNT_ID=<cloudflare_account_id>
  R2_BUCKET=<private_bucket_name>
  R2_ACCESS_KEY_ID=<r2_access_key_id>
  R2_SECRET_ACCESS_KEY=<r2_secret_access_key>
  # 선택: 커스텀 엔드포인트가 필요할 때만 설정 (기본값 https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com)
  # R2_ENDPOINT=
  STORAGE_MAX_FILE_BYTES=20971520
  STORAGE_MAX_ROOM_BYTES=209715200
  STORAGE_SIGNED_URL_TTL_SECONDS=300
  ```
- [ ] 스테이징 기동 후 PDF 1건 업로드 → `GET /rooms/:roomId/files/:fileId/download-url` 서명 URL 발급·만료(300초) 및 비참여자 `403` 확인

---

## 3. Base Sepolia(`chainId: 84532`) 컨트랙트 3종 배포 및 앵커

> 상세 런북: [`docs/operations/completion-anchor-runbook.md`](../operations/completion-anchor-runbook.md), [`docs/operations/season-anchor-runbook.md`](../operations/season-anchor-runbook.md)  
> **절대 금지**: Base 메인넷(`chainId: 8453`) 배포·서명·트랜잭션 전송 (코드상 `8453` 거부 가드 유지).

- [ ] **Foundry 3종 테스트 재확인**:
  ```bash
  (cd contracts/completion-anchor && forge test -vv)
  (cd contracts/season-anchor && forge test -vv)
  (cd contracts/season-sbt && forge test -vv)
  ```
- [ ] **Base Sepolia 테스트 ETH 잔액 확인** (`https://sepolia.base.org`, `chainId: 84532`):
  ```bash
  export BASE_SEPOLIA_RPC_URL="https://sepolia.base.org"
  cast balance "$DEPLOYER_ADDRESS" --rpc-url "$BASE_SEPOLIA_RPC_URL"
  ```
- [ ] **① `CompletionRegistry.sol` 배포 (`contracts/completion-anchor/`)**:
  ```bash
  cd contracts/completion-anchor
  # 시뮬레이션 후 --broadcast로 실제 배포
  forge script script/Deploy.s.sol:DeployCompletionRegistry --rpc-url "$BASE_SEPOLIA_RPC_URL"
  forge script script/Deploy.s.sol:DeployCompletionRegistry --rpc-url "$BASE_SEPOLIA_RPC_URL" --broadcast
  ```
- [ ] **② `SeasonAnchor.sol` 배포 (`contracts/season-anchor/`)** 및 시즌 스냅샷 앵커 (`commitSeason`):
  ```bash
  cd contracts/season-anchor
  forge script script/Deploy.s.sol:DeploySeasonAnchor --rpc-url "$BASE_SEPOLIA_RPC_URL" --broadcast
  ```
- [ ] **③ `SeasonSbt.sol` 배포 (`contracts/season-sbt/`)** (선택: 시즌 배지 SBT 클레임 테스트넷 리허설 시):
  ```bash
  cd contracts/season-sbt
  forge script script/Deploy.s.sol:DeploySeasonSbt --rpc-url "$BASE_SEPOLIA_RPC_URL" --broadcast
  ```
- [ ] **완료 증명 env 주입** (실행 전까지 기본 `COMPLETION_ANCHOR_MODE=off` 유지):
  ```dotenv
  COMPLETION_ANCHOR_MODE=dry-run   # 테스트넷 앵커 준비 시 base-sepolia (off | dry-run | base-sepolia)
  COMPLETION_ANCHOR_CHAIN_ID=84532
  COMPLETION_ANCHOR_CONTRACT_ADDRESS=0x<배포된_CompletionRegistry_주소>
  COMPLETION_ANCHOR_RPC_URL=https://sepolia.base.org
  COMPLETION_PSEUDO_PEPPER=<32바이트_이상_랜덤_시크릿>
  CHECKIN_CODE_SECRET=<32바이트_이상_랜덤_시크릿>
  ```
- [ ] Base Sepolia Explorer(`https://sepolia.basescan.org/tx/<txHash>`)에서 `CompletionAnchored(bytes32 indexed leafHash, ...)` 이벤트에 **PII 0건** 확인

---

## 4. 정책 파라미터 확정값 env 입력 (`APP_ENV=staging` / `production`)

> 구현 위치: `apps/api/src/common/policy/policy-params.ts`  
> **부팅 실패 주의**: `APP_ENV=staging` 또는 `production`에서는 필수 제안 파라미터 중 하나라도 비어 있으면 서버가 의도적으로 부팅을 거부한다(미확정 제안값이 운영 상수로 굳는 사고 방지).

| env 이름 | 제안 기본값 (`local`/`test`) | 스테이징/운영 필수 여부 | 확정 입력값 (사람 기입) |
|---|---|:-:|---|
| `POLICY_CHECKIN_MIN_ELAPSED_MIN` | `45` (제안 45~50분) | 필수 | `[ ]` |
| `POLICY_CHECKIN_REMINDER_BEFORE_MIN` | `5` (시작 5분 전) | 필수 | `[ ]` |
| `POLICY_CHECKIN_REMINDER_AFTER_MIN` | `10` (시작 10분 후) | 필수 | `[ ]` |
| `POLICY_TUTOR_NOSHOW_GRACE_MIN` | `15` (15분 유예) | 필수 | `[ ]` |
| `POLICY_DEPOSIT_RATE_PERCENT` | `20` (보증금·노쇼 보상 20%) | 필수 | `[ ]` |
| `POLICY_POST_CONFIRM_WINDOW_HOURS` | `24` (사후 원탭 확인 24h) | 필수 | `[ ]` |
| `POLICY_DISPUTE_GRACE_HOURS` | `48` (정산 유예 24~48h) | 필수 | `[ ]` |
| `POLICY_CANCEL_FREE_HOURS_BEFORE` | `24` (무료 취소 24h 전) | 필수 | `[ ]` |
| `POLICY_REPEAT_PAIR_BOOKING_CAP_PER_SEASON` | `2` (시즌 동일 쌍 상한) | 필수 | `[ ]` |
| `POLICY_NOSHOW_STRIKE_LADDER` | `[{"strike":1,"action":"warning_public"},{"strike":2,"action":"restrict_and_demote"},{"strike":3,"action":"suspend"}]` | 필수 | `[ ]` |
| `POLICY_MIN_TOTAL_PRICE_KRW` | 미정 (`null`, 강제 없음) | 선택(미정 허용) | `[ ]` |
| `POLICY_ARCHIVE_RETENTION_MONTHS` | `6` (`staging`/`prod` 미설정 시 `null`/비활성) | 선택(미정 허용) | `[ ]` |

### 기존 안전 가드 env 유지 확인

- [ ] `PAYMENT_MODE=fake` 유지 (실결제 법무·PG 계약·정산 대사 충족 전 `live` 금지)
- [ ] `AI_PROVIDER_MODE=disabled` 기본 유지 (유료 Gemini 호출 시에만 `gemini` + `GEMINI_API_KEY` 주입)
- [ ] `SESSION_COOKIE_SECRET`, `SEASON_PSEUDO_PEPPER`, `COMPLETION_PSEUDO_PEPPER` 모두 32바이트 이상 고유 랜덤 시크릿으로 교체
- [ ] `AUTH_TEST_BYPASS` 미설정 확인 (`production`에서 `true` 시 부팅 거부)
- [ ] `PERSISTENCE_MODE=postgres` + `DATABASE_URL` 설정 후 `pnpm db:migrate` 2회 멱등 실행 (`0001`~`0012` 전부 적용)

---

## 5. 미결 결정 5개 (팀 최종 의사결정 필요)

| # | 미결 항목 | 현재 상태 (v5.1 코드 동작) | 결정 시 반영 위치 |
|---|---|---|---|
| **1** | **1회 수업 총액 가격 하한 (`POLICY_MIN_TOTAL_PRICE_KRW`)** | 시간당 12,500원 폐기 확정(D-V51-3). 총액 하한은 미정(`null`)이며 강제 차단 없음(요청서 1만 원 미만 안내만 표시). | 확정 시 `POLICY_MIN_TOTAL_PRICE_KRW` env 및 `docs/decisions/policies.md` 갱신 |
| **2** | **보증금율·학습자 노쇼 보상 비율 & 튜터 노쇼 제재 단계** | 제안값 `20%` · 1회 경고/2회 제한·배지 강등/3회 정지를 env 파라미터로 주입. 중복 몰수 금지 원칙만 고정. | 확정 시 `POLICY_DEPOSIT_RATE_PERCENT`, `POLICY_NOSHOW_STRIKE_LADDER` env 확정 |
| **3** | **체크인 최소 경과(45~50분)·정산 유예(24~48h)·사후 확인(24h) 수치 확정** | 제안 기본값(`45` / `48` / `24`)으로 `local`/`test` 동작, `staging`/`production`은 명시 env 필수. | 파일럿 운영 정책 확정 후 `POLICY_*` env 고정 |
| **4** | **완료 학습방 아카이브 보존 기간 (`POLICY_ARCHIVE_RETENTION_MONTHS`)** | 제안 6개월. `staging`/`production` 미설정 시 삭제·콜드 전환 동작 비활성(`null`). | 보존·파기(개인정보처리방침) 확정 후 env 및 배치 주기 결정 |
| **5** | **학습방 수식 렌더링 (KaTeX) 도입 여부** | 이번 V5.1 범위 밖(코드 블록·복사만 지원). 공학·수학 수업 수요 확인 후 후속 판단. | 파일럿 피드백 수집 후 별도 트랙으로 결정 |

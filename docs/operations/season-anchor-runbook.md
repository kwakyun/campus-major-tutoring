# 시즌 머클루트 온체인 앵커 운영 런북 (`season-anchor-runbook.md`)

> 대상 네트워크: **Base Sepolia 테스트넷 (`chainId = 84532`) 전용**  
> **절대 금지**: Base 메인넷(`chainId = 8453`) 배포·전송, AI 에이전트/CI의 자동 서명 전송, 개인키·니모닉·실제 `SEASON_PSEUDO_PEPPER`의 Git 커밋

---

## 1. 운영 원칙 및 역할 분리

- **API 권한 분리**: 스냅샷 계산(`POST /admin/seasons/{seasonId}/snapshot`)과 앵커 영수증 기록(`POST /admin/seasons/{seasonId}/anchor`)은 모두 `ops.badge_admin` 세부 권한을 보유한 운영자만 실행할 수 있으며, 모든 호출은 `badge_admin_audit_logs`에 기록된다.
- **수동 서명 원칙**: 서버 기본값은 `SEASON_ANCHOR_MODE=off`다. 실제 트랜잭션 서명 및 브로드캐스트는 반드시 **사람(지정 운영자)**이 로컬 또는 하드웨어 지갑/Safe에서 직접 실행하고, 확정된 `txHash`만 API에 기록한다.
- **PII 0 확인**: 커밋 대상은 `seasonId(uint16)`, `merkleRoot(bytes32)`, `policyHash(bytes32)`, `totalEligible(uint32)` 4개 값뿐이다.

---

## 2. 사전 준비 (사람 실행)

### 2.1 Foundry 설치 및 테스트 검증
```bash
# Foundry(forge, cast) 설치 (미설치 시)
curl -L https://foundry.paradigm.xyz | bash
foundryup

# 컨트랙트 로컬 테스트 실행
cd contracts/season-anchor
forge test -vv
```

### 2.2 Base Sepolia 테스트넷 ETH 확보 (Faucet)
- 배포 및 `commitSeason` 가스비 지불을 위해 Base Sepolia Faucet(예: Coinbase Developer Platform Base Sepolia Faucet 또는 Alchemy/QuickNode Faucet)에서 테스트 ETH를 배포자/관리자 지갑으로 수령한다.
- 잔액 확인:
```bash
cast balance "$SEASON_ADMIN_ADDRESS" --rpc-url "$BASE_SEPOLIA_RPC_URL"
```

### 2.3 환경변수 준비 (터미널 세션 전용, 파일 커밋 금지)
```bash
export BASE_SEPOLIA_RPC_URL="https://sepolia.base.org"
export DEPLOYER_PRIVATE_KEY="0x<사람이_보관한_테스트넷_전용_개인키>"
export SEASON_ADMIN_ADDRESS="0x<SEASON_ADMIN_권한을_부여할_지갑_또는_Safe_주소>"
```
> **주의**: `Deploy.s.sol`은 `block.chainid == 8453`(Base 메인넷) 또는 `84532` 이외의 체인에서 즉시 `revert`한다.

---

## 3. 컨트랙트 배포 (최초 1회, Base Sepolia)

```bash
cd contracts/season-anchor

# 1) 드라이런 시뮬레이션 (--broadcast 없이 검증)
forge script script/Deploy.s.sol:DeploySeasonAnchor \
  --rpc-url "$BASE_SEPOLIA_RPC_URL"

# 2) 실제 Base Sepolia 배포
forge script script/Deploy.s.sol:DeploySeasonAnchor \
  --rpc-url "$BASE_SEPOLIA_RPC_URL" \
  --broadcast
```

배포 완료 후 출력된 컨트랙트 주소를 서버 환경변수 `SEASON_ANCHOR_CONTRACT_ADDRESS`에 등록한다.
```bash
export SEASON_ANCHOR_CONTRACT_ADDRESS="0x<배포된_SeasonAnchor_주소>"
```

---

## 4. 시즌 스냅샷 생성 및 수동 검토

1. `ops.badge_admin` 권한을 가진 운영자 세션으로 스냅샷을 계산한다.
   ```bash
   curl -X POST "https://<api-host>/api/admin/seasons/2027-S1/snapshot" \
     -H "Content-Type: application/json" \
     -H "Cookie: session=<ops_badge_admin_session>" \
     -d '{"rehearsal": false}'
   ```
2. 응답의 `activityTutorCount`, `totalEligible`, `heldCount`, `merkleRoot`, `policyHash`, `rehearsal` 값을 확인한다.
   - `activityTutorCount < 30`이면 자동으로 `rehearsal: true`(shadow 모드)가 되며 공개 배지는 노출되지 않는다.
   - `heldCount > 0`인 경우 보류 사유(`ACTIVITY_SPIKE`, `MULTI_ACCOUNT_SIGNAL`)와 `SEASON_TOP_1`/`SEASON_TOP_5` 상위 후보 수동 검토를 완료한다.

---

## 5. 온체인 커밋 (`cast send`) 및 영수증 기록

### 5.1 `commitSeason` 트랜잭션 전송
온체인 `seasonId`는 `YYYY-S1 → YYYY1`, `YYYY-S2 → YYYY2`, `YYYY-W → YYYY0` 규칙을 따른다(예: `2027-S1` → `20271`).

```bash
cast send "$SEASON_ANCHOR_CONTRACT_ADDRESS" \
  "commitSeason(uint16,bytes32,bytes32,uint32)" \
  20271 \
  "$MERKLE_ROOT" \
  "$POLICY_HASH" \
  "$TOTAL_ELIGIBLE" \
  --rpc-url "$BASE_SEPOLIA_RPC_URL" \
  --private-key "$SEASON_ADMIN_PRIVATE_KEY"
```

### 5.2 온체인 상태 교차 확인
```bash
cast call "$SEASON_ANCHOR_CONTRACT_ADDRESS" \
  "anchored(uint16)(bytes32,bytes32,uint32,uint64)" \
  20271 \
  --rpc-url "$BASE_SEPOLIA_RPC_URL"
```

Explorer 확인 링크:
- `https://sepolia.basescan.org/tx/<txHash>`
- `https://sepolia.basescan.org/address/<SEASON_ANCHOR_CONTRACT_ADDRESS>`

### 5.3 API에 앵커 영수증 기록
확정된 `txHash`를 운영자 API로 기록하면 스냅샷 상태가 `anchored`로 전환되고 공개 배지의 `verified`가 `true`가 된다.

```bash
curl -X POST "https://<api-host>/api/admin/seasons/2027-S1/anchor" \
  -H "Content-Type: application/json" \
  -H "Cookie: session=<ops_badge_admin_session>" \
  -d '{
    "txHash": "0x<64자리_트랜잭션_해시>",
    "chainId": 84532
  }'
```

- `chainId: 8453`을 전송하면 API와 어댑터 양쪽에서 즉시 `400 VALIDATION_ERROR`로 거부한다.
- 이미 앵커된 시즌에 재요청하면 `409 CONDITION_NOT_MET`으로 거부한다.

---

## 6. 긴급 중지 (`pause` / `unpause`)

이상 징후 발견 시 `SEASON_ADMIN_ROLE` 보유자가 즉시 커밋을 중지할 수 있다.
```bash
# 중지
cast send "$SEASON_ANCHOR_CONTRACT_ADDRESS" "pause()" \
  --rpc-url "$BASE_SEPOLIA_RPC_URL" \
  --private-key "$SEASON_ADMIN_PRIVATE_KEY"

# 해제
cast send "$SEASON_ANCHOR_CONTRACT_ADDRESS" "unpause()" \
  --rpc-url "$BASE_SEPOLIA_RPC_URL" \
  --private-key "$SEASON_ADMIN_PRIVATE_KEY"
```
> 참고: `pause()`는 신규 `commitSeason`만 차단하며, 이미 커밋된 시즌의 `anchored()`·`verifyProof()` 읽기는 항상 정상 동작한다.

---

## 7. 정식 운영(Production) 전환 로드맵

Base Sepolia 파일럿 검증 완료 후 정식 운영 전환 시 아래 거버넌스 요건을 충족해야 한다.

1. **2-of-3 Safe 멀티시그 전환**: 단일 EOA 대신 **2-of-3 Gnosis Safe 멀티시그**에 `DEFAULT_ADMIN_ROLE`과 `SEASON_ADMIN_ROLE`을 이관하고 초기 배포자 키의 권한을 `revokeRole`로 회수한다.
2. **48시간 Timelock 적용**: `SEASON_ADMIN_ROLE` 변경 및 정책 버전 갱신은 **48h Timelock** 대기 기간을 거쳐 실행되도록 구성한다.
3. **법률·보안 사전 검토**: 정식 네트워크 전환 및 향후 W4-B(ERC-5192 비양도 SBT) 연동 전 외부 스마트 컨트랙트 감사와 법률 검토를 완료한다.
4. **모니터링**: `SeasonAnchored`, `Paused`, `RoleGranted`, `RoleRevoked` 이벤트 알림을 운영 모니터링 채널에 연동한다.

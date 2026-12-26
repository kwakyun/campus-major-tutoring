# Base L2 하이브리드 수업 완료 증명 운영 런북 (`completion-anchor-runbook.md`)

> 대상 네트워크: **Base Sepolia 테스트넷 (`chainId = 84532`) 전용**  
> **절대 금지**: Base 메인넷(`chainId = 8453`) 배포·전송, AI 에이전트/CI의 자동 서명 전송, 개인키·니모닉·실제 `COMPLETION_PSEUDO_PEPPER`의 Git 커밋

---

## 1. 아키텍처 및 프라이버시 원칙 (PII 0건)

- 평상시 체크인·완료 확인은 오프체인 DB에서 원탭으로 처리한다.
- **양측 모두 `positive`(정상 진행했어요)를 제출한 시점에만** 아래 수식으로 `leafHash`를 생성한다.
  - `pseudoId = keccak256(utf8("cmt-pseudo-v1|" + pepper + "|" + userId))`
  - `leafHash = keccak256(utf8("cmt-completion-v1|" + bookingId + "|" + decidedAtIso + "|" + learnerPseudoId + "|" + tutorPseudoId))`
- 실명·학번·학과·연락처·채팅·결제액·후기 원문은 **절대** leaf·calldata·온체인 이벤트·앵커 테이블에 포함하지 않는다.
- 서버 모드 (`COMPLETION_ANCHOR_MODE`):
  - `off` (기본값): 앵커 미실행, 네트워크 호출 0.
  - `dry-run`: `anchor(bytes32)` calldata만 생성해 DB(`safety_completion_anchors`)에 기록, `txHash = null`, 네트워크 호출 0.
  - `base-sepolia`: `chainId = 84532` 전용. 서버는 calldata만 준비하며, 실제 트랜잭션 서명·전송은 반드시 사람이 아래 절차로 수행한다.

---

## 2. 컨트랙트 로컬 테스트 (Foundry)

```bash
cd contracts/completion-anchor
forge test -vv
```

확인 항목:
- `CompletionRegistry.anchor(bytes32)` 성공 및 `CompletionAnchored` 이벤트 발행
- 비인가 주소 호출 `Unauthorized` revert
- `bytes32(0)` 및 중복 `leafHash` revert
- `pause()` / `unpause()` 및 `grantRole()` / `revokeRole()`
- ETH 수신 거부 (`receive`/`fallback` 없음)
- `DeployCompletionRegistry`의 Base 메인넷(`8453`) 및 미지원 체인 즉시 revert

---

## 3. Base Sepolia 배포 (사람 실행, 최초 1회)

### 3.1 환경변수 설정 (터미널 세션 전용, 커밋 금지)
```bash
export BASE_SEPOLIA_RPC_URL="https://sepolia.base.org"
export DEPLOYER_PRIVATE_KEY="0x<사람이_보관한_테스트넷_전용_개인키>"
export COMPLETION_ANCHOR_ADMIN_ADDRESS="0x<ANCHOR_OPERATOR_권한_지갑_또는_Safe>"
```

### 3.2 드라이런 및 배포
```bash
cd contracts/completion-anchor

# 1) 시뮬레이션 (--broadcast 없음)
forge script script/Deploy.s.sol:DeployCompletionRegistry \
  --rpc-url "$BASE_SEPOLIA_RPC_URL"

# 2) Base Sepolia 배포
forge script script/Deploy.s.sol:DeployCompletionRegistry \
  --rpc-url "$BASE_SEPOLIA_RPC_URL" \
  --broadcast
```

배포된 컨트랙트 주소를 서버 환경변수 `COMPLETION_ANCHOR_CONTRACT_ADDRESS`에 등록한다.

---

## 4. 완료 증명 앵커 전송 및 검증 (사람 실행)

### 4.1 서버 환경변수 확인
```bash
COMPLETION_ANCHOR_MODE=base-sepolia
COMPLETION_ANCHOR_CHAIN_ID=84532
COMPLETION_ANCHOR_CONTRACT_ADDRESS=0x<배포된_CompletionRegistry_주소>
COMPLETION_ANCHOR_RPC_URL=https://sepolia.base.org
COMPLETION_PSEUDO_PEPPER=<운영_전용_고엔트로피_시크릿>
```

### 4.2 `cast send`로 수동 앵커 전송
```bash
cast send "$COMPLETION_ANCHOR_CONTRACT_ADDRESS" \
  "anchor(bytes32)" \
  "$LEAF_HASH" \
  --rpc-url "$BASE_SEPOLIA_RPC_URL" \
  --private-key "$ANCHOR_OPERATOR_PRIVATE_KEY"
```

### 4.3 온체인 검증 (`cast call`)
```bash
cast call "$COMPLETION_ANCHOR_CONTRACT_ADDRESS" \
  "isAnchored(bytes32)(bool)" \
  "$LEAF_HASH" \
  --rpc-url "$BASE_SEPOLIA_RPC_URL"

cast call "$COMPLETION_ANCHOR_CONTRACT_ADDRESS" \
  "anchoredAt(bytes32)(uint64)" \
  "$LEAF_HASH" \
  --rpc-url "$BASE_SEPOLIA_RPC_URL"
```

Base Sepolia Explorer:
- `https://sepolia.basescan.org/address/<COMPLETION_ANCHOR_CONTRACT_ADDRESS>`
- `https://sepolia.basescan.org/tx/<TX_HASH>`

---

## 5. 긴급 대응 (Pause)

이상 징후 발생 시 `ANCHOR_OPERATOR_ROLE` 보유자가 즉시 일시 중지한다.

```bash
cast send "$COMPLETION_ANCHOR_CONTRACT_ADDRESS" \
  "pause()" \
  --rpc-url "$BASE_SEPOLIA_RPC_URL" \
  --private-key "$ANCHOR_OPERATOR_PRIVATE_KEY"
```

정상화 후 `unpause()`로 복구한다.

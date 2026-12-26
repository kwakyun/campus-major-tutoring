# 지갑 없는 시즌 배지 클레임 · 임베디드 지갑 지연 생성 · Paymaster 설계

> 상태: **V4 최종 W4-B 설계 문서 (2026-12-26)**  
> 적용 범위: **로컬 Anvil(`chainId: 31337`) · Base Sepolia(`chainId: 84532`) 테스트넷 전용**  
> 금지 범위: Base 메인넷(`chainId: 8453`) 배포·민팅, 실제 지갑 키·니모닉 커밋, 유료 Paymaster 가입

---

## 1. 설계 목표 및 원칙 (D-C3 준수)

전공한시간의 시즌 배지는 교육자의 학기별 활동 기록을 투명하게 검증하기 위한 장치이며, 일반 학습자·교육자가 블록체인 개념을 몰라도 자연스럽게 이용할 수 있어야 한다.

1. **지갑 없는 가입(Walletless Onboarding)**: 회원 가입, 수업 개설, 예약, 결제, 프로필 조회 전 과정에서 지갑 연결이나 시드 구문 생성을 요구하지 않는다.
2. **클레임 시점 지연 생성(Lazy Embedded Wallet Creation)**: 활동 튜터 30명 이상으로 시즌이 활성화되고 온체인 앵커가 완료된 뒤, 교육자가 **"내 시즌 활동 기록을 영구 보관하기"**를 명시적으로 선택한 시점에만 임베디드 스마트 지갑을 지연 생성한다.
3. **가스 대납(Sponsored Claim)**: 교육자가 테스트넷 ETH를 별도로 구매·전송하지 않도록 ERC-4337 Paymaster로 `SeasonSbt.claim` 호출 가스비만 제한적으로 대납한다.
4. **PII 0 경계**: 온체인에는 `seasonId`, `tutorPseudoId(keccak256)`, `tierCode(1..5)`, `policyHash`, `revoked`만 기록하며, 실명·이메일·학번·연락처·내부 `tutorId`·결제 금액·후기 텍스트는 절대 올리지 않는다.
5. **기본 화면 용어 숨김(D-C3)**: 기본 웹 화면에는 Web3 전문 용어를 노출하지 않고, 한국어 활동 기록 중심 표현만 사용한다.

---

## 2. 임베디드 지갑 방식 비교 및 권장안

| 항목 | Passkey 기반 Smart Wallet (WebAuthn P-256) | Base Account SDK (Coinbase Smart Wallet) | 커스텀 ERC-4337 Smart Wallet (Privy/Turnkey 등) |
|---|---|---|---|
| **사용자 UX** | 기기 생체인증(FaceID/지문) 1회로 생성·서명 | 팝업/패스키 1회로 생성, Base 생태계 네이티브 지원 | 이메일/소셜 세션 기반 자동 생성(벤더 의존) |
| **시드 구문 노출** | 없음 (기기 키체인 동기화) | 없음 (Passkey 기반 복구 지원) | 없음 (MPC/TEE 위탁) |
| **ERC-4337 / Paymaster 호환** | RIP-7212(Base 지원) + EntryPoint v0.7 호환 | Base Paymaster / ERC-7677 표준 기본 지원 | 번들러/Paymaster 어댑터 별도 구성 필요 |
| **벤더 락인·비용** | 낮음 (오픈 표준, 직접 운영 부담 있음) | 낮음~중간 (Base Sepolia 무료 테스트 지원) | 높음 (유료 SaaS 과금·키 수탁 심사 필요) |
| **지연 생성 적합성** | 높음 (최초 클레임 클릭 시 Counterfactual 주소 배포) | **매우 높음** (최초 UserOperation 시 InitCode로 자동 배포) | 높음 |

### 권장안: **Base Account SDK + Passkey 기반 ERC-4337 Smart Wallet (지연 배포)**

- **1차 테스트넷(Base Sepolia / Anvil)**: Passkey(WebAuthn) 서명 + ERC-4337 Counterfactual Smart Wallet을 사용한다. 교육자가 클레임 버튼을 누르기 전까지 온체인 계정을 배포하지 않으며, 첫 클레임 `UserOperation`의 `initCode`에 계정 생성과 `SeasonSbt.claim`을 단일 트랜잭션으로 묶는다.
- **서버 어댑터 경계**: `apps/api/src/modules/badge-ledger/sbt/erc5192-sbt-issuer.adapter.ts`는 `SbtIssuerPort`를 구현하되 기본 모드를 `SEASON_SBT_MODE=off`로 고정한다. `anvil(31337)` / `base-sepolia(84532)` 활성화 시에도 모듈 경계(B5) 준수를 위해 내부에서 직접 HTTP 호출을 하지 않고, 상위 구성층에서 주입된 `SbtClaimTransport` 콜백을 통해 번들러/Paymaster와 통신한다.

---

## 3. ERC-4337 Paymaster 가스 대납 및 스폰서 악용 방지

Paymaster가 무제한 대납을 허용하면 봇/공격자가 임의 컨트랙트 호출로 예산을 고갈시킬 수 있다. 따라서 아래 4중 가드를 Paymaster 검증 정책(`validatePaymasterUserOp`)과 API 백엔드 발급 정책 양쪽에 강제한다.

1. **컨트랙트 · 함수 셀렉터 Allowlist**:
   - 대상 컨트랙트: 배포된 `SeasonSbt` 주소 **단 1개**만 허용.
   - 허용 셀렉터: `SeasonSbt.claim(uint16,bytes32,uint8,bytes32[])` (`0x...`) 1종만 허용. `approve`, `transferFrom`, 임의 `executeBatch` 호출은 서명 단계와 Paymaster 검증 단계에서 모두 거부한다.
2. **시즌당 1회 클레임 제한 (On-chain + Off-chain 이중 차단)**:
   - 오프체인: 인증된 `tutorId`와 `seasonId` 기준으로 스폰서 서명(Paymaster data)을 시즌당 최대 1회(실패 재시도 시 동일 `tokenId` 유효성 재확인 후 제한적 재발급)만 발행한다.
   - 온체인: `SeasonSbt.computeTokenId(seasonId, tutorPseudoId)`가 1인 1시즌 1토큰을 결정론적으로 강제하며, 이미 클레임(`AlreadyClaimed`)되었거나 회수(`TokenRevoked`)된 토큰은 시뮬레이션 단계에서 즉시 revert되어 Paymaster가 대납하지 않는다.
3. **일일 가스 예산 상한 및 단가 캡**:
   - Paymaster 정책에 `dailyGasBudgetWei` 상한(예: Base Sepolia 테스트넷 일일 0.05 ETH 상당), `maxFeePerGas` / `maxPriorityFeePerGas` 상한, `callGasLimit` 상한(예: `350,000 gas`)을 고정한다.
   - 예산 80% 도달 시 운영 알림, 100% 도달 시 신규 대납 자동 일시 중지(기존 오프체인 배지 조회는 영향 없음).
4. **머클 증명 사전 검증**:
   - API가 Paymaster 스폰서 서명을 요청하기 전에 `verifySortedMerkleProof`와 `SeasonAnchor.anchored(seasonId)` 커밋 여부를 먼저 확인한다. 무효한 증명·shadow(30명 미만) 시즌은 스폰서 서명 자체를 발급하지 않는다.

---

## 4. PII 0 경계 및 클레임 시퀀스

온체인 컨트랙트(`SeasonAnchor`, `SeasonSbt`)와 외부 번들러/Paymaster로 나가는 페이로드에는 **어떠한 개인식별정보(PII)도 포함되지 않는다**. 오프체인 서버만 `tutorId <-> tutorPseudoId`를 `SEASON_PSEUDO_PEPPER`로 일방향 해시(`keccak256`)해 매핑한다.

```mermaid
sequenceDiagram
    autonumber
    actor Tutor as "교육자 (브라우저)"
    participant Web as "전공한시간 웹 (기본 화면)"
    participant Api as "전공한시간 API (BadgeLedger)"
    participant Wallet as "임베디드 Smart Wallet (Passkey)"
    participant Paymaster as "ERC-4337 Paymaster / Bundler"
    participant Sbt as "SeasonSbt (ERC-5192)"
    participant Anchor as "SeasonAnchor (Merkle Root)"

    Note over Tutor,Api: "가입·수업·프로필 조회 단계에서는 지갑 생성/연결 없음"
    Tutor->>Web: "시즌 활동 기록 보관 요청 클릭"
    Web->>Api: "인증 세션으로 클레임 의도 요청 (tutorId, seasonId)"
    Api->>Api: "30명 활성·비리허설·머클 증명 검증 후 SbtClaimIntent 생성"
    Api-->>Web: "PII 0 의도 반환 (seasonIdOnChain, tutorPseudoId, tierCode, proof)"
    Web->>Wallet: "Passkey 생체인증으로 임베디드 지갑 지연 생성 및 UserOp 서명"
    Wallet->>Paymaster: "UserOp 제출 (target=SeasonSbt, selector=claim)"
    Paymaster->>Paymaster: "Allowlist·시즌 1회·일일 가스 예산 검증 후 대납 서명"
    Paymaster->>Sbt: "claim(seasonId, tutorPseudoId, tierCode, proof)"
    Sbt->>Anchor: "anchored(seasonId) 및 verifyProof(seasonId, leaf, proof)"
    Anchor-->>Sbt: "검증 통과 (merkleRoot, policyHash 확인)"
    Sbt->>Sbt: "tokenId = keccak256(seasonId, tutorPseudoId) 발행 및 Locked"
    Sbt-->>Paymaster: "Transfer + Locked + SeasonBadgeClaimed 이벤트"
    Paymaster-->>Web: "트랜잭션 영수증 반환 (온체인 검증됨 표시)"
```

### 온체인 vs 오프체인 데이터 경계 표

| 구분 | 오프체인 (전공한시간 DB/API) | 온체인 (`SeasonAnchor` / `SeasonSbt`) |
|---|---|---|
| 식별자 | `tutorId`, 실명, 학교·전공, 이메일 | `tutorPseudoId = keccak256("cmt-season-v1\|pepper\|seasonId\|tutorId")` |
| 활동 수치 | 완료 수업 건수, 가중 점수, 상위 백분위 | `tierCode (1..5)`만 기록 (원본 건수·점수 미기록) |
| 정책 정보 | 정책 문서 전문(`season-badge-policy-v1.md`) | `policyHash (bytes32)`만 기록 |
| 메타데이터(`tokenURI`) | UI 라벨·설명 문구 조합 | `{"seasonId":..., "tierCode":..., "policyHash":"0x...", "revoked":false}` (PII 0) |
| 지갑 정보 | 기본 공개 API·화면에 미노출 | 토큰 소유 Smart Wallet 주소 (비양도, `Locked`) |

---

## 5. 강등 정책 vs `revoke` (회수) 운영 기준

시즌 배지는 **활동량 기반의 시즌 스냅샷**이므로 일반적인 활동 감소와 부정행위(어뷰징)를 명확히 분리한다.

| 상황 | 처리 방식 | 권한·절차 | 온체인 상태 변화 |
|---|---|---|---|
| **다음 시즌 활동량 감소 / 휴식** | **강등 또는 미발급** (이전 시즌 배지 유지) | 자동 시즌 집계 스냅샷 | 이전 시즌 토큰은 변경 없음, 신규 시즌은 낮은 `tierCode` 또는 미발급 |
| **30명 미만 shadow 시즌** | **비공개 리허설** | 자동 임계값 가드 | 온체인 클레임 차단, 기본 UI 미표시 |
| **확정된 분쟁·허위 수업·다중계정 어뷰징** | **`SeasonSbt.revoke(tokenId, reasonHash)`** | **`REVOKER_ROLE` 관리자 멀티시그 전용** (감사 로그 + 사유 해시 필수) | `isRevoked(tokenId) == true`, `tokenURI`에 `"revoked":true` 반영, 동일 `(seasonId, tutorPseudoId)` 재클레임 영구 차단 |

- `revoke`는 토큰을 소각해 재발행 여지를 남기지 않고, 회수 마킹을 영구 보존하여 공격자가 같은 시즌 증명으로 재클레임(`TokenRevoked` revert)하는 경로를 원천 차단한다.
- 배지는 V3 수수료 등급과 완전히 분리되어 있으며, 수수료 감면·양도·거래 기능을 제공하지 않는다.

---

## 6. 테스트넷 범위 및 정식 운영 전환 전제 조건

### 현재 W4-B 허용 범위
- **로컬 Anvil (`chainId: 31337`)**: Foundry 단위/퍼즈 테스트(`forge test -vv`), `Erc5192SbtIssuer(mode="anvil")` + 주입 `transport` 검증.
- **Base Sepolia (`chainId: 84532`)**: `Deploy.s.sol` 수동 배포 리허설, `Erc5192SbtIssuer(mode="dry-run" | "base-sepolia")` 검증.
- **Base 메인넷 (`chainId: 8453`)**: `Deploy.s.sol`(`MainnetDeploymentForbidden`) 및 `Erc5192SbtIssuer`(`DomainError("VALIDATION_ERROR")`) 양쪽에서 **코드 수준 즉시 차단**.

### 정식 운영(메인넷) 전환 전 필수 선행 조건
1. **멀티시그 권한 이관**: `DEFAULT_ADMIN_ROLE`·`SEASON_ADMIN_ROLE`·`REVOKER_ROLE`을 단일 EOA가 아닌 **2-of-3 이상 Safe 멀티시그**로 분리 배치.
2. **48시간 Timelock 적용**: 역할 변경(`grantRole`/`revokeRole`) 및 긴급 중지 해제(`unpause`)에 최소 48시간 Timelock 경유.
3. **외부 보안 감사**: `SeasonAnchor.sol`, `SeasonSbt.sol`, Paymaster 정책 검증 로직에 대한 외부 스마트 컨트랙트 보안 감사 완료.
4. **법률·규제 검토**: 비양도 활동 증명(ERC-5192)의 가상자산 비해당성, 개인정보보호법상 가명처리(`tutorPseudoId` + `pepper` 관리·파기 절차), 표시광고법 고지문 적정성 최종 자문 완료.
5. **Paymaster 실예산 모니터링**: 일일 가스 예산 서킷브레이커 및 이상 트래픽 경보 운영 연동.

---

## 7. 기본 화면 용어 숨김 매핑표 (D-C3)

기본 웹 UI(`apps/web/src/**`)에서는 코드·주석·텍스트·접힌 `<details>` 영역을 포함해 내부 기술 용어를 노출하지 않고 아래 매핑만 사용한다.

| 내부 기술 개념 (기본 화면 사용 금지) | 기본 화면 허용 표현 |
|---|---|
| 온체인 배지 클레임 / SBT 민팅 | 활동 기록 확인 / 시즌 배지 |
| 온체인 검증 상태 (Merkle Proof 통과) | 온체인 검증됨 |
| 블록 탐색기 링크 (`basescan`) | 외부 원장에서 기록 확인 ↗ |
| 앵커 트랜잭션 해시 / 정책 해시 | 검증 번호(축약) / 정책 버전 |
| 비활동·신규 튜터 상태 | 이번 시즌 활동 대기 |
| 배지 등급 성격 고지 | 이번 시즌 활동량 기준 상대 순위이며, 교육 품질 점수가 아닙니다. |

# 온체인 데이터 분류 및 개인정보 보호 기준 (`onchain-data-classification.md`)

> 적용 범위: `apps/api/src/modules/badge-ledger/**`, `contracts/season-anchor/**`, 공개 시즌 배지 API  
> 핵심 원칙: **온체인 · 머클 리프 · 앵커 페이로드 · 메타데이터에 개인정보(PII) 0건**

---

## 1. 온체인 기록 전 필수 3질문 (Gate Questions)

어떤 필드든 온체인 트랜잭션·이벤트·머클 리프·오프체인 공개 메타데이터에 포함하기 전에 반드시 아래 3개 질문에 모두 통과해야 한다. 하나라도 실패하면 온체인 기록을 금지한다.

1. **공개돼도 해가 없는가?**  
   전 세계 누구나 영구적으로 열람·색인할 수 있는 퍼블릭 블록체인에 올라가더라도 개인의 사생활·명예·경제적 이익(수입 추정 등)을 침해하지 않는가?
2. **삭제 요구 시 지울 수 있는가?**  
   블록체인은 물리적 삭제가 불가능하다. 이용자가 회원 탈퇴나 개인정보 삭제권(파기 요청)을 행사했을 때 오프체인 매핑·페퍼(pepper)만 파기해도 개인 식별성이 완전히 제거되는가?
3. **다른 공개 데이터와 결합해 재식별(Re-identification) 가능한가?**  
   외부 지갑 주소, 거래 시점, 수업 건수, 후기 텍스트, 학과·학번 등과 교차 조인했을 때 특정 실명 개인으로 역추적할 수 없는가?

---

## 2. 데이터 항목별 온체인 허용 / 금지 분류표

| 데이터 항목 | 분류 | 온체인/리프 허용 여부 | 저장 위치 | 사유 및 보호 조치 |
|---|---|---|---|---|
| `seasonIdOnChain` (`uint16`, 예: `20271`) | 시스템 식별자 | **허용** | 온체인 + 오프체인 | 학기 구분 정수, 개인과 무관 |
| `merkleRoot` (`bytes32`) | 암호학적 요약 | **허용** | 온체인 + 오프체인 | 전체 리프의 단방향 keccak256 루트 |
| `policyHash` (`bytes32`) | 정책 무결성 해시 | **허용** | 온체인 + 오프체인 | 정책 문서 canonical JSON의 keccak256 |
| `totalEligible` (`uint32`) | 집계 통계 | **허용** | 온체인 + 오프체인 | 시즌 적격 활동 튜터 총수(집계치) |
| `anchoredAt` (`uint64`) | 블록 타임스탬프 | **허용** | 온체인 + 오프체인 | 앵커 커밋 시각 |
| `tutorPseudoId` (`bytes32`) | 시즌 가명 해시 | **머클 리프 내부만 허용** | 오프체인 원장 | `keccak256("cmt-season-v1\|" + SEASON_PSEUDO_PEPPER + "\|" + seasonId + "\|" + tutorId)` — 시즌별 분리·원본 역산 불가 |
| `tierCode` (`uint8`, `1..5`) | 구간 코드 | **머클 리프 내부만 허용** | 오프체인 원장 | 상대 활동 구간 정수(`1..5`) |
| 실명 / 닉네임 (`displayName`) | 직접 PII | **절대 금지** | 오프체인 DB | 삭제 불가·공개 피해 |
| 이메일 / 전화번호 / 연락처 | 직접 PII | **절대 금지** | 오프체인 DB | 직접 식별·스팸/피싱 위험 |
| 학번 / 학교명 / 학과 / 인증 증빙 | 준식별자·민감정보 | **절대 금지** | 오프체인 비공개 스토리지 | 재식별 및 신원 노출 |
| 결제 금액 / 수수료 / 정산액 | 금융·소득 정보 | **절대 금지** | 오프체인 결제 원장 | 소득 추정·경제적 피해 |
| 후기 원문 / 수업 내용 / 채팅 로그 | 자유 텍스트(PII 혼입 가능) | **절대 금지** | 오프체인 DB | 삭제 요구 대응 불가·명예훼손 리스크 |
| 지갑 주소 ↔ 실명/사용자 ID 매핑 | 연계 식별자 | **절대 금지** | 해당 없음(W2 미수집) | 온체인 활동 이력 전체 재식별 위험 |
| 토큰 ID / 지갑 주소(공개 배지 API) | 온체인 연계 필드 | **공개 API 노출 금지** | 해당 없음(W2 미사용) | `GET /tutors/{id}/season-badges` 응답 스키마에서 완전 배제 |

---

## 3. 가명화(`tutorPseudoId`) 및 리프 구조

```text
tutorPseudoId = keccak256(utf8("cmt-season-v1|" + SEASON_PSEUDO_PEPPER + "|" + seasonId + "|" + tutorId))
leaf          = keccak256(abi.encode(uint16(seasonIdOnChain), bytes32(tutorPseudoId), uint8(tierCode)))
```

- **시즌 격리**: 입력에 `seasonId`를 포함하므로 같은 튜터라도 시즌이 다르면 서로 다른 `tutorPseudoId`가 생성되어 시즌 간 온체인 추적을 차단한다.
- **Pepper 보안**: `SEASON_PSEUDO_PEPPER`는 오직 배포 환경변수(시크릿 매니저)로만 주입하며 Git 저장소에 실제 값을 커밋하지 않는다.
- **파기 대응**: 회원이 탈퇴하거나 오프체인 원장에서 `tutor_id ↔ tutor_pseudo_id` 연결을 삭제하면, 온체인에 남은 `merkleRoot`만으로는 특정인을 식별하거나 증명할 수 없다.

---

## 4. 메타데이터 및 공개 API PII 0 검증 기준

- `POST /admin/seasons/{seasonId}/anchor`와 `MerkleAnchorPort.buildPayload()`가 생성하는 `AnchorPayload` 및 `calldata`에는 오직 `(seasonIdOnChain, merkleRoot, policyHash, totalEligible)`만 인코딩한다.
- `GET /tutors/{id}/season-badges` 응답(`SeasonBadgeList`)에는 `walletAddress`, `tokenId`, `policyDocument`, `email`, `phone`, `studentId`, `tutorPseudoId`, `merkleProof` 필드를 포함하지 않는다.
- 자동화 테스트(`tests/integration/v4-badge-ledger.spec.ts`, `apps/api/test/v4-badge-ledger.e2e-spec.ts`)에서 직렬화된 리프·페이로드·calldata·공개 응답에 PII 패턴 및 금지 필드가 0건임을 매 빌드마다 검증한다.

# 시즌 활동 배지 정책 v3 — 5등급 명칭 및 표기 원칙 (`D-V51-4`)

> **상태: 확정 적용 (V5.1 Wave 2 · `V5-E`)**  
> 적용 범위: 공개 API(`GET /tutors/{id}/season-badges`), 배지 UI(`SeasonBadgeChip`), 튜터 공개 프로필(`/tutors/[id]`)  
> 고정 고지문: **"이번 시즌 활동량 기준 상대 순위이며, 교육 품질 점수가 아닙니다. 수수료 감면이나 금전적 혜택과는 연동되지 않습니다."**

---

## 1. 목적

V5.1에서는 시즌 활동 배지의 5개 구간에 직관적이고 친숙한 한글 등급명과 백분위 라벨을 부여하되, 기존 V4 계약(`enum` 키, 외부 원장 코드 `1..5`, 머클 리프 산식, `SEASON_BADGE_POLICY_V1_HASH`)과의 **하위 호환성 및 해시 불변성**을 유지한다.

---

## 2. 5등급 명칭 · 백분위 · 코드 매핑표

| 코드 (`tierCode`) | 원장 코드 (`onChainTierCode`) | 등급명 (`tierName`) | 백분위 라벨 (`percentileLabel`) | 공개 결합 라벨 (`tierLabel`) | 상위 비율 기준 |
|---|---:|---|---|---|---|
| `SEASON_ACTIVE` | `1` | **메이트** | 활동 중 | **메이트 · 활동 중** | 적격 활동 튜터 중 나머지 구간 |
| `SEASON_TOP_40` | `2` | **튜터** | 상위 40% | **튜터 · 상위 40%** | 누적 상위 40% 이내 |
| `SEASON_TOP_15` | `3` | **프로** | 상위 15% | **프로 · 상위 15%** | 누적 상위 15% 이내 |
| `SEASON_TOP_5` | `4` | **펠로우** | 상위 5% | **펠로우 · 상위 5%** | 누적 상위 5% 이내 |
| `SEASON_TOP_1` | `5` | **마스터** | 상위 1% | **마스터 · 상위 1%** | 누적 상위 1% 이내 |

- **공개 API 응답 (`GET /tutors/{id}/season-badges`)**:
  - 기존 필드(`seasonId`, `seasonLabel`, `tierCode`, `tierLabel`, `rankPercentile`, `completedCount`, `verified`, `anchoredAt`, `anchorTxHash`, `explorerUrl`)를 유지하고 `tierName`, `percentileLabel`을 함께 반환한다.
  - `tierLabel`은 `<tierName> · <percentileLabel>` 형식(예: `펠로우 · 상위 5%`)으로 내려준다.
- **비활동·신규 튜터 및 Shadow 모드**:
  - 활동 튜터 **30명 미만**(`SEASON_BADGE_ACTIVATION_MIN_TUTORS = 30`)이면 Shadow(비공개 리허설) 모드를 유지하며 공개 배지를 노출하지 않는다.
  - 활성 시즌이지만 아직 배지를 받지 않은 전공 튜터에게는 중립 톤으로 **`이번 시즌 활동 대기`**를 표시한다(경고 색상·경고 아이콘 금지).

---

## 3. 불변 조건 (계약 · 머클 · `policyHash`)

표시 명칭 개편은 **UI·공개 응답 메타 변경**이며, 집계 규칙과 검증 해시는 단 1바이트도 변경하지 않는다.

1. **`enum` 키 불변**: `SEASON_TOP_1`, `SEASON_TOP_5`, `SEASON_TOP_15`, `SEASON_TOP_40`, `SEASON_ACTIVE` 키를 그대로 유지한다.
2. **원장 코드 불변**: `onChainTierCode` 매핑(`SEASON_ACTIVE=1` … `SEASON_TOP_1=5`)을 변경하지 않는다.
3. **머클 리프 산식 불변**: `leaf = keccak256(abi.encode(uint16 seasonIdOnChain, bytes32 tutorPseudoId, uint8 onChainTierCode))`는 표시 명칭을 입력으로 받지 않으므로 동일 스냅샷의 머클 루트와 증명이 그대로 일치한다.
4. **`SEASON_BADGE_POLICY_V1_HASH` 불변**:
   - `apps/api/src/common/ports/season-badge.types.ts`의 `SEASON_BADGE_TIER_META`는 정책 해시 보존용 기존 `label`과 공개 표시용 `name`·`percentileLabel`·`displayLabel`을 분리 보관한다.
   - `apps/api/src/modules/badge-ledger/policy/season-badge-policy.ts`의 `SEASON_BADGE_POLICY_V1`은 `tiers[].label`에 기존 `meta.label`을 계속 사용하므로 `computePolicyHash(SEASON_BADGE_POLICY_V1)` 결과가 기존 기준선과 100% 일치한다.
   - 표시 명칭(`name`, `percentileLabel`, `displayLabel`)은 정책 해시 대상이 아니다.

---

## 4. 용어 금지 및 표시 분리 원칙

1. **금속 등급명 전면 금지**:
   - 시즌 배지 영역(API 응답·칩·모달·프로필·정책 문서)에는 금속 기반 등급명을 사용하지 않는다.
   - 기존 V3 실적 기반 수수료 감면 체계(`15% / 13% / 10% / 5%`)와는 완전히 분리되며, 시즌 배지는 수수료 감면·현금 보상·양도·거래와 일절 연동되지 않는다.
2. **전문 기술 용어 UI 노출 0건**:
   - 기본 화면, 배지 칩, 안내 모달 본문, 공개 응답에는 사용자에게 생소한 가상자산·원장 전문 용어를 노출하지 않는다.
   - 검증 완료 표시는 **`기록 검증됨`**을 사용하고, 외부 조회 링크(`외부 원장에서 기록 확인 ↗`)는 모달 하단의 기본 접힘 영역(**`고급 검증 정보 보기`**) 안에만 배치한다.
3. **신뢰 지표와 시즌 활동 등급의 분리 표기**:
   - 튜터 공개 프로필(`/tutors/[id]`)에서 **수업 신뢰 지표**(수강생 평점·후기·공개 수업 현황)와 **시즌 활동 등급**(시즌 배지)은 서로 다른 블록으로 분리해 표시한다.
   - 평점이나 완료율을 시즌 활동 배지와 한 문장이나 합산 등급처럼 결합해 표기하지 않는다.
4. **안내 모달 구성**:
   - 제목: `시즌 활동 배지 안내`
   - 3줄 요약: 이번 시즌 완료 수업 수 · 같은 생활권 활동 튜터 중 상대 순위 · 정책 버전 및 기준일
   - 고정 고지문: `"이번 시즌 활동량 기준 상대 순위이며, 교육 품질 점수가 아닙니다. 수수료 감면이나 금전적 혜택과는 연동되지 않습니다."`
   - 기본 접힘 영역: `고급 검증 정보 보기` (정책 버전 · 검증 상태 `기록 검증됨` · 단축 검증 번호 · `외부 원장에서 기록 확인 ↗`)

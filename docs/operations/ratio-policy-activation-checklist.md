# 시즌 활동 배지 비율제 공개 활성화 운영 체크리스트 (`ratio-policy-activation-checklist.md`)

> 문서 버전: W4-C 초안 · 대상 시스템: 전공한시간(Campus Major Tutoring) 시즌 활동 배지 원장  
> 실행 책임자: **`ops.badge_admin` 권한 보유 운영자(사람) 및 리포 소유자(사람)**  
> 관련 문서: [season-badge-policy-v1.md](../policies/season-badge-policy-v1.md) · [season-badge-policy-v2-ratio.md](../policies/season-badge-policy-v2-ratio.md) · [season-anchor-runbook.md](./season-anchor-runbook.md)

---

## 1. 전제 및 불변 원칙

본 문서는 활동 튜터 수가 공개 활성 임계를 충족했을 때, 시즌 활동 배지 비율제를 **비공개 리허설(`shadow`) 모드에서 공개 활성(`active`) 모드로 전환**하기 위한 사람 실행용 절차서다. AI 에이전트나 CI가 코드 플래그를 자동 변경하거나 실제 공지 발송·온체인 서명 전송을 수행하는 것은 금지한다.

- **활성 임계 (D-C2)**: 활동 튜터 **30명 이상** (`SEASON_BADGE_ACTIVATION_MIN_TUTORS = 30`). 활동 튜터 수가 30명 미만이면 스냅샷 계산기(`computeSeasonSnapshot`)가 자동으로 `rehearsal: true`를 강제하며 공개 배지는 빈 목록(`items: []`)을 반환한다.
- **시즌 경계 전환 원칙**: 시즌 도중 기준·비율·최소 활동 요건·`policyHash` 변경은 **절대 금지**한다. 모든 정책 전환과 비율제 공개 활성은 반드시 학기 시즌 경계(`YYYY-W` 1월 1일 / `YYYY-S1` 3월 1일 / `YYYY-S2` 9월 1일 UTC `00:00:00.000Z` 시작 전)에서만 수행한다.
- **V3 수수료 감면 완전 비연동**: 기존 V3 누적 수수료 감면(`1500 / 1300 / 1000 / 500 bps`)과 **완전히 분리**한다. 시즌 배지 보유 여부·백분위 구간은 결제 수수료, 정산 비율, 현금 혜택에 어떠한 영향도 주지 않는다.
- **금속 등급명 금지**: 시즌 배지에는 금속 기반 등급명을 사용하지 않으며 백분위 라벨(`SEASON_TOP_1` / `SEASON_TOP_5` / `SEASON_TOP_15` / `SEASON_TOP_40` / `SEASON_ACTIVE`)만 사용한다.
- **네트워크 및 서명 제한 (D-C1)**: 온체인 앵커는 **Base Sepolia 테스트넷(`chainId: 84532`) 전용**이다. Base 메인넷(`chainId: 8453`) 배포·전송·영수증 기록은 절대 금지하며 API, 어댑터, DB `CHECK (chain_id = 84532)` 제약 및 배포 스크립트에서 다중 차단된다.
- **PII 0 및 고정 고지문 (D-C3)**: 온체인·머클 리프·공개 API 응답에 지갑 주소, 토큰 ID, 정책 문서 원문, 개인정보(PII)를 포함하지 않는다. 모든 공개 노출 영역에는 아래 고정 고지문을 원문 그대로 병기한다.
  > **"이번 시즌 활동량 기준 상대 순위이며, 교육 품질 점수가 아닙니다."**

---

## 2. 활동 튜터 수 및 원장 상태 확인 SQL · API

아래 SQL은 실제 마이그레이션 `0002_catalog_and_transactions.sql`, `0007_v4_pg_persistence.sql`, `0010_v4_badge_ledger.sql` 스키마의 테이블명·컬럼명·ENUM 값과 일치시켜 작성했다.

### 2.1 활동 튜터 수 확인 SQL (`bookings`, `conversations`, `disputes`, `payment_obligations`)

시즌 기간(예: `2027-S1` → `2027-03-01T00:00:00.000Z` ~ `2027-08-31T23:59:59.999Z`) 내 `status = 'COMPLETED'` 완료 수업이 **1건 이상**이고, 동일 기간 내 환불 의무 및 미해결 분쟁(`disputes.status IN ('open', 'under_review')` 또는 `bookings.status = 'DISPUTED'`)이 **0건**인 고유 `tutor_id` 수를 확인한다.

> 참고: `bookings.tutor_id`와 `bookings.learner_id`는 `0007` 마이그레이션에서 nullable 컬럼으로 추가되었으므로 `conversations`와 조인해 `COALESCE(b.tutor_id, c.tutor_id)`로 누락 없이 집계한다. 완료 시각 역시 `BadgeLedgerService`와 동일하게 `COALESCE(b.completed_at, b.scheduled_end, b.updated_at)`를 기준으로 판별한다.

```sql
-- [SQL-1] 대상 시즌의 활동 튜터 수 및 30명 임계 충족 여부 확인
-- 아래 시즌 경계 시각을 점검 대상 시즌(YYYY-W / YYYY-S1 / YYYY-S2)에 맞게 치환한다.
WITH params AS (
  SELECT
    TIMESTAMPTZ '2027-03-01T00:00:00.000Z' AS season_start,
    TIMESTAMPTZ '2027-08-31T23:59:59.999Z' AS season_end,
    30 AS activation_min_tutors
),
season_bookings AS (
  SELECT
    b.id AS booking_id,
    COALESCE(b.tutor_id, c.tutor_id) AS tutor_id,
    COALESCE(b.learner_id, c.learner_id) AS learner_id,
    b.status AS booking_status,
    COALESCE(b.total_minutes, 60) AS total_minutes,
    COALESCE(b.completed_at, b.scheduled_end, b.updated_at) AS effective_completed_at
  FROM bookings b
  JOIN conversations c ON c.id = b.conversation_id
  CROSS JOIN params p
  WHERE COALESCE(b.completed_at, b.scheduled_end, b.updated_at) >= p.season_start
    AND COALESCE(b.completed_at, b.scheduled_end, b.updated_at) <= p.season_end
),
tutors_with_open_dispute AS (
  SELECT DISTINCT sb.tutor_id
  FROM season_bookings sb
  LEFT JOIN disputes d ON d.booking_id = sb.booking_id
  WHERE sb.booking_status = 'DISPUTED'
     OR d.status IN ('open', 'under_review')
),
completed_valid_bookings AS (
  SELECT sb.*
  FROM season_bookings sb
  WHERE sb.booking_status = 'COMPLETED'
    AND NOT EXISTS (
      SELECT 1
      FROM payment_obligations po
      WHERE po.booking_id = sb.booking_id
        AND (
          po.status IN ('REFUND_PENDING', 'REFUNDED')
          OR po.domain_status IN ('refunded', 'cancelled')
        )
    )
    AND sb.tutor_id NOT IN (SELECT tutor_id FROM tutors_with_open_dispute)
),
active_tutors AS (
  SELECT
    tutor_id,
    COUNT(*) AS completed_count,
    COUNT(DISTINCT learner_id) AS unique_learner_count
  FROM completed_valid_bookings
  GROUP BY tutor_id
  HAVING COUNT(*) >= 1
)
SELECT
  COUNT(*) AS activity_tutor_count,
  (SELECT COUNT(*) FROM tutors_with_open_dispute) AS excluded_open_dispute_tutors,
  (SELECT activation_min_tutors FROM params) AS activation_min_tutors,
  (COUNT(*) >= (SELECT activation_min_tutors FROM params)) AS meets_activation_threshold
FROM active_tutors;
```

### 2.2 스냅샷·정책 버전·감사 로그 확인 SQL (`season_snapshots`, `season_policy_versions`, `badge_admin_audit_logs`)

```sql
-- [SQL-2] 시즌 스냅샷 및 연결된 정책 해시·온체인 영수증 상태 조회
SELECT
  s.season_id,
  s.snapshot_id,
  s.status,
  s.rehearsal,
  s.activity_tutor_count,
  s.total_eligible,
  s.held_count,
  s.policy_version,
  s.policy_hash,
  p.activation_min,
  s.merkle_root,
  s.distribution_json,
  s.held_tutors_json,
  r.chain_id,
  r.tx_hash,
  r.anchored_at,
  s.computed_by,
  s.computed_at
FROM season_snapshots s
JOIN season_policy_versions p ON p.version = s.policy_version
LEFT JOIN season_anchor_receipts r ON r.season_id = s.season_id
WHERE s.season_id = '2027-S1';
```

```sql
-- [SQL-3] 상위 5% 수동 검토 대상(requires_manual_review = true) 확인
SELECT
  season_id,
  tutor_id,
  tier_code,
  rank_position,
  rank_percentile,
  completed_count,
  unique_learner_count,
  weighted_score,
  requires_manual_review
FROM season_badge_awards
WHERE season_id = '2027-S1'
  AND requires_manual_review = true
ORDER BY rank_position ASC;
```

```sql
-- [SQL-4] ops.badge_admin 관리자 감사 로그 확인 (누가·언제·무엇·사유)
SELECT
  id,
  action_type,
  season_id,
  actor_id,
  decision,
  reason,
  metadata_json,
  created_at
FROM badge_admin_audit_logs
WHERE season_id = '2027-S1'
ORDER BY created_at DESC;
```

### 2.3 API 호출 예시 (`curl`)

> 환경변수 `API_BASE_URL`은 로컬 `http://localhost:4000` 또는 배포된 API 호스트(예: `https://<api-host>`)로 설정한다. 운영자 엔드포인트는 `operator` 역할 + `ops.badge_admin` 세부 권한 세션 쿠키가 필요하다.

```bash
export API_BASE_URL="http://localhost:4000"
export SEASON_ID="2027-S1"
export OPS_SESSION_COOKIE="session=<ops_badge_admin_session>"

# 1) 현재 시즌 공개 요약 확인 (비활성 시 activationStatus: "shadow")
curl -sS "${API_BASE_URL}/seasons/current" | jq .

# 2) Shadow 스냅샷 리허설 실행 (rehearsal: true)
curl -sS -X POST "${API_BASE_URL}/admin/seasons/${SEASON_ID}/snapshot" \
  -H "Content-Type: application/json" \
  -H "Cookie: ${OPS_SESSION_COOKIE}" \
  -d '{
    "rehearsal": true,
    "reason": "비율제 활성 전 shadow 리허설 및 held/상위 후보 점검"
  }' | jq .

# 3) 정식 활성 스냅샷 실행 (rehearsal: false — 30명 이상 & 공지/이의신청/검토 완료 후 실행)
curl -sS -X POST "${API_BASE_URL}/admin/seasons/${SEASON_ID}/snapshot" \
  -H "Content-Type: application/json" \
  -H "Cookie: ${OPS_SESSION_COOKIE}" \
  -d '{
    "rehearsal": false,
    "reason": "정책 v2 승인·사전 공지 7일·이의신청 72시간 완료 후 정식 활성화"
  }' | jq .

# 4) 운영자 스냅샷 상태 조회
curl -sS "${API_BASE_URL}/admin/seasons/${SEASON_ID}/snapshot" \
  -H "Cookie: ${OPS_SESSION_COOKIE}" | jq .

# 5) Base Sepolia(84532) 앵커 영수증 기록
curl -sS -X POST "${API_BASE_URL}/admin/seasons/${SEASON_ID}/anchor" \
  -H "Content-Type: application/json" \
  -H "Cookie: ${OPS_SESSION_COOKIE}" \
  -d '{
    "txHash": "0x<64자리_Base_Sepolia_트랜잭션_해시>",
    "chainId": 84532,
    "reason": "season-badge-v2-ratio policyHash 온체인 커밋 영수증 기록"
  }' | jq .

# 6) 공개 튜터 시즌 배지 조회 (PII·지갑 주소·토큰 ID·정책 원문 0건 검증)
curl -sS "${API_BASE_URL}/tutors/<tutor_id>/season-badges" | jq .
```

---

## 3. 단계별 실행 체크리스트

> 전체 흐름: **제안·시뮬레이션 → 사전 공지 7일(D-7) → 이의신청 72시간 → Shadow 리허설 → 정책 v2 승인·`policyHash` 커밋 → 정식 활성 전환·검증 → (이상 시) 긴급 중지/롤백**

### 단계 1. 제안서 작성 및 과거 시즌 데이터 기반 구간 분포 시뮬레이션 (`D-14 ~ D-10`)

- [ ] 대상 시즌 ID(`YYYY-W` / `YYYY-S1` / `YYYY-S2`)와 `effectiveFrom`(시즌 경계 UTC `00:00:00.000Z`)를 확정한다. (시즌 도중 적용 불가)
- [ ] `[SQL-1]`을 실행해 활동 튜터 수가 **30명 이상(`meets_activation_threshold = true`)**인지 확인한다. 30명 미만이면 절차를 중단하고 `shadow` 모드를 유지한다.
- [ ] [season-badge-policy-v2-ratio.md](../policies/season-badge-policy-v2-ratio.md)의 사람 결정 필요 항목(예: 최소 활동 기준 1건 유지 vs 2건/고유 학습자 2명 검토, 어뷰징 가드 조정 여부)을 확정한다.
- [ ] 과거 시즌(또는 직전 shadow 시즌) 실데이터를 기반으로 5개 구간(`SEASON_TOP_1`, `SEASON_TOP_5`, `SEASON_TOP_15`, `SEASON_TOP_40`, `SEASON_ACTIVE`) 예상 인원 분포, 30~99명 소표본 `ceil` 경계, 보류(`heldCount`) 비율을 시뮬레이션한다.
- [ ] 제안서(변경 배경, v1 대비 차이점, 분포 시뮬레이션 표, 예상 리스크 및 대응안)를 작성해 리포 소유자 내부 검토를 완료한다.

### 단계 2. 사전 공지 7일 (`D-7`) — 실제 발송은 사람이 수행

- [ ] 대상 시즌 경계(`effectiveFrom`) 또는 활성화 효력 발생 시점으로부터 최소 **7일(168시간) 전**에 사전 공지를 게시한다.
- [ ] 공지 대상: 플랫폼 등록 전체 교육자(공지사항 게시판 + 교육자 안내 채널).
- [ ] 공지 본문에 아래 6개 필수 항목이 모두 포함되었는지 검수한다.
  - [ ] **적용 대상**: 활동 자격 충족 교육자(시즌 내 완료 수업 기준 충족 + 미해결 분쟁 0건) 및 비활동 표기(`"이번 시즌 활동 대기"`).
  - [ ] **변경점 요약**: v1(`shadow` 비공개 리허설) 대비 공개 비율제 전환 내용과 정책 v2 변경 사항(구간 경계·최소 활동 기준·유예 규칙).
  - [ ] **적용 시즌 경계**: 적용 대상 시즌 ID 및 `effectiveFrom`(UTC/KST 병기), 시즌 도중 기준 변경 없음 명시.
  - [ ] **고정 고지문 원문**: `"이번 시즌 활동량 기준 상대 순위이며, 교육 품질 점수가 아닙니다."`
  - [ ] **수수료·법적 성격 안내**: V3 수수료 감면(`1500 / 1300 / 1000 / 500 bps`) 완전 비연동, 양도 불가·무상·비결제·금전 가치 없음 명시.
  - [ ] **이의신청 창구 안내**: 접수 채널(이메일/문의 폼), 접수 기간(**공지 게시 후 72시간**), 검토 결과 회신 기한 안내.
- [ ] 공지 게시 시각(UTC/KST), 게시 URL, 발송 담당자를 섹션 4 실행 기록표에 기재한다.

### 단계 3. 이의신청 72시간 접수·검토 및 처리 결과 기록 (`D-7 ~ D-4`)

- [ ] 사전 공지 게시 시점부터 최소 **72시간** 동안 이의신청 및 질의를 접수한다.
- [ ] 접수된 모든 이의신청에 대해 아래 항목을 운영 기록부에 남긴다.
  - 접수 번호 / 접수 시각 / 요약 / 관련 정책 조항 / 검토 판단(`수용`·`부분 반영`·`미반영`) / 판단 사유 / 회신 시각
- [ ] 정책 핵심 파라미터(비율 구간, 최소 활동 기준, 가중치, 어뷰징 임계값)의 변경이 필요한 중대한 이의가 수용된 경우, 정책 v2 초안을 수정하고 **단계 2(사전 공지 7일)부터 재시작**한다.
- [ ] 이의신청 72시간 종료 및 전건 검토 완료 결과를 리포 소유자가 최종 확인한다.

### 단계 4. Shadow 스냅샷 리허설 (`rehearsal: true`) 및 수동 검토 (`D-3 ~ D-1`)

- [ ] `POST /admin/seasons/{seasonId}/snapshot`에 `{"rehearsal": true, "reason": "..."}`를 전달해 Shadow 리허설 스냅샷을 생성한다.
- [ ] `GET /admin/seasons/{seasonId}/snapshot` 응답 및 `[SQL-2]`로 아래 항목을 검증한다.
  - [ ] `rehearsal === true` (공개 미노출 상태 유지)
  - [ ] `activityTutorCount >= 30` (미달 시 즉시 중단)
  - [ ] `totalEligible > 0` 및 `distribution` 합계(`SEASON_TOP_1` + `SEASON_TOP_5` + `SEASON_TOP_15` + `SEASON_TOP_40` + `SEASON_ACTIVE`)가 `totalEligible`과 정확히 일치
  - [ ] `GET /seasons/current`가 여전히 `activationStatus: "shadow"`를 반환하고 `GET /tutors/{id}/season-badges`가 `{"items": []}`를 반환함을 확인
- [ ] `heldCount > 0`인 경우 `held_tutors_json`에서 보류 대상자의 사유를 전수 검토한다.
  - [ ] `ACTIVITY_SPIKE`: 단일 UTC 일자 6건 이상 완료 또는 2시간 슬라이딩 윈도우 4건 이상 완료 여부 실거래 대조
  - [ ] `MULTI_ACCOUNT_SIGNAL`: 30분 슬라이딩 윈도우 내 5명 이상 고유 학습자 완료 또는 단일 일자 15분 이하 단기 수업 5명 이상 여부 실거래 대조
- [ ] `[SQL-3]`으로 `requires_manual_review = true`인 **상위 5% 후보(`SEASON_TOP_1`, `SEASON_TOP_5`)**를 전수 수동 검토하고 검토자·일시·판정을 기록한다.

### 단계 5. 정책 v2 PR 승인·배포 및 `policyHash` 커밋 (`D-1 ~ 시즌 경계 직전`)

- [ ] 리포 소유자(사람)가 정책 v2 초안의 상태를 `APPROVED`로 변경하고 실제 `effectiveFrom`·확정 파라미터를 코드(`season-badge-policy.ts` 등)에 반영하는 별도 PR을 리뷰·승인·머지·배포한다. (에이전트 단독 머지 및 시즌 도중 배포 금지)
- [ ] `canonicalJson(policy)` → `keccak256(toBytes(canonicalJson(policy)))` 해시 재계산 결과를 확인한다.
  - [ ] 새 정책(`season-badge-v2-ratio`)의 `policyHash`가 이전 정책(`season-badge-v1`)의 `policyHash`와 **반드시 다름**을 대조 확인한다.
  - [ ] `season_policy_versions` 테이블에 신규 버전 행(`version = 'season-badge-v2-ratio'`, `policy_hash`, `canonical_json`, `activation_min = 30`)이 적재되었고, 기존 `season-badge-v1` 행이 변경·삭제되지 않았음을 확인한다.
- [ ] [season-anchor-runbook.md](./season-anchor-runbook.md) 절차에 따라 사람이 **Base Sepolia(`chainId: 84532`)**로 `SeasonAnchor.commitSeason` 트랜잭션을 직접 서명·전송한다. (**Base 메인넷 `8453` 절대 금지**)

```bash
# 온체인 seasonId 매핑: YYYY-W → YYYY0, YYYY-S1 → YYYY1, YYYY-S2 → YYYY2 (예: 2027-S1 → 20271)
cast send "$SEASON_ANCHOR_CONTRACT_ADDRESS" \
  "commitSeason(uint16,bytes32,bytes32,uint32)" \
  20271 \
  "$MERKLE_ROOT" \
  "$POLICY_HASH" \
  "$TOTAL_ELIGIBLE" \
  --rpc-url "$BASE_SEPOLIA_RPC_URL" \
  --private-key "$SEASON_ADMIN_PRIVATE_KEY"

# 온체인 커밋 값 교차 확인 (merkleRoot, policyHash, totalEligible, anchoredAt)
cast call "$SEASON_ANCHOR_CONTRACT_ADDRESS" \
  "anchored(uint16)(bytes32,bytes32,uint32,uint64)" \
  20271 \
  --rpc-url "$BASE_SEPOLIA_RPC_URL"
```

- [ ] 확정된 `txHash`를 `POST /admin/seasons/{seasonId}/anchor` (`{"txHash": "0x...", "chainId": 84532, "reason": "..."}`)로 기록한다.
- [ ] Basescan Sepolia 링크(`https://sepolia.basescan.org/tx/<txHash>`)와 `season_anchor_receipts` 행, 이전 `policyHash` 대비 변경 이력을 기록·공개한다.

### 단계 6. 활성 전환 실행 책임자(사람)·명령 및 사후 공개 API 검증

- **실행 책임자 분리**:
  - **리포 소유자 / 배포 담당자(사람)**: 서버 환경변수 검증 및 배포 승인
  - **`ops.badge_admin` 운영자(사람)**: 정식 스냅샷(`rehearsal: false`) 및 앵커 영수증 기록 실행
- **사전 환경변수·상수 확인**:
  - [ ] `SEASON_BADGE_ACTIVATION_MIN_TUTORS` 상수가 `30`인지 확인 (`apps/api/src/common/ports/season-badge.types.ts`)
  - [ ] 운영 환경(`APP_ENV=production`)에서 `SEASON_PSEUDO_PEPPER`가 안전하게 주입되어 있는지 확인 (미설정 시 스냅샷 실패; Git 커밋 금지)
  - [ ] `SEASON_ANCHOR_MODE=base-sepolia`, `SEASON_ANCHOR_CHAIN_ID=84532`, `SEASON_ANCHOR_CONTRACT_ADDRESS` 설정 확인 (`8453` 메인넷 설정 금지)
  - [ ] `PAYMENT_MODE` 등 타 도메인 플래그 및 V3 수수료 감면(`1500 / 1300 / 1000 / 500 bps`) 설정이 변경되지 않았는지 확인
- **정식 스냅샷 실행 명령 (`ops.badge_admin` 사람 실행)**:

```bash
curl -sS -X POST "${API_BASE_URL}/admin/seasons/${SEASON_ID}/snapshot" \
  -H "Content-Type: application/json" \
  -H "Cookie: ${OPS_SESSION_COOKIE}" \
  -d '{
    "rehearsal": false,
    "reason": "W4-C 비율제 정식 활성화 (활동 튜터 30명+·공지 7일·이의신청 72시간·수동 검토 완료)"
  }' | jq .
```

- **감사 로그 및 DB 정합성 확인**:
  - [ ] `[SQL-4]`로 `badge_admin_audit_logs`에 `action_type = 'season_snapshot'`, `decision = 'computed_active'`, 실행자 `actor_id`, `reason`, `metadata_json`(신규 `policyHash`, `merkleRoot`, `activityTutorCount`, `totalEligible`, `heldCount`, `rehearsal: false`)이 기록되었는지 확인한다.
  - [ ] 앵커 영수증 기록 후 `action_type = 'season_anchor'`, `decision = 'anchored'` 감사 로그도 함께 확인한다.
- **사후 공개 API 검증**:
  - [ ] `GET /seasons/current` 호출 결과 확인:
    - `activationStatus === "active"`
    - `policyVersion === "season-badge-v2-ratio"` 및 신규 `policyHash` 일치
    - `totalEligible`이 정수(non-null)로 반환, 앵커 완료 시 `status === "anchored"`, `anchorTxHash`, `explorerUrl` 일치
  - [ ] `GET /tutors/{id}/season-badges` 호출 결과 확인 (적격 튜터 1명 + 보류/비활동 튜터 1명 표본 점검):
    - 적격 튜터: `tierCode`, `tierLabel`, `rankPercentile`, `completedCount`, `verified`, `anchoredAt`, `anchorTxHash`, `explorerUrl`만 포함
    - 보류/비활동 튜터: 해당 시즌 배지 미노출 (`items` 제외)
    - **PII 0 검증**: 응답 JSON에 지갑 주소(`0x` 40자리), 토큰 ID, `tutorPseudoId`, `merkleProof`, 실명, 이메일, 전화번호, 정책 문서 원문이 **0건**임을 확인
  - [ ] UI 화면에 고정 고지문 `"이번 시즌 활동량 기준 상대 순위이며, 교육 품질 점수가 아닙니다."` 및 비활동 튜터 라벨 `"이번 시즌 활동 대기"`가 정상 표시되는지 육안 확인한다.

### 단계 7. 긴급 중지 / 롤백 절차

어뷰징 대량 오탐·미탐, 잘못된 `policyHash`·`merkleRoot` 발견, PII 노출 의심, 데이터 정합성 오류 등 이상 징후가 감지되면 즉시 아래 순서대로 중지·롤백한다.

1. **온체인 신규 커밋 즉시 중지 (`SeasonAnchor.pause()`)**:
   - `SEASON_ADMIN_ROLE` 보유자(사람)가 Base Sepolia에서 즉시 `pause()`를 호출한다.
   ```bash
   cast send "$SEASON_ANCHOR_CONTRACT_ADDRESS" "pause()" \
     --rpc-url "$BASE_SEPOLIA_RPC_URL" \
     --private-key "$SEASON_ADMIN_PRIVATE_KEY"
   ```
   - `pause()`는 신규 `commitSeason`만 차단하며, 이미 커밋된 시즌의 `anchored()` 및 `verifyProof()` 조회는 정상 동작한다.
2. **오프체인 공개 노출 즉시 비활성 (`rehearsal: true` 재유지)**:
   - 공개 API 노출을 즉시 차단하기 위해 `ops.badge_admin`이 `POST /admin/seasons/{seasonId}/snapshot`을 `{"rehearsal": true, "reason": "Emergency rollback to shadow mode: <원인>"}`로 실행한다.
   - 실행 직후 `GET /seasons/current`가 `activationStatus: "shadow"`를, `GET /tutors/{id}/season-badges`가 `items: []`를 반환하는지 확인한다.
   - 추가 온체인 영수증 기록을 막기 위해 필요 시 서버 환경변수를 `SEASON_ANCHOR_MODE=off`로 전환하고 재기동한다.
   - 이미 Base Sepolia에 커밋된 트랜잭션은 블록체인 특성상 삭제할 수 없으므로, 오프체인 공개 노출을 차단한 상태에서 정정 사유와 영향 범위를 별도 공지한다.
3. **변경 이력 및 사후 보고 공개**:
   - 중지 시각(UTC/KST), 원인, 영향 받은 시즌 ID, `policyHash`(이전/문제/복구), 보류·재산정 조치 내용, 재개 예정 시즌 경계를 공지사항 및 정책 변경 이력에 투명하게 공개한다.
4. **재개 조건**:
   - 근본 원인 수정 및 재검증이 완료된 뒤, **다음 시즌 경계**에서 `unpause()`를 실행하고 단계 4(Shadow 리허설)부터 다시 절차를 밟는다.

---

## 4. 실행 및 승인 기록표 (사람 작성용)

| 단계 | 실행자(이름/ID) | 실행 일시 (UTC / KST) | 주요 증적 (`snapshotId` / `policyHash` / `txHash` / 공지 URL) | 승인자 확인 |
|---|---|---|---|---|
| 1. 제안·시뮬레이션 | | | | |
| 2. 사전 공지 7일 (D-7) | | | | |
| 3. 이의신청 72시간 완료 | | | | |
| 4. Shadow 리허설·수동 검토 | | | | |
| 5. 정책 v2 배포·`policyHash` 커밋 | | | | |
| 6. 정식 활성 전환·API 검증 | | | | |
| 7. (해당 시) 긴급 중지/롤백 | | | | |

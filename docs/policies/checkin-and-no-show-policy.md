# 체크인 · 3겹 안전망 · 노쇼 · 악용 방어 정책 (`checkin-and-no-show-policy.md`)

> 상태: **V5.1 구현 기준 (2026-12-26)**  
> 원칙: **확정 원칙**은 코드·운영으로 즉시 강제하며, **제안(미정) 파라미터**는 `apps/api/src/common/policy/policy-params.ts`(`getPolicyParams()`) 환경변수로만 관리한다. `staging`/`production` 환경에서는 필수 제안 파라미터가 누락되면 부팅을 거부한다.

---

## 1. 확정 원칙 vs 제안(미정) 파라미터 구분

| 구분 | 항목 | 상태 | 설명 |
|---|---|---|---|
| **확정 원칙** | 자동 완료·자동 환불 금지 | 확정 | 사후 완료 확인 무응답·엇갈림 시 자동으로 완료하거나 환불하지 않고 `safety_queue`로 이관한다. |
| **확정 원칙** | 중복 몰수 금지 | 확정 | 동일 손실에 대해 보증금과 수업료를 중복 몰수하지 않는다 (`튜터 보상 + 학습자 환불 === 총 수업료`). |
| **확정 원칙** | 총액 단위 표기 | 확정 | 시간당 단가(`12,500원` 하한 포함) 폐기. 모든 가격·환불·보상은 1회 총액(KRW) 기준이다. |
| **확정 원칙** | 내부 채팅 증거 원칙 | 확정 | 분쟁·노쇼 심사는 플랫폼 내부 체크인·도착·채팅 기록만 공식 증거로 인정한다. |
| **확정 원칙** | 양측 승인 없는 변경 무효 | 확정 | 일정·장소 변경은 상대방이 버튼으로 승인(`approve`)한 경우에만 예약에 반영된다. |
| **확정 원칙** | 권한 분리 | 확정 | 운영 대기열 조회·해결은 `ops.dispute_resolution` 전용이며 모든 결정은 감사 로그에 기록된다. |
| **제안(미정)** | `POLICY_CHECKIN_MIN_ELAPSED_MIN` | 제안 (기본 `45`분) | 종료 체크인 최소 경과 시간. 미달 시 `409 CHECKIN_TOO_EARLY`. |
| **제안(미정)** | `POLICY_CHECKIN_REMINDER_BEFORE_MIN` / `AFTER_MIN` | 제안 (기본 `5`분 / `10`분) | 수업 시작 전·직후 체크인 리마인더 생성 기준. |
| **제안(미정)** | `POLICY_TUTOR_NOSHOW_GRACE_MIN` | 제안 (기본 `15`분) | 튜터 노쇼 유예 시간 및 시작 체크인 허용 창 반경. |
| **제안(미정)** | `POLICY_DEPOSIT_RATE_PERCENT` | 제안 (기본 `20`%) | 학습자 노쇼·무료 취소 기한 경과 시 튜터 보상 비율(나머지 학습자 환불). |
| **제안(미정)** | `POLICY_POST_CONFIRM_WINDOW_HOURS` | 제안 (기본 `24`시간) | 수업 종료 후 사후 상호 원탭 완료 확인 가능 기한. |
| **제안(미정)** | `POLICY_DISPUTE_GRACE_HOURS` | 제안 (기본 `48`시간) | 완료 확인 후 정산 유예 기간(계산형, 자동 정산 실행 금지). |
| **제안(미정)** | `POLICY_CANCEL_FREE_HOURS_BEFORE` | 제안 (기본 `24`시간) | 수업 시작 전 전액 무료 취소 기준 시간. |
| **제안(미정)** | `POLICY_NOSHOW_STRIKE_LADDER` | 제안 (1/2/3단계 JSON) | 1회 경고·신뢰지표 공개 / 2회 활동 제한·배지 강등 / 3회 정지. |
| **제안(미정)** | `POLICY_REPEAT_PAIR_BOOKING_CAP_PER_SEASON` | 제안 (기본 `2`회) | 동일 학습자·튜터 쌍의 시즌 반복 예약 상한(워시 트레이딩 가드). |
| **미정** | `POLICY_MIN_TOTAL_PRICE_KRW` | 미정 (`null`) | 값 미정인 동안 가격 하한 강제 코드를 두지 않는다. |

---

## 2. 시작 · 종료 6자리 코드 체크인

1. 예약이 `confirmed` 상태로 전환되면 시작(`start`)·종료(`end`) 단계별 6자리 코드가 파생 논스와 함께 생성되고, **DB에는 SHA-256 해시와 논스만 저장**(평문 6자리 코드 미저장)한다.
2. 코드는 해당 예약 참여자(`BookingService.requireParticipant`)에게만, **유효 창 안이며 본인이 아직 체크인하지 않은 경우에만** `GET /bookings/{id}/check-ins/status` 응답에 노출된다.
3. 오류 코드 계약:
   - `400 CHECKIN_CODE_INVALID`: 6자리 코드 형식 오류 또는 SHA-256 해시 불일치
   - `409 CHECKIN_ALREADY_RECORDED`: 동일 참여자·동일 단계 중복 제출
   - `409 CHECKIN_WINDOW_CLOSED`: 허용 창 밖 제출 또는 사후 확인 기한 만료
   - `409 CHECKIN_TOO_EARLY`: 시작 후 `POLICY_CHECKIN_MIN_ELAPSED_MIN` 미달 상태에서 종료 체크인 시도
   - `409 CONDITION_NOT_MET`: `confirmed`가 아닌 예약 상태

---

## 3. 체크인 누락 방지 3겹 안전망

1. **1단계 — 사전·직후 알림 레코드**: 예약 확정 시 시작 `POLICY_CHECKIN_REMINDER_BEFORE_MIN`분 전과 시작 직후 `POLICY_CHECKIN_REMINDER_AFTER_MIN`분 후 알림 레코드를 생성하고 `booking.checkin_reminder` 이벤트를 발행한다.
2. **2단계 — 사후 상호 원탭 확인**: 수업 종료 후 `POLICY_POST_CONFIRM_WINDOW_HOURS`시간 내에 양측이 `POST /sessions/{id}/completion-confirmations`로 `positive`(정상 진행했어요) 또는 `issue`(문제가 있었어요)를 제출한다.
   - 양측 `positive` → `both_positive` 상태 도달 및 완료 증명 앵커 시도(모드가 `off`면 0회). **자동 정산·자동 완료는 수행하지 않는다.**
   - 어느 한쪽 `issue` → `BookingService.markDisputed`로 `disputed` 전이 및 `safety_queue` 즉시 등록.
3. **3단계 — 무응답·엇갈림 운영 대기열 이관**: 사후 확인 기한 마감 시점에 양측 모두 `positive`가 아니면 `ops_queue` 상태로 전환하고 `safety_queue_items`에 등록한다. 운영자(`ops.dispute_resolution`)가 체크인·내부 채팅 기록을 검토해 `complete` / `refund` / `partial_refund`로 해결하며, 모든 결정은 `admin_audit_logs`에 기록된다.

---

## 4. 노쇼 규칙

- **튜터 노쇼**: 예정 시작 후 `POLICY_TUTOR_NOSHOW_GRACE_MIN`분 경과 + 튜터 시작 체크인 없음 → 학습자 이의 제기 시 `tutor_noshow`로 운영 대기열 등록. 운영자가 `refund` 해결 시 100% 전액 환불(`BillingService.refundEscrow`) + 튜터 제재 단계(`POLICY_NOSHOW_STRIKE_LADDER`)를 `no_show_strikes`에 누적 기록한다.
- **학습자 노쇼**: `POLICY_CANCEL_FREE_HOURS_BEFORE`시간 전에는 무료 취소. 기한 내 취소·노쇼 시 `POLICY_DEPOSIT_RATE_PERCENT` 비율을 튜터 보상으로 배정하고 나머지 금액을 학습자에게 부분 환불(`BillingService.partialRefundEscrow`)한다.

---

## 5. 악용 방어 5가지

1. **시작+종료 2회 체크인 + 최소 경과시간 검증**: 짧은 허위 완료 시도 차단.
2. **체크인·채팅 로그 증거 보존**: 코드 입력 거부 버티기 신고 시 체크인·채팅 기록 기반으로 운영자 심사.
3. **연락처·계좌 필터 (`assertNoContactInfo`)**: 결제 전 협의방 메시지·제안서에서 휴대폰 번호·카카오톡 ID·계좌번호 패턴 감지 시 `422 CONTACT_INFO_BLOCKED`.
4. **워시 트레이딩 가드**: `X-Device-Id` 헤더 해시·IP 해시 공유 또는 동일 쌍 시즌 반복 상한(`POLICY_REPEAT_PAIR_BOOKING_CAP_PER_SEASON`) 초과 시 `409 MATCHING_RESTRICTED` 차단 및 `safety_queue` (`wash_trade`) 기록.
5. **일정·장소 변경 양측 버튼 승인**: `POST /bookings/{id}/change-requests` 생성 시 예약 미변경. 요청자 본인 결정 `403 FORBIDDEN`, pending 외 결정 `409 CHANGE_REQUEST_NOT_PENDING`, 상대방 `approve` 시에만 예약·`TimeSlotOccupation` 갱신(충돌 시 `409 SCHEDULE_CONFLICT`). 정당 사유 없는 반복 요청 누적 시 `change_abuse`로 운영 대기열 기록.

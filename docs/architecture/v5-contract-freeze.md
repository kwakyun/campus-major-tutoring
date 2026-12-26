# V5.1 계약 동결 명세 (`v5-contract-freeze.md`)

> 상태: **V5-0 계약 동결 완료 (2026-12-26)** · 기준선 `main @ 7ae22f5` (+ PR #15)
> 목적: Wave 2 병렬 6트랙(`V5-A` ~ `V5-F`)이 공용 파일 수정·충돌 없이 독립 구현 및 CI 통과할 수 있도록 OpenAPI·오류 코드·이벤트·포트·정책 레지스트리·검색/연락처 유틸·웹 DTO 타입·스텁 라우트를 단일 지점에서 동결한다.

---

## 1. OpenAPI 신규 Active Operation (22개) 및 501 스텁 인계

`packages/contracts/openapi.yaml`에 22개 operation을 `active`(no `x-status: planned`)로 등록하고, `pnpm contracts:generate`로 `apps/web/src/lib/generated/api-operations.ts`를 재생성했다. 병렬 트랙은 `openapi.yaml`·`api-operations.ts`·`api-client.ts`·`v5-types.ts`를 수정하지 않고 자기 소유 컨트롤러의 501 스텁 본문만 교체한다.

### 1.1 Safety 도메인 9개 (`apps/api/src/modules/safety/safety.controller.ts` → **V5-C**)

1. `POST /bookings/{id}/check-ins` — 시작/종료 6자리 코드 체크인 제출 (`201 CheckInRecord`)
2. `GET /bookings/{id}/check-ins/status` — 체크인 상태 및 창 안 6자리 코드 조회 (`200 CheckInStatusView`)
3. `POST /sessions/{id}/completion-confirmations` — 기존 `planned` → `active` 전환 (`{id}=bookingId`, `201 CompletionConfirmationRecord`)
4. `GET /bookings/{id}/completion-status` — 사후 상호 확인 상태 + 완료 앵커 조회 (`200 CompletionStatusView`)
5. `POST /bookings/{id}/change-requests` — 일정·장소 변경 요청 생성 (`201 BookingChangeRequest`)
6. `GET /bookings/{id}/change-requests` — 변경 요청 목록 (`200 { items }`)
7. `POST /bookings/{id}/change-requests/{requestId}/decision` — 상대방 승인/거절 (`200 BookingChangeRequest`)
8. `GET /admin/safety-queue` — 안전·분쟁 운영 대기열 조회 (`ops.dispute_resolution`, `200 { items }`)
9. `POST /admin/safety-queue/{id}/resolve` — 대기열 해결 (`ops.dispute_resolution`, `200 SafetyQueueItem`)

### 1.2 Classroom 도메인 13개 (`apps/api/src/modules/classroom/classroom.controller.ts` → **V5-D**)

10. `GET /bookings/{id}/room` — 예약 상태 파생 학습방 뷰 (`200 LearningRoomView`)
11. `GET /rooms/{roomId}/messages` — 메시지·스레드 목록 (`200 { items, nextCursor }`)
12. `POST /rooms/{roomId}/messages` — 메시지 작성 (`201 RoomMessage`)
13. `DELETE /rooms/{roomId}/messages/{messageId}` — 소프트 삭제 tombstone (`200 RoomMessage`)
14. `POST /rooms/{roomId}/messages/{messageId}/reactions` — `ack` 리액션 토글 (`201 RoomMessage`)
15. `GET /rooms/{roomId}/files` — 자료함 목록·검색 (`200 { items, nextCursor }`)
16. `POST /rooms/{roomId}/files` — 서버 경유 multipart 파일 업로드 (`201 RoomFile`)
17. `GET /rooms/{roomId}/files/{fileId}/download-url` — 서명 다운로드 URL 발급 (`200 { url, expiresAt }`)
18. `DELETE /rooms/{roomId}/files/{fileId}` — 업로더 본인 파일 삭제 (`200 RoomFile`)
19. `GET /rooms/{roomId}/records` — 체크리스트·Pin·용량 조회 (`200 RoomRecordsView`)
20. `PUT /rooms/{roomId}/records/checklist` — 체크리스트 갱신 (`200 RoomRecordsView`)
21. `POST /rooms/{roomId}/records/pins` — 메시지·자료 고정(최대 5개, `201 RoomPin`)
22. `DELETE /rooms/{roomId}/records/pins/{pinId}` — 고정 해제 (`200 { deleted: true }`)

---

## 2. 기존 스키마 보완 및 신규 오류 코드 14개

- **`SeasonBadge`**: `tierName` (`메이트|튜터|프로|펠로우|마스터`), `percentileLabel` (`활동 중|상위 40%|상위 15%|상위 5%|상위 1%`) 필드 추가, `tierLabel` 설명 `"표시 라벨(예: 마스터 · 상위 1%)"` 갱신. `tierCode` enum 및 `onChainTierCode`(1..5) 불변.
- **`Booking.status`**: `disputed` 추가 (`pending_payment | confirmed | completed | canceled | disputed`).
  - `apps/api/src/modules/booking/booking.types.ts` 및 `apps/web/src/lib/api/bookings.ts` union 갱신.
  - `apps/api/src/modules/booking/pg-booking.repository.ts` `toPgBookingStatus`/`fromPgBookingStatus`에 `disputed` ↔ `DISPUTED` 매핑 2줄 보완(PG enum `booking_status`에 이미 `DISPUTED` 존재).
- **`Course.askingPrice`**: 설명을 `"총 수업료(총액, KRW)"`로 갱신.
- **신규 오류 코드 14개** (`packages/contracts/openapi.yaml` `Error.code` enum ↔ `apps/api/src/common/errors.ts` `HTTP_STATUS_BY_CODE` 1:1):
  - `CHECKIN_CODE_INVALID` (400), `CHECKIN_WINDOW_CLOSED` (409), `CHECKIN_ALREADY_RECORDED` (409), `CHECKIN_TOO_EARLY` (409)
  - `CONTACT_INFO_BLOCKED` (422)
  - `ROOM_LOCKED` (403), `ROOM_ARCHIVED` (409), `ROOM_FROZEN` (409)
  - `FILE_TOO_LARGE` (413), `ROOM_STORAGE_QUOTA_EXCEEDED` (413), `UNSUPPORTED_FILE_TYPE` (415), `FILE_TYPE_MISMATCH` (415)
  - `MATCHING_RESTRICTED` (409), `CHANGE_REQUEST_NOT_PENDING` (409)
- **이벤트 계약 (`packages/contracts/events.yaml` v0.3.0)**: `booking.checkin_reminder`, `booking.completion_confirmed`, `booking.disputed`, `room.state_changed` 추가.

---

## 3. 공용 포트 · 정책 레지스트리 · 검색/연락처 유틸

| 파일 | 동결 내역 | 주 소비 트랙 |
|---|---|---|
| `apps/api/src/common/ports/object-storage.port.ts` | `ObjectStoragePort`, `OBJECT_STORAGE`, `StorageMode`, `resolveStorageMode(env)` (`staging`/`production` + `local` throw), 기본 용량·TTL 상수 | V5-D |
| `apps/api/src/common/ports/completion-anchor.port.ts` | `CompletionAnchorPort`, `CompletionAnchorReceipt`, `COMPLETION_ANCHOR`, `COMPLETION_ANCHOR_BASE_SEPOLIA_CHAIN_ID=84532`, `assertAllowedCompletionAnchorChainId` (메인넷 8453 거부), `computePseudoId`, `buildCompletionLeaf` | V5-C |
| `apps/api/src/common/ports/checkin.types.ts` | §7.1 Safety·Classroom 순수 DTO 타입 전체 | V5-C, V5-D |
| `apps/api/src/common/ports/season-badge.types.ts` | `SEASON_BADGE_NAMES`, `SEASON_BADGE_PERCENTILE_LABELS`, 각 메타에 `name`·`percentileLabel`·`displayLabel` 추가 (**`label` 기존값 보존 — 아래 §4 참조**) | V5-E |
| `apps/api/src/common/policy/policy-params.ts` | `getPolicyParams(env)` 중앙 레지스트리(`source: "env" \| "proposed-default"`), `staging`/`production` 미설정 시 즉시 throw, `POLICY_MIN_TOTAL_PRICE_KRW` 미정(`null`) | V5-C, V5-D |
| `apps/api/src/common/search/query-normalizer.ts` | 동의어 정리: `회귀 → ["회귀분석", "통계"]`, `파이썬 → ["python"]` (대칭 유지) | V5-B |
| `apps/api/src/common/search/search-policy.ts` | `SEARCH_MIN_SCORE=2`, `SEARCH_SUBJECT_FIELDS`, `SEARCH_MIN_QUERY_LENGTH=2` | V5-B |
| `apps/api/src/common/contact-filter/contact-filter.ts` | `detectContactInfo(text)`, `assertNoContactInfo(text)` (`CONTACT_INFO_BLOCKED` 422) | V5-C, V5-D |
| `apps/web/src/lib/api/v5-types.ts` + `api-client.ts` | 신규 API 요청·응답 웹 DTO 타입 동결, `DEVICE_ID_HEADER = "X-Device-Id"` | V5-C, V5-D, V5-E, V5-F |

---

## 4. 불변 계약 및 교차 트랙 호환 보장

1. **기존 서비스 공개 메서드 시그니처 불변**:
   - `BookingService.requireParticipant(bookingId, userId)`
   - `BookingService.getBookingDetail(bookingId, user)`
   - `CourseService.findById(id)`
   - `NegotiationService`, `BillingService`의 기존 공개 메서드 시그니처
   - 병렬 트랙(`V5-C`·`V5-D`)은 기존 시그니처를 깨지 않으며, `classroom` 모듈은 `BookingService`·`CourseService`만 주입하고 `safety` 모듈을 import하지 않는다.
2. **`SEASON_BADGE_TIER_META.displayLabel` vs `label` 분리**:
   - `apps/api/src/modules/badge-ledger/policy/season-badge-policy.ts`가 `SEASON_BADGE_TIER_META.*.label`로 `SEASON_BADGE_POLICY_V1_HASH`를 계산한다.
   - V5-0에서는 `label`(`"시즌 상위 1%"`~`"시즌 활동"`)을 보존하고 새 명칭 조합은 `displayLabel`(`"마스터 · 상위 1%"`~`"메이트 · 활동 중"`)과 `name`·`percentileLabel`로 제공한다.
   - 이로써 V5-0에서 기존 V4 테스트와 `policyHash`가 100% 유지되며, V5-E가 공개 배지 응답의 `tierLabel`을 `displayLabel`로 전환하고 `tierName`/`percentileLabel`을 추가한다.
3. **모듈 경계 강화 (`scripts/check-module-boundaries.mjs`)**:
   - B5 네트워크 허용 경로에 `^safety/(?:.*/)?anchor/` 추가.
   - `modules/classroom/**` ↔ `modules/safety/**` 상호 import 금지.
   - `@aws-sdk/*` import는 `apps/api/src/common/storage/**`에서만 허용.
   - `common/policy/**`, `common/contact-filter/**`에서 `modules/**` 런타임 import 및 `pg` import 금지.

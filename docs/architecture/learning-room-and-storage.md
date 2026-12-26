# 슬랙형 1:1 학습방 & 오브젝트 스토리지 아키텍처 (`learning-room-and-storage.md`)

> 트랙: **V5-D (`v5-d-learning-room-storage`)** · 근거: D-V51-6, D-V51-7, `docs/architecture/v5-contract-freeze.md`

---

## 1. 개요 및 경계 원칙

전공한시간의 슬랙형 1:1 학습방(`classroom` 모듈 + `/rooms/[bookingId]`)은 결제 확정 이후 학습자와 전공 튜터가 수업 자료, 스레드 대화, 커리큘럼 체크리스트, 고정 자료(Pin)를 안전하게 주고받는 비공개 공간이다.

### 모듈 경계 (고응집 · 저결합)
- `ClassroomModule`은 기존 `BookingModule`(`BookingService`), `CourseModule`(`CourseService`), 공용 `StorageModule`(`OBJECT_STORAGE`), `PgPersistenceModule`만 import한다.
- **`SafetyModule`을 절대 import하지 않는다.** 체크인 코드(`GET/POST /bookings/{id}/check-ins*`)와 원탭 완료 확인(`GET /bookings/{id}/completion-status`, `POST /sessions/{id}/completion-confirmations`)은 웹 화면(`/rooms/[bookingId]`)이 V5-C HTTP API와 동결 타입(`v5-types.ts`)으로 직접 호출한다.
- `@aws-sdk/*` 패키지 의존성은 `apps/api/src/common/storage/**` 내부로 엄격히 격리된다(CI G7 `B8` 규칙).

---

## 2. 예약 상태 연동 (`booking.status` → `LearningRoomState`)

학습방 상태는 별도 상태 기계를 복제하지 않고 예약의 단일 진실(`bookings.status`)에서 파생한다.

| `booking.status` | `LearningRoomView.state` | `roomId` | 허용 동작 | 쓰기 시 오류 코드 |
|---|---|---|---|---|
| `pending_payment` | `locked` | `null` | 결제 전 잠금 화면만 표시 | `403 ROOM_LOCKED` |
| `confirmed` | `active` | 추측 불가 난수(`rm_...`, 144-bit) 자동 생성 | 메시지·1단계 스레드·ack·파일 업로드/다운로드·체크리스트·Pin | — |
| `completed` | `archived` | 기존 `roomId` 유지 | 읽기 전용 아카이브 (열람·서명 다운로드 `200`, 재수강 CTA) | `409 ROOM_ARCHIVED` |
| `disputed` | `frozen` | 기존 `roomId` 유지 | 분쟁 스냅샷 동결 (당사자 편집·삭제 금지, 열람·다운로드 `200`) | `409 ROOM_FROZEN` |
| `canceled` | `archived` | 기존 `roomId` 유지 | **운영자만 열람** (`operator_view` 감사 로그 기록), 참여자 `403 FORBIDDEN` | `409 ROOM_ARCHIVED` |

- 비참여자의 모든 조회·작성 요청은 `403 FORBIDDEN`으로 차단된다.
- 운영자 열람 및 메시지·파일 삭제 내역은 `room_access_logs`에 기록되며, 메시지 소프트 삭제 시 화면에는 `"삭제된 메시지입니다."` tombstone만 표시하고 `room_messages.original_text` 및 감사 로그에 원문을 보존한다.

---

## 3. UI 3구획 구조 (`/rooms/[bookingId]`)

Calm v5 디자인 토큰을 사용하며, 채널 생성·봇·화상·DM 기능 없이 3개 구획을 고정한다.

1. **`#수업-채팅`**:
   - 메시지 목록·검색, 1단계 스레드 답글, 코드 블록 구문 렌더링 및 원클릭 복사, `✅ 확인(ack)` 리액션 토글, 본인 메시지 소프트 삭제.
   - 드래그&드롭 및 `Ctrl+V` 클립보드 파일 업로드 지원.
   - 메시지 본문에 연락처·카톡 ID·계좌번호 패턴 포함 시 `assertNoContactInfo`로 `422 CONTACT_INFO_BLOCKED` 차단.
2. **`#자료함`**:
   - 파일명·메모·보낸사람(`learner`/`tutor`)·기간 필터 검색.
   - 이미지(`jpg/jpeg/png/webp/heic`)·PDF·텍스트/코드 인라인 미리보기 및 서명 다운로드.
   - 업로더 본인 삭제(`active` 상태만).
3. **`#수업-기록`**:
   - V5-C HTTP API로 시작/종료 6자리 체크인 코드 표시·제출 및 `정상 진행했어요`/`문제가 있었어요` 원탭 확인.
   - 커리큘럼 체크리스트(방 최초 개설 시 수업 단원 자동 시드) 및 고정 자료 Pin(최대 5개).
   - 파일함 누적 용량 표시(`MB / 200MB`).
- 상단 고정 안내:
  - *"수업 시작 5분 전에 시작 코드가 표시돼요. 외부 메신저·직거래는 이용할 수 없어요."*
  - *"자료와 대화는 분쟁 시 증거로 보관됩니다."*
- 모바일(`360px` 이상): 하단 3탭(`#수업-채팅`, `#자료함`, `#수업-기록`)을 in-flow 탭바로 배치해 전역 플로팅 내비게이션과 겹치지 않으며 가로 오버플로 `0`을 보장한다.

---

## 4. ObjectStoragePort 및 어댑터 (`apps/api/src/common/storage/**`)

모든 파일 저장·조회·삭제는 `OBJECT_STORAGE` DI 토큰(`ObjectStoragePort`)을 통해서만 수행한다.

### 4.1 부팅 시 환경 검증 (`storage-config.ts`)
- `resolveStorageMode(env)`는 `APP_ENV`가 `staging` 또는 `production`일 때 `STORAGE_MODE=local`이면 **즉시 예외를 던져 서버 부팅을 거부**한다.
- `STORAGE_MODE=r2`일 때 `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` 중 하나라도 누락되면 즉시 부팅을 거부한다.
- 실제 과금 키·자격증명은 코드에 하드코딩하지 않으며, `.env.example`의 빈 스텁만 참조한다.

### 4.2 로컬 개발 어댑터 (`local-object-storage.adapter.ts`)
- 저장 경로: `STORAGE_LOCAL_DIR` (기본 `var/room-storage`, `.gitignore` 등록).
- 경로 탈출(`..`, 절대경로, NULL 바이트) 차단.
- 서명 다운로드 URL: 단기 만료 시각(`exp`)과 HMAC-SHA256 서명(`sig`)을 포함한 로컬 경로(`/rooms/{roomId}/files/{fileId}/download-url?download=1&exp=...&sig=...`)를 발급한다. 외부 공개 URL을 생성하지 않는다.

### 4.3 Cloudflare R2 어댑터 (`r2-object-storage.adapter.ts`)
- `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner` 사용.
- 엔드포인트: `R2_ENDPOINT` 또는 기본 `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com` (`region: "auto"`, `forcePathStyle: true`).
- **비공개 버킷 전용**: 업로드는 API 서버를 경유(`PutObjectCommand`)해 모든 보안 가드를 통과한 바이트만 저장하고, 다운로드는 `GetObjectCommand` 기반 단기 서명 URL(`STORAGE_SIGNED_URL_TTL_SECONDS`, 기본 300초)만 발급한다. `r2.dev` 등 공개 버킷 URL을 생성하지 않는다.
- 단위 테스트에서는 `client` 및 `presigner` 스텁을 주입해 외부 네트워크 호출 `0`건으로 검증한다.

---

## 5. 업로드 보안 가드 (`file-guard.ts` · `multipart-parser.ts`)

| 항목 | 규칙 | 오류 코드 |
|---|---|---|
| 단일 파일 크기 | `<= STORAGE_MAX_FILE_BYTES` (기본 20 MiB) | `413 FILE_TOO_LARGE` |
| 방 누적 용량 | `<= STORAGE_MAX_ROOM_BYTES` (기본 200 MiB) | `413 ROOM_STORAGE_QUOTA_EXCEEDED` |
| 확장자 화이트리스트 | `pdf, ppt, pptx, doc, docx, xls, xlsx, jpg, jpeg, png, webp, heic, txt, md, ipynb, py, java, c, cpp, sql, zip` (실행파일·스크립트 차단) | `415 UNSUPPORTED_FILE_TYPE` |
| 매직바이트·MIME 검증 | 확장자별 시그니처(PDF/PNG/JPEG/WEBP/HEIC/ZIP/OLE2/UTF-8 텍스트·JSON) + 실행 헤더(`MZ`/`ELF`/`Mach-O`) 차단 + MIME 일치 확인 | `415 FILE_TYPE_MISMATCH` |
| 메모 연락처 필터 | `note` 필드에 `assertNoContactInfo` 적용 | `422 CONTACT_INFO_BLOCKED` |

---

## 6. DB 스키마 & 저장소 (`db/migrations/0012_v5_1_learning_room_storage.sql`)

- 멱등 DDL(`CREATE TABLE IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS`)로 7개 테이블 생성:
  - `learning_rooms`, `room_messages`, `room_message_reactions`, `room_files`, `room_checklist_items`, `room_pins`, `room_access_logs`
- `ClassroomModule`은 `selectPersistenceAdapter` `useFactory` DI 패턴으로 `PERSISTENCE_MODE=memory`(기본 `InMemoryClassroomRepository`)와 `PERSISTENCE_MODE=postgres`(`PgClassroomRepository`, `PgPoolService` 전용)를 동일 동작으로 전환한다.

---

## 7. 운영 설정 및 비용 메모 (Cloudflare R2)

- Cloudflare R2는 **egress(다운로드 트래픽) 요금 0원** 구조로, 수업 자료(PDF·슬라이드·이미지) 반복 열람/다운로드가 많은 1:1 튜터링 워크로드에 적합하다.
- 운영 배포 전 사람이 설정할 환경 변수:
  - `STORAGE_MODE=r2`
  - `R2_ACCOUNT_ID`, `R2_BUCKET` (비공개 버킷), `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`
  - 필요 시 `R2_ENDPOINT`, `STORAGE_SIGNED_URL_TTL_SECONDS`, `STORAGE_MAX_FILE_BYTES`, `STORAGE_MAX_ROOM_BYTES`
- 아카이브 보존 기간(`POLICY_ARCHIVE_RETENTION_MONTHS`)은 미확정 파라미터이므로, 자동 삭제·콜드 전환 배치 로직은 활성화하지 않았다.

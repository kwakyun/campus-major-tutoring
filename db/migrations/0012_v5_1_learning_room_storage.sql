-- ===========================================================================
-- 전공한시간 마이그레이션 0012: V5.1 슬랙형 1:1 학습방 & 스토리지 (V5-D)
--
-- 대상:
--   1. learning_rooms: 예약(booking_id) 연동 추측 불가 난수 학습방
--   2. room_messages: 학습방 메시지·1단계 스레드·소프트 삭제 tombstone(원문 보존)
--   3. room_message_reactions: 확인 리액션(ack) 토글
--   4. room_files: 서버 경유 업로드 자료함 메타데이터(비공개 스토리지 키)
--   5. room_checklist_items: 커리큘럼 체크리스트
--   6. room_pins: 메시지·자료 고정(최대 5개)
--   7. room_access_logs: 운영자 열람 및 삭제 원문 감사 로그
--
-- 원칙:
--   - 멱등(IF NOT EXISTS) 보장 — db:migrate 2회 이상 재실행 안전
--   - 공개 버킷 URL을 저장하지 않고 비공개 object storage key만 저장
-- ===========================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. 학습방 메타
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS learning_rooms (
  id          TEXT PRIMARY KEY,
  booking_id  TEXT NOT NULL UNIQUE,
  opened_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  archived_at TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_learning_rooms_booking_id
  ON learning_rooms(booking_id);

-- ---------------------------------------------------------------------------
-- 2. 학습방 메시지 (1단계 스레드 + 소프트 삭제 원문 보존)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS room_messages (
  id                       TEXT PRIMARY KEY,
  room_id                  TEXT NOT NULL REFERENCES learning_rooms(id) ON DELETE CASCADE,
  parent_message_id        TEXT REFERENCES room_messages(id) ON DELETE CASCADE,
  author_role              TEXT NOT NULL CHECK (author_role IN ('learner', 'tutor', 'system')),
  author_user_id           TEXT NOT NULL,
  body_text                TEXT NOT NULL,
  original_text            TEXT NOT NULL,
  deleted                  BOOLEAN NOT NULL DEFAULT false,
  deleted_at               TIMESTAMPTZ,
  deleted_by               TEXT,
  attachment_file_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_room_messages_room_created
  ON room_messages(room_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_room_messages_parent
  ON room_messages(room_id, parent_message_id)
  WHERE parent_message_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 3. 학습방 메시지 확인 리액션 (ack)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS room_message_reactions (
  message_id    TEXT NOT NULL REFERENCES room_messages(id) ON DELETE CASCADE,
  room_id       TEXT NOT NULL REFERENCES learning_rooms(id) ON DELETE CASCADE,
  user_id       TEXT NOT NULL,
  reaction_type TEXT NOT NULL CHECK (reaction_type IN ('ack')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, user_id, reaction_type)
);

CREATE INDEX IF NOT EXISTS idx_room_message_reactions_room
  ON room_message_reactions(room_id, message_id);

-- ---------------------------------------------------------------------------
-- 4. 학습방 자료함 파일 메타데이터
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS room_files (
  id               TEXT PRIMARY KEY,
  room_id          TEXT NOT NULL REFERENCES learning_rooms(id) ON DELETE CASCADE,
  storage_key      TEXT NOT NULL UNIQUE,
  original_name    TEXT NOT NULL,
  extension        TEXT NOT NULL,
  size_bytes       BIGINT NOT NULL CHECK (size_bytes >= 0),
  mime_type        TEXT NOT NULL,
  uploader_role    TEXT NOT NULL CHECK (uploader_role IN ('learner', 'tutor')),
  uploader_user_id TEXT NOT NULL,
  note             TEXT,
  message_id       TEXT REFERENCES room_messages(id) ON DELETE SET NULL,
  preview_kind     TEXT NOT NULL CHECK (preview_kind IN ('image', 'pdf', 'text', 'none')),
  deleted          BOOLEAN NOT NULL DEFAULT false,
  deleted_at       TIMESTAMPTZ,
  uploaded_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_room_files_room_active
  ON room_files(room_id, deleted, uploaded_at DESC);

CREATE INDEX IF NOT EXISTS idx_room_files_message
  ON room_files(room_id, message_id)
  WHERE message_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 5. 커리큘럼 체크리스트
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS room_checklist_items (
  id         TEXT PRIMARY KEY,
  room_id    TEXT NOT NULL REFERENCES learning_rooms(id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  label      TEXT NOT NULL,
  done       BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_room_checklist_room_order
  ON room_checklist_items(room_id, sort_order ASC);

-- ---------------------------------------------------------------------------
-- 6. 고정 메시지·자료 (Pin, 방당 최대 5개)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS room_pins (
  id                TEXT PRIMARY KEY,
  room_id           TEXT NOT NULL REFERENCES learning_rooms(id) ON DELETE CASCADE,
  target_type       TEXT NOT NULL CHECK (target_type IN ('message', 'file')),
  target_id         TEXT NOT NULL,
  label             TEXT NOT NULL,
  pinned_by_role    TEXT NOT NULL CHECK (pinned_by_role IN ('learner', 'tutor')),
  pinned_by_user_id TEXT NOT NULL,
  pinned_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (room_id, target_type, target_id)
);

CREATE INDEX IF NOT EXISTS idx_room_pins_room_pinned
  ON room_pins(room_id, pinned_at DESC);

-- ---------------------------------------------------------------------------
-- 7. 학습방 접근·운영자 열람·삭제 원문 감사 로그
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS room_access_logs (
  id            TEXT PRIMARY KEY,
  room_id       TEXT,
  booking_id    TEXT NOT NULL,
  actor_user_id TEXT NOT NULL,
  actor_role    TEXT NOT NULL,
  action        TEXT NOT NULL,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_room_access_logs_booking
  ON room_access_logs(booking_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_room_access_logs_room
  ON room_access_logs(room_id, created_at DESC);

COMMIT;

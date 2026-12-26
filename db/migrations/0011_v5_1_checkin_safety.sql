-- ===========================================================================
-- 전공한시간 마이그레이션 0011: V5.1 체크인·3겹 안전망·노쇼·악용 방어·완료 앵커 (V5-C)
--
-- 대상:
--   0. admin_audit_logs.action_type 제약 확장 ('safety_queue_resolve')
--   1. safety_checkin_codes: 시작·종료 6자리 코드 해시(SHA-256) 및 노출 창 관리
--   2. safety_checkins: 참여자별 시작·종료 체크인 기록
--   3. safety_completion_confirmations: 사후 상호 원탭 완료 확인 기록
--   4. safety_completion_anchors: Base L2(84532) 하이브리드 완료 증명(PII 0)
--   5. booking_change_requests: 일정·장소 변경 요청 및 상대방 승인 이력
--   6. safety_queue_items: 안전·분쟁 운영 대기열(자동 완료·자동 환불 금지)
--   7. safety_notifications: 사전·직후 체크인 알림 레코드(3겹 안전망 1단계)
--   8. no_show_strikes: 튜터·학습자 노쇼 누적 제재 이력
--   9. abuse_signals: 워시 트레이딩 방어용 단말·IP 해시 신호(원본 미저장)
--
-- 원칙:
--   - 멱등(IF NOT EXISTS / DO $$ ... END $$) 보장 — db:migrate 2회 실행 안전
--   - 메인넷(chain_id=8453) CHECK 제약으로 DB 레벨 차단
-- ===========================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 0. admin_audit_logs action_type 제약 멱등 확장
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_conname TEXT;
BEGIN
  SELECT conname INTO v_conname
    FROM pg_constraint
   WHERE conrelid = 'admin_audit_logs'::regclass
     AND contype = 'c'
     AND pg_get_constraintdef(oid) LIKE '%action_type%'
   LIMIT 1;

  IF v_conname IS NOT NULL THEN
    EXECUTE format('ALTER TABLE admin_audit_logs DROP CONSTRAINT %I', v_conname);
  END IF;

  ALTER TABLE admin_audit_logs
    ADD CONSTRAINT admin_audit_logs_valid_action_type
    CHECK (
      action_type IN (
        'verification_review',
        'course_review',
        'review_moderation',
        'safety_queue_resolve'
      )
    );
END $$;

-- ---------------------------------------------------------------------------
-- 1. 시작·종료 체크인 코드(SHA-256 해시 + 파생 논스만 저장, 평문 코드 미저장)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS safety_checkin_codes (
  booking_id      TEXT NOT NULL,
  kind            TEXT NOT NULL CHECK (kind IN ('start', 'end')),
  code_hash       TEXT NOT NULL CHECK (code_hash ~ '^[0-9a-fA-F]{64}$'),
  code_nonce      TEXT NOT NULL,
  window_open_at  TIMESTAMPTZ NOT NULL,
  window_close_at TIMESTAMPTZ NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (booking_id, kind)
);

-- ---------------------------------------------------------------------------
-- 2. 참여자별 체크인 기록
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS safety_checkins (
  id            TEXT PRIMARY KEY,
  booking_id    TEXT NOT NULL,
  kind          TEXT NOT NULL CHECK (kind IN ('start', 'end')),
  user_id       TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('learner', 'tutor')),
  checked_in_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (booking_id, kind, user_id)
);

CREATE INDEX IF NOT EXISTS idx_safety_checkins_booking
  ON safety_checkins (booking_id, kind, checked_in_at ASC);

-- ---------------------------------------------------------------------------
-- 3. 사후 상호 원탭 완료 확인 기록
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS safety_completion_confirmations (
  id         TEXT PRIMARY KEY,
  booking_id TEXT NOT NULL,
  user_id    TEXT NOT NULL,
  role       TEXT NOT NULL CHECK (role IN ('learner', 'tutor')),
  decision   TEXT NOT NULL CHECK (decision IN ('positive', 'issue')),
  note       TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (booking_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_safety_completion_confirmations_booking
  ON safety_completion_confirmations (booking_id, updated_at DESC);

-- ---------------------------------------------------------------------------
-- 4. Base L2 하이브리드 완료 증명 앵커 (PII 0건, Base Sepolia 84532 전용)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS safety_completion_anchors (
  booking_id   TEXT PRIMARY KEY,
  mode         TEXT NOT NULL CHECK (mode IN ('off', 'dry-run', 'base-sepolia')),
  chain_id     INTEGER NOT NULL CHECK (chain_id = 84532),
  leaf_hash    TEXT NOT NULL CHECK (leaf_hash ~ '^0x[0-9a-fA-F]{64}$'),
  calldata     TEXT,
  tx_hash      TEXT CHECK (tx_hash IS NULL OR tx_hash ~ '^0x[0-9a-fA-F]{64}$'),
  explorer_url TEXT,
  anchored_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- 5. 일정·장소 변경 요청 (상대방 승인 시에만 booking 반영)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS booking_change_requests (
  id            TEXT PRIMARY KEY,
  booking_id    TEXT NOT NULL,
  requested_by  TEXT NOT NULL,
  status        TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'superseded')),
  proposed_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_at    TIMESTAMPTZ,
  decided_by    TEXT
);

CREATE INDEX IF NOT EXISTS idx_booking_change_requests_booking
  ON booking_change_requests (booking_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- 6. 안전·분쟁 운영 대기열 (자동 완료·자동 환불 금지)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS safety_queue_items (
  id                 TEXT PRIMARY KEY,
  booking_id         TEXT NOT NULL,
  kind               TEXT NOT NULL CHECK (
    kind IN (
      'checkin_missing',
      'completion_mismatch',
      'tutor_noshow',
      'learner_noshow',
      'change_abuse',
      'wash_trade'
    )
  ),
  state              TEXT NOT NULL CHECK (state IN ('open', 'resolved')),
  summary            TEXT NOT NULL,
  evidence_refs_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  opened_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at        TIMESTAMPTZ,
  resolution_json    JSONB
);

CREATE INDEX IF NOT EXISTS idx_safety_queue_items_state
  ON safety_queue_items (state, opened_at DESC);

CREATE INDEX IF NOT EXISTS idx_safety_queue_items_booking
  ON safety_queue_items (booking_id, opened_at DESC);

-- ---------------------------------------------------------------------------
-- 7. 체크인 사전·직후 알림 레코드 (3겹 안전망 1단계)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS safety_notifications (
  id            TEXT PRIMARY KEY,
  booking_id    TEXT NOT NULL,
  user_id       TEXT NOT NULL,
  kind          TEXT NOT NULL,
  scheduled_for TIMESTAMPTZ NOT NULL,
  message       TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_safety_notifications_booking
  ON safety_notifications (booking_id, scheduled_for ASC);

-- ---------------------------------------------------------------------------
-- 8. 노쇼 제재 이력 (strike ladder)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS no_show_strikes (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL,
  booking_id    TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('tutor', 'learner')),
  strike_number INTEGER NOT NULL CHECK (strike_number >= 1),
  action        TEXT NOT NULL,
  reason        TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_no_show_strikes_user
  ON no_show_strikes (user_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- 9. 워시 트레이딩·악용 방어 신호 (SHA-256 해시만 저장, 원본 단말/IP 미저장)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS abuse_signals (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL,
  booking_id    TEXT,
  signal_type   TEXT NOT NULL CHECK (
    signal_type IN ('device_hash', 'ip_hash', 'payment_method_hash', 'repeat_pair', 'change_abuse')
  ),
  signal_hash   TEXT NOT NULL,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_abuse_signals_type_hash
  ON abuse_signals (signal_type, signal_hash);

CREATE INDEX IF NOT EXISTS idx_abuse_signals_user
  ON abuse_signals (user_id, signal_type, created_at DESC);

COMMIT;

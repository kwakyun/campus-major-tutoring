-- ===========================================================================
-- 전공한시간 마이그레이션 0007: V4 PostgreSQL 영속화 스키마 보강 (W2-D)
--
-- 원칙:
--   - 기존 0001~0006 마이그레이션은 절대 수정하지 않는다.
--   - 모든 DDL은 멱등(IF NOT EXISTS / DO $$ ... END $$)으로 작성해
--     db:migrate 2회 이상 재실행 시 드리프트 0을 보장한다.
--   - learning_requests.total_budget_amount_krw를 멱등 추가해 W2-B(0008)와
--     독립적으로도 CI db-schema job이 통과하도록 보장한다.
-- ===========================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. users · auth_sessions 보강 (auth)
-- ---------------------------------------------------------------------------
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS identity_verification_status TEXT NOT NULL DEFAULT 'self_reported';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'users_valid_identity_verification_status'
  ) THEN
    ALTER TABLE users
      ADD CONSTRAINT users_valid_identity_verification_status
      CHECK (identity_verification_status IN ('self_reported', 'pending', 'verified', 'rejected'));
  END IF;
END $$;

-- 서명 세션 토큰 철회(revokeToken) 시 user_id 없이 token_id만으로 블랙리스트 기록 허용
ALTER TABLE auth_sessions
  ALTER COLUMN user_id DROP NOT NULL;

-- ---------------------------------------------------------------------------
-- 2. courses 심사 사유 보강 (course)
-- ---------------------------------------------------------------------------
ALTER TABLE courses
  ADD COLUMN IF NOT EXISTS review_reason TEXT;

-- ---------------------------------------------------------------------------
-- 3. tutor_availability_windows ISO 구간 보강 (availability)
-- ---------------------------------------------------------------------------
ALTER TABLE tutor_availability_windows
  ADD COLUMN IF NOT EXISTS start_at  TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS end_at    TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS start_raw TEXT,
  ADD COLUMN IF NOT EXISTS end_raw   TEXT;

-- ---------------------------------------------------------------------------
-- 4. learning_requests · waitlist_entries 보강 (matching)
-- ---------------------------------------------------------------------------
ALTER TABLE learning_requests
  ADD COLUMN IF NOT EXISTS total_budget_amount_krw BIGINT,
  ADD COLUMN IF NOT EXISTS matching_failure_reason TEXT,
  ADD COLUMN IF NOT EXISTS operator_note           TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_waitlist_active_per_request_learner
  ON waitlist_entries (learning_request_id, learner_id)
  WHERE status IN ('open', 'notified');

-- ---------------------------------------------------------------------------
-- 5. conversations · messages · proposals 보강 (negotiation)
-- ---------------------------------------------------------------------------
ALTER TABLE conversations
  ADD COLUMN IF NOT EXISTS course_title        TEXT,
  ADD COLUMN IF NOT EXISTS current_proposal_id UUID,
  ADD COLUMN IF NOT EXISTS current_version     INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS booking_id          UUID,
  ADD COLUMN IF NOT EXISTS status              TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS updated_at          TIMESTAMPTZ NOT NULL DEFAULT now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'conversations_valid_status'
  ) THEN
    ALTER TABLE conversations
      ADD CONSTRAINT conversations_valid_status
      CHECK (status IN ('active', 'agreed', 'closed'));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS messages (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id  UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id        TEXT NOT NULL,
  sender_role      TEXT NOT NULL CHECK (sender_role IN ('learner', 'tutor', 'system')),
  text             TEXT NOT NULL,
  proposal_id      UUID REFERENCES proposals(id) ON DELETE SET NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_messages_conversation_created
  ON messages (conversation_id, created_at ASC);

ALTER TABLE proposals
  ADD COLUMN IF NOT EXISTS agreed_by_learner   BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS agreed_by_tutor     BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS scheduled_start     TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS scheduled_end       TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS total_minutes       INTEGER,
  ADD COLUMN IF NOT EXISTS location            TEXT,
  ADD COLUMN IF NOT EXISTS agreed_price_amount BIGINT,
  ADD COLUMN IF NOT EXISTS learning_goal       TEXT,
  ADD COLUMN IF NOT EXISTS unit_breakdown_json JSONB NOT NULL DEFAULT '[]'::jsonb;

-- 동일 협의방에서 최종 합의(ACCEPTED)되는 제안서는 최대 1건만 허용
CREATE UNIQUE INDEX IF NOT EXISTS uq_proposals_one_accepted_per_conversation
  ON proposals (conversation_id)
  WHERE status = 'ACCEPTED';

-- ---------------------------------------------------------------------------
-- 6. bookings · booking_time_holds 보강 (booking — 1:N 정원·중복·충돌)
-- ---------------------------------------------------------------------------
ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS external_id                TEXT,
  ADD COLUMN IF NOT EXISTS course_id                  UUID REFERENCES courses(id),
  ADD COLUMN IF NOT EXISTS tutor_id                   UUID REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS learner_id                 UUID REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS scheduled_start            TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS scheduled_end              TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS total_minutes              INTEGER,
  ADD COLUMN IF NOT EXISTS location                   TEXT,
  ADD COLUMN IF NOT EXISTS agreed_price_amount        BIGINT,
  ADD COLUMN IF NOT EXISTS learning_goal              TEXT,
  ADD COLUMN IF NOT EXISTS payment_method             TEXT,
  ADD COLUMN IF NOT EXISTS receipt_no                 TEXT,
  ADD COLUMN IF NOT EXISTS paid_at                    TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS completed_at               TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS canceled_at                TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancel_reason              TEXT,
  ADD COLUMN IF NOT EXISTS freelancer_notice_accepted BOOLEAN;

CREATE UNIQUE INDEX IF NOT EXISTS uq_bookings_external_id
  ON bookings (external_id)
  WHERE external_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_bookings_tutor_id ON bookings (tutor_id);
CREATE INDEX IF NOT EXISTS idx_bookings_learner_id ON bookings (learner_id);

CREATE TABLE IF NOT EXISTS booking_time_holds (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  external_id         TEXT,
  tutor_id            UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_id           UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  learner_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  booking_id          UUID NOT NULL UNIQUE REFERENCES bookings(id) ON DELETE CASCADE,
  booking_external_id TEXT,
  start_at            TIMESTAMPTZ NOT NULL,
  end_at              TIMESTAMPTZ NOT NULL,
  start_raw           TEXT,
  end_raw             TEXT,
  time_range          TSTZRANGE GENERATED ALWAYS AS (tstzrange(start_at, end_at, '[)')) STORED,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT booking_time_holds_valid_range CHECK (end_at > start_at)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_booking_time_holds_same_slot_learner
  ON booking_time_holds (tutor_id, course_id, learner_id, start_at, end_at);

CREATE INDEX IF NOT EXISTS idx_booking_time_holds_tutor_range
  ON booking_time_holds USING gist (tutor_id, time_range);

-- ---------------------------------------------------------------------------
-- 7. payment_obligations · payment_transactions · settlements 보강 (billing)
-- ---------------------------------------------------------------------------
ALTER TABLE payment_obligations
  ADD COLUMN IF NOT EXISTS external_id         TEXT,
  ADD COLUMN IF NOT EXISTS booking_external_id TEXT,
  ADD COLUMN IF NOT EXISTS tutor_id            UUID REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS learner_fee_amount  BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS educator_fee_bps    INTEGER NOT NULL DEFAULT 1500,
  ADD COLUMN IF NOT EXISTS educator_fee_amount BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tutor_payout_amount BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS deposit_amount      BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tutor_tier          TEXT,
  ADD COLUMN IF NOT EXISTS base_fee_bps        INTEGER NOT NULL DEFAULT 1500,
  ADD COLUMN IF NOT EXISTS discount_bps        INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS effective_fee_bps   INTEGER NOT NULL DEFAULT 1500,
  ADD COLUMN IF NOT EXISTS domain_status       TEXT NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS updated_at          TIMESTAMPTZ NOT NULL DEFAULT now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'payment_obligations_valid_domain_status'
  ) THEN
    ALTER TABLE payment_obligations
      ADD CONSTRAINT payment_obligations_valid_domain_status
      CHECK (domain_status IN ('pending', 'authorized', 'captured', 'refunded', 'cancelled'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_obligations_booking_purpose
  ON payment_obligations (booking_id, purpose);

CREATE INDEX IF NOT EXISTS idx_payment_obligations_tutor_id
  ON payment_obligations (tutor_id, created_at DESC);

ALTER TABLE payment_transactions
  ADD COLUMN IF NOT EXISTS external_id         TEXT,
  ADD COLUMN IF NOT EXISTS booking_external_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_transactions_external_id
  ON payment_transactions (external_id)
  WHERE external_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_settlements_booking_id
  ON settlements (booking_id);

-- ---------------------------------------------------------------------------
-- 8. reviews · tutor_subscriptions 보강 (reviews, subscription)
-- ---------------------------------------------------------------------------
ALTER TABLE reviews
  ADD COLUMN IF NOT EXISTS learner_display_name TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS booking_external_id  TEXT;

ALTER TABLE tutor_subscriptions
  ADD COLUMN IF NOT EXISTS seq BIGSERIAL;

CREATE INDEX IF NOT EXISTS idx_tutor_subscriptions_user_seq
  ON tutor_subscriptions (user_id, seq DESC);

-- ---------------------------------------------------------------------------
-- 9. admin_audit_logs · idempotency_keys 신규 (admin, common)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  action_type  TEXT NOT NULL CHECK (action_type IN ('verification_review', 'course_review', 'review_moderation')),
  target_id    TEXT NOT NULL,
  reviewer_id  UUID NOT NULL REFERENCES users(id),
  decision     TEXT NOT NULL,
  reason       TEXT,
  reviewed_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_target_id
  ON admin_audit_logs (target_id, reviewed_at DESC);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_reviewed_at
  ON admin_audit_logs (reviewed_at DESC);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  cache_key    TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL,
  action       TEXT NOT NULL,
  idem_key     TEXT NOT NULL,
  body_hash    TEXT NOT NULL,
  result_json  JSONB NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at   TIMESTAMPTZ NOT NULL DEFAULT (now() + INTERVAL '24 hours')
);

CREATE INDEX IF NOT EXISTS idx_idempotency_keys_expires_at
  ON idempotency_keys (expires_at);

COMMIT;

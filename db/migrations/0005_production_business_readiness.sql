-- ===========================================================================
-- 전공한시간 마이그레이션 0005: 상용 비즈니스 영속화 준비
--
-- 대상:
--   1. operator_permission ENUM 확장 (ops.course_review, ops.content_moderation)
--   2. auth_credentials / auth_sessions (이메일 인증 및 세션 관리)
--   3. freelancer_consents (프리랜서 독립 지위 고지 동의 감사 기록)
--   4. chat_read_states (협의방별 마지막 읽음 시각)
--   5. payment_transactions (에스크로 결제·영수증·멱등키 원장)
--   6. reviews 테이블 상용 컬럼·자기거래 차단·1예약 1후기 제약 보강
--   7. course_review_audits (운영자 수업 심사 감사 로그)
-- ===========================================================================

-- ENUM 값 추가는 트랜잭션 블록 외부에서 실행한다 (PostgreSQL 15+ 호환)
ALTER TYPE operator_permission ADD VALUE IF NOT EXISTS 'ops.course_review';
ALTER TYPE operator_permission ADD VALUE IF NOT EXISTS 'ops.content_moderation';

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. 인증 자격 증명 & 세션
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS auth_credentials (
  user_id        UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email          TEXT NOT NULL UNIQUE,
  password_hash  TEXT NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS auth_sessions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token_id    TEXT NOT NULL UNIQUE,
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  TIMESTAMPTZ NOT NULL,
  revoked_at  TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT auth_sessions_valid_expiry CHECK (expires_at > created_at)
);

CREATE INDEX IF NOT EXISTS idx_auth_sessions_user_id ON auth_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_expires_at ON auth_sessions(expires_at) WHERE revoked_at IS NULL;

-- ---------------------------------------------------------------------------
-- 2. 프리랜서 지위 고지 동의 감사 기록
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS freelancer_consents (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  policy_version   TEXT NOT NULL,
  acknowledged_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, policy_version)
);

CREATE INDEX IF NOT EXISTS idx_freelancer_consents_user_id ON freelancer_consents(user_id);

-- ---------------------------------------------------------------------------
-- 3. 협의방 읽음 상태
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS chat_read_states (
  conversation_id  UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  user_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_read_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (conversation_id, user_id)
);

-- ---------------------------------------------------------------------------
-- 4. 에스크로 결제 트랜잭션 원장
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS payment_transactions (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id       UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  idempotency_key  TEXT NOT NULL UNIQUE,
  gateway_mode     TEXT NOT NULL CHECK (gateway_mode IN ('fake', 'test_escrow', 'pg_sandbox', 'pg_live')),
  payment_method   TEXT NOT NULL CHECK (payment_method IN ('card', 'bank_transfer', 'easy_pay', 'virtual_account', 'mock_escrow')),
  amount           BIGINT NOT NULL CHECK (amount >= 0),
  receipt_no       TEXT NOT NULL UNIQUE,
  status           TEXT NOT NULL CHECK (status IN ('authorized', 'captured', 'refunded', 'failed')),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payment_transactions_booking_id ON payment_transactions(booking_id);

-- ---------------------------------------------------------------------------
-- 5. 후기 테이블 상용 스키마 보강 (0002의 reviews 테이블 확장)
-- ---------------------------------------------------------------------------
ALTER TABLE reviews
  ADD COLUMN IF NOT EXISTS course_id   UUID REFERENCES courses(id),
  ADD COLUMN IF NOT EXISTS tutor_id    UUID REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS learner_id  UUID REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS tags_json   JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS comment     TEXT,
  ADD COLUMN IF NOT EXISTS is_hidden   BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS updated_at  TIMESTAMPTZ NOT NULL DEFAULT now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'reviews_no_self_review'
  ) THEN
    ALTER TABLE reviews
      ADD CONSTRAINT reviews_no_self_review
      CHECK (tutor_id IS NULL OR learner_id IS NULL OR tutor_id <> learner_id);
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_reviews_booking_id ON reviews(booking_id);
CREATE INDEX IF NOT EXISTS idx_reviews_course_visible ON reviews(course_id, is_hidden, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reviews_tutor_visible ON reviews(tutor_id, is_hidden, created_at DESC);

-- ---------------------------------------------------------------------------
-- 6. 운영자 수업 심사 감사 로그
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS course_review_audits (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id    UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  reviewer_id  UUID NOT NULL REFERENCES users(id),
  decision     TEXT NOT NULL CHECK (decision IN ('published', 'unpublished')),
  reason       TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_course_review_audits_course_id ON course_review_audits(course_id, created_at DESC);

COMMIT;

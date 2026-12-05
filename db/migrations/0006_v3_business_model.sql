-- ===========================================================================
-- 전공한시간 마이그레이션 0006: V3 비즈니스 모델 확장 영속화 준비
--
-- 대상:
--   1. courses 확장: category(7대 대분류), custom_topic(튜터 직접 입력), class_format(1:1 / 1:N)
--   2. tutor_tier_history: 튜터 등급별 누적 수수료 감면(2% / +3% / +5% -> 최종 10%) 이력
--   3. tutor_subscriptions: AI 커리큘럼 구성 유료 월구독 원장
--   4. course_textbook_exports: 추후 PDF 교재 생성 작업 이력
--   5. payment_obligations: 등급 감면 메타 컬럼(base_fee_bps, discount_bps, tutor_tier)
-- ===========================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. courses 테이블 V3 컬럼 보강
-- ---------------------------------------------------------------------------
ALTER TABLE courses
  ADD COLUMN IF NOT EXISTS category      TEXT,
  ADD COLUMN IF NOT EXISTS custom_topic  TEXT,
  ADD COLUMN IF NOT EXISTS class_format  TEXT NOT NULL DEFAULT 'one_on_one';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'courses_valid_class_format'
  ) THEN
    ALTER TABLE courses
      ADD CONSTRAINT courses_valid_class_format
      CHECK (class_format IN ('one_on_one', 'group'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'courses_valid_capacity'
  ) THEN
    ALTER TABLE courses
      ADD CONSTRAINT courses_valid_capacity
      CHECK (capacity IS NULL OR (capacity >= 1 AND capacity <= 20));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_courses_category ON courses(category);

-- ---------------------------------------------------------------------------
-- 2. 튜터 등급 및 수수료 감면 이력
--    기본 15%(1500bps) - 브론즈 2%(200) - 실버 누적 5%(500) - 골드 누적 10%(1000)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tutor_tier_history (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tier               TEXT NOT NULL CHECK (tier IN ('standard', 'bronze', 'silver', 'gold')),
  base_fee_bps       INTEGER NOT NULL DEFAULT 1500,
  discount_bps       INTEGER NOT NULL CHECK (discount_bps IN (0, 200, 500, 1000)),
  effective_fee_bps  INTEGER NOT NULL CHECK (effective_fee_bps >= 500 AND effective_fee_bps <= 1500),
  completed_count    INTEGER NOT NULL DEFAULT 0 CHECK (completed_count >= 0),
  avg_rating         NUMERIC(3, 2),
  evaluated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tutor_tier_history_user_id ON tutor_tier_history(user_id, evaluated_at DESC);

-- ---------------------------------------------------------------------------
-- 3. 튜터 월구독 (Pro Plan) 원장
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tutor_subscriptions (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_code             TEXT NOT NULL CHECK (plan_code IN ('free', 'pro_monthly')),
  status                TEXT NOT NULL CHECK (status IN ('active', 'canceled', 'expired')),
  monthly_price_krw     BIGINT NOT NULL DEFAULT 0 CHECK (monthly_price_krw >= 0),
  current_period_start  TIMESTAMPTZ,
  current_period_end    TIMESTAMPTZ,
  receipt_no            TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tutor_subscriptions_user_id ON tutor_subscriptions(user_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- 4. 추후 AI PDF 교재 내보내기 이력
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS course_textbook_exports (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id    UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  tutor_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status       TEXT NOT NULL CHECK (status IN ('queued', 'ready', 'failed')),
  storage_key  TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_course_textbook_exports_course_id ON course_textbook_exports(course_id, created_at DESC);

COMMIT;

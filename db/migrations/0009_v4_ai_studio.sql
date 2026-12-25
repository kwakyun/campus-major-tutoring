-- ===========================================================================
-- 전공한시간 마이그레이션 0009: V4 AI 스튜디오 (W2-E)
--
-- 대상:
--   1. ai_usage_events: 튜터별 AI 생성 사용량·토큰·비용·쿼터 차감 계측 원장
--   2. course_textbook_exports 보강: V4 상태 전이(rendering/qc_passed/qc_failed) 및 QC 메타 컬럼
-- ===========================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. AI 사용량 계측 이벤트 테이블 (멱등 생성)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ai_usage_events (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tutor_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  task               TEXT NOT NULL CHECK (
    task IN ('curriculum_draft', 'unit_content', 'textbook_qc_review', 'demand_cluster_label')
  ),
  usage_kind         TEXT CHECK (usage_kind IS NULL OR usage_kind IN ('curriculumDraft', 'textbook')),
  model_id           TEXT NOT NULL,
  input_tokens       INTEGER NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
  output_tokens      INTEGER NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  estimated_cost_krw NUMERIC(12, 4) NOT NULL DEFAULT 0 CHECK (estimated_cost_krw >= 0),
  cached             BOOLEAN NOT NULL DEFAULT false,
  succeeded          BOOLEAN NOT NULL DEFAULT false,
  billable           BOOLEAN NOT NULL DEFAULT false,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_events_tutor_created
  ON ai_usage_events(tutor_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ai_usage_events_tutor_billable
  ON ai_usage_events(tutor_id, usage_kind, succeeded, billable, created_at DESC);

-- ---------------------------------------------------------------------------
-- 2. course_textbook_exports V4 확장 (0006 테이블 기반 멱등 보강)
-- ---------------------------------------------------------------------------
ALTER TABLE course_textbook_exports
  ADD COLUMN IF NOT EXISTS file_name       TEXT,
  ADD COLUMN IF NOT EXISTS page_count      INTEGER,
  ADD COLUMN IF NOT EXISTS byte_length     BIGINT,
  ADD COLUMN IF NOT EXISTS engine_version  TEXT,
  ADD COLUMN IF NOT EXISTS qc_report       JSONB,
  ADD COLUMN IF NOT EXISTS failure_reason  TEXT;

DO $$
DECLARE
  constraint_name TEXT;
BEGIN
  SELECT conname INTO constraint_name
  FROM pg_constraint
  WHERE conrelid = 'course_textbook_exports'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%status%'
    AND conname <> 'course_textbook_exports_v4_status_check'
  LIMIT 1;

  IF constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE course_textbook_exports DROP CONSTRAINT %I', constraint_name);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'course_textbook_exports'::regclass
      AND conname = 'course_textbook_exports_v4_status_check'
  ) THEN
    ALTER TABLE course_textbook_exports
      ADD CONSTRAINT course_textbook_exports_v4_status_check
      CHECK (status IN ('queued', 'rendering', 'qc_passed', 'ready', 'qc_failed', 'failed'));
  END IF;
END $$;

COMMIT;

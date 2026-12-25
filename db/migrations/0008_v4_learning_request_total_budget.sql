-- ===========================================================================
-- 전공한시간 마이그레이션 0008: V4 학습 요청 총 지불 희망 금액(total_budget_amount_krw)
--
-- 대상:
--   - learning_requests.total_budget_amount_krw BIGINT 추가 (멱등)
--   - 레거시 budget_range_json 컬럼은 전환기 호환을 위해 유지(이름 변경·삭제 금지)
-- ===========================================================================

BEGIN;

ALTER TABLE learning_requests
  ADD COLUMN IF NOT EXISTS total_budget_amount_krw BIGINT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'learning_requests_total_budget_positive'
  ) THEN
    ALTER TABLE learning_requests
      ADD CONSTRAINT learning_requests_total_budget_positive
      CHECK (total_budget_amount_krw IS NULL OR total_budget_amount_krw >= 1);
  END IF;
END $$;

COMMIT;

-- ===========================================================================
-- 전공한시간 마이그레이션 0010: V4 시즌 배지 원장 (W2-F)
--
-- 대상:
--   0. operator_permission ENUM 확장 ('ops.badge_admin')
--   1. season_policy_versions: 시즌 정책 버전 및 canonical JSON policyHash
--   2. season_snapshots: 오프체인 시즌 스냅샷·어뷰징 보류(heldCount)·머클루트
--   3. season_badge_awards: 튜터별 시즌 배지 산정 결과·가명 ID·머클 리프/증명
--   4. season_anchor_receipts: Base Sepolia(84532) 온체인 앵커 영수증 원장
--   5. badge_admin_audit_logs: ops.badge_admin 관리자 감사 로그(누가·언제·무엇·사유)
--
-- 원칙:
--   - 멱등(IF NOT EXISTS) 보장
--   - V3 수수료 등급(tutor_tier_history)과 완전 분리
--   - 메인넷(chain_id=8453) CHECK 제약으로 DB 레벨에서도 차단
-- ===========================================================================

-- ENUM 값 추가는 트랜잭션 블록 외부에서 실행한다 (PostgreSQL 15+ 호환)
ALTER TYPE operator_permission ADD VALUE IF NOT EXISTS 'ops.badge_admin';

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. 시즌 정책 버전
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS season_policy_versions (
  version           TEXT PRIMARY KEY,
  policy_hash       TEXT NOT NULL UNIQUE CHECK (policy_hash ~ '^0x[0-9a-fA-F]{64}$'),
  canonical_json    JSONB NOT NULL,
  activation_min    INTEGER NOT NULL DEFAULT 30 CHECK (activation_min >= 1),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- 2. 시즌 스냅샷 원장
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS season_snapshots (
  snapshot_id           TEXT PRIMARY KEY,
  season_id             TEXT NOT NULL UNIQUE CHECK (season_id ~ '^[0-9]{4}-(S[12]|W)$'),
  season_id_on_chain    INTEGER NOT NULL CHECK (season_id_on_chain BETWEEN 1 AND 65535),
  season_label          TEXT NOT NULL,
  status                TEXT NOT NULL CHECK (status IN ('computed', 'anchored')),
  rehearsal             BOOLEAN NOT NULL DEFAULT true,
  activity_tutor_count  INTEGER NOT NULL DEFAULT 0 CHECK (activity_tutor_count >= 0),
  total_eligible        INTEGER NOT NULL DEFAULT 0 CHECK (total_eligible >= 0),
  held_count            INTEGER NOT NULL DEFAULT 0 CHECK (held_count >= 0),
  merkle_root           TEXT NOT NULL CHECK (merkle_root ~ '^0x[0-9a-fA-F]{64}$'),
  policy_version        TEXT NOT NULL REFERENCES season_policy_versions(version),
  policy_hash           TEXT NOT NULL CHECK (policy_hash ~ '^0x[0-9a-fA-F]{64}$'),
  distribution_json     JSONB NOT NULL DEFAULT '[]'::jsonb,
  held_tutors_json      JSONB NOT NULL DEFAULT '[]'::jsonb,
  computed_by           TEXT NOT NULL,
  computed_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_season_snapshots_status
  ON season_snapshots(status, computed_at DESC);

-- ---------------------------------------------------------------------------
-- 3. 튜터별 시즌 배지 수상 원장 (오프체인 전용 — 공개 API에 가명ID·증명 미노출)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS season_badge_awards (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  snapshot_id            TEXT NOT NULL REFERENCES season_snapshots(snapshot_id) ON DELETE CASCADE,
  season_id              TEXT NOT NULL CHECK (season_id ~ '^[0-9]{4}-(S[12]|W)$'),
  tutor_id               TEXT NOT NULL,
  tutor_pseudo_id        TEXT NOT NULL CHECK (tutor_pseudo_id ~ '^0x[0-9a-fA-F]{64}$'),
  tier_code              TEXT NOT NULL CHECK (
    tier_code IN ('SEASON_TOP_1', 'SEASON_TOP_5', 'SEASON_TOP_15', 'SEASON_TOP_40', 'SEASON_ACTIVE')
  ),
  on_chain_tier_code     SMALLINT NOT NULL CHECK (on_chain_tier_code BETWEEN 1 AND 5),
  rank_position          INTEGER NOT NULL CHECK (rank_position >= 1),
  rank_percentile        NUMERIC(5, 2) NOT NULL CHECK (rank_percentile > 0 AND rank_percentile <= 100),
  completed_count        INTEGER NOT NULL CHECK (completed_count >= 1),
  unique_learner_count   INTEGER NOT NULL CHECK (unique_learner_count >= 1),
  weighted_score         NUMERIC(12, 4) NOT NULL CHECK (weighted_score >= 0),
  requires_manual_review BOOLEAN NOT NULL DEFAULT false,
  merkle_leaf            TEXT NOT NULL CHECK (merkle_leaf ~ '^0x[0-9a-fA-F]{64}$'),
  merkle_proof_json      JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (season_id, tutor_id)
);

CREATE INDEX IF NOT EXISTS idx_season_badge_awards_tutor_id
  ON season_badge_awards(tutor_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_season_badge_awards_snapshot_id
  ON season_badge_awards(snapshot_id, rank_position ASC);

-- ---------------------------------------------------------------------------
-- 4. 온체인 앵커 영수증 원장 (Base Sepolia 84532 전용, 메인넷 8453 차단)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS season_anchor_receipts (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  season_id         TEXT NOT NULL UNIQUE REFERENCES season_snapshots(season_id) ON DELETE CASCADE,
  snapshot_id       TEXT NOT NULL REFERENCES season_snapshots(snapshot_id) ON DELETE CASCADE,
  chain_id          INTEGER NOT NULL CHECK (chain_id = 84532),
  contract_address  TEXT CHECK (contract_address IS NULL OR contract_address ~ '^0x[0-9a-fA-F]{40}$'),
  tx_hash           TEXT NOT NULL UNIQUE CHECK (tx_hash ~ '^0x[0-9a-fA-F]{64}$'),
  block_number      BIGINT,
  merkle_root       TEXT NOT NULL CHECK (merkle_root ~ '^0x[0-9a-fA-F]{64}$'),
  policy_hash       TEXT NOT NULL CHECK (policy_hash ~ '^0x[0-9a-fA-F]{64}$'),
  explorer_url      TEXT,
  recorded_by       TEXT NOT NULL,
  anchored_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- 5. 배지 관리자 감사 로그 (ops.badge_admin 분리 감사)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS badge_admin_audit_logs (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  action_type    TEXT NOT NULL CHECK (action_type IN ('season_snapshot', 'season_anchor')),
  season_id      TEXT NOT NULL CHECK (season_id ~ '^[0-9]{4}-(S[12]|W)$'),
  actor_id       TEXT NOT NULL,
  decision       TEXT NOT NULL,
  reason         TEXT,
  metadata_json  JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_badge_admin_audit_logs_season
  ON badge_admin_audit_logs(season_id, created_at DESC);

COMMIT;

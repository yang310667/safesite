-- SafeSite Day 4 — Governance, Human Review, Version Diff & Enhanced Query Logging Migration
-- Preserves 100% of existing official regulations, 643 articles, 23 verified requirements, and query logs.

-- ============================================================================
-- 1. Upgrade safety_requirements to support pending / approved / rejected / outdated
--    plus extraction source, regulation version tracking, and review audit notes
-- ============================================================================
CREATE TABLE IF NOT EXISTS safety_requirements_v4 (
  id TEXT PRIMARY KEY,
  regulation_id TEXT NOT NULL,
  pcode TEXT NOT NULL,
  article_id TEXT NOT NULL,
  article_no TEXT NOT NULL,
  paragraph_ref TEXT NOT NULL DEFAULT '',
  topic TEXT NOT NULL,
  work_type TEXT NOT NULL,
  equipment_type TEXT NOT NULL,
  requirement_item TEXT NOT NULL,
  operator TEXT NOT NULL
    CHECK (operator IN ('>=', '<=', '>', '<', '=', 'RANGE', 'REQUIREMENT')),
  numeric_value REAL,
  numeric_value_max REAL,
  unit TEXT NOT NULL DEFAULT '',
  applicable_conditions TEXT NOT NULL,
  exceptions TEXT NOT NULL DEFAULT '無明文例外條件',
  verbatim_excerpt TEXT NOT NULL,
  keywords TEXT NOT NULL DEFAULT '',
  review_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (review_status IN ('pending', 'approved', 'rejected', 'outdated', 'VERIFIED', 'PENDING_REVIEW', 'REJECTED', 'OUTDATED')),
  extracted_by TEXT NOT NULL DEFAULT 'HUMAN_CURATED',
  regulation_version TEXT NOT NULL DEFAULT '',
  verified_by TEXT,
  verified_at TEXT,
  review_note TEXT NOT NULL DEFAULT '',
  source_type TEXT NOT NULL DEFAULT 'NATIONAL_LAW',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (regulation_id) REFERENCES regulations(id) ON DELETE CASCADE,
  FOREIGN KEY (article_id) REFERENCES regulation_articles(id) ON DELETE CASCADE
);

INSERT INTO safety_requirements_v4 (
  id, regulation_id, pcode, article_id, article_no, paragraph_ref,
  topic, work_type, equipment_type, requirement_item, operator,
  numeric_value, numeric_value_max, unit, applicable_conditions, exceptions,
  verbatim_excerpt, keywords, review_status, extracted_by, regulation_version,
  verified_by, verified_at, review_note, source_type, created_at, updated_at
)
SELECT
  sr.id, sr.regulation_id, sr.pcode, sr.article_id, sr.article_no, sr.paragraph_ref,
  sr.topic, sr.work_type, sr.equipment_type, sr.requirement_item, sr.operator,
  sr.numeric_value, sr.numeric_value_max, sr.unit, sr.applicable_conditions, sr.exceptions,
  sr.verbatim_excerpt, sr.keywords,
  CASE sr.review_status
    WHEN 'VERIFIED' THEN 'approved'
    WHEN 'PENDING_REVIEW' THEN 'pending'
    WHEN 'REJECTED' THEN 'rejected'
    ELSE sr.review_status
  END,
  'HUMAN_CURATED',
  COALESCE((SELECT r.version_label FROM regulations r WHERE r.id = sr.regulation_id), ''),
  sr.verified_by, sr.verified_at, '', sr.source_type, sr.created_at, datetime('now')
FROM safety_requirements sr;

DROP TABLE safety_requirements;
ALTER TABLE safety_requirements_v4 RENAME TO safety_requirements;

CREATE INDEX IF NOT EXISTS idx_requirements_topic_review
  ON safety_requirements(topic, review_status);
CREATE INDEX IF NOT EXISTS idx_requirements_pcode_article
  ON safety_requirements(pcode, article_no);

-- Seed 3 AI-extracted candidate requirements strictly as 'pending' (NEVER auto-approved!)
INSERT OR IGNORE INTO safety_requirements (
  id, regulation_id, pcode, article_id, article_no, paragraph_ref,
  topic, work_type, equipment_type, requirement_item, operator,
  numeric_value, numeric_value_max, unit, applicable_conditions, exceptions,
  verbatim_excerpt, keywords, review_status, extracted_by, regulation_version,
  verified_by, verified_at, review_note, source_type
) VALUES
  (
    'REQ-AI-FIXED-LADDER-WALL', 'REG-N0060009', 'N0060009', 'N0060009-37', '第 37 條', '第 1 項第 3 款',
    '梯具與施工通道', '固定梯通行作業', '固定梯', '固定梯踏條與牆壁間淨距',
    '>=', 16.5, NULL, '公分',
    '雇主設置之固定梯應等間隔設置踏條，且踏條與牆壁間應保持 16.5 公分以上淨距，並設防止梯移位措施。',
    '高度超過二公尺之固定梯另應依第7款以下設置護籠或其他保護裝置。',
    '踏條與牆壁間應保持十六點五公分以上之淨距。',
    '固定梯 踏條 牆壁 淨距 16.5公分 十六點五公分',
    'pending', 'AI_EXTRACTED', 'MOJ-2026-06-30',
    NULL, NULL, '由系統規則與 AI 初步抽取，須經授權管理員核對原文後始可啟用。', 'NATIONAL_LAW'
  ),
  (
    'REQ-AI-WALKWAY-SLOPE', 'REG-N0060009', 'N0060009', 'N0060009-36', '第 36 條', '第 1 項第 2 款',
    '梯具與施工通道', '通道與跨橋通行', '架設通道／機械防護跨橋', '架設通道傾斜角度上限',
    '<=', 30, NULL, '度',
    '雇主架設之通道及機械防護跨橋傾斜應保持在 30 度以下；傾斜超過 15 度以上者並應設置踏條或防止溜滑措施。',
    '設置樓梯者，或其高度未滿二公尺而設置有扶手者，不在此限。',
    '傾斜應保持在三十度以下。但設置樓梯者或其高度未滿二公尺而設置有扶手者，不在此限。',
    '通道 施工通道 跨橋 傾斜 角度 30度 三十度 15度 踏條',
    'pending', 'AI_EXTRACTED', 'MOJ-2026-06-30',
    NULL, NULL, '由系統規則與 AI 初步抽取，須經授權管理員核對原文後始可啟用。', 'NATIONAL_LAW'
  ),
  (
    'REQ-AI-WORK-STAIR-WIDTH', 'REG-N0060009', 'N0060009', 'N0060009-29', '第 29 條', '第 1 項第 1 款',
    '梯具與施工通道', '工作場所通行', '工作用階梯', '工作用階梯最小寬度',
    '>=', 56, NULL, '公分',
    '原動機與鍋爐房中或機械四周通往工作台之工作用階梯，寬度不得小於 56 公分、斜度不得大於 60 度、梯級面深度不得小於 15 公分並應設適當扶手。',
    '無明文例外條件。',
    '其寬度不得小於五十六公分。二、斜度不得大於六十度。三、梯級面深度不得小於十五公分。四、應有適當之扶手。',
    '工作用階梯 階梯 樓梯 寬度 斜度 扶手 56公分 五十六公分 60度',
    'pending', 'AI_EXTRACTED', 'MOJ-2026-06-30',
    NULL, NULL, '由系統規則與 AI 初步抽取，須經授權管理員核對原文後始可啟用。', 'NATIONAL_LAW'
  );

-- ============================================================================
-- 2. Upgrade query_logs for anonymized query, retrieved articles, tokens,
--    4-category user feedback, and explicit 90-day retention expiration
-- ============================================================================
CREATE TABLE IF NOT EXISTS query_logs_v4 (
  id TEXT PRIMARY KEY,
  queried_at TEXT NOT NULL,
  topic_category TEXT NOT NULL DEFAULT 'GENERAL',
  anonymized_query TEXT NOT NULL DEFAULT '',
  retrieved_articles_json TEXT NOT NULL DEFAULT '[]',
  retrieval_success INTEGER NOT NULL DEFAULT 0,
  clarification_needed INTEGER NOT NULL DEFAULT 0,
  evidence_found INTEGER NOT NULL DEFAULT 0,
  response_status TEXT NOT NULL,
  response_time_ms INTEGER NOT NULL DEFAULT 0,
  prompt_tokens INTEGER NOT NULL DEFAULT 0,
  completion_tokens INTEGER NOT NULL DEFAULT 0,
  total_tokens INTEGER NOT NULL DEFAULT 0,
  user_feedback TEXT CHECK (
    user_feedback IS NULL OR
    user_feedback IN ('HELPFUL', 'NOT_HELPFUL', 'SUSPECTED_ERROR', 'MISSING_CONDITION')
  ),
  feedback_note TEXT NOT NULL DEFAULT '',
  expires_at TEXT NOT NULL DEFAULT ''
);

INSERT INTO query_logs_v4 (
  id, queried_at, topic_category, anonymized_query, retrieved_articles_json,
  retrieval_success, clarification_needed, evidence_found, response_status,
  response_time_ms, prompt_tokens, completion_tokens, total_tokens,
  user_feedback, feedback_note, expires_at
)
SELECT
  id, queried_at, topic_category, '', '[]',
  retrieval_success, clarification_needed, evidence_found, response_status,
  response_time_ms, 0, 0, 0,
  user_feedback, '', datetime(queried_at, '+90 days')
FROM query_logs;

DROP TABLE query_logs;
ALTER TABLE query_logs_v4 RENAME TO query_logs;

CREATE INDEX IF NOT EXISTS idx_query_logs_time
  ON query_logs(queried_at);
CREATE INDEX IF NOT EXISTS idx_query_logs_expires
  ON query_logs(expires_at);

-- ============================================================================
-- 3. Regulation Version Snapshots & Update Diff Queue (Governance & Rollback)
-- ============================================================================
CREATE TABLE IF NOT EXISTS regulation_versions (
  id TEXT PRIMARY KEY,
  regulation_id TEXT NOT NULL,
  pcode TEXT NOT NULL,
  regulation_name TEXT NOT NULL,
  version_label TEXT NOT NULL,
  modified_date TEXT,
  effective_date TEXT,
  effective_status TEXT NOT NULL DEFAULT 'EFFECTIVE',
  article_count INTEGER NOT NULL DEFAULT 0,
  source_url TEXT NOT NULL DEFAULT '',
  articles_snapshot_json TEXT NOT NULL DEFAULT '[]',
  is_active INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  activated_at TEXT,
  activated_by TEXT,
  FOREIGN KEY (regulation_id) REFERENCES regulations(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_reg_versions_pcode_active
  ON regulation_versions(pcode, is_active);

-- Seed initial active version records matching currently loaded official regulations
INSERT OR IGNORE INTO regulation_versions (
  id, regulation_id, pcode, regulation_name, version_label,
  modified_date, effective_date, effective_status, article_count,
  source_url, articles_snapshot_json, is_active, created_at, activated_at, activated_by
)
SELECT
  'VER-' || r.pcode || '-' || COALESCE(r.version_label, 'INIT'),
  r.id,
  r.pcode,
  r.name,
  r.version_label,
  r.modified_date,
  r.effective_date,
  r.effective_status,
  (SELECT COUNT(*) FROM regulation_articles a WHERE a.regulation_id = r.id),
  r.official_url,
  '[]',
  1,
  r.last_synced_at,
  r.last_synced_at,
  'SYSTEM_INITIAL_IMPORT'
FROM regulations r;

CREATE TABLE IF NOT EXISTS regulation_update_diffs (
  id TEXT PRIMARY KEY,
  pcode TEXT NOT NULL,
  regulation_name TEXT NOT NULL,
  from_version TEXT NOT NULL,
  to_version TEXT NOT NULL,
  new_modified_date TEXT,
  new_effective_date TEXT,
  new_effective_status TEXT NOT NULL DEFAULT 'PENDING_CONFIRMATION',
  source_url TEXT NOT NULL DEFAULT '',
  added_count INTEGER NOT NULL DEFAULT 0,
  modified_count INTEGER NOT NULL DEFAULT 0,
  removed_count INTEGER NOT NULL DEFAULT 0,
  diff_summary_json TEXT NOT NULL DEFAULT '{}',
  affected_requirement_ids_json TEXT NOT NULL DEFAULT '[]',
  candidate_articles_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'PENDING_REVIEW'
    CHECK (status IN ('PENDING_REVIEW', 'APPLIED', 'REJECTED', 'ROLLED_BACK')),
  checked_at TEXT NOT NULL,
  checked_by TEXT NOT NULL DEFAULT 'ADMIN_MANUAL',
  reviewed_by TEXT,
  reviewed_at TEXT,
  review_note TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_update_diffs_status
  ON regulation_update_diffs(status, checked_at);

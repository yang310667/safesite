-- SafeSite Day 3 — Cloudflare D1 Initial Schema Migration
-- Supports official Taiwan government regulations + future multi-source extensibility
-- (NATIONAL_LAW | OWNER_STANDARD | CONTRACTOR_RULE | SITE_SOP)

CREATE TABLE IF NOT EXISTS regulations (
  id TEXT PRIMARY KEY,
  pcode TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  source_type TEXT NOT NULL DEFAULT 'NATIONAL_LAW',
  official_url TEXT NOT NULL,
  modified_date TEXT,
  effective_date TEXT,
  effective_note TEXT NOT NULL DEFAULT '',
  version_label TEXT NOT NULL DEFAULT '',
  effective_status TEXT NOT NULL DEFAULT 'PENDING_CONFIRMATION'
    CHECK (effective_status IN ('EFFECTIVE', 'NOT_YET_EFFECTIVE', 'ABOLISHED', 'PENDING_CONFIRMATION')),
  last_synced_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS regulation_articles (
  id TEXT PRIMARY KEY,
  regulation_id TEXT NOT NULL,
  pcode TEXT NOT NULL,
  chapter TEXT NOT NULL DEFAULT '',
  article_no TEXT NOT NULL,
  article_no_normalized TEXT NOT NULL,
  paragraphs_json TEXT NOT NULL DEFAULT '[]',
  full_text TEXT NOT NULL,
  topic_tags TEXT NOT NULL DEFAULT '[]',
  official_url TEXT NOT NULL,
  effective_status TEXT NOT NULL DEFAULT 'PENDING_CONFIRMATION'
    CHECK (effective_status IN ('EFFECTIVE', 'NOT_YET_EFFECTIVE', 'ABOLISHED', 'PENDING_CONFIRMATION')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (regulation_id) REFERENCES regulations(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_articles_pcode_no
  ON regulation_articles(pcode, article_no_normalized);
CREATE INDEX IF NOT EXISTS idx_articles_reg_status
  ON regulation_articles(regulation_id, effective_status);

CREATE TABLE IF NOT EXISTS safety_requirements (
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
  review_status TEXT NOT NULL DEFAULT 'PENDING_REVIEW'
    CHECK (review_status IN ('VERIFIED', 'PENDING_REVIEW', 'REJECTED')),
  verified_by TEXT,
  verified_at TEXT,
  source_type TEXT NOT NULL DEFAULT 'NATIONAL_LAW',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (regulation_id) REFERENCES regulations(id) ON DELETE CASCADE,
  FOREIGN KEY (article_id) REFERENCES regulation_articles(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_requirements_topic_review
  ON safety_requirements(topic, review_status);
CREATE INDEX IF NOT EXISTS idx_requirements_pcode_article
  ON safety_requirements(pcode, article_no);

CREATE TABLE IF NOT EXISTS regulation_aliases (
  id TEXT PRIMARY KEY,
  colloquial_term TEXT NOT NULL UNIQUE,
  official_term TEXT NOT NULL,
  topic TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_aliases_colloquial
  ON regulation_aliases(colloquial_term);

CREATE TABLE IF NOT EXISTS query_logs (
  id TEXT PRIMARY KEY,
  queried_at TEXT NOT NULL,
  topic_category TEXT NOT NULL DEFAULT 'GENERAL',
  retrieval_success INTEGER NOT NULL DEFAULT 0,
  clarification_needed INTEGER NOT NULL DEFAULT 0,
  evidence_found INTEGER NOT NULL DEFAULT 0,
  response_status TEXT NOT NULL,
  response_time_ms INTEGER NOT NULL DEFAULT 0,
  user_feedback TEXT CHECK (user_feedback IS NULL OR user_feedback IN ('HELPFUL', 'NOT_HELPFUL'))
);

CREATE INDEX IF NOT EXISTS idx_query_logs_time
  ON query_logs(queried_at);

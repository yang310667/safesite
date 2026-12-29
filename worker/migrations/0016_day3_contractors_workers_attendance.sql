-- SafeSite Mobile Day 3 — Contractors, Workers, Qualifications & Attendance Schema
-- Non-Destructive Migration (Preserves all regulation, risk assessment, AI eval & Day 2 photo tables).
-- Privacy & Security:
--   - All seeded entities are 100% fictional Demo data (is_demo = 1).
--   - Strictly NO National IDs, personal mobile numbers, or certificate photos stored or exposed.
--   - Partial unique index guarantees at most ONE active ON_SITE attendance record per worker.

CREATE TABLE IF NOT EXISTS contractors (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  company_name TEXT NOT NULL,
  engineering_category TEXT NOT NULL,
  scope_of_work TEXT NOT NULL,
  primary_zone_id TEXT NOT NULL,
  primary_zone_name TEXT NOT NULL,
  contact_person TEXT NOT NULL,
  contact_office_ext TEXT NOT NULL DEFAULT '',
  safety_officer_name TEXT NOT NULL DEFAULT '',
  contract_period TEXT NOT NULL DEFAULT '',
  safety_status TEXT NOT NULL DEFAULT 'NORMAL' CHECK (
    safety_status IN ('NORMAL', 'CAUTION', 'ALERT')
  ),
  pending_defect_count INTEGER NOT NULL DEFAULT 0,
  closed_defect_count INTEGER NOT NULL DEFAULT 0,
  defects_summary_json TEXT NOT NULL DEFAULT '[]',
  is_demo INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_contractors_zone ON contractors(primary_zone_id);
CREATE INDEX IF NOT EXISTS idx_contractors_status ON contractors(safety_status);

CREATE TABLE IF NOT EXISTS contractor_project_assignments (
  id TEXT PRIMARY KEY,
  contractor_id TEXT NOT NULL REFERENCES contractors(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL DEFAULT 'PROJ-DEMO-01',
  project_name TEXT NOT NULL,
  zone_id TEXT NOT NULL,
  zone_name TEXT NOT NULL,
  work_scope TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'COMPLETED', 'SUSPENDED')),
  is_demo INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_cpa_contractor_zone ON contractor_project_assignments(contractor_id, zone_id);

CREATE TABLE IF NOT EXISTS workers (
  id TEXT PRIMARY KEY,
  worker_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  contractor_id TEXT NOT NULL REFERENCES contractors(id) ON DELETE CASCADE,
  trade TEXT NOT NULL,
  assigned_zone_id TEXT NOT NULL,
  assigned_zone_name TEXT NOT NULL,
  is_entry_banned INTEGER NOT NULL DEFAULT 0,
  ban_reason TEXT NOT NULL DEFAULT '',
  missing_basic_docs INTEGER NOT NULL DEFAULT 0,
  is_demo INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_workers_contractor ON workers(contractor_id);
CREATE INDEX IF NOT EXISTS idx_workers_zone ON workers(assigned_zone_id);
CREATE INDEX IF NOT EXISTS idx_workers_name ON workers(name);

CREATE TABLE IF NOT EXISTS worker_training (
  id TEXT PRIMARY KEY,
  worker_id TEXT NOT NULL REFERENCES workers(id) ON DELETE CASCADE,
  course_name TEXT NOT NULL,
  course_type TEXT NOT NULL CHECK (
    course_type IN ('GENERAL_SAFETY', 'HAZARD_BRIEFING', 'SPECIAL_WORK')
  ),
  hours INTEGER NOT NULL DEFAULT 6,
  completed_date TEXT NOT NULL,
  expires_at TEXT,
  status TEXT NOT NULL DEFAULT 'VALID' CHECK (
    status IN ('VALID', 'EXPIRING_SOON', 'EXPIRED', 'INCOMPLETE')
  ),
  is_demo INTEGER NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_worker_training_worker ON worker_training(worker_id);

CREATE TABLE IF NOT EXISTS worker_certificates (
  id TEXT PRIMARY KEY,
  worker_id TEXT NOT NULL REFERENCES workers(id) ON DELETE CASCADE,
  cert_type TEXT NOT NULL,
  cert_name TEXT NOT NULL,
  issued_date TEXT NOT NULL,
  expiry_date TEXT,
  status TEXT NOT NULL DEFAULT 'VALID' CHECK (
    status IN ('VALID', 'EXPIRING_SOON', 'EXPIRED', 'PENDING_REVIEW')
  ),
  is_demo INTEGER NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_worker_certs_worker ON worker_certificates(worker_id);

CREATE TABLE IF NOT EXISTS attendance_records (
  id TEXT PRIMARY KEY,
  worker_id TEXT NOT NULL REFERENCES workers(id) ON DELETE CASCADE,
  contractor_id TEXT NOT NULL REFERENCES contractors(id) ON DELETE CASCADE,
  zone_id TEXT NOT NULL,
  zone_name TEXT NOT NULL,
  check_in_at TEXT NOT NULL,
  check_in_date_taipei TEXT NOT NULL,
  check_out_at TEXT,
  status TEXT NOT NULL CHECK (status IN ('ON_SITE', 'CHECKED_OUT')),
  idempotency_key TEXT UNIQUE,
  checkout_idempotency_key TEXT UNIQUE,
  operated_by TEXT NOT NULL DEFAULT 'DEMO_SEED',
  note TEXT NOT NULL DEFAULT '',
  is_demo INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Database-level uniqueness guard: prevents concurrent/double check-ins for the same worker
CREATE UNIQUE INDEX IF NOT EXISTS idx_attendance_one_active_per_worker
  ON attendance_records(worker_id)
  WHERE status = 'ON_SITE';

CREATE INDEX IF NOT EXISTS idx_attendance_date_status ON attendance_records(check_in_date_taipei, status);
CREATE INDEX IF NOT EXISTS idx_attendance_worker_time ON attendance_records(worker_id, check_in_at DESC);
CREATE INDEX IF NOT EXISTS idx_attendance_contractor ON attendance_records(contractor_id, status);

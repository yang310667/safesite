-- SafeSite Day 8 Migration 0022: Enterprise IAM, Fine-Grained RBAC, Regional/Project/Contractor Scopes,
-- One-Time Password Reset Tokens, Login History & Audit Log Extensions.
--
-- Non-Destructive Migration Rules:
--   1. Reuses existing tables from 0015 (`regions`, `roles`, `users`, `user_region_assignments`,
--      `sessions`, `auth_audit_logs`) without dropping or truncating any existing data.
--   2. Preserves 100% of existing regulations, professional KB, ESG, risk, photo, contractor, worker,
--      and attendance tables and rows.
--   3. All new constraints, foreign keys, unique constraints, and indexes are created safely.
--   4. Strictly NO production admin passwords or secrets are embedded in this migration.

-- ============================================================================
-- 1. Projects (工地主檔 — Region -> Project -> Contractor -> Worker/Case)
-- ============================================================================
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  region_id TEXT NOT NULL REFERENCES regions(id),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  location TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'COMPLETED', 'INACTIVE')),
  is_demo INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_projects_region ON projects(region_id, status);

INSERT OR IGNORE INTO projects (id, region_id, code, name, location, status, is_demo, created_at) VALUES
  ('SITE-FAB-X1', 'NORTH', 'PRJ-N-01', '新竹先進製程晶圓廠新建工程 (Fab-X1)', '新竹科學園區擴建基地北側 B2 區', 'ACTIVE', 1, '2026-12-29T00:00:00.000Z'),
  ('SITE-FAB-X2', 'NORTH', 'PRJ-N-02', '新竹動力廠務與純水系統二期工程 (Fab-X2)', '新竹科學園區擴建基地北側 B4 區', 'ACTIVE', 1, '2026-12-30T00:00:00.000Z'),
  ('SITE-CENTRAL-FAB2', 'CENTRAL', 'PRJ-C-01', '台中精密封測與廠務擴建工程 (Fab-C2)', '中部科學園區后里基地 C3 區', 'ACTIVE', 1, '2026-12-29T00:00:00.000Z'),
  ('SITE-CENTRAL-C3', 'CENTRAL', 'PRJ-C-02', '台中冰水機房與戶外管橋工程 (Fab-C3)', '中部科學園區后里基地 C5 區', 'ACTIVE', 1, '2026-12-30T00:00:00.000Z'),
  ('SITE-SOUTH-FAB3', 'SOUTH', 'PRJ-S-01', '台南先進微影廠房統包工程 (Fab-S3)', '南部科學園區特定區南側 S1 區', 'ACTIVE', 1, '2026-12-29T00:00:00.000Z'),
  ('SITE-SOUTH-S4', 'SOUTH', 'PRJ-S-02', '台南超純水與特氣供應棟工程 (Fab-S4)', '南部科學園區特定區南側 S3 區', 'ACTIVE', 1, '2026-12-30T00:00:00.000Z');

-- ============================================================================
-- 2. Extend Roles + Three-Tier Safety Role Mapping (Business vs IT IAM)
-- ============================================================================
INSERT OR IGNORE INTO roles (code, name, description, permissions_json) VALUES
  ('GENERAL_USER', '一般人員', '可使用 AI 工安法規快查與查閱個人進場資訊，無法管理帳號或存取他廠受限資料', '["ASSIGNED_REGIONS","PAGE_HOME","PAGE_REGULATIONS","PAGE_ATTENDANCE_SELF","DATA_READ_SELF"]'),
  ('DEMO_GUEST', 'Demo 訪客', '僅限隔離之示範區域資料與受控示範操作，不得存取正式帳號、正式個資或私有 R2 檔案', '["ASSIGNED_REGIONS","DEMO_SANDBOX_ONLY","PAGE_HOME","PAGE_REGULATIONS","PAGE_PHOTOS","PAGE_CONTRACTORS","PAGE_ATTENDANCE","DATA_READ_DEMO"]');

-- Explicitly document & persist the mapping between IT IAM Roles and Three-Tier Safety Management Roles
CREATE TABLE IF NOT EXISTS role_safety_tier_mappings (
  role_code TEXT PRIMARY KEY REFERENCES roles(code) ON DELETE CASCADE,
  iam_role_name TEXT NOT NULL,
  safety_tier_code TEXT NOT NULL,
  safety_tier_name TEXT NOT NULL,
  business_responsibility TEXT NOT NULL,
  is_demo_only INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO role_safety_tier_mappings (
  role_code, iam_role_name, safety_tier_code, safety_tier_name, business_responsibility, is_demo_only
) VALUES
  ('SUPER_ADMIN', '系統管理員', 'SYSTEM_GOVERNANCE', '資訊系統治理層（非單一工地業務角色）', '全區域系統設定、帳號生命週期、角色權限分配與稽核管理', 0),
  ('REGION_ADMIN', '區域管理員', 'TIER_2_REGIONAL', '第二級：區域安全管理中心主管', '授權區域及工地之帳號管理、安全績效督導與案件覆核', 0),
  ('SAFETY_OFFICER', '工安人員', 'TIER_2', '第二級：安全管理中心／專任工安人員', '授權工地巡檢、風險評估、高風險作業許可審核、缺失追蹤與進場查核', 0),
  ('CONTRACTOR', '承攬商', 'TIER_1', '第一級：主承攬商／協力商安全管理窗口', '所屬公司人員名單、工地改善照片上傳、缺失改善回報與施工申請', 0),
  ('GENERAL_USER', '一般人員', 'FIELD_WORKER', '現場作業人員（非管理職）', 'AI 工安法規快查、工安專業知識查閱與個人進場資格檢視', 0),
  ('VIEWER', '唯讀督導', 'TIER_3', '第三級：業主安全衛生環境督導（唯讀）', '授權區域 ESG 績效、案件與報表唯讀督導，不介入現場資料異動', 0),
  ('DEMO_GUEST', 'Demo 訪客', 'DEMO_SANDBOX', '示範沙盒體驗（非正式業務角色）', '北／中／南區隔離示範資料瀏覽與受控 Demo 操作，嚴格禁止存取正式資料', 1);

-- ============================================================================
-- 3. Fine-Grained Permissions & Role-Permission Matrix (7 Control Dimensions)
-- ============================================================================
CREATE TABLE IF NOT EXISTS permissions (
  code TEXT PRIMARY KEY,
  category TEXT NOT NULL CHECK (
    category IN (
      'PAGE_ACCESS',
      'DATA_READ',
      'DATA_CREATE',
      'DATA_UPDATE',
      'CASE_APPROVE',
      'REPORT_EXPORT',
      'SYSTEM_SETTINGS'
    )
  ),
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT ''
);

INSERT OR IGNORE INTO permissions (code, category, name, description) VALUES
  -- 1. 頁面存取 (PAGE_ACCESS)
  ('PAGE_HOME', 'PAGE_ACCESS', '存取首頁與 ESG 儀表板', '可檢視授權區域之首頁與 ESG 安全績效'),
  ('PAGE_REGULATIONS', 'PAGE_ACCESS', '存取 AI 法規與知識庫', '可使用共用 AI 法規快查與公開工安專業知識庫'),
  ('PAGE_PHOTOS', 'PAGE_ACCESS', '存取工地照片紀錄', '可檢視授權範圍內之工地照片紀錄'),
  ('PAGE_CONTRACTORS', 'PAGE_ACCESS', '存取承攬商管理', '可檢視授權範圍內之承攬商清單與明細'),
  ('PAGE_ATTENDANCE', 'PAGE_ACCESS', '存取人員與進場管理', '可檢視人員清單、QR Code 查核與進出場紀錄'),
  ('PAGE_ATTENDANCE_SELF', 'PAGE_ACCESS', '存取個人進場資訊', '僅可檢視自身進場與資格狀態'),
  ('PAGE_RISK', 'PAGE_ACCESS', '存取風險評估與許可', '可檢視授權範圍之風險評估與高風險作業'),
  ('PAGE_SETTINGS', 'PAGE_ACCESS', '存取系統設定與帳號管理', '可進入系統設定管理帳號與規則'),
  ('PAGE_AUDIT', 'PAGE_ACCESS', '存取操作稽核頁面', '可查閱系統登入與操作稽核紀錄'),
  -- 2. 資料查閱 (DATA_READ)
  ('DATA_READ_ALL_REGIONS', 'DATA_READ', '查閱全區域資料', '可跨北、中、南全部區域查詢資料'),
  ('DATA_READ_REGION', 'DATA_READ', '查閱授權區域與工地資料', '僅可查閱已指派區域與工地之資料'),
  ('DATA_READ_OWN_CONTRACTOR', 'DATA_READ', '查閱所屬承攬商資料', '僅可查閱自身綁定承攬商之人員、照片與案件'),
  ('DATA_READ_SELF', 'DATA_READ', '查閱個人資料', '僅可查閱個人進場紀錄與基本資料'),
  ('DATA_READ_OWNER_KB', 'DATA_READ', '查閱業主內部規範庫', '正式授權人員始可查閱受限之業主內部規範'),
  ('DATA_READ_DEMO', 'DATA_READ', '查閱隔離示範資料', '僅限查閱 is_demo=1 之隔離示範資料'),
  -- 3. 資料新增 (DATA_CREATE)
  ('DATA_CREATE_PHOTO', 'DATA_CREATE', '新增工地照片紀錄', '可上傳工地照片與建立改善前後對照'),
  ('DATA_CREATE_ATTENDANCE', 'DATA_CREATE', '建立人員進出場紀錄', '可執行現場人員確認進場與離場'),
  ('DATA_CREATE_RISK', 'DATA_CREATE', '新增風險評估與缺失', '可建立風險評估案件與工安缺失'),
  -- 4. 資料修改 (DATA_UPDATE)
  ('DATA_UPDATE_PHOTO', 'DATA_UPDATE', '修改照片與備註', '可修改授權範圍內之照片說明與分類'),
  ('DATA_UPDATE_RISK', 'DATA_UPDATE', '修改案件與改善回報', '可更新缺失改善說明或案件進度'),
  -- 5. 案件審核 (CASE_APPROVE)
  ('CASE_APPROVE', 'CASE_APPROVE', '審核許可與複查結案', '可核准高風險作業許可、缺失複查與風險複評'),
  -- 6. 報表匯出 (REPORT_EXPORT)
  ('REPORT_EXPORT', 'REPORT_EXPORT', '匯出統計與工安報表', '可匯出授權區域之安全績效與稽核報表'),
  -- 7. 系統設定 (SYSTEM_SETTINGS)
  ('SYSTEM_MANAGE_USERS', 'SYSTEM_SETTINGS', '管理全區帳號與角色', '可建立、編輯、停用與重設全區帳號密碼'),
  ('SYSTEM_MANAGE_REGION_USERS', 'SYSTEM_SETTINGS', '管理本區帳號', '僅可管理所屬授權區域之非系統管理員帳號'),
  ('SYSTEM_MANAGE_SETTINGS', 'SYSTEM_SETTINGS', '管理系統規則與設定', '可調整角色權限、效期規則與檢核範本'),
  ('SYSTEM_VIEW_AUDIT', 'SYSTEM_SETTINGS', '查閱登入與操作稽核紀錄', '可查詢登入紀錄、權限異動與未授權存取事件');

CREATE TABLE IF NOT EXISTS role_permissions (
  role_code TEXT NOT NULL REFERENCES roles(code) ON DELETE CASCADE,
  permission_code TEXT NOT NULL REFERENCES permissions(code) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (role_code, permission_code)
);
CREATE INDEX IF NOT EXISTS idx_role_permissions_perm ON role_permissions(permission_code);

-- SUPER_ADMIN (系統管理員): Full permissions across all regions
INSERT OR IGNORE INTO role_permissions (role_code, permission_code)
SELECT 'SUPER_ADMIN', code FROM permissions WHERE code != 'DATA_READ_DEMO';

-- REGION_ADMIN (區域管理員): Assigned regions & projects, regional user management, audit view
INSERT OR IGNORE INTO role_permissions (role_code, permission_code) VALUES
  ('REGION_ADMIN', 'PAGE_HOME'),
  ('REGION_ADMIN', 'PAGE_REGULATIONS'),
  ('REGION_ADMIN', 'PAGE_PHOTOS'),
  ('REGION_ADMIN', 'PAGE_CONTRACTORS'),
  ('REGION_ADMIN', 'PAGE_ATTENDANCE'),
  ('REGION_ADMIN', 'PAGE_RISK'),
  ('REGION_ADMIN', 'PAGE_SETTINGS'),
  ('REGION_ADMIN', 'PAGE_AUDIT'),
  ('REGION_ADMIN', 'DATA_READ_REGION'),
  ('REGION_ADMIN', 'DATA_READ_OWNER_KB'),
  ('REGION_ADMIN', 'DATA_CREATE_PHOTO'),
  ('REGION_ADMIN', 'DATA_CREATE_ATTENDANCE'),
  ('REGION_ADMIN', 'DATA_CREATE_RISK'),
  ('REGION_ADMIN', 'DATA_UPDATE_PHOTO'),
  ('REGION_ADMIN', 'DATA_UPDATE_RISK'),
  ('REGION_ADMIN', 'CASE_APPROVE'),
  ('REGION_ADMIN', 'REPORT_EXPORT'),
  ('REGION_ADMIN', 'SYSTEM_MANAGE_REGION_USERS'),
  ('REGION_ADMIN', 'SYSTEM_VIEW_AUDIT');

-- SAFETY_OFFICER (工安人員): Assigned regions/projects safety operations + approvals + export
INSERT OR IGNORE INTO role_permissions (role_code, permission_code) VALUES
  ('SAFETY_OFFICER', 'PAGE_HOME'),
  ('SAFETY_OFFICER', 'PAGE_REGULATIONS'),
  ('SAFETY_OFFICER', 'PAGE_PHOTOS'),
  ('SAFETY_OFFICER', 'PAGE_CONTRACTORS'),
  ('SAFETY_OFFICER', 'PAGE_ATTENDANCE'),
  ('SAFETY_OFFICER', 'PAGE_RISK'),
  ('SAFETY_OFFICER', 'DATA_READ_REGION'),
  ('SAFETY_OFFICER', 'DATA_READ_OWNER_KB'),
  ('SAFETY_OFFICER', 'DATA_CREATE_PHOTO'),
  ('SAFETY_OFFICER', 'DATA_CREATE_ATTENDANCE'),
  ('SAFETY_OFFICER', 'DATA_CREATE_RISK'),
  ('SAFETY_OFFICER', 'DATA_UPDATE_PHOTO'),
  ('SAFETY_OFFICER', 'DATA_UPDATE_RISK'),
  ('SAFETY_OFFICER', 'CASE_APPROVE'),
  ('SAFETY_OFFICER', 'REPORT_EXPORT');

-- CONTRACTOR (承攬商): Own company personnel, photos, and defect/improvement submission ONLY
INSERT OR IGNORE INTO role_permissions (role_code, permission_code) VALUES
  ('CONTRACTOR', 'PAGE_HOME'),
  ('CONTRACTOR', 'PAGE_REGULATIONS'),
  ('CONTRACTOR', 'PAGE_PHOTOS'),
  ('CONTRACTOR', 'PAGE_CONTRACTORS'),
  ('CONTRACTOR', 'PAGE_ATTENDANCE'),
  ('CONTRACTOR', 'PAGE_RISK'),
  ('CONTRACTOR', 'DATA_READ_OWN_CONTRACTOR'),
  ('CONTRACTOR', 'DATA_CREATE_PHOTO'),
  ('CONTRACTOR', 'DATA_UPDATE_PHOTO'),
  ('CONTRACTOR', 'DATA_UPDATE_RISK');

-- GENERAL_USER (一般人員): Shared AI Regulation QA + Own Attendance Info ONLY
INSERT OR IGNORE INTO role_permissions (role_code, permission_code) VALUES
  ('GENERAL_USER', 'PAGE_HOME'),
  ('GENERAL_USER', 'PAGE_REGULATIONS'),
  ('GENERAL_USER', 'PAGE_ATTENDANCE_SELF'),
  ('GENERAL_USER', 'DATA_READ_SELF');

-- VIEWER (唯讀督導 — Legacy Compatible Tier 3 Owner Read-Only)
INSERT OR IGNORE INTO role_permissions (role_code, permission_code) VALUES
  ('VIEWER', 'PAGE_HOME'),
  ('VIEWER', 'PAGE_REGULATIONS'),
  ('VIEWER', 'PAGE_PHOTOS'),
  ('VIEWER', 'PAGE_CONTRACTORS'),
  ('VIEWER', 'PAGE_ATTENDANCE'),
  ('VIEWER', 'PAGE_RISK'),
  ('VIEWER', 'DATA_READ_REGION'),
  ('VIEWER', 'REPORT_EXPORT');

-- DEMO_GUEST (Demo 訪客): Strictly isolated Demo sandbox ONLY (NO formal writes, NO IAM, NO private R2)
INSERT OR IGNORE INTO role_permissions (role_code, permission_code) VALUES
  ('DEMO_GUEST', 'PAGE_HOME'),
  ('DEMO_GUEST', 'PAGE_REGULATIONS'),
  ('DEMO_GUEST', 'PAGE_PHOTOS'),
  ('DEMO_GUEST', 'PAGE_CONTRACTORS'),
  ('DEMO_GUEST', 'PAGE_ATTENDANCE'),
  ('DEMO_GUEST', 'PAGE_RISK'),
  ('DEMO_GUEST', 'DATA_READ_DEMO');

-- ============================================================================
-- 4. User-Role Mapping & Granular User Scopes (Region -> Project -> Contractor)
-- ============================================================================
CREATE TABLE IF NOT EXISTS user_roles (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_code TEXT NOT NULL REFERENCES roles(code) ON DELETE CASCADE,
  assigned_by TEXT NOT NULL DEFAULT 'SYSTEM',
  assigned_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, role_code)
);
CREATE INDEX IF NOT EXISTS idx_user_roles_role ON user_roles(role_code);

-- Backfill user_roles from existing users table
INSERT OR IGNORE INTO user_roles (user_id, role_code, assigned_by, assigned_at)
SELECT id, role_code, COALESCE(created_by, 'SYSTEM'), created_at FROM users;

CREATE TABLE IF NOT EXISTS user_scopes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  region_id TEXT NOT NULL REFERENCES regions(id),
  project_id TEXT REFERENCES projects(id),
  contractor_id TEXT,
  scope_level TEXT NOT NULL DEFAULT 'REGION' CHECK (
    scope_level IN ('ALL', 'REGION', 'PROJECT', 'CONTRACTOR', 'SELF')
  ),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, region_id, project_id, contractor_id)
);
CREATE INDEX IF NOT EXISTS idx_user_scopes_user ON user_scopes(user_id);
CREATE INDEX IF NOT EXISTS idx_user_scopes_region_proj ON user_scopes(region_id, project_id);

-- Backfill user_scopes from existing user_region_assignments & users
INSERT OR IGNORE INTO user_scopes (id, user_id, region_id, project_id, contractor_id, scope_level, created_at)
SELECT
  'USC-' || ura.id,
  ura.user_id,
  ura.region_id,
  CASE
    WHEN EXISTS (SELECT 1 FROM projects p WHERE p.id = ura.site_id) THEN ura.site_id
    ELSE NULL
  END,
  u.contractor_id,
  CASE
    WHEN u.role_code = 'SUPER_ADMIN' AND u.is_demo = 0 THEN 'ALL'
    WHEN u.role_code = 'CONTRACTOR' THEN 'CONTRACTOR'
    WHEN u.role_code = 'GENERAL_USER' THEN 'SELF'
    ELSE 'PROJECT'
  END,
  ura.created_at
FROM user_region_assignments ura
JOIN users u ON u.id = ura.user_id;

-- ============================================================================
-- 5. Extend Existing Sessions Table (Auth Sessions) & Add Password Reset Tokens
-- ============================================================================
ALTER TABLE sessions ADD COLUMN active_project_id TEXT;
ALTER TABLE sessions ADD COLUMN revoke_reason TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS idx_sessions_user_active ON sessions(user_id, revoked_at, expires_at);

-- One-time hashed password reset / activation tokens (NEVER stores plaintext tokens or old passwords)
CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  created_by_user_id TEXT,
  created_by_username TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pwd_reset_user ON password_reset_tokens(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pwd_reset_token_hash ON password_reset_tokens(token_hash);

-- ============================================================================
-- 6. Login Logs & Enhanced Audit Logs (P0/P1 Security Traceability)
-- ============================================================================
CREATE TABLE IF NOT EXISTS login_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  username TEXT NOT NULL,
  role_code TEXT NOT NULL DEFAULT '',
  region_id TEXT,
  project_id TEXT,
  result TEXT NOT NULL CHECK (result IN ('SUCCESS', 'FAILED', 'LOCKED', 'DISABLED', 'REGION_DENIED')),
  failure_reason TEXT NOT NULL DEFAULT '',
  ip_address TEXT NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT '',
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_login_logs_user_time ON login_logs(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_login_logs_username_time ON login_logs(username, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_login_logs_ip_time ON login_logs(ip_address, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_login_logs_created ON login_logs(created_at DESC);

-- Extend existing auth_audit_logs table (avoids creating duplicate audit table)
ALTER TABLE auth_audit_logs ADD COLUMN module TEXT NOT NULL DEFAULT 'IAM';
ALTER TABLE auth_audit_logs ADD COLUMN result TEXT NOT NULL DEFAULT 'SUCCESS';
ALTER TABLE auth_audit_logs ADD COLUMN ip_address TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS idx_auth_audit_action ON auth_audit_logs(action, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_auth_audit_actor ON auth_audit_logs(actor_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_auth_audit_region ON auth_audit_logs(region_id, created_at DESC);

-- ============================================================================
-- 7. Seed Fictional GENERAL_USER & DEMO_GUEST Test Accounts (No Real PII/Admin Secrets)
-- ============================================================================
INSERT OR IGNORE INTO users (
  id, username, display_name, company_name, contractor_id, role_code,
  primary_region_id, primary_site_id, primary_site_name, password_hash,
  status, is_demo, must_change_password, created_at, updated_at, created_by
) VALUES
  (
    'USR-GEN-NORTH',
    'worker_north',
    '陳志明（北區一般人員）',
    '大華機電工程股份有限公司',
    'CTR-001',
    'GENERAL_USER',
    'NORTH',
    'SITE-FAB-X1',
    '新竹先進製程晶圓廠新建工程 (Fab-X1)',
    'pbkdf2_sha256$100000$f60718293a4b5c6d7e8f010203040508$d6c98cca4cbf82d06d8e6e6cd15401dffa403a5e52b7223f02054014f82ac529',
    'ACTIVE',
    0,
    1,
    '2026-12-30T00:00:00.000Z',
    '2026-12-30T00:00:00.000Z',
    'SYSTEM_SEED'
  );

INSERT OR IGNORE INTO user_region_assignments (id, user_id, region_id, site_id, site_name, created_at) VALUES
  ('URA-GEN-NORTH', 'USR-GEN-NORTH', 'NORTH', 'SITE-FAB-X1', '新竹先進製程晶圓廠新建工程 (Fab-X1)', '2026-12-30T00:00:00.000Z');

INSERT OR IGNORE INTO user_roles (user_id, role_code, assigned_by, assigned_at) VALUES
  ('USR-GEN-NORTH', 'GENERAL_USER', 'SYSTEM_SEED', '2026-12-30T00:00:00.000Z');

INSERT OR IGNORE INTO user_scopes (id, user_id, region_id, project_id, contractor_id, scope_level, created_at) VALUES
  ('USC-GEN-NORTH', 'USR-GEN-NORTH', 'NORTH', 'SITE-FAB-X1', 'CTR-001', 'SELF', '2026-12-30T00:00:00.000Z');

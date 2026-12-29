/**
 * SafeSite — Non-Destructive D1 Migration 0015 Generator
 * Creates regions, roles, users, user_region_assignments, sessions, auth_audit_logs,
 * seeds PBKDF2-SHA256 hashed public Demo accounts (NORTH/CENTRAL/SOUTH) and RBAC test accounts,
 * and extends risk_cases with region_id + Central & South demo risk datasets.
 *
 * SECURITY: Official SUPER_ADMIN password is NEVER hardcoded here or committed to Git.
 * Use `worker/scripts/bootstrap-super-admin.mjs` to securely initialize SUPER_ADMIN in D1.
 */
import fs from 'node:fs';
import path from 'node:path';
import { webcrypto } from 'node:crypto';

const subtle = webcrypto.subtle;

function bytesToHex(bytes) {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

async function hashPassword(plain, saltHex) {
  const enc = new TextEncoder();
  const salt = hexToBytes(saltHex);
  const key = await subtle.importKey('raw', enc.encode(plain), 'PBKDF2', false, ['deriveBits']);
  const derived = await subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    key,
    256
  );
  return `pbkdf2_sha256$100000$${saltHex}$${bytesToHex(new Uint8Array(derived))}`;
}

function sqlStr(v) {
  if (v === null || v === undefined) return 'NULL';
  return `'${String(v).replace(/'/g, "''")}'`;
}

async function main() {
  const now = '2026-12-29T00:00:00.000Z';

  // Deterministic salts for repeatable idempotent Demo seed migration (PBKDF2 100k iterations)
  const demoNorthHash = await hashPassword('SafeSiteDemo123!', 'a1b2c3d4e5f60718293a4b5c6d7e8f01');
  const demoCentralHash = await hashPassword('SafeSiteDemo123!', 'a1b2c3d4e5f60718293a4b5c6d7e8f02');
  const demoSouthHash = await hashPassword('SafeSiteDemo123!', 'a1b2c3d4e5f60718293a4b5c6d7e8f03');
  const regionNorthHash = await hashPassword('RegionNorth2026!', 'b2c3d4e5f60718293a4b5c6d7e8f0104');
  const contractorNorthHash = await hashPassword('Contractor2026!', 'c3d4e5f60718293a4b5c6d7e8f010205');
  const viewerSouthHash = await hashPassword('ViewerSouth2026!', 'd4e5f60718293a4b5c6d7e8f01020306');
  const disabledHash = await hashPassword('DisabledAcc2026!', 'e5f60718293a4b5c6d7e8f0102030407');

  const lines = [
    '-- SafeSite Migration 0015: Account Management, RBAC & North/Central/South Region Isolation',
    '-- Non-destructive migration: preserves all existing regulations, eval, and North risk data.',
    '',
    'CREATE TABLE IF NOT EXISTS regions (',
    '  id TEXT PRIMARY KEY,',
    '  code TEXT NOT NULL UNIQUE,',
    '  name TEXT NOT NULL,',
    '  site_id TEXT NOT NULL,',
    '  site_name TEXT NOT NULL,',
    '  site_location TEXT NOT NULL DEFAULT \'\',',
    '  description TEXT NOT NULL DEFAULT \'\',',
    '  status TEXT NOT NULL DEFAULT \'ACTIVE\',',
    '  created_at TEXT NOT NULL',
    ');',
    '',
    'CREATE TABLE IF NOT EXISTS roles (',
    '  code TEXT PRIMARY KEY,',
    '  name TEXT NOT NULL,',
    '  description TEXT NOT NULL,',
    '  permissions_json TEXT NOT NULL',
    ');',
    '',
    'CREATE TABLE IF NOT EXISTS users (',
    '  id TEXT PRIMARY KEY,',
    '  username TEXT NOT NULL UNIQUE,',
    '  display_name TEXT NOT NULL,',
    '  company_name TEXT NOT NULL DEFAULT \'\',',
    '  contractor_id TEXT,',
    '  role_code TEXT NOT NULL REFERENCES roles(code),',
    '  primary_region_id TEXT NOT NULL REFERENCES regions(id),',
    '  primary_site_id TEXT NOT NULL,',
    '  primary_site_name TEXT NOT NULL,',
    '  password_hash TEXT NOT NULL,',
    '  status TEXT NOT NULL DEFAULT \'ACTIVE\',',
    '  is_demo INTEGER NOT NULL DEFAULT 0,',
    '  must_change_password INTEGER NOT NULL DEFAULT 0,',
    '  last_login_at TEXT,',
    '  created_at TEXT NOT NULL,',
    '  updated_at TEXT NOT NULL,',
    '  created_by TEXT NOT NULL DEFAULT \'SYSTEM\'',
    ');',
    'CREATE INDEX IF NOT EXISTS idx_users_role ON users(role_code);',
    'CREATE INDEX IF NOT EXISTS idx_users_region ON users(primary_region_id);',
    'CREATE INDEX IF NOT EXISTS idx_users_status ON users(status);',
    '',
    'CREATE TABLE IF NOT EXISTS user_region_assignments (',
    '  id TEXT PRIMARY KEY,',
    '  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,',
    '  region_id TEXT NOT NULL REFERENCES regions(id),',
    '  site_id TEXT NOT NULL,',
    '  site_name TEXT NOT NULL,',
    '  created_at TEXT NOT NULL,',
    '  UNIQUE(user_id, region_id)',
    ');',
    'CREATE INDEX IF NOT EXISTS idx_ura_user ON user_region_assignments(user_id);',
    'CREATE INDEX IF NOT EXISTS idx_ura_region ON user_region_assignments(region_id);',
    '',
    'CREATE TABLE IF NOT EXISTS sessions (',
    '  id TEXT PRIMARY KEY,',
    '  token_hash TEXT NOT NULL UNIQUE,',
    '  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,',
    '  active_region_id TEXT NOT NULL REFERENCES regions(id),',
    '  is_demo INTEGER NOT NULL DEFAULT 0,',
    '  expires_at TEXT NOT NULL,',
    '  revoked_at TEXT,',
    '  created_at TEXT NOT NULL,',
    '  last_seen_at TEXT NOT NULL,',
    '  user_agent TEXT NOT NULL DEFAULT \'\'',
    ');',
    'CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(token_hash);',
    'CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);',
    '',
    'CREATE TABLE IF NOT EXISTS auth_audit_logs (',
    '  id TEXT PRIMARY KEY,',
    '  actor_user_id TEXT,',
    '  actor_username TEXT NOT NULL,',
    '  actor_role TEXT NOT NULL,',
    '  region_id TEXT,',
    '  action TEXT NOT NULL,',
    '  target_type TEXT NOT NULL,',
    '  target_id TEXT,',
    '  detail TEXT NOT NULL DEFAULT \'\',',
    '  created_at TEXT NOT NULL',
    ');',
    'CREATE INDEX IF NOT EXISTS idx_auth_audit_created ON auth_audit_logs(created_at DESC);',
    '',
    '-- 1. Seed 3 Regions (NORTH, CENTRAL, SOUTH)',
    `INSERT OR IGNORE INTO regions (id, code, name, site_id, site_name, site_location, description, status, created_at) VALUES`,
    `  ('NORTH', 'NORTH', '北區', 'SITE-FAB-X1', '新竹先進製程晶圓廠新建工程 (Fab-X1)', '新竹科學園區擴建基地北側 B2 區', '北區先進製程主廠房、動力廠務棟與化學品供應區示範工地', 'ACTIVE', ${sqlStr(now)}),`,
    `  ('CENTRAL', 'CENTRAL', '中區', 'SITE-CENTRAL-FAB2', '台中精密封測與廠務擴建工程 (Fab-C2)', '中部科學園區后里基地 C3 區', '中區封裝無塵廠房、冰水機房與戶外管橋吊裝示範工地', 'ACTIVE', ${sqlStr(now)}),`,
    `  ('SOUTH', 'SOUTH', '南區', 'SITE-SOUTH-FAB3', '台南先進微影廠房統包工程 (Fab-S3)', '南部科學園區特定區南側 S1 區', '南區微影主棟、純廢水廠務與地下基礎開挖示範工地', 'ACTIVE', ${sqlStr(now)});`,
    '',
    '-- 2. Seed 5 System Roles (strictly separated from 3-tier safety management hierarchy)',
    `INSERT OR IGNORE INTO roles (code, name, description, permissions_json) VALUES`,
    `  ('SUPER_ADMIN', '平台管理員', '可管理全部北／中／南區域、帳號生命週期、重設密碼與系統設定', ${sqlStr(JSON.stringify(['ALL_REGIONS', 'MANAGE_USERS', 'RESET_PASSWORD', 'MANAGE_SITE_SAFETY', 'APPROVE_PTW', 'VIEW_ALL']))}),`,
    `  ('REGION_ADMIN', '區域管理員', '僅可管理授權區域之帳號與工安作業，不可跨區查詢或修改', ${sqlStr(JSON.stringify(['ASSIGNED_REGIONS', 'MANAGE_REGION_USERS', 'MANAGE_SITE_SAFETY', 'APPROVE_PTW', 'VIEW_ASSIGNED']))}),`,
    `  ('SAFETY_OFFICER', '工安管理人員', '可操作授權工地之風險評估、人員進場、作業許可、巡檢與缺失改善', ${sqlStr(JSON.stringify(['ASSIGNED_REGIONS', 'MANAGE_SITE_SAFETY', 'APPROVE_PTW', 'VIEW_ASSIGNED']))}),`,
    `  ('CONTRACTOR', '承攬商', '僅可查看與操作所屬公司被授權之人員、作業許可與缺失改善資料', ${sqlStr(JSON.stringify(['ASSIGNED_REGIONS', 'OWN_CONTRACTOR_ONLY', 'SUBMIT_PTW', 'SUBMIT_DEFECT_FIX']))}),`,
    `  ('VIEWER', '唯讀使用者', '僅可唯讀查閱授權區域內容與報表，不可修改或審核', ${sqlStr(JSON.stringify(['ASSIGNED_REGIONS', 'READ_ONLY']))});`,
    '',
    '-- 3. Seed 3 Public Demo Accounts (is_demo = 1, role = SAFETY_OFFICER; NEVER SUPER_ADMIN!)',
    `INSERT OR IGNORE INTO users (id, username, display_name, company_name, contractor_id, role_code, primary_region_id, primary_site_id, primary_site_name, password_hash, status, is_demo, must_change_password, created_at, updated_at, created_by) VALUES`,
    `  ('USR-DEMO-NORTH', 'demo_north', '北區工安示範帳號', 'SafeSite 北區工安中心（示範）', NULL, 'SAFETY_OFFICER', 'NORTH', 'SITE-FAB-X1', '新竹先進製程晶圓廠新建工程 (Fab-X1)', ${sqlStr(demoNorthHash)}, 'ACTIVE', 1, 0, ${sqlStr(now)}, ${sqlStr(now)}, 'SYSTEM_SEED'),`,
    `  ('USR-DEMO-CENTRAL', 'demo_central', '中區工安示範帳號', 'SafeSite 中區工安中心（示範）', NULL, 'SAFETY_OFFICER', 'CENTRAL', 'SITE-CENTRAL-FAB2', '台中精密封測與廠務擴建工程 (Fab-C2)', ${sqlStr(demoCentralHash)}, 'ACTIVE', 1, 0, ${sqlStr(now)}, ${sqlStr(now)}, 'SYSTEM_SEED'),`,
    `  ('USR-DEMO-SOUTH', 'demo_south', '南區工安示範帳號', 'SafeSite 南區工安中心（示範）', NULL, 'SAFETY_OFFICER', 'SOUTH', 'SITE-SOUTH-FAB3', '台南先進微影廠房統包工程 (Fab-S3)', ${sqlStr(demoSouthHash)}, 'ACTIVE', 1, 0, ${sqlStr(now)}, ${sqlStr(now)}, 'SYSTEM_SEED'),`,
    `  ('USR-REG-NORTH', 'region_north', '林雅婷（北區管理員）', '晶曜廠務工安管理處', NULL, 'REGION_ADMIN', 'NORTH', 'SITE-FAB-X1', '新竹先進製程晶圓廠新建工程 (Fab-X1)', ${sqlStr(regionNorthHash)}, 'ACTIVE', 0, 0, ${sqlStr(now)}, ${sqlStr(now)}, 'SYSTEM_SEED'),`,
    `  ('USR-CTR-NORTH', 'contractor_north', '黃建銘（大華機電承攬商）', '大華機電工程股份有限公司', 'CTR-001', 'CONTRACTOR', 'NORTH', 'SITE-FAB-X1', '新竹先進製程晶圓廠新建工程 (Fab-X1)', ${sqlStr(contractorNorthHash)}, 'ACTIVE', 0, 0, ${sqlStr(now)}, ${sqlStr(now)}, 'SYSTEM_SEED'),`,
    `  ('USR-VIEW-SOUTH', 'viewer_south', '蘇婉君（南區業主督導）', '晶曜半導體業主代表', NULL, 'VIEWER', 'SOUTH', 'SITE-SOUTH-FAB3', '台南先進微影廠房統包工程 (Fab-S3)', ${sqlStr(viewerSouthHash)}, 'ACTIVE', 0, 0, ${sqlStr(now)}, ${sqlStr(now)}, 'SYSTEM_SEED'),`,
    `  ('USR-DISABLED-01', 'disabled_demo', '已停用測試帳號', '測試承攬商', NULL, 'VIEWER', 'NORTH', 'SITE-FAB-X1', '新竹先進製程晶圓廠新建工程 (Fab-X1)', ${sqlStr(disabledHash)}, 'DISABLED', 0, 0, ${sqlStr(now)}, ${sqlStr(now)}, 'SYSTEM_SEED');`,
    '',
    '-- 4. Seed Explicit User Region Assignments',
    `INSERT OR IGNORE INTO user_region_assignments (id, user_id, region_id, site_id, site_name, created_at) VALUES`,
    `  ('URA-DEMO-NORTH', 'USR-DEMO-NORTH', 'NORTH', 'SITE-FAB-X1', '新竹先進製程晶圓廠新建工程 (Fab-X1)', ${sqlStr(now)}),`,
    `  ('URA-DEMO-CENTRAL', 'USR-DEMO-CENTRAL', 'CENTRAL', 'SITE-CENTRAL-FAB2', '台中精密封測與廠務擴建工程 (Fab-C2)', ${sqlStr(now)}),`,
    `  ('URA-DEMO-SOUTH', 'USR-DEMO-SOUTH', 'SOUTH', 'SITE-SOUTH-FAB3', '台南先進微影廠房統包工程 (Fab-S3)', ${sqlStr(now)}),`,
    `  ('URA-REG-NORTH', 'USR-REG-NORTH', 'NORTH', 'SITE-FAB-X1', '新竹先進製程晶圓廠新建工程 (Fab-X1)', ${sqlStr(now)}),`,
    `  ('URA-CTR-NORTH', 'USR-CTR-NORTH', 'NORTH', 'SITE-FAB-X1', '新竹先進製程晶圓廠新建工程 (Fab-X1)', ${sqlStr(now)}),`,
    `  ('URA-VIEW-SOUTH', 'USR-VIEW-SOUTH', 'SOUTH', 'SITE-SOUTH-FAB3', '台南先進微影廠房統包工程 (Fab-S3)', ${sqlStr(now)}),`,
    `  ('URA-DISABLED-01', 'USR-DISABLED-01', 'NORTH', 'SITE-FAB-X1', '新竹先進製程晶圓廠新建工程 (Fab-X1)', ${sqlStr(now)});`,
    '',
    '-- 5. Non-destructive regional ownership for risk_cases (existing 12 cases belong to NORTH)',
    `ALTER TABLE risk_cases ADD COLUMN region_id TEXT NOT NULL DEFAULT 'NORTH';`,
    `CREATE INDEX IF NOT EXISTS idx_risk_cases_region ON risk_cases(region_id);`,
    '',
    '-- 6. Seed Distinct CENTRAL (台中 Fab-C2) & SOUTH (台南 Fab-S3) Demo Risk Cases',
    `INSERT OR IGNORE INTO risk_cases (id, case_no, project_id, project_name, zone_id, zone_name, contractor_id, contractor_name, work_item, hazard_type, hazard_summary, assessor_name, assessed_date, due_date, case_status, is_demo_data, created_at, created_by, updated_at, updated_by, region_id) VALUES`,
    `  ('RC-C01', 'RA-C01', 'SITE-CENTRAL-FAB2', '台中精密封測與廠務擴建工程 (Fab-C2)', 'ZONE-C1', 'Zone-C1 封裝無塵廠房', 'CTR-C01', '中科精密機電有限公司', '無塵室高架管橋吊裝作業', '物體飛落與吊掛夾傷', '40 噸移動式起重機於管橋側吊運冰水主幹管，下方動線鄰近施工通道', '張博堯（中區工安）', '2026-12-18', '2027-01-05', 'PENDING_IMPROVEMENT', 1, '2026-12-18T02:00:00.000Z', '張博堯', '2026-12-20T05:00:00.000Z', '張博堯', 'CENTRAL'),`,
    `  ('RC-C02', 'RA-C02', 'SITE-CENTRAL-FAB2', '台中精密封測與廠務擴建工程 (Fab-C2)', 'ZONE-C2', 'Zone-C2 冰水機房與特氣站', 'CTR-C02', '龍井工業配管股份有限公司', '特氣鋼瓶更換與氮氣吹驅作業', '缺氧與高壓氣體洩漏', '特氣站內進行氮氣吹驅與鋼瓶接頭檢漏，通風換氣不足恐致窒息危害', '張博堯（中區工安）', '2026-12-12', '2026-12-30', 'IN_PROGRESS', 1, '2026-12-12T03:00:00.000Z', '張博堯', '2026-12-24T04:00:00.000Z', '張博堯', 'CENTRAL'),`,
    `  ('RC-C03', 'RA-C03', 'SITE-CENTRAL-FAB2', '台中精密封測與廠務擴建工程 (Fab-C2)', 'ZONE-C1', 'Zone-C1 封裝無塵廠房', 'CTR-C03', '大雅無塵室工程股份有限公司', '高空工作車天花板濾網安裝', '高處墜落與夾壓', '剪刀式高空工作車於 6 公尺高處作業，上方鄰近消防灑水管線', '張博堯（中區工安）', '2026-12-08', '2026-12-28', 'PENDING_REASSESSMENT', 1, '2026-12-08T01:30:00.000Z', '張博堯', '2026-12-25T08:00:00.000Z', '張博堯', 'CENTRAL'),`,
    `  ('RC-C04', 'RA-C04', 'SITE-CENTRAL-FAB2', '台中精密封測與廠務擴建工程 (Fab-C2)', 'ZONE-C3', 'Zone-C3 戶外管橋吊裝區', 'CTR-C01', '中科精密機電有限公司', '配電盤臨時用電與漏電斷路器巡檢', '感電危害', '戶外配電箱防雨罩與高感度漏電斷路器已改善並完成複評', '張博堯（中區工安）', '2026-12-04', '2026-12-22', 'COMPLETED', 1, '2026-12-04T02:00:00.000Z', '張博堯', '2026-12-21T07:00:00.000Z', '張博堯', 'CENTRAL'),`,
    `  ('RC-S01', 'RA-S01', 'SITE-SOUTH-FAB3', '台南先進微影廠房統包工程 (Fab-S3)', 'ZONE-S3', 'Zone-S3 深開挖暨地下室基礎區', 'CTR-S01', '安平基礎開挖工程股份有限公司', '地下室 8 公尺深開挖支撐架設', '土石崩塌與墜落', '南側連續壁支撐安裝期間地下水位偏高，需加強監測與擋土斜撐檢點', '許家豪（南區工安）', '2026-12-19', '2027-01-04', 'PENDING_IMPROVEMENT', 1, '2026-12-19T02:00:00.000Z', '許家豪', '2026-12-22T06:00:00.000Z', '許家豪', 'SOUTH'),`,
    `  ('RC-S02', 'RA-S02', 'SITE-SOUTH-FAB3', '台南先進微影廠房統包工程 (Fab-S3)', 'ZONE-S1', 'Zone-S1 EUV 微影主棟', 'CTR-S02', '善化電機工程股份有限公司', '高壓受電室匯流排接線作業', '感電與電弧灼傷', '22.8kV 配電盤安裝作業須落實斷電、檢電、掛鎖標示（LOTO）與防電弧裝備', '許家豪（南區工安）', '2026-12-14', '2027-01-02', 'IN_PROGRESS', 1, '2026-12-14T02:00:00.000Z', '許家豪', '2026-12-24T05:00:00.000Z', '許家豪', 'SOUTH'),`,
    `  ('RC-S03', 'RA-S03', 'SITE-SOUTH-FAB3', '台南先進微影廠房統包工程 (Fab-S3)', 'ZONE-S2', 'Zone-S2 廢水與純水系統棟', 'CTR-S03', '永康特氣管路股份有限公司', '酸鹼中和槽內部局限空間塗裝', '缺氧及有機溶劑中毒', '槽體內部空間狹小且揮發性溶劑濃度易累積，須強制機械通風與即時氣測', '許家豪（南區工安）', '2026-12-10', '2026-12-29', 'PENDING_REASSESSMENT', 1, '2026-12-10T03:00:00.000Z', '許家豪', '2026-12-26T04:00:00.000Z', '許家豪', 'SOUTH'),`,
    `  ('RC-S04', 'RA-S04', 'SITE-SOUTH-FAB3', '台南先進微影廠房統包工程 (Fab-S3)', 'ZONE-S1', 'Zone-S1 EUV 微影主棟', 'CTR-S04', '南科營造統包股份有限公司', '南棟戶外鋼構高溫防熱危害管理', '熱衰竭與中暑', '已建置遮陽降溫棚、補水站並落實熱指數分級輪休，複評確認降險', '許家豪（南區工安）', '2026-12-03', '2026-12-20', 'COMPLETED', 1, '2026-12-03T01:00:00.000Z', '許家豪', '2026-12-19T08:00:00.000Z', '許家豪', 'SOUTH');`,
    '',
    `INSERT OR IGNORE INTO risk_hazards (id, case_id, step_no, work_step, hazard_type, hazard_description, potential_consequence) VALUES`,
    `  ('RH-C01-1', 'RC-C01', 1, '吊車支撐腳座定位與鋼索掛鉤', '物體飛落', '吊具防脫舌片鬆動或風速過大導致管件擺盪', '人員遭重物撞擊重傷'),`,
    `  ('RH-C02-1', 'RC-C02', 1, '特氣鋼瓶切換與吹驅測漏', '缺氧窒息', '氮氣局部累積導致氧氣濃度低於 18%', '作業人員暈厥窒息'),`,
    `  ('RH-C03-1', 'RC-C03', 1, '高空車舉升定位安裝濾網', '高處墜落', '人員跨出工作台護欄或誤觸舉升桿夾傷', '墜落骨折或頭部擠壓'),`,
    `  ('RH-C04-1', 'RC-C04', 1, '臨時配電盤檢點與配線', '感電危害', '電纜絕緣受損或未經漏電斷路器接地', '人員感電休克'),`,
    `  ('RH-S01-1', 'RC-S01', 1, '深開挖支撐鋼梁焊接與預壓', '土石崩塌', '水位變化致側向土壓增加及支撐位移', '開挖面坍塌活埋'),`,
    `  ('RH-S02-1', 'RC-S02', 1, '受電盤切斷與母線鎖固', '感電與電弧', '誤送電或未確實檢電接地', '致命感電與電弧灼傷'),`,
    `  ('RH-S03-1', 'RC-S03', 1, '入槽前氣測與內壁防腐塗裝', '中毒缺氧', '溶劑蒸氣高於容許濃度且出入口狹窄', '中毒昏迷與搶救困難'),`,
    `  ('RH-S04-1', 'RC-S04', 1, '戶外鋼構組裝作業', '熱危害', '南台灣正午高溫曝曬未定時降溫補水', '熱衰竭與高處失足');`,
    '',
    `INSERT OR IGNORE INTO risk_controls (id, case_id, control_phase, hierarchy_level, description, owner_name, implementation_status) VALUES`,
    `  ('RCT-C01-1', 'RC-C01', 'NEW_IMPROVEMENT', 'ENGINEERING', '設置硬質圍籬擴大吊掛管制區並加裝防脫安全舌片檢點', '中科精密機電', 'PLANNED'),`,
    `  ('RCT-C02-1', 'RC-C02', 'NEW_IMPROVEMENT', 'ENGINEERING', '架設強制排風機並配置連續式氧氣濃度偵測警報器', '龍井工業配管', 'IN_PROGRESS'),`,
    `  ('RCT-C03-1', 'RC-C03', 'NEW_IMPROVEMENT', 'ADMINISTRATIVE', '作業人員配戴背負式安全帶繫掛於工作台指定錨點並設地上監視員', '大雅無塵室工程', 'IMPLEMENTED'),`,
    `  ('RCT-C04-1', 'RC-C04', 'NEW_IMPROVEMENT', 'ENGINEERING', '加裝 30mA/0.1s 高感度高速型漏電斷路器與防雨遮罩', '中科精密機電', 'IMPLEMENTED'),`,
    `  ('RCT-S01-1', 'RC-S01', 'NEW_IMPROVEMENT', 'ENGINEERING', '增設自動水位傾斜儀告警並指派擋土支撐作業主管常駐檢點', '安平基礎開挖', 'PLANNED'),`,
    `  ('RCT-S02-1', 'RC-S02', 'NEW_IMPROVEMENT', 'ENGINEERING', '實施個人專屬 LOTO 上鎖掛牌與無電壓檢電複核程序', '善化電機工程', 'IN_PROGRESS'),`,
    `  ('RCT-S03-1', 'RC-S03', 'NEW_IMPROVEMENT', 'ENGINEERING', '連續機械換氣每小時 10 次以上、槽外指派監視人及備妥三腳架救援組', '永康特氣管路', 'IMPLEMENTED'),`,
    `  ('RCT-S04-1', 'RC-S04', 'NEW_IMPROVEMENT', 'ADMINISTRATIVE', '依熱危害指數落實每小時 15 分鐘遮陽休息與電解質補充', '南科營造統包', 'IMPLEMENTED');`,
    '',
    `INSERT OR IGNORE INTO risk_assessments (id, case_id, version_no, assessment_stage, likelihood, severity, risk_score, risk_level, rationale, controls_summary, assessor_name, assessed_date, method_version, verification_status, is_verified_post_improvement) VALUES`,
    `  ('RA-C01-V1', 'RC-C01', 1, 'INITIAL', 4, 5, 20, 'CRITICAL', '40 噸吊車臨近主通道吊運，一旦落物屬重大職災風險', '僅設簡易三角錐警示', '張博堯', '2026-12-18', 'RM-DEMO-v1.0', 'VERIFIED', 0),`,
    `  ('RA-C02-V1', 'RC-C02', 1, 'INITIAL', 4, 4, 16, 'HIGH', '氮氣吹驅區換氣不足具缺氧危害', '既有人員配戴可攜式氧氣計', '張博堯', '2026-12-12', 'RM-DEMO-v1.0', 'VERIFIED', 0),`,
    `  ('RA-C03-V1', 'RC-C03', 1, 'INITIAL', 3, 4, 12, 'HIGH', '高空工作車上方有管線干擾具夾壓與墜落風險', '具基本操作手資格', '張博堯', '2026-12-08', 'RM-DEMO-v1.0', 'VERIFIED', 0),`,
    `  ('RA-C03-V2', 'RC-C03', 2, 'REASSESSMENT', 2, 3, 6, 'MEDIUM', '已完成防夾感應與監視人員配置，待工安複評簽核', '安全帶繫掛＋防夾限位＋監視員', '張博堯', '2026-12-25', 'RM-DEMO-v1.0', 'PENDING_REVIEW', 0),`,
    `  ('RA-C04-V1', 'RC-C04', 1, 'INITIAL', 3, 4, 12, 'HIGH', '戶外配電箱無防雨設施有感電風險', '原有一般無熔絲開關', '張博堯', '2026-12-04', 'RM-DEMO-v1.0', 'VERIFIED', 0),`,
    `  ('RA-C04-V2', 'RC-C04', 2, 'REASSESSMENT', 1, 3, 3, 'LOW', '已補齊高感度漏電斷路器並現場實測跳脫正常', '30mA ELB＋防水鎖箱＋接地線', '張博堯', '2026-12-21', 'RM-DEMO-v1.0', 'VERIFIED', 1),`,
    `  ('RA-S01-V1', 'RC-S01', 1, 'INITIAL', 4, 5, 20, 'CRITICAL', '8 公尺深開挖面臨高水位，坍塌屬極高風險', '既有抽水井運作中', '許家豪', '2026-12-19', 'RM-DEMO-v1.0', 'VERIFIED', 0),`,
    `  ('RA-S02-V1', 'RC-S02', 1, 'INITIAL', 3, 5, 15, 'HIGH', '高壓盤體具致命感電與電弧灼傷風險', '需完整 LOTO 上鎖與檢電', '許家豪', '2026-12-14', 'RM-DEMO-v1.0', 'VERIFIED', 0),`,
    `  ('RA-S03-V1', 'RC-S03', 1, 'INITIAL', 4, 4, 16, 'HIGH', '槽內溶劑揮發與狹窄開口具中毒缺氧高風險', '已訂局限空間入槽計畫', '許家豪', '2026-12-10', 'RM-DEMO-v1.0', 'VERIFIED', 0),`,
    `  ('RA-S03-V2', 'RC-S03', 2, 'REASSESSMENT', 2, 3, 6, 'MEDIUM', '現場已架設強制換氣與三腳架救援，待複評確認', '連續氣測＋強制換氣＋槽外監視人', '許家豪', '2026-12-26', 'RM-DEMO-v1.0', 'PENDING_REVIEW', 0),`,
    `  ('RA-S04-V1', 'RC-S04', 1, 'INITIAL', 3, 3, 9, 'MEDIUM', '戶外高溫曝曬易引發熱傷害', '原僅口頭宣導多喝水', '許家豪', '2026-12-03', 'RM-DEMO-v1.0', 'VERIFIED', 0),`,
    `  ('RA-S04-V2', 'RC-S04', 2, 'REASSESSMENT', 1, 2, 2, 'LOW', '已設置降溫休息區與強制輪休並複評合格', '遮陽棚＋噴霧風扇＋熱指數輪休', '許家豪', '2026-12-19', 'RM-DEMO-v1.0', 'VERIFIED', 1);`,
    '',
  ];

  const outPath = path.resolve(process.cwd(), 'worker/migrations/0015_auth_rbac_regions.sql');
  fs.writeFileSync(outPath, lines.join('\n'), 'utf8');
  console.log(`Generated ${outPath} (${lines.length} lines)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

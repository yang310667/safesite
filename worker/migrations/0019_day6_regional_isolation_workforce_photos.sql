-- SafeSite Mobile Day 6 — Regional Data Isolation (NORTH / CENTRAL / SOUTH)
-- Non-Destructive Migration + Idempotent CENTRAL & SOUTH Demo Seeds
-- Preserves 100% of existing NORTH contractors, workers, attendance, photos, regulations, risk & ESG data.

ALTER TABLE contractors ADD COLUMN region_id TEXT NOT NULL DEFAULT 'NORTH';
ALTER TABLE workers ADD COLUMN region_id TEXT NOT NULL DEFAULT 'NORTH';
ALTER TABLE attendance_records ADD COLUMN region_id TEXT NOT NULL DEFAULT 'NORTH';
ALTER TABLE photo_records ADD COLUMN region_id TEXT NOT NULL DEFAULT 'NORTH';
ALTER TABLE photo_comparisons ADD COLUMN region_id TEXT NOT NULL DEFAULT 'NORTH';

CREATE INDEX IF NOT EXISTS idx_contractors_region ON contractors(region_id);
CREATE INDEX IF NOT EXISTS idx_workers_region ON workers(region_id);
CREATE INDEX IF NOT EXISTS idx_attendance_region_date ON attendance_records(region_id, check_in_date_taipei);
CREATE INDEX IF NOT EXISTS idx_photo_records_region ON photo_records(region_id, captured_at DESC);
CREATE INDEX IF NOT EXISTS idx_photo_comparisons_region ON photo_comparisons(region_id);

-- ============================================================================
-- CENTRAL Region (中區 · SITE-CENTRAL-FAB2 台中精密封測與廠務擴建工程)
-- 3 Fictional Demo Contractors, 12 Workers, Trainings, Certificates, Attendance & 4 Photos
-- ============================================================================

INSERT OR IGNORE INTO contractors (
  id, code, company_name, engineering_category, scope_of_work,
  primary_zone_id, primary_zone_name, contact_person, contact_office_ext,
  safety_officer_name, contract_period, safety_status,
  pending_defect_count, closed_defect_count, defects_summary_json, is_demo, region_id
) VALUES
(
  'CTR-C-01', 'C-DEMO-01', '中部精機鋼構工程有限公司', '鋼構吊裝工程',
  '封測主廠房鋼骨吊裝、高空防墜安全網與施工架搭設（中區示範）',
  'ZONE-C1', 'C1區 封測廠主體', '林志豪（示範聯絡人）', '04-2500-0101',
  '陳美玲（示範職安員）', '2026/01/01 - 2026/12/31', 'CAUTION',
  2, 9,
  '[{"id":"DEF-C-01","title":"C1區 2F 鋼梁吊裝警戒線部分鬆脫","severity":"高","status":"待改善","dueDate":"2026-12-31"},{"id":"DEF-C-02","title":"高空作業人員工具防墜繩未扣掛","severity":"中","status":"待改善","dueDate":"2027-01-03"}]',
  1, 'CENTRAL'
),
(
  'CTR-C-02', 'C-DEMO-02', '潭子廠務機電股份有限公司', '廠務機電與冰水配管',
  '冰水機房配管焊接、臨時配電盤管理與無塵室風管安裝（中區示範）',
  'ZONE-C2', 'C2區 廠務冰水機房', '王建宏（示範聯絡人）', '04-2500-0202',
  '吳宗翰（示範職安員）', '2026/02/01 - 2026/12/31', 'NORMAL',
  0, 11,
  '[]',
  1, 'CENTRAL'
),
(
  'CTR-C-03', 'C-DEMO-03', '豐原基礎營造股份有限公司', '土木基礎與開口防護',
  '地下儲槽區模板支撐、樓板開口護蓋與工地交通維持（中區示範）',
  'ZONE-C3', 'C3區 無塵室吊裝區', '張淑芬（示範聯絡人）', '04-2500-0303',
  '許文傑（示範職安員）', '2026/01/15 - 2026/12/31', 'ALERT',
  3, 6,
  '[{"id":"DEF-C-03","title":"C3區 開口臨時護蓋未張貼警語與鎖固","severity":"高","status":"待改善","dueDate":"2026-12-30"}]',
  1, 'CENTRAL'
);

INSERT OR IGNORE INTO contractor_project_assignments (
  id, contractor_id, project_id, project_name, zone_id, zone_name, work_scope, status
) VALUES
('ASN-C-01', 'CTR-C-01', 'SITE-CENTRAL-FAB2', '台中精密封測與廠務擴建工程', 'ZONE-C1', 'C1區 封測廠主體', '鋼構吊裝與防墜設施', 'ACTIVE'),
('ASN-C-02', 'CTR-C-02', 'SITE-CENTRAL-FAB2', '台中精密封測與廠務擴建工程', 'ZONE-C2', 'C2區 廠務冰水機房', '廠務配管與臨時電氣', 'ACTIVE'),
('ASN-C-03', 'CTR-C-03', 'SITE-CENTRAL-FAB2', '台中精密封測與廠務擴建工程', 'ZONE-C3', 'C3區 無塵室吊裝區', '基礎工程與開口防護', 'ACTIVE');

INSERT OR IGNORE INTO workers (
  id, worker_code, name, contractor_id, trade, assigned_zone_id, assigned_zone_name,
  is_entry_banned, ban_reason, missing_basic_docs, qr_token, is_demo, region_id
) VALUES
('WRK-C-001', 'DEMO-C-001', '林俊傑（中區示範）', 'CTR-C-01', '鋼構吊裝工', 'ZONE-C1', 'C1區 封測廠主體', 0, '', 0, 'QRC001', 1, 'CENTRAL'),
('WRK-C-002', 'DEMO-C-002', '陳柏宇（中區示範）', 'CTR-C-01', '高空作業員', 'ZONE-C1', 'C1區 封測廠主體', 0, '', 0, 'QRC002', 1, 'CENTRAL'),
('WRK-C-003', 'DEMO-C-003', '黃雅婷（中區示範）', 'CTR-C-01', '吊掛指揮手', 'ZONE-C1', 'C1區 封測廠主體', 0, '', 0, 'QRC003', 1, 'CENTRAL'),
('WRK-C-004', 'DEMO-C-004', '張家豪（中區示範）', 'CTR-C-01', '焊接技術員', 'ZONE-C1', 'C1區 封測廠主體', 0, '', 0, 'QRC004', 1, 'CENTRAL'),
('WRK-C-005', 'DEMO-C-005', '吳佩珊（中區示範）', 'CTR-C-02', '電氣配管工', 'ZONE-C2', 'C2區 廠務冰水機房', 0, '', 0, 'QRC005', 1, 'CENTRAL'),
('WRK-C-006', 'DEMO-C-006', '劉冠宇（中區示範）', 'CTR-C-02', '冰水配管工', 'ZONE-C2', 'C2區 廠務冰水機房', 0, '', 0, 'QRC006', 1, 'CENTRAL'),
('WRK-C-007', 'DEMO-C-007', '蔡明哲（中區示範）', 'CTR-C-02', '機電測試員', 'ZONE-C2', 'C2區 廠務冰水機房', 0, '', 0, 'QRC007', 1, 'CENTRAL'),
('WRK-C-008', 'DEMO-C-008', '許佳穎（中區示範）', 'CTR-C-02', '廠務儀控員', 'ZONE-C2', 'C2區 廠務冰水機房', 0, '', 0, 'QRC008', 1, 'CENTRAL'),
('WRK-C-009', 'DEMO-C-009', '鄭博文（中區示範）', 'CTR-C-03', '模板木工', 'ZONE-C3', 'C3區 無塵室吊裝區', 0, '', 0, 'QRC009', 1, 'CENTRAL'),
('WRK-C-010', 'DEMO-C-010', '楊宗憲（中區示範）', 'CTR-C-03', '鋼筋綁紮工', 'ZONE-C3', 'C3區 無塵室吊裝區', 0, '', 1, 'QRC010', 1, 'CENTRAL'),
('WRK-C-011', 'DEMO-C-011', '周怡君（中區示範）', 'CTR-C-03', '營建作業員', 'ZONE-C3', 'C3區 無塵室吊裝區', 0, '', 0, 'QRC011', 1, 'CENTRAL'),
('WRK-C-012', 'DEMO-C-012', '謝志明（中區示範）', 'CTR-C-03', '吊運作業員', 'ZONE-C3', 'C3區 無塵室吊裝區', 1, '【中區示範】高處作業未依規定配掛安全帶，暫停進場複訓', 0, 'QRC012', 1, 'CENTRAL');

INSERT OR IGNORE INTO worker_training (
  id, worker_id, course_name, course_type, hours, completed_date, expires_at, status
) VALUES
('TRN-C-001', 'WRK-C-001', '一般安全衛生教育訓練（中區廠務）', 'GENERAL_OSH', 6, '2026-03-10', '2029-03-10', 'COMPLETED'),
('TRN-C-002', 'WRK-C-002', '一般安全衛生教育訓練（中區廠務）', 'GENERAL_OSH', 6, '2026-04-12', '2029-04-12', 'COMPLETED'),
('TRN-C-003', 'WRK-C-003', '一般安全衛生教育訓練（中區廠務）', 'GENERAL_OSH', 6, '2026-02-20', '2029-02-20', 'COMPLETED'),
('TRN-C-004', 'WRK-C-004', '一般安全衛生教育訓練（中區廠務）', 'GENERAL_OSH', 6, '2026-05-05', '2029-05-05', 'COMPLETED'),
('TRN-C-005', 'WRK-C-005', '一般安全衛生教育訓練（中區廠務）', 'GENERAL_OSH', 6, '2026-03-18', '2029-03-18', 'COMPLETED'),
('TRN-C-006', 'WRK-C-006', '一般安全衛生教育訓練（中區廠務）', 'GENERAL_OSH', 6, '2026-06-01', '2029-06-01', 'COMPLETED'),
('TRN-C-007', 'WRK-C-007', '一般安全衛生教育訓練（中區廠務）', 'GENERAL_OSH', 6, '2026-07-08', '2029-07-08', 'COMPLETED'),
('TRN-C-008', 'WRK-C-008', '一般安全衛生教育訓練（中區廠務）', 'GENERAL_OSH', 6, '2026-01-25', '2029-01-25', 'COMPLETED'),
('TRN-C-009', 'WRK-C-009', '一般安全衛生教育訓練（中區廠務）', 'GENERAL_OSH', 6, '2026-04-02', '2029-04-02', 'COMPLETED'),
('TRN-C-011', 'WRK-C-011', '一般安全衛生教育訓練（中區廠務）', 'GENERAL_OSH', 6, '2026-05-15', '2029-05-15', 'COMPLETED'),
('TRN-C-012', 'WRK-C-012', '一般安全衛生教育訓練（中區廠務）', 'GENERAL_OSH', 6, '2026-01-10', '2029-01-10', 'COMPLETED');

INSERT OR IGNORE INTO worker_certificates (
  id, worker_id, cert_type, cert_name, issued_date, expiry_date, status
) VALUES
('CRT-C-001', 'WRK-C-001', 'RIGGING', '吊掛作業人員安全衛生訓練結業證書', '2025-06-01', '2028-06-01', 'VALID'),
('CRT-C-002', 'WRK-C-002', 'HIGH_WORK', '高空工作車操作人員訓練結業證書', '2025-08-15', '2028-08-15', 'VALID'),
('CRT-C-003', 'WRK-C-003', 'RIGGING', '吊掛作業人員安全衛生訓練結業證書', '2025-05-10', '2028-05-10', 'VALID'),
('CRT-C-004', 'WRK-C-004', 'HOT_WORK', '乙炔熔接作業主管安全衛生訓練', '2023-02-01', '2026-02-01', 'EXPIRED'),
('CRT-C-005', 'WRK-C-005', 'ELECTRICAL', '甲種電匠／室內配線技術士證', '2024-09-01', '2028-09-01', 'VALID'),
('CRT-C-006', 'WRK-C-006', 'HOT_WORK', '動火作業安全監督證', '2025-03-01', '2028-03-01', 'VALID'),
('CRT-C-007', 'WRK-C-007', 'ELECTRICAL', '乙級室內配線技術士證', '2024-11-01', '2028-11-01', 'VALID'),
('CRT-C-008', 'WRK-C-008', 'CONFINED_SPACE', '缺氧作業主管結業證書', '2024-01-15', '2027-01-15', 'VALID'),
('CRT-C-009', 'WRK-C-009', 'FORMWORK', '模板支撐作業主管結業證書', '2025-04-01', '2028-04-01', 'VALID'),
('CRT-C-011', 'WRK-C-011', 'SCAFFOLD', '施工架組配作業主管結業證書', '2024-01-05', '2027-01-10', 'VALID');

INSERT OR IGNORE INTO attendance_records (
  id, worker_id, contractor_id, zone_id, zone_name,
  check_in_at, check_in_date_taipei, check_out_at, status,
  operated_by, note, is_demo, region_id
) VALUES
('ATT-C-001', 'WRK-C-001', 'CTR-C-01', 'ZONE-C1', 'C1區 封測廠主體', '2026-12-30T07:45:00+08:00', '2026-12-30', NULL, 'ON_SITE', 'DEMO_SEED', '【中區示範】早班鋼構吊裝進場', 1, 'CENTRAL'),
('ATT-C-002', 'WRK-C-002', 'CTR-C-01', 'ZONE-C1', 'C1區 封測廠主體', '2026-12-29T21:30:00+08:00', '2026-12-29', NULL, 'ON_SITE', 'DEMO_SEED', '【中區示範】夜班跨午夜在場監護', 1, 'CENTRAL'),
('ATT-C-003', 'WRK-C-005', 'CTR-C-02', 'ZONE-C2', 'C2區 廠務冰水機房', '2026-12-30T08:05:00+08:00', '2026-12-30', NULL, 'ON_SITE', 'DEMO_SEED', '【中區示範】機房盤體檢點進場', 1, 'CENTRAL'),
('ATT-C-004', 'WRK-C-006', 'CTR-C-02', 'ZONE-C2', 'C2區 廠務冰水機房', '2026-12-30T07:30:00+08:00', '2026-12-30', '2026-12-30T11:45:00+08:00', 'CHECKED_OUT', 'DEMO_SEED', '【中區示範】上午配管作業完成離場', 1, 'CENTRAL'),
('ATT-C-005', 'WRK-C-009', 'CTR-C-03', 'ZONE-C3', 'C3區 無塵室吊裝區', '2026-12-30T08:15:00+08:00', '2026-12-30', NULL, 'ON_SITE', 'DEMO_SEED', '【中區示範】開口護蓋補強進場', 1, 'CENTRAL');

INSERT OR IGNORE INTO photo_records (
  id, photo_code, project_id, zone_id, zone_name, contractor_id, contractor_name,
  title, category, description, work_type, related_case_id, created_by,
  captured_at, captured_time_source, created_at, updated_at, is_demo, visibility, region_id
) VALUES
(
  'demo-photo-c01', 'DEMO-C-PH-001', 'SITE-CENTRAL-FAB2', 'ZONE-C1', 'C1區 封測廠主體',
  'CTR-C-01', '中部精機鋼構工程有限公司',
  'C1區 封測廠鋼構吊裝警示圍籬不足（改善前）', '改善前',
  '【中區 Demo 模擬紀錄】吊裝半徑外側警戒圍籬缺口約 2 公尺，已請承攬商立即補設連桿與指揮手定位。',
  '吊掛作業', 'RA-C-001', 'DEMO_SEED',
  '2026-12-28T09:10:00+08:00', 'demo_seed', '2026-12-28T09:15:00Z', '2026-12-28T09:15:00Z', 1, 'public_demo', 'CENTRAL'
),
(
  'demo-photo-c02', 'DEMO-C-PH-002', 'SITE-CENTRAL-FAB2', 'ZONE-C1', 'C1區 封測廠主體',
  'CTR-C-01', '中部精機鋼構工程有限公司',
  'C1區 封測廠鋼構吊裝警戒圍籬補設完成（改善後）', '改善後',
  '【中區 Demo 模擬紀錄】已完成吊裝警戒線封閉圍設與反光標誌張貼，待中區工安主管現場複查確認。',
  '吊掛作業', 'RA-C-001', 'DEMO_SEED',
  '2026-12-28T14:20:00+08:00', 'demo_seed', '2026-12-28T14:25:00Z', '2026-12-28T14:25:00Z', 1, 'public_demo', 'CENTRAL'
),
(
  'demo-photo-c03', 'DEMO-C-PH-003', 'SITE-CENTRAL-FAB2', 'ZONE-C2', 'C2區 廠務冰水機房',
  'CTR-C-02', '潭子廠務機電股份有限公司',
  'C2區 廠務冰水機房配電盤漏電斷路器點檢正常', '日常巡檢',
  '【中區 Demo 模擬紀錄】分電盤門已上鎖、高感度高速型漏電斷路器測試按鈕動作正常，配線架高離地。',
  '臨時用電', 'RA-C-002', 'DEMO_SEED',
  '2026-12-29T10:00:00+08:00', 'demo_seed', '2026-12-29T10:05:00Z', '2026-12-29T10:05:00Z', 1, 'public_demo', 'CENTRAL'
),
(
  'demo-photo-c04', 'DEMO-C-PH-004', 'SITE-CENTRAL-FAB2', 'ZONE-C3', 'C3區 無塵室吊裝區',
  'CTR-C-03', '豐原基礎營造股份有限公司',
  'C3區 樓板管道開口防護未鎖固缺失', '工安缺失',
  '【中區 Demo 模擬紀錄】樓板預留孔蓋板未固定且周邊雜物堆放，已開立中區工安缺失改善單。',
  '開口防護', 'RA-C-003', 'DEMO_SEED',
  '2026-12-29T15:40:00+08:00', 'demo_seed', '2026-12-29T15:45:00Z', '2026-12-29T15:45:00Z', 1, 'public_demo', 'CENTRAL'
);

INSERT OR IGNORE INTO photo_comparisons (
  id, before_record_id, after_record_id, related_case_id, description, created_by, is_demo, visibility, region_id
) VALUES
(
  'demo-cmp-c01', 'demo-photo-c01', 'demo-photo-c02', 'RA-C-001',
  '【中區 Demo 改善對照】C1區 封測廠鋼構吊裝警戒圍籬補強前後紀錄（不代表正式結案）。',
  'DEMO_SEED', 1, 'public_demo', 'CENTRAL'
);

-- ============================================================================
-- SOUTH Region (南區 · SITE-SOUTH-FAB3 台南先進微影廠房統包工程)
-- 3 Fictional Demo Contractors, 12 Workers, Trainings, Certificates, Attendance & 4 Photos
-- ============================================================================

INSERT OR IGNORE INTO contractors (
  id, code, company_name, engineering_category, scope_of_work,
  primary_zone_id, primary_zone_name, contact_person, contact_office_ext,
  safety_officer_name, contract_period, safety_status,
  pending_defect_count, closed_defect_count, defects_summary_json, is_demo, region_id
) VALUES
(
  'CTR-S-01', 'S-DEMO-01', '南科先進廠房營造股份有限公司', '主廠房統包結構工程',
  '先進微影廠房鋼筋混凝土結構、外牆防護網與施工架巡檢（南區示範）',
  'ZONE-S1', 'S1區 微影主廠房', '蔡志偉（示範聯絡人）', '06-500-0101',
  '郭靜怡（示範職安員）', '2026/01/01 - 2026/12/31', 'NORMAL',
  1, 14,
  '[{"id":"DEF-S-01","title":"S1區 4F 施工架腳趾板銜接處間隙過大","severity":"中","status":"待改善","dueDate":"2027-01-02"}]',
  1, 'SOUTH'
),
(
  'CTR-S-02', 'S-DEMO-02', '高雄超純水機電工程有限公司', '超純水與特殊氣體管路',
  'UPW 超純水管線焊接、局限空間儲槽檢點與動火管制（南區示範）',
  'ZONE-S2', 'S2區 超純水系統區', '蘇建宇（示範聯絡人）', '06-500-0202',
  '洪家瑋（示範職安員）', '2026/01/10 - 2026/12/31', 'CAUTION',
  2, 8,
  '[{"id":"DEF-S-02","title":"S2區 儲槽局限空間通風換氣紀錄表漏填","severity":"高","status":"待改善","dueDate":"2026-12-31"}]',
  1, 'SOUTH'
),
(
  'CTR-S-03', 'S-DEMO-03', '永康高空吊裝安全工程行', '重型機台吊裝工程',
  '微影機台重件吊掛、高空工作車作業與防墜設施維護（南區示範）',
  'ZONE-S3', 'S3區 外牆施工架區', '邱文龍（示範聯絡人）', '06-500-0303',
  '賴佩君（示範職安員）', '2026/02/15 - 2026/12/31', 'NORMAL',
  0, 10,
  '[]',
  1, 'SOUTH'
);

INSERT OR IGNORE INTO contractor_project_assignments (
  id, contractor_id, project_id, project_name, zone_id, zone_name, work_scope, status
) VALUES
('ASN-S-01', 'CTR-S-01', 'SITE-SOUTH-FAB3', '台南先進微影廠房統包工程', 'ZONE-S1', 'S1區 微影主廠房', '主體結構與施工架安全', 'ACTIVE'),
('ASN-S-02', 'CTR-S-02', 'SITE-SOUTH-FAB3', '台南先進微影廠房統包工程', 'ZONE-S2', 'S2區 超純水系統區', 'UPW 管路與局限空間監護', 'ACTIVE'),
('ASN-S-03', 'CTR-S-03', 'SITE-SOUTH-FAB3', '台南先進微影廠房統包工程', 'ZONE-S3', 'S3區 外牆施工架區', '重件吊掛與高空車作業', 'ACTIVE');

INSERT OR IGNORE INTO workers (
  id, worker_code, name, contractor_id, trade, assigned_zone_id, assigned_zone_name,
  is_entry_banned, ban_reason, missing_basic_docs, qr_token, is_demo, region_id
) VALUES
('WRK-S-001', 'DEMO-S-001', '郭承翰（南區示範）', 'CTR-S-01', '施工架組配工', 'ZONE-S1', 'S1區 微影主廠房', 0, '', 0, 'QRS001', 1, 'SOUTH'),
('WRK-S-002', 'DEMO-S-002', '洪筱涵（南區示範）', 'CTR-S-01', '模板支撐工', 'ZONE-S1', 'S1區 微影主廠房', 0, '', 0, 'QRS002', 1, 'SOUTH'),
('WRK-S-003', 'DEMO-S-003', '蘇柏睿（南區示範）', 'CTR-S-01', '混凝土澆置工', 'ZONE-S1', 'S1區 微影主廠房', 0, '', 0, 'QRS003', 1, 'SOUTH'),
('WRK-S-004', 'DEMO-S-004', '邱郁婷（南區示範）', 'CTR-S-01', '鋼構組裝工', 'ZONE-S1', 'S1區 微影主廠房', 0, '', 0, 'QRS004', 1, 'SOUTH'),
('WRK-S-005', 'DEMO-S-005', '賴俊宏（南區示範）', 'CTR-S-02', '潔淨配管焊工', 'ZONE-S2', 'S2區 超純水系統區', 0, '', 0, 'QRS005', 1, 'SOUTH'),
('WRK-S-006', 'DEMO-S-006', '廖婉如（南區示範）', 'CTR-S-02', '局限空間監護員', 'ZONE-S2', 'S2區 超純水系統區', 0, '', 0, 'QRS006', 1, 'SOUTH'),
('WRK-S-007', 'DEMO-S-007', '徐明達（南區示範）', 'CTR-S-02', '氣體配管員', 'ZONE-S2', 'S2區 超純水系統區', 0, '', 0, 'QRS007', 1, 'SOUTH'),
('WRK-S-008', 'DEMO-S-008', '曾心怡（南區示範）', 'CTR-S-02', '電氣檢點員', 'ZONE-S2', 'S2區 超純水系統區', 0, '', 1, 'QRS008', 1, 'SOUTH'),
('WRK-S-009', 'DEMO-S-009', '葉冠廷（南區示範）', 'CTR-S-03', '重機吊掛手', 'ZONE-S3', 'S3區 外牆施工架區', 0, '', 0, 'QRS009', 1, 'SOUTH'),
('WRK-S-010', 'DEMO-S-010', '蕭雅雯（南區示範）', 'CTR-S-03', '高空車操作手', 'ZONE-S3', 'S3區 外牆施工架區', 0, '', 0, 'QRS010', 1, 'SOUTH'),
('WRK-S-011', 'DEMO-S-011', '潘俊偉（南區示範）', 'CTR-S-03', '外牆防墜工', 'ZONE-S3', 'S3區 外牆施工架區', 0, '', 0, 'QRS011', 1, 'SOUTH'),
('WRK-S-012', 'DEMO-S-012', '鍾國華（南區示範）', 'CTR-S-03', '吊裝輔助員', 'ZONE-S3', 'S3區 外牆施工架區', 1, '【南區示範】未經許可進入吊掛警戒區，暫停進場', 0, 'QRS012', 1, 'SOUTH');

INSERT OR IGNORE INTO worker_training (
  id, worker_id, course_name, course_type, hours, completed_date, expires_at, status
) VALUES
('TRN-S-001', 'WRK-S-001', '一般安全衛生教育訓練（南科廠區）', 'GENERAL_OSH', 6, '2026-03-01', '2029-03-01', 'COMPLETED'),
('TRN-S-002', 'WRK-S-002', '一般安全衛生教育訓練（南科廠區）', 'GENERAL_OSH', 6, '2026-03-15', '2029-03-15', 'COMPLETED'),
('TRN-S-003', 'WRK-S-003', '一般安全衛生教育訓練（南科廠區）', 'GENERAL_OSH', 6, '2026-04-10', '2029-04-10', 'COMPLETED'),
('TRN-S-004', 'WRK-S-004', '一般安全衛生教育訓練（南科廠區）', 'GENERAL_OSH', 6, '2026-05-01', '2029-05-01', 'COMPLETED'),
('TRN-S-005', 'WRK-S-005', '一般安全衛生教育訓練（南科廠區）', 'GENERAL_OSH', 6, '2026-02-18', '2029-02-18', 'COMPLETED'),
('TRN-S-006', 'WRK-S-006', '一般安全衛生教育訓練（南科廠區）', 'GENERAL_OSH', 6, '2026-04-22', '2029-04-22', 'COMPLETED'),
('TRN-S-007', 'WRK-S-007', '一般安全衛生教育訓練（南科廠區）', 'GENERAL_OSH', 6, '2026-06-05', '2029-06-05', 'COMPLETED'),
('TRN-S-009', 'WRK-S-009', '一般安全衛生教育訓練（南科廠區）', 'GENERAL_OSH', 6, '2026-03-28', '2029-03-28', 'COMPLETED'),
('TRN-S-010', 'WRK-S-010', '一般安全衛生教育訓練（南科廠區）', 'GENERAL_OSH', 6, '2026-05-20', '2029-05-20', 'COMPLETED'),
('TRN-S-011', 'WRK-S-011', '一般安全衛生教育訓練（南科廠區）', 'GENERAL_OSH', 6, '2026-07-01', '2029-07-01', 'COMPLETED'),
('TRN-S-012', 'WRK-S-012', '一般安全衛生教育訓練（南科廠區）', 'GENERAL_OSH', 6, '2026-01-12', '2029-01-12', 'COMPLETED');

INSERT OR IGNORE INTO worker_certificates (
  id, worker_id, cert_type, cert_name, issued_date, expiry_date, status
) VALUES
('CRT-S-001', 'WRK-S-001', 'SCAFFOLD', '施工架組配作業主管結業證書', '2025-05-01', '2028-05-01', 'VALID'),
('CRT-S-002', 'WRK-S-002', 'FORMWORK', '模板支撐作業主管結業證書', '2025-06-15', '2028-06-15', 'VALID'),
('CRT-S-003', 'WRK-S-003', 'GENERAL', '營建作業現場安全檢點合格證', '2025-07-01', '2028-07-01', 'VALID'),
('CRT-S-004', 'WRK-S-004', 'RIGGING', '吊掛作業人員安全衛生訓練證書', '2025-08-01', '2028-08-01', 'VALID'),
('CRT-S-005', 'WRK-S-005', 'HOT_WORK', '動火作業與氬焊安全訓練證書', '2025-04-10', '2028-04-10', 'VALID'),
('CRT-S-006', 'WRK-S-006', 'CONFINED_SPACE', '缺氧作業主管結業證書', '2025-03-20', '2028-03-20', 'VALID'),
('CRT-S-007', 'WRK-S-007', 'HOT_WORK', '特殊氣體管路安全訓練證書', '2023-03-01', '2026-03-01', 'EXPIRED'),
('CRT-S-009', 'WRK-S-009', 'RIGGING', '重型機具吊掛指揮訓練證書', '2025-09-01', '2028-09-01', 'VALID'),
('CRT-S-010', 'WRK-S-010', 'HIGH_WORK', '高空工作車操作人員訓練證書', '2025-10-01', '2028-10-01', 'VALID'),
('CRT-S-011', 'WRK-S-011', 'HIGH_WORK', '高處防墜系統檢點訓練證書', '2024-01-10', '2027-01-12', 'VALID');

INSERT OR IGNORE INTO attendance_records (
  id, worker_id, contractor_id, zone_id, zone_name,
  check_in_at, check_in_date_taipei, check_out_at, status,
  operated_by, note, is_demo, region_id
) VALUES
('ATT-S-001', 'WRK-S-001', 'CTR-S-01', 'ZONE-S1', 'S1區 微影主廠房', '2026-12-30T07:50:00+08:00', '2026-12-30', NULL, 'ON_SITE', 'DEMO_SEED', '【南區示範】主廠房施工架巡檢進場', 1, 'SOUTH'),
('ATT-S-002', 'WRK-S-002', 'CTR-S-01', 'ZONE-S1', 'S1區 微影主廠房', '2026-12-30T08:00:00+08:00', '2026-12-30', NULL, 'ON_SITE', 'DEMO_SEED', '【南區示範】模板支撐檢查進場', 1, 'SOUTH'),
('ATT-S-003', 'WRK-S-005', 'CTR-S-02', 'ZONE-S2', 'S2區 超純水系統區', '2026-12-29T22:10:00+08:00', '2026-12-29', NULL, 'ON_SITE', 'DEMO_SEED', '【南區示範】夜班跨午夜超純水管路測漏', 1, 'SOUTH'),
('ATT-S-004', 'WRK-S-006', 'CTR-S-02', 'ZONE-S2', 'S2區 超純水系統區', '2026-12-30T08:10:00+08:00', '2026-12-30', '2026-12-30T11:30:00+08:00', 'CHECKED_OUT', 'DEMO_SEED', '【南區示範】儲槽氧氣濃度量測完成離場', 1, 'SOUTH'),
('ATT-S-005', 'WRK-S-009', 'CTR-S-03', 'ZONE-S3', 'S3區 外牆施工架區', '2026-12-30T08:20:00+08:00', '2026-12-30', NULL, 'ON_SITE', 'DEMO_SEED', '【南區示範】重件吊裝警戒作業', 1, 'SOUTH');

INSERT OR IGNORE INTO photo_records (
  id, photo_code, project_id, zone_id, zone_name, contractor_id, contractor_name,
  title, category, description, work_type, related_case_id, created_by,
  captured_at, captured_time_source, created_at, updated_at, is_demo, visibility, region_id
) VALUES
(
  'demo-photo-s01', 'DEMO-S-PH-001', 'SITE-SOUTH-FAB3', 'ZONE-S2', 'S2區 超純水系統區',
  'CTR-S-02', '高雄超純水機電工程有限公司',
  'S2區 局限空間入口未設置氧氣測定看板（改善前）', '改善前',
  '【南區 Demo 模擬紀錄】超純水地下儲槽檢修前未張貼四用氣體量測數據與進入人員清冊，已暫停入槽作業。',
  '局限空間', 'RA-S-001', 'DEMO_SEED',
  '2026-12-28T08:30:00+08:00', 'demo_seed', '2026-12-28T08:35:00Z', '2026-12-28T08:35:00Z', 1, 'public_demo', 'SOUTH'
),
(
  'demo-photo-s02', 'DEMO-S-PH-002', 'SITE-SOUTH-FAB3', 'ZONE-S2', 'S2區 超純水系統區',
  'CTR-S-02', '高雄超純水機電工程有限公司',
  'S2區 局限空間氣體測定看板與強制通風設備就位（改善後）', '改善後',
  '【南區 Demo 模擬紀錄】已完成強制送風機運轉、氧氣濃度 20.9% 量測紀錄看板張貼及專任監護人員就位，待南區工安複查。',
  '局限空間', 'RA-S-001', 'DEMO_SEED',
  '2026-12-28T13:50:00+08:00', 'demo_seed', '2026-12-28T13:55:00Z', '2026-12-28T13:55:00Z', 1, 'public_demo', 'SOUTH'
),
(
  'demo-photo-s03', 'DEMO-S-PH-003', 'SITE-SOUTH-FAB3', 'ZONE-S1', 'S1區 微影主廠房',
  'CTR-S-01', '南科先進廠房營造股份有限公司',
  'S1區 微影主廠房 4F 施工架工作臺寬度與防墜網巡檢', '日常巡檢',
  '【南區 Demo 模擬紀錄】確認施工架工作臺踏板滿鋪、縫隙小於 3 公分且防墜安全網張設完整。',
  '施工架巡檢', 'RA-S-002', 'DEMO_SEED',
  '2026-12-29T09:45:00+08:00', 'demo_seed', '2026-12-29T09:50:00Z', '2026-12-29T09:50:00Z', 1, 'public_demo', 'SOUTH'
),
(
  'demo-photo-s04', 'DEMO-S-PH-004', 'SITE-SOUTH-FAB3', 'ZONE-S3', 'S3區 外牆施工架區',
  'CTR-S-03', '永康高空吊裝安全工程行',
  'S3區 高空工作車吊籃作業安全帶勾掛與警戒管制', '高風險作業',
  '【南區 Demo 模擬紀錄】外牆高空工作車作業人員確實配戴背負式安全帶並勾掛於吊籃專屬錨點。',
  '高風險作業', 'RA-S-003', 'DEMO_SEED',
  '2026-12-29T14:15:00+08:00', 'demo_seed', '2026-12-29T14:20:00Z', '2026-12-29T14:20:00Z', 1, 'public_demo', 'SOUTH'
);

INSERT OR IGNORE INTO photo_comparisons (
  id, before_record_id, after_record_id, related_case_id, description, created_by, is_demo, visibility, region_id
) VALUES
(
  'demo-cmp-s01', 'demo-photo-s01', 'demo-photo-s02', 'RA-S-001',
  '【南區 Demo 改善對照】S2區 超純水儲槽局限空間入口氣體量測與通風改善紀錄（不代表正式結案）。',
  'DEMO_SEED', 1, 'public_demo', 'SOUTH'
);

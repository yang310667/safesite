-- SafeSite Mobile Day 2 — Site Photo Records, R2 Photo Assets & Before/After Comparisons
-- Non-Destructive Migration + Idempotent 12-Record Demo Seed (with 3 Before/After Pairs)
-- Preserves all existing regulation, risk assessment, and AI evaluation tables & data.
-- Security isolation:
--   - Public Web/unauthenticated reads ONLY see rows where is_demo = 1 AND visibility = 'public_demo'.
--   - Authenticated test uploads are stored with is_demo = 0, visibility = 'private_test' and never exposed publicly.

CREATE TABLE IF NOT EXISTS photo_records (
  id TEXT PRIMARY KEY,
  photo_code TEXT NOT NULL,
  project_id TEXT NOT NULL DEFAULT 'PROJ-DEMO-01',
  zone_id TEXT NOT NULL,
  zone_name TEXT NOT NULL DEFAULT '',
  contractor_id TEXT,
  contractor_name TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  category TEXT NOT NULL CHECK (
    category IN ('日常巡檢', '工安缺失', '改善前', '改善後', '高風險作業', '其他')
  ),
  description TEXT NOT NULL DEFAULT '',
  work_type TEXT NOT NULL DEFAULT '',
  related_case_id TEXT,
  created_by TEXT NOT NULL DEFAULT 'DEMO_SEED',
  captured_at TEXT NOT NULL,
  captured_time_source TEXT NOT NULL DEFAULT 'device_clock',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  is_demo INTEGER NOT NULL DEFAULT 1,
  visibility TEXT NOT NULL DEFAULT 'private_test' CHECK (
    visibility IN ('public_demo', 'private_test')
  )
);

CREATE INDEX IF NOT EXISTS idx_photo_records_zone_cat ON photo_records(zone_id, category);
CREATE INDEX IF NOT EXISTS idx_photo_records_contractor ON photo_records(contractor_id);
CREATE INDEX IF NOT EXISTS idx_photo_records_captured ON photo_records(captured_at DESC);
CREATE INDEX IF NOT EXISTS idx_photo_records_case ON photo_records(related_case_id);
CREATE INDEX IF NOT EXISTS idx_photo_records_visibility ON photo_records(is_demo, visibility);

CREATE TABLE IF NOT EXISTS photo_assets (
  id TEXT PRIMARY KEY,
  record_id TEXT NOT NULL REFERENCES photo_records(id) ON DELETE CASCADE,
  asset_role TEXT NOT NULL DEFAULT 'original' CHECK (
    asset_role IN ('original', 'annotated')
  ),
  parent_asset_id TEXT,
  object_key TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL,
  file_size INTEGER NOT NULL,
  width INTEGER,
  height INTEGER,
  content_hash TEXT NOT NULL,
  uploaded_at TEXT NOT NULL DEFAULT (datetime('now')),
  upload_status TEXT NOT NULL DEFAULT 'UPLOADED' CHECK (
    upload_status IN ('PENDING', 'UPLOADED', 'FAILED', 'ORPHAN_CLEANED')
  )
);

CREATE INDEX IF NOT EXISTS idx_photo_assets_record ON photo_assets(record_id, asset_role);
CREATE INDEX IF NOT EXISTS idx_photo_assets_hash ON photo_assets(record_id, content_hash);

CREATE TABLE IF NOT EXISTS photo_comparisons (
  id TEXT PRIMARY KEY,
  before_record_id TEXT NOT NULL REFERENCES photo_records(id) ON DELETE CASCADE,
  after_record_id TEXT NOT NULL REFERENCES photo_records(id) ON DELETE CASCADE,
  related_case_id TEXT,
  description TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT 'DEMO_SEED',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  is_demo INTEGER NOT NULL DEFAULT 1,
  visibility TEXT NOT NULL DEFAULT 'private_test' CHECK (
    visibility IN ('public_demo', 'private_test')
  )
);

CREATE INDEX IF NOT EXISTS idx_photo_comparisons_case ON photo_comparisons(related_case_id);
CREATE INDEX IF NOT EXISTS idx_photo_comparisons_visibility ON photo_comparisons(is_demo, visibility);

-- ============================================================================
-- Idempotent Demo Seed: 12 Fictional Site Photo Records covering all 8 topics
-- (施工架巡檢, 吊掛作業, 臨時用電, 動火作業, 個人防護具, 開口防護, 局限空間, 工地整理整頓)
-- Includes 3 Before/After Comparison Pairs (RA-001, RA-002, RA-003).
-- All seeded records are marked is_demo = 1, visibility = 'public_demo'.
-- ============================================================================

INSERT OR IGNORE INTO photo_records (
  id, photo_code, project_id, zone_id, zone_name, contractor_id, contractor_name,
  title, category, description, work_type, related_case_id, created_by,
  captured_at, captured_time_source, created_at, updated_at, is_demo, visibility
) VALUES
(
  'demo-photo-001', 'DEMO-PH-20261228-001', 'PROJ-DEMO-01', 'ZONE-A', 'A區 鋼構主體',
  'CTR-DEMO-01', '泰安鋼構工程股份有限公司',
  'A區 3F 施工架中欄杆缺漏（改善前）', '改善前',
  '【Demo 模擬紀錄】施工架巡檢發現 3F 工作臺外側中欄杆未固定且缺少腳趾板，已通知承攬商立即停止該區段作業並限期改善。',
  '施工架巡檢', 'RA-001', 'DEMO_SEED',
  '2026-12-26T09:15:00+08:00', 'demo_seed', '2026-12-26T09:20:00Z', '2026-12-26T09:20:00Z', 1, 'public_demo'
),
(
  'demo-photo-002', 'DEMO-PH-20261228-002', 'PROJ-DEMO-01', 'ZONE-A', 'A區 鋼構主體',
  'CTR-DEMO-01', '泰安鋼構工程股份有限公司',
  'A區 3F 施工架護欄與腳趾板補強完成（改善後）', '改善後',
  '【Demo 模擬紀錄】已完成上欄杆 95cm、中欄杆及 10cm 以上腳趾板固定補強；本照片僅供現場紀錄，正式複查結案仍須依工安複查簽核辦理。',
  '施工架巡檢', 'RA-001', 'DEMO_SEED',
  '2026-12-26T15:30:00+08:00', 'demo_seed', '2026-12-26T15:35:00Z', '2026-12-26T15:35:00Z', 1, 'public_demo'
),
(
  'demo-photo-003', 'DEMO-PH-20261227-003', 'PROJ-DEMO-01', 'ZONE-C', 'C區 機電管道間',
  'CTR-DEMO-04', '岳昇機電工程有限公司',
  'C區 臨時配電盤落地配線與積水風險（改善前）', '改善前',
  '【Demo 模擬紀錄】臨時用電延長線跨設於潮濕地面，分電箱門未上鎖且缺少漏電斷路器點檢卡。',
  '臨時用電', 'RA-002', 'DEMO_SEED',
  '2026-12-27T10:20:00+08:00', 'demo_seed', '2026-12-27T10:25:00Z', '2026-12-27T10:25:00Z', 1, 'public_demo'
),
(
  'demo-photo-004', 'DEMO-PH-20261227-004', 'PROJ-DEMO-01', 'ZONE-C', 'C區 機電管道間',
  'CTR-DEMO-04', '岳昇機電工程有限公司',
  'C區 臨時配電盤絕緣架高與漏電斷路器完成（改善後）', '改善後',
  '【Demo 模擬紀錄】已改採絕緣支架架高配線、增設高感度高速型漏電斷路器並張貼單線圖與點檢表；待專責工安人員現場複驗。',
  '臨時用電', 'RA-002', 'DEMO_SEED',
  '2026-12-27T16:45:00+08:00', 'demo_seed', '2026-12-27T16:50:00Z', '2026-12-27T16:50:00Z', 1, 'public_demo'
),
(
  'demo-photo-005', 'DEMO-PH-20261227-005', 'PROJ-DEMO-01', 'ZONE-B', 'B區 地下室開挖',
  'CTR-DEMO-03', '永築模板工程有限公司',
  'B區 B2 樓板開口未固定護蓋（改善前）', '改善前',
  '【Demo 模擬紀錄】開口防護蓋板僅暫時擺放未加釘固定，且缺少「危險開口請勿移動」明顯標示。',
  '開口防護', 'RA-003', 'DEMO_SEED',
  '2026-12-27T08:40:00+08:00', 'demo_seed', '2026-12-27T08:45:00Z', '2026-12-27T08:45:00Z', 1, 'public_demo'
),
(
  'demo-photo-006', 'DEMO-PH-20261227-006', 'PROJ-DEMO-01', 'ZONE-B', 'B區 地下室開挖',
  'CTR-DEMO-03', '永築模板工程有限公司',
  'B區 B2 樓板開口鎖固護蓋與護欄圍設（改善後）', '改善後',
  '【Demo 模擬紀錄】已以膨脹螺絲固定高強度覆蓋板並加設周邊 90cm 以上臨時護欄及反光警示標誌；待複查確認。',
  '開口防護', 'RA-003', 'DEMO_SEED',
  '2026-12-27T14:10:00+08:00', 'demo_seed', '2026-12-27T14:15:00Z', '2026-12-27T14:15:00Z', 1, 'public_demo'
),
(
  'demo-photo-007', 'DEMO-PH-20261228-007', 'PROJ-DEMO-01', 'ZONE-E', 'E區 材料吊運區',
  'CTR-DEMO-02', '宏宇營造工程股份有限公司',
  'E區 塔式起重機吊掛作業半徑警戒管制', '高風險作業',
  '【Demo 模擬紀錄】吊掛作業前檢點吊鉤防滑舌片正常、下方設置連桿護圍與閃光警示燈，並由專任指揮手管制人員進出。',
  '吊掛作業', 'RA-004', 'DEMO_SEED',
  '2026-12-28T08:50:00+08:00', 'demo_seed', '2026-12-28T08:55:00Z', '2026-12-28T08:55:00Z', 1, 'public_demo'
),
(
  'demo-photo-008', 'DEMO-PH-20261228-008', 'PROJ-DEMO-01', 'ZONE-C', 'C區 機電管道間',
  'CTR-DEMO-05', '盛達空調配管股份有限公司',
  'C區 動火焊接作業滅火器與阻燃防火毯配置', '高風險作業',
  '【Demo 模擬紀錄】冰水管路電焊作業前確認：現場備妥兩具檢驗有效乾粉滅火器、防火毯完整鋪設，動火許可證已張貼。',
  '動火作業', 'RA-005', 'DEMO_SEED',
  '2026-12-28T09:30:00+08:00', 'demo_seed', '2026-12-28T09:35:00Z', '2026-12-28T09:35:00Z', 1, 'public_demo'
),
(
  'demo-photo-009', 'DEMO-PH-20261228-009', 'PROJ-DEMO-01', 'ZONE-D', 'D區 屋頂高架作業',
  'CTR-DEMO-01', '泰安鋼構工程股份有限公司',
  'D區 高處作業全身背負式安全帶與安全帽抽查', '日常巡檢',
  '【Demo 模擬紀錄】屋頂高架作業人員確實配戴下巴帶扣緊之安全帽與 CNS 14253-1 全身背負式安全帶，雙掛鉤皆掛設於水平安全母索。',
  '個人防護具', 'RA-001', 'DEMO_SEED',
  '2026-12-28T10:15:00+08:00', 'demo_seed', '2026-12-28T10:20:00Z', '2026-12-28T10:20:00Z', 1, 'public_demo'
),
(
  'demo-photo-010', 'DEMO-PH-20261228-010', 'PROJ-DEMO-01', 'ZONE-B', 'B區 地下室開挖',
  'CTR-DEMO-06', '鼎鑫弱電系統工程有限公司',
  'B區 局限空間通風送風機與四用氣體偵測紀錄', '高風險作業',
  '【Demo 模擬紀錄】地下管道間進場前連續監測氧氣濃度 20.9%、硫化氫 0 ppm、一氧化碳 0 ppm，機械強制換氣正常運轉。',
  '局限空間', 'RA-006', 'DEMO_SEED',
  '2026-12-28T11:05:00+08:00', 'demo_seed', '2026-12-28T11:10:00Z', '2026-12-28T11:10:00Z', 1, 'public_demo'
),
(
  'demo-photo-011', 'DEMO-PH-20261228-011', 'PROJ-DEMO-01', 'ZONE-A', 'A區 鋼構主體',
  'CTR-DEMO-02', '宏宇營造工程股份有限公司',
  'A區 主要逃生通道材料堆置阻礙缺失', '工安缺失',
  '【Demo 模擬紀錄】工地整理整頓巡檢發現鋼構短料與包裝棧板堆置於消防栓與人員逃生動線旁，已開立缺失要求當日清運定位。',
  '工地整理整頓', 'DEF-2026-011', 'DEMO_SEED',
  '2026-12-28T13:20:00+08:00', 'demo_seed', '2026-12-28T13:25:00Z', '2026-12-28T13:25:00Z', 1, 'public_demo'
),
(
  'demo-photo-012', 'DEMO-PH-20261228-012', 'PROJ-DEMO-01', 'ZONE-E', 'E區 材料吊運區',
  'CTR-DEMO-02', '宏宇營造工程股份有限公司',
  'E區 物料堆置區 5S 分區劃線與通道淨空巡檢', '日常巡檢',
  '【Demo 模擬紀錄】工地整理整頓良好示範：鋼材依規格置於枕木上並設置防滾落擋塊，人車分道標線清晰且滅火器材周圍保持淨空。',
  '工地整理整頓', 'RA-004', 'DEMO_SEED',
  '2026-12-28T14:40:00+08:00', 'demo_seed', '2026-12-28T14:45:00Z', '2026-12-28T14:45:00Z', 1, 'public_demo'
);

-- Seed 3 Before/After Comparison Pairs (RA-001, RA-002, RA-003)
INSERT OR IGNORE INTO photo_comparisons (
  id, before_record_id, after_record_id, related_case_id, description,
  created_by, created_at, is_demo, visibility
) VALUES
(
  'demo-cmp-001', 'demo-photo-001', 'demo-photo-002', 'RA-001',
  '【Demo 改善對照】A區 3F 施工架中欄杆與腳趾板補設完成（僅供現場影像對照，不代表已正式通過工安複查結案）。',
  'DEMO_SEED', '2026-12-26T15:40:00Z', 1, 'public_demo'
),
(
  'demo-cmp-002', 'demo-photo-003', 'demo-photo-004', 'RA-002',
  '【Demo 改善對照】C區臨時用電改採絕緣架高配線並加設高速型漏電斷路器與點檢卡（待專責工安複驗）。',
  'DEMO_SEED', '2026-12-27T17:00:00Z', 1, 'public_demo'
),
(
  'demo-cmp-003', 'demo-photo-005', 'demo-photo-006', 'RA-003',
  '【Demo 改善對照】B區 B2 樓板開口改為膨脹螺絲鎖固護蓋並加設臨時護欄與反光警示（待複查確認）。',
  'DEMO_SEED', '2026-12-27T14:25:00Z', 1, 'public_demo'
);

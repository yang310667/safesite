/**
 * SafeSite Day 7.5 — Idempotent Risk Assessment Demo Seed & Non-Destructive D1 Migration Generator
 * Generates:
 * 1. worker/data/seeded-risk-assessment-demo.json
 * 2. worker/migrations/0012_day75_risk_assessment.sql (5 new tables, idempotent INSERT OR REPLACE)
 *
 * Notice: All records are explicitly marked is_demo_data = 1 (fictional construction Demo data only).
 * Re-running this script or migration NEVER creates duplicate cases and NEVER alters existing regulation tables.
 */

import fs from 'node:fs';
import path from 'node:path';

const WORKER_DIR = path.resolve(process.cwd(), 'worker');
const DATA_DIR = path.join(WORKER_DIR, 'data');
const MIGRATIONS_DIR = path.join(WORKER_DIR, 'migrations');

const sqlEscape = (val) => {
  if (val === null || val === undefined) return 'NULL';
  return `'${String(val).replace(/'/g, "''")}'`;
};

function calcLevel(score) {
  if (score >= 17) return 'CRITICAL';
  if (score >= 10) return 'HIGH';
  if (score >= 5) return 'MEDIUM';
  return 'LOW';
}

const matrixConfig = {
  id: 'CFG-RM-DEMO-V1',
  version: 'RM-DEMO-v1.0',
  name: 'SafeSite 5×5 工地風險矩陣評估示範方法 (Demo)',
  description:
    '採 5 級發生可能性 (Likelihood) × 5 級嚴重度 (Severity) 計算風險值 R = L × S。本分級門檻僅為可調整之示範評估方法，非法規強制標準，企業正式導入前應依專案安衛規範審定。',
  is_default: 1,
  is_demo_method: 1,
  thresholds_json: JSON.stringify([
    { level: 'LOW', label: '低風險', min: 1, max: 4, color: '#15803D', actionHint: '維持現行標準作業與日常自主檢查' },
    { level: 'MEDIUM', label: '中風險', min: 5, max: 9, color: '#CA8A04', actionHint: '落實既有防護措施並列入定期巡檢追蹤' },
    { level: 'HIGH', label: '高風險', min: 10, max: 16, color: '#EA580C', actionHint: '須限期提出工程／管理改善並經工安複評確認' },
    { level: 'CRITICAL', label: '極高風險', min: 17, max: 25, color: '#DC2626', actionHint: '原則禁止逕行施工，應立即隔離並採優先消除或工程控制後複評' },
  ]),
  likelihood_scale_json: JSON.stringify([
    { score: 1, label: '極低 (1)', desc: '罕見發生，需多重防護同時失效' },
    { score: 2, label: '低 (2)', desc: '偶爾可能發生，具一定防護控制' },
    { score: 3, label: '中 (3)', desc: '於施工期間有可能發生' },
    { score: 4, label: '高 (4)', desc: '極可能於近期作業中發生' },
    { score: 5, label: '極高 (5)', desc: '幾乎必然發生，現場已見立即徵兆' },
  ]),
  severity_scale_json: JSON.stringify([
    { score: 1, label: '輕微 (1)', desc: '僅須簡易急救，無損失工時' },
    { score: 2, label: '次要 (2)', desc: '需醫療處置或輕微設備損壞' },
    { score: 3, label: '中度 (3)', desc: '造成損失工時傷害或可復原住院' },
    { score: 4, label: '嚴重 (4)', desc: '造成永久失能、重傷或重大財損' },
    { score: 5, label: '災難 (5)', desc: '可能致死、多人重傷或重大停工事故' },
  ]),
  created_at: '2026-11-25T08:00:00+08:00',
  created_by: '林雅婷 (EHS)',
};

const PROJECT_ID = 'SITE-FAB-X1';
const PROJECT_NAME = '新竹先進製程晶圓廠新建工程 (Fab-X1)';

const ZONES = {
  'ZONE-A': 'Zone-A 主廠房潔淨室棟',
  'ZONE-B': 'Zone-B 動力系統與廠務棟',
  'ZONE-C': 'Zone-C 屋頂排氣與鋼構高空區',
  'ZONE-D': 'Zone-D 地下管溝與土木開挖區',
};

const CONTRACTORS = {
  'CTR-001': '宏泰機電工程有限公司',
  'CTR-002': '巨鼎鋼構重工股份有限公司',
  'CTR-003': '永固基礎營造股份有限公司',
  'CTR-004': '精銳潔淨室空調工程有限公司',
  'CTR-005': '翔順起重吊掛企業有限公司',
  'CTR-006': '安盾高空鷹架工程行',
};

// 12 complete fictional construction risk cases matching all 12 required site scenarios & lifecycle states
const riskCases = [
  {
    id: 'RA-001',
    case_no: 'RA-001',
    project_id: PROJECT_ID,
    project_name: PROJECT_NAME,
    zone_id: 'ZONE-A',
    zone_name: ZONES['ZONE-A'],
    contractor_id: 'CTR-006',
    contractor_name: CONTRACTORS['CTR-006'],
    work_item: '高處施工架作業',
    hazard_type: '墜落與倒塌危害',
    hazard_summary: '【Demo 模擬】主廠房 4F 外牆系統式施工架搭拆與工作臺踏板固定作業，高度逾 8 公尺，存在踏板縫隙過大、中欄杆缺失及強風傾倒風險。',
    assessor_name: '林雅婷',
    assessed_date: '2026-11-30',
    due_date: '2026-12-28',
    case_status: 'PENDING_REASSESSMENT', // 已改善但待複評（不得計入已驗證降低風險！）
    is_demo_data: 1,
    created_at: '2026-11-30T09:00:00+08:00',
    created_by: '林雅婷',
    updated_at: '2026-12-24T15:20:00+08:00',
    updated_by: '邱俊傑',
  },
  {
    id: 'RA-002',
    case_no: 'RA-002',
    project_id: PROJECT_ID,
    project_name: PROJECT_NAME,
    zone_id: 'ZONE-C',
    zone_name: ZONES['ZONE-C'],
    contractor_id: 'CTR-005',
    contractor_name: CONTRACTORS['CTR-005'],
    work_item: '大型機具吊掛作業',
    hazard_type: '物體飛落與吊掛傾覆',
    hazard_summary: '【Demo 模擬】160 噸移動式起重機執行屋頂排氣風車主機（重 12 噸）長半徑吊裝作業；改善後經複評仍屬高殘餘風險，須全程駐點管制。',
    assessor_name: '林雅婷',
    assessed_date: '2026-11-29',
    due_date: '2026-12-20',
    case_status: 'COMPLETED', // 改善後仍具有較高殘餘風險 (V3 Verified R=12 HIGH!)
    is_demo_data: 1,
    created_at: '2026-11-29T10:15:00+08:00',
    created_by: '林雅婷',
    updated_at: '2026-12-21T16:40:00+08:00',
    updated_by: '林雅婷',
  },
  {
    id: 'RA-003',
    case_no: 'RA-003',
    project_id: PROJECT_ID,
    project_name: PROJECT_NAME,
    zone_id: 'ZONE-C',
    zone_name: ZONES['ZONE-C'],
    contractor_id: 'CTR-002',
    contractor_name: CONTRACTORS['CTR-002'],
    work_item: '易踏穿屋頂維修',
    hazard_type: '屋頂踏穿墜落危害',
    hazard_summary: '【Demo 模擬】屋頂採光浪板與金屬烤漆板區域排氣管線檢修，高度 14 公尺，未滿鋪寬度 30 公分以上防踏穿踏板及下方安全網，屬極高風險且尚未改善。',
    assessor_name: '鄭明哲',
    assessed_date: '2026-12-18',
    due_date: '2026-12-27',
    case_status: 'PENDING_IMPROVEMENT', // 極高風險且尚未改善
    is_demo_data: 1,
    created_at: '2026-12-18T08:45:00+08:00',
    created_by: '鄭明哲',
    updated_at: '2026-12-18T08:45:00+08:00',
    updated_by: '鄭明哲',
  },
  {
    id: 'RA-004',
    case_no: 'RA-004',
    project_id: PROJECT_ID,
    project_name: PROJECT_NAME,
    zone_id: 'ZONE-D',
    zone_name: ZONES['ZONE-D'],
    contractor_id: 'CTR-003',
    contractor_name: CONTRACTORS['CTR-003'],
    work_item: '局限空間作業',
    hazard_type: '缺氧與有害氣體中毒',
    hazard_summary: '【Demo 模擬】地下 B2 廢水調節池與集水井內部防水塗裝作業，通風不良且恐積聚硫化氫及有機溶劑蒸氣，正架設強制送風與連續氣體監測設備。',
    assessor_name: '林雅婷',
    assessed_date: '2026-12-03',
    due_date: '2026-12-29',
    case_status: 'IN_PROGRESS', // 改善中
    is_demo_data: 1,
    created_at: '2026-12-03T11:00:00+08:00',
    created_by: '林雅婷',
    updated_at: '2026-12-22T14:10:00+08:00',
    updated_by: '黃宇軒',
  },
  {
    id: 'RA-005',
    case_no: 'RA-005',
    project_id: PROJECT_ID,
    project_name: PROJECT_NAME,
    zone_id: 'ZONE-B',
    zone_name: ZONES['ZONE-B'],
    contractor_id: 'CTR-001',
    contractor_name: CONTRACTORS['CTR-001'],
    work_item: '臨時用電作業',
    hazard_type: '感電與電弧灼傷',
    hazard_summary: '【Demo 模擬】廠務棟 1F 臨時配電盤分路銜接與潮濕區域移動電纜佈線，部分分路漏電斷路器敏感度待校驗並進行電線架高改善中。',
    assessor_name: '郭俊彥',
    assessed_date: '2026-12-06',
    due_date: '2026-12-30',
    case_status: 'IN_PROGRESS', // 改善中
    is_demo_data: 1,
    created_at: '2026-12-06T09:30:00+08:00',
    created_by: '郭俊彥',
    updated_at: '2026-12-23T11:20:00+08:00',
    updated_by: '劉佩珊',
  },
  {
    id: 'RA-006',
    case_no: 'RA-006',
    project_id: PROJECT_ID,
    project_name: PROJECT_NAME,
    zone_id: 'ZONE-A',
    zone_name: ZONES['ZONE-A'],
    contractor_id: 'CTR-004',
    contractor_name: CONTRACTORS['CTR-004'],
    work_item: '動火及電焊作業',
    hazard_type: '火災爆炸與飛濺火花',
    hazard_summary: '【Demo 模擬】潔淨室夾層排氣風管氬焊與切割作業，下方鄰近保溫包材；已完成防火毯隔離、雙具滅火器配置、專人監火與自動電擊防止裝置複查。',
    assessor_name: '林雅婷',
    assessed_date: '2026-12-01',
    due_date: '2026-12-15',
    case_status: 'COMPLETED', // 已完成改善及複評
    is_demo_data: 1,
    created_at: '2026-12-01T13:20:00+08:00',
    created_by: '林雅婷',
    updated_at: '2026-12-16T16:00:00+08:00',
    updated_by: '林雅婷',
  },
  {
    id: 'RA-007',
    case_no: 'RA-007',
    project_id: PROJECT_ID,
    project_name: PROJECT_NAME,
    zone_id: 'ZONE-D',
    zone_name: ZONES['ZONE-D'],
    contractor_id: 'CTR-003',
    contractor_name: CONTRACTORS['CTR-003'],
    work_item: '深開挖作業',
    hazard_type: '土石崩塌與管線挖損',
    hazard_summary: '【Demo 模擬】外圍共同管溝深度 3.8 公尺開挖與 H 型鋼擋土支撐作業，鄰近既有高壓管線且雨後邊坡含水率偏高，待補強水平支撐與坡頂截水溝。',
    assessor_name: '葉宗翰',
    assessed_date: '2026-12-19',
    due_date: '2026-12-28',
    case_status: 'PENDING_IMPROVEMENT', // 高風險且尚未改善
    is_demo_data: 1,
    created_at: '2026-12-19T14:00:00+08:00',
    created_by: '葉宗翰',
    updated_at: '2026-12-19T14:00:00+08:00',
    updated_by: '葉宗翰',
  },
  {
    id: 'RA-008',
    case_no: 'RA-008',
    project_id: PROJECT_ID,
    project_name: PROJECT_NAME,
    zone_id: 'ZONE-B',
    zone_name: ZONES['ZONE-B'],
    contractor_id: 'CTR-001',
    contractor_name: CONTRACTORS['CTR-001'],
    work_item: '化學品搬運',
    hazard_type: '腐蝕性液體洩漏接觸',
    hazard_summary: '【Demo 模擬】廠務棟水處理區酸鹼清洗劑桶槽搬運與接管測試，正增設防溢堤托盤、緊急沖淋洗眼器檢點及更新現場 SDS 標示。',
    assessor_name: '林雅婷',
    assessed_date: '2026-12-08',
    due_date: '2026-12-29',
    case_status: 'IN_PROGRESS', // 改善中
    is_demo_data: 1,
    created_at: '2026-12-08T10:00:00+08:00',
    created_by: '林雅婷',
    updated_at: '2026-12-23T15:00:00+08:00',
    updated_by: '劉佩珊',
  },
  {
    id: 'RA-009',
    case_no: 'RA-009',
    project_id: PROJECT_ID,
    project_name: PROJECT_NAME,
    zone_id: 'ZONE-B',
    zone_name: ZONES['ZONE-B'],
    contractor_id: 'CTR-005',
    contractor_name: CONTRACTORS['CTR-005'],
    work_item: '堆高機作業',
    hazard_type: '車輛撞擊與翻覆危害',
    hazard_summary: '【Demo 模擬】廠務棟卸料平臺 3 噸配衡型堆高機棧板搬運，廠商已補齊人車分道警示線、藍光投影與倒車蜂鳴器，待工安中心實地複評確認。',
    assessor_name: '郭俊彥',
    assessed_date: '2026-12-04',
    due_date: '2026-12-27',
    case_status: 'PENDING_REASSESSMENT', // 已改善待複評
    is_demo_data: 1,
    created_at: '2026-12-04T15:30:00+08:00',
    created_by: '郭俊彥',
    updated_at: '2026-12-25T10:00:00+08:00',
    updated_by: '高志偉',
  },
  {
    id: 'RA-010',
    case_no: 'RA-010',
    project_id: PROJECT_ID,
    project_name: PROJECT_NAME,
    zone_id: 'ZONE-C',
    zone_name: ZONES['ZONE-C'],
    contractor_id: 'CTR-002',
    contractor_name: CONTRACTORS['CTR-002'],
    work_item: '高溫戶外作業',
    hazard_type: '熱危害與熱衰竭',
    hazard_summary: '【Demo 模擬】屋頂戶外無遮蔽鋼構螺栓鎖固作業，已增設遮陽網、降溫噴霧扇、足量飲水與熱指數分級輪班休息制度並通過複評。',
    assessor_name: '許文傑',
    assessed_date: '2026-12-02',
    due_date: '2026-12-18',
    case_status: 'COMPLETED', // 已完成改善及複評
    is_demo_data: 1,
    created_at: '2026-12-02T09:10:00+08:00',
    created_by: '許文傑',
    updated_at: '2026-12-19T14:30:00+08:00',
    updated_by: '林雅婷',
  },
  {
    id: 'RA-011',
    case_no: 'RA-011',
    project_id: PROJECT_ID,
    project_name: PROJECT_NAME,
    zone_id: 'ZONE-A',
    zone_name: ZONES['ZONE-A'],
    contractor_id: 'CTR-004',
    contractor_name: CONTRACTORS['CTR-004'],
    work_item: '物料搬運',
    hazard_type: '人因肌肉骨骼與壓砸傷',
    hazard_summary: '【Demo 模擬】潔淨室 FFU 機組與風管人工搬運至 3F 施工區，已改採油壓省力搬運車並實施雙人協同搬運規範，複評風險已降至低風險。',
    assessor_name: '鄭明哲',
    assessed_date: '2026-12-05',
    due_date: '2026-12-19',
    case_status: 'COMPLETED', // 已完成改善及複評
    is_demo_data: 1,
    created_at: '2026-12-05T11:20:00+08:00',
    created_by: '鄭明哲',
    updated_at: '2026-12-20T11:45:00+08:00',
    updated_by: '鄭明哲',
  },
  {
    id: 'RA-012',
    case_no: 'RA-012',
    project_id: PROJECT_ID,
    project_name: PROJECT_NAME,
    zone_id: 'ZONE-B',
    zone_name: ZONES['ZONE-B'],
    contractor_id: 'CTR-001',
    contractor_name: CONTRACTORS['CTR-001'],
    work_item: '一般設備巡檢',
    hazard_type: '滑倒絆倒與旋轉捲夾',
    hazard_summary: '【Demo 模擬】廠務棟冰水泵浦與空壓機日常目視抄表巡檢，已完成地面防滑條貼附、管路標示與護罩固定螺絲清點複評。',
    assessor_name: '郭俊彥',
    assessed_date: '2026-12-07',
    due_date: '2026-12-17',
    case_status: 'COMPLETED', // 已完成改善及複評
    is_demo_data: 1,
    created_at: '2026-12-07T08:50:00+08:00',
    created_by: '郭俊彥',
    updated_at: '2026-12-17T16:15:00+08:00',
    updated_by: '郭俊彥',
  },
];

// Multi-hazard breakdown per case (26 rows total)
const riskHazards = [
  { id: 'HZ-001-1', case_id: 'RA-001', step_no: 1, work_step: '施工架高空組配與橫桿鎖固', hazard_type: '墜落危害', hazard_description: '作業高度逾 8 公尺且臨邊中欄杆未齊備，作業人員移動時易失足墜落', potential_consequence: '人員重傷或致死' },
  { id: 'HZ-001-2', case_id: 'RA-001', step_no: 2, work_step: '工作臺踏板鋪設與物料暫置', hazard_type: '物體飛落／踩空', hazard_description: '踏板間縫隙超過 3 公分且未設置高度 10 公分以上腳趾板', potential_consequence: '手工具掉落砸傷下方人員或人員踩空扭傷' },
  { id: 'HZ-002-1', case_id: 'RA-002', step_no: 1, work_step: '160 噸起重機外伸撐座架設', hazard_type: '機具傾覆', hazard_description: '地盤承載力評估不足或枕木鋪設面積不夠，導致重件吊起時傾斜翻覆', potential_consequence: '起重機翻覆造成重大人員傷亡與廠房損毀' },
  { id: 'HZ-002-2', case_id: 'RA-002', step_no: 2, work_step: '屋頂排氣風車起吊與迴轉定位', hazard_type: '吊掛物掉落與碰撞', hazard_description: '吊索過載、強風擺盪或非相關人員誤入吊舉物下方迴轉半徑', potential_consequence: '重物墜落壓傷人員或撞擊既有鋼構' },
  { id: 'HZ-003-1', case_id: 'RA-003', step_no: 1, work_step: '屋頂採光板旁管線檢修步行', hazard_type: '屋頂踏穿墜落', hazard_description: '未鋪設寬度 30 公分以上防踏穿強度踏板且未設安全網，誤踩採光板即刻踏穿', potential_consequence: '自 14 公尺屋頂墜落致死' },
  { id: 'HZ-003-2', case_id: 'RA-003', step_no: 2, work_step: '屋頂臨邊工具傳遞', hazard_type: '高空墜落與掉落物', hazard_description: '臨邊未設安全母索有效錨固點，人員探身傳遞零件失衡', potential_consequence: '人員墜落或零件飛落' },
  { id: 'HZ-004-1', case_id: 'RA-004', step_no: 1, work_step: '進入地下 B2 廢水調節池前檢驗', hazard_type: '缺氧危害', hazard_description: '密閉槽體氧氣濃度可能低於 18% 且未實施作業前及連續通風換氣', potential_consequence: '作業人員迅速缺氧昏迷甚至致死' },
  { id: 'HZ-004-2', case_id: 'RA-004', step_no: 2, work_step: '池內環氧樹脂防水塗裝', hazard_type: '有機溶劑中毒與燃爆', hazard_description: '揮發性有機溶劑累積超過爆炸下限或容許暴露濃度', potential_consequence: '急性中毒、暈厥或靜電引燃閃爆' },
  { id: 'HZ-005-1', case_id: 'RA-005', step_no: 1, work_step: '臨時配電盤分路接線', hazard_type: '感電與電弧灼傷', hazard_description: '未落實停電上鎖掛牌（LOTO）及檢電確認即進行活線作業', potential_consequence: '感電休克或電弧燒燙傷' },
  { id: 'HZ-005-2', case_id: 'RA-005', step_no: 2, work_step: '潮濕通道移動電纜延伸', hazard_type: '漏電感電', hazard_description: '電線拖地泡水絕緣破損且未配置高速型漏電斷路器', potential_consequence: '過往人員觸電受傷' },
  { id: 'HZ-006-1', case_id: 'RA-006', step_no: 1, work_step: '排氣風管氬焊與砂輪切割', hazard_type: '火災與火花飛濺', hazard_description: '高溫焊渣與火花濺落至下方保溫材料與紙箱引起悶燒', potential_consequence: '潔淨室夾層火警與濃煙擴散' },
  { id: 'HZ-006-2', case_id: 'RA-006', step_no: 2, work_step: '交流電焊機操作', hazard_type: '二次側感電', hazard_description: '焊機未裝設有效自動電擊防止裝置或地線夾接觸不良', potential_consequence: '焊工感電傷害' },
  { id: 'HZ-007-1', case_id: 'RA-007', step_no: 1, work_step: '3.8 公尺深管溝開挖與支撐架設', hazard_type: '邊坡崩塌活埋', hazard_description: '降雨後土質軟化且未依技師設計確實安裝預壓水平支撐', potential_consequence: '溝壁崩塌掩埋溝底施工人員' },
  { id: 'HZ-007-2', case_id: 'RA-007', step_no: 2, work_step: '怪手挖除表土與管線交會段', hazard_type: '地下既設管線挖損', hazard_description: '未以人工試挖確認既有電力與化學管線精確高程即用機具開挖', potential_consequence: '高壓感電或管線破裂外洩' },
  { id: 'HZ-008-1', case_id: 'RA-008', step_no: 1, work_step: '腐蝕性酸鹼桶裝化學品卸貨與移置', hazard_type: '化學品潑濺腐蝕', hazard_description: '桶體碰撞傾倒破裂造成強酸／強鹼噴濺至眼睛或皮膚', potential_consequence: '化學性灼傷或視力受損' },
  { id: 'HZ-008-2', case_id: 'RA-008', step_no: 2, work_step: '化學管線臨時接頭拆裝', hazard_type: '殘液外洩與吸入危害', hazard_description: '管內殘壓未洩放完成即拆卸法蘭，且未設二次防溢盤', potential_consequence: '有害酸霧吸入及環境污染' },
  { id: 'HZ-009-1', case_id: 'RA-009', step_no: 1, work_step: '卸料區 3 噸堆高機倒車與轉彎', hazard_type: '人車碰撞', hazard_description: '卸料通道視線死角未設人車分道與專人引導，易撞擊步行人員', potential_consequence: '人員遭輾壓或撞擊骨折' },
  { id: 'HZ-009-2', case_id: 'RA-009', step_no: 2, work_step: '高層貨架棧板堆疊', hazard_type: '堆高機傾覆與貨物滑落', hazard_description: '超載或貨叉舉升過高行駛且未繫駕駛座安全帶', potential_consequence: '翻車壓傷駕駛或貨物砸落' },
  { id: 'HZ-010-1', case_id: 'RA-010', step_no: 1, work_step: '午間戶外屋頂鋼構螺栓鎖固', hazard_type: '熱中暑與熱衰竭', hazard_description: '高熱指數下連續曝曬作業超過 1 小時且未補充電解質水分', potential_consequence: '人員暈眩中暑並衍生高處墜落' },
  { id: 'HZ-010-2', case_id: 'RA-010', step_no: 2, work_step: '高溫金屬構件接觸', hazard_type: '接觸高溫灼傷', hazard_description: '日照後鋼構表面溫度偏高，徒手扶握易燙傷', potential_consequence: '手部灼傷或縮手失衡' },
  { id: 'HZ-011-1', case_id: 'RA-011', step_no: 1, work_step: 'FFU 風機濾網單元搬運上樓', hazard_type: '人因肌肉拉傷', hazard_description: '單件重量逾 25 公斤由單人彎腰徒手搬運，易致腰椎拉傷', potential_consequence: '下背痛與肌肉骨骼職業傷害' },
  { id: 'HZ-011-2', case_id: 'RA-011', step_no: 2, work_step: '狹窄廊道風管堆疊移動', hazard_type: '夾傷與銳邊割傷', hazard_description: '鍍鋅風管折邊鋒利且推車轉彎空間窄小', potential_consequence: '手部割傷或指節夾傷' },
  { id: 'HZ-012-1', case_id: 'RA-012', step_no: 1, work_step: '冰水主機房通道抄表巡視', hazard_type: '滑倒絆倒', hazard_description: '冷凝水滴落地面濕滑且照明局部不足', potential_consequence: '滑倒挫傷或撞擊設備邊角' },
  { id: 'HZ-012-2', case_id: 'RA-012', step_no: 2, work_step: '運轉中泵浦聯軸器目視點檢', hazard_type: '旋轉捲夾', hazard_description: '人員衣物或手部過於靠近未鎖緊之聯軸器護罩', potential_consequence: '手指捲夾受傷' },
];

// Controls categorized strictly by Hierarchy of Controls (ELIMINATION / SUBSTITUTION / ENGINEERING / ADMINISTRATIVE / PPE)
// Distinguishing EXISTING vs NEW_IMPROVEMENT
const riskControls = [
  { id: 'CTL-001-1', case_id: 'RA-001', control_phase: 'EXISTING', hierarchy_level: 'PPE', description: '施工人員佩掛背負式安全帶及雙掛鉤安全帽', owner_name: '邱俊傑', implementation_status: 'IMPLEMENTED' },
  { id: 'CTL-001-2', case_id: 'RA-001', control_phase: 'NEW_IMPROVEMENT', hierarchy_level: 'ENGINEERING', description: '改用滿鋪鋼製防滑踏板（寬度 >= 40cm、縫隙 <= 3cm）並補齊上中欄杆與 10cm 腳趾板、依技師圖說補強壁連座', owner_name: '邱俊傑', implementation_status: 'IMPLEMENTED' },
  { id: 'CTL-001-3', case_id: 'RA-001', control_phase: 'NEW_IMPROVEMENT', hierarchy_level: 'ADMINISTRATIVE', description: '指派合格施工架組配作業主管全程在場監督並完成搭設後檢點表（待工安中心複評）', owner_name: '邱俊傑', implementation_status: 'IMPLEMENTED' },

  { id: 'CTL-002-1', case_id: 'RA-002', control_phase: 'EXISTING', hierarchy_level: 'ADMINISTRATIVE', description: '檢核起重機一機三證及操作手、吊掛手、指揮手資格證照', owner_name: '高志偉', implementation_status: 'IMPLEMENTED' },
  { id: 'CTL-002-2', case_id: 'RA-002', control_phase: 'NEW_IMPROVEMENT', hierarchy_level: 'ENGINEERING', description: '重算地盤承載並加鋪 20mm 厚大型鋼板、裝設過捲揚預防與風速即時警報器（風速 >= 10m/s 停止吊掛）', owner_name: '高志偉', implementation_status: 'IMPLEMENTED' },
  { id: 'CTL-002-3', case_id: 'RA-002', control_phase: 'NEW_IMPROVEMENT', hierarchy_level: 'ADMINISTRATIVE', description: '擴大 1.5 倍吊舉物下方管制區圍籬並派專職交管哨全程管制，高風險許可逐次核准（仍具高殘餘風險）', owner_name: '林雅婷', implementation_status: 'IMPLEMENTED' },

  { id: 'CTL-003-1', case_id: 'RA-003', control_phase: 'EXISTING', hierarchy_level: 'PPE', description: '現場僅配置個人安全帶，尚缺乏有效獨立錨固點與防踏穿設施', owner_name: '蔡佳蓉', implementation_status: 'IMPLEMENTED' },
  { id: 'CTL-003-2', case_id: 'RA-003', control_phase: 'NEW_IMPROVEMENT', hierarchy_level: 'ELIMINATION', description: '評估將部分屋頂感測器與閥件改移設至側邊固定檢修平台，減少上屋頂頻率', owner_name: '蔡佳蓉', implementation_status: 'PLANNED' },
  { id: 'CTL-003-3', case_id: 'RA-003', control_phase: 'NEW_IMPROVEMENT', hierarchy_level: 'ENGINEERING', description: '作業路徑滿鋪寬度 30 公分以上強度良好防踏穿踏板，並於屋頂下方張掛合格安全網及拉設獨立水平安全母索', owner_name: '蔡佳蓉', implementation_status: 'PLANNED' },

  { id: 'CTL-004-1', case_id: 'RA-004', control_phase: 'EXISTING', hierarchy_level: 'ADMINISTRATIVE', description: '建立局限空間進入許可管制與入槽人員登記清冊', owner_name: '黃宇軒', implementation_status: 'IMPLEMENTED' },
  { id: 'CTL-004-2', case_id: 'RA-004', control_phase: 'NEW_IMPROVEMENT', hierarchy_level: 'SUBSTITUTION', description: '將高揮發溶劑型防水漆替換為低 VOC 水性環氧塗料以降低氣體中毒與爆炸風險', owner_name: '黃宇軒', implementation_status: 'IN_PROGRESS' },
  { id: 'CTL-004-3', case_id: 'RA-004', control_phase: 'NEW_IMPROVEMENT', hierarchy_level: 'ENGINEERING', description: '架設防爆型強制送排風機並配置四用氣體偵測器連續監測（O2、LEL、H2S、CO），槽外設專職監視人員與三腳架救援組', owner_name: '黃宇軒', implementation_status: 'IN_PROGRESS' },

  { id: 'CTL-005-1', case_id: 'RA-005', control_phase: 'EXISTING', hierarchy_level: 'PPE', description: '電氣作業人員穿戴絕緣手套與絕緣安全鞋', owner_name: '劉佩珊', implementation_status: 'IMPLEMENTED' },
  { id: 'CTL-005-2', case_id: 'RA-005', control_phase: 'NEW_IMPROVEMENT', hierarchy_level: 'ENGINEERING', description: '全面加裝 30mA / 0.1 秒內動作之高感度高速型漏電斷路器，並將地面電纜全面改為絕緣掛鉤架高 2.5 公尺以上', owner_name: '劉佩珊', implementation_status: 'IN_PROGRESS' },
  { id: 'CTL-005-3', case_id: 'RA-005', control_phase: 'NEW_IMPROVEMENT', hierarchy_level: 'ADMINISTRATIVE', description: '落實斷電、上鎖掛牌（LOTO）、驗電三步驟並建立配電盤單線圖核對紀錄', owner_name: '劉佩珊', implementation_status: 'IN_PROGRESS' },

  { id: 'CTL-006-1', case_id: 'RA-006', control_phase: 'EXISTING', hierarchy_level: 'ADMINISTRATIVE', description: '執行每日動火許可證（PTW）事前申請與可燃物清場', owner_name: '吳欣怡', implementation_status: 'IMPLEMENTED' },
  { id: 'CTL-006-2', case_id: 'RA-006', control_phase: 'NEW_IMPROVEMENT', hierarchy_level: 'ENGINEERING', description: '電焊機加裝經檢驗合格之自動電擊防止裝置，並於焊接點四周與下方鋪設耐燃防火毯與接火盆', owner_name: '吳欣怡', implementation_status: 'IMPLEMENTED' },
  { id: 'CTL-006-3', case_id: 'RA-006', control_phase: 'NEW_IMPROVEMENT', hierarchy_level: 'ADMINISTRATIVE', description: '配置專職監火人員、雙具 10 磅 ABC 乾粉滅火器，並落實收工後 30 分鐘巡火紀錄', owner_name: '吳欣怡', implementation_status: 'IMPLEMENTED' },

  { id: 'CTL-007-1', case_id: 'RA-007', control_phase: 'EXISTING', hierarchy_level: 'ADMINISTRATIVE', description: '設置開挖區域圍籬警戒線與進出安全爬梯', owner_name: '黃宇軒', implementation_status: 'IMPLEMENTED' },
  { id: 'CTL-007-2', case_id: 'RA-007', control_phase: 'NEW_IMPROVEMENT', hierarchy_level: 'ENGINEERING', description: '依專任工程人員簽章設計補強擋土支撐水平橫撐與預壓，並於坡頂設置截水溝及傾度盤監測', owner_name: '黃宇軒', implementation_status: 'PLANNED' },
  { id: 'CTL-007-3', case_id: 'RA-007', control_phase: 'NEW_IMPROVEMENT', hierarchy_level: 'ADMINISTRATIVE', description: '管線交會段改採人工試挖確認，並指派露天開挖作業主管每日降雨前後實施邊坡檢點', owner_name: '黃宇軒', implementation_status: 'PLANNED' },

  { id: 'CTL-008-1', case_id: 'RA-008', control_phase: 'EXISTING', hierarchy_level: 'PPE', description: '作業人員穿戴耐酸鹼化學手套、護目鏡及防潑濺面罩', owner_name: '劉佩珊', implementation_status: 'IMPLEMENTED' },
  { id: 'CTL-008-2', case_id: 'RA-008', control_phase: 'NEW_IMPROVEMENT', hierarchy_level: 'ENGINEERING', description: '搬運與暫存區設置 110% 容量二次防溢堤托盤，並於 10 公尺內設置已檢點合格之緊急沖淋洗眼設備', owner_name: '劉佩珊', implementation_status: 'IN_PROGRESS' },
  { id: 'CTL-008-3', case_id: 'RA-008', control_phase: 'NEW_IMPROVEMENT', hierarchy_level: 'ADMINISTRATIVE', description: '現場張貼最新中文安全資料表（SDS）、GHS 標示並備妥中和吸液棉緊急洩漏包', owner_name: '劉佩珊', implementation_status: 'IN_PROGRESS' },

  { id: 'CTL-009-1', case_id: 'RA-009', control_phase: 'EXISTING', hierarchy_level: 'ADMINISTRATIVE', description: '確認駕駛人員具 1 公噸以上堆高機操作人員結業證書並落實作業前自動檢查', owner_name: '高志偉', implementation_status: 'IMPLEMENTED' },
  { id: 'CTL-009-2', case_id: 'RA-009', control_phase: 'NEW_IMPROVEMENT', hierarchy_level: 'ENGINEERING', description: '加裝車尾藍光區域警示燈、倒車蜂鳴器、廣角後視鏡並劃設實體防撞人車分道護欄', owner_name: '高志偉', implementation_status: 'IMPLEMENTED' },
  { id: 'CTL-009-3', case_id: 'RA-009', control_phase: 'NEW_IMPROVEMENT', hierarchy_level: 'ADMINISTRATIVE', description: '強制要求駕駛繫妥安全帶、廠內限速 10 km/h 並於轉彎盲區配置引導人員', owner_name: '高志偉', implementation_status: 'IMPLEMENTED' },

  { id: 'CTL-010-1', case_id: 'RA-010', control_phase: 'EXISTING', hierarchy_level: 'PPE', description: '提供透氣安全帽內襯、降溫領巾與抗 UV 防曬護頸', owner_name: '蔡佳蓉', implementation_status: 'IMPLEMENTED' },
  { id: 'CTL-010-2', case_id: 'RA-010', control_phase: 'NEW_IMPROVEMENT', hierarchy_level: 'ENGINEERING', description: '屋頂局部架設可移動遮陽網與水霧降溫風扇，設置冷氣休息貨櫃與冰水機', owner_name: '蔡佳蓉', implementation_status: 'IMPLEMENTED' },
  { id: 'CTL-010-3', case_id: 'RA-010', control_phase: 'NEW_IMPROVEMENT', hierarchy_level: 'ADMINISTRATIVE', description: '依熱危害分級調整作業時段避開 11:00–14:00 尖峰，採兩兩互助觀察與強制每小時輪休補水', owner_name: '蔡佳蓉', implementation_status: 'IMPLEMENTED' },

  { id: 'CTL-011-1', case_id: 'RA-011', control_phase: 'EXISTING', hierarchy_level: 'PPE', description: '搬運人員配戴防割防滑手套與鋼頭安全鞋', owner_name: '吳欣怡', implementation_status: 'IMPLEMENTED' },
  { id: 'CTL-011-2', case_id: 'RA-011', control_phase: 'NEW_IMPROVEMENT', hierarchy_level: 'SUBSTITUTION', description: '全面改採油壓升降省力搬運車與專用紙箱護角取代人工長距離扛運', owner_name: '吳欣怡', implementation_status: 'IMPLEMENTED' },
  { id: 'CTL-011-3', case_id: 'RA-011', control_phase: 'NEW_IMPROVEMENT', hierarchy_level: 'ADMINISTRATIVE', description: '明訂超過 20 公斤物件須雙人協同或使用輔助機具搬運，並規劃淨空無障礙推車路線', owner_name: '吳欣怡', implementation_status: 'IMPLEMENTED' },

  { id: 'CTL-012-1', case_id: 'RA-012', control_phase: 'EXISTING', hierarchy_level: 'PPE', description: '巡檢人員穿戴防滑安全鞋、安全帽與反光背心', owner_name: '劉佩珊', implementation_status: 'IMPLEMENTED' },
  { id: 'CTL-012-2', case_id: 'RA-012', control_phase: 'NEW_IMPROVEMENT', hierarchy_level: 'ENGINEERING', description: '通道地面全面貼設高摩擦係數防滑條、補強 LED 照明並修復冷凝水導流管與聯軸器護罩螺絲', owner_name: '劉佩珊', implementation_status: 'IMPLEMENTED' },
];

// 28 immutable historical matrix assessment versions spanning the last 4 weeks (2026-11-29 ~ 2026-12-25)!
// Strictly separates INITIAL vs INTERIM vs VERIFIED REASSESSMENT so unverified items NEVER lower verified risk!
function makeAssessment(a) {
  const riskScore = a.likelihood * a.severity;
  return {
    ...a,
    risk_score: riskScore,
    risk_level: calcLevel(riskScore),
    method_version: matrixConfig.version,
  };
}

const riskAssessments = [
  // RA-001 高處施工架作業: V1 Initial (R=20 CRITICAL) -> V2 Pending Verification (controls installed, NOT verified yet!)
  makeAssessment({
    id: 'RA-001-V1',
    case_id: 'RA-001',
    version_no: 1,
    assessment_stage: 'INITIAL',
    likelihood: 4,
    severity: 5,
    rationale: '現場查核 4F 外牆施工架尚缺中欄杆且局部踏板縫隙約 5 公分，高處作業極可能發生墜落或踩空致死事故。',
    controls_summary: '僅有個人安全帶，尚未補齊集體防墜設施。',
    assessor_name: '林雅婷',
    assessed_date: '2026-11-30',
    verification_status: 'VERIFIED',
    is_verified_post_improvement: 0,
  }),
  makeAssessment({
    id: 'RA-001-V2',
    case_id: 'RA-001',
    version_no: 2,
    assessment_stage: 'REASSESSMENT',
    likelihood: 2,
    severity: 4,
    rationale: '承攬商已回報滿鋪防滑踏板、補齊上中欄杆與腳趾板並指派組配作業主管自檢；惟尚待第二級工安中心實地複評簽認，目前不得計入已驗證降險。',
    controls_summary: '工程控制：滿鋪防滑踏板＋完整護欄與壁連座；行政管理：組配作業主管駐點（待複評）。',
    assessor_name: '邱俊傑（承攬商自評）',
    assessed_date: '2026-12-24',
    verification_status: 'PENDING_REVIEW',
    is_verified_post_improvement: 0,
  }),

  // RA-002 大型機具吊掛作業: V1 (R=20) -> V2 (R=15) -> V3 Verified (R=12 HIGH RESIDUAL RISK!)
  makeAssessment({
    id: 'RA-002-V1',
    case_id: 'RA-002',
    version_no: 1,
    assessment_stage: 'INITIAL',
    likelihood: 4,
    severity: 5,
    rationale: '160 噸起重機吊裝 12 噸屋頂風車，外伸撐座下方地盤承載未複核且管制範圍不足，傾覆或墜物後果具災難性。',
    controls_summary: '僅完成基本一機三證書面查驗。',
    assessor_name: '林雅婷',
    assessed_date: '2026-11-29',
    verification_status: 'VERIFIED',
    is_verified_post_improvement: 0,
  }),
  makeAssessment({
    id: 'RA-002-V2',
    case_id: 'RA-002',
    version_no: 2,
    assessment_stage: 'INTERIM',
    likelihood: 3,
    severity: 5,
    rationale: '已完成地盤承載計算與 20mm 鋼板鋪設，但高空風速監測儀尚未安裝完成，吊掛風險仍高。',
    controls_summary: '工程控制：加鋪大型鋼板補強地盤承載。',
    assessor_name: '林雅婷',
    assessed_date: '2026-12-10',
    verification_status: 'VERIFIED',
    is_verified_post_improvement: 0,
  }),
  makeAssessment({
    id: 'RA-002-V3',
    case_id: 'RA-002',
    version_no: 3,
    assessment_stage: 'REASSESSMENT',
    likelihood: 3,
    severity: 4,
    rationale: '已完成鋼板地盤補強、風速警報與 1.5 倍管制區實地複評；惟重件長半徑吊掛本質嚴重度高，複評後殘餘風險仍為高風險（R=12），須逐次核准 PTW 與專人全程監看。',
    controls_summary: '工程控制：鋼板地盤＋風速警報＋過捲揚預防；行政管理：1.5 倍管制區＋專職指揮交管。',
    assessor_name: '林雅婷',
    assessed_date: '2026-12-21',
    verification_status: 'VERIFIED',
    is_verified_post_improvement: 1,
  }),

  // RA-003 易踏穿屋頂維修: V1 Initial (R=20 CRITICAL — High risk NOT YET IMPROVED!)
  makeAssessment({
    id: 'RA-003-V1',
    case_id: 'RA-003',
    version_no: 1,
    assessment_stage: 'INITIAL',
    likelihood: 4,
    severity: 5,
    rationale: '屋頂採光浪板具立即踏穿墜落危險（高度 14 公尺），現場未滿鋪 30 公分以上踏板及安全網，屬極高風險，已要求暫緩作業並限期改善。',
    controls_summary: '僅有個人安全帶且缺有效錨固點，尚未設置集體防墜設施。',
    assessor_name: '鄭明哲',
    assessed_date: '2026-12-18',
    verification_status: 'VERIFIED',
    is_verified_post_improvement: 0,
  }),

  // RA-004 局限空間作業: V1 (R=20 CRITICAL) -> V2 Interim (R=16 HIGH, IN_PROGRESS, NOT verified post-improvement)
  makeAssessment({
    id: 'RA-004-V1',
    case_id: 'RA-004',
    version_no: 1,
    assessment_stage: 'INITIAL',
    likelihood: 4,
    severity: 5,
    rationale: '地下廢水調節池屬典型缺氧與硫化氫危害局限空間，若使用溶劑型塗料將大幅提高缺氧中毒與爆燃致死風險。',
    controls_summary: '僅有基本入槽人員登記清冊。',
    assessor_name: '林雅婷',
    assessed_date: '2026-12-03',
    verification_status: 'VERIFIED',
    is_verified_post_improvement: 0,
  }),
  makeAssessment({
    id: 'RA-004-V2',
    case_id: 'RA-004',
    version_no: 2,
    assessment_stage: 'INTERIM',
    likelihood: 4,
    severity: 4,
    rationale: '已啟動低 VOC 塗料取代評估並進場送風機，惟連續氣體偵測校驗與三腳架救援演練尚未完成，仍列改善中。',
    controls_summary: '取代＋工程控制（送排風與四用偵測器）施工建置中。',
    assessor_name: '林雅婷',
    assessed_date: '2026-12-16',
    verification_status: 'UNVERIFIED',
    is_verified_post_improvement: 0,
  }),

  // RA-005 臨時用電作業: V1 (R=16 HIGH) -> V2 Interim (R=12 HIGH, IN_PROGRESS)
  makeAssessment({
    id: 'RA-005-V1',
    case_id: 'RA-005',
    version_no: 1,
    assessment_stage: 'INITIAL',
    likelihood: 4,
    severity: 4,
    rationale: '潮濕廠務通道電纜拖地且部分臨時分路未檢確認漏電斷路器動作時間，具嚴重感電風險。',
    controls_summary: '僅要求電氣人員穿戴絕緣手套與安全鞋。',
    assessor_name: '郭俊彥',
    assessed_date: '2026-12-06',
    verification_status: 'VERIFIED',
    is_verified_post_improvement: 0,
  }),
  makeAssessment({
    id: 'RA-005-V2',
    case_id: 'RA-005',
    version_no: 2,
    assessment_stage: 'INTERIM',
    likelihood: 3,
    severity: 4,
    rationale: '已完成 60% 區域電線架高與漏電斷路器測試，剩餘配電箱 LOTO 上鎖組件待補齊後複評。',
    controls_summary: '工程控制：高感度高速型漏電斷路器與架高配線進行中。',
    assessor_name: '郭俊彥',
    assessed_date: '2026-12-20',
    verification_status: 'UNVERIFIED',
    is_verified_post_improvement: 0,
  }),

  // RA-006 動火及電焊作業: V1 (R=16 HIGH) -> V2 Interim (R=9) -> V3 Verified (R=6 MEDIUM)
  makeAssessment({
    id: 'RA-006-V1',
    case_id: 'RA-006',
    version_no: 1,
    assessment_stage: 'INITIAL',
    likelihood: 4,
    severity: 4,
    rationale: '潔淨室夾層電焊火花易濺落下方保溫材料引發火警，且電焊機自動電擊防止裝置尚未查驗。',
    controls_summary: '僅提出動火申請書，尚未完成現場隔離。',
    assessor_name: '林雅婷',
    assessed_date: '2026-12-01',
    verification_status: 'VERIFIED',
    is_verified_post_improvement: 0,
  }),
  makeAssessment({
    id: 'RA-006-V2',
    case_id: 'RA-006',
    version_no: 2,
    assessment_stage: 'INTERIM',
    likelihood: 3,
    severity: 3,
    rationale: '已加裝自動電擊防止裝置並架設接火盆，待補齊雙具滅火器與收工巡火表單。',
    controls_summary: '工程控制：自動電擊防止裝置＋接火盆。',
    assessor_name: '林雅婷',
    assessed_date: '2026-12-09',
    verification_status: 'VERIFIED',
    is_verified_post_improvement: 0,
  }),
  makeAssessment({
    id: 'RA-006-V3',
    case_id: 'RA-006',
    version_no: 3,
    assessment_stage: 'REASSESSMENT',
    likelihood: 2,
    severity: 3,
    rationale: '經現場實地複評：耐燃防火毯已完整覆蓋下方區域、自動電擊防止裝置測試正常、專職監火與 30 分鐘巡火落實，發生機率顯著降低至中風險（R=6）。',
    controls_summary: '工程控制＋行政管理：防火毯、電擊防止裝置、專職監火與雙具滅火器。',
    assessor_name: '林雅婷',
    assessed_date: '2026-12-16',
    verification_status: 'VERIFIED',
    is_verified_post_improvement: 1,
  }),

  // RA-007 深開挖作業: V1 Initial (R=16 HIGH — High risk NOT YET IMPROVED!)
  makeAssessment({
    id: 'RA-007-V1',
    case_id: 'RA-007',
    version_no: 1,
    assessment_stage: 'INITIAL',
    likelihood: 4,
    severity: 4,
    rationale: '管溝深度達 3.8 公尺且雨後土層含水偏高，坡頂尚未完成截水溝與預壓水平支撐，具邊坡崩塌與挖損管線高風險。',
    controls_summary: '僅設置圍籬警戒線與爬梯，擋土補強尚未進場。',
    assessor_name: '葉宗翰',
    assessed_date: '2026-12-19',
    verification_status: 'VERIFIED',
    is_verified_post_improvement: 0,
  }),

  // RA-008 化學品搬運: V1 (R=12 HIGH) -> V2 Interim (R=9 MEDIUM, IN_PROGRESS, UNVERIFIED)
  makeAssessment({
    id: 'RA-008-V1',
    case_id: 'RA-008',
    version_no: 1,
    assessment_stage: 'INITIAL',
    likelihood: 3,
    severity: 4,
    rationale: '酸鹼清洗劑桶裝搬運缺乏二次防溢堤且現場沖淋洗眼器尚未完成水壓測試，一旦潑濺恐致嚴重化學灼傷。',
    controls_summary: '僅要求穿戴耐酸鹼手套與護目鏡。',
    assessor_name: '林雅婷',
    assessed_date: '2026-12-08',
    verification_status: 'VERIFIED',
    is_verified_post_improvement: 0,
  }),
  makeAssessment({
    id: 'RA-008-V2',
    case_id: 'RA-008',
    version_no: 2,
    assessment_stage: 'INTERIM',
    likelihood: 3,
    severity: 3,
    rationale: '已進場二次防溢堤托盤並張貼中文 SDS，緊急沖淋洗眼器水壓與排水改善預計下週完工後送複評。',
    controls_summary: '工程控制：防溢堤托盤已到位，沖淋設備改善中。',
    assessor_name: '林雅婷',
    assessed_date: '2026-12-22',
    verification_status: 'UNVERIFIED',
    is_verified_post_improvement: 0,
  }),

  // RA-009 堆高機作業: V1 (R=12 HIGH) -> V2 Pending Reassessment (NOT verified yet!)
  makeAssessment({
    id: 'RA-009-V1',
    case_id: 'RA-009',
    version_no: 1,
    assessment_stage: 'INITIAL',
    likelihood: 3,
    severity: 4,
    rationale: '卸料區人車混流且轉彎盲區未配置引導人員與區域警示燈，具車輛撞擊重傷風險。',
    controls_summary: '僅確認操作人員證照。',
    assessor_name: '郭俊彥',
    assessed_date: '2026-12-04',
    verification_status: 'VERIFIED',
    is_verified_post_improvement: 0,
  }),
  makeAssessment({
    id: 'RA-009-V2',
    case_id: 'RA-009',
    version_no: 2,
    assessment_stage: 'REASSESSMENT',
    likelihood: 2,
    severity: 3,
    rationale: '廠商已完成藍光警示燈、人車分道護欄與限速標示並提交自評，待工安中心現場複查簽認後才視為已驗證降險。',
    controls_summary: '工程控制：藍光燈＋防撞護欄；行政管理：限速 10km/h 與引導人員（待複評）。',
    assessor_name: '高志偉（承攬商自評）',
    assessed_date: '2026-12-25',
    verification_status: 'PENDING_REVIEW',
    is_verified_post_improvement: 0,
  }),

  // RA-010 高溫戶外作業: V1 (R=12 HIGH) -> V2 Interim (R=6) -> V3 Verified (R=4 LOW)
  makeAssessment({
    id: 'RA-010-V1',
    case_id: 'RA-010',
    version_no: 1,
    assessment_stage: 'INITIAL',
    likelihood: 4,
    severity: 3,
    rationale: '屋頂全曝曬鋼構區午間體感溫度偏高，連續作業易發生熱衰竭並影響高空平衡。',
    controls_summary: '僅配發透氣帽襯與個人防曬護頸。',
    assessor_name: '許文傑',
    assessed_date: '2026-12-02',
    verification_status: 'VERIFIED',
    is_verified_post_improvement: 0,
  }),
  makeAssessment({
    id: 'RA-010-V2',
    case_id: 'RA-010',
    version_no: 2,
    assessment_stage: 'INTERIM',
    likelihood: 2,
    severity: 3,
    rationale: '已架設遮陽網與水霧風扇，尚待建立熱指數分級輪班簽到機制。',
    controls_summary: '工程控制：遮陽網與降溫噴霧扇。',
    assessor_name: '許文傑',
    assessed_date: '2026-12-11',
    verification_status: 'VERIFIED',
    is_verified_post_improvement: 0,
  }),
  makeAssessment({
    id: 'RA-010-V3',
    case_id: 'RA-010',
    version_no: 3,
    assessment_stage: 'REASSESSMENT',
    likelihood: 2,
    severity: 2,
    rationale: '遮陽降溫設施、冷氣休息區、避開正午排程與每小時強制補水輪休均已實地複評落實，殘餘風險降至低風險（R=4）。',
    controls_summary: '工程控制＋行政管理：遮陽噴霧、冷氣休息區與分級輪班補水。',
    assessor_name: '林雅婷',
    assessed_date: '2026-12-19',
    verification_status: 'VERIFIED',
    is_verified_post_improvement: 1,
  }),

  // RA-011 物料搬運: V1 (R=9 MEDIUM) -> V2 Verified (R=4 LOW)
  makeAssessment({
    id: 'RA-011-V1',
    case_id: 'RA-011',
    version_no: 1,
    assessment_stage: 'INITIAL',
    likelihood: 3,
    severity: 3,
    rationale: '徒手搬運超過 25 公斤 FFU 機組易造成下背拉傷，且風管銳邊易致手部割傷。',
    controls_summary: '僅穿戴防滑手套與安全鞋。',
    assessor_name: '鄭明哲',
    assessed_date: '2026-12-05',
    verification_status: 'VERIFIED',
    is_verified_post_improvement: 0,
  }),
  makeAssessment({
    id: 'RA-011-V2',
    case_id: 'RA-011',
    version_no: 2,
    assessment_stage: 'REASSESSMENT',
    likelihood: 2,
    severity: 2,
    rationale: '已全面改採油壓省力搬運車並落實雙人協同與銳邊護角包覆，經實地複評風險降至低風險（R=4）。',
    controls_summary: '取代＋行政管理：油壓搬運車、護角包覆與 20kg 以上雙人搬運規範。',
    assessor_name: '鄭明哲',
    assessed_date: '2026-12-20',
    verification_status: 'VERIFIED',
    is_verified_post_improvement: 1,
  }),

  // RA-012 一般設備巡檢: V1 (R=6 MEDIUM) -> V2 Verified (R=2 LOW)
  makeAssessment({
    id: 'RA-012-V1',
    case_id: 'RA-012',
    version_no: 1,
    assessment_stage: 'INITIAL',
    likelihood: 3,
    severity: 2,
    rationale: '機房通道冷凝水滴落地面濕滑且局部照明不足，巡檢人員易滑倒碰撞。',
    controls_summary: '穿戴防滑安全鞋與反光背心。',
    assessor_name: '郭俊彥',
    assessed_date: '2026-12-07',
    verification_status: 'VERIFIED',
    is_verified_post_improvement: 0,
  }),
  makeAssessment({
    id: 'RA-012-V2',
    case_id: 'RA-012',
    version_no: 2,
    assessment_stage: 'REASSESSMENT',
    likelihood: 1,
    severity: 2,
    rationale: '已完成冷凝水導流修復、地面防滑條貼附、LED 補強與泵浦護罩清點複評，殘餘風險降至低風險（R=2）。',
    controls_summary: '工程控制：防滑條、LED 照明補強、導流管與聯軸器護罩固定。',
    assessor_name: '郭俊彥',
    assessed_date: '2026-12-17',
    verification_status: 'VERIFIED',
    is_verified_post_improvement: 1,
  }),
];

function main() {
  const payload = {
    generatedAt: new Date().toISOString(),
    isDemoData: true,
    matrixConfig,
    cases: riskCases,
    hazards: riskHazards,
    controls: riskControls,
    assessments: riskAssessments,
  };

  fs.writeFileSync(
    path.join(DATA_DIR, 'seeded-risk-assessment-demo.json'),
    JSON.stringify(payload, null, 2),
    'utf-8'
  );

  const sql = [];
  sql.push('-- SafeSite Day 7.5 — Risk Matrix Assessment & Case Records (Non-Destructive Migration + Idempotent Demo Seed)');
  sql.push(`-- Generated At: ${payload.generatedAt}`);
  sql.push('-- Preserves all existing regulation tables & records. All seeded rows are marked is_demo_data = 1.');
  sql.push('-- Future RBAC ready: includes created_by, updated_by, contractor_id, zone_id, project_id.');
  sql.push('');

  sql.push(`CREATE TABLE IF NOT EXISTS risk_matrix_configs (
  id TEXT PRIMARY KEY,
  version TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  is_default INTEGER NOT NULL DEFAULT 0,
  is_demo_method INTEGER NOT NULL DEFAULT 1,
  thresholds_json TEXT NOT NULL,
  likelihood_scale_json TEXT NOT NULL,
  severity_scale_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_by TEXT NOT NULL DEFAULT 'SYSTEM'
);`);
  sql.push('');

  sql.push(`CREATE TABLE IF NOT EXISTS risk_cases (
  id TEXT PRIMARY KEY,
  case_no TEXT NOT NULL UNIQUE,
  project_id TEXT NOT NULL,
  project_name TEXT NOT NULL,
  zone_id TEXT NOT NULL,
  zone_name TEXT NOT NULL,
  contractor_id TEXT NOT NULL,
  contractor_name TEXT NOT NULL,
  work_item TEXT NOT NULL,
  hazard_type TEXT NOT NULL,
  hazard_summary TEXT NOT NULL,
  assessor_name TEXT NOT NULL,
  assessed_date TEXT NOT NULL,
  due_date TEXT NOT NULL,
  case_status TEXT NOT NULL DEFAULT 'PENDING_ASSESSMENT'
    CHECK (case_status IN ('PENDING_ASSESSMENT', 'PENDING_IMPROVEMENT', 'IN_PROGRESS', 'PENDING_REASSESSMENT', 'COMPLETED')),
  is_demo_data INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_by TEXT NOT NULL DEFAULT 'SYSTEM',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_by TEXT NOT NULL DEFAULT 'SYSTEM'
);`);
  sql.push(`CREATE INDEX IF NOT EXISTS idx_risk_cases_zone_contractor ON risk_cases(zone_id, contractor_id);`);
  sql.push(`CREATE INDEX IF NOT EXISTS idx_risk_cases_status ON risk_cases(case_status, due_date);`);
  sql.push('');

  sql.push(`CREATE TABLE IF NOT EXISTS risk_hazards (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES risk_cases(id) ON DELETE CASCADE,
  step_no INTEGER NOT NULL DEFAULT 1,
  work_step TEXT NOT NULL,
  hazard_type TEXT NOT NULL,
  hazard_description TEXT NOT NULL,
  potential_consequence TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);`);
  sql.push(`CREATE INDEX IF NOT EXISTS idx_risk_hazards_case ON risk_hazards(case_id, step_no);`);
  sql.push('');

  sql.push(`CREATE TABLE IF NOT EXISTS risk_assessments (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES risk_cases(id) ON DELETE CASCADE,
  version_no INTEGER NOT NULL,
  assessment_stage TEXT NOT NULL DEFAULT 'INITIAL'
    CHECK (assessment_stage IN ('INITIAL', 'INTERIM', 'REASSESSMENT')),
  likelihood INTEGER NOT NULL CHECK (likelihood BETWEEN 1 AND 5),
  severity INTEGER NOT NULL CHECK (severity BETWEEN 1 AND 5),
  risk_score INTEGER NOT NULL CHECK (risk_score BETWEEN 1 AND 25),
  risk_level TEXT NOT NULL CHECK (risk_level IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  rationale TEXT NOT NULL,
  controls_summary TEXT NOT NULL DEFAULT '',
  assessor_name TEXT NOT NULL,
  assessed_date TEXT NOT NULL,
  method_version TEXT NOT NULL DEFAULT 'RM-DEMO-v1.0',
  verification_status TEXT NOT NULL DEFAULT 'VERIFIED'
    CHECK (verification_status IN ('VERIFIED', 'UNVERIFIED', 'PENDING_REVIEW')),
  is_verified_post_improvement INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(case_id, version_no)
);`);
  sql.push(`CREATE INDEX IF NOT EXISTS idx_risk_assessments_case_ver ON risk_assessments(case_id, version_no);`);
  sql.push(`CREATE INDEX IF NOT EXISTS idx_risk_assessments_date ON risk_assessments(assessed_date);`);
  sql.push('');

  sql.push(`CREATE TABLE IF NOT EXISTS risk_controls (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES risk_cases(id) ON DELETE CASCADE,
  control_phase TEXT NOT NULL DEFAULT 'NEW_IMPROVEMENT'
    CHECK (control_phase IN ('EXISTING', 'NEW_IMPROVEMENT')),
  hierarchy_level TEXT NOT NULL
    CHECK (hierarchy_level IN ('ELIMINATION', 'SUBSTITUTION', 'ENGINEERING', 'ADMINISTRATIVE', 'PPE')),
  description TEXT NOT NULL,
  owner_name TEXT NOT NULL DEFAULT '',
  implementation_status TEXT NOT NULL DEFAULT 'PLANNED'
    CHECK (implementation_status IN ('PLANNED', 'IN_PROGRESS', 'IMPLEMENTED')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);`);
  sql.push(`CREATE INDEX IF NOT EXISTS idx_risk_controls_case ON risk_controls(case_id, control_phase);`);
  sql.push('');

  sql.push('-- Idempotent Demo Seed (INSERT OR REPLACE on deterministic IDs; safe to re-run without duplicates)');
  sql.push(
    `INSERT OR REPLACE INTO risk_matrix_configs (id, version, name, description, is_default, is_demo_method, thresholds_json, likelihood_scale_json, severity_scale_json, created_at, created_by) VALUES (${sqlEscape(matrixConfig.id)}, ${sqlEscape(matrixConfig.version)}, ${sqlEscape(matrixConfig.name)}, ${sqlEscape(matrixConfig.description)}, ${matrixConfig.is_default}, ${matrixConfig.is_demo_method}, ${sqlEscape(matrixConfig.thresholds_json)}, ${sqlEscape(matrixConfig.likelihood_scale_json)}, ${sqlEscape(matrixConfig.severity_scale_json)}, ${sqlEscape(matrixConfig.created_at)}, ${sqlEscape(matrixConfig.created_by)});`
  );
  sql.push('');

  for (const c of riskCases) {
    sql.push(
      `INSERT OR REPLACE INTO risk_cases (id, case_no, project_id, project_name, zone_id, zone_name, contractor_id, contractor_name, work_item, hazard_type, hazard_summary, assessor_name, assessed_date, due_date, case_status, is_demo_data, created_at, created_by, updated_at, updated_by) VALUES (${sqlEscape(c.id)}, ${sqlEscape(c.case_no)}, ${sqlEscape(c.project_id)}, ${sqlEscape(c.project_name)}, ${sqlEscape(c.zone_id)}, ${sqlEscape(c.zone_name)}, ${sqlEscape(c.contractor_id)}, ${sqlEscape(c.contractor_name)}, ${sqlEscape(c.work_item)}, ${sqlEscape(c.hazard_type)}, ${sqlEscape(c.hazard_summary)}, ${sqlEscape(c.assessor_name)}, ${sqlEscape(c.assessed_date)}, ${sqlEscape(c.due_date)}, ${sqlEscape(c.case_status)}, ${c.is_demo_data}, ${sqlEscape(c.created_at)}, ${sqlEscape(c.created_by)}, ${sqlEscape(c.updated_at)}, ${sqlEscape(c.updated_by)});`
    );
  }
  sql.push('');

  for (const h of riskHazards) {
    sql.push(
      `INSERT OR REPLACE INTO risk_hazards (id, case_id, step_no, work_step, hazard_type, hazard_description, potential_consequence) VALUES (${sqlEscape(h.id)}, ${sqlEscape(h.case_id)}, ${h.step_no}, ${sqlEscape(h.work_step)}, ${sqlEscape(h.hazard_type)}, ${sqlEscape(h.hazard_description)}, ${sqlEscape(h.potential_consequence)});`
    );
  }
  sql.push('');

  for (const a of riskAssessments) {
    sql.push(
      `INSERT OR REPLACE INTO risk_assessments (id, case_id, version_no, assessment_stage, likelihood, severity, risk_score, risk_level, rationale, controls_summary, assessor_name, assessed_date, method_version, verification_status, is_verified_post_improvement) VALUES (${sqlEscape(a.id)}, ${sqlEscape(a.case_id)}, ${a.version_no}, ${sqlEscape(a.assessment_stage)}, ${a.likelihood}, ${a.severity}, ${a.risk_score}, ${sqlEscape(a.risk_level)}, ${sqlEscape(a.rationale)}, ${sqlEscape(a.controls_summary)}, ${sqlEscape(a.assessor_name)}, ${sqlEscape(a.assessed_date)}, ${sqlEscape(a.method_version)}, ${sqlEscape(a.verification_status)}, ${a.is_verified_post_improvement});`
    );
  }
  sql.push('');

  for (const ctl of riskControls) {
    sql.push(
      `INSERT OR REPLACE INTO risk_controls (id, case_id, control_phase, hierarchy_level, description, owner_name, implementation_status) VALUES (${sqlEscape(ctl.id)}, ${sqlEscape(ctl.case_id)}, ${sqlEscape(ctl.control_phase)}, ${sqlEscape(ctl.hierarchy_level)}, ${sqlEscape(ctl.description)}, ${sqlEscape(ctl.owner_name)}, ${sqlEscape(ctl.implementation_status)});`
    );
  }

  const outPath = path.join(MIGRATIONS_DIR, '0012_day75_risk_assessment.sql');
  fs.writeFileSync(outPath, sql.join('\n') + '\n', 'utf-8');
  console.log(
    `[Day 7.5] Generated ${riskCases.length} cases, ${riskHazards.length} hazards, ${riskControls.length} controls, ${riskAssessments.length} assessment versions -> ${outPath}`
  );
}

main();

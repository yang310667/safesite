/**
 * Generates idempotent SQL seed (0017_day3_seed_contractors_workers_attendance.sql)
 * with:
 * - 6 fictional contractors across 4 work zones (ZONE-A..ZONE-D)
 * - 10 contractor-zone assignments
 * - 100 fictional workers (no National IDs, no personal phones, no certificate photos)
 * - 200 training records + 100 certificate records (300 total)
 * - 230+ 7-day attendance records covering:
 *     normal on-site, checked-out today, cross-midnight still on-site, not checked-in,
 *     expired cert, insufficient docs, pending confirmation, and entry banned.
 * Safe to re-run: uses INSERT OR IGNORE exclusively.
 */
import fs from 'node:fs';
import path from 'node:path';

const OUT_PATH = path.resolve(
  process.cwd(),
  'migrations/0017_day3_seed_contractors_workers_attendance.sql'
);

const esc = (v) =>
  v === null || v === undefined ? 'NULL' : `'${String(v).replace(/'/g, "''")}'`;

const ZONES = [
  { id: 'ZONE-A', name: 'A區 鋼構主體' },
  { id: 'ZONE-B', name: 'B區 地下室開挖' },
  { id: 'ZONE-C', name: 'C區 機電管道間' },
  { id: 'ZONE-D', name: 'D區 屋頂與吊運區' },
];

const CONTRACTORS = [
  {
    id: 'CTR-DEMO-01',
    code: 'C-DEMO-001',
    companyName: '泰安鋼構工程股份有限公司',
    category: '鋼構與高處作業工程',
    scope: '主體鋼構吊裝、屋頂鋼梁組立與施工架組拆',
    zoneId: 'ZONE-A',
    zoneName: 'A區 鋼構主體',
    contact: '林建宏（模擬工地主任）',
    ext: '模擬內線 #101',
    safetyOfficer: '陳志豪（甲種業務主管・模擬）',
    period: '2026/03/01 - 2027/06/30',
    status: 'CAUTION',
    pendingDefects: 2,
    closedDefects: 11,
    defects: [
      { code: 'DEF-DEMO-104', title: 'D區屋頂母索錨錠點標示模糊（模擬）', severity: '中風險', dueDate: '2026-12-30' },
      { code: 'DEF-DEMO-108', title: '3F 施工架爬梯口護欄插銷未鎖固（模擬）', severity: '高風險', dueDate: '2026-12-29' },
    ],
    trades: ['鋼構吊裝工', '高處焊接工', '施工架組拆工', '螺栓鎖固工'],
    certName: '施工架組配／屋頂作業主管（模擬）',
    workerCount: 20,
    extraZones: ['ZONE-D'],
  },
  {
    id: 'CTR-DEMO-02',
    code: 'C-DEMO-002',
    companyName: '宏宇營造工程股份有限公司',
    category: '土木基礎與吊運工程',
    scope: '全區土木基礎、塔吊吊運與場區整理整頓維護',
    zoneId: 'ZONE-D',
    zoneName: 'D區 屋頂與吊運區',
    contact: '王明德（模擬專案經理）',
    ext: '模擬內線 #102',
    safetyOfficer: '張雅婷（職安管理員・模擬）',
    period: '2026/01/15 - 2027/12/31',
    status: 'NORMAL',
    pendingDefects: 1,
    closedDefects: 14,
    defects: [
      { code: 'DEF-2026-011', title: 'A區逃生通道材料堆置阻礙（模擬）', severity: '中風險', dueDate: '2026-12-29' },
    ],
    trades: ['塔吊操作手', '吊掛指揮手', '土木泥作工', '堆高機操作員'],
    certName: '固定式起重機／吊掛作業訓練（模擬）',
    workerCount: 18,
    extraZones: ['ZONE-A'],
  },
  {
    id: 'CTR-DEMO-03',
    code: 'C-DEMO-003',
    companyName: '永築模板工程有限公司',
    category: '深開挖與模板支撐工程',
    scope: '地下室擋土支撐、樓板模板支撐與開口防護',
    zoneId: 'ZONE-B',
    zoneName: 'B區 地下室開挖',
    contact: '黃文傑（模擬領班）',
    ext: '模擬內線 #103',
    safetyOfficer: '許家偉（營造業業務主管・模擬）',
    period: '2026/04/01 - 2027/04/30',
    status: 'ALERT',
    pendingDefects: 3,
    closedDefects: 8,
    defects: [
      { code: 'DEF-DEMO-110', title: 'B區 B2 樓板開口護蓋未固定（模擬）', severity: '高風險', dueDate: '2026-12-29' },
      { code: 'DEF-DEMO-111', title: '模板支撐斜撐間隔不足（模擬）', severity: '高風險', dueDate: '2026-12-30' },
      { code: 'DEF-DEMO-112', title: '新進人員一般安全衛生訓練待補件（模擬）', severity: '中風險', dueDate: '2026-12-30' },
    ],
    trades: ['模板支撐工', '擋土支撐工', '灌漿作業員', '鋼筋綁紮工'],
    certName: '模板支撐／擋土支撐作業主管（模擬）',
    workerCount: 18,
    extraZones: [],
  },
  {
    id: 'CTR-DEMO-04',
    code: 'C-DEMO-004',
    companyName: '岳昇機電工程有限公司',
    category: '高低壓配電與臨時用電工程',
    scope: '全廠高低壓配電、臨時用電維護與電纜橋架配線',
    zoneId: 'ZONE-C',
    zoneName: 'C區 機電管道間',
    contact: '李承翰（模擬機電主任）',
    ext: '模擬內線 #104',
    safetyOfficer: '周冠宇（甲種業務主管・模擬）',
    period: '2026/05/10 - 2027/09/30',
    status: 'NORMAL',
    pendingDefects: 1,
    closedDefects: 9,
    defects: [
      { code: 'DEF-DEMO-105', title: 'C區分電箱未張貼單線圖與檢點紀錄（模擬）', severity: '中風險', dueDate: '2026-12-31' },
    ],
    trades: ['甲種電匠', '臨時用電巡檢員', '電纜拉線工', '高空車操作電工'],
    certName: '室內配線／高空工作車特殊訓練（模擬）',
    workerCount: 16,
    extraZones: ['ZONE-A'],
  },
  {
    id: 'CTR-DEMO-05',
    code: 'C-DEMO-005',
    companyName: '盛達空調配管股份有限公司',
    category: '冰水配管與動火焊接工程',
    scope: '冰水主機配管、無塵室風管安裝與動火焊接工程',
    zoneId: 'ZONE-D',
    zoneName: 'D區 屋頂與吊運區',
    contact: '蔡宗憲（模擬工程副理）',
    ext: '模擬內線 #105',
    safetyOfficer: '吳佳穎（職安管理員・模擬）',
    period: '2026/06/01 - 2027/08/31',
    status: 'CAUTION',
    pendingDefects: 1,
    closedDefects: 6,
    defects: [
      { code: 'DEF-DEMO-109', title: 'D區乙炔鋼瓶防傾倒鏈條未確實扣緊（模擬）', severity: '高風險', dueDate: '2026-12-30' },
    ],
    trades: ['配管電焊工', '風管吊裝工', '空調保溫工', '冰水管路安裝工'],
    certName: '乙炔熔接／動火作業安全訓練（模擬）',
    workerCount: 14,
    extraZones: ['ZONE-C'],
  },
  {
    id: 'CTR-DEMO-06',
    code: 'C-DEMO-006',
    companyName: '鼎鑫弱電系統工程有限公司',
    category: '弱電監控與局限空間佈線工程',
    scope: '門禁監控、消防火警連動與地下管道間光纖佈線',
    zoneId: 'ZONE-C',
    zoneName: 'C區 機電管道間',
    contact: '鄭宇翔（模擬專案工程師）',
    ext: '模擬內線 #106',
    safetyOfficer: '劉怡君（乙種業務主管・模擬）',
    period: '2026/07/01 - 2027/07/31',
    status: 'NORMAL',
    pendingDefects: 0,
    closedDefects: 5,
    defects: [],
    trades: ['弱電工程師', '消防連動技師', '光纖熔接技師', '監視系統安裝員'],
    certName: '缺氧／局限空間作業主管訓練（模擬）',
    workerCount: 14,
    extraZones: ['ZONE-B'],
  },
];

const SURNAMES = ['林', '陳', '張', '李', '王', '吳', '劉', '蔡', '楊', '許', '鄭', '謝', '郭', '洪', '黃', '周', '曾', '羅', '邱', '葉'];
const GIVEN_A = ['志', '建', '家', '威', '柏', '承', '宗', '冠', '俊', '明', '育', '凱', '哲', '偉', '政', '宇', '文', '宏', '佳', '雅'];
const GIVEN_B = ['明', '宏', '豪', '廷', '翰', '恩', '宇', '傑', '憲', '遠', '霖', '倫', '諺', '誠', '緯', '辰', '樺', '翔', '穎', '君'];

const lines = [];
lines.push('-- SafeSite Mobile Day 3 — Idempotent Demo Seed Data');
lines.push('-- 6 Fictional Contractors, 4 Zones, 100 Fictional Workers, 300 Trainings/Certs, 232 7-Day Attendance Records');
lines.push('-- Uses INSERT OR IGNORE exclusively; safe to re-run without duplicating or overwriting real data.');
lines.push('');

// 1. Contractors + Assignments
for (const c of CONTRACTORS) {
  lines.push(
    `INSERT OR IGNORE INTO contractors (id, code, company_name, engineering_category, scope_of_work, primary_zone_id, primary_zone_name, contact_person, contact_office_ext, safety_officer_name, contract_period, safety_status, pending_defect_count, closed_defect_count, defects_summary_json, is_demo) VALUES (${esc(c.id)}, ${esc(c.code)}, ${esc(c.companyName)}, ${esc(c.category)}, ${esc(c.scope)}, ${esc(c.zoneId)}, ${esc(c.zoneName)}, ${esc(c.contact)}, ${esc(c.ext)}, ${esc(c.safetyOfficer)}, ${esc(c.period)}, ${esc(c.status)}, ${c.pendingDefects}, ${c.closedDefects}, ${esc(JSON.stringify(c.defects))}, 1);`
  );
  lines.push(
    `INSERT OR IGNORE INTO contractor_project_assignments (id, contractor_id, project_id, project_name, zone_id, zone_name, work_scope, status, is_demo) VALUES (${esc(`CPA-${c.id}-MAIN`)}, ${esc(c.id)}, 'PROJ-DEMO-01', '新港研發廠房新建工程（Demo）', ${esc(c.zoneId)}, ${esc(c.zoneName)}, ${esc(c.scope)}, 'ACTIVE', 1);`
  );
  for (const ez of c.extraZones) {
    const zObj = ZONES.find((z) => z.id === ez);
    lines.push(
      `INSERT OR IGNORE INTO contractor_project_assignments (id, contractor_id, project_id, project_name, zone_id, zone_name, work_scope, status, is_demo) VALUES (${esc(`CPA-${c.id}-${ez}`)}, ${esc(c.id)}, 'PROJ-DEMO-01', '新港研發廠房新建工程（Demo）', ${esc(zObj.id)}, ${esc(zObj.name)}, ${esc(`${c.category}（支援工區）`)}, 'ACTIVE', 1);`
    );
  }
}

// 2. 100 Fictional Workers + 200 Trainings + 100 Certificates + 232 Attendance Records
const HISTORY_DATES = ['2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28'];
const TODAY = '2026-12-29';

let wSeq = 0;
let attSeq = 0;

for (const c of CONTRACTORS) {
  for (let i = 0; i < c.workerCount; i++) {
    wSeq += 1;
    const pad = String(wSeq).padStart(3, '0');
    const workerId = `WRK-DEMO-${pad}`;
    const workerCode = `DEMO-W-${pad}`;
    const name = `${SURNAMES[(wSeq * 3) % SURNAMES.length]}${GIVEN_A[(wSeq * 5 + i) % GIVEN_A.length]}${GIVEN_B[(wSeq * 7 + i) % GIVEN_B.length]}`;
    const trade = c.trades[i % c.trades.length];
    const zoneId = i % 4 === 3 && c.extraZones.length > 0 ? c.extraZones[0] : c.zoneId;
    const zoneObj = ZONES.find((z) => z.id === zoneId);

    // Deterministic qualification scenarios across the 100 workers:
    // 1..5: ENTRY_BANNED (5 workers)
    // 6..13: CERT_EXPIRED (8 workers)
    // 14..20: INSUFFICIENT_DATA (7 workers)
    // 21..29: PENDING_CONFIRMATION (9 workers - expiring soon or pending review)
    // 30..100: MEETS_DEMO_CRITERIA (71 workers)
    let isBanned = 0;
    let banReason = '';
    let missingDocs = 0;
    let certStatus = 'VALID';
    let certExpiry = '2028-06-30';
    let genTrainStatus = 'VALID';

    if (wSeq <= 5) {
      isBanned = 1;
      banReason = '【示範規則】嚴重違反高處未掛安全帶規定，暫停進場複訓中（模擬）';
    } else if (wSeq <= 13) {
      certStatus = 'EXPIRED';
      certExpiry = '2026-11-15';
    } else if (wSeq <= 20) {
      missingDocs = 1;
      genTrainStatus = 'INCOMPLETE';
    } else if (wSeq <= 29) {
      certStatus = wSeq % 2 === 0 ? 'EXPIRING_SOON' : 'PENDING_REVIEW';
      certExpiry = '2027-01-12';
    }

    lines.push(
      `INSERT OR IGNORE INTO workers (id, worker_code, name, contractor_id, trade, assigned_zone_id, assigned_zone_name, is_entry_banned, ban_reason, missing_basic_docs, is_demo) VALUES (${esc(workerId)}, ${esc(workerCode)}, ${esc(name)}, ${esc(c.id)}, ${esc(trade)}, ${esc(zoneObj.id)}, ${esc(zoneObj.name)}, ${isBanned}, ${esc(banReason)}, ${missingDocs}, 1);`
    );

    // Training 1: General Safety (6h)
    lines.push(
      `INSERT OR IGNORE INTO worker_training (id, worker_id, course_name, course_type, hours, completed_date, expires_at, status, is_demo) VALUES (${esc(`TRN-${pad}-1`)}, ${esc(workerId)}, '營造業一般安全衛生教育訓練（6 小時・示範）', 'GENERAL_SAFETY', 6, ${esc(genTrainStatus === 'INCOMPLETE' ? '尚未完成' : '2026-06-15')}, ${esc(genTrainStatus === 'INCOMPLETE' ? null : '2029-06-15')}, ${esc(genTrainStatus)}, 1);`
    );
    // Training 2: Hazard Briefing (1h)
    lines.push(
      `INSERT OR IGNORE INTO worker_training (id, worker_id, course_name, course_type, hours, completed_date, expires_at, status, is_demo) VALUES (${esc(`TRN-${pad}-2`)}, ${esc(workerId)}, '承攬商進場危害告知與工區安全宣導（示範）', 'HAZARD_BRIEFING', 1, '2026-12-20', '2027-12-20', 'VALID', 1);`
    );
    // Certificate 1: Trade-specific certificate
    lines.push(
      `INSERT OR IGNORE INTO worker_certificates (id, worker_id, cert_type, cert_name, issued_date, expiry_date, status, is_demo) VALUES (${esc(`CRT-${pad}-1`)}, ${esc(workerId)}, ${esc(trade)}, ${esc(c.certName)}, '2024-06-30', ${esc(certExpiry)}, ${esc(certStatus)}, 1);`
    );

    // Attendance records:
    // A. Cross-midnight ON_SITE (workers 30..33 = 4 night-shift workers checked in 2026-12-28 night, STILL ON_SITE today!)
    if (wSeq >= 30 && wSeq <= 33) {
      attSeq += 1;
      const attId = `ATT-DEMO-${String(attSeq).padStart(4, '0')}`;
      const min = String(15 + (wSeq - 30) * 10).padStart(2, '0');
      lines.push(
        `INSERT OR IGNORE INTO attendance_records (id, worker_id, contractor_id, zone_id, zone_name, check_in_at, check_in_date_taipei, check_out_at, status, idempotency_key, operated_by, note, is_demo) VALUES (${esc(attId)}, ${esc(workerId)}, ${esc(c.id)}, ${esc(zoneObj.id)}, ${esc(zoneObj.name)}, ${esc(`2026-12-28T22:${min}:00+08:00`)}, '2026-12-28', NULL, 'ON_SITE', ${esc(`seed-night-${pad}`)}, 'DEMO_SEED', '夜班跨午夜仍在場（示範紀錄）', 1);`
      );
    }

    // B. Today ON_SITE (workers 34..57 = 24 workers checked in today morning, currently ON_SITE)
    if (wSeq >= 34 && wSeq <= 57) {
      attSeq += 1;
      const attId = `ATT-DEMO-${String(attSeq).padStart(4, '0')}`;
      const hh = wSeq < 46 ? '07' : '08';
      const mm = String((wSeq * 3) % 55).padStart(2, '0');
      lines.push(
        `INSERT OR IGNORE INTO attendance_records (id, worker_id, contractor_id, zone_id, zone_name, check_in_at, check_in_date_taipei, check_out_at, status, idempotency_key, operated_by, note, is_demo) VALUES (${esc(attId)}, ${esc(workerId)}, ${esc(c.id)}, ${esc(zoneObj.id)}, ${esc(zoneObj.name)}, ${esc(`${TODAY}T${hh}:${mm}:00+08:00`)}, '${TODAY}', NULL, 'ON_SITE', ${esc(`seed-today-on-${pad}`)}, 'DEMO_SEED', '今日正常進場在場中（示範紀錄）', 1);`
      );
    }

    // C. Today CHECKED_OUT (workers 58..71 = 14 workers checked in today early and already checked out)
    if (wSeq >= 58 && wSeq <= 71) {
      attSeq += 1;
      const attId = `ATT-DEMO-${String(attSeq).padStart(4, '0')}`;
      const mm = String((wSeq * 2) % 50).padStart(2, '0');
      lines.push(
        `INSERT OR IGNORE INTO attendance_records (id, worker_id, contractor_id, zone_id, zone_name, check_in_at, check_in_date_taipei, check_out_at, status, idempotency_key, checkout_idempotency_key, operated_by, note, is_demo) VALUES (${esc(attId)}, ${esc(workerId)}, ${esc(c.id)}, ${esc(zoneObj.id)}, ${esc(zoneObj.name)}, ${esc(`${TODAY}T07:${mm}:00+08:00`)}, '${TODAY}', ${esc(`${TODAY}T09:${mm}:00+08:00`)}, 'CHECKED_OUT', ${esc(`seed-today-out-in-${pad}`)}, ${esc(`seed-today-out-out-${pad}`)}, 'DEMO_SEED', '今日早班作業完成已離場（示範紀錄）', 1);`
      );
    }

    // D. Historical checked-out records across past 6 days (workers 30..92 -> 3 records each = 189 rows -> total 231 attendance rows!)
    if (wSeq >= 30 && wSeq <= 92) {
      for (let dIdx = 0; dIdx < 3; dIdx++) {
        const day = HISTORY_DATES[(wSeq + dIdx * 2) % HISTORY_DATES.length];
        // Avoid duplicating 2026-12-28 for cross-midnight workers 30..33
        if (wSeq <= 33 && day === '2026-12-28') continue;
        attSeq += 1;
        const attId = `ATT-DEMO-${String(attSeq).padStart(4, '0')}`;
        const mm = String((wSeq + dIdx * 7) % 50).padStart(2, '0');
        lines.push(
          `INSERT OR IGNORE INTO attendance_records (id, worker_id, contractor_id, zone_id, zone_name, check_in_at, check_in_date_taipei, check_out_at, status, idempotency_key, checkout_idempotency_key, operated_by, note, is_demo) VALUES (${esc(attId)}, ${esc(workerId)}, ${esc(c.id)}, ${esc(zoneObj.id)}, ${esc(zoneObj.name)}, ${esc(`${day}T08:${mm}:00+08:00`)}, ${esc(day)}, ${esc(`${day}T17:${mm}:00+08:00`)}, 'CHECKED_OUT', ${esc(`seed-hist-in-${pad}-${day}`)}, ${esc(`seed-hist-out-${pad}-${day}`)}, 'DEMO_SEED', '歷史進出場紀錄（示範）', 1);`
        );
      }
    }
  }
}

fs.writeFileSync(OUT_PATH, lines.join('\n') + '\n', 'utf8');
console.log(`Generated ${OUT_PATH}: ${CONTRACTORS.length} contractors, ${wSeq} workers, ${wSeq * 3} training/cert records, ${attSeq} attendance records.`);

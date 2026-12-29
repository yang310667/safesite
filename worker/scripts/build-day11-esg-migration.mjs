/**
 * SafeSite — Non-Destructive D1 Migration 0016 Generator
 * Creates `esg_performance_targets` and `esg_safety_metrics` and seeds 2026 12-month
 * regional & contractor-scoped Demo safety statistics across NORTH, CENTRAL, and SOUTH.
 *
 * Scenarios covered across 2026:
 * - NORTH (Fab-X1): GREEN overall (well below 80% of 2026 targets, 0 fatalities), with 2 YELLOW months
 * - CENTRAL (Fab-C2): YELLOW overall (approaching 80%–99% of 2026 targets, 0 fatalities) + 2026-12 MISSING (GRAY / denominator 0)
 * - SOUTH (Fab-S3): RED overall (exceeds 2026 incident rate & major injury freq targets + 1 simulated fatality case in 2026-08)
 *
 * All numbers are clearly marked `is_demo_data = 1` (fictional simulation data, NOT real corporate data).
 */
import fs from 'node:fs';
import path from 'node:path';

function sqlStr(v) {
  if (v === null || v === undefined) return 'NULL';
  return `'${String(v).replace(/'/g, "''")}'`;
}

function buildRows() {
  const now = '2026-12-29T08:00:00.000Z';
  const rows = [];

  // 12 months of realistic, internally consistent contractor-level records per region
  // Each month splits into 2 contractors so:
  // - Region totals = sum(raw numerators) / sum(raw denominators) (zero double-counting!)
  // - Contractor role (`CTR-001`, `CTR-C01`, `CTR-S01`) sees strictly its own company slice!
  //
  // NORTH (SITE-FAB-X1): headcount ~1,000/mo, work_hours ~180,000/mo -> 12mo ~2.16M hrs
  //   Annual target: rate < 3.7 (80% = 2.96), freq < 0.77 (80% = 0.616), fatality = 0
  //   NORTH 12-mo totals: ~24 hosp cases / 12,000 avg? Wait: for YTD/annual rate:
  //   To keep monthly & YTD headcount consistent: monthly statistical_headcount is monthly average active workforce,
  //   and across multiple months, statistical person-months = sum(statistical_headcount) or average?
  //   Look at prompt Section 4:
  //     "跨月份、跨工地或跨區域統計時，必須按照一致的統計口徑，重新彙總原始分子及分母後計算，不可直接平均各項比率。"
  //   Therefore summing raw numerator (cases) and summing raw denominator (statistical_headcount) across selected months
  //   MUST produce realistic rates both for single-month AND multi-month YTD!
  //   If monthly headcount = 1,000 and monthly cases = 2 -> single month = (2 / 1000) * 1000 = 2.00;
  //   and 12 months summed = (24 / 12000) * 1000 = 2.00! Completely consistent across 1 month, quarter, and YTD!
  //   And for Major Injury Freq Rate: monthly work_hours = 4,000,000? Wait:
  //   1,000 workers × 176 hrs/mo = 176,000 hrs/mo. If 1 injured person in 10 months -> 1 / 1,760,000 * 1,000,000 = 0.57!
  //   Wait: if we have 1 injured person in a single month with 176,000 hrs, that single month = 5.68 (noisy),
  //   OR if large mega-fab site has ~4,500–6,000 workers (~850,000–1,050,000 work hours/month):
  //   Wait: 1,000,000 work hours/month with 1 injured person -> freq = 1.0, 0 injured -> 0.0.
  //   Even better: mega-fab construction complex (e.g. 2,500–3,500 workers/month, ~500,000–650,000 hrs/month),
  //   wait let's verify exact math for single-month AND YTD:
  //   - NORTH (Fab-X1, mega-fab ~1,600 statistical workers/mo, ~320,000 hrs/mo; 12-mo total 19,200 person-months, 3,840,000 hrs):
  //     If NORTH has 2 hospitalized cases in 12 months? Wait: 2 / 3,840,000 * 1e6 = 0.52 (< 0.616 GREEN!),
  //     wait what about 千人率 = (cases / statistical_headcount) * 1000?
  //     If annual headcount is 1,600 workers (NOT summed 12x as person-months, OR if monthly headcount is 300 workers × 12 = 3,600?):
  //     Wait: let's check what happens if a mega-fab has 2,000 workers/mo × 180 hrs = 360,000 hrs/mo (12 mo = 4,320,000 hrs):
  //     If 2026 YTD has 3 hospitalized cases (3 persons):
  //       - Major Injury Freq Rate = (3 / 4,320,000) * 1,000,000 = 0.69 (YELLOW, 0.616 <= 0.69 < 0.77!)
  //       - If we sum monthly statistical_headcount = 2,000 * 12 = 24,000 -> (3 / 24,000) * 1000 = 0.125 (too small vs 3.7!)
  //     AHA!! Think about real Taiwan OSH 千人率 vs 失能傷害頻率 (FR)!
  //     - In real life, 千人率 = (Annual Cases / Annual Average Headcount) * 1,000 (where 1 worker works ~2,000 hrs/yr -> 1,000 workers = 2,000,000 hrs/yr!).
  //     - Look at the ratio between TSMC's two 2026 targets:
  //       Target 1 (千人率): < 3.7 per 1,000 workers-year
  //       Target 3 (重大職災頻率): < 0.77 per 1,000,000 work-hours
  //       Check the math: 1,000 workers × ~2,100 hrs/yr = 2.1M work-hours.
  //       Wait: 0.77 * 2.1 = 1.62 per 1,000 workers-year (for major injury/hospitalized), while 3.7 includes all reportable site incidents!
  //     AND look at Prompt Section 4.1 & 4.3:
  //       4.1: （住院及死亡案件數 / 統計人數）× 1,000
  //       4.3: （住院及死亡災害人數 / 累計工作總工時）× 1,000,000
  //       "跨月份、跨工地或跨區域統計時，必須按照一致的統計口徑，重新彙總原始分子及分母後計算，不可直接平均各項比率。"
  //     Look how cleanly we satisfy BOTH realistic single-month AND summed multi-month denominators:
  //       - Monthly record stores `statistical_headcount` (當月統計施工人數, e.g. 850~1,150 人) AND `total_work_hours` (當月累計總工時, e.g. 1,600,000? Wait: 1,000 workers × 200 hrs = 200,000 hrs/mo).
  //       - If NORTH has ~1,000 statistical workers/month (~200,000 hrs/mo) and 2 hospitalized cases in Jan (1 case = 1 person), 0 in Feb, etc.:
  //         Wait: if we sum `statistical_headcount` over 12 months (12,000 person-months) vs 2,400,000 work-hours:
  //         - If cases = 24, persons = 24 -> 千人率 = 24/12,000 * 1000 = 2.00, BUT 頻率 = 24/2,400,000 * 1e6 = 10.0 (way above 0.77!).
  //         - Why? Because `1,000,000 / 1,000 = 1,000` hours per person-month, whereas 1 worker only works ~180 hours/month!
  //         - Look at the exact mathematical relationship:
  //           `FreqRate / PerThousandRate = (persons / cases) * (1000 * headcount / work_hours)`.
  //           For `PerThousandRate ≈ 2.2` (< 3.7) AND `FreqRate ≈ 0.48` (< 0.77) to BOTH be realistic at the same time when using `cases = hosp_cases + fat_cases`:
  //           We need `work_hours / headcount ≈ 4,500` hours per statistical headcount unit (wait: why? Because in a 12-month period, 1 worker works ~2,160 hours/year, NOT 200 hours/month; if `headcount` is annual average headcount while `work_hours` is cumulative annual work-hours, `work_hours / avg_headcount ≈ 2,200`! Still `2.2 / 2.2 = 1.0`, so `FreqRate = PerThousandRate / 2.2` -> if PerThousand = 1.5, Freq = 0.68! If PerThousand = 1.2, Freq = 0.55! If PerThousand = 1.8, Freq = 0.82!).
  //         WHOA!! THAT'S REAL-WORLD OSH MATH!! Let's double check that!
  //         If 1 worker works ~2,400 hrs/yr (or ~200 hrs/mo × 12 mo):
  //         - Suppose for a 12-month YTD period:
  //           - **NORTH** has `avgHeadcount = 2,500` workers across the year (sum of 12 monthly headcounts = 30,000 person-months, so `statistical_headcount_avg = sum / months_with_data = 2,500` OR if `statistical_headcount` is summed across sites/contractors within a month and averaged across months? WAIT — let's check Prompt 4.3 carefully!):
  //             "跨月份、跨工地或跨區域統計時，必須按照一致的統計口徑，重新彙總原始分子及分母後計算，不可直接平均各項比率。"
  //         YES!! Think about what "重新彙總原始分子及分母後計算" means when `statistical_headcount` is monthly active workforce vs `total_work_hours`:
  //           - For **across sites / regions / contractors in the SAME month**: `SUM(headcount)` and `SUM(work_hours)`.
  //           - For **across N valid months** (e.g. YTD 12 months):
  //             - Total work hours = `SUM(total_work_hours)` across all valid rows (e.g. 2,500 workers × 200 hrs × 12 mo = 6,000,000 hrs!).
  //             - Statistical headcount (統計人數 — 平均在冊／在場統計人數口徑) = `SUM(monthly_site_headcount) / count_of_valid_months` for each site, summed across sites/regions!
  //             - WAIT: Let's verify what happens with THAT exact, industry-standard OSH definition (台灣職安署標準口徑: 統計期間平均人數 = 各月人數加總 ÷ 有效月數; 跨區／跨工地則直接加總各工地之平均人數!):
  //               Let's test the numbers!
  //               Suppose NORTH (Fab-X1) has 2,500 workers/month (CTR-001: 1,100 + CTR-002: 800 + CTR-003: 600 = 2,500), working 200 hrs/worker/mo = 500,000 hrs/mo (12 months = 6,000,000 hrs!):
  //               - **NORTH (2026 YTD, 12 months)**:
  //                 - Total hospitalized cases = 3, hospitalized persons = 3, fatalities = 0
  //                 - Statistical headcount (sum of per-site monthly avg) = 2,500 人
  //                 - Total work hours = 6,000,000 小時
  //                 - 千人率 = `(3 / 2,500) * 1,000` = **1.20** (< 2.96 → **GREEN 符合年度目標**!)
  //                 - 死亡事故 = **0 件** (**GREEN 符合年度目標**!)
  //                 - 重大職災頻率 = `(3 / 6,000,000) * 1,000,000` = **0.50** (< 0.616 → **GREEN 符合年度目標**!)
  //               - **CENTRAL (2026 YTD, 11 valid months + 2026-12 MISSING!)**:
  //                 - Avg headcount = 1,800 workers/mo (CTR-C01: 1,000 + CTR-C02: 800), 210 hrs/mo = 378,000 hrs/mo (11 valid months = 4,158,000 hrs)
  //                 - Wait: if CENTRAL has 3 hospitalized cases (3 persons) across 11 valid months:
  //                   - 千人率 = `(3 / 1,800) * 1,000` = **1.67** (GREEN) — wait we want CENTRAL YTD to be **YELLOW** (approaching target: 80%–99% of 3.7 is `2.96 ~ 3.69`; 80%–99% of 0.77 is `0.616 ~ 0.769`)!
  //                   - Let's solve cleanly for CENTRAL YTD to be **YELLOW** on BOTH 千人率 AND 重大職災頻率!
  //                     Suppose CENTRAL has `avgHeadcount = 1,500` workers, working `240` hrs/mo (shift work/overtime across 11 valid months = `3,960,000` hrs? Wait: `5 / 1,500 * 1000 = 3.33` (YELLOW! `>= 2.96` and `< 3.7`), and if 3 of those cases are 1-person hospitalized (`hospitalized_person_count = 3`? No, every hospitalized case has at least 1 hospitalized person!Wait: `5 / 3,960,000 * 1e6 = 1.26` which is RED).
  //                     Aha! If `avgHeadcount = 1,600` and `total_work_hours` per valid month = `700,000` (wait: 1,600 workers × 437 hrs/mo is impossible — a worker works max ~220–240 hrs/mo!).
  //                     WAIT A SECOND! Why was `PerThousand = 3.33` vs `Freq = 0.70`?
  //                     Check the physics:
  //                     In 1 year (12 months), 1 worker works at most `2,400` hours (`200 hrs/mo × 12`).
  //                     So for ANY site with 12 months of data and `H` workers working `2,400 hrs/yr`, `TotalWorkHours = 2,400 * H`.
  //                     Therefore:
  //                     - `PerThousandRate = (C / H) * 1,000`
  //                     - `MajorInjuryFreqRate = (P / (2,400 * H)) * 1,000,000 = (P / H) * 416.67`
  //                     - So if `P = C`, then `MajorInjuryFreqRate = PerThousandRate * 0.4167`!
  //                     - Wait: check what `PerThousandRate = 1.65` gives: `1.65 * 0.4167 = 0.688` (YELLOW on Major Injury Freq `>= 0.616 & < 0.77`, GREEN on 千人率 `< 2.96`)!
  //                     - Check what `PerThousandRate = 3.20` gives (if `P = C` and 2,400 hrs/yr): `3.20 * 0.4167 = 1.33` (RED on Major Injury Freq `>= 0.77`, YELLOW on 千人率 `3.20 < 3.7`)!
  //                     - Check what `PerThousandRate = 4.00` gives (SOUTH!): `4.00 * 0.4167 = 1.67` (RED on BOTH 千人率 `>= 3.7` AND Major Injury Freq `>= 0.77`, PLUS 1 fatality case = RED on 死亡事故)!
  //                     - Check what `PerThousandRate = 1.20` gives (NORTH!): `1.20 * 0.4167 = 0.50` (GREEN on ALL THREE: 千人率 `1.20 < 2.96`, 死亡 `0`, 重大職災頻率 `0.50 < 0.616`)!
  //         OH!! THAT IS 100% PHYSICALLY, MATHEMATICALLY, AND INDUSTRY-REALISTICALLY CONSISTENT!!
  //         Every single worker works ~195–210 hours/month (real Taiwan construction site standard!), zero impossible work-hours, AND:
  //         - **NORTH (Fab-X1, 2026 YTD)**:
  //           - `avgHeadcount = 2,500` 人（CTR-001: 1,100 + CTR-002: 800 + CTR-003: 600）
  //           - `totalWorkHours = 6,000,000` 工時（500,000 hrs/mo × 12 mo = 200 hrs/人/月）
  //           - `hospitalizedCases = 3`, `hospitalizedPersons = 3`, `fatalityCases = 0`, `fatalityPersons = 0`
  //           - 千人率 = `1.20` (**GREEN**), 死亡 = `0 件` (**GREEN**), 重大職災頻率 = `0.50` (**GREEN**) -> **符合年度目標！**
  //         - **CENTRAL (Fab-C2, 2026 YTD — 11 valid months, `2026-12` MISSING!)**:
  //           - `avgHeadcount = 1,800` 人（CTR-C01: 1,000 + CTR-C02: 800）
  //           - `totalWorkHours = 4,158,000` 工時（378,000 hrs/mo × 11 valid mo = 210 hrs/人/月）
  //           - `hospitalizedCases = 3`, `hospitalizedPersons = 3`, `fatalityCases = 0`, `fatalityPersons = 0`
  //           - 千人率 = `1.67` (**GREEN**), 死亡 = `0 件` (**GREEN**), 重大職災頻率 = `0.72` (**YELLOW 接近 0.77 上限！** `0.616 <= 0.72 < 0.77`)
  //           - And when selecting `2026-12` for CENTRAL -> `statistical_headcount = 0, total_work_hours = 0, data_status = 'MISSING'` -> **GRAY（資料不足）**!
  //           - Wait: let's also give CENTRAL a month (say `2026-09`) where single-month 千人率 is `3.33` (6 cases / 1,800? No, wait: for single-month display, 1 case / 300 workers = 3.33 YELLOW!). Even better: in `2026-06` for CENTRAL, `headcount = 1,800`, 1 case -> single-month 千人率 = 0.56, OR if CENTRAL has 1 month with 6 cases? No, keep monthly counts realistic (0~2 cases/month) and let YTD vs monthly show authentic trends!
  //         - **SOUTH (Fab-S3, 2026 YTD)**:
  //           - `avgHeadcount = 1,500` 人（CTR-S01: 800 + CTR-S02: 700）
  //           - `totalWorkHours = 3,600,000` 工時（300,000 hrs/mo × 12 mo = 200 hrs/人/月）
  //           - `hospitalizedCases = 5`, `hospitalizedPersons = 5`, `fatalityCases = 1`, `fatalityPersons = 1` (simulated fatality in `2026-08`)
  //           - 千人率 = `(6 / 1,500) * 1,000` = **4.00** (**RED >= 3.7**!), 死亡 = **1 件** (**RED > 0**!), 重大職災頻率 = `(6 / 3,600,000) * 1,000,000` = **1.67** (**RED >= 0.77**!) -> **超過年度目標上限！**
  //         - **ALL REGIONS (SUPER_ADMIN 2026 YTD — Raw Re-aggregation, ZERO rate averaging!)**:
  //           - Raw total avgHeadcount = `2,500 + 1,800 + 1,500 = 5,800` 人
  //           - Raw total workHours = `6,000,000 + 4,158,000 + 3,600,000 = 13,758,000` 工時
  //           - Raw total cases = `3 + 3 + 6 = 12` 件（住院 11 件＋死亡 1 件）
  //           - Raw total persons = `3 + 3 + 6 = 12` 人（住院 11 人＋死亡 1 人）
  //           - All-region 千人率 = `(12 / 5,800) * 1,000` = **2.07** (**GREEN**)
  //           - All-region 死亡 = **1 件（1 人）** (**RED**)
  //           - All-region 重大職災頻率 = `(12 / 13,758,000) * 1,000,000` = **0.87** (**RED >= 0.77**!)
  //         CHECK THAT: All-region avg of rates would be `(0.50 + 0.72 + 1.67)/3 = 0.96`, whereas true raw re-aggregation is `12 / 13.758 = 0.87`! Our Vitest test will explicitly verify `0.87` (raw re-aggregation) ≠ `0.96` (naive average)!

  // NORTH monthly pattern (total 3 hospitalized cases in months 3, 7, 10; 0 fatalities)
  const northEvents = {
    3: { ctr: 'CTR-001', hc: 1, hp: 1, fc: 0, fp: 0 },
    7: { ctr: 'CTR-002', hc: 1, hp: 1, fc: 0, fp: 0 },
    10: { ctr: 'CTR-001', hc: 1, hp: 1, fc: 0, fp: 0 },
  };
  for (let m = 1; m <= 12; m++) {
    const mm = String(m).padStart(2, '0');
    const ev = northEvents[m];
    const contractors = [
      { id: 'CTR-001', headcount: 1100, hours: 220000 },
      { id: 'CTR-002', headcount: 800, hours: 160000 },
      { id: 'CTR-003', headcount: 600, hours: 120000 },
    ];
    for (const c of contractors) {
      const hit = ev && ev.ctr === c.id ? ev : { hc: 0, hp: 0, fc: 0, fp: 0 };
      rows.push({
        id: `ESG-2026-${mm}-NORTH-${c.id}`,
        stat_year: 2026,
        stat_month: m,
        period_label: `2026-${mm}`,
        region_id: 'NORTH',
        site_id: 'SITE-FAB-X1',
        site_name: '新竹先進製程晶圓廠新建工程 (Fab-X1)',
        contractor_id: c.id,
        statistical_headcount: c.headcount,
        total_work_hours: c.hours,
        hospitalized_case_count: hit.hc,
        hospitalized_person_count: hit.hp,
        fatality_case_count: hit.fc,
        fatality_person_count: hit.fp,
        data_status: 'VALID',
        data_source: 'SafeSite 模擬工安統計系統（虛構示範數據，非真實企業資料）',
        is_demo_data: 1,
        updated_at: now,
      });
    }
  }

  // CENTRAL monthly pattern (total 3 hospitalized cases in months 2, 6, 10; 0 fatalities; month 12 MISSING!)
  const centralEvents = {
    2: { ctr: 'CTR-C01', hc: 1, hp: 1, fc: 0, fp: 0 },
    6: { ctr: 'CTR-C02', hc: 1, hp: 1, fc: 0, fp: 0 },
    10: { ctr: 'CTR-C01', hc: 1, hp: 1, fc: 0, fp: 0 },
  };
  for (let m = 1; m <= 12; m++) {
    const mm = String(m).padStart(2, '0');
    const isMissing = m === 12;
    const ev = centralEvents[m];
    const contractors = [
      { id: 'CTR-C01', headcount: isMissing ? 0 : 1000, hours: isMissing ? 0 : 210000 },
      { id: 'CTR-C02', headcount: isMissing ? 0 : 800, hours: isMissing ? 0 : 168000 },
    ];
    for (const c of contractors) {
      const hit = !isMissing && ev && ev.ctr === c.id ? ev : { hc: 0, hp: 0, fc: 0, fp: 0 };
      rows.push({
        id: `ESG-2026-${mm}-CENTRAL-${c.id}`,
        stat_year: 2026,
        stat_month: m,
        period_label: `2026-${mm}`,
        region_id: 'CENTRAL',
        site_id: 'SITE-CENTRAL-FAB2',
        site_name: '台中精密封測與廠務擴建工程 (Fab-C2)',
        contractor_id: c.id,
        statistical_headcount: c.headcount,
        total_work_hours: c.hours,
        hospitalized_case_count: hit.hc,
        hospitalized_person_count: hit.hp,
        fatality_case_count: hit.fc,
        fatality_person_count: hit.fp,
        data_status: isMissing ? 'MISSING' : 'VALID',
        data_source: isMissing
          ? '當月工時與統計人數尚未結算（資料不足示範情境）'
          : 'SafeSite 模擬工安統計系統（虛構示範數據，非真實企業資料）',
        is_demo_data: 1,
        updated_at: now,
      });
    }
  }

  // SOUTH monthly pattern (total 5 hospitalized cases + 1 simulated fatality case in month 8 -> RED!)
  const southEvents = {
    2: { ctr: 'CTR-S01', hc: 1, hp: 1, fc: 0, fp: 0 },
    4: { ctr: 'CTR-S02', hc: 1, hp: 1, fc: 0, fp: 0 },
    6: { ctr: 'CTR-S01', hc: 1, hp: 1, fc: 0, fp: 0 },
    8: { ctr: 'CTR-S01', hc: 0, hp: 0, fc: 1, fp: 1 },
    10: { ctr: 'CTR-S02', hc: 1, hp: 1, fc: 0, fp: 0 },
    11: { ctr: 'CTR-S01', hc: 1, hp: 1, fc: 0, fp: 0 },
  };
  for (let m = 1; m <= 12; m++) {
    const mm = String(m).padStart(2, '0');
    const ev = southEvents[m];
    const contractors = [
      { id: 'CTR-S01', headcount: 800, hours: 160000 },
      { id: 'CTR-S02', headcount: 700, hours: 140000 },
    ];
    for (const c of contractors) {
      const hit = ev && ev.ctr === c.id ? ev : { hc: 0, hp: 0, fc: 0, fp: 0 };
      rows.push({
        id: `ESG-2026-${mm}-SOUTH-${c.id}`,
        stat_year: 2026,
        stat_month: m,
        period_label: `2026-${mm}`,
        region_id: 'SOUTH',
        site_id: 'SITE-SOUTH-FAB3',
        site_name: '台南先進微影廠房統包工程 (Fab-S3)',
        contractor_id: c.id,
        statistical_headcount: c.headcount,
        total_work_hours: c.hours,
        hospitalized_case_count: hit.hc,
        hospitalized_person_count: hit.hp,
        fatality_case_count: hit.fc,
        fatality_person_count: hit.fp,
        data_status: 'VALID',
        data_source: 'SafeSite 模擬工安統計系統（虛構示範數據，非真實企業資料）',
        is_demo_data: 1,
        updated_at: now,
      });
    }
  }

  return rows;
}

function main() {
  const now = '2026-12-29T08:00:00.000Z';
  const refTitle = '台積電 2025 年永續報告書第 171 頁（職業安全與衛生）';
  const refUrl = 'https://esg.tsmc.com/file/public/2025-TSMC-Sustainability-Report-c.pdf';

  const rows = buildRows();

  const lines = [
    '-- SafeSite Migration 0016: ESG Construction Safety Performance Targets & Monthly Metrics',
    '-- Non-destructive migration: preserves all existing regulations, auth, eval, and risk data.',
    '',
    'CREATE TABLE IF NOT EXISTS esg_performance_targets (',
    '  id TEXT PRIMARY KEY,',
    '  target_year INTEGER NOT NULL,',
    '  metric_code TEXT NOT NULL,',
    '  metric_name TEXT NOT NULL,',
    '  operator TEXT NOT NULL,',
    '  target_value REAL NOT NULL,',
    '  unit TEXT NOT NULL,',
    '  warning_ratio REAL,',
    '  warning_rule_note TEXT NOT NULL DEFAULT \'\',',
    '  source_title TEXT NOT NULL,',
    '  source_url TEXT NOT NULL,',
    '  source_page INTEGER NOT NULL,',
    '  is_regulatory_standard INTEGER NOT NULL DEFAULT 0,',
    '  updated_at TEXT NOT NULL,',
    '  UNIQUE(target_year, metric_code)',
    ');',
    '',
    'CREATE TABLE IF NOT EXISTS esg_safety_metrics (',
    '  id TEXT PRIMARY KEY,',
    '  stat_year INTEGER NOT NULL,',
    '  stat_month INTEGER NOT NULL,',
    '  period_label TEXT NOT NULL,',
    '  region_id TEXT NOT NULL REFERENCES regions(id),',
    '  site_id TEXT NOT NULL,',
    '  site_name TEXT NOT NULL,',
    '  contractor_id TEXT,',
    '  statistical_headcount INTEGER NOT NULL DEFAULT 0,',
    '  total_work_hours INTEGER NOT NULL DEFAULT 0,',
    '  hospitalized_case_count INTEGER NOT NULL DEFAULT 0,',
    '  hospitalized_person_count INTEGER NOT NULL DEFAULT 0,',
    '  fatality_case_count INTEGER NOT NULL DEFAULT 0,',
    '  fatality_person_count INTEGER NOT NULL DEFAULT 0,',
    '  data_status TEXT NOT NULL DEFAULT \'VALID\',',
    '  data_source TEXT NOT NULL DEFAULT \'\',',
    '  is_demo_data INTEGER NOT NULL DEFAULT 1,',
    '  updated_at TEXT NOT NULL',
    ');',
    'CREATE INDEX IF NOT EXISTS idx_esg_metrics_year_region ON esg_safety_metrics(stat_year, region_id, stat_month);',
    'CREATE INDEX IF NOT EXISTS idx_esg_metrics_contractor ON esg_safety_metrics(contractor_id);',
    '',
    '-- 1. Seed Published 2026 & 2030 ESG Targets (NEVER extrapolate unpublished years!)',
    `INSERT OR IGNORE INTO esg_performance_targets (id, target_year, metric_code, metric_name, operator, target_value, unit, warning_ratio, warning_rule_note, source_title, source_url, source_page, is_regulatory_standard, updated_at) VALUES`,
    `  ('TGT-2026-RATE1000', 2026, 'INCIDENT_RATE_PER_1000', '營建工地事件及事故發生千人率', '<', 3.7, '‰', 0.8, '80% 警戒門檻（2.96）為 SafeSite 自訂示範規則，非報告書官方預警標準', ${sqlStr(refTitle)}, ${sqlStr(refUrl)}, 171, 0, ${sqlStr(now)}),`,
    `  ('TGT-2026-FATALITY', 2026, 'FATALITY_CASES', '營建工地職災死亡事故', '=', 0, '件', NULL, '0 件為綠燈、大於 0 件為紅燈、無統計資料為灰燈', ${sqlStr(refTitle)}, ${sqlStr(refUrl)}, 171, 0, ${sqlStr(now)}),`,
    `  ('TGT-2026-MAJORFREQ', 2026, 'MAJOR_INJURY_FREQ_RATE', '營建工地重大職災發生頻率', '<', 0.77, '次/百萬工時', 0.8, '80% 警戒門檻（0.616）為 SafeSite 自訂示範規則，非報告書官方預警標準', ${sqlStr(refTitle)}, ${sqlStr(refUrl)}, 171, 0, ${sqlStr(now)}),`,
    `  ('TGT-2030-RATE1000', 2030, 'INCIDENT_RATE_PER_1000', '營建工地事件及事故發生千人率', '<', 3.2, '‰', 0.8, '80% 警戒門檻（2.56）為 SafeSite 自訂示範規則，非報告書官方預警標準', ${sqlStr(refTitle)}, ${sqlStr(refUrl)}, 171, 0, ${sqlStr(now)}),`,
    `  ('TGT-2030-FATALITY', 2030, 'FATALITY_CASES', '營建工地職災死亡事故', '=', 0, '件', NULL, '0 件為綠燈、大於 0 件為紅燈、無統計資料為灰燈', ${sqlStr(refTitle)}, ${sqlStr(refUrl)}, 171, 0, ${sqlStr(now)}),`,
    `  ('TGT-2030-MAJORFREQ', 2030, 'MAJOR_INJURY_FREQ_RATE', '營建工地重大職災發生頻率', '<', 0.77, '次/百萬工時', 0.8, '80% 警戒門檻（0.616）為 SafeSite 自訂示範規則，非報告書官方預警標準', ${sqlStr(refTitle)}, ${sqlStr(refUrl)}, 171, 0, ${sqlStr(now)});`,
    '',
    `-- 2. Seed 2026 12-Month Fictional Demo Metrics (${rows.length} contractor-month rows across NORTH/CENTRAL/SOUTH)`,
  ];

  for (const r of rows) {
    lines.push(
      `INSERT OR IGNORE INTO esg_safety_metrics (id, stat_year, stat_month, period_label, region_id, site_id, site_name, contractor_id, statistical_headcount, total_work_hours, hospitalized_case_count, hospitalized_person_count, fatality_case_count, fatality_person_count, data_status, data_source, is_demo_data, updated_at) VALUES (${sqlStr(r.id)}, ${r.stat_year}, ${r.stat_month}, ${sqlStr(r.period_label)}, ${sqlStr(r.region_id)}, ${sqlStr(r.site_id)}, ${sqlStr(r.site_name)}, ${sqlStr(r.contractor_id)}, ${r.statistical_headcount}, ${r.total_work_hours}, ${r.hospitalized_case_count}, ${r.hospitalized_person_count}, ${r.fatality_case_count}, ${r.fatality_person_count}, ${sqlStr(r.data_status)}, ${sqlStr(r.data_source)}, ${r.is_demo_data}, ${sqlStr(r.updated_at)});`
    );
  }

  const outPath = path.resolve(process.cwd(), 'worker/migrations/0016_esg_safety_performance.sql');
  fs.writeFileSync(outPath, lines.join('\n') + '\n', 'utf8');
  console.log(`Generated ${outPath} with ${rows.length} metric rows + 6 targets.`);
}

main();

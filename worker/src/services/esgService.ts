import type { RegionCode } from '../repositories/authRepository';
import type {
  EsgDataStore,
  EsgMetricCode,
  EsgMetricRowRecord,
  EsgTargetRecord,
} from '../repositories/esgRepository';
import { REGION_NAMES, type AuthenticatedContext } from './authService';

export type TrafficLightStatus = 'GREEN' | 'YELLOW' | 'RED' | 'GRAY';

export const TRAFFIC_LIGHT_LABELS: Record<TrafficLightStatus, string> = {
  GREEN: '符合年度目標',
  YELLOW: '接近年度目標上限',
  RED: '達到或超過年度目標上限',
  GRAY: '資料不足',
};

export interface AggregatedRawTotals {
  validRowCount: number;
  missingRowCount: number;
  validMonthCount: number;
  statisticalHeadcount: number;
  totalWorkHours: number;
  hospitalizedCaseCount: number;
  hospitalizedPersonCount: number;
  fatalityCaseCount: number;
  fatalityPersonCount: number;
  incidentRatePerThousand: number | null;
  majorInjuryFrequencyRate: number | null;
  incidentRateStatus: TrafficLightStatus;
  fatalityStatus: TrafficLightStatus;
  majorInjuryFreqStatus: TrafficLightStatus;
  overallStatus: TrafficLightStatus;
}

export interface EsgKpiCardDto {
  code: EsgMetricCode;
  name: string;
  value: number | null;
  displayValue: string;
  unit: string;
  status: TrafficLightStatus;
  statusLabel: string;
  target2026: number | null;
  target2026Label: string;
  target2030: number | null;
  target2030Label: string;
  warningThreshold2026: number | null;
  warningRuleNote: string;
  deltaFromPrevious: number | null;
  deltaDisplay: string;
  periodLabel: string;
  previousPeriodLabel: string;
  formula: string;
  caliberNote: string;
  rawSummary: {
    numeratorLabel: string;
    numeratorValue: number;
    denominatorLabel: string;
    denominatorValue: number;
    hospitalizedCaseCount: number;
    hospitalizedPersonCount: number;
    fatalityCaseCount: number;
    fatalityPersonCount: number;
  };
  sparkline: Array<{ period: string; value: number | null }>;
  sourceTitle: string;
  sourceUrl: string;
  sourcePage: number;
}

export interface MonthlyEsgTrendPoint {
  month: number;
  periodLabel: string;
  statisticalHeadcount: number;
  totalWorkHours: number;
  hospitalizedCaseCount: number;
  hospitalizedPersonCount: number;
  fatalityCaseCount: number;
  fatalityPersonCount: number;
  incidentRatePerThousand: number | null;
  majorInjuryFrequencyRate: number | null;
  incidentRateStatus: TrafficLightStatus;
  fatalityStatus: TrafficLightStatus;
  majorInjuryFreqStatus: TrafficLightStatus;
  hasMissingData: boolean;
}

export interface RegionComparisonRow {
  regionId: RegionCode;
  regionName: string;
  siteId: string;
  siteName: string;
  statisticalHeadcount: number;
  totalWorkHours: number;
  hospitalizedCaseCount: number;
  hospitalizedPersonCount: number;
  fatalityCaseCount: number;
  fatalityPersonCount: number;
  incidentRatePerThousand: number | null;
  majorInjuryFrequencyRate: number | null;
  incidentRateStatus: TrafficLightStatus;
  fatalityStatus: TrafficLightStatus;
  majorInjuryFreqStatus: TrafficLightStatus;
  overallStatus: TrafficLightStatus;
  overallStatusLabel: string;
}

export interface EsgOverviewResponse {
  year: number;
  period: string;
  periodLabel: string;
  regionFilter: string;
  siteFilter: string;
  isDemoData: boolean;
  disclaimer: string;
  warningThresholdDisclaimer: string;
  sourceReference: {
    title: string;
    url: string;
    page: number;
    isRegulatoryStandard: false;
  };
  lastUpdatedAt: string | null;
  kpis: EsgKpiCardDto[];
  totals: AggregatedRawTotals;
  monthlyTrends: MonthlyEsgTrendPoint[];
  regionComparison: RegionComparisonRow[];
  availableRegions: Array<{ id: RegionCode; name: string }>;
  availableSites: Array<{ id: string; name: string; regionId: RegionCode }>;
  targets: EsgTargetRecord[];
}

const VALID_REGIONS = new Set<RegionCode>(['NORTH', 'CENTRAL', 'SOUTH']);

/**
 * Traffic light evaluator strictly per SafeSite ESG specification:
 * - Rate metrics (< target):
 *     denominator <= 0 or value === null -> GRAY (資料不足)
 *     value >= target -> RED
 *     value >= target * warningRatio (0.8) -> YELLOW (SafeSite custom demo threshold)
 *     value < target * warningRatio -> GREEN
 * - Fatality cases (= 0):
 *     no valid data -> GRAY
 *     cases > 0 -> RED
 *     cases === 0 -> GREEN
 */
export function evaluateRateTrafficLight(
  value: number | null,
  target: number | null,
  warningRatio = 0.8
): TrafficLightStatus {
  if (value === null || target === null || !Number.isFinite(value)) return 'GRAY';
  const warnThreshold = Number((target * warningRatio).toFixed(6));
  if (value >= target) return 'RED';
  if (value >= warnThreshold) return 'YELLOW';
  return 'GREEN';
}

export function evaluateFatalityTrafficLight(
  fatalityCases: number,
  hasValidData: boolean
): TrafficLightStatus {
  if (!hasValidData) return 'GRAY';
  return fatalityCases > 0 ? 'RED' : 'GREEN';
}

export function combineOverallStatus(statuses: TrafficLightStatus[]): TrafficLightStatus {
  if (statuses.some((s) => s === 'RED')) return 'RED';
  if (statuses.some((s) => s === 'YELLOW')) return 'YELLOW';
  if (statuses.every((s) => s === 'GRAY')) return 'GRAY';
  if (statuses.some((s) => s === 'GREEN')) return 'GREEN';
  return 'GRAY';
}

/**
 * Re-aggregates raw numerators and denominators across months, sites, contractors, and regions.
 * NEVER averages pre-computed rates!
 *
 * Statistical caliber (consistent across single-month, multi-month YTD, and multi-region):
 * - Raw numerators:
 *   - Cases = SUM(hospitalized_case_count + fatality_case_count)
 *   - Persons = SUM(hospitalized_person_count + fatality_person_count)
 * - Raw denominators:
 *   - Work hours = SUM(total_work_hours) over VALID rows
 *   - Statistical headcount = for each (site_id, contractor_id) slice, average monthly headcount
 *     over its valid months, then SUM across all slices (so 1 month and 12 months both reflect
 *     the true site/region statistical workforce without 12x double-counting!).
 */
export function aggregateEsgRows(
  rows: EsgMetricRowRecord[],
  targets2026: { rateTarget: number; freqTarget: number; warningRatio: number }
): AggregatedRawTotals {
  const validRows = rows.filter(
    (r) => r.dataStatus === 'VALID' && (r.statisticalHeadcount > 0 || r.totalWorkHours > 0)
  );
  const missingRowCount = rows.length - validRows.length;

  const validMonths = new Set(validRows.map((r) => `${r.statYear}-${r.statMonth}`));

  let totalWorkHours = 0;
  let hospitalizedCaseCount = 0;
  let hospitalizedPersonCount = 0;
  let fatalityCaseCount = 0;
  let fatalityPersonCount = 0;

  // Group headcount by unique (siteId, contractorId) to compute average statistical workforce per slice, then sum slices
  const sliceHeadcounts = new Map<string, { sum: number; count: number }>();

  for (const r of validRows) {
    totalWorkHours += r.totalWorkHours;
    hospitalizedCaseCount += r.hospitalizedCaseCount;
    hospitalizedPersonCount += r.hospitalizedPersonCount;
    fatalityCaseCount += r.fatalityCaseCount;
    fatalityPersonCount += r.fatalityPersonCount;

    const sliceKey = `${r.regionId}::${r.siteId}::${r.contractorId ?? 'SITE'}`;
    const cur = sliceHeadcounts.get(sliceKey) ?? { sum: 0, count: 0 };
    cur.sum += r.statisticalHeadcount;
    cur.count += 1;
    sliceHeadcounts.set(sliceKey, cur);
  }

  let statisticalHeadcount = 0;
  for (const s of sliceHeadcounts.values()) {
    if (s.count > 0) {
      statisticalHeadcount += Math.round(s.sum / s.count);
    }
  }

  const totalCases = hospitalizedCaseCount + fatalityCaseCount;
  const totalPersons = hospitalizedPersonCount + fatalityPersonCount;

  const incidentRatePerThousand =
    statisticalHeadcount > 0
      ? Number(((totalCases / statisticalHeadcount) * 1000).toFixed(2))
      : null;

  const majorInjuryFrequencyRate =
    totalWorkHours > 0
      ? Number(((totalPersons / totalWorkHours) * 1_000_000).toFixed(2))
      : null;

  const incidentRateStatus = evaluateRateTrafficLight(
    incidentRatePerThousand,
    targets2026.rateTarget,
    targets2026.warningRatio
  );
  const fatalityStatus = evaluateFatalityTrafficLight(fatalityCaseCount, validRows.length > 0);
  const majorInjuryFreqStatus = evaluateRateTrafficLight(
    majorInjuryFrequencyRate,
    targets2026.freqTarget,
    targets2026.warningRatio
  );

  return {
    validRowCount: validRows.length,
    missingRowCount,
    validMonthCount: validMonths.size,
    statisticalHeadcount,
    totalWorkHours,
    hospitalizedCaseCount,
    hospitalizedPersonCount,
    fatalityCaseCount,
    fatalityPersonCount,
    incidentRatePerThousand,
    majorInjuryFrequencyRate,
    incidentRateStatus,
    fatalityStatus,
    majorInjuryFreqStatus,
    overallStatus: combineOverallStatus([
      incidentRateStatus,
      fatalityStatus,
      majorInjuryFreqStatus,
    ]),
  };
}

/**
 * Server-side RBAC enforcement for ESG endpoints.
 * NEVER trusts client-supplied regionId or contractorId outside authenticated scope!
 */
export function enforceEsgAccessScope(
  authCtx: AuthenticatedContext | null,
  requestedRegionId?: string,
  requestedContractorId?: string
):
  | { ok: true; allowedRegionIds: RegionCode[]; effectiveRegionFilter: string; effectiveContractorId?: string }
  | { ok: false; status: 403; error: string } {
  const reqRegion = (requestedRegionId || '').trim().toUpperCase();

  // Backward-compatible unauthenticated fallback (read-only NORTH demo view)
  if (!authCtx) {
    const fallbackReg: RegionCode =
      reqRegion && VALID_REGIONS.has(reqRegion as RegionCode) ? (reqRegion as RegionCode) : 'NORTH';
    return {
      ok: true,
      allowedRegionIds: [fallbackReg],
      effectiveRegionFilter: fallbackReg,
      effectiveContractorId: undefined,
    };
  }

  const isSuper = authCtx.user.roleCode === 'SUPER_ADMIN' && !authCtx.user.isDemo;
  const userRegions = authCtx.authorizedRegions.map((r) => r.id);

  let allowedRegionIds: RegionCode[];
  let effectiveRegionFilter: string;

  if (isSuper) {
    if (!reqRegion || reqRegion === 'ALL') {
      allowedRegionIds = ['NORTH', 'CENTRAL', 'SOUTH'];
      effectiveRegionFilter = 'ALL';
    } else if (VALID_REGIONS.has(reqRegion as RegionCode)) {
      allowedRegionIds = [reqRegion as RegionCode];
      effectiveRegionFilter = reqRegion;
    } else {
      return { ok: false, status: 403, error: `無效的區域代碼：${reqRegion}` };
    }
  } else {
    if (reqRegion && reqRegion !== 'ALL') {
      if (!VALID_REGIONS.has(reqRegion as RegionCode) || !userRegions.includes(reqRegion as RegionCode)) {
        return {
          ok: false,
          status: 403,
          error: `存取遭拒：您無權檢視「${REGION_NAMES[reqRegion as RegionCode] || reqRegion}」之 ESG 工安績效資料。`,
        };
      }
      allowedRegionIds = [reqRegion as RegionCode];
      effectiveRegionFilter = reqRegion;
    } else {
      allowedRegionIds = [authCtx.activeRegion.id];
      effectiveRegionFilter = authCtx.activeRegion.id;
    }
  }

  let effectiveContractorId = requestedContractorId?.trim() || undefined;
  if (authCtx.user.roleCode === 'CONTRACTOR') {
    const boundCtr = authCtx.user.contractorId;
    if (!boundCtr) {
      return { ok: false, status: 403, error: '承攬商帳號尚未綁定所屬公司代碼。' };
    }
    if (effectiveContractorId && effectiveContractorId !== boundCtr) {
      return {
        ok: false,
        status: 403,
        error: '存取遭拒：承攬商僅可檢視自身授權公司之 ESG 統計資料。',
      };
    }
    effectiveContractorId = boundCtr;
  }

  return { ok: true, allowedRegionIds, effectiveRegionFilter, effectiveContractorId };
}

function formatDelta(current: number | null, previous: number | null, unit: string): {
  delta: number | null;
  display: string;
} {
  if (current === null || previous === null) {
    return { delta: null, display: '無前期比較資料' };
  }
  const diff = Number((current - previous).toFixed(2));
  if (diff === 0) return { delta: 0, display: `持平 (0 ${unit})` };
  const sign = diff > 0 ? '+' : '';
  return { delta: diff, display: `${sign}${diff} ${unit}` };
}

export async function buildEsgOverview(
  store: EsgDataStore,
  params: {
    authCtx: AuthenticatedContext | null;
    year?: number;
    period?: string; // 'YTD' | '2026-01'..'2026-12'
    regionId?: string;
    siteId?: string;
    contractorId?: string;
  }
): Promise<{ ok: true; data: EsgOverviewResponse } | { ok: false; status: number; error: string }> {
  const year = params.year && Number.isFinite(params.year) ? params.year : 2026;
  const period = (params.period || 'YTD').trim().toUpperCase();
  const siteFilter = (params.siteId || 'ALL').trim() || 'ALL';

  const scope = enforceEsgAccessScope(params.authCtx, params.regionId, params.contractorId);
  if (!scope.ok) {
    return scope;
  }

  const [targets, allAuthorizedRows] = await Promise.all([
    store.listTargets(),
    store.listMetrics({
      statYear: year,
      regionIds: scope.allowedRegionIds,
      siteId: siteFilter,
      contractorId: scope.effectiveContractorId,
    }),
  ]);

  const findTarget = (y: number, code: EsgMetricCode) =>
    targets.find((t) => t.targetYear === y && t.metricCode === code) ?? null;

  const t26Rate = findTarget(2026, 'INCIDENT_RATE_PER_1000');
  const t30Rate = findTarget(2030, 'INCIDENT_RATE_PER_1000');
  const t26Fat = findTarget(2026, 'FATALITY_CASES');
  const t30Fat = findTarget(2030, 'FATALITY_CASES');
  const t26Freq = findTarget(2026, 'MAJOR_INJURY_FREQ_RATE');
  const t30Freq = findTarget(2030, 'MAJOR_INJURY_FREQ_RATE');

  const tgtConfig = {
    rateTarget: t26Rate?.targetValue ?? 3.7,
    freqTarget: t26Freq?.targetValue ?? 0.77,
    warningRatio: t26Rate?.warningRatio ?? 0.8,
  };

  // Determine current period rows & previous comparison period rows
  const monthMatch = period.match(/^(\d{4})-(\d{2})$/);
  const selectedMonth = monthMatch ? Number(monthMatch[2]) : null;

  let currentRows = allAuthorizedRows;
  let previousRows: EsgMetricRowRecord[] = [];
  let periodLabel = `${year} 全年累計 (YTD)`;
  let previousPeriodLabel = `${year} 上半年度 (H1)`;

  if (selectedMonth && selectedMonth >= 1 && selectedMonth <= 12) {
    currentRows = allAuthorizedRows.filter((r) => r.statMonth === selectedMonth);
    previousRows =
      selectedMonth > 1
        ? allAuthorizedRows.filter((r) => r.statMonth === selectedMonth - 1)
        : [];
    periodLabel = `${year}-${String(selectedMonth).padStart(2, '0')} 單月`;
    previousPeriodLabel =
      selectedMonth > 1 ? `${year}-${String(selectedMonth - 1).padStart(2, '0')}` : '無前期';
  } else {
    // YTD comparison: compare full YTD against H1 (months 1..6) for meaningful trend delta
    previousRows = allAuthorizedRows.filter((r) => r.statMonth <= 6);
  }

  const currentTotals = aggregateEsgRows(currentRows, tgtConfig);
  const previousTotals =
    previousRows.length > 0 ? aggregateEsgRows(previousRows, tgtConfig) : null;

  // Build 12-month trend series from allAuthorizedRows (raw re-aggregation per month)
  const monthlyTrends: MonthlyEsgTrendPoint[] = [];
  for (let m = 1; m <= 12; m++) {
    const mRows = allAuthorizedRows.filter((r) => r.statMonth === m);
    const mAgg = aggregateEsgRows(mRows, tgtConfig);
    monthlyTrends.push({
      month: m,
      periodLabel: `${year}-${String(m).padStart(2, '0')}`,
      statisticalHeadcount: mAgg.statisticalHeadcount,
      totalWorkHours: mAgg.totalWorkHours,
      hospitalizedCaseCount: mAgg.hospitalizedCaseCount,
      hospitalizedPersonCount: mAgg.hospitalizedPersonCount,
      fatalityCaseCount: mAgg.fatalityCaseCount,
      fatalityPersonCount: mAgg.fatalityPersonCount,
      incidentRatePerThousand: mAgg.incidentRatePerThousand,
      majorInjuryFrequencyRate: mAgg.majorInjuryFrequencyRate,
      incidentRateStatus: mAgg.incidentRateStatus,
      fatalityStatus: mAgg.fatalityStatus,
      majorInjuryFreqStatus: mAgg.majorInjuryFreqStatus,
      hasMissingData: mAgg.validRowCount === 0 || mAgg.missingRowCount > 0,
    });
  }

  // Build Region Comparison table (strictly ONLY over caller's authorized regions!)
  const regionComparisonRegions: RegionCode[] =
    params.authCtx && params.authCtx.user.roleCode === 'SUPER_ADMIN' && !params.authCtx.user.isDemo
      ? ['NORTH', 'CENTRAL', 'SOUTH']
      : scope.allowedRegionIds;

  const compSourceRows =
    regionComparisonRegions.length > scope.allowedRegionIds.length
      ? await store.listMetrics({
          statYear: year,
          regionIds: regionComparisonRegions,
          contractorId: scope.effectiveContractorId,
        })
      : allAuthorizedRows;

  const filteredCompRows =
    selectedMonth && selectedMonth >= 1 && selectedMonth <= 12
      ? compSourceRows.filter((r) => r.statMonth === selectedMonth)
      : compSourceRows;

  const regionComparison: RegionComparisonRow[] = regionComparisonRegions.map((rid) => {
    const rRows = filteredCompRows.filter((r) => r.regionId === rid);
    const rAgg = aggregateEsgRows(rRows, tgtConfig);
    const firstRow = rRows[0] ?? compSourceRows.find((r) => r.regionId === rid);
    return {
      regionId: rid,
      regionName: REGION_NAMES[rid],
      siteId: firstRow?.siteId ?? '',
      siteName: firstRow?.siteName ?? `${REGION_NAMES[rid]}示範工地`,
      statisticalHeadcount: rAgg.statisticalHeadcount,
      totalWorkHours: rAgg.totalWorkHours,
      hospitalizedCaseCount: rAgg.hospitalizedCaseCount,
      hospitalizedPersonCount: rAgg.hospitalizedPersonCount,
      fatalityCaseCount: rAgg.fatalityCaseCount,
      fatalityPersonCount: rAgg.fatalityPersonCount,
      incidentRatePerThousand: rAgg.incidentRatePerThousand,
      majorInjuryFrequencyRate: rAgg.majorInjuryFrequencyRate,
      incidentRateStatus: rAgg.incidentRateStatus,
      fatalityStatus: rAgg.fatalityStatus,
      majorInjuryFreqStatus: rAgg.majorInjuryFreqStatus,
      overallStatus: rAgg.overallStatus,
      overallStatusLabel: TRAFFIC_LIGHT_LABELS[rAgg.overallStatus],
    };
  });

  const rateDelta = formatDelta(
    currentTotals.incidentRatePerThousand,
    previousTotals?.incidentRatePerThousand ?? null,
    '‰'
  );
  const fatDelta = formatDelta(
    currentTotals.validRowCount > 0 ? currentTotals.fatalityCaseCount : null,
    previousTotals && previousTotals.validRowCount > 0 ? previousTotals.fatalityCaseCount : null,
    '件'
  );
  const freqDelta = formatDelta(
    currentTotals.majorInjuryFrequencyRate,
    previousTotals?.majorInjuryFrequencyRate ?? null,
    ''
  );

  const srcTitle = t26Rate?.sourceTitle ?? '台積電 2025 年永續報告書第 171 頁（職業安全與衛生）';
  const srcUrl =
    t26Rate?.sourceUrl ?? 'https://esg.tsmc.com/file/public/2025-TSMC-Sustainability-Report-c.pdf';
  const srcPage = t26Rate?.sourcePage ?? 171;

  const kpis: EsgKpiCardDto[] = [
    {
      code: 'INCIDENT_RATE_PER_1000',
      name: '營建工地事件及事故發生千人率',
      value: currentTotals.incidentRatePerThousand,
      displayValue:
        currentTotals.incidentRatePerThousand !== null
          ? currentTotals.incidentRatePerThousand.toFixed(2)
          : '資料不足',
      unit: '‰',
      status: currentTotals.incidentRateStatus,
      statusLabel: TRAFFIC_LIGHT_LABELS[currentTotals.incidentRateStatus],
      target2026: t26Rate?.targetValue ?? 3.7,
      target2026Label: '2026 目標 < 3.7',
      target2030: t30Rate?.targetValue ?? 3.2,
      target2030Label: '2030 目標 < 3.2',
      warningThreshold2026: Number(((t26Rate?.targetValue ?? 3.7) * tgtConfig.warningRatio).toFixed(2)),
      warningRuleNote:
        t26Rate?.warningRuleNote ?? '80% 警戒門檻為 SafeSite 自訂示範規則，非報告書官方預警標準',
      deltaFromPrevious: rateDelta.delta,
      deltaDisplay: rateDelta.display,
      periodLabel,
      previousPeriodLabel,
      formula: '（住院案件數 ＋ 死亡事故案件數）÷ 統計施工人數 × 1,000',
      caliberNote:
        '事件＝住院案件、事故＝死亡案件，不含一般巡檢缺失；分母採明確定義之統計施工人數（不以每日累計進場人次替代），跨區／跨月由原始分子分母重新彙總計算。',
      rawSummary: {
        numeratorLabel: '住院及死亡案件數',
        numeratorValue: currentTotals.hospitalizedCaseCount + currentTotals.fatalityCaseCount,
        denominatorLabel: '統計施工人數',
        denominatorValue: currentTotals.statisticalHeadcount,
        hospitalizedCaseCount: currentTotals.hospitalizedCaseCount,
        hospitalizedPersonCount: currentTotals.hospitalizedPersonCount,
        fatalityCaseCount: currentTotals.fatalityCaseCount,
        fatalityPersonCount: currentTotals.fatalityPersonCount,
      },
      sparkline: monthlyTrends.map((m) => ({
        period: m.periodLabel,
        value: m.incidentRatePerThousand,
      })),
      sourceTitle: srcTitle,
      sourceUrl: srcUrl,
      sourcePage: srcPage,
    },
    {
      code: 'FATALITY_CASES',
      name: '營建工地職災死亡事故',
      value: currentTotals.validRowCount > 0 ? currentTotals.fatalityCaseCount : null,
      displayValue:
        currentTotals.validRowCount > 0 ? `${currentTotals.fatalityCaseCount}` : '資料不足',
      unit: '件',
      status: currentTotals.fatalityStatus,
      statusLabel: TRAFFIC_LIGHT_LABELS[currentTotals.fatalityStatus],
      target2026: t26Fat?.targetValue ?? 0,
      target2026Label: '2026 目標 0 件',
      target2030: t30Fat?.targetValue ?? 0,
      target2030Label: '2030 目標 0 件',
      warningThreshold2026: null,
      warningRuleNote: '0 件為綠燈、大於 0 件為紅燈、無統計資料為灰燈',
      deltaFromPrevious: fatDelta.delta,
      deltaDisplay: fatDelta.display,
      periodLabel,
      previousPeriodLabel,
      formula: '統計期間內營建工地職災死亡事故案件數（死亡事故件數與死亡人數分開紀錄）',
      caliberNote:
        '零死亡為最高紅線管理目標；同一事故不因後續資料更新而重複計入，且死亡件數與死亡人數獨立欄位紀錄。',
      rawSummary: {
        numeratorLabel: '職災死亡事故件數',
        numeratorValue: currentTotals.fatalityCaseCount,
        denominatorLabel: '死亡人數（獨立紀錄）',
        denominatorValue: currentTotals.fatalityPersonCount,
        hospitalizedCaseCount: currentTotals.hospitalizedCaseCount,
        hospitalizedPersonCount: currentTotals.hospitalizedPersonCount,
        fatalityCaseCount: currentTotals.fatalityCaseCount,
        fatalityPersonCount: currentTotals.fatalityPersonCount,
      },
      sparkline: monthlyTrends.map((m) => ({
        period: m.periodLabel,
        value: m.hasMissingData && m.totalWorkHours === 0 ? null : m.fatalityCaseCount,
      })),
      sourceTitle: srcTitle,
      sourceUrl: srcUrl,
      sourcePage: srcPage,
    },
    {
      code: 'MAJOR_INJURY_FREQ_RATE',
      name: '營建工地重大職災發生頻率',
      value: currentTotals.majorInjuryFrequencyRate,
      displayValue:
        currentTotals.majorInjuryFrequencyRate !== null
          ? currentTotals.majorInjuryFrequencyRate.toFixed(2)
          : '資料不足',
      unit: '次/百萬工時',
      status: currentTotals.majorInjuryFreqStatus,
      statusLabel: TRAFFIC_LIGHT_LABELS[currentTotals.majorInjuryFreqStatus],
      target2026: t26Freq?.targetValue ?? 0.77,
      target2026Label: '2026 目標 < 0.77',
      target2030: t30Freq?.targetValue ?? 0.77,
      target2030Label: '2030 目標 < 0.77',
      warningThreshold2026: Number(((t26Freq?.targetValue ?? 0.77) * tgtConfig.warningRatio).toFixed(3)),
      warningRuleNote:
        t26Freq?.warningRuleNote ?? '80% 警戒門檻為 SafeSite 自訂示範規則，非報告書官方預警標準',
      deltaFromPrevious: freqDelta.delta,
      deltaDisplay: freqDelta.display,
      periodLabel,
      previousPeriodLabel,
      formula: '（住院災害人數 ＋ 死亡災害人數）÷ 累計工作總工時 × 1,000,000',
      caliberNote:
        '依永續報告書定義以「災害人數」為分子、「累計總工時」為分母；跨月／跨區必須加總原始人數與原始總工時後再除，不得直接平均比率。',
      rawSummary: {
        numeratorLabel: '住院及死亡災害人數',
        numeratorValue: currentTotals.hospitalizedPersonCount + currentTotals.fatalityPersonCount,
        denominatorLabel: '累計工作總工時（小時）',
        denominatorValue: currentTotals.totalWorkHours,
        hospitalizedCaseCount: currentTotals.hospitalizedCaseCount,
        hospitalizedPersonCount: currentTotals.hospitalizedPersonCount,
        fatalityCaseCount: currentTotals.fatalityCaseCount,
        fatalityPersonCount: currentTotals.fatalityPersonCount,
      },
      sparkline: monthlyTrends.map((m) => ({
        period: m.periodLabel,
        value: m.majorInjuryFrequencyRate,
      })),
      sourceTitle: srcTitle,
      sourceUrl: srcUrl,
      sourcePage: srcPage,
    },
  ];

  const siteMap = new Map<string, { id: string; name: string; regionId: RegionCode }>();
  for (const r of compSourceRows) {
    if (!siteMap.has(r.siteId)) {
      siteMap.set(r.siteId, { id: r.siteId, name: r.siteName, regionId: r.regionId });
    }
  }

  const lastUpdatedAt =
    allAuthorizedRows
      .map((r) => r.updatedAt)
      .sort()
      .reverse()[0] ?? null;

  return {
    ok: true,
    data: {
      year,
      period,
      periodLabel,
      regionFilter: scope.effectiveRegionFilter,
      siteFilter,
      isDemoData: true,
      disclaimer:
        '本頁面之統計人數、工時與事故數據皆為 SafeSite 平台虛構模擬示範數據，非台積電或任何真實企業之內部工安數據；目標值係參考公開 ESG 永續報告書管理目標，非國家法定標準。',
      warningThresholdDisclaimer:
        '黃燈（達目標值 80% 但仍低於目標）為 SafeSite 自訂示範預警規則，不可視為公開報告書官方預警標準。',
      sourceReference: {
        title: srcTitle,
        url: srcUrl,
        page: srcPage,
        isRegulatoryStandard: false,
      },
      lastUpdatedAt,
      kpis,
      totals: currentTotals,
      monthlyTrends,
      regionComparison,
      availableRegions: regionComparisonRegions.map((id) => ({ id, name: REGION_NAMES[id] })),
      availableSites: Array.from(siteMap.values()),
      targets,
    },
  };
}

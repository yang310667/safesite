import { describe, expect, it } from 'vitest';
import type { RegionCode } from '../worker/src/repositories/authRepository';
import type {
  EsgDataStore,
  EsgMetricRowRecord,
  EsgTargetRecord,
} from '../worker/src/repositories/esgRepository';
import {
  aggregateEsgRows,
  buildEsgOverview,
  evaluateFatalityTrafficLight,
  evaluateRateTrafficLight,
} from '../worker/src/services/esgService';
import type { AuthenticatedContext } from '../worker/src/services/authService';

function createMemoryEsgStore(): EsgDataStore {
  const refUrl = 'https://esg.tsmc.com/file/public/2025-TSMC-Sustainability-Report-c.pdf';
  const refTitle = '台積電 2025 年永續報告書第 171 頁（職業安全與衛生）';
  const now = '2026-12-29T08:00:00.000Z';

  const targets: EsgTargetRecord[] = [
    {
      id: 'TGT-2026-RATE1000',
      targetYear: 2026,
      metricCode: 'INCIDENT_RATE_PER_1000',
      metricName: '營建工地事件及事故發生千人率',
      operator: '<',
      targetValue: 3.7,
      unit: '‰',
      warningRatio: 0.8,
      warningRuleNote: '80% 警戒門檻為 SafeSite 自訂示範規則',
      sourceTitle: refTitle,
      sourceUrl: refUrl,
      sourcePage: 171,
      isRegulatoryStandard: false,
      updatedAt: now,
    },
    {
      id: 'TGT-2026-FATALITY',
      targetYear: 2026,
      metricCode: 'FATALITY_CASES',
      metricName: '營建工地職災死亡事故',
      operator: '=',
      targetValue: 0,
      unit: '件',
      warningRatio: null,
      warningRuleNote: '0 件為綠燈、大於 0 件為紅燈',
      sourceTitle: refTitle,
      sourceUrl: refUrl,
      sourcePage: 171,
      isRegulatoryStandard: false,
      updatedAt: now,
    },
    {
      id: 'TGT-2026-MAJORFREQ',
      targetYear: 2026,
      metricCode: 'MAJOR_INJURY_FREQ_RATE',
      metricName: '營建工地重大職災發生頻率',
      operator: '<',
      targetValue: 0.77,
      unit: '次/百萬工時',
      warningRatio: 0.8,
      warningRuleNote: '80% 警戒門檻為 SafeSite 自訂示範規則',
      sourceTitle: refTitle,
      sourceUrl: refUrl,
      sourcePage: 171,
      isRegulatoryStandard: false,
      updatedAt: now,
    },
    {
      id: 'TGT-2030-RATE1000',
      targetYear: 2030,
      metricCode: 'INCIDENT_RATE_PER_1000',
      metricName: '營建工地事件及事故發生千人率',
      operator: '<',
      targetValue: 3.2,
      unit: '‰',
      warningRatio: 0.8,
      warningRuleNote: '80% 警戒門檻為 SafeSite 自訂示範規則',
      sourceTitle: refTitle,
      sourceUrl: refUrl,
      sourcePage: 171,
      isRegulatoryStandard: false,
      updatedAt: now,
    },
    {
      id: 'TGT-2030-FATALITY',
      targetYear: 2030,
      metricCode: 'FATALITY_CASES',
      metricName: '營建工地職災死亡事故',
      operator: '=',
      targetValue: 0,
      unit: '件',
      warningRatio: null,
      warningRuleNote: '0 件為綠燈',
      sourceTitle: refTitle,
      sourceUrl: refUrl,
      sourcePage: 171,
      isRegulatoryStandard: false,
      updatedAt: now,
    },
    {
      id: 'TGT-2030-MAJORFREQ',
      targetYear: 2030,
      metricCode: 'MAJOR_INJURY_FREQ_RATE',
      metricName: '營建工地重大職災發生頻率',
      operator: '<',
      targetValue: 0.77,
      unit: '次/百萬工時',
      warningRatio: 0.8,
      warningRuleNote: '80% 警戒門檻為 SafeSite 自訂示範規則',
      sourceTitle: refTitle,
      sourceUrl: refUrl,
      sourcePage: 171,
      isRegulatoryStandard: false,
      updatedAt: now,
    },
  ];

  const rows: EsgMetricRowRecord[] = [];
  // NORTH: 12 valid months, 2,500 headcount (CTR-001 1100, CTR-002 800, CTR-003 600), 6,000,000 hrs, 3 hosp cases/persons -> rate 1.20 GREEN, freq 0.50 GREEN
  for (let m = 1; m <= 12; m++) {
    const mm = String(m).padStart(2, '0');
    const ctrs = [
      { id: 'CTR-001', hc: 1100, hr: 220000, hit: m === 3 || m === 10 ? 1 : 0 },
      { id: 'CTR-002', hc: 800, hr: 160000, hit: m === 7 ? 1 : 0 },
      { id: 'CTR-003', hc: 600, hr: 120000, hit: 0 },
    ];
    for (const c of ctrs) {
      rows.push({
        id: `N-${mm}-${c.id}`,
        statYear: 2026,
        statMonth: m,
        periodLabel: `2026-${mm}`,
        regionId: 'NORTH',
        siteId: 'SITE-FAB-X1',
        siteName: '新竹 Fab-X1',
        contractorId: c.id,
        statisticalHeadcount: c.hc,
        totalWorkHours: c.hr,
        hospitalizedCaseCount: c.hit,
        hospitalizedPersonCount: c.hit,
        fatalityCaseCount: 0,
        fatalityPersonCount: 0,
        dataStatus: 'VALID',
        dataSource: 'Demo',
        isDemoData: true,
        updatedAt: now,
      });
    }
  }
  // CENTRAL: 11 valid months + month 12 MISSING (denominator = 0 -> GRAY), 1,800 headcount, 4,158,000 hrs, 3 hosp -> freq 0.72 YELLOW
  for (let m = 1; m <= 12; m++) {
    const mm = String(m).padStart(2, '0');
    const missing = m === 12;
    const ctrs = [
      { id: 'CTR-C01', hc: missing ? 0 : 1000, hr: missing ? 0 : 210000, hit: !missing && (m === 2 || m === 10) ? 1 : 0 },
      { id: 'CTR-C02', hc: missing ? 0 : 800, hr: missing ? 0 : 168000, hit: !missing && m === 6 ? 1 : 0 },
    ];
    for (const c of ctrs) {
      rows.push({
        id: `C-${mm}-${c.id}`,
        statYear: 2026,
        statMonth: m,
        periodLabel: `2026-${mm}`,
        regionId: 'CENTRAL',
        siteId: 'SITE-CENTRAL-FAB2',
        siteName: '台中 Fab-C2',
        contractorId: c.id,
        statisticalHeadcount: c.hc,
        totalWorkHours: c.hr,
        hospitalizedCaseCount: c.hit,
        hospitalizedPersonCount: c.hit,
        fatalityCaseCount: 0,
        fatalityPersonCount: 0,
        dataStatus: missing ? 'MISSING' : 'VALID',
        dataSource: 'Demo',
        isDemoData: true,
        updatedAt: now,
      });
    }
  }
  // SOUTH: 12 valid months, 1,500 headcount, 3,600,000 hrs, 5 hosp + 1 fatality (m=8) -> rate 4.00 RED, fatality 1 RED, freq 1.67 RED
  for (let m = 1; m <= 12; m++) {
    const mm = String(m).padStart(2, '0');
    const ctrs = [
      { id: 'CTR-S01', hc: 800, hr: 160000, hosp: [2, 6, 11].includes(m) ? 1 : 0, fat: m === 8 ? 1 : 0 },
      { id: 'CTR-S02', hc: 700, hr: 140000, hosp: [4, 10].includes(m) ? 1 : 0, fat: 0 },
    ];
    for (const c of ctrs) {
      rows.push({
        id: `S-${mm}-${c.id}`,
        statYear: 2026,
        statMonth: m,
        periodLabel: `2026-${mm}`,
        regionId: 'SOUTH',
        siteId: 'SITE-SOUTH-FAB3',
        siteName: '台南 Fab-S3',
        contractorId: c.id,
        statisticalHeadcount: c.hc,
        totalWorkHours: c.hr,
        hospitalizedCaseCount: c.hosp,
        hospitalizedPersonCount: c.hosp,
        fatalityCaseCount: c.fat,
        fatalityPersonCount: c.fat,
        dataStatus: 'VALID',
        dataSource: 'Demo',
        isDemoData: true,
        updatedAt: now,
      });
    }
  }

  return {
    async listTargets() {
      return targets;
    },
    async listMetrics(filters) {
      return rows.filter((r) => {
        if (r.statYear !== filters.statYear) return false;
        if (filters.regionIds?.length && !filters.regionIds.includes(r.regionId)) return false;
        if (filters.siteId && filters.siteId !== 'ALL' && r.siteId !== filters.siteId) return false;
        if (filters.contractorId && r.contractorId !== filters.contractorId) return false;
        return true;
      });
    },
  };
}

function makeAuthCtx(
  roleCode: 'SUPER_ADMIN' | 'REGION_ADMIN' | 'SAFETY_OFFICER' | 'CONTRACTOR' | 'VIEWER',
  regions: RegionCode[],
  contractorId: string | null = null,
  isDemo = false
): AuthenticatedContext {
  const activeId = regions[0];
  return {
    session: {
      id: 'SES-1',
      tokenHash: 'hash',
      userId: 'U-1',
      activeRegionId: activeId,
      isDemo,
      expiresAt: '2099-01-01T00:00:00.000Z',
      revokedAt: null,
      createdAt: '2026-12-29T00:00:00.000Z',
      lastSeenAt: '2026-12-29T00:00:00.000Z',
      userAgent: 'vitest',
    },
    user: {
      id: 'U-1',
      username: 'tester',
      displayName: '測試人員',
      companyName: '測試公司',
      contractorId,
      roleCode,
      roleName: roleCode,
      primaryRegionId: activeId,
      primaryRegionName: activeId,
      primarySiteId: 'SITE-FAB-X1',
      primarySiteName: 'Site',
      assignedRegionIds: regions,
      status: 'ACTIVE',
      isDemo,
      mustChangePassword: false,
      lastLoginAt: null,
      createdAt: '2026-12-29T00:00:00.000Z',
      updatedAt: '2026-12-29T00:00:00.000Z',
    },
    authorizedRegions: regions.map((id) => ({
      id,
      code: id,
      name: id,
      siteId: `SITE-${id}`,
      siteName: `Site ${id}`,
      siteLocation: '',
      description: '',
      status: 'ACTIVE',
    })),
    activeRegion: {
      id: activeId,
      code: activeId,
      name: activeId,
      siteId: `SITE-${activeId}`,
      siteName: `Site ${activeId}`,
      siteLocation: '',
      description: '',
      status: 'ACTIVE',
    },
    permissions: [],
  };
}

describe('SafeSite Day 11 — ESG Construction Safety Performance & RBAC', () => {
  it('1. 綠／黃／紅／灰四種燈號門檻判定正確（80% 警戒線與 0 件死亡紅線）', () => {
    expect(evaluateRateTrafficLight(2.95, 3.7, 0.8)).toBe('GREEN');
    expect(evaluateRateTrafficLight(2.96, 3.7, 0.8)).toBe('YELLOW');
    expect(evaluateRateTrafficLight(3.69, 3.7, 0.8)).toBe('YELLOW');
    expect(evaluateRateTrafficLight(3.7, 3.7, 0.8)).toBe('RED');
    expect(evaluateRateTrafficLight(null, 3.7, 0.8)).toBe('GRAY');

    expect(evaluateRateTrafficLight(0.61, 0.77, 0.8)).toBe('GREEN');
    expect(evaluateRateTrafficLight(0.62, 0.77, 0.8)).toBe('YELLOW');
    expect(evaluateRateTrafficLight(0.77, 0.77, 0.8)).toBe('RED');

    expect(evaluateFatalityTrafficLight(0, true)).toBe('GREEN');
    expect(evaluateFatalityTrafficLight(1, true)).toBe('RED');
    expect(evaluateFatalityTrafficLight(0, false)).toBe('GRAY');
  });

  it('2. 跨區域與跨月份必須重新彙總原始分子與分母計算（絕不直接平均比率），且案件數與人數獨立計算', async () => {
    const store = createMemoryEsgStore();
    const superAdmin = makeAuthCtx('SUPER_ADMIN', ['NORTH', 'CENTRAL', 'SOUTH']);

    const res = await buildEsgOverview(store, {
      authCtx: superAdmin,
      year: 2026,
      period: 'YTD',
      regionId: 'ALL',
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    // Raw sums across NORTH + CENTRAL + SOUTH:
    // Headcount: 2500 + 1800 + 1500 = 5800
    // Work hours: 6,000,000 + 4,158,000 + 3,600,000 = 13,758,000
    // Cases/Persons: 3 + 3 + 6 = 12 (11 hosp + 1 fatality)
    expect(res.data.totals.statisticalHeadcount).toBe(5800);
    expect(res.data.totals.totalWorkHours).toBe(13_758_000);
    expect(res.data.totals.hospitalizedCaseCount).toBe(11);
    expect(res.data.totals.fatalityCaseCount).toBe(1);
    expect(res.data.totals.fatalityPersonCount).toBe(1);

    // Exact raw re-aggregated rates:
    // 千人率 = 12 / 5800 * 1000 = 2.07 (GREEN)
    // 重大職災頻率 = 12 / 13,758,000 * 1,000,000 = 0.87 (RED; NOT naive average (0.50+0.72+1.67)/3 = 0.96!)
    expect(res.data.totals.incidentRatePerThousand).toBe(2.07);
    expect(res.data.totals.majorInjuryFrequencyRate).toBe(0.87);
    expect(res.data.totals.incidentRateStatus).toBe('GREEN');
    expect(res.data.totals.fatalityStatus).toBe('RED');
    expect(res.data.totals.majorInjuryFreqStatus).toBe('RED');

    // Region comparison includes all 3 regions with distinct statuses (GREEN / YELLOW / RED)
    expect(res.data.regionComparison).toHaveLength(3);
    const north = res.data.regionComparison.find((r) => r.regionId === 'NORTH')!;
    const central = res.data.regionComparison.find((r) => r.regionId === 'CENTRAL')!;
    const south = res.data.regionComparison.find((r) => r.regionId === 'SOUTH')!;

    expect(north.overallStatus).toBe('GREEN');
    expect(central.majorInjuryFreqStatus).toBe('YELLOW');
    expect(south.overallStatus).toBe('RED');
    expect(south.incidentRatePerThousand).toBe(4.0);
    expect(south.fatalityCaseCount).toBe(1);
  });

  it('3. 分母為 0 或缺漏月份（中區 2026-12）應顯示「資料不足」與灰燈，不可顯示為 0', async () => {
    const store = createMemoryEsgStore();
    const centralOfficer = makeAuthCtx('SAFETY_OFFICER', ['CENTRAL'], null, true);

    const res = await buildEsgOverview(store, {
      authCtx: centralOfficer,
      year: 2026,
      period: '2026-12',
      regionId: 'CENTRAL',
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    for (const kpi of res.data.kpis) {
      expect(kpi.value).toBeNull();
      expect(kpi.displayValue).toBe('資料不足');
      expect(kpi.status).toBe('GRAY');
    }

    // Explicit direct unit check for denominator = 0
    const zeroAgg = aggregateEsgRows([], { rateTarget: 3.7, freqTarget: 0.77, warningRatio: 0.8 });
    expect(zeroAgg.incidentRatePerThousand).toBeNull();
    expect(zeroAgg.majorInjuryFrequencyRate).toBeNull();
    expect(zeroAgg.incidentRateStatus).toBe('GRAY');
    expect(zeroAgg.fatalityStatus).toBe('GRAY');
    expect(zeroAgg.majorInjuryFreqStatus).toBe('GRAY');
  });

  it('4. 年度目標（2026 / 2030）與公開永續報告書來源正確，且非國家法規標準', async () => {
    const store = createMemoryEsgStore();
    const northAuth = makeAuthCtx('SAFETY_OFFICER', ['NORTH']);
    const res = await buildEsgOverview(store, { authCtx: northAuth, year: 2026, period: 'YTD' });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const rateKpi = res.data.kpis.find((k) => k.code === 'INCIDENT_RATE_PER_1000')!;
    const fatKpi = res.data.kpis.find((k) => k.code === 'FATALITY_CASES')!;
    const freqKpi = res.data.kpis.find((k) => k.code === 'MAJOR_INJURY_FREQ_RATE')!;

    expect(rateKpi.target2026).toBe(3.7);
    expect(rateKpi.target2030).toBe(3.2);
    expect(fatKpi.target2026).toBe(0);
    expect(fatKpi.target2030).toBe(0);
    expect(freqKpi.target2026).toBe(0.77);
    expect(freqKpi.target2030).toBe(0.77);

    expect(res.data.sourceReference.url).toBe(
      'https://esg.tsmc.com/file/public/2025-TSMC-Sustainability-Report-c.pdf'
    );
    expect(res.data.sourceReference.page).toBe(171);
    expect(res.data.sourceReference.isRegulatoryStandard).toBe(false);
  });

  it('5. 後端權限強制隔離：區域帳號不可跨區查詢 (403)，承攬商僅見自身公司數據且不可查他商 (403)', async () => {
    const store = createMemoryEsgStore();
    const northAdmin = makeAuthCtx('REGION_ADMIN', ['NORTH']);

    const crossRegion = await buildEsgOverview(store, {
      authCtx: northAdmin,
      year: 2026,
      period: 'YTD',
      regionId: 'SOUTH',
    });
    expect(crossRegion.ok).toBe(false);
    if (!crossRegion.ok) expect(crossRegion.status).toBe(403);

    const ownRegion = await buildEsgOverview(store, {
      authCtx: northAdmin,
      year: 2026,
      period: 'YTD',
    });
    expect(ownRegion.ok).toBe(true);
    if (ownRegion.ok) {
      expect(ownRegion.data.regionComparison).toHaveLength(1);
      expect(ownRegion.data.regionComparison[0].regionId).toBe('NORTH');
    }

    const contractor = makeAuthCtx('CONTRACTOR', ['NORTH'], 'CTR-001');
    const ctrOwn = await buildEsgOverview(store, {
      authCtx: contractor,
      year: 2026,
      period: 'YTD',
    });
    expect(ctrOwn.ok).toBe(true);
    if (ctrOwn.ok) {
      // Only CTR-001's 1,100 headcount and 2 hospitalized cases (not all NORTH 2,500 / 3 cases)
      expect(ctrOwn.data.totals.statisticalHeadcount).toBe(1100);
      expect(ctrOwn.data.totals.hospitalizedCaseCount).toBe(2);
    }

    const ctrOther = await buildEsgOverview(store, {
      authCtx: contractor,
      year: 2026,
      period: 'YTD',
      contractorId: 'CTR-002',
    });
    expect(ctrOther.ok).toBe(false);
    if (!ctrOther.ok) expect(ctrOther.status).toBe(403);
  });
});

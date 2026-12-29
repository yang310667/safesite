import { storageRepository } from '@/repositories/storageRepository';
import type { RegionCode } from '@/types/auth';
import { getRegulationApiBaseUrl } from './regulationApiService';

export type TrafficLightStatus = 'GREEN' | 'YELLOW' | 'RED' | 'GRAY';
export type EsgMetricCode =
  | 'INCIDENT_RATE_PER_1000'
  | 'FATALITY_CASES'
  | 'MAJOR_INJURY_FREQ_RATE';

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
  monthlyTrends: MonthlyEsgTrendPoint[];
  regionComparison: RegionComparisonRow[];
  availableRegions: Array<{ id: RegionCode; name: string }>;
  availableSites: Array<{ id: string; name: string; regionId: RegionCode }>;
}

export const TRAFFIC_LIGHT_META: Record<
  TrafficLightStatus,
  { label: string; color: string; bgHex: string; textHex: string; dotHex: string }
> = {
  GREEN: {
    label: '符合年度目標',
    color: 'positive',
    bgHex: '#DCFCE7',
    textHex: '#15803D',
    dotHex: '#16A34A',
  },
  YELLOW: {
    label: '接近目標上限',
    color: 'warning',
    bgHex: '#FEF3C7',
    textHex: '#B45309',
    dotHex: '#D97706',
  },
  RED: {
    label: '達到或超標',
    color: 'negative',
    bgHex: '#FEE2E2',
    textHex: '#B91C1C',
    dotHex: '#DC2626',
  },
  GRAY: {
    label: '資料不足',
    color: 'grey-7',
    bgHex: '#E2E8F0',
    textHex: '#475569',
    dotHex: '#64748B',
  },
};

function getApiBase(): string {
  return getRegulationApiBaseUrl() || 'http://127.0.0.1:8787';
}

export const esgApiService = {
  async getOverview(params?: {
    year?: number;
    period?: string;
    regionId?: string;
    siteId?: string;
  }): Promise<EsgOverviewResponse> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const authSession = storageRepository.readAuthSession();
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (authSession?.token) {
        headers.Authorization = `Bearer ${authSession.token}`;
      }
      const qs = new URLSearchParams();
      if (params?.year) qs.set('year', String(params.year));
      if (params?.period) qs.set('period', params.period);
      if (params?.regionId) qs.set('regionId', params.regionId);
      if (params?.siteId && params.siteId !== 'ALL') qs.set('siteId', params.siteId);
      const suffix = qs.toString() ? `?${qs.toString()}` : '';

      const resp = await fetch(`${getApiBase()}/api/esg/overview${suffix}`, {
        headers,
        signal: controller.signal,
      });
      const data = (await resp.json()) as EsgOverviewResponse & { ok?: boolean; error?: string };
      if (!resp.ok) {
        throw new Error(data.error || `HTTP ${resp.status}`);
      }
      return data;
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error('ESG 工安績效資料載入逾時，請稍後再試。');
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  },
};

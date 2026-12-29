import type { D1DatabaseLike } from '../types';
import type { RegionCode } from './authRepository';

export type EsgMetricCode =
  | 'INCIDENT_RATE_PER_1000'
  | 'FATALITY_CASES'
  | 'MAJOR_INJURY_FREQ_RATE';

export interface EsgTargetRecord {
  id: string;
  targetYear: number;
  metricCode: EsgMetricCode;
  metricName: string;
  operator: '<' | '=';
  targetValue: number;
  unit: string;
  warningRatio: number | null;
  warningRuleNote: string;
  sourceTitle: string;
  sourceUrl: string;
  sourcePage: number;
  isRegulatoryStandard: boolean;
  updatedAt: string;
}

export interface EsgMetricRowRecord {
  id: string;
  statYear: number;
  statMonth: number;
  periodLabel: string;
  regionId: RegionCode;
  siteId: string;
  siteName: string;
  contractorId: string | null;
  statisticalHeadcount: number;
  totalWorkHours: number;
  hospitalizedCaseCount: number;
  hospitalizedPersonCount: number;
  fatalityCaseCount: number;
  fatalityPersonCount: number;
  dataStatus: 'VALID' | 'MISSING';
  dataSource: string;
  isDemoData: boolean;
  updatedAt: string;
}

export interface EsgDataStore {
  listTargets(): Promise<EsgTargetRecord[]>;
  listMetrics(filters: {
    statYear: number;
    regionIds?: RegionCode[];
    siteId?: string;
    contractorId?: string;
  }): Promise<EsgMetricRowRecord[]>;
}

interface RawTargetRow {
  id: string;
  target_year: number;
  metric_code: string;
  metric_name: string;
  operator: string;
  target_value: number;
  unit: string;
  warning_ratio: number | null;
  warning_rule_note: string;
  source_title: string;
  source_url: string;
  source_page: number;
  is_regulatory_standard: number;
  updated_at: string;
}

interface RawMetricRow {
  id: string;
  stat_year: number;
  stat_month: number;
  period_label: string;
  region_id: string;
  site_id: string;
  site_name: string;
  contractor_id: string | null;
  statistical_headcount: number;
  total_work_hours: number;
  hospitalized_case_count: number;
  hospitalized_person_count: number;
  fatality_case_count: number;
  fatality_person_count: number;
  data_status: string;
  data_source: string;
  is_demo_data: number;
  updated_at: string;
}

export class D1EsgRepository implements EsgDataStore {
  constructor(private readonly db: D1DatabaseLike) {}

  async listTargets(): Promise<EsgTargetRecord[]> {
    const res = await this.db
      .prepare('SELECT * FROM esg_performance_targets ORDER BY target_year ASC, metric_code ASC')
      .all<RawTargetRow>();
    return (res.results ?? []).map((r) => ({
      id: r.id,
      targetYear: r.target_year,
      metricCode: r.metric_code as EsgMetricCode,
      metricName: r.metric_name,
      operator: r.operator === '=' ? '=' : '<',
      targetValue: r.target_value,
      unit: r.unit,
      warningRatio: r.warning_ratio,
      warningRuleNote: r.warning_rule_note || '',
      sourceTitle: r.source_title,
      sourceUrl: r.source_url,
      sourcePage: r.source_page,
      isRegulatoryStandard: r.is_regulatory_standard === 1,
      updatedAt: r.updated_at,
    }));
  }

  async listMetrics(filters: {
    statYear: number;
    regionIds?: RegionCode[];
    siteId?: string;
    contractorId?: string;
  }): Promise<EsgMetricRowRecord[]> {
    const conds: string[] = ['stat_year = ?1'];
    const binds: (string | number)[] = [filters.statYear];
    let idx = 2;

    if (filters.regionIds && filters.regionIds.length > 0) {
      const ph = filters.regionIds.map(() => `?${idx++}`).join(', ');
      conds.push(`region_id IN (${ph})`);
      binds.push(...filters.regionIds);
    }
    if (filters.siteId && filters.siteId !== 'ALL') {
      conds.push(`site_id = ?${idx++}`);
      binds.push(filters.siteId);
    }
    if (filters.contractorId) {
      conds.push(`contractor_id = ?${idx++}`);
      binds.push(filters.contractorId);
    }

    const res = await this.db
      .prepare(
        `SELECT * FROM esg_safety_metrics WHERE ${conds.join(' AND ')} ORDER BY stat_month ASC, region_id ASC, contractor_id ASC`
      )
      .bind(...binds)
      .all<RawMetricRow>();

    return (res.results ?? []).map((r) => ({
      id: r.id,
      statYear: r.stat_year,
      statMonth: r.stat_month,
      periodLabel: r.period_label,
      regionId: r.region_id as RegionCode,
      siteId: r.site_id,
      siteName: r.site_name,
      contractorId: r.contractor_id,
      statisticalHeadcount: r.statistical_headcount,
      totalWorkHours: r.total_work_hours,
      hospitalizedCaseCount: r.hospitalized_case_count,
      hospitalizedPersonCount: r.hospitalized_person_count,
      fatalityCaseCount: r.fatality_case_count,
      fatalityPersonCount: r.fatality_person_count,
      dataStatus: r.data_status === 'MISSING' ? 'MISSING' : 'VALID',
      dataSource: r.data_source,
      isDemoData: r.is_demo_data === 1,
      updatedAt: r.updated_at,
    }));
  }
}

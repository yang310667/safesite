<template>
  <q-dialog :model-value="modelValue" maximized @update:model-value="$emit('update:modelValue', $event)">
    <q-card class="bg-grey-1">
      <q-card-section class="bg-white row items-center justify-between q-py-sm q-px-md" style="border-bottom: 1px solid #e2e8f0">
        <div class="row items-center q-gutter-sm">
          <q-icon name="insights" color="primary" size="22px" />
          <div>
            <div class="text-subtitle1 text-weight-bold text-grey-10">
              {{ activeKpi?.name ?? 'ESG 營建工地安全績效明細' }}
            </div>
            <div class="text-caption text-grey-6">
              {{ overview?.periodLabel }} · 區域：{{ regionDisplayName }} · 虛構示範模擬數據（非真實企業內部數據）
            </div>
          </div>
        </div>
        <div class="row items-center q-gutter-xs">
          <q-btn
            v-if="overview?.sourceReference?.url"
            outline
            dense
            size="sm"
            color="primary"
            icon="open_in_new"
            label="2025 永續報告書 p.171"
            :href="overview.sourceReference.url"
            target="_blank"
          />
          <q-btn flat round dense icon="close" @click="$emit('update:modelValue', false)" />
        </div>
      </q-card-section>

      <q-card-section v-if="overview && activeKpi" class="q-pa-md scroll" style="max-height: calc(100vh - 64px)">
        <div class="ss-detail-container q-gutter-md">
          <!-- KPI Selector Tabs -->
          <div class="ss-card q-px-md q-pt-xs">
            <q-tabs
              :model-value="activeKpi.code"
              dense
              align="left"
              active-color="primary"
              indicator-color="primary"
              @update:model-value="$emit('selectMetric', $event)"
            >
              <q-tab
                v-for="k in overview.kpis"
                :key="k.code"
                :name="k.code"
                :label="k.name"
              />
            </q-tabs>
          </div>

          <!-- Formula, Raw Numerator/Denominator & Official Targets -->
          <div class="row q-col-gutter-md">
            <div class="col-12 col-lg-5">
              <div class="ss-card q-pa-md full-height">
                <div class="row items-center justify-between q-mb-sm">
                  <span class="text-caption text-weight-bold text-grey-7">目前績效數值</span>
                  <span
                    class="ss-light-pill"
                    :style="{
                      backgroundColor: TRAFFIC_LIGHT_META[activeKpi.status].bgHex,
                      color: TRAFFIC_LIGHT_META[activeKpi.status].textHex,
                    }"
                  >
                    <span
                      class="ss-light-dot"
                      :style="{ backgroundColor: TRAFFIC_LIGHT_META[activeKpi.status].dotHex }"
                    />
                    {{ activeKpi.statusLabel }}
                  </span>
                </div>

                <div class="row items-baseline q-gutter-xs q-mb-sm">
                  <span class="text-h3 text-weight-bold text-grey-10 ss-mono">
                    {{ activeKpi.displayValue }}
                  </span>
                  <span v-if="activeKpi.value !== null" class="text-subtitle2 text-grey-7">
                    {{ activeKpi.unit }}
                  </span>
                </div>

                <div class="row q-col-gutter-sm text-caption q-mb-md">
                  <div class="col-6">
                    <div class="q-pa-sm rounded-borders bg-grey-1">
                      <div class="text-grey-6">2026 年度目標</div>
                      <div class="text-body2 text-weight-bold text-grey-9">{{ activeKpi.target2026Label }}</div>
                    </div>
                  </div>
                  <div class="col-6">
                    <div class="q-pa-sm rounded-borders bg-grey-1">
                      <div class="text-grey-6">2030 年度目標</div>
                      <div class="text-body2 text-weight-bold text-grey-9">{{ activeKpi.target2030Label }}</div>
                    </div>
                  </div>
                </div>

                <div class="text-caption text-grey-8 q-mb-xs">
                  <b>前期變化（對比 {{ activeKpi.previousPeriodLabel }}）：</b>{{ activeKpi.deltaDisplay }}
                </div>
                <div class="text-caption text-grey-8 q-mb-xs">
                  <b>預警規則說明：</b>{{ activeKpi.warningRuleNote }}
                </div>
                <div class="text-caption text-grey-6">
                  <b>參考來源：</b>{{ activeKpi.sourceTitle }}（公開 ESG 管理目標，非國家法規標準；未公布年度不自行推算）
                </div>
              </div>
            </div>

            <div class="col-12 col-lg-7">
              <div class="ss-card q-pa-md full-height">
                <div class="ss-section-title q-mb-xs">計算公式與原始統計數據</div>
                <div class="q-pa-sm rounded-borders bg-teal-1 text-teal-10 text-body2 text-weight-medium q-mb-sm">
                  {{ activeKpi.formula }}
                </div>
                <div class="text-caption text-grey-7 q-mb-md">{{ activeKpi.caliberNote }}</div>

                <div class="row q-col-gutter-sm">
                  <div class="col-6 col-sm-3">
                    <div class="ss-raw-box">
                      <div class="text-caption text-grey-6">住院案件 / 人數</div>
                      <div class="text-subtitle1 text-weight-bold ss-mono text-grey-9">
                        {{ activeKpi.rawSummary.hospitalizedCaseCount }} 件 / {{ activeKpi.rawSummary.hospitalizedPersonCount }} 人
                      </div>
                    </div>
                  </div>
                  <div class="col-6 col-sm-3">
                    <div class="ss-raw-box">
                      <div class="text-caption text-grey-6">死亡事故 / 人數</div>
                      <div
                        class="text-subtitle1 text-weight-bold ss-mono"
                        :class="activeKpi.rawSummary.fatalityCaseCount > 0 ? 'text-negative' : 'text-positive'"
                      >
                        {{ activeKpi.rawSummary.fatalityCaseCount }} 件 / {{ activeKpi.rawSummary.fatalityPersonCount }} 人
                      </div>
                    </div>
                  </div>
                  <div class="col-6 col-sm-3">
                    <div class="ss-raw-box">
                      <div class="text-caption text-grey-6">統計施工人數</div>
                      <div class="text-subtitle1 text-weight-bold ss-mono text-grey-9">
                        {{ totalHeadcountDisplay }}
                      </div>
                    </div>
                  </div>
                  <div class="col-6 col-sm-3">
                    <div class="ss-raw-box">
                      <div class="text-caption text-grey-6">累計工作總工時</div>
                      <div class="text-subtitle1 text-weight-bold ss-mono text-grey-9">
                        {{ totalHoursDisplay }}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- 4 Complete Analytical Charts -->
          <div class="row q-col-gutter-md">
            <div class="col-12 col-lg-6">
              <div class="ss-card q-pa-md">
                <div class="ss-section-title">1. 事件及事故發生千人率月度趨勢圖</div>
                <div class="text-caption text-grey-6 q-mb-xs">
                  公式：(住院＋死亡案件數 ÷ 統計人數) × 1,000 ｜ 紅線為 2026 目標 3.7、橘線為 80% 示範預警 2.96
                </div>
                <EChartBox :option="rateTrendOption" height="240px" />
              </div>
            </div>

            <div class="col-12 col-lg-6">
              <div class="ss-card q-pa-md">
                <div class="ss-section-title">2. 重大職災發生頻率月度趨勢圖</div>
                <div class="text-caption text-grey-6 q-mb-xs">
                  公式：(住院＋死亡災害人數 ÷ 累計總工時) × 1,000,000 ｜ 紅線為 2026 目標 0.77、橘線為 80% 示範預警 0.616
                </div>
                <EChartBox :option="freqTrendOption" height="240px" />
              </div>
            </div>

            <div class="col-12 col-lg-6">
              <div class="ss-card q-pa-md">
                <div class="ss-section-title">3. 住院事件與職災死亡事故月度統計圖</div>
                <div class="text-caption text-grey-6 q-mb-xs">
                  事故件數與災害人數獨立紀錄，不含一般巡檢缺失
                </div>
                <EChartBox :option="incidentBarOption" height="240px" />
              </div>
            </div>

            <div class="col-12 col-lg-6">
              <div class="ss-card q-pa-md">
                <div class="ss-section-title">4. 授權區域安全績效比較圖</div>
                <div class="text-caption text-grey-6 q-mb-xs">
                  依後端權限範圍呈現各區重新彙總計算後之千人率與重大職災頻率
                </div>
                <EChartBox :option="regionCompOption" height="240px" />
              </div>
            </div>
          </div>

          <!-- Monthly Raw Statistical Data Table -->
          <div class="ss-card q-pa-md">
            <div class="ss-section-title q-mb-xs">2026 年月度原始統計明細（分母為 0 顯示資料不足）</div>
            <q-table
              flat
              bordered
              dense
              class="ss-table-clean"
              row-key="periodLabel"
              :rows="overview.monthlyTrends"
              :columns="monthlyColumns"
              :pagination="{ rowsPerPage: 12 }"
              hide-bottom
            >
              <template #body-cell-statisticalHeadcount="cellProps">
                <q-td :props="cellProps" class="text-right ss-mono">
                  {{ cellProps.row.statisticalHeadcount > 0 ? cellProps.row.statisticalHeadcount.toLocaleString() : '資料不足' }}
                </q-td>
              </template>
              <template #body-cell-totalWorkHours="cellProps">
                <q-td :props="cellProps" class="text-right ss-mono">
                  {{ cellProps.row.totalWorkHours > 0 ? cellProps.row.totalWorkHours.toLocaleString() : '資料不足' }}
                </q-td>
              </template>
              <template #body-cell-incidentRatePerThousand="cellProps">
                <q-td :props="cellProps" class="text-right ss-mono text-weight-bold">
                  {{ cellProps.row.incidentRatePerThousand !== null ? cellProps.row.incidentRatePerThousand.toFixed(2) : '資料不足' }}
                </q-td>
              </template>
              <template #body-cell-majorInjuryFrequencyRate="cellProps">
                <q-td :props="cellProps" class="text-right ss-mono text-weight-bold">
                  {{ cellProps.row.majorInjuryFrequencyRate !== null ? cellProps.row.majorInjuryFrequencyRate.toFixed(2) : '資料不足' }}
                </q-td>
              </template>
            </q-table>
          </div>

          <div class="text-caption text-grey-6 q-pb-md">
            {{ overview.disclaimer }} ｜ {{ overview.warningThresholdDisclaimer }}
          </div>
        </div>
      </q-card-section>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { QTableColumn } from 'quasar';
import type { EChartsOption } from 'echarts';
import EChartBox from '@/components/charts/EChartBox.vue';
import {
  TRAFFIC_LIGHT_META,
  type EsgMetricCode,
  type EsgOverviewResponse,
  type MonthlyEsgTrendPoint,
} from '@/services/esgApiService';

const props = defineProps<{
  modelValue: boolean;
  overview: EsgOverviewResponse | null;
  metricCode: EsgMetricCode;
}>();

defineEmits<{
  (e: 'update:modelValue', v: boolean): void;
  (e: 'selectMetric', code: EsgMetricCode): void;
}>();

const activeKpi = computed(
  () => props.overview?.kpis.find((k) => k.code === props.metricCode) ?? props.overview?.kpis[0] ?? null
);

const regionDisplayName = computed(() => {
  if (!props.overview) return '';
  if (props.overview.regionFilter === 'ALL') return '全區彙總（北／中／南）';
  return (
    props.overview.availableRegions.find((r) => r.id === props.overview?.regionFilter)?.name ??
    props.overview.regionFilter
  );
});

const totalHeadcountDisplay = computed(() => {
  const k = props.overview?.kpis.find((x) => x.code === 'INCIDENT_RATE_PER_1000');
  const v = k?.rawSummary.denominatorValue ?? 0;
  return v > 0 ? `${v.toLocaleString()} 人` : '資料不足';
});

const totalHoursDisplay = computed(() => {
  const k = props.overview?.kpis.find((x) => x.code === 'MAJOR_INJURY_FREQ_RATE');
  const v = k?.rawSummary.denominatorValue ?? 0;
  return v > 0 ? `${v.toLocaleString()} hr` : '資料不足';
});

const rateTrendOption = computed<EChartsOption>(() => {
  const trends = props.overview?.monthlyTrends ?? [];
  return {
    tooltip: { trigger: 'axis' },
    grid: { top: 24, left: 42, right: 24, bottom: 28 },
    xAxis: { type: 'category', data: trends.map((m) => m.periodLabel.slice(5)) },
    yAxis: { type: 'value', name: '‰' },
    series: [
      {
        name: '事件及事故千人率',
        type: 'line',
        smooth: true,
        connectNulls: false,
        data: trends.map((m) => m.incidentRatePerThousand),
        itemStyle: { color: '#0F766E' },
        markLine: {
          silent: true,
          symbol: 'none',
          data: [
            { yAxis: 3.7, name: '2026目標', lineStyle: { color: '#DC2626', type: 'dashed' }, label: { formatter: '目標 3.7' } },
            { yAxis: 2.96, name: '80%預警', lineStyle: { color: '#D97706', type: 'dotted' }, label: { formatter: '80% 預警' } },
          ],
        },
      },
    ],
  };
});

const freqTrendOption = computed<EChartsOption>(() => {
  const trends = props.overview?.monthlyTrends ?? [];
  return {
    tooltip: { trigger: 'axis' },
    grid: { top: 24, left: 44, right: 24, bottom: 28 },
    xAxis: { type: 'category', data: trends.map((m) => m.periodLabel.slice(5)) },
    yAxis: { type: 'value', name: '次/百萬工時' },
    series: [
      {
        name: '重大職災發生頻率',
        type: 'line',
        smooth: true,
        connectNulls: false,
        data: trends.map((m) => m.majorInjuryFrequencyRate),
        itemStyle: { color: '#2563EB' },
        markLine: {
          silent: true,
          symbol: 'none',
          data: [
            { yAxis: 0.77, name: '2026目標', lineStyle: { color: '#DC2626', type: 'dashed' }, label: { formatter: '目標 0.77' } },
            { yAxis: 0.616, name: '80%預警', lineStyle: { color: '#D97706', type: 'dotted' }, label: { formatter: '80% 預警' } },
          ],
        },
      },
    ],
  };
});

const incidentBarOption = computed<EChartsOption>(() => {
  const trends = props.overview?.monthlyTrends ?? [];
  return {
    tooltip: { trigger: 'axis' },
    legend: { bottom: 0, textStyle: { fontSize: 11 } },
    grid: { top: 18, left: 36, right: 16, bottom: 32 },
    xAxis: { type: 'category', data: trends.map((m) => m.periodLabel.slice(5)) },
    yAxis: { type: 'value', minInterval: 1 },
    series: [
      {
        name: '住院事件（件）',
        type: 'bar',
        stack: 'cases',
        barMaxWidth: 20,
        data: trends.map((m) => m.hospitalizedCaseCount),
        itemStyle: { color: '#D97706' },
      },
      {
        name: '死亡事故（件）',
        type: 'bar',
        stack: 'cases',
        barMaxWidth: 20,
        data: trends.map((m) => m.fatalityCaseCount),
        itemStyle: { color: '#DC2626' },
      },
    ],
  };
});

const regionCompOption = computed<EChartsOption>(() => {
  const rows = props.overview?.regionComparison ?? [];
  return {
    tooltip: { trigger: 'axis' },
    legend: { bottom: 0, textStyle: { fontSize: 11 } },
    grid: { top: 18, left: 42, right: 20, bottom: 32 },
    xAxis: { type: 'category', data: rows.map((r) => r.regionName) },
    yAxis: { type: 'value' },
    series: [
      {
        name: '事件及事故千人率 (‰)',
        type: 'bar',
        barMaxWidth: 28,
        data: rows.map((r) => r.incidentRatePerThousand ?? 0),
        itemStyle: { color: '#0F766E' },
      },
      {
        name: '重大職災發生頻率',
        type: 'bar',
        barMaxWidth: 28,
        data: rows.map((r) => r.majorInjuryFrequencyRate ?? 0),
        itemStyle: { color: '#2563EB' },
      },
    ],
  };
});

const monthlyColumns: QTableColumn<MonthlyEsgTrendPoint>[] = [
  { name: 'periodLabel', label: '統計月份', field: 'periodLabel', align: 'left' },
  { name: 'statisticalHeadcount', label: '統計人數', field: 'statisticalHeadcount', align: 'right' },
  { name: 'totalWorkHours', label: '累計工時 (hr)', field: 'totalWorkHours', align: 'right' },
  { name: 'hospitalizedCaseCount', label: '住院案件', field: 'hospitalizedCaseCount', align: 'right' },
  { name: 'hospitalizedPersonCount', label: '住院人數', field: 'hospitalizedPersonCount', align: 'right' },
  { name: 'fatalityCaseCount', label: '死亡事故', field: 'fatalityCaseCount', align: 'right' },
  { name: 'fatalityPersonCount', label: '死亡人數', field: 'fatalityPersonCount', align: 'right' },
  { name: 'incidentRatePerThousand', label: '千人率 (‰)', field: 'incidentRatePerThousand', align: 'right' },
  { name: 'majorInjuryFrequencyRate', label: '重大職災頻率', field: 'majorInjuryFrequencyRate', align: 'right' },
];
</script>

<style scoped>
.ss-detail-container {
  max-width: 1440px;
  margin: 0 auto;
}
.ss-raw-box {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  padding: 10px 12px;
  height: 100%;
}
.ss-light-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 700;
  padding: 3px 10px;
  border-radius: 999px;
}
.ss-light-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}
</style>

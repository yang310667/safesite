<template>
  <div class="ss-page ss-dashboard-page">
    <!-- =================================================================== -->
    <!-- SECTION 1: ESG 營建工地安全績效（最高視覺優先級，首屏免捲動即可掌握）   -->
    <!-- =================================================================== -->
    <section class="q-mb-md">
      <div class="row items-center justify-between q-col-gutter-sm q-mb-sm">
        <div class="col-12 col-md">
          <div class="row items-center q-gutter-xs">
            <h1 class="ss-dash-title q-ma-none">營建工地安全績效</h1>
            <q-badge outline color="amber-10" label="虛構模擬示範數據" />
            <q-badge outline color="primary" :label="esgRegionBadgeLabel" />
          </div>
          <div class="text-caption text-grey-7 q-mt-xs">
            參考公開 ESG 管理目標（
            <a
              href="https://esg.tsmc.com/file/public/2025-TSMC-Sustainability-Report-c.pdf"
              target="_blank"
              rel="noopener noreferrer"
              class="text-primary text-weight-medium"
            >2025 永續報告書第 171 頁</a>
            ，非國家法規標準；黃燈 80% 為 SafeSite 自訂示範預警門檻）
          </div>
        </div>

        <div class="col-12 col-md-auto row items-center q-gutter-xs">
          <q-select
            v-if="esgOverview && esgOverview.availableRegions.length > 1"
            v-model="selectedEsgRegion"
            :options="esgRegionOptions"
            emit-value
            map-options
            outlined
            dense
            bg-color="white"
            style="min-width: 122px"
            aria-label="篩選 ESG 區域"
            @update:model-value="loadEsgOverview"
          />
          <q-select
            v-model="selectedPeriod"
            :options="periodOptions"
            emit-value
            map-options
            outlined
            dense
            bg-color="white"
            style="min-width: 148px"
            aria-label="選擇統計期間"
            @update:model-value="loadEsgOverview"
          />
          <q-btn
            outline
            dense
            color="grey-8"
            icon="bar_chart"
            label="歷史報表"
            class="q-px-sm"
            to="/reports"
          />
        </div>
      </div>

      <div v-if="esgLoading && !esgOverview" class="ss-card q-pa-lg text-center">
        <q-spinner color="primary" size="28px" />
        <div class="text-caption text-grey-7 q-mt-xs">正在自 Cloudflare D1 彙總計算 ESG 安全績效...</div>
      </div>

      <q-banner v-else-if="esgError" dense rounded class="bg-red-1 text-negative q-mb-sm">
        {{ esgError }}
      </q-banner>

      <!-- 3 Large Side-by-Side Core ESG KPI Cards -->
      <div v-else-if="esgOverview" class="row q-col-gutter-md">
        <div
          v-for="kpi in esgOverview.kpis"
          :key="kpi.code"
          class="col-12 col-md-4"
        >
          <div
            class="ss-card ss-esg-card q-pa-md full-height cursor-pointer column justify-between"
            :class="`ss-esg-card--${kpi.status.toLowerCase()}`"
            @click="openKpiDetail(kpi.code)"
          >
            <div class="ss-esg-card-body">
              <!-- Card Header: Full Metric Title (NO truncation) + Traffic Light Status Pill -->
              <div class="ss-esg-head q-mb-sm">
                <div class="text-body2 text-weight-bold text-grey-10 ss-esg-name">
                  {{ kpi.name }}
                </div>
                <span
                  class="ss-light-pill"
                  :style="{
                    backgroundColor: TRAFFIC_LIGHT_META[kpi.status].bgHex,
                    color: TRAFFIC_LIGHT_META[kpi.status].textHex,
                  }"
                >
                  <span
                    class="ss-light-dot"
                    :style="{ backgroundColor: TRAFFIC_LIGHT_META[kpi.status].dotHex }"
                  />
                  {{ kpi.statusLabel }}
                </span>
              </div>

              <!-- Primary Metric Value + Target & Delta -->
              <div class="ss-esg-main-row q-mb-xs">
                <div class="row items-baseline q-gutter-xs no-wrap">
                  <span
                    class="ss-esg-value ss-mono"
                    :style="{ color: TRAFFIC_LIGHT_META[kpi.status].textHex }"
                  >
                    {{ kpi.displayValue }}
                  </span>
                  <span v-if="kpi.value !== null" class="text-caption text-weight-medium text-grey-7">
                    {{ kpi.unit }}
                  </span>
                </div>
                <div class="ss-esg-targets">
                  <div class="text-caption text-weight-bold text-grey-9">{{ kpi.target2026Label }}</div>
                  <div class="text-caption text-grey-6" style="font-size: 11px">{{ kpi.target2030Label }}</div>
                </div>
              </div>

              <!-- Inline Compact Sparkline -->
              <div class="q-my-xs ss-spark-wrap">
                <EChartBox :option="buildSparklineOption(kpi)" height="52px" />
              </div>
            </div>

            <!-- Card Footer: Delta + Period + Drill-down Hint -->
            <div class="ss-esg-footer text-caption text-grey-7 q-pt-xs">
              <span>對比 {{ kpi.previousPeriodLabel }}：<b>{{ kpi.deltaDisplay }}</b></span>
              <span class="text-primary text-weight-medium row items-center no-wrap">
                {{ kpi.periodLabel }} <q-icon name="chevron_right" size="15px" />
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- =================================================================== -->
    <!-- SECTION 2: 今日工地安全概況（事前預防 Leading Indicators · 精簡 5 項）  -->
    <!-- =================================================================== -->
    <section class="q-mb-md">
      <div class="row items-center justify-between q-mb-xs">
        <div class="row items-center q-gutter-xs">
          <div class="ss-section-title">今日工地安全概況</div>
          <span class="text-caption text-grey-6">事前預防領先指標 · {{ auth.activeZoneId === 'ALL' ? '全工區' : store.getZoneName(auth.activeZoneId) }}</span>
        </div>
        <div class="row items-center q-gutter-xs">
          <q-btn flat dense size="sm" color="primary" label="三級安全人力" to="/three-tier-safety" />
          <q-btn flat dense size="sm" color="primary" label="風險矩陣" to="/risk-assessment" />
        </div>
      </div>

      <div class="ss-leading-grid">
        <div
          v-for="item in leadingKpis"
          :key="item.key"
          class="ss-card ss-leading-card q-pa-sm q-px-md cursor-pointer"
          :class="{ 'ss-leading-card--alert': item.isAlert }"
          @click="router.push({ path: item.route, query: item.query })"
        >
          <div class="row items-center justify-between no-wrap q-mb-xs">
            <span class="text-caption text-weight-medium text-grey-7">{{ item.label }}</span>
            <q-icon :name="item.icon" size="17px" :color="item.iconColor" />
          </div>
          <div class="row items-baseline justify-between no-wrap">
            <span class="text-h6 text-weight-bold ss-mono" :style="{ color: item.valueColor }">
              {{ item.value }}
            </span>
            <q-icon name="arrow_forward" size="14px" color="grey-5" />
          </div>
        </div>
      </div>
    </section>

    <!-- =================================================================== -->
    <!-- SECTION 3: AI 工安法規快速問答（沿用既有知識庫與 RAG 問答頁）          -->
    <!-- =================================================================== -->
    <section class="ss-card q-pa-md q-mb-md">
      <div class="row items-center q-col-gutter-sm">
        <div class="col-12 col-md-auto row items-center q-gutter-xs">
          <q-icon name="gavel" color="primary" size="20px" />
          <span class="ss-section-title">AI 工安法規快速問答</span>
        </div>
        <div class="col-12 col-sm">
          <q-input
            v-model="quickRegQuery"
            outlined
            dense
            bg-color="grey-1"
            placeholder="輸入台灣工安法規問題或現場情境（例：施工架工作臺最小寬度、3公尺高無護欄但穿安全帶）"
            @keyup.enter="goRegulationSearch(quickRegQuery)"
          />
        </div>
        <div class="col-auto row items-center q-gutter-xs">
          <q-btn
            unelevated
            dense
            color="primary"
            icon="search"
            label="查詢法規"
            class="q-px-md"
            @click="goRegulationSearch(quickRegQuery)"
          />
          <q-btn
            outline
            dense
            color="amber-10"
            icon="new_releases"
            label="2027 新制"
            class="q-px-sm"
            to="/regulations?tab=reforms"
          />
        </div>
      </div>

      <div class="row items-center q-gutter-xs q-mt-sm">
        <span class="text-caption text-grey-6 q-mr-xs">常用快捷：</span>
        <q-chip
          v-for="tag in quickRegTags"
          :key="tag.label"
          clickable
          dense
          outline
          size="sm"
          color="primary"
          :label="tag.label"
          @click="goRegulationSearch(tag.query)"
        />
      </div>
    </section>

    <!-- =================================================================== -->
    <!-- SECTION 4: 安全績效趨勢與區域比較（代表性趨勢圖 ＋ 區域績效比較表）     -->
    <!-- =================================================================== -->
    <section class="row q-col-gutter-md">
      <!-- Left: Representative Monthly Trend Chart (Remaining 3 charts inside Detail Dialog) -->
      <div class="col-12 col-lg-6 ss-min-w-0">
        <div class="ss-card ss-section-card q-pa-md full-height column justify-between">
          <div class="ss-min-w-0">
            <div class="row items-center justify-between q-col-gutter-xs q-mb-xs">
              <div class="ss-section-title">2026 年安全績效月度趨勢</div>
              <q-btn-toggle
                v-model="trendChartMetric"
                dense
                no-caps
                unelevated
                size="xs"
                toggle-color="primary"
                color="grey-2"
                text-color="grey-8"
                :options="[
                  { label: '事件及事故千人率', value: 'INCIDENT_RATE_PER_1000' },
                  { label: '重大職災發生頻率', value: 'MAJOR_INJURY_FREQ_RATE' },
                ]"
              />
            </div>
            <div class="text-caption text-grey-6 q-mb-sm">
              {{
                trendChartMetric === 'INCIDENT_RATE_PER_1000'
                  ? '口徑：(住院＋死亡案件數 ÷ 統計施工人數) × 1,000 ｜ 虛線為 2026 目標 3.7'
                  : '口徑：(住院＋死亡災害人數 ÷ 累計工作總工時) × 1,000,000 ｜ 虛線為 2026 目標 0.77'
              }}
            </div>
            <div class="ss-spark-wrap">
              <EChartBox v-if="esgOverview" :option="mainTrendChartOption" height="250px" />
            </div>
          </div>

          <div class="row items-center justify-between q-pt-sm q-gutter-xs text-caption text-grey-6" style="border-top: 1px solid #e2e8f0">
            <span>資料不足之月份留空不補 0，避免誤判達標</span>
            <q-btn
              flat
              dense
              size="sm"
              color="primary"
              icon-right="open_in_full"
              label="完整 4 項趨勢與明細"
              @click="openKpiDetail(trendChartMetric)"
            />
          </div>
        </div>
      </div>

      <!-- Right: Regional Safety Performance Comparison Table -->
      <div class="col-12 col-lg-6 ss-min-w-0">
        <div class="ss-card ss-section-card q-pa-md full-height column justify-between">
          <div class="ss-min-w-0">
            <div class="row items-center justify-between q-mb-xs">
              <div class="ss-section-title">區域安全績效比較</div>
              <span class="text-caption text-grey-6">
                {{ esgOverview?.availableRegions.length === 3 ? '平台管理員：全區三地比較' : '依登入權限僅顯示授權區域' }}
              </span>
            </div>
            <div class="text-caption text-grey-6 q-mb-sm">
              跨區域與跨月份皆重新彙總原始分子與分母計算（絕不直接平均比率）
            </div>

            <div class="ss-table-scroll">
              <q-table
                flat
                bordered
                dense
                class="ss-table-clean"
                row-key="regionId"
                :rows="esgOverview?.regionComparison ?? []"
                :columns="regionCompColumns"
                hide-bottom
                wrap-cells
              >
              <template #body-cell-regionName="props">
                <q-td :props="props">
                  <div class="text-weight-bold text-grey-9">{{ props.row.regionName }}</div>
                  <div class="text-caption text-grey-6 ellipsis" style="max-width: 140px">
                    {{ props.row.siteName }}
                  </div>
                </q-td>
              </template>

              <template #body-cell-statisticalHeadcount="props">
                <q-td :props="props" class="text-right ss-mono">
                  {{ props.row.statisticalHeadcount > 0 ? props.row.statisticalHeadcount.toLocaleString() : '資料不足' }}
                </q-td>
              </template>

              <template #body-cell-totalWorkHours="props">
                <q-td :props="props" class="text-right ss-mono">
                  {{ props.row.totalWorkHours > 0 ? `${(props.row.totalWorkHours / 10000).toFixed(1)} 萬` : '資料不足' }}
                </q-td>
              </template>

              <template #body-cell-incidentRatePerThousand="props">
                <q-td :props="props" class="text-right ss-mono text-weight-bold">
                  <span :style="{ color: TRAFFIC_LIGHT_META[props.row.incidentRateStatus as TrafficLightStatus].textHex }">
                    {{ props.row.incidentRatePerThousand !== null ? props.row.incidentRatePerThousand.toFixed(2) : '資料不足' }}
                  </span>
                </q-td>
              </template>

              <template #body-cell-fatalityCaseCount="props">
                <q-td :props="props" class="text-right ss-mono text-weight-bold">
                  <span :style="{ color: TRAFFIC_LIGHT_META[props.row.fatalityStatus as TrafficLightStatus].textHex }">
                    {{ props.row.totalWorkHours > 0 || props.row.statisticalHeadcount > 0 ? `${props.row.fatalityCaseCount} 件` : '資料不足' }}
                  </span>
                </q-td>
              </template>

              <template #body-cell-majorInjuryFrequencyRate="props">
                <q-td :props="props" class="text-right ss-mono text-weight-bold">
                  <span :style="{ color: TRAFFIC_LIGHT_META[props.row.majorInjuryFreqStatus as TrafficLightStatus].textHex }">
                    {{ props.row.majorInjuryFrequencyRate !== null ? props.row.majorInjuryFrequencyRate.toFixed(2) : '資料不足' }}
                  </span>
                </q-td>
              </template>

              <template #body-cell-overallStatus="props">
                <q-td :props="props" class="text-center">
                  <span
                    class="ss-light-pill"
                    :style="{
                      backgroundColor: TRAFFIC_LIGHT_META[props.row.overallStatus as TrafficLightStatus].bgHex,
                      color: TRAFFIC_LIGHT_META[props.row.overallStatus as TrafficLightStatus].textHex,
                    }"
                  >
                    <span
                      class="ss-light-dot"
                      :style="{ backgroundColor: TRAFFIC_LIGHT_META[props.row.overallStatus as TrafficLightStatus].dotHex }"
                    />
                    {{ props.row.overallStatusLabel }}
                  </span>
                </q-td>
              </template>
              </q-table>
            </div>
          </div>

          <!-- Concise Quick Links to Operational Modules -->
          <div class="row items-center justify-between q-pt-sm q-gutter-xs" style="border-top: 1px solid #e2e8f0">
            <span class="text-caption text-grey-6">
              今日異常待辦：<b>{{ metrics.actionCenterItems.value.length }} 項</b>
            </span>
            <div class="row items-center q-gutter-xs">
              <q-btn flat dense size="sm" color="primary" label="承攬商管理" to="/contractors" />
              <q-btn flat dense size="sm" color="primary" label="作業許可" to="/permits" />
              <q-btn flat dense size="sm" color="primary" label="缺失改善" to="/defects" />
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- ESG KPI Detail Drill-down Modal -->
    <EsgKpiDetailDialog
      v-model="detailOpen"
      :overview="esgOverview"
      :metric-code="detailMetricCode"
      @select-metric="detailMetricCode = $event"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import type { QTableColumn } from 'quasar';
import type { EChartsOption } from 'echarts';
import { useAuthStore } from '@/stores/authStore';
import { usePlatformStore } from '@/stores/platformStore';
import { useDashboardMetrics } from '@/composables/useDashboardMetrics';
import {
  esgApiService,
  TRAFFIC_LIGHT_META,
  type EsgKpiCardDto,
  type EsgMetricCode,
  type EsgOverviewResponse,
  type RegionComparisonRow,
  type TrafficLightStatus,
} from '@/services/esgApiService';
import EChartBox from '@/components/charts/EChartBox.vue';
import EsgKpiDetailDialog from '@/components/esg/EsgKpiDetailDialog.vue';

const router = useRouter();
const auth = useAuthStore();
const store = usePlatformStore();
const metrics = useDashboardMetrics();

const esgLoading = ref(false);
const esgError = ref<string | null>(null);
const esgOverview = ref<EsgOverviewResponse | null>(null);
const selectedPeriod = ref<string>('YTD');
const selectedEsgRegion = ref<string>(auth.isSuperAdmin ? 'ALL' : auth.activeRegion.id);
const trendChartMetric = ref<'INCIDENT_RATE_PER_1000' | 'MAJOR_INJURY_FREQ_RATE'>(
  'INCIDENT_RATE_PER_1000'
);

const detailOpen = ref(false);
const detailMetricCode = ref<EsgMetricCode>('INCIDENT_RATE_PER_1000');

const quickRegQuery = ref('');
const quickRegTags = [
  { label: '施工架安全規定', query: '施工架工作臺寬度與踏板間距規定？' },
  { label: '高處作業防墜措施', query: '高處作業有哪些墜落防護措施？' },
  { label: '吊掛作業安全規定', query: '吊掛作業安全規定與管制區域要求？' },
  { label: '局限空間作業', query: '局限空間作業前有哪些通風與氣體偵測規定？' },
  { label: '開口防護規定', query: '護欄與開口防護高度及堆料距離規定？' },
];

const periodOptions = [
  { label: '2026 全年累計 (YTD)', value: 'YTD' },
  ...Array.from({ length: 12 }, (_, i) => {
    const mm = String(i + 1).padStart(2, '0');
    return { label: `2026-${mm} 單月`, value: `2026-${mm}` };
  }),
];

const esgRegionOptions = computed(() => {
  const list = esgOverview.value?.availableRegions ?? [];
  if (list.length > 1) {
    return [
      { label: '全區彙總', value: 'ALL' },
      ...list.map((r) => ({ label: r.name, value: r.id })),
    ];
  }
  return list.map((r) => ({ label: r.name, value: r.id }));
});

const esgRegionBadgeLabel = computed(() => {
  if (!esgOverview.value) return auth.activeRegion.name;
  if (esgOverview.value.regionFilter === 'ALL') return '全區彙總（北／中／南）';
  return (
    esgOverview.value.availableRegions.find((r) => r.id === esgOverview.value?.regionFilter)?.name ??
    auth.activeRegion.name
  );
});

const leadingKpis = computed(() => {
  const k = metrics.kpis.value;
  return [
    {
      key: 'onsite',
      label: '即時在場人數',
      value: `${k.onSiteWorkerCount} 人`,
      icon: 'groups',
      iconColor: 'primary',
      valueColor: '#0F172A',
      isAlert: false,
      route: '/workers',
      query: { onSite: '1' },
    },
    {
      key: 'todayPtw',
      label: '今日高風險作業件數',
      value: `${k.todayPermitsCount} 件`,
      icon: 'assignment_turned_in',
      iconColor: k.pendingPermitsCount > 0 ? 'warning' : 'primary',
      valueColor: '#0F172A',
      isAlert: false,
      route: '/permits',
      query: { today: '1' },
    },
    {
      key: 'openDefects',
      label: '待改善缺失件數',
      value: `${k.openDefectsCount} 件`,
      icon: 'fact_check',
      iconColor: k.openDefectsCount > 0 ? 'warning' : 'positive',
      valueColor: k.openDefectsCount > 0 ? '#B45309' : '#15803D',
      isAlert: false,
      route: '/defects',
      query: { open: '1' },
    },
    {
      key: 'overdueDefects',
      label: '逾期未改善件數',
      value: `${k.overdueDefectsCount} 件`,
      icon: 'report_problem',
      iconColor: k.overdueDefectsCount > 0 ? 'negative' : 'positive',
      valueColor: k.overdueDefectsCount > 0 ? '#DC2626' : '#15803D',
      isAlert: k.overdueDefectsCount > 0,
      route: '/defects',
      query: { overdue: '1' },
    },
    {
      key: 'completionRate',
      label: '缺失改善完成率',
      value: `${k.defectCompletionRate}%`,
      icon: 'verified',
      iconColor: 'positive',
      valueColor: '#15803D',
      isAlert: false,
      route: '/reports',
      query: undefined,
    },
  ];
});

const regionCompColumns: QTableColumn<RegionComparisonRow>[] = [
  { name: 'regionName', label: '區域 / 工地', field: 'regionName', align: 'left' },
  { name: 'statisticalHeadcount', label: '施工人數', field: 'statisticalHeadcount', align: 'right' },
  { name: 'totalWorkHours', label: '累計工時', field: 'totalWorkHours', align: 'right' },
  { name: 'incidentRatePerThousand', label: '千人率', field: 'incidentRatePerThousand', align: 'right' },
  { name: 'fatalityCaseCount', label: '死亡', field: 'fatalityCaseCount', align: 'right' },
  { name: 'majorInjuryFrequencyRate', label: '重大職災頻率', field: 'majorInjuryFrequencyRate', align: 'right' },
  { name: 'overallStatus', label: '績效狀態', field: 'overallStatus', align: 'center' },
];

function buildSparklineOption(kpi: EsgKpiCardDto): EChartsOption {
  const lineColor = TRAFFIC_LIGHT_META[kpi.status].dotHex;
  return {
    grid: { top: 4, left: 2, right: 2, bottom: 4 },
    tooltip: {
      trigger: 'axis',
      confine: true,
      formatter: (params: unknown) => {
        const arr = Array.isArray(params) ? params : [params];
        const first = arr[0] as { name?: string; value?: number | null } | undefined;
        if (!first) return '';
        const valText = first.value === null || first.value === undefined ? '資料不足' : `${first.value} ${kpi.unit}`;
        return `${first.name ?? ''}：<b>${valText}</b>`;
      },
    },
    xAxis: { type: 'category', show: false, data: kpi.sparkline.map((s) => s.period) },
    yAxis: { type: 'value', show: false },
    series: [
      {
        type: 'line',
        smooth: true,
        symbol: 'circle',
        symbolSize: 4,
        connectNulls: false,
        data: kpi.sparkline.map((s) => s.value),
        lineStyle: { width: 2, color: lineColor },
        itemStyle: { color: lineColor },
        areaStyle: { color: `${lineColor}1A` },
      },
    ],
  };
}

const mainTrendChartOption = computed<EChartsOption>(() => {
  const trends = esgOverview.value?.monthlyTrends ?? [];
  const isRate = trendChartMetric.value === 'INCIDENT_RATE_PER_1000';
  const targetVal = isRate ? 3.7 : 0.77;
  const warnVal = isRate ? 2.96 : 0.616;
  return {
    tooltip: {
      trigger: 'axis',
      valueFormatter: (val) =>
        val === null || val === undefined || val === '-' ? '資料不足' : `${val}${isRate ? ' ‰' : ''}`,
    },
    grid: { top: 24, left: 44, right: 24, bottom: 26 },
    xAxis: {
      type: 'category',
      data: trends.map((m) => `${m.month}月`),
      axisLabel: { fontSize: 11 },
    },
    yAxis: { type: 'value' },
    series: [
      {
        name: isRate ? '事件及事故千人率' : '重大職災發生頻率',
        type: 'line',
        smooth: true,
        connectNulls: false,
        data: trends.map((m) => (isRate ? m.incidentRatePerThousand : m.majorInjuryFrequencyRate)),
        itemStyle: { color: isRate ? '#0F766E' : '#2563EB' },
        lineStyle: { width: 2.5 },
        markLine: {
          silent: true,
          symbol: 'none',
          data: [
            {
              yAxis: targetVal,
              lineStyle: { color: '#DC2626', type: 'dashed' },
              label: { formatter: `2026 目標 ${targetVal}`, position: 'insideEndTop' },
            },
            {
              yAxis: warnVal,
              lineStyle: { color: '#D97706', type: 'dotted' },
              label: { formatter: `80% 預警`, position: 'insideEndBottom' },
            },
          ],
        },
      },
    ],
  };
});

async function loadEsgOverview() {
  esgLoading.value = true;
  esgError.value = null;
  try {
    esgOverview.value = await esgApiService.getOverview({
      year: 2026,
      period: selectedPeriod.value,
      regionId: selectedEsgRegion.value,
    });
  } catch (err) {
    esgError.value = err instanceof Error ? err.message : '無法載入 ESG 工安績效資料';
  } finally {
    esgLoading.value = false;
  }
}

function openKpiDetail(code: EsgMetricCode) {
  detailMetricCode.value = code;
  detailOpen.value = true;
}

function goRegulationSearch(q: string) {
  const trimmed = q.trim();
  void router.push(trimmed ? { path: '/regulations', query: { q: trimmed } } : { path: '/regulations' });
}

watch(
  () => auth.activeRegion.id,
  (newRegion) => {
    selectedEsgRegion.value = auth.isSuperAdmin ? 'ALL' : newRegion;
    void loadEsgOverview();
  }
);

onMounted(() => {
  void loadEsgOverview();
});
</script>

<style scoped>
.ss-dashboard-page {
  overflow-x: hidden;
}
.ss-dash-title {
  font-size: 20px;
  font-weight: 700;
  color: #0f172a;
  line-height: 1.25;
}
.ss-esg-card {
  border-top: 4px solid #cbd5e1;
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
  transition: transform 0.15s ease, box-shadow 0.15s ease, border-color 0.15s ease;
}
.ss-esg-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 6px 18px rgba(15, 23, 42, 0.08);
}
.ss-esg-card-body {
  min-width: 0;
  width: 100%;
}
.ss-esg-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 6px;
}
.ss-esg-main-row {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 8px;
}
.ss-esg-targets {
  text-align: right;
}
.ss-spark-wrap {
  width: 100%;
  max-width: 100%;
  overflow: hidden;
}
.ss-min-w-0 {
  min-width: 0;
  max-width: 100%;
}
.ss-section-card {
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
}
.ss-table-scroll {
  width: 100%;
  max-width: 100%;
  overflow-x: auto;
}
.ss-esg-card--green {
  border-top-color: #16a34a;
}
.ss-esg-card--yellow {
  border-top-color: #d97706;
}
.ss-esg-card--red {
  border-top-color: #dc2626;
}
.ss-esg-card--gray {
  border-top-color: #64748b;
}
.ss-esg-name {
  line-height: 1.35;
  word-break: break-word;
  flex: 1 1 140px;
  min-width: 0;
}
.ss-esg-value {
  font-size: 32px;
  font-weight: 800;
  line-height: 1.1;
  letter-spacing: -0.02em;
}
.ss-esg-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  border-top: 1px solid #e2e8f0;
  gap: 6px;
}
@media (max-width: 600px) {
  .ss-esg-value {
    font-size: 26px;
  }
  .ss-esg-targets {
    text-align: left;
  }
}
.ss-light-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11.5px;
  font-weight: 700;
  padding: 2px 9px;
  border-radius: 999px;
  white-space: nowrap;
}
.ss-light-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex-shrink: 0;
}
.ss-leading-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 12px;
}
@media (max-width: 1100px) {
  .ss-leading-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
@media (max-width: 640px) {
  .ss-leading-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.ss-leading-card {
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}
.ss-leading-card:hover {
  border-color: #0f766e;
  box-shadow: 0 3px 8px rgba(15, 118, 110, 0.08);
}
.ss-leading-card--alert {
  border-left: 3px solid #dc2626;
}
</style>

<template>
  <div class="ss-page">
    <PageHeader
      title="統計與稽核報表 (Analytics & Audit Reports)"
      subtitle="整合歷史缺失趨勢、高風險作業分布、工區／承攬商缺失比較與改善績效（自戰情中心移至此處以降低首頁資訊密度）"
      badge="動態計算圖表"
    >
      <template #actions>
        <q-btn
          outline
          color="grey-8"
          icon="arrow_back"
          label="返回安全戰情中心"
          to="/dashboard"
        />
        <q-btn outline color="primary" icon="print" label="列印報表" @click="printPage" />
        <q-btn unelevated color="primary" icon="download" label="匯出缺失 CSV" @click="exportDefectsCsv" />
      </template>
    </PageHeader>

    <!-- Summary Strip -->
    <div class="row q-col-gutter-sm q-mb-md">
      <div class="col-6 col-md-3">
        <div class="ss-card q-pa-md">
          <div class="text-caption text-grey-7">缺失改善完成率</div>
          <div class="ss-kpi-value text-positive">{{ metrics.kpis.value.defectCompletionRate }}%</div>
        </div>
      </div>
      <div class="col-6 col-md-3">
        <div class="ss-card q-pa-md">
          <div class="text-caption text-grey-7">累計高風險作業許可</div>
          <div class="ss-kpi-value text-grey-9">{{ store.scopedPermits.length }} 件</div>
        </div>
      </div>
      <div class="col-6 col-md-3">
        <div class="ss-card q-pa-md">
          <div class="text-caption text-grey-7">有效技能認證總數</div>
          <div class="ss-kpi-value text-primary">
            {{ store.scopedCertifications.filter((c) => c.status === 'ACTIVE').length }} 張
          </div>
        </div>
      </div>
      <div class="col-6 col-md-3">
        <div class="ss-card q-pa-md">
          <div class="text-caption text-grey-7">逾期未改善缺失</div>
          <div class="ss-kpi-value" :class="metrics.kpis.value.overdueDefectsCount > 0 ? 'text-negative' : 'text-positive'">
            {{ metrics.kpis.value.overdueDefectsCount }} 案
          </div>
        </div>
      </div>
    </div>

    <!-- 6 Analytical Charts moved from Dashboard -->
    <div class="row q-col-gutter-md q-mb-md">
      <div class="col-12 col-lg-5">
        <div class="ss-card q-pa-md full-height">
          <div class="ss-section-title q-mb-sm">近七日缺失發現及改善趨勢</div>
          <EChartBox :option="trendChartOption" height="260px" />
        </div>
      </div>
      <div class="col-12 col-md-6 col-lg-4">
        <div class="ss-card q-pa-md full-height">
          <div class="ss-section-title q-mb-sm">高風險作業類型分布</div>
          <EChartBox :option="workTypeChartOption" height="260px" />
        </div>
      </div>
      <div class="col-12 col-md-6 col-lg-3">
        <div class="ss-card q-pa-md full-height">
          <div class="ss-section-title q-mb-sm">缺失風險等級分布</div>
          <EChartBox :option="riskChartOption" height="260px" />
        </div>
      </div>
    </div>

    <div class="row q-col-gutter-md">
      <div class="col-12 col-md-4">
        <div class="ss-card q-pa-md full-height">
          <div class="ss-section-title q-mb-sm">各工區缺失分布（未結案 vs 已結案）</div>
          <EChartBox :option="zoneDefectChartOption" height="250px" />
        </div>
      </div>
      <div class="col-12 col-md-4">
        <div class="ss-card q-pa-md full-height">
          <div class="ss-section-title q-mb-sm">承攬商缺失統計</div>
          <EChartBox :option="contractorDefectChartOption" height="250px" />
        </div>
      </div>
      <div class="col-12 col-md-4">
        <div class="ss-card q-pa-md full-height">
          <div class="ss-section-title q-mb-sm">作業許可審核狀態分布</div>
          <EChartBox :option="permitStatusChartOption" height="250px" />
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { EChartsOption } from 'echarts';
import { usePlatformStore } from '@/stores/platformStore';
import { useDashboardMetrics } from '@/composables/useDashboardMetrics';
import PageHeader from '@/components/common/PageHeader.vue';
import EChartBox from '@/components/charts/EChartBox.vue';

const store = usePlatformStore();
const metrics = useDashboardMetrics();

const trendChartOption = computed<EChartsOption>(() => ({
  tooltip: { trigger: 'axis' },
  legend: { bottom: 0, textStyle: { fontSize: 12 } },
  grid: { top: 18, left: 32, right: 16, bottom: 34 },
  xAxis: { type: 'category', data: metrics.defectTrend7Days.value.dates },
  yAxis: { type: 'value', minInterval: 1 },
  series: [
    { name: '新發現缺失', type: 'line', smooth: true, data: metrics.defectTrend7Days.value.foundCounts, itemStyle: { color: '#DC2626' } },
    { name: '已複查結案', type: 'line', smooth: true, data: metrics.defectTrend7Days.value.closedCounts, itemStyle: { color: '#15803D' } },
  ],
}));

const workTypeChartOption = computed<EChartsOption>(() => ({
  tooltip: { trigger: 'axis' },
  grid: { top: 16, left: 36, right: 16, bottom: 36 },
  xAxis: {
    type: 'category',
    data: metrics.permitWorkTypeDistribution.value.map((x) => x.name.replace('作業', '')),
    axisLabel: { fontSize: 11 },
  },
  yAxis: { type: 'value', minInterval: 1 },
  series: [
    {
      type: 'bar',
      barWidth: 26,
      data: metrics.permitWorkTypeDistribution.value.map((x) => x.value),
      itemStyle: { color: '#0F766E', borderRadius: [4, 4, 0, 0] },
    },
  ],
}));

const riskChartOption = computed<EChartsOption>(() => ({
  tooltip: { trigger: 'item', formatter: '{b}: {c} 案 ({d}%)' },
  legend: { bottom: 0, textStyle: { fontSize: 11 } },
  series: [
    {
      type: 'pie',
      radius: ['44%', '70%'],
      center: ['50%', '44%'],
      label: { show: false },
      data: metrics.defectsByRisk.value,
    },
  ],
}));

const zoneDefectChartOption = computed<EChartsOption>(() => ({
  tooltip: { trigger: 'axis' },
  legend: { bottom: 0, textStyle: { fontSize: 11 } },
  grid: { top: 16, left: 32, right: 14, bottom: 34 },
  xAxis: { type: 'category', data: metrics.defectsByZone.value.map((z) => z.name) },
  yAxis: { type: 'value', minInterval: 1 },
  series: [
    { name: '未結案', type: 'bar', stack: 'zone', barWidth: 24, data: metrics.defectsByZone.value.map((z) => z.open), itemStyle: { color: '#D97706' } },
    { name: '已結案', type: 'bar', stack: 'zone', barWidth: 24, data: metrics.defectsByZone.value.map((z) => z.closed), itemStyle: { color: '#15803D' } },
  ],
}));

const contractorDefectChartOption = computed<EChartsOption>(() => ({
  tooltip: { trigger: 'axis' },
  legend: { bottom: 0, textStyle: { fontSize: 11 } },
  grid: { top: 12, left: 78, right: 16, bottom: 32 },
  xAxis: { type: 'value', minInterval: 1 },
  yAxis: {
    type: 'category',
    data: metrics.defectsByContractor.value.map((c) => c.name.slice(0, 6)),
    axisLabel: { fontSize: 11 },
  },
  series: [
    { name: '未結案', type: 'bar', barWidth: 12, data: metrics.defectsByContractor.value.map((c) => c.open), itemStyle: { color: '#0F766E' } },
    { name: '已逾期', type: 'bar', barWidth: 12, data: metrics.defectsByContractor.value.map((c) => c.overdue), itemStyle: { color: '#DC2626' } },
  ],
}));

const permitStatusChartOption = computed<EChartsOption>(() => ({
  tooltip: { trigger: 'item', formatter: '{b}: {c} 件 ({d}%)' },
  legend: { bottom: 0, textStyle: { fontSize: 11 } },
  series: [
    {
      type: 'pie',
      radius: ['38%', '68%'],
      center: ['50%', '43%'],
      label: { show: false },
      data: metrics.permitsByStatus.value,
    },
  ],
}));

function printPage() {
  window.print();
}

function exportDefectsCsv() {
  const header = ['缺失編號', '發現日期', '工區', '承攬商', '風險等級', '狀態', '改善期限', '缺失描述'];
  const rows = store.scopedDefects.map((d) => [
    d.defectNo,
    d.foundDate,
    store.getZoneCode(d.zoneId),
    store.getContractorName(d.contractorId),
    d.riskLevel,
    d.status,
    d.dueDate,
    `"${d.description.replace(/"/g, '""')}"`,
  ]);
  const csv = '\uFEFF' + [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'safesite-defects-report.csv';
  a.click();
  URL.revokeObjectURL(url);
}
</script>

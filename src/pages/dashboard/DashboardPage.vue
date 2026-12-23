<template>
  <div class="ss-page">
    <PageHeader
      title="安全戰情中心 (Safety Control Center)"
      subtitle="即時彙整工地人員進出、高風險作業許可、缺失改善閉環與安全預警指標（所有指標均由即時資料動態計算）"
      :badge="auth.activeZoneId === 'ALL' ? '全工地總覽' : store.getZoneName(auth.activeZoneId)"
    >
      <template #actions>
        <q-btn
          v-if="auth.canCreatePermit"
          unelevated
          color="primary"
          icon="add_task"
          label="申請作業許可"
          to="/permits"
        />
        <q-btn
          v-if="auth.canCreateInspectionOrDefect"
          outline
          color="primary"
          icon="fact_check"
          label="巡檢與缺失管理"
          to="/defects"
        />
      </template>
    </PageHeader>

    <!-- 10 Dynamic KPI Cards -->
    <div class="row q-col-gutter-sm q-mb-md">
      <div
        v-for="card in kpiCards"
        :key="card.key"
        class="col-6 col-sm-4 col-md-3 col-lg"
        style="min-width: 180px"
      >
        <div
          class="ss-card q-pa-md full-height cursor-pointer ss-kpi-card"
          @click="card.to && router.push(card.to)"
        >
          <div class="row items-center justify-between no-wrap q-mb-xs">
            <span class="text-caption text-grey-7 text-weight-medium ellipsis">{{ card.label }}</span>
            <q-icon :name="card.icon" size="18px" :color="card.iconColor" />
          </div>
          <div class="ss-kpi-value" :style="{ color: card.valueColor }">
            {{ card.value }}
          </div>
          <div class="text-caption text-grey-6 q-mt-xs ellipsis" style="font-size: 11px">
            {{ card.hint }}
          </div>
        </div>
      </div>
    </div>

    <!-- Row 1 Charts: 7-Day Trend + Permit Work Type Distribution + Defect Risk Distribution -->
    <div class="row q-col-gutter-md q-mb-md">
      <div class="col-12 col-lg-5">
        <div class="ss-card q-pa-md full-height">
          <div class="row items-center justify-between q-mb-sm">
            <div class="ss-section-title">近七日缺失發現及改善趨勢</div>
            <span class="text-caption text-grey-6">動態統計</span>
          </div>
          <EChartBox :option="trendChartOption" height="250px" />
        </div>
      </div>
      <div class="col-12 col-md-6 col-lg-4">
        <div class="ss-card q-pa-md full-height">
          <div class="row items-center justify-between q-mb-sm">
            <div class="ss-section-title">高風險作業類型分布</div>
            <span class="text-caption text-grey-6">含複選作業類型</span>
          </div>
          <EChartBox :option="workTypeChartOption" height="250px" />
        </div>
      </div>
      <div class="col-12 col-md-6 col-lg-3">
        <div class="ss-card q-pa-md full-height">
          <div class="row items-center justify-between q-mb-sm">
            <div class="ss-section-title">缺失風險等級分布</div>
            <span class="text-caption text-grey-6">共 {{ store.scopedDefects.length }} 案</span>
          </div>
          <EChartBox :option="riskChartOption" height="250px" />
        </div>
      </div>
    </div>

    <!-- Row 2 Charts: Defects by Zone + Defects by Contractor + Permit Status -->
    <div class="row q-col-gutter-md q-mb-md">
      <div class="col-12 col-md-4">
        <div class="ss-card q-pa-md full-height">
          <div class="ss-section-title q-mb-sm">各工區缺失分布（未結案 vs 已結案）</div>
          <EChartBox :option="zoneDefectChartOption" height="245px" />
        </div>
      </div>
      <div class="col-12 col-md-4">
        <div class="ss-card q-pa-md full-height">
          <div class="ss-section-title q-mb-sm">承攬商缺失統計</div>
          <EChartBox :option="contractorDefectChartOption" height="245px" />
        </div>
      </div>
      <div class="col-12 col-md-4">
        <div class="ss-card q-pa-md full-height">
          <div class="ss-section-title q-mb-sm">作業許可審核狀態分布</div>
          <EChartBox :option="permitStatusChartOption" height="245px" />
        </div>
      </div>
    </div>

    <!-- Row 3 Operational Panels -->
    <div class="row q-col-gutter-md">
      <!-- Pending Tasks + Overdue/Due Soon Defects -->
      <div class="col-12 col-lg-4">
        <div class="ss-card q-pa-md q-mb-md">
          <div class="row items-center justify-between q-mb-sm">
            <div class="ss-section-title">待處理事項</div>
            <q-badge color="primary" :label="`${metrics.pendingTasks.value.length} 項`" />
          </div>
          <q-list dense separator v-if="metrics.pendingTasks.value.length > 0">
            <q-item
              v-for="task in metrics.pendingTasks.value.slice(0, 6)"
              :key="task.id"
              clickable
              :to="task.route"
              class="q-px-xs"
            >
              <q-item-section avatar style="min-width: 26px">
                <q-icon
                  :name="task.severity === 'critical' ? 'error' : 'schedule'"
                  :color="task.severity === 'critical' ? 'negative' : 'warning'"
                  size="18px"
                />
              </q-item-section>
              <q-item-section>
                <q-item-label class="text-caption text-weight-bold ellipsis">{{ task.title }}</q-item-label>
                <q-item-label caption class="ellipsis">{{ task.subtitle }}</q-item-label>
              </q-item-section>
              <q-item-section side>
                <q-icon name="chevron_right" size="16px" color="grey-5" />
              </q-item-section>
            </q-item>
          </q-list>
          <EmptyState v-else title="目前無待處理項目" icon="check_circle" />
        </div>

        <div class="ss-card q-pa-md">
          <div class="row items-center justify-between q-mb-sm">
            <div class="ss-section-title">即將逾期與逾期改善事項</div>
            <q-badge color="negative" :label="`${metrics.dueSoonOrOverdueDefects.value.length} 筆`" />
          </div>
          <q-list dense separator v-if="metrics.dueSoonOrOverdueDefects.value.length > 0">
            <q-item
              v-for="def in metrics.dueSoonOrOverdueDefects.value.slice(0, 5)"
              :key="def.id"
              clickable
              to="/defects"
              class="q-px-xs"
            >
              <q-item-section>
                <q-item-label class="text-caption text-weight-bold ellipsis">
                  {{ def.defectNo }} · {{ def.description }}
                </q-item-label>
                <q-item-label caption>
                  {{ store.getContractorName(def.contractorId) }} · 期限 {{ def.dueDate }}
                </q-item-label>
              </q-item-section>
              <q-item-section side>
                <q-badge
                  :color="isDefectOverdue(def) ? 'negative' : 'warning'"
                  :label="isDefectOverdue(def) ? '已逾期' : '即將到期'"
                />
              </q-item-section>
            </q-item>
          </q-list>
          <EmptyState v-else title="無逾期或即將逾期缺失" icon="verified" />
        </div>
      </div>

      <!-- Today's Construction Plan & High-Risk Reminders -->
      <div class="col-12 col-lg-4">
        <div class="ss-card q-pa-md full-height">
          <div class="row items-center justify-between q-mb-sm">
            <div class="ss-section-title">今日施工計畫與高風險作業提醒</div>
            <q-btn flat dense size="sm" color="primary" label="全部許可" to="/permits" />
          </div>
          <q-list separator v-if="metrics.todayWorkPlan.value.length > 0">
            <q-item
              v-for="ptw in metrics.todayWorkPlan.value"
              :key="ptw.id"
              clickable
              to="/permits"
              class="q-px-xs q-py-sm"
            >
              <q-item-section>
                <div class="row items-center q-gutter-xs q-mb-xs">
                  <span class="ss-mono text-caption text-weight-bold text-primary">{{ ptw.permitNo }}</span>
                  <StatusBadge
                    :label="PERMIT_STATUS_META[ptw.status].label"
                    :bg-hex="PERMIT_STATUS_META[ptw.status].bgHex"
                    :text-hex="PERMIT_STATUS_META[ptw.status].textHex"
                  />
                </div>
                <q-item-label class="text-body2 text-weight-medium">{{ ptw.title }}</q-item-label>
                <q-item-label caption>
                  {{ store.getZoneCode(ptw.zoneId) }} · {{ store.getContractorName(ptw.contractorId) }} ·
                  {{ formatDateTime(ptw.startTime).slice(11) }}~{{ formatDateTime(ptw.endTime).slice(11) }}
                </q-item-label>
              </q-item-section>
            </q-item>
          </q-list>
          <EmptyState v-else title="今日尚無排定高風險作業" icon="event_available" />
        </div>
      </div>

      <!-- Real-time Safety Events & Simulated Alerts -->
      <div class="col-12 col-lg-4">
        <div class="ss-card q-pa-md full-height">
          <div class="row items-center justify-between q-mb-sm">
            <div class="ss-section-title">即時安全事件與模擬告警</div>
            <span class="ss-demo-badge">含模擬數據</span>
          </div>
          <q-list dense separator>
            <q-item
              v-for="inc in store.scopedIncidents.slice(0, 3)"
              :key="inc.id"
              class="q-px-xs q-py-sm"
            >
              <q-item-section avatar style="min-width: 28px">
                <q-icon name="report_problem" color="negative" size="18px" />
              </q-item-section>
              <q-item-section>
                <div class="row items-center q-gutter-xs">
                  <span class="text-caption text-weight-bold">{{ inc.incidentNo }}</span>
                  <RiskBadge :level="inc.severity" />
                </div>
                <q-item-label class="text-caption text-grey-9 q-mt-xs">{{ inc.summary }}</q-item-label>
                <q-item-label caption>{{ formatDateTime(inc.occurredAt) }} · {{ store.getZoneCode(inc.zoneId) }}</q-item-label>
              </q-item-section>
            </q-item>

            <q-item
              v-for="alt in store.scopedAlerts.slice(0, 4)"
              :key="alt.id"
              class="q-px-xs q-py-sm"
            >
              <q-item-section avatar style="min-width: 28px">
                <q-icon name="videocam" color="amber-9" size="18px" />
              </q-item-section>
              <q-item-section>
                <div class="row items-center q-gutter-xs">
                  <span class="text-caption text-weight-bold">{{ alt.alertNo }} ({{ alt.cameraCode }})</span>
                  <q-badge outline color="blue-8" label="模擬 AI" />
                </div>
                <q-item-label caption>
                  工區 {{ store.getZoneCode(alt.zoneId) }} · 信心值 {{ Math.round(alt.confidence * 100) }}% ·
                  {{ formatDateTime(alt.occurredAt) }}
                </q-item-label>
              </q-item-section>
              <q-item-section side>
                <RiskBadge :level="alt.riskLevel" />
              </q-item-section>
            </q-item>
          </q-list>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import type { EChartsOption } from 'echarts';
import PageHeader from '@/components/common/PageHeader.vue';
import StatusBadge from '@/components/common/StatusBadge.vue';
import RiskBadge from '@/components/common/RiskBadge.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import EChartBox from '@/components/charts/EChartBox.vue';
import { useAuthStore } from '@/stores/authStore';
import { usePlatformStore } from '@/stores/platformStore';
import { useDashboardMetrics } from '@/composables/useDashboardMetrics';
import { PERMIT_STATUS_META } from '@/constants/safety';
import { isDefectOverdue } from '@/utils/defectStateMachine';
import { formatDateTime } from '@/utils/date';

const router = useRouter();
const auth = useAuthStore();
const store = usePlatformStore();
const metrics = useDashboardMetrics();

const kpiCards = computed(() => {
  const k = metrics.kpis.value;
  return [
    { key: 'onsite', label: '今日在場人數', value: `${k.onSiteWorkerCount} 人`, hint: `共登錄 ${store.scopedWorkers.length} 位人員`, icon: 'groups', iconColor: 'primary', valueColor: '#0F172A', to: '/workers' },
    { key: 'contractors', label: '進場承攬商數量', value: `${k.activeContractorCount} 家`, hint: `總合約承攬商 ${store.scopedContractors.length} 家`, icon: 'apartment', iconColor: 'teal-8', valueColor: '#0F172A', to: '/contractors' },
    { key: 'todayPtw', label: '今日高風險作業', value: `${k.todayPermitsCount} 件`, hint: '當日排定高風險許可', icon: 'engineering', iconColor: 'blue-8', valueColor: '#0F172A', to: '/permits' },
    { key: 'pendingPtw', label: '待審核作業許可', value: `${k.pendingPermitsCount} 件`, hint: '等待工安人員審核', icon: 'pending_actions', iconColor: 'warning', valueColor: k.pendingPermitsCount > 0 ? '#D97706' : '#15803D', to: '/permits' },
    { key: 'activePtw', label: '進行中高風險作業', value: `${k.inProgressPermitsCount} 件`, hint: '現場施工監控中', icon: 'play_circle', iconColor: 'blue-7', valueColor: '#1D4ED8', to: '/permits' },
    { key: 'openDef', label: '未結案缺失', value: `${k.openDefectsCount} 案`, hint: `累計總缺失 ${store.scopedDefects.length} 案`, icon: 'warning_amber', iconColor: 'warning', valueColor: k.openDefectsCount > 0 ? '#C2410C' : '#15803D', to: '/defects' },
    { key: 'overdueDef', label: '逾期未改善缺失', value: `${k.overdueDefectsCount} 案`, hint: '超過改善期限需立即督辦', icon: 'error', iconColor: 'negative', valueColor: k.overdueDefectsCount > 0 ? '#DC2626' : '#15803D', to: '/defects' },
    { key: 'alerts', label: '今日安全告警', value: `${k.todayAlertsCount} 筆`, hint: '智慧監控模擬告警', icon: 'notifications_active', iconColor: 'deep-orange-8', valueColor: '#B45309', to: '/monitoring' },
    { key: 'rate', label: '缺失改善完成率', value: `${k.defectCompletionRate}%`, hint: '已結案 / 總缺失比例', icon: 'verified', iconColor: 'positive', valueColor: k.defectCompletionRate >= 70 ? '#15803D' : '#0F766E', to: '/defects' },
    { key: 'certs', label: '即將到期證照/訓練', value: `${k.expiringCertsCount} 項`, hint: '依可設定預警天數計算', icon: 'card_membership', iconColor: 'amber-9', valueColor: k.expiringCertsCount > 0 ? '#D97706' : '#15803D', to: '/workers' },
  ];
});

const trendChartOption = computed<EChartsOption>(() => ({
  tooltip: { trigger: 'axis' },
  legend: { bottom: 0, textStyle: { fontSize: 12 } },
  grid: { top: 18, left: 32, right: 16, bottom: 34 },
  xAxis: { type: 'category', data: metrics.defectTrend7Days.value.dates },
  yAxis: { type: 'value', minInterval: 1 },
  series: [
    {
      name: '新發現缺失',
      type: 'line',
      smooth: true,
      data: metrics.defectTrend7Days.value.foundCounts,
      itemStyle: { color: '#DC2626' },
    },
    {
      name: '已複查結案',
      type: 'line',
      smooth: true,
      data: metrics.defectTrend7Days.value.closedCounts,
      itemStyle: { color: '#15803D' },
    },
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
</script>

<style scoped>
.ss-kpi-card {
  transition: border-color 0.15s ease, transform 0.15s ease;
}
.ss-kpi-card:hover {
  border-color: #0f766e;
}
</style>

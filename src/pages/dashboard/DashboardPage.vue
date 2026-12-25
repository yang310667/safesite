<template>
  <div class="ss-page">
    <PageHeader
      title="安全戰情中心 (Safety Command Overview)"
      subtitle="採漸進式資訊揭露，聚焦今日異常、資格風險、三級管理人力與承攬商優先處置；歷史統計圖表已整合至統計與稽核報表"
      :badge="auth.activeZoneId === 'ALL' ? '全工地視角' : store.getZoneName(auth.activeZoneId)"
    >
      <template #actions>
        <q-btn
          outline
          color="grey-8"
          icon="bar_chart"
          label="歷史統計圖表"
          to="/reports"
        />
        <q-btn
          v-if="auth.canCreatePermit"
          unelevated
          color="primary"
          icon="add_task"
          label="高風險作業許可"
          to="/permits"
        />
      </template>
    </PageHeader>

    <!-- Day 3 Quick AI Safety Regulation Lookup Bar -->
    <div class="ss-card q-pa-sm q-px-md q-mb-md">
      <div class="row items-center q-col-gutter-sm">
        <div class="col-12 col-md-auto row items-center q-gutter-xs">
          <q-icon name="gavel" color="primary" size="19px" />
          <span class="text-body2 text-weight-bold text-grey-9">工安法規快查</span>
        </div>
        <div class="col-12 col-sm">
          <q-input
            v-model="quickRegQuery"
            outlined
            dense
            bg-color="grey-1"
            placeholder="快查台灣官方法規（例：鷹架工作臺需要多寬？、護欄高度、職安法第26條危害告知）"
            @keyup.enter="goRegulationSearch(quickRegQuery)"
          />
        </div>
        <div class="col-auto row items-center q-gutter-xs">
          <q-btn
            unelevated
            dense
            color="primary"
            icon="search"
            label="快查"
            class="q-px-md"
            @click="goRegulationSearch(quickRegQuery)"
          />
          <q-btn
            outline
            dense
            color="amber-10"
            icon="new_releases"
            label="2027 職安新制"
            class="q-px-sm"
            to="/regulations?tab=reforms"
          />
        </div>
        <div class="col-12 col-xl-auto row items-center q-gutter-xs">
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
      </div>
    </div>

    <!-- Streamlined 4 Primary Clickable KPI Cards (Drill-down enabled) -->
    <div class="row q-col-gutter-md q-mb-md">
      <div v-for="card in primaryKpis" :key="card.key" class="col-12 col-sm-6 col-lg-3">
        <div
          class="ss-card q-pa-md full-height cursor-pointer ss-kpi-card"
          :class="{ 'ss-kpi-alert': card.isAlert }"
          @click="router.push({ path: card.route, query: card.query })"
        >
          <div class="row items-center justify-between no-wrap q-mb-sm">
            <span class="text-body2 text-grey-7 text-weight-medium">{{ card.label }}</span>
            <q-icon :name="card.icon" size="20px" :color="card.iconColor" />
          </div>
          <div class="row items-baseline justify-between">
            <div class="ss-kpi-value" :style="{ color: card.valueColor }">
              {{ card.value }}
            </div>
            <span class="text-caption text-primary text-weight-medium row items-center">
              查看明細 <q-icon name="chevron_right" size="15px" />
            </span>
          </div>
          <div class="text-caption text-grey-6 q-mt-xs">{{ card.hint }}</div>
        </div>
      </div>
    </div>

    <!-- Action Center + Three-Tier Safety Management Overview -->
    <div class="row q-col-gutter-md q-mb-md">
      <!-- Left: Action Center (Today's Priority Actions, Deduplicated) -->
      <div class="col-12 col-lg-8">
        <div class="ss-card q-pa-md full-height">
          <div class="row items-center justify-between q-col-gutter-sm q-mb-sm">
            <div class="col-auto row items-center q-gutter-sm">
              <div class="ss-section-title">今日優先處理事項 (Action Center)</div>
              <q-badge
                :color="criticalActionCount > 0 ? 'negative' : 'grey-7'"
                :label="`共 ${filteredActionItems.length} 項（緊急 ${criticalActionCount}）`"
              />
            </div>
            <div class="col-auto">
              <q-select
                v-model="actionCategoryFilter"
                :options="actionCategoryOptions"
                emit-value
                map-options
                outlined
                dense
                options-dense
                style="min-width: 170px"
              />
            </div>
          </div>

          <q-table
            v-if="filteredActionItems.length > 0"
            flat
            dense
            class="ss-table-clean"
            :rows="filteredActionItems"
            :columns="actionColumns"
            row-key="id"
            :pagination="{ rowsPerPage: 7 }"
          >
            <template #body-cell-priority="props">
              <q-td :props="props">
                <q-badge
                  :color="props.row.priority === 'CRITICAL' ? 'negative' : props.row.priority === 'HIGH' ? 'warning' : 'blue-grey-6'"
                  :label="props.row.priority === 'CRITICAL' ? '緊急' : props.row.priority === 'HIGH' ? '優先' : '一般'"
                />
              </q-td>
            </template>
            <template #body-cell-title="props">
              <q-td :props="props">
                <div class="text-weight-bold text-grey-9">{{ props.row.title }}</div>
                <div class="text-caption text-grey-7 ellipsis" style="max-width: 360px">
                  {{ props.row.description }}
                </div>
              </q-td>
            </template>
            <template #body-cell-dueDate="props">
              <q-td :props="props" class="ss-mono text-caption">
                {{ props.row.dueDate || '—' }}
              </q-td>
            </template>
            <template #body-cell-action="props">
              <q-td :props="props" class="text-right">
                <q-btn
                  flat
                  dense
                  size="sm"
                  color="primary"
                  icon-right="arrow_forward"
                  label="前往處理"
                  @click="router.push({ path: props.row.route, query: props.row.query })"
                />
              </q-td>
            </template>
          </q-table>
          <EmptyState
            v-else
            icon="check_circle_outline"
            title="目前篩選範圍內無待處理安全異常"
            description="所有作業許可、管理人力、資格及缺失皆處於正常管制狀態。"
          />
        </div>
      </div>

      <!-- Right: Three-Tier Safety Management Overview -->
      <div class="col-12 col-lg-4">
        <div class="ss-card q-pa-md full-height column justify-between">
          <div>
            <div class="row items-center justify-between q-mb-sm">
              <div class="ss-section-title">三級安全管理人力概況</div>
              <q-btn flat dense size="sm" color="primary" label="人力與規則配置" to="/three-tier-safety" />
            </div>
            <div class="text-caption text-grey-6 q-mb-md">
              依設定監工比規則與目前在場人數（{{ metrics.kpis.value.onSiteWorkerCount }} 人）即時試算，管理人員不重複計數。
            </div>

            <div class="q-gutter-sm">
              <div
                v-for="tier in metrics.threeTierStaffing.value.tiers"
                :key="tier.tier"
                class="q-pa-sm q-px-md rounded-borders ss-tier-box cursor-pointer"
                :class="tier.staffShortage > 0 ? 'ss-tier-shortage' : 'bg-grey-1'"
                @click="router.push('/three-tier-safety')"
              >
                <div class="row items-center justify-between q-mb-xs">
                  <div class="text-body2 text-weight-bold text-grey-9">
                    {{ SAFETY_MANAGEMENT_TIERS[tier.tier].title }}
                  </div>
                  <q-badge
                    :color="tier.staffShortage > 0 ? 'negative' : 'positive'"
                    :label="tier.staffShortage > 0 ? `缺口 ${tier.staffShortage} 人` : '人力充足'"
                  />
                </div>
                <div class="row items-center justify-between text-caption text-grey-7">
                  <span>在班 {{ tier.actualStaff }} 人 / 試算需 {{ tier.requiredStaff }} 人</span>
                  <span class="ss-mono">比例 1:{{ tier.workersPerManager }}</span>
                </div>
              </div>
            </div>
          </div>

          <div class="text-caption text-grey-6 q-mt-md q-pt-sm" style="border-top: 1px solid #e2e8f0">
            * 監工比為 Demo 簡化試算公式（`ceil(在場人數 / 比例)`），正式規則須依企業核定計算範圍設定。
          </div>
        </div>
      </div>
    </div>

    <!-- Bottom: Contractor Safety Overview Table -->
    <div class="ss-card q-pa-md">
      <div class="row items-center justify-between q-mb-sm">
        <div>
          <div class="ss-section-title">承攬商安全概況</div>
          <div class="text-caption text-grey-6">快速辨識需要優先督導或資格異常較多的承攬商</div>
        </div>
        <q-btn flat dense size="sm" color="primary" label="全部承攬商管理" to="/contractors" />
      </div>

      <q-table
        flat
        dense
        class="ss-table-clean"
        :rows="metrics.contractorSafetyOverview.value"
        :columns="contractorColumns"
        row-key="id"
        :pagination="{ rowsPerPage: 10 }"
      >
        <template #body-cell-companyName="props">
          <q-td :props="props">
            <span class="text-weight-bold text-grey-9">{{ props.row.companyName }}</span>
            <span class="text-caption text-grey-6 ss-mono q-ml-xs">{{ props.row.code }}</span>
          </q-td>
        </template>
        <template #body-cell-onSiteCount="props">
          <q-td :props="props" class="text-center ss-mono">
            <b>{{ props.row.onSiteCount }}</b> / {{ props.row.totalWorkers }}
          </q-td>
        </template>
        <template #body-cell-qualIssueCount="props">
          <q-td :props="props" class="text-center">
            <q-btn
              v-if="props.row.qualIssueCount > 0"
              flat
              dense
              size="sm"
              color="warning"
              :label="`${props.row.qualIssueCount} 人異常`"
              @click="router.push({ path: '/workers', query: { issue: '1', contractorId: props.row.id } })"
            />
            <span v-else class="text-caption text-grey-6">0</span>
          </q-td>
        </template>
        <template #body-cell-openDefects="props">
          <q-td :props="props" class="text-center ss-mono">
            {{ props.row.openDefects }}
          </q-td>
        </template>
        <template #body-cell-overdueDefects="props">
          <q-td :props="props" class="text-center">
            <q-badge v-if="props.row.overdueDefects > 0" color="negative" :label="`${props.row.overdueDefects} 案逾期`" />
            <span v-else class="text-caption text-grey-6">0</span>
          </q-td>
        </template>
        <template #body-cell-status="props">
          <q-td :props="props">
            <StatusBadge
              :label="CONTRACTOR_STATUS_META[props.row.status as ContractorStatus].label"
              :bg-hex="CONTRACTOR_STATUS_META[props.row.status as ContractorStatus].bgHex"
              :text-hex="CONTRACTOR_STATUS_META[props.row.status as ContractorStatus].textHex"
            />
          </q-td>
        </template>
      </q-table>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import type { QTableColumn } from 'quasar';
import type { ActionItemCategory, ContractorStatus } from '@/types';
import { useAuthStore } from '@/stores/authStore';
import { usePlatformStore } from '@/stores/platformStore';
import { useDashboardMetrics } from '@/composables/useDashboardMetrics';
import { CONTRACTOR_STATUS_META, SAFETY_MANAGEMENT_TIERS } from '@/constants/safety';
import PageHeader from '@/components/common/PageHeader.vue';
import StatusBadge from '@/components/common/StatusBadge.vue';
import EmptyState from '@/components/common/EmptyState.vue';

const router = useRouter();
const auth = useAuthStore();
const store = usePlatformStore();
const metrics = useDashboardMetrics();

const actionCategoryFilter = ref<'ALL' | ActionItemCategory>('ALL');
const quickRegQuery = ref('');
const quickRegTags = [
  { label: '鷹架寬度', query: '鷹架工作臺需要多寬？' },
  { label: '踏板間距', query: '施工架踏板間距有什麼規定？' },
  { label: '護欄規格', query: '護欄有什麼規格限制？' },
  { label: '危害告知', query: '承攬商進場前需要進行哪些危害告知？' },
];

function goRegulationSearch(q: string) {
  const trimmed = q.trim();
  void router.push(trimmed ? { path: '/regulations', query: { q: trimmed } } : { path: '/regulations' });
}

const actionCategoryOptions = [
  { label: '全部異常類別', value: 'ALL' },
  { label: '三級管理人力不足', value: 'STAFFING_SHORTAGE' },
  { label: '作業許可待審核', value: 'PTW_PENDING_APPROVAL' },
  { label: '缺失改善逾期', value: 'DEFECT_OVERDUE' },
  { label: '重大未結案缺失', value: 'CRITICAL_DEFECT_OPEN' },
  { label: '教育訓練／測驗異常', value: 'TRAINING_INCOMPLETE' },
  { label: '人員資格／工作證異常', value: 'QUALIFICATION_MISSING' },
  { label: '工作證逾期', value: 'ACCESS_CARD_EXPIRED' },
  { label: '夜間施工離場待確認', value: 'NIGHT_WORK_EXIT_PENDING' },
];

const primaryKpis = computed(() => {
  const k = metrics.kpis.value;
  return [
    {
      key: 'onsite',
      label: '目前在場人員',
      value: `${k.onSiteWorkerCount} 人`,
      hint: `登錄總人數 ${store.scopedWorkers.length} 人 · 進場承攬商 ${k.activeContractorCount} 家`,
      icon: 'groups',
      iconColor: 'primary',
      valueColor: '#0F172A',
      isAlert: false,
      route: '/workers',
      query: { onSite: '1' },
    },
    {
      key: 'todayPtw',
      label: '今日高風險作業',
      value: `${k.todayPermitsCount} 件`,
      hint: `進行中 ${k.inProgressPermitsCount} 件 · 待審核 ${k.pendingPermitsCount} 件`,
      icon: 'assignment_turned_in',
      iconColor: k.pendingPermitsCount > 0 ? 'warning' : 'primary',
      valueColor: k.pendingPermitsCount > 0 ? '#B45309' : '#0F172A',
      isAlert: false,
      route: '/permits',
      query: { today: '1' },
    },
    {
      key: 'qualIssues',
      label: '資格異常人員',
      value: `${k.qualificationIssueCount} 人`,
      hint: '含工作證逾期、待補文件、測驗未通過或暫停進場',
      icon: 'person_off',
      iconColor: k.qualificationIssueCount > 0 ? 'warning' : 'positive',
      valueColor: k.qualificationIssueCount > 0 ? '#D97706' : '#15803D',
      isAlert: k.qualificationIssueCount > 0,
      route: '/workers',
      query: { issue: '1' },
    },
    {
      key: 'majorDefects',
      label: '重大未結案缺失',
      value: `${k.majorOpenDefectsCount} 案`,
      hint: `其中已逾期 ${k.overdueDefectsCount} 案 · 改善完成率 ${k.defectCompletionRate}%`,
      icon: 'report_problem',
      iconColor: k.majorOpenDefectsCount > 0 ? 'negative' : 'positive',
      valueColor: k.majorOpenDefectsCount > 0 ? '#DC2626' : '#15803D',
      isAlert: k.majorOpenDefectsCount > 0,
      route: '/defects',
      query: { severity: 'MAJOR', open: '1' },
    },
  ];
});

const filteredActionItems = computed(() => {
  if (actionCategoryFilter.value === 'ALL') return metrics.actionCenterItems.value;
  return metrics.actionCenterItems.value.filter((i) => i.category === actionCategoryFilter.value);
});

const criticalActionCount = computed(
  () => filteredActionItems.value.filter((i) => i.priority === 'CRITICAL').length
);

const actionColumns: QTableColumn[] = [
  { name: 'priority', label: '等級', field: 'priority', align: 'left', style: 'width: 72px' },
  { name: 'title', label: '異常事項與問題說明', field: 'title', align: 'left' },
  { name: 'zoneLabel', label: '工區', field: 'zoneLabel', align: 'left' },
  { name: 'responsibleUnit', label: '責任單位', field: 'responsibleUnit', align: 'left' },
  { name: 'dueDate', label: '處理期限', field: 'dueDate', align: 'left' },
  { name: 'action', label: '處理入口', field: 'id', align: 'right' },
];

const contractorColumns: QTableColumn[] = [
  { name: 'companyName', label: '承攬商名稱', field: 'companyName', align: 'left', sortable: true },
  { name: 'onSiteCount', label: '在場 / 總人數', field: 'onSiteCount', align: 'center', sortable: true },
  { name: 'qualIssueCount', label: '資格異常人數', field: 'qualIssueCount', align: 'center', sortable: true },
  { name: 'openDefects', label: '待改善缺失', field: 'openDefects', align: 'center', sortable: true },
  { name: 'overdueDefects', label: '逾期缺失', field: 'overdueDefects', align: 'center', sortable: true },
  { name: 'status', label: '管理狀態', field: 'status', align: 'left' },
];
</script>

<style scoped>
.ss-kpi-card {
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}
.ss-kpi-card:hover {
  border-color: #0f766e;
  box-shadow: 0 3px 10px rgba(15, 118, 110, 0.08);
}
.ss-kpi-alert {
  border-left: 3px solid #dc2626;
}
.ss-tier-box {
  border: 1px solid #e2e8f0;
  transition: border-color 0.15s ease;
}
.ss-tier-box:hover {
  border-color: #0f766e;
}
.ss-tier-shortage {
  background-color: #fef2f2;
  border-color: #fecaca;
}
</style>

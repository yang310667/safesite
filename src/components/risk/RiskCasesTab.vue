<template>
  <div class="q-gutter-md">
    <!-- Filter & Action Toolbar -->
    <div class="ss-card q-pa-md">
      <div class="row q-col-gutter-sm items-center">
        <div class="col-12 col-md-4">
          <q-input
            v-model="searchQuery"
            dense
            outlined
            clearable
            bg-color="white"
            placeholder="搜尋案件編號、作業項目、危害描述或承攬商..."
          >
            <template #prepend>
              <q-icon name="search" size="18px" />
            </template>
          </q-input>
        </div>
        <div class="col-6 col-md-2">
          <q-select
            v-model="zoneFilter"
            dense
            outlined
            emit-value
            map-options
            bg-color="white"
            label="工區"
            :options="zoneOptions"
          />
        </div>
        <div class="col-6 col-md-2">
          <q-select
            v-model="statusFilter"
            dense
            outlined
            emit-value
            map-options
            bg-color="white"
            label="案件狀態"
            :options="statusOptions"
          />
        </div>
        <div class="col-6 col-md-2">
          <q-select
            v-model="levelFilter"
            dense
            outlined
            emit-value
            map-options
            bg-color="white"
            label="風險等級"
            :options="levelOptions"
          />
        </div>
        <div class="col-6 col-md-2 row justify-end">
          <q-btn
            unelevated
            color="primary"
            icon="add"
            label="新增評估案件"
            class="full-width"
            @click="emit('create-case')"
          />
        </div>
      </div>

      <!-- Active Matrix Cell Filter Pill -->
      <div
        v-if="store.selectedCell"
        class="row items-center justify-between q-mt-sm q-pa-xs q-px-sm rounded-borders bg-teal-1 text-teal-10"
      >
        <div class="text-caption">
          <q-icon name="grid_on" size="15px" class="q-mr-xs" />
          已套用矩陣格篩選：<b>{{ store.matrixMode === 'before' ? '改善前' : '已驗證改善後' }}</b> ·
          <b>L{{ store.selectedCell.likelihood }} × S{{ store.selectedCell.severity }} (R={{ store.selectedCell.likelihood * store.selectedCell.severity }})</b>
        </div>
        <q-btn flat dense size="sm" color="teal-10" label="清除矩陣篩選" @click="store.clearSelectedCell()" />
      </div>
    </div>

    <!-- Cases Table -->
    <div class="ss-card">
      <q-table
        flat
        :rows="filteredCases"
        :columns="columns"
        row-key="id"
        :pagination="{ rowsPerPage: 12 }"
        no-data-label="查無符合條件之風險評估案件"
        wrap-cells
      >
        <template #body-cell-caseNo="props">
          <q-td :props="props">
            <div class="text-weight-bold text-primary cursor-pointer ss-mono" @click="emit('view-case', props.row.id)">
              {{ props.row.caseNo }}
            </div>
            <q-badge v-if="props.row.isDemoData" outline color="grey-6" label="Demo" class="q-mt-xs" />
          </q-td>
        </template>

        <template #body-cell-workItem="props">
          <q-td :props="props" style="max-width: 260px">
            <div class="text-weight-bold text-grey-9">{{ props.row.workItem }}</div>
            <div class="text-caption text-teal-9">{{ props.row.hazardType }}</div>
            <div class="text-caption text-grey-7 q-mt-xs ss-two-line">
              {{ props.row.hazardSummary }}
            </div>
          </q-td>
        </template>

        <template #body-cell-siteZone="props">
          <q-td :props="props">
            <div class="text-body2 text-grey-9">{{ props.row.zoneName }}</div>
            <div class="text-caption text-grey-7">{{ props.row.contractorName }}</div>
            <div class="text-caption text-grey-5">{{ props.row.projectName }}</div>
          </q-td>
        </template>

        <template #body-cell-assessor="props">
          <q-td :props="props">
            <div class="text-body2 text-grey-9">{{ props.row.assessorName }}</div>
            <div class="text-caption text-grey-6 ss-mono">{{ props.row.assessedDate }}</div>
          </q-td>
        </template>

        <template #body-cell-beforeRisk="props">
          <q-td :props="props" class="text-center">
            <div v-if="props.row.initialAssessment">
              <q-badge
                :style="{ backgroundColor: levelMeta(props.row.initialAssessment.riskLevel).color }"
                :label="`R=${props.row.initialAssessment.riskScore}`"
              />
              <div class="text-caption text-grey-7 ss-mono q-mt-xs">
                L{{ props.row.initialAssessment.likelihood }}×S{{ props.row.initialAssessment.severity }} ·
                {{ levelMeta(props.row.initialAssessment.riskLevel).label }}
              </div>
            </div>
            <span v-else class="text-caption text-grey-5">—</span>
          </q-td>
        </template>

        <template #body-cell-afterRisk="props">
          <q-td :props="props" class="text-center">
            <div v-if="props.row.verifiedPostAssessment">
              <q-badge
                :style="{ backgroundColor: levelMeta(props.row.verifiedPostAssessment.riskLevel).color }"
                :label="`R=${props.row.verifiedPostAssessment.riskScore}`"
              />
              <div class="text-caption text-positive ss-mono q-mt-xs">
                L{{ props.row.verifiedPostAssessment.likelihood }}×S{{ props.row.verifiedPostAssessment.severity }} · 已複評
              </div>
            </div>
            <div v-else-if="props.row.pendingAssessment">
              <q-badge outline color="amber-9" :label="`待複評 R=${props.row.pendingAssessment.riskScore}`" />
              <div class="text-caption text-grey-6 q-mt-xs">未計入降險</div>
            </div>
            <div v-else class="text-caption text-grey-6">尚未複評</div>
          </q-td>
        </template>

        <template #body-cell-dueDate="props">
          <q-td :props="props" class="text-center ss-mono">
            {{ props.row.dueDate }}
          </q-td>
        </template>

        <template #body-cell-caseStatus="props">
          <q-td :props="props" class="text-center">
            <q-badge
              :color="statusMeta(props.row.caseStatus).color"
              :label="statusMeta(props.row.caseStatus).label"
            />
            <div class="text-caption text-grey-6 q-mt-xs">V{{ props.row.versionCount }} 版</div>
          </q-td>
        </template>

        <template #body-cell-actions="props">
          <q-td :props="props" class="text-right">
            <q-btn flat dense size="sm" color="primary" label="詳情" @click="emit('view-case', props.row.id)" />
            <q-btn flat dense size="sm" color="grey-8" icon="edit" @click="emit('edit-case', props.row.id)">
              <q-tooltip>編輯案件（於本機 Demo 沙盒）</q-tooltip>
            </q-btn>
            <q-btn flat dense size="sm" color="teal-8" icon="gavel" @click="emit('lookup-law', props.row.id)">
              <q-tooltip>查詢相關工安法規</q-tooltip>
            </q-btn>
          </q-td>
        </template>
      </q-table>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import type { QTableColumn } from 'quasar';
import {
  RISK_CASE_STATUS_LABELS,
  RISK_LEVEL_META,
  type RiskCaseStatus,
  type RiskMatrixLevel,
} from '@/types/riskAssessment';
import { useRiskAssessmentStore, type EnrichedRiskCase } from '@/stores/riskAssessmentStore';

const emit = defineEmits<{
  (e: 'create-case'): void;
  (e: 'edit-case', caseId: string): void;
  (e: 'view-case', caseId: string): void;
  (e: 'lookup-law', caseId: string): void;
}>();

const store = useRiskAssessmentStore();

function levelMeta(level: RiskMatrixLevel) {
  return RISK_LEVEL_META[level] ?? RISK_LEVEL_META.LOW;
}

function statusMeta(status: RiskCaseStatus) {
  return RISK_CASE_STATUS_LABELS[status] ?? RISK_CASE_STATUS_LABELS.PENDING_ASSESSMENT;
}

const searchQuery = ref('');
const zoneFilter = ref<string>('ALL');
const statusFilter = ref<RiskCaseStatus | 'ALL'>('ALL');
const levelFilter = ref<RiskMatrixLevel | 'ALL'>('ALL');

const zoneOptions = computed(() => {
  const uniq = new Map<string, string>();
  for (const c of store.cases) {
    uniq.set(c.zoneId, c.zoneName);
  }
  return [
    { label: '全部工區', value: 'ALL' },
    ...Array.from(uniq.entries()).map(([value, label]) => ({ label, value })),
  ];
});

const statusOptions = [
  { label: '全部狀態', value: 'ALL' },
  { label: '待評估', value: 'PENDING_ASSESSMENT' },
  { label: '待改善', value: 'PENDING_IMPROVEMENT' },
  { label: '改善中', value: 'IN_PROGRESS' },
  { label: '待複評', value: 'PENDING_REASSESSMENT' },
  { label: '已完成', value: 'COMPLETED' },
];

const levelOptions = [
  { label: '全部等級', value: 'ALL' },
  { label: '極高風險 (17-25)', value: 'CRITICAL' },
  { label: '高風險 (10-16)', value: 'HIGH' },
  { label: '中風險 (5-9)', value: 'MEDIUM' },
  { label: '低風險 (1-4)', value: 'LOW' },
];

const filteredCases = computed<EnrichedRiskCase[]>(() => {
  const q = searchQuery.value.trim().toLowerCase();
  return store.enrichedCases.filter((c) => {
    if (zoneFilter.value !== 'ALL' && c.zoneId !== zoneFilter.value) return false;
    if (statusFilter.value !== 'ALL' && c.caseStatus !== statusFilter.value) return false;
    if (levelFilter.value !== 'ALL') {
      const eff = c.verifiedPostAssessment ?? c.initialAssessment;
      if (!eff || eff.riskLevel !== levelFilter.value) return false;
    }
    if (store.selectedCell) {
      const target =
        store.matrixMode === 'before' ? c.initialAssessment : c.verifiedPostAssessment;
      if (
        !target ||
        target.likelihood !== store.selectedCell.likelihood ||
        target.severity !== store.selectedCell.severity
      ) {
        return false;
      }
    }
    if (q) {
      const hay = `${c.caseNo} ${c.projectName} ${c.zoneName} ${c.contractorName} ${c.workItem} ${c.hazardType} ${c.hazardSummary} ${c.assessorName}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
});

const columns: QTableColumn[] = [
  { name: 'caseNo', label: '案件編號', field: 'caseNo', align: 'left', sortable: true },
  { name: 'workItem', label: '作業項目／危害類型與描述', field: 'workItem', align: 'left' },
  { name: 'siteZone', label: '工區／承攬商／工程', field: 'zoneName', align: 'left' },
  { name: 'assessor', label: '評估人員／日期', field: 'assessedDate', align: 'left', sortable: true },
  { name: 'beforeRisk', label: '改善前風險', field: 'id', align: 'center' },
  { name: 'afterRisk', label: '改善後風險', field: 'id', align: 'center' },
  { name: 'dueDate', label: '改善期限', field: 'dueDate', align: 'center', sortable: true },
  { name: 'caseStatus', label: '案件狀態', field: 'caseStatus', align: 'center', sortable: true },
  { name: 'actions', label: '操作', field: 'id', align: 'right' },
];
</script>

<style scoped>
.ss-two-line {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
</style>

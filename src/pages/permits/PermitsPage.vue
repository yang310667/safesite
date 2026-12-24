<template>
  <div class="ss-page">
    <PageHeader
      title="高風險作業許可 (Permit to Work, PTW)"
      subtitle="支援動火、高處、吊掛、局限空間、開挖、電氣六大高風險作業；落實資格檢核、動態檢查表與嚴格審核狀態機"
    >
      <template #actions>
        <q-btn
          v-if="auth.canCreatePermit"
          unelevated
          color="primary"
          icon="add"
          label="新建作業許可申請"
          @click="openCreate"
        />
      </template>
    </PageHeader>

    <!-- Quick Status Summary Strip -->
    <div class="row q-col-gutter-sm q-mb-md">
      <div v-for="stat in statusCounters" :key="stat.key" class="col-6 col-sm-4 col-md-2">
        <div
          class="ss-card q-pa-sm q-px-md cursor-pointer"
          :style="statusFilter === stat.key ? 'border-color: #0F766E; background: #F0FDFA' : ''"
          @click="statusFilter = statusFilter === stat.key ? 'ALL' : stat.key"
        >
          <div class="text-caption text-grey-7">{{ stat.label }}</div>
          <div class="text-h6 text-weight-bold" :style="{ color: stat.color }">{{ stat.count }} 件</div>
        </div>
      </div>
    </div>

    <!-- Filter Bar -->
    <div class="ss-card q-pa-md q-mb-md">
      <div class="row q-col-gutter-sm items-center">
        <div class="col-12 col-sm-4 col-md-3">
          <q-input v-model="searchText" outlined dense clearable placeholder="搜尋許可證號、作業名稱、負責人...">
            <template #prepend><q-icon name="search" /></template>
          </q-input>
        </div>
        <div class="col-6 col-sm-4 col-md-3">
          <q-select
            v-model="workTypeFilter"
            :options="workTypeFilterOptions"
            emit-value
            map-options
            outlined
            dense
            label="作業類型"
          />
        </div>
        <div class="col-6 col-sm-4 col-md-2">
          <q-select
            v-model="statusFilter"
            :options="statusFilterOptions"
            emit-value
            map-options
            outlined
            dense
            label="許可狀態"
          />
        </div>
        <q-space />
        <div class="col-auto text-caption text-grey-7">共 {{ filteredPermits.length }} 件許可</div>
      </div>
    </div>

    <!-- Permits Table -->
    <div class="ss-card">
      <q-table
        flat
        class="ss-table-clean"
        :rows="filteredPermits"
        :columns="columns"
        row-key="id"
        :pagination="{ rowsPerPage: 10 }"
      >
        <template #body-cell-permitNo="props">
          <q-td :props="props">
            <div class="ss-mono text-weight-bold text-primary cursor-pointer" @click="openDetail(props.row.id)">
              {{ props.row.permitNo }}
            </div>
            <q-badge v-if="isPermitTimeOverdue(props.row)" color="negative" label="逾時未結案" class="q-mt-xs" />
          </q-td>
        </template>

        <template #body-cell-title="props">
          <q-td :props="props">
            <div class="text-weight-medium cursor-pointer" @click="openDetail(props.row.id)">
              {{ props.row.title }}
            </div>
            <div class="text-caption text-grey-6">
              {{ store.getZoneCode(props.row.zoneId) }} · {{ props.row.locationDetail }}
            </div>
          </q-td>
        </template>

        <template #body-cell-workTypes="props">
          <q-td :props="props">
            <div class="row q-gutter-xs">
              <q-badge
                v-for="wt in props.row.workTypes"
                :key="wt"
                :color="PERMIT_WORK_TYPE_META[wt as PermitWorkType].color"
                :label="PERMIT_WORK_TYPE_META[wt as PermitWorkType].label"
              />
            </div>
          </q-td>
        </template>

        <template #body-cell-contractor="props">
          <q-td :props="props">
            <div>{{ store.getContractorName(props.row.contractorId) }}</div>
            <div class="text-caption text-grey-6">負責人：{{ props.row.supervisorName }}（{{ props.row.workerIds.length }}人）</div>
          </q-td>
        </template>

        <template #body-cell-period="props">
          <q-td :props="props" class="ss-mono text-caption">
            <div>{{ formatDateTime(props.row.startTime) }}</div>
            <div class="text-grey-6">~ {{ formatDateTime(props.row.endTime) }}</div>
          </q-td>
        </template>

        <template #body-cell-status="props">
          <q-td :props="props">
            <StatusBadge
              :label="PERMIT_STATUS_META[props.row.status as PermitStatus].label"
              :bg-hex="PERMIT_STATUS_META[props.row.status as PermitStatus].bgHex"
              :text-hex="PERMIT_STATUS_META[props.row.status as PermitStatus].textHex"
            />
          </q-td>
        </template>

        <template #body-cell-actions="props">
          <q-td :props="props" class="text-right">
            <q-btn
              flat
              dense
              size="sm"
              color="primary"
              icon="open_in_new"
              label="檢視 / 審核"
              @click="openDetail(props.row.id)"
            />
          </q-td>
        </template>
      </q-table>
    </div>

    <PermitFormDialog v-model="formOpen" :edit-permit="editingPermit" @saved="editingPermit = null" />
    <PermitDetailDialog v-model="detailOpen" :permit-id="selectedPermitId" @edit="handleEditFromDetail" />
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import type { QTableColumn } from 'quasar';
import type { PermitStatus, PermitWorkType, WorkPermit } from '@/types';
import { useAuthStore } from '@/stores/authStore';
import { usePlatformStore } from '@/stores/platformStore';
import { PERMIT_STATUS_META, PERMIT_WORK_TYPE_META } from '@/constants/safety';
import { isPermitTimeOverdue } from '@/utils/permitStateMachine';
import { formatDateTime, isSameDay } from '@/utils/date';
import PageHeader from '@/components/common/PageHeader.vue';
import StatusBadge from '@/components/common/StatusBadge.vue';
import PermitFormDialog from './PermitFormDialog.vue';
import PermitDetailDialog from './PermitDetailDialog.vue';

const route = useRoute();
const auth = useAuthStore();
const store = usePlatformStore();

const searchText = ref('');
const workTypeFilter = ref('ALL');
const statusFilter = ref('ALL');
const onlyToday = ref(false);

watch(
  () => route.query,
  (q) => {
    onlyToday.value = q.today === '1';
    if (typeof q.status === 'string' && q.status) {
      statusFilter.value = q.status;
    }
  },
  { immediate: true }
);

const formOpen = ref(false);
const editingPermit = ref<WorkPermit | null>(null);
const detailOpen = ref(false);
const selectedPermitId = ref<string | null>(null);

const columns: QTableColumn[] = [
  { name: 'permitNo', label: '許可證編號', field: 'permitNo', align: 'left', sortable: true },
  { name: 'title', label: '作業名稱與位置', field: 'title', align: 'left' },
  { name: 'workTypes', label: '高風險作業類型', field: 'workTypes', align: 'left' },
  { name: 'contractor', label: '承攬商 / 負責人', field: 'contractorId', align: 'left' },
  { name: 'period', label: '作業起訖時間', field: 'startTime', align: 'left', sortable: true },
  { name: 'status', label: '流程狀態', field: 'status', align: 'left' },
  { name: 'actions', label: '操作', field: 'id', align: 'right' },
];

const workTypeFilterOptions = [
  { label: '全部類型', value: 'ALL' },
  ...(Object.keys(PERMIT_WORK_TYPE_META) as PermitWorkType[]).map((k) => ({
    label: PERMIT_WORK_TYPE_META[k].label,
    value: k,
  })),
];

const statusFilterOptions = [
  { label: '全部狀態', value: 'ALL' },
  ...(Object.keys(PERMIT_STATUS_META) as PermitStatus[]).map((k) => ({
    label: PERMIT_STATUS_META[k].label,
    value: k,
  })),
];

const statusCounters = computed(() => {
  const list = store.scopedPermits;
  return [
    { key: 'PENDING_APPROVAL', label: '待審核', count: list.filter((p) => p.status === 'PENDING_APPROVAL').length, color: '#D97706' },
    { key: 'APPROVED', label: '已核准待施工', count: list.filter((p) => p.status === 'APPROVED').length, color: '#0F766E' },
    { key: 'IN_PROGRESS', label: '施工中', count: list.filter((p) => p.status === 'IN_PROGRESS').length, color: '#1D4ED8' },
    { key: 'PENDING_COMPLETION', label: '待完工確認', count: list.filter((p) => p.status === 'PENDING_COMPLETION').length, color: '#4338CA' },
    { key: 'SUSPENDED', label: '暫停作業', count: list.filter((p) => p.status === 'SUSPENDED').length, color: '#C2410C' },
    { key: 'CLOSED', label: '已結案', count: list.filter((p) => p.status === 'CLOSED').length, color: '#15803D' },
  ];
});

const filteredPermits = computed(() => {
  const kw = searchText.value.trim().toLowerCase();
  return store.scopedPermits.filter((p) => {
    if (onlyToday.value && !isSameDay(p.startTime)) return false;
    if (workTypeFilter.value !== 'ALL' && !p.workTypes.includes(workTypeFilter.value as PermitWorkType)) {
      return false;
    }
    if (statusFilter.value !== 'ALL' && p.status !== statusFilter.value) {
      return false;
    }
    if (!kw) return true;
    return (
      p.permitNo.toLowerCase().includes(kw) ||
      p.title.toLowerCase().includes(kw) ||
      p.supervisorName.toLowerCase().includes(kw) ||
      p.locationDetail.toLowerCase().includes(kw)
    );
  });
});

function openCreate() {
  editingPermit.value = null;
  formOpen.value = true;
}

function openDetail(id: string) {
  selectedPermitId.value = id;
  detailOpen.value = true;
}

function handleEditFromDetail(permit: WorkPermit) {
  detailOpen.value = false;
  editingPermit.value = permit;
  formOpen.value = true;
}
</script>

<template>
  <div class="ss-card q-pa-md">
    <div class="row items-center justify-between q-col-gutter-sm q-mb-md">
      <div class="col-12 col-md">
        <div class="ss-section-title">操作稽核與登入紀錄（D1 雲端稽核軌跡）</div>
        <div class="text-caption text-grey-6">
          記錄登入成功／失敗、登出、帳號異動、密碼重設、權限變更、報表匯出與未授權存取；絕不留存密碼、完整 Token 或金鑰。
        </div>
      </div>
      <div class="col-12 col-md-auto row q-gutter-xs">
        <q-btn-toggle
          v-model="subTab"
          unelevated
          dense
          no-caps
          toggle-color="primary"
          color="grey-2"
          text-color="grey-8"
          :options="[
            { label: '操作稽核事件', value: 'audit' },
            { label: '登入紀錄', value: 'login' },
          ]"
          @update:model-value="loadCurrent"
        />
        <q-btn
          outline
          dense
          color="primary"
          icon="download"
          label="匯出 CSV"
          @click="exportCsv"
        />
      </div>
    </div>

    <!-- Filters -->
    <div class="row q-col-gutter-sm q-mb-md">
      <div class="col-12 col-sm-5">
        <q-input
          v-model="searchQuery"
          outlined
          dense
          clearable
          :placeholder="subTab === 'audit' ? '搜尋操作人員、事件代碼或詳細摘要...' : '搜尋登入帳號...'"
          @keyup.enter="loadCurrent"
        >
          <template #prepend>
            <q-icon name="search" size="18px" />
          </template>
        </q-input>
      </div>
      <div class="col-6 col-sm-3">
        <q-select
          v-model="regionFilter"
          :options="regionFilterOptions"
          emit-value
          map-options
          outlined
          dense
          label="篩選區域"
          @update:model-value="loadCurrent"
        />
      </div>
      <div class="col-6 col-sm-2">
        <q-select
          v-model="resultFilter"
          :options="resultFilterOptions"
          emit-value
          map-options
          outlined
          dense
          label="事件結果"
          @update:model-value="loadCurrent"
        />
      </div>
      <div class="col-12 col-sm-2">
        <q-btn
          outline
          color="primary"
          icon="refresh"
          label="查詢"
          class="full-width"
          :loading="loading"
          @click="loadCurrent"
        />
      </div>
    </div>

    <q-banner v-if="errorMsg" dense rounded class="bg-red-1 text-negative q-mb-md">
      {{ errorMsg }}
    </q-banner>

    <!-- Audit Events Table -->
    <q-table
      v-if="subTab === 'audit'"
      flat
      bordered
      dense
      class="ss-table-clean"
      row-key="id"
      :rows="auditLogs"
      :columns="auditColumns"
      :loading="loading"
      :pagination="{ rowsPerPage: 15 }"
      no-data-label="尚無符合條件之操作稽核紀錄"
      wrap-cells
    >
      <template #body-cell-createdAt="props">
        <q-td :props="props" class="ss-mono text-caption">
          {{ formatDateTime(props.row.createdAt) }}
        </q-td>
      </template>
      <template #body-cell-result="props">
        <q-td :props="props">
          <q-badge
            :color="auditResultColor(props.row.result)"
            :label="auditResultLabel(props.row.result)"
          />
        </q-td>
      </template>
      <template #body-cell-action="props">
        <q-td :props="props">
          <span class="ss-mono text-caption text-weight-bold text-grey-9">{{ props.row.action }}</span>
        </q-td>
      </template>
    </q-table>

    <!-- Login Logs Table -->
    <q-table
      v-else
      flat
      bordered
      dense
      class="ss-table-clean"
      row-key="id"
      :rows="loginLogs"
      :columns="loginColumns"
      :loading="loading"
      :pagination="{ rowsPerPage: 15 }"
      no-data-label="尚無符合條件之登入紀錄"
      wrap-cells
    >
      <template #body-cell-createdAt="props">
        <q-td :props="props" class="ss-mono text-caption">
          {{ formatDateTime(props.row.createdAt) }}
        </q-td>
      </template>
      <template #body-cell-result="props">
        <q-td :props="props">
          <q-badge
            :color="loginResultColor(props.row.result)"
            :label="loginResultLabel(props.row.result)"
          />
        </q-td>
      </template>
    </q-table>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useQuasar, type QTableColumn } from 'quasar';
import {
  REGION_FALLBACK_LIST,
  type IamAuditLogItem,
  type LoginLogItem,
  type RegionCode,
} from '@/types/auth';
import { authApiService } from '@/services/authApiService';
import { useAuthStore } from '@/stores/authStore';
import { formatDateTime } from '@/utils/date';

const $q = useQuasar();
const auth = useAuthStore();

const subTab = ref<'audit' | 'login'>('audit');
const loading = ref(false);
const errorMsg = ref<string | null>(null);
const searchQuery = ref('');
const regionFilter = ref('ALL');
const resultFilter = ref('ALL');

const auditLogs = ref<IamAuditLogItem[]>([]);
const loginLogs = ref<LoginLogItem[]>([]);

const regionFilterOptions = computed(() => {
  const base = auth.isSuperAdmin ? REGION_FALLBACK_LIST : auth.authorizedRegions;
  return [{ label: '全部區域', value: 'ALL' }, ...base.map((r) => ({ label: r.name, value: r.id }))];
});

const resultFilterOptions = computed(() =>
  subTab.value === 'audit'
    ? [
        { label: '全部結果', value: 'ALL' },
        { label: '成功 (SUCCESS)', value: 'SUCCESS' },
        { label: '遭拒 (DENIED)', value: 'DENIED' },
        { label: '失敗 (FAILED)', value: 'FAILED' },
      ]
    : [
        { label: '全部結果', value: 'ALL' },
        { label: '登入成功', value: 'SUCCESS' },
        { label: '密碼錯誤', value: 'FAILED' },
        { label: '鎖定', value: 'LOCKED' },
        { label: '帳號停用', value: 'DISABLED' },
        { label: '跨區遭拒', value: 'REGION_DENIED' },
      ]
);

const auditColumns: QTableColumn<IamAuditLogItem>[] = [
  { name: 'createdAt', label: '時間', field: 'createdAt', align: 'left' },
  { name: 'actorUsername', label: '操作人員', field: (r) => `${r.actorUsername} (${r.actorRole})`, align: 'left' },
  { name: 'regionId', label: '區域', field: (r) => (r.regionId ? regionLabel(r.regionId as RegionCode) : '—'), align: 'left' },
  { name: 'action', label: '事件類型', field: 'action', align: 'left' },
  { name: 'target', label: '目標資源', field: (r) => (r.targetId ? `${r.targetType}:${r.targetId}` : r.targetType), align: 'left' },
  { name: 'result', label: '結果', field: 'result', align: 'center' },
  { name: 'detail', label: '說明', field: 'detail', align: 'left' },
];

const loginColumns: QTableColumn<LoginLogItem>[] = [
  { name: 'createdAt', label: '時間', field: 'createdAt', align: 'left' },
  { name: 'username', label: '帳號', field: 'username', align: 'left' },
  { name: 'roleCode', label: '角色', field: (r) => r.roleCode || '—', align: 'left' },
  { name: 'regionId', label: '區域', field: (r) => (r.regionId ? regionLabel(r.regionId as RegionCode) : '—'), align: 'left' },
  { name: 'result', label: '結果', field: 'result', align: 'center' },
  { name: 'failureReason', label: '說明', field: (r) => r.failureReason || '登入成功', align: 'left' },
  { name: 'ipAddress', label: '來源 IP', field: (r) => r.ipAddress || '—', align: 'left' },
];

function regionLabel(rid: RegionCode): string {
  return REGION_FALLBACK_LIST.find((r) => r.id === rid)?.name ?? rid;
}

function auditResultColor(res: IamAuditLogItem['result']): string {
  if (res === 'SUCCESS') return 'positive';
  if (res === 'DENIED') return 'negative';
  return 'warning';
}

function auditResultLabel(res: IamAuditLogItem['result']): string {
  if (res === 'SUCCESS') return '成功';
  if (res === 'DENIED') return '拒絕存取';
  return '失敗';
}

function loginResultColor(res: LoginLogItem['result']): string {
  if (res === 'SUCCESS') return 'positive';
  if (res === 'LOCKED' || res === 'DISABLED') return 'negative';
  return 'warning';
}

function loginResultLabel(res: LoginLogItem['result']): string {
  const m: Record<LoginLogItem['result'], string> = {
    SUCCESS: '成功',
    FAILED: '密碼錯誤',
    LOCKED: '連續失敗鎖定',
    DISABLED: '已停用',
    REGION_DENIED: '跨區遭拒',
  };
  return m[res] ?? res;
}

async function loadCurrent() {
  if (!auth.authToken) return;
  loading.value = true;
  errorMsg.value = null;
  try {
    if (subTab.value === 'audit') {
      const res = await authApiService.listAuditLogs(auth.authToken, {
        regionId: regionFilter.value,
        result: resultFilter.value,
        q: searchQuery.value,
        limit: 120,
      });
      auditLogs.value = res.logs;
    } else {
      const res = await authApiService.listLoginLogs(auth.authToken, {
        regionId: regionFilter.value,
        result: resultFilter.value,
        username: searchQuery.value,
        limit: 120,
      });
      loginLogs.value = res.logs;
    }
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : '載入稽核紀錄失敗';
  } finally {
    loading.value = false;
  }
}

async function exportCsv() {
  if (!auth.authToken) return;
  try {
    await authApiService.recordReportExport(
      auth.authToken,
      subTab.value === 'audit' ? 'IAM_AUDIT_LOGS_CSV' : 'IAM_LOGIN_LOGS_CSV'
    );
    const headers =
      subTab.value === 'audit'
        ? ['時間', '操作人員', '角色', '區域', '事件類型', '目標資源', '結果', '說明']
        : ['時間', '帳號', '角色', '區域', '結果', '說明', '來源IP'];
    const rows =
      subTab.value === 'audit'
        ? auditLogs.value.map((r) => [
            r.createdAt,
            r.actorUsername,
            r.actorRole,
            r.regionId ?? '',
            r.action,
            `${r.targetType}:${r.targetId ?? ''}`,
            r.result,
            r.detail,
          ])
        : loginLogs.value.map((r) => [
            r.createdAt,
            r.username,
            r.roleCode,
            r.regionId ?? '',
            r.result,
            r.failureReason,
            r.ipAddress,
          ]);
    const csv = [headers, ...rows]
      .map((line) => line.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `safesite-${subTab.value}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    $q.notify({ type: 'positive', message: '已匯出稽核報表並寫入匯出稽核紀錄' });
    await loadCurrent();
  } catch (err) {
    $q.notify({
      type: 'negative',
      message: err instanceof Error ? err.message : '匯出報表失敗',
    });
  }
}

onMounted(() => {
  void loadCurrent();
});
</script>

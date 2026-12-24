<template>
  <div>
    <!-- Filters -->
    <div class="ss-card q-pa-md q-mb-md">
      <div class="row q-col-gutter-sm items-center">
        <div class="col-12 col-sm-4 col-md-3">
          <q-select
            v-model="selectedWorkType"
            :options="workTypeOptions"
            emit-value
            map-options
            outlined
            dense
            label="檢視高風險作業類型（10 大作業）"
          />
        </div>
        <div class="col-12 col-sm-4 col-md-3">
          <q-select
            v-model="contractorFilter"
            :options="contractorOptions"
            emit-value
            map-options
            outlined
            dense
            label="篩選承攬商"
          />
        </div>
        <div class="col-12 col-sm-4 col-md-3">
          <q-input v-model="searchText" outlined dense clearable placeholder="搜尋人員姓名或工種...">
            <template #prepend><q-icon name="search" /></template>
          </q-input>
        </div>
        <div class="col-auto">
          <q-checkbox v-model="onlyIssues" dense color="warning" label="只看異常／未通過" />
        </div>
      </div>

      <div class="text-caption text-grey-7 q-mt-sm">
        點擊矩陣任一資格狀態即可檢視 Qualification Engine 判定明細、缺失項目、規則版本與快速報名入口。
        <span class="text-weight-bold text-primary">工作證進場資格與特定高風險作業資格完全獨立判定。</span>
      </div>
    </div>

    <!-- Qualification Matrix Table -->
    <div class="ss-card" style="overflow-x: auto">
      <table class="ss-matrix-table full-width">
        <thead>
          <tr>
            <th class="text-left" style="min-width: 190px">人員 / 承攬商</th>
            <th class="text-center" style="min-width: 120px">進場工作證資格</th>
            <th
              v-for="col in matrixColumns"
              :key="col.roleId"
              class="text-center"
              style="min-width: 130px"
            >
              <div>{{ col.workTypeName }}</div>
              <div class="text-caption text-grey-6 text-weight-regular">{{ col.roleName }}</div>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in matrixRows" :key="row.worker.id">
            <td>
              <div class="text-weight-bold text-grey-9">
                {{ row.worker.name }}
                <span class="ss-mono text-caption text-grey-6">({{ row.worker.employeeCode }})</span>
              </div>
              <div class="text-caption text-grey-6">
                {{ store.getContractorName(row.worker.contractorId).slice(0, 8) }} · {{ row.worker.trade }}
              </div>
            </td>
            <td class="text-center">
              <q-badge
                :color="row.accessStatus === 'ELIGIBLE' ? 'positive' : row.accessStatus === 'PENDING_MANUAL_REVIEW' ? 'info' : 'negative'"
                :label="row.accessStatus === 'ELIGIBLE' ? '符合進場' : row.accessStatus === 'PENDING_MANUAL_REVIEW' ? '待確認' : '不符進場'"
              />
              <div class="text-caption text-grey-6 ss-mono" style="font-size: 10px">
                {{ row.cardNo || '無工作證' }}
              </div>
            </td>
            <td
              v-for="cell in row.cells"
              :key="cell.workRoleId"
              class="text-center cursor-pointer ss-matrix-cell"
              @click="openCellDetail(row.worker, cell)"
            >
              <span
                class="ss-cell-pill"
                :style="{
                  backgroundColor: QUALIFICATION_STATUS_META[cell.status].bgHex,
                  color: QUALIFICATION_STATUS_META[cell.status].textHex,
                }"
              >
                {{ QUALIFICATION_STATUS_META[cell.status].short }}
              </span>
            </td>
          </tr>
          <tr v-if="matrixRows.length === 0">
            <td :colspan="matrixColumns.length + 2" class="text-center text-grey-6 q-pa-lg">
              無符合篩選條件的人員資料
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- Qualification Evaluation Detail Dialog -->
    <q-dialog v-model="detailOpen">
      <q-card v-if="selectedCell" style="width: 560px; max-width: 95vw">
        <q-card-section class="row items-center justify-between bg-grey-1 q-py-sm">
          <div>
            <div class="text-subtitle1 text-weight-bold">
              {{ selectedCell.worker.name }} — {{ PERMIT_WORK_TYPE_META[selectedCell.eval.workType].label }}
              （{{ store.getWorkRoleName(selectedCell.eval.workRoleId) }}）
            </div>
            <div class="text-caption text-grey-7 ss-mono">
              Qualification Engine · 規則版本 {{ selectedCell.eval.ruleVersion }} · 判定時間 {{ formatDateTime(selectedCell.eval.evaluatedAt) }}
            </div>
          </div>
          <q-btn flat round dense icon="close" v-close-popup />
        </q-card-section>
        <q-separator />

        <q-card-section class="q-gutter-md">
          <div class="row items-center justify-between">
            <span class="text-body2 text-weight-medium">綜合資格判定結果</span>
            <StatusBadge
              :label="QUALIFICATION_STATUS_META[selectedCell.eval.status].label"
              :bg-hex="QUALIFICATION_STATUS_META[selectedCell.eval.status].bgHex"
              :text-hex="QUALIFICATION_STATUS_META[selectedCell.eval.status].textHex"
            />
          </div>

          <div v-if="selectedCell.eval.missingRequirements.length > 0">
            <div class="text-caption text-weight-bold text-negative q-mb-xs">缺漏／不符合項目：</div>
            <q-list dense bordered separator class="rounded-borders bg-red-1">
              <q-item v-for="m in selectedCell.eval.missingRequirements" :key="m">
                <q-item-section avatar style="min-width: 24px">
                  <q-icon name="cancel" color="negative" size="16px" />
                </q-item-section>
                <q-item-section class="text-caption text-negative">{{ m }}</q-item-section>
              </q-item>
            </q-list>
          </div>
          <div v-else class="q-pa-sm rounded-borders bg-green-1 text-positive text-caption">
            人員已具備此作業角色所需之所有專業證照、教育訓練與數位技能認證，可指派於對應高風險作業許可。
          </div>

          <div v-if="selectedCell.eval.warnings.length > 0">
            <div class="text-caption text-weight-bold text-warning q-mb-xs">效期／預警提醒：</div>
            <ul class="q-my-none q-pl-md text-caption text-amber-10">
              <li v-for="w in selectedCell.eval.warnings" :key="w">{{ w }}</li>
            </ul>
          </div>

          <div class="text-caption text-grey-7">
            比對規則：{{ selectedCell.eval.matchedRules.join('、') || '無特定角色規則' }}
          </div>
        </q-card-section>

        <q-separator />
        <q-card-actions align="right" class="q-pa-md">
          <q-btn flat label="關閉" v-close-popup />
          <q-btn
            v-if="!selectedCell.eval.eligible && auth.canEnrollTraining"
            unelevated
            color="primary"
            icon="school"
            label="前往報名對應課程"
            @click="emitQuickEnroll"
          />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import type { PermitWorkType, QualificationEvaluation, Worker } from '@/types';
import { useAuthStore } from '@/stores/authStore';
import { usePlatformStore } from '@/stores/platformStore';
import { PERMIT_WORK_TYPE_META, QUALIFICATION_STATUS_META } from '@/constants/safety';
import { formatDateTime } from '@/utils/date';
import StatusBadge from '@/components/common/StatusBadge.vue';

const emit = defineEmits<{
  (e: 'quick-enroll', payload: { workerId: string; workType: PermitWorkType; workRoleId: string }): void;
}>();

const auth = useAuthStore();
const store = usePlatformStore();

const selectedWorkType = ref<'ALL_PRIMARY' | PermitWorkType>('HOT_WORK');
const contractorFilter = ref('ALL');
const searchText = ref('');
const onlyIssues = ref(false);

const detailOpen = ref(false);
const selectedCell = ref<{ worker: Worker; eval: QualificationEvaluation } | null>(null);

const workTypeOptions = computed(() => [
  { label: '全部 10 大作業主要角色總覽', value: 'ALL_PRIMARY' },
  ...store.workTypes.map((wt) => ({ label: `${wt.name} (${wt.enName}) — 全部角色`, value: wt.id })),
]);

const contractorOptions = computed(() => [
  { label: '全部承攬商', value: 'ALL' },
  ...store.scopedContractors.map((c) => ({ label: c.companyName, value: c.id })),
]);

const matrixColumns = computed(() => {
  if (selectedWorkType.value === 'ALL_PRIMARY') {
    return store.workTypes.map((wt) => {
      const firstRole = store.workRoles.find((r) => r.workType === wt.id);
      return {
        workType: wt.id,
        workTypeName: wt.name.replace('作業', ''),
        roleId: firstRole?.id ?? `${wt.id}-DEFAULT`,
        roleName: firstRole?.name ?? '主要人員',
      };
    });
  }
  const roles = store.workRoles.filter((r) => r.workType === selectedWorkType.value);
  return roles.map((r) => ({
    workType: r.workType,
    workTypeName: PERMIT_WORK_TYPE_META[r.workType].label,
    roleId: r.id,
    roleName: r.name,
  }));
});

const matrixRows = computed(() => {
  const kw = searchText.value.trim().toLowerCase();
  const list = store.scopedWorkers.filter((w) => {
    if (contractorFilter.value !== 'ALL' && w.contractorId !== contractorFilter.value) return false;
    if (!kw) return true;
    return (
      w.name.toLowerCase().includes(kw) ||
      w.employeeCode.toLowerCase().includes(kw) ||
      w.trade.toLowerCase().includes(kw)
    );
  });

  const rows = list.map((worker) => {
    const access = store.evaluateAccess(worker.id);
    const cells = matrixColumns.value.map((col) => {
      const ev = store.evaluateQualification(worker.id, col.workType, col.roleId);
      return (
        ev ?? {
          workerId: worker.id,
          workType: col.workType,
          workRoleId: col.roleId,
          eligible: false,
          status: 'NOT_ACQUIRED' as const,
          missingRequirements: ['查無判定規則'],
          warnings: [],
          matchedRules: [],
          evaluatedAt: new Date().toISOString(),
          ruleVersion: 'v2.0',
        }
      );
    });
    return {
      worker,
      accessStatus: access?.status ?? 'INELIGIBLE',
      cardNo: access?.cardNo ?? null,
      cells,
    };
  });

  if (onlyIssues.value) {
    return rows.filter(
      (r) =>
        r.accessStatus !== 'ELIGIBLE' ||
        r.cells.some(
          (c) => c.status === 'EXAM_FAILED' || c.status === 'EXPIRED' || c.status === 'TRAINING_INCOMPLETE' || c.status === 'MISSING_CERTIFICATION'
        )
    );
  }
  return rows;
});

function openCellDetail(worker: Worker, evaluation: QualificationEvaluation) {
  selectedCell.value = { worker, eval: evaluation };
  detailOpen.value = true;
}

function emitQuickEnroll() {
  if (!selectedCell.value) return;
  detailOpen.value = false;
  emit('quick-enroll', {
    workerId: selectedCell.value.worker.id,
    workType: selectedCell.value.eval.workType,
    workRoleId: selectedCell.value.eval.workRoleId,
  });
}
</script>

<style scoped>
.ss-matrix-table {
  border-collapse: collapse;
  font-size: 13px;
}
.ss-matrix-table th {
  background: #f8fafc;
  color: #334155;
  padding: 10px 12px;
  border-bottom: 1px solid #e2e8f0;
  font-weight: 600;
}
.ss-matrix-table td {
  padding: 8px 10px;
  border-bottom: 1px solid #f1f5f9;
}
.ss-matrix-cell:hover {
  background-color: #f0fdfa;
}
.ss-cell-pill {
  display: inline-block;
  padding: 2px 10px;
  border-radius: 4px;
  font-size: 12px;
  font-weight: 600;
}
</style>

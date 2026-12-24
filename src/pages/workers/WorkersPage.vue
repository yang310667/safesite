<template>
  <div class="ss-page">
    <PageHeader
      title="人員與證照管理 (Workers & Qualifications)"
      subtitle="管理施工人員進場資格、特殊作業證照、教育訓練紀錄（採可設定效期規則）與模擬進出打卡"
    >
      <template #actions>
        <q-btn
          :unelevated="onlyOnSite"
          :outline="!onlyOnSite"
          color="positive"
          icon="how_to_reg"
          :label="`目前在場名單 (${onSiteCount})`"
          @click="onlyOnSite = !onlyOnSite"
        />
        <q-btn
          v-if="auth.canManageWorkers"
          unelevated
          color="primary"
          icon="person_add"
          label="新增施工人員"
          @click="openCreateWorker"
        />
      </template>
    </PageHeader>

    <!-- Alert Banner for Qualification / Training Reminders -->
    <div v-if="alertSummary.total > 0" class="ss-card q-pa-sm q-px-md q-mb-md bg-amber-1" style="border-color: #fde68a">
      <div class="row items-center justify-between q-gutter-sm">
        <div class="row items-center q-gutter-sm text-amber-10 text-body2">
          <q-icon name="warning" color="amber-9" size="20px" />
          <span>
            資格預警提醒：共 <b>{{ alertSummary.expiredOrBlocked }}</b> 位人員資格失效／待補文件／暫停進場，
            另有 <b>{{ alertSummary.expiringSoon }}</b> 筆證照或教育訓練即將於預警天數內到期。
          </span>
        </div>
        <q-btn
          flat
          dense
          size="sm"
          color="amber-10"
          :label="onlyIssueWorkers ? '顯示全部人員' : '只看異常/待補人員'"
          @click="onlyIssueWorkers = !onlyIssueWorkers"
        />
      </div>
    </div>

    <!-- Filter Bar -->
    <div class="ss-card q-pa-md q-mb-md">
      <div class="row q-col-gutter-sm items-center">
        <div class="col-12 col-sm-4 col-md-3">
          <q-input v-model="searchText" outlined dense clearable placeholder="搜尋姓名、工號、工種...">
            <template #prepend><q-icon name="search" /></template>
          </q-input>
        </div>
        <div class="col-6 col-sm-4 col-md-3">
          <q-select
            v-model="contractorFilter"
            :options="contractorFilterOptions"
            emit-value
            map-options
            outlined
            dense
            label="所屬承攬商"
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
            label="進場資格狀態"
          />
        </div>
        <q-space />
        <div class="col-auto text-caption text-grey-7">
          顯示 {{ filteredWorkers.length }} / {{ store.scopedWorkers.length }} 位人員
        </div>
      </div>
    </div>

    <!-- Workers Table -->
    <div class="ss-card">
      <q-table
        flat
        class="ss-table-clean"
        :rows="filteredWorkers"
        :columns="columns"
        row-key="id"
        :pagination="{ rowsPerPage: 12 }"
      >
        <template #body-cell-name="props">
          <q-td :props="props">
            <div class="text-weight-bold text-primary cursor-pointer" @click="openDetail(props.row)">
              {{ props.row.name }}
            </div>
            <div class="text-caption text-grey-6 ss-mono">{{ props.row.employeeCode }}</div>
          </q-td>
        </template>

        <template #body-cell-contractor="props">
          <q-td :props="props">
            <div>{{ store.getContractorName(props.row.contractorId) }}</div>
            <div class="text-caption text-grey-6">{{ props.row.trade }} · {{ store.getZoneCode(props.row.zoneId) }}</div>
          </q-td>
        </template>

        <template #body-cell-qualifications="props">
          <q-td :props="props">
            <div class="row q-gutter-xs items-center">
              <q-badge
                v-for="sc in getWorkerActiveSkillCerts(props.row.id)"
                :key="sc.id"
                color="primary"
                outline
                :label="`${PERMIT_WORK_TYPE_META[sc.workType].label.replace('作業', '')}:${store.getWorkRoleName(sc.workRoleId)}`"
              />
              <q-badge
                v-if="hasWorkerExamFailed(props.row.id)"
                color="negative"
                label="測驗未通過"
              />
              <span
                v-if="getWorkerActiveSkillCerts(props.row.id).length === 0 && !hasWorkerExamFailed(props.row.id)"
                class="text-caption text-grey-6"
              >
                未取得高風險作業認證
              </span>
            </div>
          </q-td>
        </template>

        <template #body-cell-entryStatus="props">
          <q-td :props="props">
            <div class="row items-center q-gutter-xs">
              <StatusBadge
                :label="WORKER_ENTRY_STATUS_META[props.row.entryStatus as WorkerEntryStatus].label"
                :bg-hex="WORKER_ENTRY_STATUS_META[props.row.entryStatus as WorkerEntryStatus].bgHex"
                :text-hex="WORKER_ENTRY_STATUS_META[props.row.entryStatus as WorkerEntryStatus].textHex"
              />
            </div>
            <div class="text-caption text-grey-6 ss-mono" style="font-size: 11px">
              {{ getWorkerCardLabel(props.row.id) }}
            </div>
          </q-td>
        </template>

        <template #body-cell-attendance="props">
          <q-td :props="props">
            <div v-if="props.row.isOnSite">
              <q-badge color="positive" label="在場中" class="q-mr-xs" />
              <span class="text-caption ss-mono text-grey-7">{{ formatDateTime(props.row.todayCheckInAt).slice(11) }}</span>
            </div>
            <div v-else class="text-caption text-grey-6">
              {{ props.row.todayCheckOutAt ? `已離場 ${formatDateTime(props.row.todayCheckOutAt).slice(11)}` : '未進場' }}
            </div>
          </q-td>
        </template>

        <template #body-cell-actions="props">
          <q-td :props="props" class="text-right no-wrap">
            <q-btn
              v-if="auth.canManageWorkers"
              flat
              dense
              size="sm"
              :color="props.row.isOnSite ? 'amber-9' : 'positive'"
              :icon="props.row.isOnSite ? 'logout' : 'login'"
              :label="props.row.isOnSite ? '離場' : '進場'"
              @click="handleAttendance(props.row)"
            />
            <q-btn flat dense size="sm" color="secondary" icon="qr_code_2" @click="openQr(props.row)">
              <q-tooltip>QR 識別證</q-tooltip>
            </q-btn>
            <q-btn flat dense size="sm" color="primary" icon="visibility" @click="openDetail(props.row)">
              <q-tooltip>資格與詳情</q-tooltip>
            </q-btn>
            <q-btn
              v-if="auth.canManageWorkers"
              flat
              dense
              size="sm"
              color="grey-8"
              icon="edit"
              @click="openEditWorker(props.row)"
            >
              <q-tooltip>編輯人員</q-tooltip>
            </q-btn>
          </q-td>
        </template>
      </q-table>
    </div>

    <!-- Worker Create/Edit Dialog -->
    <q-dialog v-model="formOpen" persistent>
      <q-card style="width: 600px; max-width: 95vw">
        <q-card-section class="row items-center justify-between bg-grey-1 q-py-sm">
          <div class="text-subtitle1 text-weight-bold">
            {{ editingWorkerId ? '編輯施工人員資料' : '新增施工人員' }}
          </div>
          <q-btn flat round dense icon="close" v-close-popup />
        </q-card-section>
        <q-separator />

        <q-form @submit.prevent="submitWorkerForm">
          <q-card-section class="row q-col-gutter-md">
            <div class="col-12 col-sm-6">
              <q-input v-model="workerForm.name" outlined dense label="人員姓名 *" :rules="[(v) => !!v?.trim() || '必填']" />
            </div>
            <div class="col-12 col-sm-6">
              <q-input v-model="workerForm.employeeCode" outlined dense label="工號（留空自動產生）" />
            </div>
            <div class="col-12 col-sm-6">
              <q-select
                v-model="workerForm.contractorId"
                :options="store.scopedContractors.map((c) => ({ label: c.companyName, value: c.id }))"
                emit-value
                map-options
                outlined
                dense
                :disable="auth.isContractor"
                label="所屬承攬商 *"
              />
            </div>
            <div class="col-12 col-sm-6">
              <q-select
                v-model="workerForm.zoneId"
                :options="store.zones.map((z) => ({ label: z.name, value: z.id }))"
                emit-value
                map-options
                outlined
                dense
                label="主要施工工區 *"
              />
            </div>
            <div class="col-12 col-sm-6">
              <q-input v-model="workerForm.trade" outlined dense label="工種 *" :rules="[(v) => !!v?.trim() || '必填']" />
            </div>
            <div class="col-12 col-sm-6">
              <q-select
                v-model="workerForm.entryStatus"
                :options="entryStatusOptions"
                emit-value
                map-options
                outlined
                dense
                label="進場資格狀態 *"
              />
            </div>
            <div class="col-12 col-sm-6">
              <q-input v-model="workerForm.phone" outlined dense label="聯絡電話" />
            </div>
            <div class="col-12 col-sm-6">
              <q-input v-model="workerForm.emergencyContact" outlined dense label="緊急聯絡人" />
            </div>
          </q-card-section>
          <q-separator />
          <q-card-actions align="right" class="q-pa-md">
            <q-btn flat label="取消" v-close-popup />
            <q-btn unelevated color="primary" type="submit" :loading="saving" label="儲存人員資料" />
          </q-card-actions>
        </q-form>
      </q-card>
    </q-dialog>

    <!-- Worker Detail & Certificates/Trainings Dialog -->
    <q-dialog v-model="detailOpen">
      <q-card v-if="selectedWorker" style="width: 780px; max-width: 95vw">
        <q-card-section class="row items-center justify-between bg-grey-1 q-py-sm">
          <div>
            <div class="row items-center q-gutter-sm">
              <span class="text-subtitle1 text-weight-bold">{{ selectedWorker.name }}</span>
              <StatusBadge
                :label="WORKER_ENTRY_STATUS_META[selectedWorker.entryStatus].label"
                :bg-hex="WORKER_ENTRY_STATUS_META[selectedWorker.entryStatus].bgHex"
                :text-hex="WORKER_ENTRY_STATUS_META[selectedWorker.entryStatus].textHex"
              />
            </div>
            <div class="text-caption text-grey-7">
              {{ store.getContractorName(selectedWorker.contractorId) }} · {{ selectedWorker.trade }} · {{ selectedWorker.employeeCode }}
            </div>
          </div>
          <q-btn flat round dense icon="close" v-close-popup />
        </q-card-section>
        <q-separator />

        <q-card-section class="q-gutter-md" style="max-height: 70vh; overflow-y: auto">
          <!-- Clear Separation: Access Card Eligibility vs High-Risk Work Skill Certifications (Scenario E) -->
          <div class="row q-col-gutter-sm">
            <div class="col-12 col-sm-6">
              <div class="q-pa-sm rounded-borders bg-grey-1" style="border: 1px solid #e2e8f0">
                <div class="text-caption text-weight-bold text-grey-8 q-mb-xs">工作證與進場資格（獨立判定）</div>
                <div class="row items-center q-gutter-xs q-mb-xs">
                  <q-badge
                    :color="selectedWorkerAccess?.status === 'ELIGIBLE' ? 'positive' : 'negative'"
                    :label="selectedWorkerAccess?.status === 'ELIGIBLE' ? '符合進場條件' : '不符合進場條件'"
                  />
                  <span class="text-caption ss-mono text-grey-7">{{ selectedWorkerAccess?.cardNo || '無有效工作證' }}</span>
                </div>
                <div v-if="selectedWorkerAccess?.reasons.length" class="text-caption text-negative">
                  原因：{{ selectedWorkerAccess.reasons.join('；') }}
                </div>
                <div v-else class="text-caption text-grey-7">
                  可進入授權工區，但不等同具備高風險作業資格。
                </div>
              </div>
            </div>
            <div class="col-12 col-sm-6">
              <div class="q-pa-sm rounded-borders bg-grey-1" style="border: 1px solid #e2e8f0">
                <div class="row items-center justify-between q-mb-xs">
                  <span class="text-caption text-weight-bold text-grey-8">高風險作業數位技能認證（獨立判定）</span>
                  <q-btn flat dense size="xs" color="primary" label="前往訓練認證" to="/training" />
                </div>
                <div class="row q-gutter-xs" v-if="getWorkerActiveSkillCerts(selectedWorker.id).length">
                  <q-badge
                    v-for="sc in getWorkerActiveSkillCerts(selectedWorker.id)"
                    :key="sc.id"
                    color="primary"
                    :label="`${PERMIT_WORK_TYPE_META[sc.workType].label}·${store.getWorkRoleName(sc.workRoleId)}`"
                  />
                </div>
                <div v-else class="text-caption text-warning">
                  尚未取得任何高風險作業數位技能認證（不得指派高風險作業）。
                </div>
              </div>
            </div>
          </div>

          <!-- Certificates -->
          <div>
            <div class="row items-center justify-between q-mb-xs">
              <div class="ss-section-title">特殊作業證照紀錄</div>
              <q-btn
                v-if="auth.canManageWorkers"
                flat
                dense
                size="sm"
                color="primary"
                icon="add"
                label="新增證照"
                @click="addCertOpen = true"
              />
            </div>
            <q-list dense bordered separator class="rounded-borders" v-if="selectedWorkerCerts.length">
              <q-item v-for="cert in selectedWorkerCerts" :key="cert.id">
                <q-item-section>
                  <q-item-label class="text-weight-medium">{{ cert.certificateName }}</q-item-label>
                  <q-item-label caption>
                    證號：{{ cert.certificateNo }} · 發證：{{ cert.issuedDate }} · 效期：{{ cert.expiryDate || '無固定到期日（依可設定規則）' }}
                  </q-item-label>
                </q-item-section>
                <q-item-section side>
                  <q-badge
                    :color="certBadgeColor(cert.expiryDate, cert.ruleId)"
                    :label="certBadgeLabel(cert.expiryDate, cert.ruleId)"
                  />
                </q-item-section>
              </q-item>
            </q-list>
            <div v-else class="text-caption text-grey-6 q-pa-sm bg-grey-1 rounded-borders">尚無登錄特殊作業證照</div>
          </div>

          <!-- Trainings -->
          <div>
            <div class="row items-center justify-between q-mb-xs">
              <div class="ss-section-title">教育訓練紀錄</div>
              <q-btn
                v-if="auth.canManageWorkers"
                flat
                dense
                size="sm"
                color="primary"
                icon="add"
                label="新增訓練"
                @click="addTrnOpen = true"
              />
            </div>
            <q-list dense bordered separator class="rounded-borders" v-if="selectedWorkerTrainings.length">
              <q-item v-for="trn in selectedWorkerTrainings" :key="trn.id">
                <q-item-section>
                  <q-item-label class="text-weight-medium">{{ trn.courseName }}</q-item-label>
                  <q-item-label caption>
                    時數：{{ trn.hours }}h · 完成日：{{ trn.completedDate || '尚未完成' }} · 有效期限：{{ trn.expiryDate || '無固定到期日' }}
                  </q-item-label>
                </q-item-section>
                <q-item-section side>
                  <q-badge
                    :color="trn.status === 'PENDING' ? 'warning' : certBadgeColor(trn.expiryDate, trn.ruleId)"
                    :label="trn.status === 'PENDING' ? '待補訓練' : certBadgeLabel(trn.expiryDate, trn.ruleId)"
                  />
                </q-item-section>
              </q-item>
            </q-list>
            <div v-else class="text-caption text-grey-6 q-pa-sm bg-grey-1 rounded-borders">尚無教育訓練紀錄</div>
          </div>
        </q-card-section>
      </q-card>
    </q-dialog>

    <!-- Add Certificate Mini Dialog -->
    <q-dialog v-model="addCertOpen">
      <q-card style="width: 460px; max-width: 92vw">
        <q-card-section class="text-subtitle1 text-weight-bold">新增特殊作業證照</q-card-section>
        <q-form @submit.prevent="submitAddCert">
          <q-card-section class="q-gutter-sm">
            <q-select
              v-model="certForm.ruleId"
              :options="certRuleOptions"
              emit-value
              map-options
              outlined
              dense
              label="證照資格規則 *"
            />
            <q-input v-model="certForm.certificateNo" outlined dense label="證照編號 *" :rules="[(v) => !!v?.trim() || '必填']" />
            <q-input v-model="certForm.issuedDate" type="date" outlined dense label="發證日期" />
            <q-input v-model="certForm.expiryDate" type="date" outlined dense label="有效期限（若規則無固定效期可留空）" />
          </q-card-section>
          <q-card-actions align="right" class="q-pa-md">
            <q-btn flat label="取消" v-close-popup />
            <q-btn unelevated color="primary" type="submit" label="新增證照" />
          </q-card-actions>
        </q-form>
      </q-card>
    </q-dialog>

    <!-- Add Training Mini Dialog -->
    <q-dialog v-model="addTrnOpen">
      <q-card style="width: 460px; max-width: 92vw">
        <q-card-section class="text-subtitle1 text-weight-bold">新增教育訓練紀錄</q-card-section>
        <q-form @submit.prevent="submitAddTrn">
          <q-card-section class="q-gutter-sm">
            <q-select
              v-model="trnForm.ruleId"
              :options="trnRuleOptions"
              emit-value
              map-options
              outlined
              dense
              label="訓練課程規則 *"
            />
            <q-input v-model="trnForm.completedDate" type="date" outlined dense label="完成日期" />
            <q-input v-model="trnForm.expiryDate" type="date" outlined dense label="有效期限（依規則選填）" />
            <q-input v-model.number="trnForm.hours" type="number" outlined dense label="訓練時數" />
          </q-card-section>
          <q-card-actions align="right" class="q-pa-md">
            <q-btn flat label="取消" v-close-popup />
            <q-btn unelevated color="primary" type="submit" label="新增訓練紀錄" />
          </q-card-actions>
        </q-form>
      </q-card>
    </q-dialog>

    <WorkerQrModal v-model="qrOpen" :worker="qrWorker" />
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useQuasar, type QTableColumn } from 'quasar';
import type { Worker, WorkerEntryStatus } from '@/types';
import { useAuthStore } from '@/stores/authStore';
import { usePlatformStore } from '@/stores/platformStore';
import {
  ACCESS_CARD_TYPE_LABELS,
  PERMIT_WORK_TYPE_META,
  WORKER_ENTRY_STATUS_META,
} from '@/constants/safety';
import { evaluateRecordExpiry } from '@/utils/qualification';
import { formatDateTime, offsetDateOnly } from '@/utils/date';
import PageHeader from '@/components/common/PageHeader.vue';
import StatusBadge from '@/components/common/StatusBadge.vue';
import WorkerQrModal from './WorkerQrModal.vue';

const $q = useQuasar();
const route = useRoute();
const auth = useAuthStore();
const store = usePlatformStore();

const searchText = ref('');
const contractorFilter = ref('ALL');
const statusFilter = ref('ALL');
const onlyOnSite = ref(false);
const onlyIssueWorkers = ref(false);

watch(
  () => route.query,
  (q) => {
    onlyOnSite.value = q.onSite === '1';
    onlyIssueWorkers.value = q.issue === '1';
    if (typeof q.contractorId === 'string' && q.contractorId) {
      contractorFilter.value = q.contractorId;
    }
  },
  { immediate: true }
);

const formOpen = ref(false);
const editingWorkerId = ref<string | null>(null);
const saving = ref(false);

const detailOpen = ref(false);
const selectedWorkerId = ref<string | null>(null);
const qrOpen = ref(false);
const qrWorker = ref<Worker | null>(null);

const addCertOpen = ref(false);
const addTrnOpen = ref(false);

const workerForm = reactive({
  employeeCode: '',
  name: '',
  contractorId: 'CTR-001',
  trade: '',
  zoneId: 'ZONE-A',
  phone: '',
  emergencyContact: '',
  entryStatus: 'QUALIFIED' as WorkerEntryStatus,
});

const certForm = reactive({
  ruleId: 'RULE-CERT-HOTWORK',
  certificateNo: '',
  issuedDate: offsetDateOnly(-30),
  expiryDate: offsetDateOnly(730),
});

const trnForm = reactive({
  ruleId: 'RULE-TRN-GENERAL',
  completedDate: offsetDateOnly(0),
  expiryDate: offsetDateOnly(365),
  hours: 6,
});

const columns: QTableColumn[] = [
  { name: 'name', label: '姓名 / 工號', field: 'name', align: 'left', sortable: true },
  { name: 'contractor', label: '承攬商 / 工種', field: 'contractorId', align: 'left' },
  { name: 'qualifications', label: '特殊作業資格', field: 'id', align: 'left' },
  { name: 'entryStatus', label: '進場資格狀態', field: 'entryStatus', align: 'left' },
  { name: 'attendance', label: '今日進出狀態', field: 'isOnSite', align: 'left' },
  { name: 'actions', label: '操作', field: 'id', align: 'right' },
];

const entryStatusOptions = (Object.keys(WORKER_ENTRY_STATUS_META) as WorkerEntryStatus[]).map((s) => ({
  label: WORKER_ENTRY_STATUS_META[s].label,
  value: s,
}));

const statusFilterOptions = [{ label: '全部狀態', value: 'ALL' }, ...entryStatusOptions];

const contractorFilterOptions = computed(() => [
  { label: '全部承攬商', value: 'ALL' },
  ...store.scopedContractors.map((c) => ({ label: c.companyName, value: c.id })),
]);

const certRuleOptions = computed(() =>
  store.qualificationRules
    .filter((r) => r.category === 'CERTIFICATE')
    .map((r) => ({ label: r.name, value: r.id }))
);

const trnRuleOptions = computed(() =>
  store.qualificationRules
    .filter((r) => r.category === 'TRAINING')
    .map((r) => ({ label: r.name, value: r.id }))
);

const onSiteCount = computed(() => store.scopedWorkers.filter((w) => w.isOnSite).length);

const alertSummary = computed(() => {
  const workerIds = new Set(store.scopedWorkers.map((w) => w.id));
  const expiredOrBlocked = store.scopedWorkers.filter((w) => w.entryStatus !== 'QUALIFIED').length;
  const expiringSoon =
    store.certificates.filter((c) => {
      if (!workerIds.has(c.workerId)) return false;
      const rule = store.qualificationRules.find((r) => r.id === c.ruleId);
      return evaluateRecordExpiry(c.expiryDate, rule) === 'EXPIRING_SOON';
    }).length +
    store.trainings.filter((t) => {
      if (!workerIds.has(t.workerId)) return false;
      const rule = store.qualificationRules.find((r) => r.id === t.ruleId);
      return evaluateRecordExpiry(t.expiryDate, rule) === 'EXPIRING_SOON';
    }).length;
  return { expiredOrBlocked, expiringSoon, total: expiredOrBlocked + expiringSoon };
});

const filteredWorkers = computed(() => {
  const kw = searchText.value.trim().toLowerCase();
  return store.scopedWorkers.filter((w) => {
    if (onlyOnSite.value && !w.isOnSite) return false;
    if (onlyIssueWorkers.value) {
      const access = store.evaluateAccess(w.id);
      const hasFailed = hasWorkerExamFailed(w.id);
      const isAbnormal = w.entryStatus !== 'QUALIFIED' || (access && access.status !== 'ELIGIBLE') || hasFailed;
      if (!isAbnormal) return false;
    }
    if (contractorFilter.value !== 'ALL' && w.contractorId !== contractorFilter.value) return false;
    if (statusFilter.value !== 'ALL' && w.entryStatus !== statusFilter.value) return false;
    if (!kw) return true;
    return (
      w.name.toLowerCase().includes(kw) ||
      w.employeeCode.toLowerCase().includes(kw) ||
      w.trade.toLowerCase().includes(kw)
    );
  });
});

const selectedWorker = computed(() =>
  selectedWorkerId.value ? store.workers.find((w) => w.id === selectedWorkerId.value) ?? null : null
);
const selectedWorkerAccess = computed(() =>
  selectedWorkerId.value ? store.evaluateAccess(selectedWorkerId.value) : null
);
const selectedWorkerCerts = computed(() =>
  selectedWorkerId.value ? store.certificates.filter((c) => c.workerId === selectedWorkerId.value) : []
);
const selectedWorkerTrainings = computed(() =>
  selectedWorkerId.value ? store.trainings.filter((t) => t.workerId === selectedWorkerId.value) : []
);

function getWorkerActiveSkillCerts(workerId: string) {
  return store.skillCertifications.filter((sc) => sc.workerId === workerId && sc.status === 'ACTIVE');
}

function hasWorkerExamFailed(workerId: string) {
  return store.trainingEnrollments.some((e) => e.workerId === workerId && e.status === 'EXAM_FAILED');
}

function getWorkerCardLabel(workerId: string) {
  const card = store.accessCards.find((c) => c.workerId === workerId);
  if (!card) return '尚未核發工作證';
  return `${ACCESS_CARD_TYPE_LABELS[card.cardType]} · ${card.cardNo}`;
}

function certBadgeColor(expiryDate: string | null, ruleId: string) {
  const rule = store.qualificationRules.find((r) => r.id === ruleId);
  const st = evaluateRecordExpiry(expiryDate, rule);
  if (st === 'EXPIRED') return 'negative';
  if (st === 'EXPIRING_SOON') return 'warning';
  return 'positive';
}

function certBadgeLabel(expiryDate: string | null, ruleId: string) {
  const rule = store.qualificationRules.find((r) => r.id === ruleId);
  const st = evaluateRecordExpiry(expiryDate, rule);
  if (st === 'EXPIRED') return '已逾期';
  if (st === 'EXPIRING_SOON') return '即將到期';
  return '有效';
}

function openDetail(w: Worker) {
  selectedWorkerId.value = w.id;
  detailOpen.value = true;
}

function openQr(w: Worker) {
  qrWorker.value = w;
  qrOpen.value = true;
}

function openCreateWorker() {
  editingWorkerId.value = null;
  Object.assign(workerForm, {
    employeeCode: '',
    name: '',
    contractorId: auth.isContractor ? auth.activeContractorId : store.contractors[0]?.id || 'CTR-001',
    trade: '',
    zoneId: auth.activeZoneId !== 'ALL' ? auth.activeZoneId : 'ZONE-A',
    phone: '',
    emergencyContact: '',
    entryStatus: 'QUALIFIED',
  });
  formOpen.value = true;
}

function openEditWorker(w: Worker) {
  editingWorkerId.value = w.id;
  Object.assign(workerForm, {
    employeeCode: w.employeeCode,
    name: w.name,
    contractorId: w.contractorId,
    trade: w.trade,
    zoneId: w.zoneId,
    phone: w.phone,
    emergencyContact: w.emergencyContact,
    entryStatus: w.entryStatus,
  });
  formOpen.value = true;
}

async function submitWorkerForm() {
  saving.value = true;
  try {
    if (editingWorkerId.value) {
      await store.updateWorker(editingWorkerId.value, { ...workerForm });
      $q.notify({ type: 'positive', message: '已更新人員資料' });
    } else {
      await store.createWorker({
        siteId: auth.activeSiteId,
        employeeCode: workerForm.employeeCode,
        name: workerForm.name,
        contractorId: workerForm.contractorId,
        trade: workerForm.trade,
        zoneId: workerForm.zoneId,
        phone: workerForm.phone,
        emergencyContact: workerForm.emergencyContact,
        entryStatus: workerForm.entryStatus,
        isOnSite: false,
        todayCheckInAt: null,
        todayCheckOutAt: null,
      });
      $q.notify({ type: 'positive', message: '已新增施工人員' });
    }
    formOpen.value = false;
  } catch (err) {
    $q.notify({ type: 'negative', message: err instanceof Error ? err.message : '操作失敗' });
  } finally {
    saving.value = false;
  }
}

async function handleAttendance(w: Worker) {
  const action = w.isOnSite ? 'CHECK_OUT' : 'CHECK_IN';
  try {
    await store.toggleWorkerAttendance(w.id, action);
    $q.notify({
      type: 'positive',
      message: `${w.name} 已完成${action === 'CHECK_IN' ? '模擬進場' : '模擬離場'}登記`,
    });
  } catch (err) {
    $q.notify({ type: 'negative', message: err instanceof Error ? err.message : '進出登記失敗' });
  }
}

async function submitAddCert() {
  if (!selectedWorker.value) return;
  const rule = store.qualificationRules.find((r) => r.id === certForm.ruleId);
  try {
    await store.addWorkerCertificate({
      workerId: selectedWorker.value.id,
      ruleId: certForm.ruleId,
      certificateName: rule?.name || '特殊作業證照',
      certificateNo: certForm.certificateNo,
      issuer: '職安技能檢定示範中心',
      issuedDate: certForm.issuedDate,
      expiryDate: certForm.expiryDate || null,
      status: 'VALID',
    });
    $q.notify({ type: 'positive', message: '已新增特殊作業證照紀錄' });
    addCertOpen.value = false;
    certForm.certificateNo = '';
  } catch (err) {
    $q.notify({ type: 'negative', message: err instanceof Error ? err.message : '新增失敗' });
  }
}

async function submitAddTrn() {
  if (!selectedWorker.value) return;
  const rule = store.qualificationRules.find((r) => r.id === trnForm.ruleId);
  try {
    await store.addWorkerTraining({
      workerId: selectedWorker.value.id,
      ruleId: trnForm.ruleId,
      courseName: rule?.name || '安全衛生訓練',
      trainer: '工安訓練室（示範）',
      completedDate: trnForm.completedDate || null,
      expiryDate: trnForm.expiryDate || null,
      hours: trnForm.hours,
      status: trnForm.completedDate ? 'COMPLETED' : 'PENDING',
    });
    $q.notify({ type: 'positive', message: '已新增教育訓練紀錄' });
    addTrnOpen.value = false;
  } catch (err) {
    $q.notify({ type: 'negative', message: err instanceof Error ? err.message : '新增失敗' });
  }
}
</script>

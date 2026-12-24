<template>
  <div class="ss-page">
    <PageHeader
      title="安全巡檢與缺失改善 (Inspections & Defects)"
      subtitle="完整閉環管理：現場巡檢發現異常 → 一鍵轉缺失案件 → 指派承攬商改善（IndexedDB 改善前後照片）→ 工安複查結案"
    >
      <template #actions>
        <q-btn
          v-if="auth.canCreateInspectionOrDefect"
          outline
          color="primary"
          icon="playlist_add_check"
          label="新增安全巡檢"
          @click="openCreateInspection"
        />
        <q-btn
          v-if="auth.canCreateInspectionOrDefect"
          unelevated
          color="primary"
          icon="add_alert"
          label="直接通報缺失"
          @click="openCreateDefect"
        />
      </template>
    </PageHeader>

    <div class="ss-card q-mb-md">
      <q-tabs v-model="mainTab" dense align="left" active-color="primary" indicator-color="primary" class="q-px-md">
        <q-tab name="defects" :label="`缺失改善閉環 (${store.scopedDefects.length})`" icon="report_problem" />
        <q-tab name="inspections" :label="`安全巡檢紀錄 (${store.scopedInspections.length})`" icon="fact_check" />
      </q-tabs>
    </div>

    <!-- TAB 1: DEFECTS (List & Kanban Toggle) -->
    <div v-if="mainTab === 'defects'">
      <div class="ss-card q-pa-md q-mb-md">
        <div class="row q-col-gutter-sm items-center">
          <div class="col-12 col-sm-4 col-md-3">
            <q-input v-model="defectSearch" outlined dense clearable placeholder="搜尋編號、描述、位置...">
              <template #prepend><q-icon name="search" /></template>
            </q-input>
          </div>
          <div class="col-6 col-sm-3 col-md-2">
            <q-select
              v-model="riskFilter"
              :options="riskFilterOptions"
              emit-value
              map-options
              outlined
              dense
              label="風險等級"
            />
          </div>
          <div class="col-6 col-sm-3 col-md-2">
            <q-select
              v-model="defectStatusFilter"
              :options="defectStatusOptions"
              emit-value
              map-options
              outlined
              dense
              label="流程狀態"
            />
          </div>
          <div class="col-auto">
            <q-checkbox v-model="onlyOverdue" dense color="negative" label="僅看已逾期" />
          </div>
          <q-space />
          <div class="col-auto">
            <q-btn-toggle
              v-model="defectView"
              no-caps
              dense
              unelevated
              toggle-color="primary"
              color="grey-2"
              text-color="grey-8"
              :options="[
                { label: '列表', value: 'list', icon: 'view_list' },
                { label: 'Kanban 看板', value: 'kanban', icon: 'view_kanban' },
              ]"
            />
          </div>
        </div>
      </div>

      <!-- List Mode -->
      <div v-if="defectView === 'list'" class="ss-card">
        <q-table
          flat
          class="ss-table-clean"
          :rows="filteredDefects"
          :columns="defectColumns"
          row-key="id"
          :pagination="{ rowsPerPage: 10 }"
        >
          <template #body-cell-defectNo="props">
            <q-td :props="props">
              <div class="ss-mono text-weight-bold text-primary cursor-pointer" @click="openDefectDetail(props.row.id)">
                {{ props.row.defectNo }}
              </div>
              <q-badge v-if="isDefectOverdue(props.row)" color="negative" label="已逾期" class="q-mt-xs" />
            </q-td>
          </template>
          <template #body-cell-description="props">
            <q-td :props="props">
              <div class="text-weight-medium cursor-pointer" @click="openDefectDetail(props.row.id)">
                {{ props.row.description }}
              </div>
              <div class="text-caption text-grey-6">
                {{ DEFECT_TYPE_LABELS[props.row.defectType as DefectType] }} · {{ store.getZoneCode(props.row.zoneId) }} {{ props.row.locationDetail }}
              </div>
            </q-td>
          </template>
          <template #body-cell-riskLevel="props">
            <q-td :props="props"><RiskBadge :level="props.row.riskLevel" /></q-td>
          </template>
          <template #body-cell-contractor="props">
            <q-td :props="props">
              <div>{{ store.getContractorName(props.row.contractorId) }}</div>
              <div class="text-caption text-grey-6">責任人：{{ props.row.responsiblePerson || '未指派' }}</div>
            </q-td>
          </template>
          <template #body-cell-dueDate="props">
            <q-td :props="props" class="ss-mono text-caption" :class="isDefectOverdue(props.row) ? 'text-negative text-weight-bold' : ''">
              {{ props.row.dueDate }}
            </q-td>
          </template>
          <template #body-cell-status="props">
            <q-td :props="props">
              <StatusBadge
                :label="DEFECT_STATUS_META[props.row.status as DefectStatus].label"
                :bg-hex="DEFECT_STATUS_META[props.row.status as DefectStatus].bgHex"
                :text-hex="DEFECT_STATUS_META[props.row.status as DefectStatus].textHex"
              />
            </q-td>
          </template>
          <template #body-cell-actions="props">
            <q-td :props="props" class="text-right">
              <q-btn flat dense size="sm" color="primary" icon="open_in_new" label="處理 / 複查" @click="openDefectDetail(props.row.id)" />
            </q-td>
          </template>
        </q-table>
      </div>

      <!-- Kanban Mode -->
      <div v-else class="row q-col-gutter-sm">
        <div v-for="col in kanbanColumns" :key="col.status" class="col-12 col-sm-6 col-lg">
          <div class="ss-card q-pa-sm bg-grey-1 full-height">
            <div class="row items-center justify-between q-pa-xs q-mb-sm">
              <StatusBadge
                :label="DEFECT_STATUS_META[col.status].label"
                :bg-hex="DEFECT_STATUS_META[col.status].bgHex"
                :text-hex="DEFECT_STATUS_META[col.status].textHex"
              />
              <span class="text-caption text-weight-bold text-grey-7">{{ col.items.length }} 案</span>
            </div>
            <div class="q-gutter-sm">
              <div
                v-for="def in col.items"
                :key="def.id"
                class="ss-card q-pa-sm cursor-pointer ss-kanban-card"
                @click="openDefectDetail(def.id)"
              >
                <div class="row items-center justify-between q-mb-xs">
                  <span class="ss-mono text-caption text-weight-bold text-primary">{{ def.defectNo }}</span>
                  <RiskBadge :level="def.riskLevel" />
                </div>
                <div class="text-body2 text-weight-medium q-mb-xs">{{ def.description }}</div>
                <div class="text-caption text-grey-6">
                  {{ store.getContractorName(def.contractorId).slice(0, 8) }} · {{ store.getZoneCode(def.zoneId) }}
                </div>
                <div class="row items-center justify-between q-mt-xs">
                  <span class="text-caption ss-mono text-grey-7">期限 {{ def.dueDate }}</span>
                  <q-badge v-if="isDefectOverdue(def)" color="negative" label="已逾期" />
                </div>
              </div>
              <div v-if="col.items.length === 0" class="text-center text-caption text-grey-5 q-py-lg">無案件</div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- TAB 2: SAFETY INSPECTIONS -->
    <div v-else class="q-gutter-md">
      <div v-for="ins in store.scopedInspections" :key="ins.id" class="ss-card q-pa-md">
        <div class="row items-center justify-between q-mb-sm">
          <div>
            <span class="ss-mono text-subtitle2 text-weight-bold text-primary q-mr-sm">{{ ins.inspectionNo }}</span>
            <span class="text-body2 text-weight-bold">{{ store.getZoneName(ins.zoneId) }}</span>
            <q-badge outline color="blue-grey-7" :label="inspectionTypeLabel(ins.inspectionType)" class="q-ml-sm" />
          </div>
          <div class="text-caption text-grey-7">
            巡檢日期：{{ ins.inspectionDate }} · 巡檢員：{{ ins.inspectorName }}
            <span v-if="ins.contractorId"> · 受檢：{{ store.getContractorName(ins.contractorId) }}</span>
          </div>
        </div>

        <q-list dense bordered separator class="rounded-borders">
          <q-item v-for="item in ins.items" :key="item.id">
            <q-item-section>
              <q-item-label class="text-body2">
                <q-badge outline color="grey-7" :label="DEFECT_TYPE_LABELS[item.category]" class="q-mr-xs" />
                {{ item.itemName }}
              </q-item-label>
              <q-item-label v-if="item.abnormalDescription" caption class="text-negative">
                異常描述：{{ item.abnormalDescription }}
              </q-item-label>
            </q-item-section>
            <q-item-section side>
              <div class="row items-center q-gutter-xs">
                <q-badge
                  :color="item.result === 'NORMAL' ? 'positive' : item.result === 'ABNORMAL' ? 'negative' : 'grey-6'"
                  :label="item.result === 'NORMAL' ? '正常' : item.result === 'ABNORMAL' ? '異常' : '不適用'"
                />
                <q-btn
                  v-if="item.result === 'ABNORMAL' && !item.linkedDefectId && auth.canCreateInspectionOrDefect"
                  unelevated
                  dense
                  size="sm"
                  color="negative"
                  icon="forward"
                  label="轉缺失案件"
                  @click="openConvertDialog(ins, item)"
                />
                <q-btn
                  v-else-if="item.linkedDefectId"
                  flat
                  dense
                  size="sm"
                  color="primary"
                  label="檢視已轉缺失"
                  @click="openDefectDetail(item.linkedDefectId)"
                />
              </div>
            </q-item-section>
          </q-item>
        </q-list>
      </div>
    </div>

    <!-- Create Defect Dialog -->
    <q-dialog v-model="createDefectOpen" persistent>
      <q-card style="width: 720px; max-width: 95vw">
        <q-card-section class="row items-center justify-between bg-grey-1 q-py-sm">
          <div class="text-subtitle1 text-weight-bold">新增工安缺失案件</div>
          <q-btn flat round dense icon="close" v-close-popup />
        </q-card-section>
        <q-separator />
        <q-form @submit.prevent="submitCreateDefect">
          <q-card-section class="row q-col-gutter-md" style="max-height: 70vh; overflow-y: auto">
            <div class="col-12 col-sm-6">
              <q-select v-model="defectForm.zoneId" :options="store.zones.map((z) => ({ label: z.name, value: z.id }))" emit-value map-options outlined dense label="工區 *" />
            </div>
            <div class="col-12 col-sm-6">
              <q-input v-model="defectForm.locationDetail" outlined dense label="缺失位置 *" :rules="[(v) => !!v?.trim() || '必填']" />
            </div>
            <div class="col-12 col-sm-6">
              <q-select v-model="defectForm.defectType" :options="defectTypeOptions" emit-value map-options outlined dense label="缺失類型 *" />
            </div>
            <div class="col-12 col-sm-6">
              <q-select v-model="defectForm.riskLevel" :options="riskLevelOptions" emit-value map-options outlined dense label="風險等級 *" />
            </div>
            <div class="col-12">
              <q-input v-model="defectForm.description" type="textarea" rows="2" outlined dense label="缺失描述 *" :rules="[(v) => !!v?.trim() || '必填']" />
            </div>
            <div class="col-12 col-sm-6">
              <q-input v-model="defectForm.potentialHazard" outlined dense label="可能造成危害" />
            </div>
            <div class="col-12 col-sm-6">
              <q-input v-model="defectForm.immediateAction" outlined dense label="現場立即處置措施" />
            </div>
            <div class="col-12 row q-gutter-md">
              <q-checkbox v-model="defectForm.immediateIsolationApplied" dense color="negative" label="高風險處置：已立即隔離危險區域" />
              <q-checkbox v-model="defectForm.affectedWorkSuspended" dense color="negative" label="高風險處置：已暫停受影響之作業" />
            </div>
            <div class="col-12 col-sm-4">
              <q-select v-model="defectForm.contractorId" :options="store.contractors.map((c) => ({ label: c.companyName, value: c.id }))" emit-value map-options outlined dense label="責任承攬商 *" />
            </div>
            <div class="col-12 col-sm-4">
              <q-input v-model="defectForm.responsiblePerson" outlined dense label="責任人員" />
            </div>
            <div class="col-12 col-sm-4">
              <q-input v-model="defectForm.dueDate" type="date" outlined dense label="改善期限 *" />
            </div>
            <div class="col-12">
              <q-checkbox v-model="defectForm.assignImmediately" dense color="primary" label="建立後立即指派責任人員（狀態直接進入「已指派」）" />
            </div>
            <div class="col-12">
              <PhotoUploader v-model="defectForm.beforePhotoIds" label="缺失現場照片（改善前）" />
            </div>
          </q-card-section>
          <q-separator />
          <q-card-actions align="right" class="q-pa-md">
            <q-btn flat label="取消" v-close-popup />
            <q-btn unelevated color="primary" type="submit" :loading="saving" label="建立缺失案件" />
          </q-card-actions>
        </q-form>
      </q-card>
    </q-dialog>

    <!-- Create Safety Inspection Dialog -->
    <q-dialog v-model="createInspectionOpen" persistent>
      <q-card style="width: 760px; max-width: 95vw">
        <q-card-section class="row items-center justify-between bg-grey-1 q-py-sm">
          <div class="text-subtitle1 text-weight-bold">建立現場安全巡檢紀錄</div>
          <q-btn flat round dense icon="close" v-close-popup />
        </q-card-section>
        <q-separator />
        <q-form @submit.prevent="submitCreateInspection">
          <q-card-section class="q-gutter-md" style="max-height: 72vh; overflow-y: auto">
            <div class="row q-col-gutter-sm">
              <div class="col-12 col-sm-4">
                <q-input v-model="insForm.inspectionDate" type="date" outlined dense label="巡檢日期" />
              </div>
              <div class="col-12 col-sm-4">
                <q-select v-model="insForm.zoneId" :options="store.zones.map((z) => ({ label: z.name, value: z.id }))" emit-value map-options outlined dense label="巡檢工區" />
              </div>
              <div class="col-12 col-sm-4">
                <q-select v-model="insForm.contractorId" :options="store.contractors.map((c) => ({ label: c.companyName, value: c.id }))" emit-value map-options outlined dense clearable label="受檢承攬商" />
              </div>
            </div>

            <div class="text-subtitle2 text-weight-bold">巡檢項目清單（標記異常後可立即轉立缺失案件）</div>
            <q-list dense bordered separator class="rounded-borders">
              <q-item v-for="item in insForm.items" :key="item.id" class="column items-stretch q-py-sm">
                <div class="row items-center justify-between">
                  <div class="text-body2 text-weight-medium">{{ item.itemName }}</div>
                  <q-btn-toggle
                    v-model="item.result"
                    dense
                    unelevated
                    size="sm"
                    toggle-color="primary"
                    color="grey-2"
                    text-color="grey-8"
                    :options="[
                      { label: '正常', value: 'NORMAL' },
                      { label: '異常', value: 'ABNORMAL' },
                      { label: '不適用', value: 'NA' },
                    ]"
                  />
                </div>
                <q-input
                  v-if="item.result === 'ABNORMAL'"
                  v-model="item.abnormalDescription"
                  outlined
                  dense
                  class="q-mt-xs"
                  placeholder="請輸入異常詳細描述（例如：3F 管井開口護欄缺少中欄杆）..."
                />
              </q-item>
            </q-list>

            <PhotoUploader v-model="insForm.photoIds" label="巡檢現場照片" />
            <q-input v-model="insForm.summary" outlined dense label="巡檢總結備註" />
          </q-card-section>
          <q-separator />
          <q-card-actions align="right" class="q-pa-md">
            <q-btn flat label="取消" v-close-popup />
            <q-btn unelevated color="primary" type="submit" :loading="saving" label="儲存巡檢紀錄" />
          </q-card-actions>
        </q-form>
      </q-card>
    </q-dialog>

    <!-- Convert Inspection Abnormal Item to Defect Dialog -->
    <q-dialog v-model="convertOpen" persistent>
      <q-card style="width: 560px; max-width: 94vw">
        <q-card-section class="text-subtitle1 text-weight-bold bg-grey-1 q-py-sm">
          將巡檢異常項目轉為缺失改善案件
        </q-card-section>
        <q-separator />
        <q-form @submit.prevent="submitConvertToDefect">
          <q-card-section class="q-gutter-sm">
            <div class="text-body2 text-negative text-weight-medium">
              異常內容：{{ convertTarget?.item.abnormalDescription || convertTarget?.item.itemName }}
            </div>
            <q-select v-model="convertForm.contractorId" :options="store.contractors.map((c) => ({ label: c.companyName, value: c.id }))" emit-value map-options outlined dense label="指派責任承攬商 *" />
            <q-input v-model="convertForm.responsiblePerson" outlined dense label="責任人員 *" :rules="[(v) => !!v?.trim() || '必填']" />
            <q-input v-model="convertForm.locationDetail" outlined dense label="詳細位置 *" :rules="[(v) => !!v?.trim() || '必填']" />
            <div class="row q-col-gutter-sm">
              <div class="col-6">
                <q-select v-model="convertForm.riskLevel" :options="riskLevelOptions" emit-value map-options outlined dense label="風險等級" />
              </div>
              <div class="col-6">
                <q-input v-model="convertForm.dueDate" type="date" outlined dense label="改善期限" />
              </div>
            </div>
            <q-input v-model="convertForm.immediateAction" outlined dense label="立即處置措施" />
            <q-checkbox v-model="convertForm.immediateIsolationApplied" dense color="negative" label="已立即隔離現場" />
            <q-checkbox v-model="convertForm.affectedWorkSuspended" dense color="negative" label="已暫停受影響作業" />
          </q-card-section>
          <q-card-actions align="right" class="q-pa-md">
            <q-btn flat label="取消" v-close-popup />
            <q-btn unelevated color="negative" type="submit" :loading="saving" label="確認轉立缺失並指派" />
          </q-card-actions>
        </q-form>
      </q-card>
    </q-dialog>

    <DefectDetailDialog v-model="detailOpen" :defect-id="selectedDefectId" />
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useQuasar, type QTableColumn } from 'quasar';
import type {
  DefectStatus,
  DefectType,
  InspectionCheckItem,
  RiskLevel,
  SafetyInspection,
} from '@/types';
import { useAuthStore } from '@/stores/authStore';
import { usePlatformStore } from '@/stores/platformStore';
import { DEFECT_STATUS_META, DEFECT_TYPE_LABELS, RISK_LEVEL_META } from '@/constants/safety';
import { isDefectOverdue } from '@/utils/defectStateMachine';
import { offsetDateOnly, todayDateString } from '@/utils/date';
import PageHeader from '@/components/common/PageHeader.vue';
import StatusBadge from '@/components/common/StatusBadge.vue';
import RiskBadge from '@/components/common/RiskBadge.vue';
import PhotoUploader from '@/components/forms/PhotoUploader.vue';
import DefectDetailDialog from './DefectDetailDialog.vue';

const $q = useQuasar();
const route = useRoute();
const auth = useAuthStore();
const store = usePlatformStore();

const mainTab = ref<'defects' | 'inspections'>('defects');
const defectView = ref<'list' | 'kanban'>('list');
const defectSearch = ref('');
const riskFilter = ref('ALL');
const defectStatusFilter = ref('ALL');
const onlyOverdue = ref(false);
const onlyMajorOpen = ref(false);

watch(
  () => route.query,
  (q) => {
    onlyOverdue.value = q.overdue === '1';
    onlyMajorOpen.value = q.severity === 'MAJOR' && q.open === '1';
    if (q.severity === 'MAJOR' && q.open !== '1') {
      onlyMajorOpen.value = true;
    }
  },
  { immediate: true }
);

const detailOpen = ref(false);
const selectedDefectId = ref<string | null>(null);

const createDefectOpen = ref(false);
const createInspectionOpen = ref(false);
const convertOpen = ref(false);
const convertTarget = ref<{ ins: SafetyInspection; item: InspectionCheckItem } | null>(null);
const saving = ref(false);

const defectColumns: QTableColumn[] = [
  { name: 'defectNo', label: '缺失編號', field: 'defectNo', align: 'left', sortable: true },
  { name: 'description', label: '缺失描述與位置', field: 'description', align: 'left' },
  { name: 'riskLevel', label: '風險等級', field: 'riskLevel', align: 'left' },
  { name: 'contractor', label: '責任承攬商', field: 'contractorId', align: 'left' },
  { name: 'dueDate', label: '改善期限', field: 'dueDate', align: 'left', sortable: true },
  { name: 'status', label: '改善狀態', field: 'status', align: 'left' },
  { name: 'actions', label: '操作', field: 'id', align: 'right' },
];

const defectTypeOptions = (Object.keys(DEFECT_TYPE_LABELS) as DefectType[]).map((k) => ({
  label: DEFECT_TYPE_LABELS[k],
  value: k,
}));

const riskLevelOptions = (['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'] as RiskLevel[]).map((k) => ({
  label: RISK_LEVEL_META[k].label,
  value: k,
}));
const riskFilterOptions = [{ label: '全部風險', value: 'ALL' }, ...riskLevelOptions];

const defectStatusOptions = [
  { label: '全部狀態', value: 'ALL' },
  ...(Object.keys(DEFECT_STATUS_META) as DefectStatus[]).map((k) => ({
    label: DEFECT_STATUS_META[k].label,
    value: k,
  })),
];

const filteredDefects = computed(() => {
  const kw = defectSearch.value.trim().toLowerCase();
  return store.scopedDefects.filter((d) => {
    if (onlyMajorOpen.value && (d.status === 'CLOSED' || (d.riskLevel !== 'CRITICAL' && d.riskLevel !== 'HIGH'))) {
      return false;
    }
    if (riskFilter.value !== 'ALL' && d.riskLevel !== riskFilter.value) return false;
    if (defectStatusFilter.value !== 'ALL' && d.status !== defectStatusFilter.value) return false;
    if (onlyOverdue.value && !isDefectOverdue(d)) return false;
    if (!kw) return true;
    return (
      d.defectNo.toLowerCase().includes(kw) ||
      d.description.toLowerCase().includes(kw) ||
      d.locationDetail.toLowerCase().includes(kw)
    );
  });
});

const kanbanColumns = computed(() => {
  const statuses: DefectStatus[] = ['REPORTED', 'ASSIGNED', 'IN_PROGRESS', 'PENDING_REVIEW', 'CLOSED'];
  return statuses.map((st) => ({
    status: st,
    items: filteredDefects.value.filter((d) => d.status === st),
  }));
});

const defectForm = reactive({
  zoneId: 'ZONE-A',
  locationDetail: '',
  defectType: 'FALL_PROTECTION' as DefectType,
  riskLevel: 'HIGH' as RiskLevel,
  description: '',
  potentialHazard: '',
  immediateAction: '',
  immediateIsolationApplied: false,
  affectedWorkSuspended: false,
  contractorId: 'CTR-001',
  responsiblePerson: '王建國',
  dueDate: offsetDateOnly(2),
  assignImmediately: true,
  beforePhotoIds: [] as string[],
});

const insForm = reactive({
  inspectionDate: todayDateString(),
  zoneId: 'ZONE-A',
  contractorId: 'CTR-001' as string | null,
  inspectionType: 'DAILY_PATROL' as SafetyInspection['inspectionType'],
  items: [] as InspectionCheckItem[],
  photoIds: [] as string[],
  summary: '',
});

const convertForm = reactive({
  contractorId: 'CTR-001',
  responsiblePerson: '王建國',
  locationDetail: '',
  riskLevel: 'HIGH' as RiskLevel,
  dueDate: offsetDateOnly(2),
  immediateAction: '已現場拉設圍籬隔離並通知承攬商立即改善',
  immediateIsolationApplied: true,
  affectedWorkSuspended: false,
});

function inspectionTypeLabel(t: SafetyInspection['inspectionType']) {
  const map: Record<SafetyInspection['inspectionType'], string> = {
    DAILY_PATROL: '每日例行巡檢',
    SPECIAL_HIGH_RISK: '高風險專項巡檢',
    JOINT_AUDIT: '聯合工安稽核',
    PRE_WORK: '開工前查驗',
  };
  return map[t];
}

function openDefectDetail(id: string) {
  selectedDefectId.value = id;
  detailOpen.value = true;
}

function openCreateDefect() {
  Object.assign(defectForm, {
    zoneId: auth.activeZoneId !== 'ALL' ? auth.activeZoneId : 'ZONE-A',
    locationDetail: '',
    defectType: 'FALL_PROTECTION',
    riskLevel: 'HIGH',
    description: '',
    potentialHazard: '',
    immediateAction: '',
    immediateIsolationApplied: false,
    affectedWorkSuspended: false,
    contractorId: store.contractors[0]?.id || 'CTR-001',
    responsiblePerson: store.contractors[0]?.representative || '',
    dueDate: offsetDateOnly(2),
    assignImmediately: true,
    beforePhotoIds: [],
  });
  createDefectOpen.value = true;
}

async function submitCreateDefect() {
  saving.value = true;
  try {
    await store.createDefect({
      siteId: auth.activeSiteId,
      ...defectForm,
    });
    $q.notify({ type: 'positive', message: '已建立缺失案件，Dashboard 數據已同步更新' });
    createDefectOpen.value = false;
  } catch (err) {
    $q.notify({ type: 'negative', message: err instanceof Error ? err.message : '建立失敗' });
  } finally {
    saving.value = false;
  }
}

function openCreateInspection() {
  Object.assign(insForm, {
    inspectionDate: todayDateString(),
    zoneId: auth.activeZoneId !== 'ALL' ? auth.activeZoneId : 'ZONE-A',
    contractorId: store.contractors[0]?.id || null,
    inspectionType: 'DAILY_PATROL',
    photoIds: [],
    summary: '',
    items: [
      { id: 'I-1', category: 'FALL_PROTECTION', itemName: '開口護欄、安全網與臨邊防護完整性', result: 'NORMAL', abnormalDescription: '', linkedDefectId: null },
      { id: 'I-2', category: 'ELECTRICAL_HAZARD', itemName: '臨時用電配電箱、漏電斷路器與電線架高', result: 'NORMAL', abnormalDescription: '', linkedDefectId: null },
      { id: 'I-3', category: 'HOT_WORK', itemName: '動火區域滅火器配置、防火毯與監火員落實', result: 'NORMAL', abnormalDescription: '', linkedDefectId: null },
      { id: 'I-4', category: 'PPE', itemName: '現場施工人員安全帽、反光背心及安全帶佩戴', result: 'NORMAL', abnormalDescription: '', linkedDefectId: null },
      { id: 'I-5', category: 'HOUSEKEEPING', itemName: '逃生通道暢通與物料整理整頓', result: 'NORMAL', abnormalDescription: '', linkedDefectId: null },
    ],
  });
  createInspectionOpen.value = true;
}

async function submitCreateInspection() {
  saving.value = true;
  try {
    await store.createInspection({
      siteId: auth.activeSiteId,
      ...insForm,
    });
    $q.notify({ type: 'positive', message: '已儲存現場安全巡檢紀錄' });
    createInspectionOpen.value = false;
    mainTab.value = 'inspections';
  } catch (err) {
    $q.notify({ type: 'negative', message: err instanceof Error ? err.message : '儲存失敗' });
  } finally {
    saving.value = false;
  }
}

function openConvertDialog(ins: SafetyInspection, item: InspectionCheckItem) {
  convertTarget.value = { ins, item };
  const ctr = store.contractors.find((c) => c.id === ins.contractorId) || store.contractors[0];
  Object.assign(convertForm, {
    contractorId: ctr?.id || 'CTR-001',
    responsiblePerson: ctr?.representative || '',
    locationDetail: `${store.getZoneName(ins.zoneId)} 巡檢現場`,
    riskLevel: item.category === 'FALL_PROTECTION' || item.category === 'ELECTRICAL_HAZARD' ? 'HIGH' : 'MEDIUM',
    dueDate: offsetDateOnly(2),
    immediateAction: '已現場口頭告誡並拉設警示隔離',
    immediateIsolationApplied: item.category === 'FALL_PROTECTION',
    affectedWorkSuspended: false,
  });
  convertOpen.value = true;
}

async function submitConvertToDefect() {
  if (!convertTarget.value) return;
  saving.value = true;
  try {
    const defect = await store.convertInspectionItemToDefect(
      convertTarget.value.ins.id,
      convertTarget.value.item.id,
      { ...convertForm }
    );
    $q.notify({ type: 'positive', message: `已轉立缺失案件 ${defect.defectNo} 並指派責任承攬商` });
    convertOpen.value = false;
  } catch (err) {
    $q.notify({ type: 'negative', message: err instanceof Error ? err.message : '轉換失敗' });
  } finally {
    saving.value = false;
  }
}
</script>

<style scoped>
.ss-kanban-card {
  transition: border-color 0.15s ease;
}
.ss-kanban-card:hover {
  border-color: #0f766e;
}
</style>

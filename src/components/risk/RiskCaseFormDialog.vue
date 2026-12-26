<template>
  <q-dialog :model-value="modelValue" persistent @update:model-value="emit('update:modelValue', $event)">
    <q-card style="width: 900px; max-width: 96vw">
      <q-card-section class="row items-center justify-between q-pb-sm" style="border-bottom: 1px solid #e2e8f0">
        <div>
          <div class="text-subtitle1 text-weight-bold text-grey-10">
            {{ isEdit ? `編輯風險評估案件 (${editingCaseNo})` : '新增風險評估案件（Demo 沙盒）' }}
          </div>
          <div class="text-caption text-grey-6">
            所有新增與修改將安全保存於瀏覽器獨立 Demo 沙盒，不會寫入公開 D1 正式資料庫；歷史評估版本絕不覆蓋。
          </div>
        </div>
        <q-btn flat round dense icon="close" @click="emit('update:modelValue', false)" />
      </q-card-section>

      <q-form @submit.prevent="handleSubmit">
        <q-card-section class="q-gutter-md scroll" style="max-height: 74vh">
          <!-- A. 基本資料 -->
          <div class="q-pa-md rounded-borders bg-grey-1">
            <div class="text-subtitle2 text-weight-bold text-primary q-mb-sm">A. 基本資料</div>
            <div class="row q-col-gutter-sm">
              <div class="col-12 col-sm-6">
                <q-input
                  v-model="form.workItem"
                  dense
                  outlined
                  bg-color="white"
                  label="作業項目 *"
                  :rules="[(v) => Boolean(v && v.trim()) || '請填寫作業項目']"
                />
              </div>
              <div class="col-12 col-sm-6">
                <q-input
                  v-model="form.hazardType"
                  dense
                  outlined
                  bg-color="white"
                  label="主要危害類型 *"
                  :rules="[(v) => Boolean(v && v.trim()) || '請填寫主要危害類型']"
                />
              </div>
              <div class="col-12 col-sm-4">
                <q-select
                  v-model="form.zoneId"
                  dense
                  outlined
                  emit-value
                  map-options
                  bg-color="white"
                  label="施工工區 *"
                  :options="zoneOptions"
                />
              </div>
              <div class="col-12 col-sm-4">
                <q-select
                  v-model="form.contractorId"
                  dense
                  outlined
                  emit-value
                  map-options
                  bg-color="white"
                  label="責任承攬商 *"
                  :options="contractorOptions"
                />
              </div>
              <div class="col-12 col-sm-4">
                <q-select
                  v-model="form.caseStatus"
                  dense
                  outlined
                  emit-value
                  map-options
                  bg-color="white"
                  label="案件狀態 *"
                  :options="statusOptions"
                />
              </div>
              <div class="col-12 col-sm-4">
                <q-input
                  v-model="form.assessorName"
                  dense
                  outlined
                  bg-color="white"
                  label="評估人員 *"
                  :rules="[(v) => Boolean(v && v.trim()) || '請填寫評估人員']"
                />
              </div>
              <div class="col-6 col-sm-4">
                <q-input v-model="form.assessedDate" type="date" dense outlined bg-color="white" label="評估日期 *" />
              </div>
              <div class="col-6 col-sm-4">
                <q-input v-model="form.dueDate" type="date" dense outlined bg-color="white" label="改善期限 *" />
              </div>
              <div class="col-12">
                <q-input
                  v-model="form.hazardSummary"
                  type="textarea"
                  autogrow
                  dense
                  outlined
                  bg-color="white"
                  label="危害摘要描述 *"
                  :rules="[(v) => Boolean(v && v.trim()) || '請填寫危害描述']"
                />
              </div>
            </div>
          </div>

          <!-- B. 作業步驟及危害辨識 -->
          <div class="q-pa-md rounded-borders" style="border: 1px solid #e2e8f0">
            <div class="row items-center justify-between q-mb-sm">
              <div class="text-subtitle2 text-weight-bold text-primary">B. 作業步驟及危害辨識（支援多項危害）</div>
              <q-btn flat dense size="sm" color="primary" icon="add" label="新增危害項目" @click="addHazardRow" />
            </div>
            <div v-for="(h, idx) in form.hazards" :key="idx" class="row q-col-gutter-xs q-mb-sm items-start">
              <div class="col-12 col-sm-3">
                <q-input v-model="h.workStep" dense outlined label="作業步驟 *" :rules="[(v) => Boolean(v && v.trim()) || '必填']" />
              </div>
              <div class="col-12 col-sm-2">
                <q-input v-model="h.hazardType" dense outlined label="危害類型 *" :rules="[(v) => Boolean(v && v.trim()) || '必填']" />
              </div>
              <div class="col-12 col-sm-4">
                <q-input v-model="h.hazardDescription" dense outlined label="危害描述 *" :rules="[(v) => Boolean(v && v.trim()) || '必填']" />
              </div>
              <div class="col-10 col-sm-2">
                <q-input v-model="h.potentialConsequence" dense outlined label="潛在後果" />
              </div>
              <div class="col-2 col-sm-1 text-right">
                <q-btn
                  v-if="form.hazards.length > 1"
                  flat
                  round
                  dense
                  color="negative"
                  icon="delete"
                  @click="form.hazards.splice(idx, 1)"
                />
              </div>
            </div>
          </div>

          <!-- C. 改善前風險評估 (V1 Initial) -->
          <div class="q-pa-md rounded-borders bg-grey-1">
            <div class="row items-center justify-between q-mb-sm">
              <div class="text-subtitle2 text-weight-bold text-primary">
                C. 改善前風險評估（V1 初始評估）
              </div>
              <q-badge
                :style="{ backgroundColor: RISK_LEVEL_META[initialLevel].color }"
                :label="`R = ${initialScore} (${RISK_LEVEL_META[initialLevel].label})`"
              />
            </div>
            <div v-if="isEdit" class="text-caption text-grey-7 q-mb-xs">
              歷史初始版本 V1 不可覆蓋；若需更新分數請於下方 F/G 區段新增「改善後複評版本 (V+1)」。
            </div>
            <div class="row q-col-gutter-sm">
              <div class="col-6 col-sm-3">
                <q-select
                  v-model="form.initialLikelihood"
                  dense
                  outlined
                  emit-value
                  map-options
                  bg-color="white"
                  label="可能性 L (1-5)"
                  :disable="isEdit"
                  :options="scaleOptions"
                />
              </div>
              <div class="col-6 col-sm-3">
                <q-select
                  v-model="form.initialSeverity"
                  dense
                  outlined
                  emit-value
                  map-options
                  bg-color="white"
                  label="嚴重度 S (1-5)"
                  :disable="isEdit"
                  :options="scaleOptions"
                />
              </div>
              <div class="col-12 col-sm-6">
                <q-input
                  v-model="form.initialRationale"
                  dense
                  outlined
                  bg-color="white"
                  label="初始評估依據與理由 *"
                  :disable="isEdit"
                  :rules="[(v) => isEdit || Boolean(v && v.trim()) || '請填寫評估理由']"
                />
              </div>
            </div>
          </div>

          <!-- D & E. 現行防護措施 & 新增改善措施 (5 Hierarchy of Controls) -->
          <div class="q-pa-md rounded-borders" style="border: 1px solid #e2e8f0">
            <div class="row items-center justify-between q-mb-sm">
              <div class="text-subtitle2 text-weight-bold text-primary">
                D. 現行防護措施 ＆ E. 新增改善措施（依 5 大控制層級分類）
              </div>
              <div class="row q-gutter-xs">
                <q-btn flat dense size="sm" color="grey-8" icon="add" label="加現行防護" @click="addControlRow('EXISTING')" />
                <q-btn flat dense size="sm" color="primary" icon="add" label="加新增改善" @click="addControlRow('NEW_IMPROVEMENT')" />
              </div>
            </div>
            <div v-for="(ctl, idx) in form.controls" :key="idx" class="row q-col-gutter-xs q-mb-sm items-start">
              <div class="col-6 col-sm-2">
                <q-select
                  v-model="ctl.controlPhase"
                  dense
                  outlined
                  emit-value
                  map-options
                  label="階段"
                  :options="[
                    { label: '現行防護', value: 'EXISTING' },
                    { label: '新增改善', value: 'NEW_IMPROVEMENT' },
                  ]"
                />
              </div>
              <div class="col-6 col-sm-2">
                <q-select
                  v-model="ctl.hierarchyLevel"
                  dense
                  outlined
                  emit-value
                  map-options
                  label="控制層級"
                  :options="hierarchyOptions"
                />
              </div>
              <div class="col-12 col-sm-4">
                <q-input v-model="ctl.description" dense outlined label="措施內容 *" :rules="[(v) => Boolean(v && v.trim()) || '必填']" />
              </div>
              <div class="col-5 col-sm-2">
                <q-input v-model="ctl.ownerName" dense outlined label="負責人" />
              </div>
              <div class="col-5 col-sm-1">
                <q-select
                  v-model="ctl.implementationStatus"
                  dense
                  outlined
                  emit-value
                  map-options
                  label="進度"
                  :options="[
                    { label: '規劃', value: 'PLANNED' },
                    { label: '執行', value: 'IN_PROGRESS' },
                    { label: '完成', value: 'IMPLEMENTED' },
                  ]"
                />
              </div>
              <div class="col-2 col-sm-1 text-right">
                <q-btn
                  v-if="form.controls.length > 1"
                  flat
                  round
                  dense
                  color="negative"
                  icon="delete"
                  @click="form.controls.splice(idx, 1)"
                />
              </div>
            </div>
          </div>

          <!-- F & G. 改善後風險重新評估與複評紀錄 (Optional append V(n+1) — NEVER auto-lowers!) -->
          <div class="q-pa-md rounded-borders bg-teal-1" style="border: 1px solid #99f6e4">
            <div class="row items-center justify-between q-mb-xs">
              <div class="text-subtitle2 text-weight-bold text-teal-10">
                F. 改善後風險重新評估 ＆ G. 複評追蹤紀錄（儲存時另存新版本 V+1）
              </div>
              <q-toggle v-model="form.includeReassessment" dense color="primary" label="本次同時新增評估版本" />
            </div>
            <div class="text-caption text-teal-10 q-mb-sm">
              強制規則：改善後風險分數必須經現場重新評估輸入，系統<b>不會</b>因增加改善措施數量就自動降低分數；僅勾選「已驗證通過」之複評才會計入「已驗證改善後風險矩陣」。
            </div>

            <div v-if="form.includeReassessment" class="row q-col-gutter-sm">
              <div class="col-6 col-sm-2">
                <q-select
                  v-model="form.reLikelihood"
                  dense
                  outlined
                  emit-value
                  map-options
                  bg-color="white"
                  label="新可能性 L"
                  :options="scaleOptions"
                />
              </div>
              <div class="col-6 col-sm-2">
                <q-select
                  v-model="form.reSeverity"
                  dense
                  outlined
                  emit-value
                  map-options
                  bg-color="white"
                  label="新嚴重度 S"
                  :options="scaleOptions"
                />
              </div>
              <div class="col-6 col-sm-3">
                <q-select
                  v-model="form.reVerificationStatus"
                  dense
                  outlined
                  emit-value
                  map-options
                  bg-color="white"
                  label="複評驗證狀態"
                  :options="[
                    { label: '已驗證通過（計入降險）', value: 'VERIFIED' },
                    { label: '待複評確認（不計入降險）', value: 'PENDING_REVIEW' },
                    { label: '未驗證追蹤中', value: 'UNVERIFIED' },
                  ]"
                />
              </div>
              <div class="col-6 col-sm-3">
                <q-input v-model="form.reAssessedDate" type="date" dense outlined bg-color="white" label="複評日期" />
              </div>
              <div class="col-12 col-sm-2 flex items-center">
                <q-badge
                  :style="{ backgroundColor: RISK_LEVEL_META[reLevel].color }"
                  :label="`新 R=${reScore} (${RISK_LEVEL_META[reLevel].label})`"
                />
              </div>
              <div class="col-12">
                <q-input
                  v-model="form.reRationale"
                  dense
                  outlined
                  bg-color="white"
                  label="重新評估依據與現場複查紀錄 *"
                  :rules="[(v) => !form.includeReassessment || Boolean(v && v.trim()) || '請填寫重新評估依據']"
                />
              </div>
            </div>
          </div>
        </q-card-section>

        <q-card-actions align="right" class="q-px-md q-py-sm" style="border-top: 1px solid #e2e8f0">
          <q-btn flat color="grey-8" label="取消" @click="emit('update:modelValue', false)" />
          <q-btn unelevated color="primary" type="submit" icon="save" :label="isEdit ? '儲存變更（保留歷史版本）' : '建立案件與 V1 評估'" />
        </q-card-actions>
      </q-form>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import { computed, reactive, watch } from 'vue';
import {
  calculateRiskScore,
  classifyRiskLevel,
  RISK_LEVEL_META,
  type AssessmentVerificationStatus,
  type ControlHierarchyLevel,
  type ControlImplStatus,
  type ControlPhase,
  type RiskCaseStatus,
} from '@/types/riskAssessment';
import { useRiskAssessmentStore } from '@/stores/riskAssessmentStore';
import { usePlatformStore } from '@/stores/platformStore';
import type { UpsertRiskCaseInput } from '@/services/riskAssessmentService';

const props = defineProps<{
  modelValue: boolean;
  editCaseId: string | null;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', v: boolean): void;
  (e: 'submit', payload: UpsertRiskCaseInput): void;
}>();

const riskStore = useRiskAssessmentStore();
const platformStore = usePlatformStore();

const isEdit = computed(() => Boolean(props.editCaseId));
const editingCaseNo = computed(
  () => riskStore.cases.find((c) => c.id === props.editCaseId)?.caseNo ?? ''
);

const todayStr = new Date().toISOString().slice(0, 10);

const form = reactive({
  workItem: '',
  hazardType: '',
  hazardSummary: '',
  zoneId: 'ZONE-A',
  contractorId: 'CTR-001',
  caseStatus: 'PENDING_IMPROVEMENT' as RiskCaseStatus,
  assessorName: '林雅婷',
  assessedDate: todayStr,
  dueDate: todayStr,
  initialLikelihood: 4,
  initialSeverity: 4,
  initialRationale: '',
  hazards: [
    { workStep: '', hazardType: '', hazardDescription: '', potentialConsequence: '' },
  ] as Array<{ id?: string; workStep: string; hazardType: string; hazardDescription: string; potentialConsequence: string }>,
  controls: [
    { controlPhase: 'EXISTING' as ControlPhase, hierarchyLevel: 'PPE' as ControlHierarchyLevel, description: '', ownerName: '', implementationStatus: 'IMPLEMENTED' as ControlImplStatus },
    { controlPhase: 'NEW_IMPROVEMENT' as ControlPhase, hierarchyLevel: 'ENGINEERING' as ControlHierarchyLevel, description: '', ownerName: '', implementationStatus: 'PLANNED' as ControlImplStatus },
  ] as Array<{ id?: string; controlPhase: ControlPhase; hierarchyLevel: ControlHierarchyLevel; description: string; ownerName: string; implementationStatus: ControlImplStatus }>,
  includeReassessment: false,
  reLikelihood: 2,
  reSeverity: 3,
  reVerificationStatus: 'PENDING_REVIEW' as AssessmentVerificationStatus,
  reAssessedDate: todayStr,
  reRationale: '',
});

const zoneOptions = computed(() => {
  if (platformStore.zones.length > 0) {
    return platformStore.zones.map((z) => ({ label: z.name, value: z.id }));
  }
  return [
    { label: 'Zone-A 主廠房潔淨室棟', value: 'ZONE-A' },
    { label: 'Zone-B 動力系統與廠務棟', value: 'ZONE-B' },
    { label: 'Zone-C 屋頂排氣與鋼構高空區', value: 'ZONE-C' },
    { label: 'Zone-D 地下管溝與土木開挖區', value: 'ZONE-D' },
  ];
});

const contractorOptions = computed(() => {
  if (platformStore.contractors.length > 0) {
    return platformStore.contractors.map((c) => ({ label: c.companyName, value: c.id }));
  }
  return [
    { label: '宏泰機電工程有限公司', value: 'CTR-001' },
    { label: '巨鼎鋼構重工股份有限公司', value: 'CTR-002' },
    { label: '永固基礎營造股份有限公司', value: 'CTR-003' },
    { label: '精銳潔淨室空調工程有限公司', value: 'CTR-004' },
    { label: '翔順起重吊掛企業有限公司', value: 'CTR-005' },
    { label: '安盾高空鷹架工程行', value: 'CTR-006' },
  ];
});

const statusOptions = [
  { label: '待評估', value: 'PENDING_ASSESSMENT' },
  { label: '待改善', value: 'PENDING_IMPROVEMENT' },
  { label: '改善中', value: 'IN_PROGRESS' },
  { label: '待複評', value: 'PENDING_REASSESSMENT' },
  { label: '已完成', value: 'COMPLETED' },
];

const hierarchyOptions = [
  { label: '消除', value: 'ELIMINATION' },
  { label: '取代', value: 'SUBSTITUTION' },
  { label: '工程控制', value: 'ENGINEERING' },
  { label: '行政管理', value: 'ADMINISTRATIVE' },
  { label: '個人防護具', value: 'PPE' },
];

const scaleOptions = [1, 2, 3, 4, 5].map((n) => ({ label: String(n), value: n }));

const initialScore = computed(() =>
  calculateRiskScore(form.initialLikelihood, form.initialSeverity)
);
const initialLevel = computed(() =>
  classifyRiskLevel(initialScore.value, riskStore.matrixConfig?.thresholds)
);
const reScore = computed(() => calculateRiskScore(form.reLikelihood, form.reSeverity));
const reLevel = computed(() =>
  classifyRiskLevel(reScore.value, riskStore.matrixConfig?.thresholds)
);

function resetForm() {
  form.workItem = '';
  form.hazardType = '';
  form.hazardSummary = '';
  form.zoneId = zoneOptions.value[0]?.value || 'ZONE-A';
  form.contractorId = contractorOptions.value[0]?.value || 'CTR-001';
  form.caseStatus = 'PENDING_IMPROVEMENT';
  form.assessorName = '林雅婷';
  form.assessedDate = todayStr;
  form.dueDate = todayStr;
  form.initialLikelihood = 4;
  form.initialSeverity = 4;
  form.initialRationale = '';
  form.hazards = [
    { workStep: '', hazardType: '', hazardDescription: '', potentialConsequence: '' },
  ];
  form.controls = [
    { controlPhase: 'EXISTING', hierarchyLevel: 'PPE', description: '', ownerName: '', implementationStatus: 'IMPLEMENTED' },
    { controlPhase: 'NEW_IMPROVEMENT', hierarchyLevel: 'ENGINEERING', description: '', ownerName: '', implementationStatus: 'PLANNED' },
  ];
  form.includeReassessment = false;
  form.reLikelihood = 2;
  form.reSeverity = 3;
  form.reVerificationStatus = 'PENDING_REVIEW';
  form.reAssessedDate = todayStr;
  form.reRationale = '';
}

watch(
  () => [props.modelValue, props.editCaseId] as const,
  ([open, editId]) => {
    if (!open) return;
    if (!editId) {
      resetForm();
      return;
    }
    const existing = riskStore.enrichedCases.find((c) => c.id === editId);
    if (!existing) {
      resetForm();
      return;
    }
    form.workItem = existing.workItem;
    form.hazardType = existing.hazardType;
    form.hazardSummary = existing.hazardSummary;
    form.zoneId = existing.zoneId;
    form.contractorId = existing.contractorId;
    form.caseStatus = existing.caseStatus;
    form.assessorName = existing.assessorName;
    form.assessedDate = existing.assessedDate;
    form.dueDate = existing.dueDate;
    form.initialLikelihood = existing.initialAssessment?.likelihood ?? 3;
    form.initialSeverity = existing.initialAssessment?.severity ?? 3;
    form.initialRationale = existing.initialAssessment?.rationale ?? '';

    const hz = riskStore.getHazardsForCase(editId);
    form.hazards =
      hz.length > 0
        ? hz.map((h) => ({
            id: h.id,
            workStep: h.workStep,
            hazardType: h.hazardType,
            hazardDescription: h.hazardDescription,
            potentialConsequence: h.potentialConsequence,
          }))
        : [{ workStep: '', hazardType: '', hazardDescription: '', potentialConsequence: '' }];

    const ctls = riskStore.getControlsForCase(editId);
    form.controls =
      ctls.length > 0
        ? ctls.map((c) => ({
            id: c.id,
            controlPhase: c.controlPhase,
            hierarchyLevel: c.hierarchyLevel,
            description: c.description,
            ownerName: c.ownerName,
            implementationStatus: c.implementationStatus,
          }))
        : [{ controlPhase: 'EXISTING', hierarchyLevel: 'PPE', description: '', ownerName: '', implementationStatus: 'IMPLEMENTED' }];

    form.includeReassessment = false;
    form.reLikelihood = existing.verifiedPostAssessment?.likelihood ?? 2;
    form.reSeverity = existing.verifiedPostAssessment?.severity ?? 3;
    form.reVerificationStatus = 'PENDING_REVIEW';
    form.reAssessedDate = todayStr;
    form.reRationale = '';
  },
  { immediate: true }
);

function addHazardRow() {
  form.hazards.push({ workStep: '', hazardType: '', hazardDescription: '', potentialConsequence: '' });
}

function addControlRow(phase: ControlPhase) {
  form.controls.push({
    controlPhase: phase,
    hierarchyLevel: phase === 'EXISTING' ? 'PPE' : 'ENGINEERING',
    description: '',
    ownerName: '',
    implementationStatus: phase === 'EXISTING' ? 'IMPLEMENTED' : 'PLANNED',
  });
}

function handleSubmit() {
  const zoneName =
    zoneOptions.value.find((z) => z.value === form.zoneId)?.label ?? form.zoneId;
  const contractorName =
    contractorOptions.value.find((c) => c.value === form.contractorId)?.label ?? form.contractorId;
  const projectName =
    platformStore.sites[0]?.name ?? '新竹先進製程晶圓廠新建工程 (Fab-X1)';
  const projectId = platformStore.sites[0]?.id ?? 'SITE-FAB-X1';

  const payload: UpsertRiskCaseInput = {
    id: props.editCaseId || undefined,
    projectId,
    projectName,
    zoneId: form.zoneId,
    zoneName,
    contractorId: form.contractorId,
    contractorName,
    workItem: form.workItem,
    hazardType: form.hazardType,
    hazardSummary: form.hazardSummary,
    assessorName: form.assessorName,
    assessedDate: form.assessedDate,
    dueDate: form.dueDate,
    caseStatus: form.caseStatus,
    hazards: form.hazards.map((h, i) => ({
      id: h.id,
      stepNo: i + 1,
      workStep: h.workStep,
      hazardType: h.hazardType,
      hazardDescription: h.hazardDescription,
      potentialConsequence: h.potentialConsequence,
    })),
    controls: form.controls.map((c) => ({
      id: c.id,
      controlPhase: c.controlPhase,
      hierarchyLevel: c.hierarchyLevel,
      description: c.description,
      ownerName: c.ownerName,
      implementationStatus: c.implementationStatus,
    })),
    initialAssessment: !isEdit.value
      ? {
          likelihood: form.initialLikelihood,
          severity: form.initialSeverity,
          rationale: form.initialRationale,
          controlsSummary: form.controls
            .filter((c) => c.controlPhase === 'EXISTING')
            .map((c) => c.description)
            .join('；'),
          assessedDate: form.assessedDate,
          assessorName: form.assessorName,
        }
      : undefined,
    newReassessment: form.includeReassessment
      ? {
          assessmentStage: 'REASSESSMENT',
          likelihood: form.reLikelihood,
          severity: form.reSeverity,
          rationale: form.reRationale,
          controlsSummary: form.controls
            .filter((c) => c.controlPhase === 'NEW_IMPROVEMENT')
            .map((c) => c.description)
            .join('；'),
          assessedDate: form.reAssessedDate,
          assessorName: form.assessorName,
          verificationStatus: form.reVerificationStatus,
          isVerifiedPostImprovement: form.reVerificationStatus === 'VERIFIED',
        }
      : undefined,
  };

  emit('submit', payload);
}
</script>

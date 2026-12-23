<template>
  <q-dialog :model-value="modelValue" @update:model-value="emit('update:modelValue', $event)">
    <q-card v-if="defect" style="width: 940px; max-width: 96vw">
      <q-card-section class="row items-center justify-between bg-grey-1 q-py-sm">
        <div>
          <div class="row items-center q-gutter-sm">
            <span class="ss-mono text-subtitle1 text-weight-bold text-primary">{{ defect.defectNo }}</span>
            <StatusBadge
              :label="DEFECT_STATUS_META[defect.status].label"
              :bg-hex="DEFECT_STATUS_META[defect.status].bgHex"
              :text-hex="DEFECT_STATUS_META[defect.status].textHex"
            />
            <RiskBadge :level="defect.riskLevel" />
            <q-badge v-if="isDefectOverdue(defect)" color="negative" label="已逾期（獨立警示）" />
          </div>
          <div class="text-body2 text-weight-bold q-mt-xs">{{ defect.description }}</div>
        </div>
        <q-btn flat round dense icon="close" v-close-popup />
      </q-card-section>
      <q-separator />

      <q-card-section style="max-height: 70vh; overflow-y: auto" class="q-gutter-md">
        <!-- High-Risk Isolation / Suspension Notice -->
        <div
          v-if="defect.immediateIsolationApplied || defect.affectedWorkSuspended"
          class="q-pa-sm q-px-md rounded-borders bg-red-1 text-negative row items-center q-gutter-md text-caption text-weight-bold"
        >
          <q-icon name="gpp_maybe" size="20px" />
          <span v-if="defect.immediateIsolationApplied">已執行高風險區域立即隔離</span>
          <span v-if="defect.affectedWorkSuspended">已暫停受影響之高風險作業</span>
        </div>

        <!-- Core Info Grid -->
        <div class="row q-col-gutter-md">
          <div class="col-6 col-sm-3">
            <div class="text-caption text-grey-6">發現日期／發現人</div>
            <div class="text-body2">{{ defect.foundDate }} · {{ defect.foundBy }}</div>
          </div>
          <div class="col-6 col-sm-3">
            <div class="text-caption text-grey-6">缺失類型</div>
            <div class="text-body2">{{ DEFECT_TYPE_LABELS[defect.defectType] }}</div>
          </div>
          <div class="col-6 col-sm-3">
            <div class="text-caption text-grey-6">責任承攬商／人員</div>
            <div class="text-body2">{{ store.getContractorName(defect.contractorId) }} ({{ defect.responsiblePerson || '未指派' }})</div>
          </div>
          <div class="col-6 col-sm-3">
            <div class="text-caption text-grey-6">改善期限</div>
            <div class="text-body2 ss-mono" :class="isDefectOverdue(defect) ? 'text-negative text-weight-bold' : ''">
              {{ defect.dueDate }}
            </div>
          </div>
          <div class="col-12 col-sm-6">
            <div class="text-caption text-grey-6">工區與詳細位置</div>
            <div class="text-body2">{{ store.getZoneName(defect.zoneId) }} · {{ defect.locationDetail }}</div>
          </div>
          <div class="col-12 col-sm-6">
            <div class="text-caption text-grey-6">可能造成危害</div>
            <div class="text-body2">{{ defect.potentialHazard || '—' }}</div>
          </div>
          <div class="col-12">
            <div class="text-caption text-grey-6">現場立即處置措施</div>
            <div class="text-body2">{{ defect.immediateAction || '—' }}</div>
          </div>
        </div>

        <!-- Before & After Photo Comparison -->
        <div class="row q-col-gutter-md">
          <div class="col-12 col-md-6">
            <div class="ss-card q-pa-sm bg-grey-1">
              <PhotoUploader :model-value="defect.beforePhotoIds" label="改善前缺失照片" readonly />
            </div>
          </div>
          <div class="col-12 col-md-6">
            <div class="ss-card q-pa-sm bg-grey-1">
              <PhotoUploader
                v-model="fixAfterPhotoIds"
                label="改善後複查照片"
                :readonly="!canEditFixSection"
              />
            </div>
          </div>
        </div>

        <!-- Action Panel: Assign (when REPORTED, EHS/Admin) -->
        <div v-if="defect.status === 'REPORTED' && auth.canReviewDefect" class="ss-card q-pa-md bg-amber-1">
          <div class="text-subtitle2 text-weight-bold q-mb-sm">指派責任承攬商與改善期限</div>
          <div class="row q-col-gutter-sm">
            <div class="col-12 col-sm-4">
              <q-select
                v-model="assignForm.contractorId"
                :options="store.contractors.map((c) => ({ label: c.companyName, value: c.id }))"
                emit-value
                map-options
                outlined
                dense
                bg-color="white"
                label="責任承攬商"
              />
            </div>
            <div class="col-12 col-sm-4">
              <q-input v-model="assignForm.responsiblePerson" outlined dense bg-color="white" label="責任人員 *" />
            </div>
            <div class="col-12 col-sm-4">
              <q-input v-model="assignForm.dueDate" type="date" outlined dense bg-color="white" label="改善期限 *" />
            </div>
          </div>
          <div class="row justify-end q-mt-sm">
            <q-btn unelevated color="primary" icon="assignment_ind" label="確認指派改善" :loading="busy" @click="handleAssign" />
          </div>
        </div>

        <!-- Action Panel: Contractor Submit Improvement (when ASSIGNED or IN_PROGRESS) -->
        <div v-if="canEditFixSection" class="ss-card q-pa-md bg-blue-1">
          <div class="text-subtitle2 text-weight-bold q-mb-sm">
            承攬商改善作業回報
            <q-badge v-if="defect.reviewResult === 'REJECTED'" color="negative" label="前次複查退回，請補強後重送" class="q-ml-xs" />
          </div>
          <q-input
            v-model="fixDescription"
            type="textarea"
            rows="2"
            outlined
            dense
            bg-color="white"
            label="改善完成內容說明 *"
            placeholder="請描述實際現場改善作法、防護補強措施與完工狀況..."
          />
          <div class="row justify-end q-gutter-sm q-mt-sm">
            <q-btn
              v-if="defect.status === 'ASSIGNED'"
              outline
              color="primary"
              label="標記開始改善"
              :loading="busy"
              @click="handleStartFix"
            />
            <q-btn
              unelevated
              color="primary"
              icon="upload"
              label="提交改善完成並送複查"
              :loading="busy"
              @click="handleSubmitFix"
            />
          </div>
        </div>

        <!-- Action Panel: EHS Review (when PENDING_REVIEW) -->
        <div v-if="defect.status === 'PENDING_REVIEW' && auth.canReviewDefect" class="ss-card q-pa-md bg-teal-1">
          <div class="text-subtitle2 text-weight-bold q-mb-xs">工安人員複查與結案確認</div>
          <div class="text-body2 text-grey-9 q-mb-sm">
            <b>承攬商改善說明：</b>{{ defect.improvementDescription || '—' }}
          </div>
          <q-input
            v-model="reviewComment"
            outlined
            dense
            bg-color="white"
            label="複查意見（退回時必填）"
            placeholder="輸入複查結果或需退回補強事項..."
          />
          <div class="row justify-end q-gutter-sm q-mt-sm">
            <q-btn
              unelevated
              color="negative"
              icon="undo"
              label="複查不通過（退回改善中）"
              :loading="busy"
              @click="handleReview('REJECT')"
            />
            <q-btn
              unelevated
              color="positive"
              icon="verified"
              label="複查通過並結案"
              :loading="busy"
              @click="handleReview('APPROVE')"
            />
          </div>
        </div>

        <!-- Complete History Timeline -->
        <div>
          <div class="ss-section-title q-mb-xs">缺失改善與複查歷程</div>
          <HistoryTimeline :entries="timelineEntries" />
        </div>
      </q-card-section>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { useQuasar } from 'quasar';
import { useAuthStore } from '@/stores/authStore';
import { usePlatformStore } from '@/stores/platformStore';
import { DEFECT_STATUS_META, DEFECT_TYPE_LABELS } from '@/constants/safety';
import { isDefectOverdue } from '@/utils/defectStateMachine';
import StatusBadge from '@/components/common/StatusBadge.vue';
import RiskBadge from '@/components/common/RiskBadge.vue';
import PhotoUploader from '@/components/forms/PhotoUploader.vue';
import HistoryTimeline, { type TimelineEntryItem } from '@/components/safety/HistoryTimeline.vue';

const props = defineProps<{
  modelValue: boolean;
  defectId: string | null;
}>();

const emit = defineEmits<{ (e: 'update:modelValue', v: boolean): void }>();

const $q = useQuasar();
const auth = useAuthStore();
const store = usePlatformStore();

const busy = ref(false);
const fixDescription = ref('');
const fixAfterPhotoIds = ref<string[]>([]);
const reviewComment = ref('');

const assignForm = reactive({
  contractorId: '',
  responsiblePerson: '',
  dueDate: '',
});

const defect = computed(() =>
  props.defectId ? store.defects.find((d) => d.id === props.defectId) ?? null : null
);

watch(
  defect,
  (d) => {
    if (!d) return;
    fixDescription.value = d.improvementDescription || '';
    fixAfterPhotoIds.value = [...d.afterPhotoIds];
    reviewComment.value = '';
    assignForm.contractorId = d.contractorId;
    assignForm.responsiblePerson = d.responsiblePerson;
    assignForm.dueDate = d.dueDate;
  },
  { immediate: true }
);

const canEditFixSection = computed(() => {
  if (!defect.value) return false;
  if (defect.value.status !== 'ASSIGNED' && defect.value.status !== 'IN_PROGRESS') return false;
  if (auth.isAdmin) return true;
  return auth.isContractor && defect.value.contractorId === auth.activeContractorId;
});

const timelineEntries = computed<TimelineEntryItem[]>(() => {
  if (!defect.value) return [];
  const labelMap: Record<string, string> = {
    REPORT: '通報缺失',
    ASSIGN: '指派改善責任',
    START_FIX: '開始改善作業',
    SUBMIT_FIX: '提交改善完成待複查',
    REVIEW_APPROVE: '工安複查通過結案',
    REVIEW_REJECT: '複查不通過退回改善中',
  };
  return defect.value.improvements.map((imp) => ({
    id: imp.id,
    timestamp: imp.timestamp,
    actorName: imp.actorName,
    actorRole: imp.actorRole,
    title: labelMap[imp.action] || imp.action,
    comment: imp.comment,
    color: imp.action === 'REVIEW_REJECT' ? 'negative' : imp.action === 'REVIEW_APPROVE' ? 'positive' : 'primary',
  }));
});

async function handleAssign() {
  if (!defect.value) return;
  busy.value = true;
  try {
    await store.assignDefect(defect.value.id, { ...assignForm });
    $q.notify({ type: 'positive', message: '已完成缺失指派' });
  } catch (err) {
    $q.notify({ type: 'negative', message: err instanceof Error ? err.message : '指派失敗' });
  } finally {
    busy.value = false;
  }
}

async function handleStartFix() {
  if (!defect.value) return;
  busy.value = true;
  try {
    await store.startDefectImprovement(defect.value.id, '承攬商已進場展開缺失改善');
    $q.notify({ type: 'positive', message: '已更新為改善中' });
  } catch (err) {
    $q.notify({ type: 'negative', message: err instanceof Error ? err.message : '操作失敗' });
  } finally {
    busy.value = false;
  }
}

async function handleSubmitFix() {
  if (!defect.value) return;
  busy.value = true;
  try {
    await store.submitDefectImprovement(defect.value.id, {
      improvementDescription: fixDescription.value,
      afterPhotoIds: fixAfterPhotoIds.value,
    });
    $q.notify({ type: 'positive', message: '已提交改善結果，等待工安複查' });
  } catch (err) {
    $q.notify({ type: 'negative', message: err instanceof Error ? err.message : '提交失敗' });
  } finally {
    busy.value = false;
  }
}

async function handleReview(decision: 'APPROVE' | 'REJECT') {
  if (!defect.value) return;
  busy.value = true;
  try {
    await store.reviewDefect(defect.value.id, decision, reviewComment.value);
    $q.notify({
      type: decision === 'APPROVE' ? 'positive' : 'warning',
      message: decision === 'APPROVE' ? '缺失已複查通過並結案！Dashboard 改善率已同步更新' : '已退回承攬商重新改善',
    });
  } catch (err) {
    $q.notify({ type: 'negative', message: err instanceof Error ? err.message : '複查操作失敗' });
  } finally {
    busy.value = false;
  }
}
</script>

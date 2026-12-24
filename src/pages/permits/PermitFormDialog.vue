<template>
  <q-dialog :model-value="modelValue" persistent @update:model-value="emit('update:modelValue', $event)">
    <q-card style="width: 920px; max-width: 96vw">
      <q-card-section class="row items-center justify-between bg-grey-1 q-py-sm">
        <div>
          <div class="text-subtitle1 text-weight-bold">
            {{ editPermit ? `編輯作業許可草稿 (${editPermit.permitNo})` : '新建高風險作業許可申請 (PTW)' }}
          </div>
          <div class="text-caption text-grey-7">
            依作業類型動態產生可設定安全檢查表（Demo 示範範本）；指派施工人員時系統將強制檢核必要資格。
          </div>
        </div>
        <q-btn flat round dense icon="close" v-close-popup />
      </q-card-section>
      <q-separator />

      <q-form @submit.prevent="handleSave(false)">
        <q-card-section style="max-height: 74vh; overflow-y: auto" class="q-gutter-md">
          <!-- Basic Info -->
          <div class="row q-col-gutter-md">
            <div class="col-12 col-md-8">
              <q-input
                v-model="form.title"
                outlined
                dense
                label="作業名稱 *"
                placeholder="例如：CUB 棟 2F 冰水幹管電焊作業"
                :rules="[(v) => !!v?.trim() || '請輸入作業名稱']"
              />
            </div>
            <div class="col-12 col-md-4">
              <q-select
                v-model="form.contractorId"
                :options="store.scopedContractors.map((c) => ({ label: c.companyName, value: c.id }))"
                emit-value
                map-options
                outlined
                dense
                :disable="auth.isContractor"
                label="申請承攬商 *"
              />
            </div>

            <div class="col-12">
              <div class="text-caption text-weight-medium text-grey-8 q-mb-xs">
                高風險作業類型（支援複選，將動態產生對應安全檢查表）*
              </div>
              <div class="row q-gutter-sm">
                <q-checkbox
                  v-for="(meta, key) in PERMIT_WORK_TYPE_META"
                  :key="key"
                  v-model="form.workTypes"
                  :val="key"
                  :label="`${meta.label} (${meta.en})`"
                  dense
                  color="primary"
                />
              </div>
            </div>

            <div class="col-12 col-sm-4">
              <q-select
                v-model="form.zoneId"
                :options="store.zones.map((z) => ({ label: z.name, value: z.id }))"
                emit-value
                map-options
                outlined
                dense
                label="施工工區 *"
              />
            </div>
            <div class="col-12 col-sm-8">
              <q-input
                v-model="form.locationDetail"
                outlined
                dense
                label="詳細施工位置 *"
                placeholder="例如：FAB RF 屋頂北側排氣區 C-04"
                :rules="[(v) => !!v?.trim() || '必填']"
              />
            </div>

            <div class="col-12 col-sm-3">
              <q-input v-model="form.startDateTime" type="datetime-local" outlined dense label="預計開始時間 *" />
            </div>
            <div class="col-12 col-sm-3">
              <q-input v-model="form.endDateTime" type="datetime-local" outlined dense label="預計結束時間 *" />
            </div>
            <div class="col-12 col-sm-3">
              <q-input
                v-model="form.supervisorName"
                outlined
                dense
                label="作業負責人 *"
                :rules="[(v) => !!v?.trim() || '必填']"
              />
            </div>
            <div class="col-12 col-sm-3">
              <q-input v-model="form.supervisorPhone" outlined dense label="負責人聯絡電話" />
            </div>
          </div>

          <!-- Worker Selection with Live Role-Specific Qualification Engine Verification -->
          <div class="ss-card q-pa-md bg-grey-1">
            <div class="row items-center justify-between q-mb-xs">
              <div class="text-subtitle2 text-weight-bold">指派施工人員與作業角色（Qualification Engine 即時判定）</div>
              <span class="text-caption text-grey-7">依「作業類型 + 作業角色」查核證照、訓練與數位技能認證</span>
            </div>

            <div class="row q-col-gutter-sm q-mb-sm">
              <div class="col-12 col-sm-5">
                <q-select
                  v-model="selectedRoleId"
                  :options="availableRoleOptions"
                  emit-value
                  map-options
                  outlined
                  dense
                  bg-color="white"
                  label="指派作業角色 *"
                />
              </div>
              <div class="col-12 col-sm-7">
                <q-select
                  v-model="form.workerIds"
                  :options="contractorWorkerOptions"
                  emit-value
                  map-options
                  multiple
                  use-chips
                  outlined
                  dense
                  bg-color="white"
                  label="選擇參與施工人員 *"
                >
                  <template #option="scope">
                    <q-item v-bind="scope.itemProps">
                      <q-item-section>
                        <q-item-label>{{ scope.opt.label }}</q-item-label>
                        <q-item-label caption :class="scope.opt.eligible ? 'text-positive' : 'text-negative'">
                          {{ scope.opt.eligible ? '符合此作業角色之證照、訓練與認證要求' : scope.opt.reason }}
                        </q-item-label>
                      </q-item-section>
                      <q-item-section side>
                        <q-badge
                          :color="scope.opt.eligible ? 'positive' : 'negative'"
                          :label="scope.opt.statusLabel"
                        />
                      </q-item-section>
                    </q-item>
                  </template>
                </q-select>
              </div>
            </div>

            <q-banner
              v-if="selectedWorkerBlockingReasons.length > 0"
              dense
              rounded
              class="bg-red-1 text-negative q-mt-sm"
            >
              <template #avatar><q-icon name="block" color="negative" /></template>
              <div class="text-weight-bold">Qualification Engine 資格檢核阻擋（不得指派以下人員）：</div>
              <ul class="q-my-xs q-pl-md">
                <li v-for="r in selectedWorkerBlockingReasons" :key="r">{{ r }}</li>
              </ul>
            </q-banner>
          </div>

          <!-- Hazards & Safety Measures -->
          <div class="row q-col-gutter-md">
            <div class="col-12 col-md-6">
              <q-input v-model="form.workDescription" type="textarea" rows="2" outlined dense label="作業內容說明" />
            </div>
            <div class="col-12 col-md-6">
              <q-input v-model="form.potentialHazards" type="textarea" rows="2" outlined dense label="潛在危害辨識 *" />
            </div>
            <div class="col-12 col-md-6">
              <q-input v-model="form.safetyMeasures" type="textarea" rows="2" outlined dense label="安全防護措施 *" />
            </div>
            <div class="col-12 col-md-6">
              <q-input v-model="form.emergencyMeasures" type="textarea" rows="2" outlined dense label="緊急應變措施 *" />
            </div>
          </div>

          <!-- Dynamic Pre-Work Safety Checklist -->
          <div class="ss-card q-pa-md">
            <div class="row items-center justify-between q-mb-sm">
              <div>
                <span class="text-subtitle2 text-weight-bold">作業前安全檢查表（依作業類型動態產生）</span>
                <span class="ss-demo-badge q-ml-sm">Demo 可設定範本，非完整法定標準</span>
              </div>
              <q-btn
                flat
                dense
                size="sm"
                color="primary"
                label="全部標為符合"
                @click="markAllChecklistPass"
              />
            </div>

            <q-list dense separator bordered class="rounded-borders" v-if="form.checklists.length > 0">
              <q-item v-for="item in form.checklists" :key="item.id" class="q-py-xs">
                <q-item-section>
                  <q-item-label class="text-body2">
                    <q-badge outline color="primary" :label="item.itemCode" class="q-mr-xs" />
                    {{ item.label }}
                    <span v-if="item.mandatory" class="text-negative text-weight-bold">*</span>
                  </q-item-label>
                </q-item-section>
                <q-item-section side>
                  <q-btn-toggle
                    v-model="item.result"
                    dense
                    unelevated
                    toggle-color="primary"
                    color="grey-2"
                    text-color="grey-8"
                    size="sm"
                    :options="[
                      { label: '符合', value: 'PASS' },
                      { label: '不符', value: 'FAIL' },
                      { label: '不適用', value: 'NA' },
                    ]"
                  />
                </q-item-section>
              </q-item>
            </q-list>
            <div v-else class="text-caption text-grey-6 q-pa-sm">請先勾選至少一項高風險作業類型以載入檢查表。</div>
          </div>
        </q-card-section>

        <q-separator />
        <q-card-actions align="right" class="q-pa-md">
          <q-btn flat label="取消" v-close-popup />
          <q-btn
            outline
            color="primary"
            :loading="saving"
            :disable="selectedWorkerBlockingReasons.length > 0"
            label="儲存為草稿"
            @click="handleSave(false)"
          />
          <q-btn
            v-if="!editPermit"
            unelevated
            color="primary"
            icon="send"
            :loading="saving"
            :disable="selectedWorkerBlockingReasons.length > 0"
            label="建立並直接送審"
            @click="handleSave(true)"
          />
        </q-card-actions>
      </q-form>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { useQuasar } from 'quasar';
import type { PermitChecklist, PermitWorkType, WorkPermit } from '@/types';
import { useAuthStore } from '@/stores/authStore';
import { usePlatformStore } from '@/stores/platformStore';
import { PERMIT_WORK_TYPE_META, QUALIFICATION_STATUS_META } from '@/constants/safety';

const props = defineProps<{
  modelValue: boolean;
  editPermit: WorkPermit | null;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', v: boolean): void;
  (e: 'saved'): void;
}>();

const $q = useQuasar();
const auth = useAuthStore();
const store = usePlatformStore();
const saving = ref(false);

function toLocalInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function defaultTimeWindow() {
  const start = new Date();
  start.setMinutes(0, 0, 0);
  const end = new Date(start.getTime() + 6 * 60 * 60 * 1000);
  return { start: toLocalInput(start.toISOString()), end: toLocalInput(end.toISOString()) };
}

const form = reactive({
  title: '',
  workTypes: ['HOT_WORK'] as PermitWorkType[],
  contractorId: 'CTR-001',
  zoneId: 'ZONE-B',
  locationDetail: '',
  startDateTime: defaultTimeWindow().start,
  endDateTime: defaultTimeWindow().end,
  supervisorName: '',
  supervisorPhone: '',
  workerIds: [] as string[],
  workDescription: '',
  potentialHazards: '',
  safetyMeasures: '',
  emergencyMeasures: '發生異常立即停止作業、通報工安戰情室分機 #9119 並啟動區域緊急應變。',
  checklists: [] as PermitChecklist[],
});

function syncChecklistsFromTypes(types: PermitWorkType[], existing: PermitChecklist[] = []) {
  const prevByCode = new Map(existing.map((c) => [c.itemCode, c]));
  const templates = store.checklistTemplates.filter((t) => types.includes(t.workType));
  form.checklists = templates.map((tpl) => {
    const prev = prevByCode.get(tpl.itemCode);
    return {
      id: prev?.id ?? `CHK-${tpl.itemCode}-${Math.random().toString(36).slice(2, 5)}`,
      workType: tpl.workType,
      itemCode: tpl.itemCode,
      label: tpl.label,
      mandatory: tpl.mandatory,
      result: prev?.result ?? 'UNCHECKED',
      remark: prev?.remark ?? '',
    };
  });
}

watch(
  () => props.modelValue,
  (open) => {
    if (!open) return;
    if (props.editPermit) {
      const p = props.editPermit;
      Object.assign(form, {
        title: p.title,
        workTypes: [...p.workTypes],
        contractorId: p.contractorId,
        zoneId: p.zoneId,
        locationDetail: p.locationDetail,
        startDateTime: toLocalInput(p.startTime),
        endDateTime: toLocalInput(p.endTime),
        supervisorName: p.supervisorName,
        supervisorPhone: p.supervisorPhone,
        workerIds: [...p.workerIds],
        workDescription: p.workDescription,
        potentialHazards: p.potentialHazards,
        safetyMeasures: p.safetyMeasures,
        emergencyMeasures: p.emergencyMeasures,
        checklists: JSON.parse(JSON.stringify(p.checklists)),
      });
    } else {
      const win = defaultTimeWindow();
      const defaultCtr = auth.isContractor ? auth.activeContractorId : store.contractors[0]?.id || 'CTR-001';
      const ctr = store.contractors.find((c) => c.id === defaultCtr);
      Object.assign(form, {
        title: '',
        workTypes: ['HOT_WORK'] as PermitWorkType[],
        contractorId: defaultCtr,
        zoneId: auth.activeZoneId !== 'ALL' ? auth.activeZoneId : ctr?.zoneIds[0] || 'ZONE-B',
        locationDetail: '',
        startDateTime: win.start,
        endDateTime: win.end,
        supervisorName: ctr?.representative || auth.currentUser.displayName,
        supervisorPhone: ctr?.phone || '',
        workerIds: [],
        workDescription: '',
        potentialHazards: '',
        safetyMeasures: '',
        emergencyMeasures: '發生異常立即停止作業、通報工安戰情室分機 #9119 並啟動區域緊急應變。',
      });
      syncChecklistsFromTypes(form.workTypes);
    }
  }
);

watch(
  () => [...form.workTypes],
  (nextTypes) => {
    syncChecklistsFromTypes(nextTypes, form.checklists);
  }
);

const selectedRoleId = ref<string>('WR-HW-WELD');

const availableRoleOptions = computed(() => {
  return store.workRoles
    .filter((r) => form.workTypes.includes(r.workType))
    .map((r) => ({
      label: `${PERMIT_WORK_TYPE_META[r.workType].label} — ${r.name}`,
      value: r.id,
      workType: r.workType,
    }));
});

watch(
  availableRoleOptions,
  (opts) => {
    if (opts.length > 0 && !opts.some((o) => o.value === selectedRoleId.value)) {
      selectedRoleId.value = opts[0].value;
    }
  },
  { immediate: true }
);

const contractorWorkerOptions = computed(() => {
  const activeRole = store.workRoles.find((r) => r.id === selectedRoleId.value);
  return store.workers
    .filter((w) => w.contractorId === form.contractorId)
    .map((w) => {
      const targetWorkType = activeRole?.workType ?? form.workTypes[0] ?? 'HOT_WORK';
      const targetRoleId = activeRole?.id ?? selectedRoleId.value;
      const ev = store.evaluateQualification(w.id, targetWorkType, targetRoleId);
      return {
        label: `${w.name} (${w.trade} / ${w.employeeCode})`,
        value: w.id,
        eligible: ev?.eligible ?? false,
        statusLabel: ev ? QUALIFICATION_STATUS_META[ev.status].short : '未取得',
        reason: ev?.missingRequirements.join('；') ?? '不符合資格',
      };
    });
});

const selectedWorkerBlockingReasons = computed(() => {
  const reasons: string[] = [];
  for (const wid of form.workerIds) {
    const opt = contractorWorkerOptions.value.find((o) => o.value === wid);
    if (opt && !opt.eligible) {
      reasons.push(opt.reason);
    }
  }
  return reasons;
});

function markAllChecklistPass() {
  form.checklists.forEach((c) => {
    c.result = 'PASS';
  });
}

async function handleSave(submitImmediately: boolean) {
  saving.value = true;
  try {
    const activeRole = store.workRoles.find((r) => r.id === selectedRoleId.value);
    const workerAssignments = form.workerIds.map((wid) => ({
      workerId: wid,
      workType: activeRole?.workType ?? form.workTypes[0] ?? 'HOT_WORK',
      workRoleId: activeRole?.id ?? selectedRoleId.value,
    }));
    const payload = {
      siteId: auth.activeSiteId,
      title: form.title,
      workTypes: [...form.workTypes],
      contractorId: form.contractorId,
      zoneId: form.zoneId,
      locationDetail: form.locationDetail,
      startTime: new Date(form.startDateTime).toISOString(),
      endTime: new Date(form.endDateTime).toISOString(),
      supervisorName: form.supervisorName,
      supervisorPhone: form.supervisorPhone,
      workerIds: [...form.workerIds],
      workerAssignments,
      workDescription: form.workDescription,
      potentialHazards: form.potentialHazards,
      safetyMeasures: form.safetyMeasures,
      emergencyMeasures: form.emergencyMeasures,
      checklists: JSON.parse(JSON.stringify(form.checklists)),
      submitImmediately,
    };

    if (props.editPermit) {
      await store.updatePermitDraft(props.editPermit.id, payload);
      $q.notify({ type: 'positive', message: '已更新作業許可草稿' });
    } else {
      await store.createPermit(payload);
      $q.notify({
        type: 'positive',
        message: submitImmediately ? '已建立作業許可並送交工安審核' : '已儲存作業許可草稿',
      });
    }
    emit('saved');
    emit('update:modelValue', false);
  } catch (err) {
    $q.notify({
      type: 'negative',
      multiLine: true,
      timeout: 5000,
      message: err instanceof Error ? err.message : '儲存失敗',
    });
  } finally {
    saving.value = false;
  }
}
</script>

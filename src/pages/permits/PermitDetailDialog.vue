<template>
  <q-dialog :model-value="modelValue" @update:model-value="emit('update:modelValue', $event)">
    <q-card v-if="permit" style="width: 960px; max-width: 96vw">
      <q-card-section class="row items-center justify-between bg-grey-1 q-py-sm no-print">
        <div>
          <div class="row items-center q-gutter-sm">
            <span class="ss-mono text-subtitle1 text-weight-bold text-primary">{{ permit.permitNo }}</span>
            <StatusBadge
              :label="PERMIT_STATUS_META[permit.status].label"
              :bg-hex="PERMIT_STATUS_META[permit.status].bgHex"
              :text-hex="PERMIT_STATUS_META[permit.status].textHex"
            />
            <q-badge v-if="isPermitTimeOverdue(permit)" color="negative" label="已逾作業期限" />
          </div>
          <div class="text-body2 text-weight-bold q-mt-xs">{{ permit.title }}</div>
        </div>
        <q-btn flat round dense icon="close" v-close-popup />
      </q-card-section>

      <q-separator class="no-print" />

      <q-tabs v-model="tab" dense align="left" active-color="primary" class="q-px-md no-print">
        <q-tab name="overview" label="許可內容與檢查表" />
        <q-tab name="history" :label="`審核歷程 (${permit.approvals.length})`" />
        <q-tab name="preview" label="電子工作許可證預覽" />
      </q-tabs>
      <q-separator class="no-print" />

      <q-tab-panels v-model="tab" animated style="max-height: 64vh; overflow-y: auto">
        <!-- Overview Tab -->
        <q-tab-panel name="overview" class="q-pa-md q-gutter-md">
          <div class="row q-col-gutter-md">
            <div class="col-12 col-sm-6">
              <div class="text-caption text-grey-6">申請承攬商</div>
              <div class="text-body2 text-weight-medium">{{ store.getContractorName(permit.contractorId) }}</div>
            </div>
            <div class="col-12 col-sm-6">
              <div class="text-caption text-grey-6">工區與施工位置</div>
              <div class="text-body2">{{ store.getZoneName(permit.zoneId) }} · {{ permit.locationDetail }}</div>
            </div>
            <div class="col-12 col-sm-6">
              <div class="text-caption text-grey-6">作業起訖時間</div>
              <div class="text-body2 ss-mono">{{ formatDateTime(permit.startTime) }} ~ {{ formatDateTime(permit.endTime) }}</div>
            </div>
            <div class="col-12 col-sm-6">
              <div class="text-caption text-grey-6">作業負責人</div>
              <div class="text-body2">{{ permit.supervisorName }} ({{ permit.supervisorPhone }})</div>
            </div>
            <div class="col-12">
              <div class="text-caption text-grey-6 q-mb-xs">高風險作業類型</div>
              <div class="row q-gutter-xs">
                <q-chip
                  v-for="wt in permit.workTypes"
                  :key="wt"
                  dense
                  :color="PERMIT_WORK_TYPE_META[wt].color"
                  text-color="white"
                  :icon="PERMIT_WORK_TYPE_META[wt].icon"
                  :label="PERMIT_WORK_TYPE_META[wt].label"
                />
              </div>
            </div>
            <div class="col-12">
              <div class="text-caption text-grey-6 q-mb-xs">指派施工人員（即時資格狀態）</div>
              <div class="row q-gutter-xs">
                <q-chip
                  v-for="wid in permit.workerIds"
                  :key="wid"
                  dense
                  outline
                  :color="isWorkerQualified(wid) ? 'positive' : 'negative'"
                  :icon="isWorkerQualified(wid) ? 'verified_user' : 'error'"
                  :label="workerLabel(wid)"
                />
              </div>
            </div>
            <div class="col-12 col-md-4">
              <div class="text-caption text-grey-6">潛在危害</div>
              <div class="text-body2">{{ permit.potentialHazards }}</div>
            </div>
            <div class="col-12 col-md-4">
              <div class="text-caption text-grey-6">安全防護措施</div>
              <div class="text-body2">{{ permit.safetyMeasures }}</div>
            </div>
            <div class="col-12 col-md-4">
              <div class="text-caption text-grey-6">緊急應變措施</div>
              <div class="text-body2">{{ permit.emergencyMeasures }}</div>
            </div>
          </div>

          <q-separator />

          <div>
            <div class="row items-center justify-between q-mb-xs">
              <div class="ss-section-title">作業前安全檢查表檢核結果</div>
              <span class="ss-demo-badge">禁止 AI 自動核准，必須人工查驗確認</span>
            </div>
            <q-list dense bordered separator class="rounded-borders">
              <q-item v-for="c in permit.checklists" :key="c.id">
                <q-item-section>
                  <q-item-label class="text-body2">
                    <span class="ss-mono text-caption text-primary q-mr-xs">{{ c.itemCode }}</span>
                    {{ c.label }}
                  </q-item-label>
                </q-item-section>
                <q-item-section side>
                  <q-badge
                    :color="c.result === 'PASS' ? 'positive' : c.result === 'FAIL' ? 'negative' : c.result === 'NA' ? 'grey-6' : 'warning'"
                    :label="c.result === 'PASS' ? '符合' : c.result === 'FAIL' ? '不符合' : c.result === 'NA' ? '不適用' : '未檢核'"
                  />
                </q-item-section>
              </q-item>
            </q-list>
          </div>
        </q-tab-panel>

        <!-- History Timeline Tab -->
        <q-tab-panel name="history" class="q-pa-md">
          <HistoryTimeline v-if="timelineEntries.length" :entries="timelineEntries" />
          <EmptyState v-else title="尚無審核與狀態變更紀錄" />
        </q-tab-panel>

        <!-- Electronic Permit Printable Preview -->
        <q-tab-panel name="preview" class="q-pa-md">
          <div class="ss-permit-sheet q-pa-lg">
            <div class="row items-center justify-between q-mb-md">
              <div>
                <div class="text-h6 text-weight-bold">高風險作業電子工作許可證 (e-PTW)</div>
                <div class="text-caption text-grey-7">SafeSite 智慧工地安全管理平台 · 示範用電子許可單</div>
              </div>
              <div class="text-right">
                <div class="ss-mono text-h6 text-weight-bold text-primary">{{ permit.permitNo }}</div>
                <StatusBadge
                  :label="PERMIT_STATUS_META[permit.status].label"
                  :bg-hex="PERMIT_STATUS_META[permit.status].bgHex"
                  :text-hex="PERMIT_STATUS_META[permit.status].textHex"
                />
              </div>
            </div>
            <q-separator class="q-mb-md" />
            <table class="ss-print-table full-width">
              <tbody>
                <tr>
                  <th>作業名稱</th><td colspan="3">{{ permit.title }}</td>
                </tr>
                <tr>
                  <th>承攬商</th><td>{{ store.getContractorName(permit.contractorId) }}</td>
                  <th>作業類型</th><td>{{ permit.workTypes.map((w) => PERMIT_WORK_TYPE_META[w].label).join('、') }}</td>
                </tr>
                <tr>
                  <th>工區／位置</th><td>{{ store.getZoneName(permit.zoneId) }} - {{ permit.locationDetail }}</td>
                  <th>作業負責人</th><td>{{ permit.supervisorName }} ({{ permit.supervisorPhone }})</td>
                </tr>
                <tr>
                  <th>核准起訖時段</th><td colspan="3" class="ss-mono">{{ formatDateTime(permit.startTime) }} ~ {{ formatDateTime(permit.endTime) }}</td>
                </tr>
                <tr>
                  <th>施工人員</th><td colspan="3">{{ permit.workerIds.map(workerLabel).join('、') }}</td>
                </tr>
                <tr>
                  <th>潛在危害與防護</th><td colspan="3"><b>危害：</b>{{ permit.potentialHazards }}<br /><b>防護：</b>{{ permit.safetyMeasures }}</td>
                </tr>
              </tbody>
            </table>
            <div class="row justify-end q-mt-md no-print">
              <q-btn outline color="primary" icon="print" label="列印此電子許可證" @click="printPermit" />
            </div>
          </div>
        </q-tab-panel>
      </q-tab-panels>

      <!-- Action Footer governed strictly by State Machine & Role -->
      <q-separator class="no-print" />
      <q-card-section class="bg-grey-1 q-py-sm no-print">
        <div class="row items-center justify-between q-col-gutter-sm">
          <div class="col-12 col-md-5">
            <q-input
              v-if="availableActions.length > 0"
              v-model="actionComment"
              outlined
              dense
              bg-color="white"
              placeholder="輸入審核意見、暫停原因或完工確認說明..."
            />
            <span v-else class="text-caption text-grey-6">
              目前角色或許可狀態無可執行的流程操作。
            </span>
          </div>
          <div class="col-12 col-md-7 row justify-end q-gutter-xs">
            <q-btn
              v-if="(permit.status === 'DRAFT' || permit.status === 'RETURNED') && !auth.isReadOnly"
              outline
              color="grey-8"
              icon="edit"
              label="編輯內容"
              @click="emit('edit', permit)"
            />
            <q-btn
              v-for="act in availableActions"
              :key="act"
              unelevated
              :color="actionButtonMeta[act].color"
              :icon="actionButtonMeta[act].icon"
              :label="actionButtonMeta[act].label"
              :loading="submitting"
              @click="confirmAndRunAction(act)"
            />
          </div>
        </div>
      </q-card-section>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useQuasar } from 'quasar';
import type { WorkPermit } from '@/types';
import { useAuthStore } from '@/stores/authStore';
import { usePlatformStore } from '@/stores/platformStore';
import { PERMIT_STATUS_META, PERMIT_WORK_TYPE_META } from '@/constants/safety';
import {
  getAvailablePermitActions,
  isPermitTimeOverdue,
  type PermitAction,
} from '@/utils/permitStateMachine';
import { formatDateTime } from '@/utils/date';
import StatusBadge from '@/components/common/StatusBadge.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import HistoryTimeline, { type TimelineEntryItem } from '@/components/safety/HistoryTimeline.vue';

const props = defineProps<{
  modelValue: boolean;
  permitId: string | null;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', v: boolean): void;
  (e: 'edit', permit: WorkPermit): void;
}>();

const $q = useQuasar();
const auth = useAuthStore();
const store = usePlatformStore();

const tab = ref('overview');
const actionComment = ref('');
const submitting = ref(false);

const permit = computed(() =>
  props.permitId ? store.permits.find((p) => p.id === props.permitId) ?? null : null
);

watch(
  () => props.permitId,
  () => {
    tab.value = 'overview';
    actionComment.value = '';
  }
);

const availableActions = computed<PermitAction[]>(() => {
  if (!permit.value) return [];
  return getAvailablePermitActions(permit.value, auth.activeRole).filter(
    (a) => a !== 'MARK_OVERDUE'
  );
});

const actionButtonMeta: Record<PermitAction, { label: string; color: string; icon: string; confirm?: boolean }> = {
  SUBMIT: { label: '送交工安審核', color: 'primary', icon: 'send' },
  APPROVE: { label: '審核核准', color: 'positive', icon: 'check_circle', confirm: true },
  RETURN: { label: '退回補件', color: 'warning', icon: 'undo', confirm: true },
  REJECT: { label: '駁回申請', color: 'negative', icon: 'cancel', confirm: true },
  START: { label: '模擬開始施工', color: 'blue-8', icon: 'play_arrow' },
  SUSPEND: { label: '暫停作業', color: 'deep-orange-9', icon: 'pause_circle', confirm: true },
  RESUME: { label: '恢復施工', color: 'teal-8', icon: 'play_circle' },
  SUBMIT_COMPLETION: { label: '提報完工確認', color: 'indigo-7', icon: 'task_alt' },
  CONFIRM_CLOSE: { label: '完工確認並結案', color: 'positive', icon: 'verified', confirm: true },
  CANCEL: { label: '取消許可', color: 'grey-7', icon: 'block', confirm: true },
  MARK_OVERDUE: { label: '標記逾期', color: 'negative', icon: 'schedule' },
};

const timelineEntries = computed<TimelineEntryItem[]>(() => {
  if (!permit.value) return [];
  return permit.value.approvals.map((a) => ({
    id: a.id,
    timestamp: a.timestamp,
    actorName: a.actorName,
    actorRole: a.actorRole,
    title: `${actionButtonMeta[a.action]?.label || a.action}（${PERMIT_STATUS_META[a.fromStatus].label} → ${PERMIT_STATUS_META[a.toStatus].label}）`,
    comment: a.comment,
    color: a.action === 'REJECT' || a.action === 'SUSPEND' ? 'negative' : a.action === 'APPROVE' || a.action === 'CONFIRM_CLOSE' ? 'positive' : 'primary',
  }));
});

function workerLabel(wid: string): string {
  const w = store.getWorkerById(wid);
  return w ? `${w.name} (${w.trade})` : wid;
}

function isWorkerQualified(wid: string): boolean {
  if (!permit.value) return false;
  const assign = permit.value.workerAssignments?.find((a) => a.workerId === wid);
  const wt = assign?.workType ?? permit.value.workTypes[0];
  const roleId =
    assign?.workRoleId ?? store.workRoles.find((r) => r.workType === wt)?.id ?? `${wt}-DEFAULT`;
  const ev = store.evaluateQualification(wid, wt, roleId);
  return ev?.eligible ?? false;
}

function confirmAndRunAction(action: PermitAction) {
  const meta = actionButtonMeta[action];
  if (meta.confirm) {
    $q.dialog({
      title: `確認執行「${meta.label}」`,
      message: `確定要對作業許可 ${permit.value?.permitNo} 執行「${meta.label}」？此操作將寫入不可抹除之稽核歷程。`,
      cancel: { flat: true, label: '取消' },
      ok: { unelevated: true, color: meta.color, label: `確認${meta.label}` },
      persistent: true,
    }).onOk(() => {
      void executeAction(action);
    });
  } else {
    void executeAction(action);
  }
}

async function executeAction(action: PermitAction) {
  if (!permit.value) return;
  submitting.value = true;
  try {
    await store.transitionPermit(permit.value.id, action, actionComment.value);
    $q.notify({
      type: 'positive',
      message: `作業許可 ${permit.value.permitNo} 已完成「${actionButtonMeta[action].label}」`,
    });
    actionComment.value = '';
  } catch (err) {
    $q.notify({
      type: 'negative',
      multiLine: true,
      timeout: 5000,
      message: err instanceof Error ? err.message : '操作失敗',
    });
  } finally {
    submitting.value = false;
  }
}

function printPermit() {
  window.print();
}
</script>

<style scoped>
.ss-permit-sheet {
  border: 2px solid #0f1f38;
  border-radius: 6px;
  background: #ffffff;
}
.ss-print-table {
  border-collapse: collapse;
  font-size: 13px;
}
.ss-print-table th,
.ss-print-table td {
  border: 1px solid #cbd5e1;
  padding: 8px 10px;
  text-align: left;
}
.ss-print-table th {
  background: #f8fafc;
  width: 130px;
  color: #334155;
}
</style>

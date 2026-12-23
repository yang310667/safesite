<template>
  <div class="ss-page">
    <PageHeader
      title="系統設定與規則管理 (System Settings)"
      subtitle="管理可設定之證照／教育訓練有效期規則、作業許可檢查表範本、系統稽核日誌與 Demo 資料重置"
    >
      <template #actions>
        <q-btn
          v-if="auth.canManageSettings"
          unelevated
          color="negative"
          icon="restart_alt"
          label="重置 Demo 資料"
          @click="confirmResetDemo"
        />
      </template>
    </PageHeader>

    <div class="ss-card q-mb-md">
      <q-tabs v-model="tab" dense align="left" active-color="primary" indicator-color="primary" class="q-px-md">
        <q-tab name="rules" label="證照與訓練效期規則" icon="rule" />
        <q-tab name="checklists" label="PTW 檢查表範本" icon="checklist" />
        <q-tab name="audit" :label="`系統操作稽核紀錄 (${store.auditLogs.length})`" icon="history" />
      </q-tabs>
    </div>

    <!-- Configurable Qualification Rules -->
    <div v-if="tab === 'rules'" class="ss-card q-pa-md">
      <div class="row items-center justify-between q-mb-sm">
        <div class="ss-section-title">可設定證照與教育訓練有效期限規則</div>
        <span class="ss-demo-badge">不硬編法定效期，可依專案規範調整</span>
      </div>
      <q-list bordered separator class="rounded-borders">
        <q-item v-for="rule in store.qualificationRules" :key="rule.id" class="q-py-sm">
          <q-item-section>
            <q-item-label class="text-weight-bold">
              <span class="ss-mono text-caption text-primary q-mr-xs">{{ rule.code }}</span>
              {{ rule.name }}
            </q-item-label>
            <q-item-label caption>{{ rule.description }}</q-item-label>
          </q-item-section>
          <q-item-section side>
            <div class="row items-center q-gutter-sm">
              <q-toggle
                :model-value="rule.requiresExpiry"
                label="需控管有效期限"
                color="primary"
                dense
                @update:model-value="toggleRuleExpiry(rule.id, $event)"
              />
              <q-badge outline color="blue-grey-7" :label="`到期前 ${rule.expiringAlertDays} 天預警`" />
            </div>
          </q-item-section>
        </q-item>
      </q-list>
    </div>

    <!-- Configurable PTW Checklist Templates -->
    <div v-else-if="tab === 'checklists'" class="ss-card q-pa-md">
      <div class="row items-center justify-between q-mb-md">
        <div>
          <div class="ss-section-title">高風險作業許可檢查表範本（Demo 示範設定）</div>
          <div class="text-caption text-grey-6">僅為系統展示與可設定範本架構，不宣稱已完整涵蓋所有法規與現場要求。</div>
        </div>
        <q-select
          v-model="selectedWorkType"
          :options="workTypeOptions"
          emit-value
          map-options
          outlined
          dense
          style="min-width: 190px"
        />
      </div>

      <div class="row q-col-gutter-sm q-mb-md">
        <div class="col-12 col-sm-3">
          <q-input v-model="newTplCode" outlined dense placeholder="項目代碼（如 HW-06）" />
        </div>
        <div class="col-12 col-sm-7">
          <q-input v-model="newTplLabel" outlined dense placeholder="輸入新增安全檢查項目說明..." />
        </div>
        <div class="col-12 col-sm-2">
          <q-btn unelevated color="primary" icon="add" label="新增項目" class="full-width" @click="addTemplateItem" />
        </div>
      </div>

      <q-list dense bordered separator class="rounded-borders">
        <q-item v-for="tpl in filteredTemplates" :key="tpl.id">
          <q-item-section>
            <q-item-label>
              <q-badge outline color="primary" :label="tpl.itemCode" class="q-mr-xs" />
              {{ tpl.label }}
            </q-item-label>
          </q-item-section>
          <q-item-section side>
            <q-btn flat dense round size="sm" color="negative" icon="delete_outline" @click="deleteTemplateItem(tpl.id)" />
          </q-item-section>
        </q-item>
      </q-list>
    </div>

    <!-- Audit Log Viewer -->
    <div v-else class="ss-card">
      <q-table
        flat
        class="ss-table-clean"
        :rows="store.auditLogs"
        :columns="auditColumns"
        row-key="id"
        :pagination="{ rowsPerPage: 15 }"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useQuasar, type QTableColumn } from 'quasar';
import type { AuditLog, PermitWorkType } from '@/types';
import { useAuthStore } from '@/stores/authStore';
import { usePlatformStore } from '@/stores/platformStore';
import { PERMIT_WORK_TYPE_META, ROLE_LABELS } from '@/constants/safety';
import { formatDateTime } from '@/utils/date';
import PageHeader from '@/components/common/PageHeader.vue';

const $q = useQuasar();
const auth = useAuthStore();
const store = usePlatformStore();

const tab = ref<'rules' | 'checklists' | 'audit'>('rules');
const selectedWorkType = ref<PermitWorkType>('HOT_WORK');
const newTplCode = ref('');
const newTplLabel = ref('');

const workTypeOptions = (Object.keys(PERMIT_WORK_TYPE_META) as PermitWorkType[]).map((k) => ({
  label: PERMIT_WORK_TYPE_META[k].label,
  value: k,
}));

const filteredTemplates = computed(() =>
  store.checklistTemplates.filter((t) => t.workType === selectedWorkType.value)
);

const auditColumns: QTableColumn[] = [
  { name: 'timestamp', label: '時間', field: (row: AuditLog) => formatDateTime(row.timestamp), align: 'left' },
  { name: 'actor', label: '操作人員', field: (row: AuditLog) => `${row.actorName} (${ROLE_LABELS[row.actorRole].shortLabel})`, align: 'left' },
  { name: 'module', label: '模組', field: 'module', align: 'left' },
  { name: 'action', label: '動作', field: 'action', align: 'left' },
  { name: 'summary', label: '稽核摘要', field: 'summary', align: 'left' },
];

async function toggleRuleExpiry(id: string, requiresExpiry: boolean) {
  try {
    await store.updateQualificationRule(id, { requiresExpiry });
    $q.notify({ type: 'positive', message: '已更新資格效期規則並儲存至 LocalStorage' });
  } catch (err) {
    $q.notify({ type: 'negative', message: err instanceof Error ? err.message : '更新失敗' });
  }
}

async function addTemplateItem() {
  if (!newTplCode.value.trim() || !newTplLabel.value.trim()) {
    $q.notify({ type: 'warning', message: '請填寫項目代碼與檢查內容' });
    return;
  }
  try {
    await store.addChecklistTemplate({
      workType: selectedWorkType.value,
      itemCode: newTplCode.value.trim(),
      label: newTplLabel.value.trim(),
      mandatory: true,
    });
    newTplCode.value = '';
    newTplLabel.value = '';
    $q.notify({ type: 'positive', message: '已新增作業許可檢查表範本項目' });
  } catch (err) {
    $q.notify({ type: 'negative', message: err instanceof Error ? err.message : '新增失敗' });
  }
}

async function deleteTemplateItem(id: string) {
  try {
    await store.deleteChecklistTemplate(id);
    $q.notify({ type: 'info', message: '已移除範本項目' });
  } catch (err) {
    $q.notify({ type: 'negative', message: err instanceof Error ? err.message : '刪除失敗' });
  }
}

function confirmResetDemo() {
  $q.dialog({
    title: '確認重置所有 Demo 資料？',
    message: '此操作將清除 LocalStorage 中的所有修改紀錄與 IndexedDB 上傳照片，並還原為初始高科技廠房示範資料。確定要繼續嗎？',
    cancel: { flat: true, label: '取消' },
    ok: { unelevated: true, color: 'negative', label: '確認重置資料' },
    persistent: true,
  }).onOk(async () => {
    try {
      await store.resetDemoData();
      $q.notify({ type: 'positive', message: '已成功重置所有 Demo 資料並還原初始狀態' });
    } catch (err) {
      $q.notify({ type: 'negative', message: err instanceof Error ? err.message : '重置失敗' });
    }
  });
}
</script>

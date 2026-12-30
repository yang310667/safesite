<template>
  <div class="ss-page">
    <PageHeader
      title="系統設定與帳號管理 (System Settings)"
      subtitle="管理帳號權限、個人資料、密碼變更、證照效期規則、PTW 檢查表範本與操作稽核紀錄"
    >
      <template #actions>
        <q-btn
          v-if="auth.canManageSettings"
          unelevated
          color="negative"
          icon="restart_alt"
          label="重置本區 Demo 資料"
          @click="confirmResetDemo"
        />
      </template>
    </PageHeader>

    <div class="ss-card q-mb-md">
      <q-tabs
        v-model="tab"
        dense
        align="left"
        active-color="primary"
        indicator-color="primary"
        class="q-px-md"
      >
        <q-tab
          v-if="auth.canManageAccounts"
          name="accounts"
          label="帳號管理"
          icon="manage_accounts"
        />
        <q-tab
          v-if="auth.canManageAccounts"
          name="rbac"
          label="角色權限"
          icon="admin_panel_settings"
        />
        <q-tab
          v-if="auth.canViewAuditLogs"
          name="iam_audit"
          label="操作稽核"
          icon="policy"
        />
        <q-tab name="profile" label="個人資料" icon="badge" />
        <q-tab name="password" label="修改密碼" icon="password" />
        <q-tab
          v-if="auth.canManageSettings"
          name="rules"
          label="證照與訓練效期規則"
          icon="rule"
        />
        <q-tab
          v-if="auth.canManageSettings"
          name="checklists"
          label="PTW 檢查表範本"
          icon="checklist"
        />
        <q-tab
          v-if="auth.canManageSettings && !auth.canViewAuditLogs"
          name="audit"
          :label="`本機示範操作紀錄 (${store.auditLogs.length})`"
          icon="history"
        />
      </q-tabs>
    </div>

    <!-- Account Management (Admin Only, Verified on Backend) -->
    <AccountManagementTab v-if="tab === 'accounts' && auth.canManageAccounts" />

    <!-- RBAC Role & Three-Tier Safety Mapping Matrix -->
    <RbacMatrixTab v-else-if="tab === 'rbac' && auth.canManageAccounts" />

    <!-- Backend D1 Security Audit & Login Logs (P1) -->
    <AuditLogsTab v-else-if="tab === 'iam_audit' && auth.canViewAuditLogs" />

    <!-- Personal Profile -->
    <div v-else-if="tab === 'profile'" class="ss-card q-pa-md">
      <div class="row items-center justify-between q-mb-md">
        <div class="ss-section-title">個人帳號與授權區域資料</div>
        <q-badge
          v-if="auth.isDemoSession"
          color="amber-9"
          label="公開示範帳號（沙盒模式）"
        />
      </div>
      <div class="row q-col-gutter-md">
        <div class="col-12 col-sm-6 col-md-4">
          <div class="text-caption text-grey-6">登入帳號</div>
          <div class="text-body1 text-weight-bold ss-mono text-grey-9">
            {{ auth.authUser?.username ?? auth.currentUser.username }}
          </div>
        </div>
        <div class="col-12 col-sm-6 col-md-4">
          <div class="text-caption text-grey-6">使用者姓名</div>
          <div class="text-body1 text-weight-bold text-grey-9">
            {{ auth.currentUser.displayName }}
          </div>
        </div>
        <div class="col-12 col-sm-6 col-md-4">
          <div class="text-caption text-grey-6">系統角色</div>
          <div class="text-body1 text-weight-bold text-primary">
            {{ auth.authUser?.roleName ?? '工安管理人員' }}
            <span v-if="auth.systemRole" class="text-caption ss-mono text-grey-6">({{ auth.systemRole }})</span>
          </div>
        </div>
        <div class="col-12 col-sm-6 col-md-4">
          <div class="text-caption text-grey-6">所屬公司</div>
          <div class="text-body2 text-grey-9">
            {{ auth.authUser?.companyName || auth.currentUser.department || '—' }}
          </div>
        </div>
        <div class="col-12 col-sm-6 col-md-4">
          <div class="text-caption text-grey-6">授權區域</div>
          <div class="q-mt-xs">
            <q-badge
              v-for="r in auth.authorizedRegions"
              :key="r.id"
              outline
              color="primary"
              class="q-mr-xs"
              :label="`${r.name} (${r.id})`"
            />
          </div>
        </div>
        <div class="col-12 col-sm-6 col-md-4">
          <div class="text-caption text-grey-6">目前工地</div>
          <div class="text-body2 text-grey-9">{{ auth.activeRegion.siteName }}</div>
        </div>
        <div class="col-12 col-sm-6 col-md-4">
          <div class="text-caption text-grey-6">最後登入時間</div>
          <div class="text-body2 ss-mono text-grey-8">
            {{ auth.authUser?.lastLoginAt ? formatDateTime(auth.authUser.lastLoginAt) : '—' }}
          </div>
        </div>
        <div class="col-12 col-sm-6 col-md-4">
          <div class="text-caption text-grey-6">工作階段有效期限</div>
          <div class="text-body2 ss-mono text-grey-8">
            {{ auth.authSession?.expiresAt ? formatDateTime(auth.authSession.expiresAt) : '—' }}
          </div>
        </div>
      </div>
    </div>

    <!-- Change Password -->
    <div v-else-if="tab === 'password'" class="ss-card q-pa-md" style="max-width: 560px">
      <div class="ss-section-title q-mb-xs">修改個人密碼</div>
      <div class="text-caption text-grey-6 q-mb-md">
        修改密碼須驗證原密碼；完成後系統將自動撤銷其他裝置之舊工作階段。
      </div>

      <q-banner v-if="auth.isDemoSession" dense rounded class="bg-amber-1 text-amber-10 q-mb-md">
        公開示範帳號（<code>{{ auth.authUser?.username }}</code>）為多位訪客共用，為維持一鍵示範登入體驗，示範帳號禁止變更密碼。
      </q-banner>

      <q-form @submit.prevent="submitChangePassword" class="q-gutter-sm">
        <q-input
          v-model="pwdForm.currentPassword"
          type="password"
          outlined
          dense
          label="原密碼 *"
          :disable="auth.isDemoSession"
        />
        <q-input
          v-model="pwdForm.newPassword"
          type="password"
          outlined
          dense
          label="新密碼（至少 8 碼）*"
          :disable="auth.isDemoSession"
        />
        <q-input
          v-model="pwdForm.confirmPassword"
          type="password"
          outlined
          dense
          label="確認新密碼 *"
          :disable="auth.isDemoSession"
        />
        <q-btn
          type="submit"
          unelevated
          color="primary"
          icon="save"
          label="更新密碼"
          :loading="pwdSaving"
          :disable="auth.isDemoSession"
        />
      </q-form>
    </div>

    <!-- Configurable Qualification Rules -->
    <div v-else-if="tab === 'rules'" class="ss-card q-pa-md">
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
import { computed, reactive, ref } from 'vue';
import { useQuasar, type QTableColumn } from 'quasar';
import type { AuditLog, PermitWorkType } from '@/types';
import { useAuthStore } from '@/stores/authStore';
import { usePlatformStore } from '@/stores/platformStore';
import { authApiService } from '@/services/authApiService';
import { PERMIT_WORK_TYPE_META, ROLE_LABELS } from '@/constants/safety';
import { formatDateTime } from '@/utils/date';
import PageHeader from '@/components/common/PageHeader.vue';
import AccountManagementTab from '@/components/settings/AccountManagementTab.vue';
import RbacMatrixTab from '@/components/settings/RbacMatrixTab.vue';
import AuditLogsTab from '@/components/settings/AuditLogsTab.vue';

const $q = useQuasar();
const auth = useAuthStore();
const store = usePlatformStore();

const tab = ref<'accounts' | 'rbac' | 'iam_audit' | 'profile' | 'password' | 'rules' | 'checklists' | 'audit'>(
  auth.canManageAccounts ? 'accounts' : 'profile'
);
const selectedWorkType = ref<PermitWorkType>('HOT_WORK');
const newTplCode = ref('');
const newTplLabel = ref('');

const pwdSaving = ref(false);
const pwdForm = reactive({
  currentPassword: '',
  newPassword: '',
  confirmPassword: '',
});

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

async function submitChangePassword() {
  if (auth.isDemoSession || !auth.authToken) return;
  if (!pwdForm.currentPassword || !pwdForm.newPassword) {
    $q.notify({ type: 'warning', message: '請填寫原密碼與新密碼' });
    return;
  }
  if (pwdForm.newPassword.length < 8) {
    $q.notify({ type: 'warning', message: '新密碼長度至少須為 8 個字元' });
    return;
  }
  if (pwdForm.newPassword !== pwdForm.confirmPassword) {
    $q.notify({ type: 'warning', message: '兩次輸入的新密碼不一致' });
    return;
  }
  pwdSaving.value = true;
  try {
    await authApiService.changePassword(auth.authToken, {
      currentPassword: pwdForm.currentPassword,
      newPassword: pwdForm.newPassword,
    });
    pwdForm.currentPassword = '';
    pwdForm.newPassword = '';
    pwdForm.confirmPassword = '';
    $q.notify({ type: 'positive', message: '密碼已更新，其餘裝置工作階段已自動撤銷' });
  } catch (err) {
    $q.notify({ type: 'negative', message: err instanceof Error ? err.message : '修改密碼失敗' });
  } finally {
    pwdSaving.value = false;
  }
}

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
    title: `確認重置「${auth.activeRegion.name}」示範資料？`,
    message: '此操作將清除目前區域於 LocalStorage 的本機修改紀錄與上傳照片，並還原為該區域初始示範資料。',
    cancel: { flat: true, label: '取消' },
    ok: { unelevated: true, color: 'negative', label: '確認重置資料' },
    persistent: true,
  }).onOk(async () => {
    try {
      await store.resetDemoData();
      $q.notify({ type: 'positive', message: `已重置「${auth.activeRegion.name}」示範資料` });
    } catch (err) {
      $q.notify({ type: 'negative', message: err instanceof Error ? err.message : '重置失敗' });
    }
  });
}
</script>

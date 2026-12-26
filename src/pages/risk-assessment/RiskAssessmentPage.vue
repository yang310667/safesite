<template>
  <div class="ss-page">
    <PageHeader
      title="風險評估管理 (Risk Matrix & Case Records)"
      subtitle="5×5 工地作業風險矩陣、多危害與五層控制措施紀錄、不可覆蓋歷史複評版本，並串接 AI 工安法規快查"
    >
      <template #actions>
        <q-chip
          dense
          outline
          :color="store.hasLocalSandboxEdits ? 'amber-9' : 'teal-8'"
          :icon="store.hasLocalSandboxEdits ? 'science' : 'cloud_done'"
        >
          {{
            store.hasLocalSandboxEdits
              ? '本機 Demo 沙盒模式（不異動正式 D1）'
              : store.dataSource === 'D1_READ_ONLY'
                ? 'Cloudflare D1 唯讀 Demo 資料'
                : '本機預載 Demo 資料'
          }}
        </q-chip>
        <q-btn
          v-if="store.hasLocalSandboxEdits"
          outline
          dense
          color="amber-9"
          icon="restart_alt"
          label="重置 Demo 沙盒"
          @click="confirmResetSandbox"
        />
      </template>
    </PageHeader>

    <!-- Honest Demo & D1 Read-Only Isolation Banner -->
    <div
      class="ss-card q-pa-sm q-px-md q-mb-md row items-center justify-between q-col-gutter-xs"
      style="background-color: #f8fafc"
    >
      <div class="col text-caption text-grey-8">
        <q-icon name="verified_user" size="16px" color="primary" class="q-mr-xs" />
        {{ store.readOnlyD1Notice }}
        <span class="text-grey-6">（所有案件皆為虛構 Demo／模擬資料，不含真實個資或實際職災案件）</span>
      </div>
    </div>

    <!-- 3 Focused Module Tabs -->
    <div class="ss-card q-px-md q-pt-xs q-mb-md">
      <q-tabs
        v-model="activeTab"
        dense
        align="left"
        active-color="primary"
        indicator-color="primary"
        class="text-grey-7"
      >
        <q-tab name="overview" icon="grid_view" label="風險評估總覽" />
        <q-tab name="cases" icon="assignment" :label="`案件紀錄 (${store.cases.length})`" />
        <q-tab name="history" icon="history" :label="`矩陣紀錄 (${store.assessments.length})`" />
      </q-tabs>
    </div>

    <div v-if="store.loading && !store.initialized" class="ss-card q-pa-xl text-center">
      <q-spinner color="primary" size="36px" />
      <div class="text-body2 text-grey-7 q-mt-sm">正在載入 5×5 風險評估矩陣與案件紀錄...</div>
    </div>

    <div v-else-if="store.errorMessage" class="ss-card q-pa-md text-negative">
      {{ store.errorMessage }}
    </div>

    <template v-else>
      <RiskOverviewTab
        v-if="activeTab === 'overview'"
        @view-case="openDetail"
        @lookup-law="handleLookupLaw"
        @go-to-cases="activeTab = 'cases'"
      />

      <RiskCasesTab
        v-else-if="activeTab === 'cases'"
        @create-case="openCreateForm"
        @edit-case="openEditForm"
        @view-case="openDetail"
        @lookup-law="handleLookupLaw"
      />

      <RiskMatrixHistoryTab
        v-else
        ref="historyTabRef"
        @view-case="openDetail"
        @append-version="handleAppendVersion"
      />
    </template>

    <!-- Case Detail Dialog -->
    <RiskCaseDetailDialog
      v-model="detailOpen"
      :case-id="selectedDetailCaseId"
      @edit-case="openEditForm"
      @open-reassess="openQuickReassess"
      @lookup-law="handleLookupLaw"
    />

    <!-- Create / Edit Case Form Dialog -->
    <RiskCaseFormDialog
      v-model="formOpen"
      :edit-case-id="editingCaseId"
      @submit="handleSaveCase"
    />
  </div>
</template>

<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useQuasar } from 'quasar';
import { buildRiskRegulationQuery } from '@/types/riskAssessment';
import { useRiskAssessmentStore } from '@/stores/riskAssessmentStore';
import { useAuthStore } from '@/stores/authStore';
import type { AppendAssessmentInput, UpsertRiskCaseInput } from '@/services/riskAssessmentService';
import PageHeader from '@/components/common/PageHeader.vue';
import RiskOverviewTab from '@/components/risk/RiskOverviewTab.vue';
import RiskCasesTab from '@/components/risk/RiskCasesTab.vue';
import RiskMatrixHistoryTab from '@/components/risk/RiskMatrixHistoryTab.vue';
import RiskCaseDetailDialog from '@/components/risk/RiskCaseDetailDialog.vue';
import RiskCaseFormDialog from '@/components/risk/RiskCaseFormDialog.vue';

const $q = useQuasar();
const router = useRouter();
const store = useRiskAssessmentStore();
const auth = useAuthStore();

const activeTab = ref<'overview' | 'cases' | 'history'>('overview');
const detailOpen = ref(false);
const selectedDetailCaseId = ref<string | null>(null);
const formOpen = ref(false);
const editingCaseId = ref<string | null>(null);
const historyTabRef = ref<InstanceType<typeof RiskMatrixHistoryTab> | null>(null);

onMounted(() => {
  void store.hydrate();
});

function openDetail(caseId: string) {
  selectedDetailCaseId.value = caseId;
  detailOpen.value = true;
}

function openCreateForm() {
  editingCaseId.value = null;
  formOpen.value = true;
}

function openEditForm(caseId: string) {
  detailOpen.value = false;
  editingCaseId.value = caseId;
  formOpen.value = true;
}

async function openQuickReassess(caseId: string) {
  detailOpen.value = false;
  activeTab.value = 'history';
  await nextTick();
  historyTabRef.value?.openAppendDialog(caseId);
}

async function handleSaveCase(payload: UpsertRiskCaseInput) {
  try {
    const saved = await store.saveCase(payload, auth.currentUser?.displayName || '林雅婷');
    formOpen.value = false;
    $q.notify({
      type: 'positive',
      message: `已於本機 Demo 沙盒保存案件 ${saved.caseNo}（正式 D1 資料未受影響）`,
    });
  } catch (err) {
    $q.notify({
      type: 'negative',
      message: err instanceof Error ? err.message : '保存案件失敗',
    });
  }
}

async function handleAppendVersion(payload: AppendAssessmentInput) {
  try {
    const created = await store.appendReassessment(payload, auth.currentUser?.displayName || '林雅婷');
    $q.notify({
      type: 'positive',
      message: `已新增不可覆蓋版本 ${created.caseId} / V${created.versionNo}（R=${created.riskScore}）`,
    });
  } catch (err) {
    $q.notify({
      type: 'negative',
      message: err instanceof Error ? err.message : '新增評估版本失敗',
    });
  }
}

function handleLookupLaw(caseId: string) {
  const c = store.cases.find((item) => item.id === caseId);
  if (!c) return;
  const q = buildRiskRegulationQuery(c, store.getHazardsForCase(caseId));
  detailOpen.value = false;
  void router.push({
    path: '/regulations',
    query: { q },
  });
}

function confirmResetSandbox() {
  $q.dialog({
    title: '確認重置風險評估 Demo 沙盒？',
    message: '將清除瀏覽器本機新增與修改的示範案件，恢復為 Cloudflare D1 預設之 12 筆示範案件與 25 筆歷史版本。',
    cancel: { flat: true, label: '取消' },
    ok: { unelevated: true, color: 'amber-9', label: '確認重置' },
    persistent: true,
  }).onOk(() => {
    void store.resetDemoSandbox().then(() => {
      $q.notify({ type: 'info', message: '已重置為預設風險評估 Demo 資料。' });
    });
  });
}
</script>

<template>
  <div class="q-gutter-md">
    <!-- Status & Optional Admin Write Unlock Banner -->
    <div class="ss-card q-pa-md">
      <div class="row items-center justify-between q-col-gutter-sm">
        <div class="col-12 col-md">
          <div class="row items-center q-gutter-xs">
            <span class="ss-section-title">法規人工審核與版本治理中心</span>
            <q-badge
              :color="authenticated ? 'positive' : 'blue-grey-7'"
              :label="authenticated ? `寫入已授權（${verifiedAdminId}）` : '公開唯讀展示模式'"
            />
          </div>
          <div class="text-caption text-grey-7 q-mt-xs">
            免密碼即可瀏覽 D1 實際審核佇列（含 AI 抽取待審核規範）與法規版本快照；所有寫入／核准／版本切換操作皆須通過 Cloudflare Worker 後端 <code>ADMIN_API_TOKEN</code> 驗證（不依賴前端角色切換）。
          </div>
        </div>
        <div class="col-auto row items-center q-gutter-xs">
          <q-btn
            v-if="!authenticated"
            outline
            dense
            size="sm"
            color="primary"
            :icon="showUnlockPanel ? 'expand_less' : 'vpn_key'"
            :label="showUnlockPanel ? '收合管理員解鎖' : '管理員寫入解鎖'"
            @click="showUnlockPanel = !showUnlockPanel"
          />
          <q-btn v-else flat dense size="sm" color="grey-7" label="鎖定唯讀" @click="logoutAdmin" />
        </div>
      </div>

      <div v-if="!authenticated && showUnlockPanel" class="row q-col-gutter-sm items-center q-mt-sm q-pt-sm" style="border-top: 1px solid #e2e8f0">
        <div class="col-12 col-sm-5">
          <q-input
            v-model="adminTokenInput"
            type="password"
            outlined
            dense
            label="後端管理員金鑰 (ADMIN_API_TOKEN)"
            placeholder="輸入管理員 Token（僅保留於本次分頁記憶體）"
            @keyup.enter="authenticateAdmin"
          />
        </div>
        <div class="col-12 col-sm-3">
          <q-input
            v-model="reviewerName"
            outlined
            dense
            label="審核人員姓名／職稱（選填）"
            placeholder="例如：工安管理師 林XX"
          />
        </div>
        <div class="col-auto">
          <q-btn
            unelevated
            color="primary"
            icon="lock_open"
            label="驗證後端權限"
            :loading="verifying"
            @click="authenticateAdmin"
          />
        </div>
        <div v-if="authError" class="col-12 text-negative text-caption">
          {{ authError }}
        </div>
      </div>
    </div>

    <!-- Always-Visible Governance Console (Read-only preview by default; writes enabled when backend-authenticated) -->
    <div class="ss-card q-pa-md">
      <q-tabs
        v-model="subTab"
        dense
        align="left"
        active-color="primary"
        indicator-color="primary"
        class="text-grey-7 q-mb-md"
      >
        <q-tab name="review" icon="fact_check" :label="`法規數值人工審核 (${requirements.length})`" />
        <q-tab name="versions" icon="history" :label="`版本控制與更新比對 (${versions.length} 版本 · ${diffs.length} 差異)`" />
      </q-tabs>

      <!-- SUB-TAB 1: HUMAN REVIEW OF STRUCTURED SAFETY REQUIREMENTS -->
      <div v-if="subTab === 'review'">
        <div class="row q-col-gutter-sm items-center q-mb-md">
          <div class="col-12 col-sm-auto">
            <q-btn-toggle
              v-model="statusFilter"
              dense
              no-caps
              unelevated
              size="sm"
              toggle-color="primary"
              color="grey-2"
              text-color="grey-8"
              :options="[
                { label: '全部', value: 'all' },
                { label: '待審核 pending', value: 'pending' },
                { label: '版本異動 outdated', value: 'outdated' },
                { label: '已確認 approved', value: 'approved' },
                { label: '已退回 rejected', value: 'rejected' },
              ]"
              @update:model-value="loadGovernanceData"
            />
          </div>
          <div class="col-12 col-sm-3">
            <q-select
              v-model="pcodeFilter"
              :options="pcodeOptions"
              emit-value
              map-options
              outlined
              dense
              label="篩選法規"
              @update:model-value="loadGovernanceData"
            />
          </div>
          <div class="col-auto">
            <q-btn flat dense icon="refresh" label="重新載入" :loading="loadingData" @click="loadGovernanceData" />
          </div>
        </div>

        <div v-if="loadingData" class="q-pa-lg text-center">
          <q-spinner color="primary" size="28px" />
        </div>

        <div v-else-if="loadError" class="q-pa-md text-negative text-body2">
          {{ loadError }}
        </div>

        <div v-else-if="requirements.length === 0" class="q-pa-lg text-center text-grey-6">
          目前篩選條件下無結構化安全規範。
        </div>

        <div v-else class="q-gutter-sm">
          <div
            v-for="req in requirements"
            :key="req.id"
            class="ss-review-card q-pa-md rounded-borders"
          >
            <div class="row items-start justify-between q-col-gutter-sm q-mb-xs">
              <div class="col">
                <div class="row items-center q-gutter-xs">
                  <q-badge :color="statusColor(req.reviewStatus)" :label="statusLabel(req.reviewStatus)" />
                  <q-badge
                    outline
                    :color="req.verificationTier === 'EHS_HUMAN_VERIFIED' ? 'positive' : req.verificationTier === 'AI_EXTRACTED_PENDING' ? 'warning' : 'teal-8'"
                    :label="req.verificationTierLabel || (req.extractedBy === 'AI_EXTRACTED' ? 'AI 自動抽取，待確認' : '官方法規原文比對通過')"
                  />
                  <span class="text-subtitle2 text-weight-bold text-grey-9">{{ req.requirementItem }}</span>
                </div>
                <div class="text-caption text-grey-7 q-mt-xs ss-mono">
                  《{{ req.regulationName }}》{{ req.articleNo }} {{ req.paragraphRef }} · 版本 {{ req.regulationVersion || '—' }} · ID {{ req.id }}
                </div>
              </div>
              <div class="col-auto row q-gutter-xs">
                <q-btn
                  outline
                  dense
                  size="sm"
                  color="primary"
                  :icon="authenticated ? 'edit' : 'visibility'"
                  :label="authenticated ? '檢視／審核' : '核對原文'"
                  @click="openEditDialog(req)"
                />
              </div>
            </div>

            <div class="row q-col-gutter-sm q-mt-xs text-body2">
              <div class="col-12 col-md-4">
                <span class="text-caption text-grey-6">運算子／數值／單位：</span>
                <b class="text-primary">
                  {{ req.operator }}
                  {{ req.numericValue !== null ? req.numericValue : '法定規定' }}
                  {{ req.numericValueMax !== null ? `~ ${req.numericValueMax}` : '' }}
                  {{ req.unit }}
                </b>
              </div>
              <div class="col-12 col-md-8">
                <span class="text-caption text-grey-6">適用條件：</span>
                <span class="text-grey-9">{{ req.applicableConditions }}</span>
              </div>
              <div class="col-12">
                <span class="text-caption text-grey-6">例外規定：</span>
                <span class="text-grey-8">{{ req.exceptions }}</span>
              </div>
            </div>

            <div class="row items-center justify-between q-mt-sm text-caption text-grey-6">
              <span>
                審核人員：{{ req.verifiedBy || '尚未人工確認' }}
                <span v-if="req.verifiedAt"> · {{ formatDateTime(req.verifiedAt) }}</span>
              </span>
              <span v-if="req.reviewNote">備註：{{ req.reviewNote }}</span>
            </div>
          </div>
        </div>
      </div>

      <!-- SUB-TAB 2: VERSION SNAPSHOTS & OFFICIAL XML UPDATE DIFFS -->
      <div v-else class="q-gutter-md">
        <div class="q-pa-sm q-px-md rounded-borders bg-grey-1 text-caption text-grey-8">
          <b>安全更新政策：</b>官方 XML 更新檢查（<code>node worker/scripts/check-moj-updates.mjs --submit</code>）僅建立 <code>PENDING_REVIEW</code> 差異紀錄，絕不直接覆寫線上正式知識庫。啟用新版本時系統會自動備份現行條文快照（支援回復），並將受異動條文影響之安全規範標記為 <code>outdated</code> 重新進入人工複核。
        </div>

        <div>
          <div class="text-subtitle2 text-weight-bold text-grey-9 q-mb-sm">待審核與歷史版本更新差異</div>
          <div v-if="diffs.length === 0" class="text-caption text-grey-6 q-pa-sm">
            目前尚無待審核之官方 XML 版本差異紀錄（現行 3 部法規與最新匯入版本一致）。
          </div>
          <div v-else class="q-gutter-sm">
            <div v-for="d in diffs" :key="d.id" class="ss-review-card q-pa-md rounded-borders">
              <div class="row items-center justify-between q-col-gutter-sm">
                <div class="col">
                  <div class="row items-center q-gutter-xs">
                    <q-badge
                      :color="d.status === 'PENDING_REVIEW' ? 'warning' : d.status === 'APPLIED' ? 'positive' : 'grey-7'"
                      :label="d.status"
                    />
                    <span class="text-weight-bold text-grey-9">
                      《{{ d.regulationName }}》 {{ d.fromVersion }} → {{ d.toVersion }}
                    </span>
                  </div>
                  <div class="text-caption text-grey-7 q-mt-xs">
                    新增 {{ d.addedCount }} 條 · 修正 {{ d.modifiedCount }} 條 · 刪除 {{ d.removedCount }} 條 · 影響 {{ d.affectedRequirementIds.length }} 項結構化規範
                  </div>
                  <div class="text-caption text-grey-6">{{ d.reviewNote }}</div>
                </div>
                <div v-if="d.status === 'PENDING_REVIEW' && authenticated" class="col-auto row q-gutter-xs">
                  <q-btn
                    unelevated
                    dense
                    size="sm"
                    color="positive"
                    label="確認啟用新版本"
                    @click="handleActivateDiff(d.id)"
                  />
                  <q-btn
                    outline
                    dense
                    size="sm"
                    color="negative"
                    label="退回"
                    @click="handleRejectDiff(d.id)"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        <div>
          <div class="text-subtitle2 text-weight-bold text-grey-9 q-mb-sm">知識庫版本快照（支援回復）</div>
          <q-markup-table flat bordered dense separator="horizontal">
            <thead>
              <tr class="bg-grey-1 text-grey-8">
                <th class="text-left">法規</th>
                <th class="text-left">版本標籤</th>
                <th class="text-center">條文數</th>
                <th class="text-center">狀態</th>
                <th class="text-left">啟用人員／時間</th>
                <th class="text-center">回復</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="v in versions" :key="v.id">
                <td>{{ v.regulationName }} <span class="text-caption text-grey-6 ss-mono">({{ v.pcode }})</span></td>
                <td class="ss-mono">{{ v.versionLabel }}</td>
                <td class="text-center ss-mono">{{ v.articleCount }}</td>
                <td class="text-center">
                  <q-badge :color="v.isActive ? 'positive' : 'grey-6'" :label="v.isActive ? '現行啟用' : '歷史快照'" />
                </td>
                <td class="text-caption">
                  {{ v.activatedBy || '—' }}
                  <span v-if="v.activatedAt"> · {{ formatDateTime(v.activatedAt) }}</span>
                </td>
                <td class="text-center">
                  <q-btn
                    v-if="!v.isActive && v.hasRollbackSnapshot && authenticated"
                    outline
                    dense
                    size="sm"
                    color="warning"
                    icon="restore"
                    label="回復版本"
                    @click="handleRollback(v.id, v.versionLabel)"
                  />
                  <span v-else class="text-caption text-grey-5">{{ v.isActive ? '現行版本' : '唯讀鎖定' }}</span>
                </td>
              </tr>
            </tbody>
          </q-markup-table>
        </div>
      </div>
    </div>

    <!-- Inspect / Edit & Review Dialog -->
    <q-dialog v-model="editDialogOpen" persistent>
      <q-card style="width: 760px; max-width: 96vw">
        <q-card-section class="row items-center justify-between bg-grey-1">
          <div>
            <div class="text-subtitle1 text-weight-bold">
              法規結構化安全規範{{ authenticated ? '人工審核' : '原文對照檢視（唯讀）' }}
            </div>
            <div v-if="editingReq" class="text-caption text-grey-7">
              《{{ editingReq.regulationName }}》{{ editingReq.articleNo }} {{ editingReq.paragraphRef }} · {{ editingReq.regulationVersion }}
            </div>
          </div>
          <q-btn flat round dense icon="close" @click="editDialogOpen = false" />
        </q-card-section>

        <q-card-section v-if="editingReq" class="q-gutter-sm scroll" style="max-height: 70vh">
          <!-- Verbatim Official Article Reference -->
          <div class="q-pa-sm rounded-borders bg-grey-1" style="border: 1px solid #e2e8f0">
            <div class="text-caption text-weight-bold text-grey-8 q-mb-xs">對應官方法規完整原文（核對依據）</div>
            <div class="text-body2 text-grey-9" style="white-space: pre-line; line-height: 1.6; max-height: 180px; overflow-y: auto">
              {{ editingReq.articleFullText || editingReq.verbatimExcerpt }}
            </div>
          </div>

          <q-input v-model="editForm.requirementItem" outlined dense :readonly="!authenticated" label="規範項目名稱" />

          <div class="row q-col-gutter-sm">
            <div class="col-4">
              <q-select
                v-model="editForm.operator"
                :options="operatorOptions"
                :readonly="!authenticated"
                outlined
                dense
                label="比較運算子"
              />
            </div>
            <div class="col-4">
              <q-input
                v-model.number="editForm.numericValue"
                type="number"
                :readonly="!authenticated"
                outlined
                dense
                label="數值"
              />
            </div>
            <div class="col-4">
              <q-input v-model="editForm.unit" :readonly="!authenticated" outlined dense label="單位" />
            </div>
          </div>

          <q-input
            v-model="editForm.applicableConditions"
            type="textarea"
            rows="2"
            :readonly="!authenticated"
            outlined
            dense
            label="適用條件（不可省略）"
          />
          <q-input
            v-model="editForm.exceptions"
            type="textarea"
            rows="2"
            :readonly="!authenticated"
            outlined
            dense
            label="例外規定"
          />
          <q-input
            v-model="editForm.reviewNote"
            :readonly="!authenticated"
            outlined
            dense
            label="審核備註（留存稽核軌跡）"
          />

          <div v-if="!authenticated" class="text-caption text-grey-7 q-pt-xs">
            * 目前為公開唯讀展示模式；欲修改審核狀態請先於頁面頂部點選「管理員寫入解鎖」並通過後端 <code>ADMIN_API_TOKEN</code> 驗證。
          </div>
        </q-card-section>

        <q-card-actions align="right" class="q-pa-md bg-grey-1">
          <q-btn flat label="關閉" @click="editDialogOpen = false" />
          <template v-if="authenticated">
            <q-btn
              outline
              color="warning"
              label="標記版本異動 (outdated)"
              :loading="savingReview"
              @click="submitReview('outdated')"
            />
            <q-btn
              outline
              color="negative"
              label="退回 (rejected)"
              :loading="savingReview"
              @click="submitReview('rejected')"
            />
            <q-btn
              unelevated
              color="positive"
              icon="check"
              label="人工確認通過 (approved)"
              :loading="savingReview"
              @click="submitReview('approved')"
            />
          </template>
        </q-card-actions>
      </q-card>
    </q-dialog>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { useQuasar } from 'quasar';
import {
  regulationApiService,
  type AdminRequirementItem,
  type AdminVersionsResponse,
  type NormalizedReviewStatus,
} from '@/services/regulationApiService';
import { formatDateTime } from '@/utils/date';

const $q = useQuasar();

// Admin token held strictly in volatile memory (never written to localStorage or committed)
const showUnlockPanel = ref(false);
const adminTokenInput = ref('');
const activeAdminToken = ref('');
const reviewerName = ref('');
const verifiedAdminId = ref('');
const authenticated = ref(false);
const verifying = ref(false);
const authError = ref<string | null>(null);

const subTab = ref<'review' | 'versions'>('review');
const statusFilter = ref('all');
const pcodeFilter = ref('');
const loadingData = ref(false);
const loadError = ref<string | null>(null);
const requirements = ref<AdminRequirementItem[]>([]);
const versions = ref<AdminVersionsResponse['versions']>([]);
const diffs = ref<AdminVersionsResponse['diffs']>([]);

const editDialogOpen = ref(false);
const editingReq = ref<AdminRequirementItem | null>(null);
const savingReview = ref(false);
const editForm = reactive({
  requirementItem: '',
  operator: '>=',
  numericValue: null as number | null,
  numericValueMax: null as number | null,
  unit: '',
  applicableConditions: '',
  exceptions: '',
  reviewNote: '',
});

const pcodeOptions = [
  { label: '全部六部法規', value: '' },
  { label: '營造安全衛生設施標準 (N0060014)', value: 'N0060014' },
  { label: '職業安全衛生設施規則 (N0060009)', value: 'N0060009' },
  { label: '職業安全衛生法 (N0060001)', value: 'N0060001' },
  { label: '職業安全衛生法施行細則 (N0060002)', value: 'N0060002' },
  { label: '職業安全衛生管理辦法 (N0060027)', value: 'N0060027' },
  { label: '職業安全衛生教育訓練規則 (N0060010)', value: 'N0060010' },
];

const operatorOptions = ['>=', '<=', '>', '<', '=', 'RANGE', 'REQUIREMENT'];

function statusLabel(s: NormalizedReviewStatus): string {
  const map: Record<NormalizedReviewStatus, string> = {
    pending: '待審核 (pending)',
    approved: '已確認 (approved)',
    rejected: '已退回 (rejected)',
    outdated: '版本異動待複核 (outdated)',
  };
  return map[s] || s;
}

function statusColor(s: NormalizedReviewStatus): string {
  if (s === 'approved') return 'positive';
  if (s === 'pending') return 'warning';
  if (s === 'outdated') return 'deep-orange';
  return 'negative';
}

async function loadGovernanceData() {
  loadingData.value = true;
  loadError.value = null;
  try {
    if (authenticated.value && activeAdminToken.value) {
      const [reqRes, verRes] = await Promise.all([
        regulationApiService.listAdminRequirements(activeAdminToken.value, {
          status: statusFilter.value,
          pcode: pcodeFilter.value || undefined,
        }),
        regulationApiService.getAdminVersions(activeAdminToken.value),
      ]);
      requirements.value = reqRes.requirements;
      versions.value = verRes.versions;
      diffs.value = verRes.diffs;
    } else {
      const preview = await regulationApiService.getGovernancePreview({
        status: statusFilter.value,
        pcode: pcodeFilter.value || undefined,
      });
      requirements.value = preview.requirements;
      versions.value = preview.versions;
      diffs.value = preview.diffs;
    }
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : '無法載入法規治理資料';
  } finally {
    loadingData.value = false;
  }
}

async function authenticateAdmin() {
  if (!adminTokenInput.value.trim()) {
    authError.value = '請輸入管理員金鑰 (ADMIN_API_TOKEN)。';
    return;
  }
  verifying.value = true;
  authError.value = null;
  try {
    const res = await regulationApiService.verifyAdminToken(
      adminTokenInput.value.trim(),
      reviewerName.value.trim()
    );
    activeAdminToken.value = adminTokenInput.value.trim();
    verifiedAdminId.value = res.adminIdentity;
    authenticated.value = true;
    showUnlockPanel.value = false;
    adminTokenInput.value = '';
    await loadGovernanceData();
  } catch (err) {
    authenticated.value = false;
    authError.value = err instanceof Error ? err.message : '管理員驗證失敗';
  } finally {
    verifying.value = false;
  }
}

function logoutAdmin() {
  activeAdminToken.value = '';
  authenticated.value = false;
  verifiedAdminId.value = '';
  void loadGovernanceData();
}

function openEditDialog(req: AdminRequirementItem) {
  editingReq.value = req;
  editForm.requirementItem = req.requirementItem;
  editForm.operator = req.operator;
  editForm.numericValue = req.numericValue;
  editForm.numericValueMax = req.numericValueMax;
  editForm.unit = req.unit;
  editForm.applicableConditions = req.applicableConditions;
  editForm.exceptions = req.exceptions;
  editForm.reviewNote = req.reviewNote;
  editDialogOpen.value = true;
}

async function submitReview(newStatus: NormalizedReviewStatus) {
  if (!editingReq.value || !activeAdminToken.value) return;
  savingReview.value = true;
  try {
    await regulationApiService.updateAdminRequirement(activeAdminToken.value, editingReq.value.id, {
      requirementItem: editForm.requirementItem,
      operator: editForm.operator,
      numericValue:
        editForm.numericValue === null || String(editForm.numericValue) === ''
          ? null
          : Number(editForm.numericValue),
      numericValueMax: editForm.numericValueMax,
      unit: editForm.unit,
      applicableConditions: editForm.applicableConditions,
      exceptions: editForm.exceptions,
      reviewStatus: newStatus,
      reviewNote: editForm.reviewNote,
      reviewerName: reviewerName.value.trim() || verifiedAdminId.value,
    });
    editDialogOpen.value = false;
    $q.notify({ type: 'positive', message: `已更新審核狀態為 ${statusLabel(newStatus)}` });
    await loadGovernanceData();
  } catch (err) {
    $q.notify({ type: 'negative', message: err instanceof Error ? err.message : '更新失敗' });
  } finally {
    savingReview.value = false;
  }
}

async function handleActivateDiff(diffId: string) {
  if (!activeAdminToken.value) return;
  $q.dialog({
    title: '確認啟用新法規版本',
    message: '啟用前系統會自動備份現行條文快照，並將受異動條文影響之安全規範標記為 outdated 待重新確認。確定啟用嗎？',
    cancel: true,
    persistent: true,
  }).onOk(async () => {
    try {
      const res = await regulationApiService.activateUpdateDiff(activeAdminToken.value, diffId);
      $q.notify({
        type: 'positive',
        message: `新版本已啟用，共 ${res.outdatedRequirementsCount} 項受影響規範轉入待複核 (outdated)。`,
      });
      await loadGovernanceData();
    } catch (err) {
      $q.notify({ type: 'negative', message: err instanceof Error ? err.message : '啟用失敗' });
    }
  });
}

async function handleRejectDiff(diffId: string) {
  if (!activeAdminToken.value) return;
  try {
    await regulationApiService.rejectUpdateDiff(activeAdminToken.value, diffId);
    $q.notify({ type: 'info', message: '已退回本次版本更新差異。' });
    await loadGovernanceData();
  } catch (err) {
    $q.notify({ type: 'negative', message: err instanceof Error ? err.message : '退回失敗' });
  }
}

async function handleRollback(versionId: string, versionLabel: string) {
  if (!activeAdminToken.value) return;
  $q.dialog({
    title: '確認回復歷史版本',
    message: `確定要將法規條文回復至歷史快照「${versionLabel}」嗎？`,
    cancel: true,
    persistent: true,
  }).onOk(async () => {
    try {
      const res = await regulationApiService.rollbackVersion(activeAdminToken.value, versionId);
      $q.notify({
        type: 'positive',
        message: `已成功回復至 ${res.restoredVersion}（共還原 ${res.restoredArticleCount} 條原文）。`,
      });
      await loadGovernanceData();
    } catch (err) {
      $q.notify({ type: 'negative', message: err instanceof Error ? err.message : '回復失敗' });
    }
  });
}

onMounted(() => {
  void loadGovernanceData();
});
</script>

<style scoped>
.ss-review-card {
  background-color: #ffffff;
  border: 1px solid #e2e8f0;
}
</style>

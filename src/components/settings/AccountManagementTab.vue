<template>
  <div class="ss-card q-pa-md">
    <div class="row items-center justify-between q-col-gutter-sm q-mb-md">
      <div class="col-12 col-md">
        <div class="ss-section-title">帳號管理（管理員統一建立與權限控管）</div>
        <div class="text-caption text-grey-6">
          {{
            auth.isSuperAdmin
              ? '系統管理員視角：可管理全區（北／中／南）帳號、工地授權與一次性密碼重設；帳號採停用保留制，不直接刪除。'
              : `區域管理員視角：僅可檢視及管理授權區域（${auth.authorizedRegions.map((r) => r.name).join('、')}）之帳號，不可跨區操作。`
          }}
        </div>
      </div>
      <div class="col-12 col-md-auto">
        <q-btn
          unelevated
          color="primary"
          icon="person_add"
          label="新增帳號"
          @click="openCreateDialog"
        />
      </div>
    </div>

    <!-- Search & Filters -->
    <div class="row q-col-gutter-sm q-mb-md">
      <div class="col-12 col-md-4">
        <q-input
          v-model="searchQuery"
          outlined
          dense
          clearable
          placeholder="搜尋帳號、姓名、承攬商或工地..."
          @keyup.enter="loadUsers"
        >
          <template #prepend>
            <q-icon name="search" size="18px" />
          </template>
        </q-input>
      </div>
      <div class="col-6 col-md-2">
        <q-select
          v-model="regionFilter"
          :options="regionFilterOptions"
          emit-value
          map-options
          outlined
          dense
          label="所屬區域"
          @update:model-value="loadUsers"
        />
      </div>
      <div class="col-6 col-md-2">
        <q-select
          v-model="roleFilter"
          :options="roleFilterOptions"
          emit-value
          map-options
          outlined
          dense
          label="系統角色"
          @update:model-value="loadUsers"
        />
      </div>
      <div class="col-6 col-md-2">
        <q-select
          v-model="statusFilter"
          :options="statusFilterOptions"
          emit-value
          map-options
          outlined
          dense
          label="帳號狀態"
          @update:model-value="loadUsers"
        />
      </div>
      <div class="col-6 col-md-2">
        <q-btn
          outline
          color="primary"
          icon="search"
          label="查詢"
          class="full-width"
          :loading="loading"
          @click="loadUsers"
        />
      </div>
    </div>

    <q-banner v-if="loadError" dense rounded class="bg-red-1 text-negative q-mb-md">
      {{ loadError }}
    </q-banner>

    <q-table
      flat
      bordered
      dense
      class="ss-table-clean"
      row-key="id"
      :rows="users"
      :columns="columns"
      :loading="loading"
      :pagination="{ rowsPerPage: 15 }"
      wrap-cells
    >
      <template #body-cell-username="props">
        <q-td :props="props">
          <div class="ss-mono text-weight-bold text-grey-9">{{ props.row.username }}</div>
          <q-badge v-if="props.row.isDemo" outline color="amber-9" label="Demo 隔離" />
          <q-badge
            v-else-if="props.row.mustChangePassword"
            outline
            color="deep-orange-8"
            label="需變更密碼"
          />
        </q-td>
      </template>

      <template #body-cell-roleCode="props">
        <q-td :props="props">
          <q-badge :color="roleColor(props.row.roleCode)" :label="props.row.roleName" />
          <div v-if="props.row.safetyTierName" class="text-caption text-grey-6 q-mt-xs" style="font-size: 11px">
            {{ shortTierLabel(props.row.safetyTierName) }}
          </div>
        </q-td>
      </template>

      <template #body-cell-primaryRegionName="props">
        <q-td :props="props">
          <q-badge
            v-for="rid in props.row.assignedRegionIds"
            :key="rid"
            outline
            color="primary"
            class="q-mr-xs q-mb-xs"
            :label="regionLabel(rid)"
          />
        </q-td>
      </template>

      <template #body-cell-primarySiteName="props">
        <q-td :props="props">
          <div class="text-body2 text-grey-9">{{ props.row.primarySiteName || '—' }}</div>
          <div
            v-if="props.row.assignedProjectIds && props.row.assignedProjectIds.length > 1"
            class="text-caption text-grey-6"
          >
            共授權 {{ props.row.assignedProjectIds.length }} 座工地
          </div>
        </q-td>
      </template>

      <template #body-cell-contractor="props">
        <q-td :props="props">
          <div v-if="props.row.contractorId" class="ss-mono text-caption text-amber-10 text-weight-bold">
            {{ props.row.contractorId }}
          </div>
          <div class="text-caption text-grey-7">{{ props.row.companyName || '—' }}</div>
        </q-td>
      </template>

      <template #body-cell-status="props">
        <q-td :props="props">
          <q-badge
            :color="props.row.status === 'ACTIVE' ? 'positive' : 'grey-7'"
            :label="props.row.status === 'ACTIVE' ? '啟用中' : '已停用'"
          />
        </q-td>
      </template>

      <template #body-cell-lastLoginAt="props">
        <q-td :props="props" class="text-caption ss-mono">
          {{ props.row.lastLoginAt ? formatDateTime(props.row.lastLoginAt) : '尚未登入' }}
        </q-td>
      </template>

      <template #body-cell-createdAt="props">
        <q-td :props="props" class="text-caption ss-mono">
          {{ formatDateTime(props.row.createdAt) }}
        </q-td>
      </template>

      <template #body-cell-actions="props">
        <q-td :props="props" class="text-right">
          <div class="row items-center justify-end no-wrap q-gutter-xs">
            <q-btn
              flat
              dense
              size="sm"
              color="primary"
              icon="edit"
              title="編輯基本資料、角色與區域工地權限"
              :disable="props.row.isDemo"
              @click="openEditDialog(props.row)"
            />
            <q-btn
              flat
              dense
              size="sm"
              :color="props.row.status === 'ACTIVE' ? 'warning' : 'positive'"
              :icon="props.row.status === 'ACTIVE' ? 'block' : 'check_circle'"
              :title="props.row.status === 'ACTIVE' ? '停用帳號（保留歷史紀錄）' : '重新啟用帳號'"
              :disable="props.row.isDemo || props.row.id === auth.authUser?.id"
              @click="confirmToggleStatus(props.row)"
            />
            <q-btn
              flat
              dense
              size="sm"
              color="deep-orange"
              icon="lock_reset"
              title="發起一次性密碼重設"
              :disable="props.row.isDemo"
              @click="openResetDialog(props.row)"
            />
            <q-btn
              flat
              dense
              size="sm"
              color="blue-grey-7"
              icon="history"
              title="查看登入紀錄"
              @click="openLoginLogsDialog(props.row)"
            />
          </div>
        </q-td>
      </template>
    </q-table>

    <!-- Create / Edit Account Dialog -->
    <q-dialog v-model="formOpen" persistent>
      <q-card style="width: 580px; max-width: 95vw">
        <q-card-section class="bg-grey-1 row items-center justify-between">
          <div class="text-subtitle1 text-weight-bold text-grey-9">
            {{ editingUser ? `編輯帳號：${editingUser.username}` : '新增系統帳號' }}
          </div>
          <q-btn flat round dense icon="close" v-close-popup />
        </q-card-section>

        <q-card-section class="q-gutter-sm">
          <q-input
            v-if="!editingUser"
            v-model="form.username"
            outlined
            dense
            label="登入帳號 *"
            hint="4～32 碼英數字或 . _ -"
          />
          <q-input
            v-if="!editingUser"
            v-model="form.password"
            type="password"
            outlined
            dense
            label="初始密碼 *"
            hint="至少 8 個字元（採 PBKDF2-SHA256 雜湊儲存，首次登入可更改）"
          />
          <div class="row q-col-gutter-sm">
            <div class="col-12 col-sm-6">
              <q-input v-model="form.displayName" outlined dense label="使用者姓名 *" />
            </div>
            <div class="col-12 col-sm-6">
              <q-input v-model="form.companyName" outlined dense label="所屬公司／單位" />
            </div>
          </div>

          <div class="row q-col-gutter-sm">
            <div class="col-12 col-sm-6">
              <q-select
                v-model="form.roleCode"
                :options="assignableRoleOptions"
                emit-value
                map-options
                outlined
                dense
                label="資訊系統角色 *"
              />
            </div>
            <div class="col-12 col-sm-6">
              <q-select
                v-model="form.primaryRegionId"
                :options="assignableRegionOptions"
                emit-value
                map-options
                outlined
                dense
                label="主要授權區域 *"
                @update:model-value="onPrimaryRegionChanged"
              />
            </div>
          </div>

          <q-banner
            v-if="form.roleCode === 'SUPER_ADMIN'"
            dense
            rounded
            class="bg-deep-purple-1 text-deep-purple-10 text-caption"
          >
            高權限提醒：「系統管理員」具備全區域帳號與權限管理權限，儲存前將再次確認；權限異動後會自動撤銷目標帳號既有工作階段。
          </q-banner>

          <q-select
            v-if="auth.isSuperAdmin"
            v-model="form.assignedRegionIds"
            :options="assignableRegionOptions"
            emit-value
            map-options
            multiple
            use-chips
            outlined
            dense
            label="可存取區域範圍"
          />

          <q-select
            v-model="form.assignedProjectIds"
            :options="availableProjectOptions"
            emit-value
            map-options
            multiple
            use-chips
            outlined
            dense
            label="授權工地範圍（區域 → 工地隔離）"
            hint="留空將自動綁定所選區域之預設主工地"
          />

          <q-input
            v-if="form.roleCode === 'CONTRACTOR' || form.roleCode === 'GENERAL_USER'"
            v-model="form.contractorId"
            outlined
            dense
            :label="form.roleCode === 'CONTRACTOR' ? '所屬承攬商代碼 *' : '所屬承攬商代碼（選填）'"
            hint="例如北區 CTR-001、中區 CTR-C-01、南區 CTR-S-01（後端強制承攬商隔離用）"
          />
        </q-card-section>

        <q-card-actions align="right">
          <q-btn flat color="grey-7" label="取消" v-close-popup />
          <q-btn
            unelevated
            color="primary"
            :loading="saving"
            :label="editingUser ? '儲存變更' : '建立帳號'"
            @click="confirmAndSubmitForm"
          />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <!-- Secure One-Time Password Reset Dialog (NEVER displays existing password!) -->
    <q-dialog v-model="resetOpen" persistent>
      <q-card style="width: 480px; max-width: 95vw">
        <q-card-section class="bg-grey-1 row items-center justify-between">
          <div class="text-subtitle1 text-weight-bold text-grey-9">
            管理員發起密碼重設：{{ resetTarget?.username }}
          </div>
          <q-btn flat round dense icon="close" v-close-popup />
        </q-card-section>
        <q-card-section class="q-gutter-sm">
          <q-banner dense rounded class="bg-orange-1 text-orange-10 text-caption">
            安全原則：系統絕不顯示既有密碼。發起重設後將立即撤銷該帳號所有既有工作階段，並產生僅顯示一次、30 分鐘有效的一次性重設代碼。
          </q-banner>

          <div v-if="issuedResetToken" class="q-pa-sm bg-grey-1 rounded-borders">
            <div class="text-caption text-grey-7 q-mb-xs">
              一次性密碼重設代碼（僅顯示本次，請透過安全管道交付使用者至登入頁完成設定）：
            </div>
            <div class="row items-center justify-between no-wrap q-gutter-xs">
              <code class="text-subtitle2 text-weight-bold text-primary">{{ issuedResetToken }}</code>
              <q-btn
                flat
                dense
                color="primary"
                icon="content_copy"
                label="複製"
                @click="copyResetToken"
              />
            </div>
            <div class="text-caption text-grey-6 q-mt-xs">
              有效期限：{{ issuedResetExpiresAt ? formatDateTime(issuedResetExpiresAt) : '30 分鐘內' }}
            </div>
          </div>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat color="grey-7" :label="issuedResetToken ? '關閉' : '取消'" v-close-popup />
          <q-btn
            v-if="!issuedResetToken"
            unelevated
            color="deep-orange"
            icon="vpn_key"
            label="產生一次性重設代碼"
            :loading="saving"
            @click="submitOneTimeReset"
          />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <!-- User Login Logs Modal -->
    <q-dialog v-model="loginLogsOpen">
      <q-card style="width: 720px; max-width: 96vw">
        <q-card-section class="bg-grey-1 row items-center justify-between">
          <div>
            <div class="text-subtitle1 text-weight-bold text-grey-9">
              登入紀錄：{{ loginLogsTarget?.displayName }}（{{ loginLogsTarget?.username }}）
            </div>
            <div class="text-caption text-grey-6">僅記錄登入結果、區域與時間，絕不儲存密碼或完整憑證</div>
          </div>
          <q-btn flat round dense icon="close" v-close-popup />
        </q-card-section>
        <q-card-section>
          <q-table
            flat
            bordered
            dense
            row-key="id"
            :rows="userLoginLogs"
            :columns="loginLogColumns"
            :loading="loginLogsLoading"
            :pagination="{ rowsPerPage: 10 }"
            no-data-label="尚無登入紀錄"
          >
            <template #body-cell-result="props">
              <q-td :props="props">
                <q-badge
                  :color="loginResultColor(props.row.result)"
                  :label="loginResultLabel(props.row.result)"
                />
              </q-td>
            </template>
            <template #body-cell-createdAt="props">
              <q-td :props="props" class="ss-mono text-caption">
                {{ formatDateTime(props.row.createdAt) }}
              </q-td>
            </template>
          </q-table>
        </q-card-section>
      </q-card>
    </q-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useQuasar, type QTableColumn } from 'quasar';
import {
  PROJECT_FALLBACK_LIST,
  REGION_FALLBACK_LIST,
  SYSTEM_ROLE_META,
  type AuthUserProfile,
  type LoginLogItem,
  type ProjectInfo,
  type RegionCode,
  type SystemRoleCode,
} from '@/types/auth';
import { authApiService } from '@/services/authApiService';
import { useAuthStore } from '@/stores/authStore';
import { formatDateTime } from '@/utils/date';

const $q = useQuasar();
const auth = useAuthStore();

const loading = ref(false);
const saving = ref(false);
const loadError = ref<string | null>(null);
const users = ref<AuthUserProfile[]>([]);
const projects = ref<ProjectInfo[]>(PROJECT_FALLBACK_LIST);

const searchQuery = ref('');
const regionFilter = ref<string>('ALL');
const roleFilter = ref<string>('ALL');
const statusFilter = ref<string>('ALL');

const formOpen = ref(false);
const editingUser = ref<AuthUserProfile | null>(null);
const form = reactive({
  username: '',
  password: '',
  displayName: '',
  companyName: '',
  contractorId: '',
  roleCode: 'SAFETY_OFFICER' as SystemRoleCode,
  primaryRegionId: 'NORTH' as RegionCode,
  assignedRegionIds: ['NORTH'] as RegionCode[],
  assignedProjectIds: ['SITE-FAB-X1'] as string[],
});

const resetOpen = ref(false);
const resetTarget = ref<AuthUserProfile | null>(null);
const issuedResetToken = ref<string | null>(null);
const issuedResetExpiresAt = ref<string | null>(null);

const loginLogsOpen = ref(false);
const loginLogsLoading = ref(false);
const loginLogsTarget = ref<AuthUserProfile | null>(null);
const userLoginLogs = ref<LoginLogItem[]>([]);

const regionFilterOptions = computed(() => {
  const base = auth.isSuperAdmin ? REGION_FALLBACK_LIST : auth.authorizedRegions;
  return [{ label: '全部區域', value: 'ALL' }, ...base.map((r) => ({ label: r.name, value: r.id }))];
});

const roleFilterOptions = [
  { label: '全部角色', value: 'ALL' },
  ...(Object.keys(SYSTEM_ROLE_META) as SystemRoleCode[]).map((code) => ({
    label: SYSTEM_ROLE_META[code].label,
    value: code,
  })),
];

const statusFilterOptions = [
  { label: '全部狀態', value: 'ALL' },
  { label: '啟用中', value: 'ACTIVE' },
  { label: '已停用', value: 'DISABLED' },
];

const assignableRoleOptions = computed(() =>
  (Object.keys(SYSTEM_ROLE_META) as SystemRoleCode[])
    .filter((code) => (auth.isSuperAdmin || code !== 'SUPER_ADMIN') && code !== 'DEMO_GUEST')
    .map((code) => ({
      label: `${SYSTEM_ROLE_META[code].label} (${code})`,
      value: code,
    }))
);

const assignableRegionOptions = computed(() => {
  const base = auth.isSuperAdmin ? REGION_FALLBACK_LIST : auth.authorizedRegions;
  return base.map((r) => ({ label: `${r.name} (${r.id})`, value: r.id }));
});

const availableProjectOptions = computed(() => {
  const allowedRegs = new Set<RegionCode>(
    auth.isSuperAdmin
      ? [form.primaryRegionId, ...form.assignedRegionIds]
      : [form.primaryRegionId]
  );
  return projects.value
    .filter((p) => allowedRegs.has(p.regionId))
    .map((p) => ({
      label: `[${regionLabel(p.regionId)}] ${p.name}`,
      value: p.id,
    }));
});

const columns: QTableColumn<AuthUserProfile>[] = [
  { name: 'username', label: '帳號', field: 'username', align: 'left' },
  { name: 'displayName', label: '姓名', field: 'displayName', align: 'left' },
  { name: 'roleCode', label: '角色', field: 'roleCode', align: 'left' },
  { name: 'primaryRegionName', label: '所屬區域', field: 'primaryRegionName', align: 'left' },
  { name: 'primarySiteName', label: '所屬工地', field: 'primarySiteName', align: 'left' },
  { name: 'contractor', label: '所屬承攬商', field: 'companyName', align: 'left' },
  { name: 'status', label: '帳號狀態', field: 'status', align: 'center' },
  { name: 'lastLoginAt', label: '最後登入時間', field: 'lastLoginAt', align: 'left' },
  { name: 'createdAt', label: '建立時間', field: 'createdAt', align: 'left' },
  { name: 'actions', label: '操作', field: 'id', align: 'right' },
];

const loginLogColumns: QTableColumn<LoginLogItem>[] = [
  { name: 'createdAt', label: '時間', field: 'createdAt', align: 'left' },
  { name: 'result', label: '結果', field: 'result', align: 'center' },
  { name: 'regionId', label: '區域', field: (r) => (r.regionId ? regionLabel(r.regionId as RegionCode) : '—'), align: 'left' },
  { name: 'failureReason', label: '說明', field: (r) => r.failureReason || '驗證成功', align: 'left' },
  { name: 'ipAddress', label: '來源 IP', field: (r) => r.ipAddress || '—', align: 'left' },
];

function regionLabel(rid: RegionCode): string {
  return REGION_FALLBACK_LIST.find((r) => r.id === rid)?.name ?? rid;
}

function roleColor(code: SystemRoleCode): string {
  return SYSTEM_ROLE_META[code]?.color ?? 'grey-7';
}

function shortTierLabel(label: string): string {
  return label.length > 18 ? `${label.slice(0, 18)}…` : label;
}

function loginResultColor(result: LoginLogItem['result']): string {
  if (result === 'SUCCESS') return 'positive';
  if (result === 'LOCKED' || result === 'DISABLED') return 'negative';
  return 'warning';
}

function loginResultLabel(result: LoginLogItem['result']): string {
  const map: Record<LoginLogItem['result'], string> = {
    SUCCESS: '登入成功',
    FAILED: '密碼錯誤',
    LOCKED: '連續失敗鎖定',
    DISABLED: '帳號已停用',
    REGION_DENIED: '跨區遭拒',
  };
  return map[result] ?? result;
}

function onPrimaryRegionChanged(nextRegion: RegionCode) {
  if (!form.assignedRegionIds.includes(nextRegion)) {
    form.assignedRegionIds = [nextRegion, ...form.assignedRegionIds];
  }
  const firstProj = projects.value.find((p) => p.regionId === nextRegion);
  if (firstProj && !form.assignedProjectIds.includes(firstProj.id)) {
    form.assignedProjectIds = [firstProj.id];
  }
}

async function loadUsers() {
  if (!auth.authToken) return;
  loading.value = true;
  loadError.value = null;
  try {
    const [res, projList] = await Promise.all([
      authApiService.listUsers(auth.authToken, {
        regionId: regionFilter.value,
        roleCode: roleFilter.value,
        status: statusFilter.value,
        q: searchQuery.value,
      }),
      authApiService.listProjects(auth.authToken).catch(() => PROJECT_FALLBACK_LIST),
    ]);
    users.value = res.users;
    if (projList.length > 0) projects.value = projList;
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : '無法載入帳號列表';
  } finally {
    loading.value = false;
  }
}

function openCreateDialog() {
  editingUser.value = null;
  const defaultRegion = auth.activeRegion.id;
  const defaultProj = projects.value.find((p) => p.regionId === defaultRegion)?.id;
  form.username = '';
  form.password = '';
  form.displayName = '';
  form.companyName = '';
  form.contractorId = '';
  form.roleCode = 'SAFETY_OFFICER';
  form.primaryRegionId = defaultRegion;
  form.assignedRegionIds = [defaultRegion];
  form.assignedProjectIds = defaultProj ? [defaultProj] : [];
  formOpen.value = true;
}

function openEditDialog(user: AuthUserProfile) {
  editingUser.value = user;
  form.username = user.username;
  form.password = '';
  form.displayName = user.displayName;
  form.companyName = user.companyName;
  form.contractorId = user.contractorId ?? '';
  form.roleCode = user.roleCode;
  form.primaryRegionId = user.primaryRegionId;
  form.assignedRegionIds = [...user.assignedRegionIds];
  form.assignedProjectIds =
    user.assignedProjectIds && user.assignedProjectIds.length > 0
      ? [...user.assignedProjectIds]
      : user.primarySiteId
        ? [user.primarySiteId]
        : [];
  formOpen.value = true;
}

function confirmAndSubmitForm() {
  if (form.roleCode === 'SUPER_ADMIN') {
    $q.dialog({
      title: '高權限指派確認',
      message: `您即將指派「系統管理員」角色給帳號 ${editingUser.value?.username || form.username}，此角色具備全區域帳號與系統管理權限，確認繼續？`,
      cancel: { flat: true, label: '取消' },
      ok: { unelevated: true, color: 'deep-purple', label: '確認指派' },
      persistent: true,
    }).onOk(() => {
      void submitForm();
    });
    return;
  }
  void submitForm();
}

async function submitForm() {
  if (!auth.authToken) return;
  saving.value = true;
  try {
    const primaryProjectId = form.assignedProjectIds[0];
    const primaryProjObj = projects.value.find((p) => p.id === primaryProjectId);
    const contractorVal =
      form.roleCode === 'CONTRACTOR' || form.roleCode === 'GENERAL_USER'
        ? form.contractorId.trim() || null
        : null;

    if (editingUser.value) {
      await authApiService.updateUser(auth.authToken, editingUser.value.id, {
        displayName: form.displayName,
        companyName: form.companyName,
        contractorId: contractorVal,
        roleCode: form.roleCode,
        primaryRegionId: form.primaryRegionId,
        assignedRegionIds: auth.isSuperAdmin ? form.assignedRegionIds : [form.primaryRegionId],
        assignedProjectIds: form.assignedProjectIds,
        primarySiteId: primaryProjObj?.id,
        primarySiteName: primaryProjObj?.name,
      });
      $q.notify({
        type: 'positive',
        message: `已更新帳號 ${editingUser.value.username}（若有角色或權限異動已自動撤銷舊工作階段）`,
      });
    } else {
      await authApiService.createUser(auth.authToken, {
        username: form.username,
        password: form.password,
        displayName: form.displayName,
        companyName: form.companyName,
        contractorId: contractorVal,
        roleCode: form.roleCode,
        primaryRegionId: form.primaryRegionId,
        assignedRegionIds: auth.isSuperAdmin ? form.assignedRegionIds : [form.primaryRegionId],
        assignedProjectIds: form.assignedProjectIds,
        primarySiteId: primaryProjObj?.id,
        primarySiteName: primaryProjObj?.name,
      });
      $q.notify({ type: 'positive', message: `已建立帳號 ${form.username}` });
    }
    formOpen.value = false;
    await loadUsers();
  } catch (err) {
    $q.notify({
      type: 'negative',
      message: err instanceof Error ? err.message : '儲存帳號失敗',
    });
  } finally {
    saving.value = false;
  }
}

function confirmToggleStatus(user: AuthUserProfile) {
  const nextStatus = user.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
  const isDisabling = nextStatus === 'DISABLED';
  $q.dialog({
    title: isDisabling ? `確認停用帳號「${user.username}」？` : `確認啟用帳號「${user.username}」？`,
    message: isDisabling
      ? '停用後將保留所有歷史操作稽核紀錄，但立即撤銷此帳號所有登入工作階段並禁止登入。'
      : '重新啟用後，此帳號可依既有授權角色與區域範圍再次登入系統。',
    cancel: { flat: true, label: '取消' },
    ok: {
      unelevated: true,
      color: isDisabling ? 'warning' : 'positive',
      label: isDisabling ? '確認停用' : '確認啟用',
    },
    persistent: true,
  }).onOk(() => {
    void toggleStatus(user, nextStatus);
  });
}

async function toggleStatus(user: AuthUserProfile, nextStatus: 'ACTIVE' | 'DISABLED') {
  if (!auth.authToken) return;
  try {
    await authApiService.updateUser(auth.authToken, user.id, { status: nextStatus });
    $q.notify({
      type: nextStatus === 'ACTIVE' ? 'positive' : 'warning',
      message:
        nextStatus === 'ACTIVE'
          ? `已啟用帳號 ${user.username}`
          : `已停用帳號 ${user.username} 並即時撤銷所有工作階段`,
    });
    await loadUsers();
  } catch (err) {
    $q.notify({
      type: 'negative',
      message: err instanceof Error ? err.message : '變更帳號狀態失敗',
    });
  }
}

function openResetDialog(user: AuthUserProfile) {
  resetTarget.value = user;
  issuedResetToken.value = null;
  issuedResetExpiresAt.value = null;
  resetOpen.value = true;
}

async function submitOneTimeReset() {
  if (!auth.authToken || !resetTarget.value) return;
  saving.value = true;
  try {
    const res = await authApiService.resetUserPassword(auth.authToken, resetTarget.value.id, {
      mode: 'ONE_TIME_TOKEN',
    });
    issuedResetToken.value = res.resetToken ?? null;
    issuedResetExpiresAt.value = res.expiresAt ?? null;
    $q.notify({
      type: 'positive',
      message: `已為 ${resetTarget.value.username} 產生一次性密碼重設代碼，並撤銷其既有工作階段`,
    });
  } catch (err) {
    $q.notify({
      type: 'negative',
      message: err instanceof Error ? err.message : '發起密碼重設失敗',
    });
  } finally {
    saving.value = false;
  }
}

async function copyResetToken() {
  if (!issuedResetToken.value) return;
  try {
    await navigator.clipboard.writeText(issuedResetToken.value);
    $q.notify({ type: 'positive', message: '已複製一次性重設代碼' });
  } catch {
    $q.notify({ type: 'info', message: '請手動選取並複製代碼' });
  }
}

async function openLoginLogsDialog(user: AuthUserProfile) {
  if (!auth.authToken) return;
  loginLogsTarget.value = user;
  loginLogsOpen.value = true;
  loginLogsLoading.value = true;
  userLoginLogs.value = [];
  try {
    const res = await authApiService.listUserLoginLogs(auth.authToken, user.id, 50);
    userLoginLogs.value = res.logs;
  } catch (err) {
    $q.notify({
      type: 'negative',
      message: err instanceof Error ? err.message : '載入登入紀錄失敗',
    });
  } finally {
    loginLogsLoading.value = false;
  }
}

onMounted(() => {
  void loadUsers();
});
</script>

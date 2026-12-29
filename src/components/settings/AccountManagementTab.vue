<template>
  <div class="ss-card q-pa-md">
    <div class="row items-center justify-between q-col-gutter-sm q-mb-md">
      <div class="col-12 col-md">
        <div class="ss-section-title">帳號管理（管理員統一建立與權限控管）</div>
        <div class="text-caption text-grey-6">
          {{
            auth.isSuperAdmin
              ? '平台管理員視角：可管理全區（北／中／南）帳號，管理員不可查看使用者原始密碼。'
              : `區域管理員視角：僅可檢視及管理授權區域（${auth.authorizedRegions.map((r) => r.name).join('、')}）之帳號。`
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
      <div class="col-12 col-sm-5">
        <q-input
          v-model="searchQuery"
          outlined
          dense
          clearable
          placeholder="搜尋帳號、姓名、所屬公司或工地..."
          @keyup.enter="loadUsers"
        >
          <template #prepend>
            <q-icon name="search" size="18px" />
          </template>
        </q-input>
      </div>
      <div class="col-6 col-sm-3">
        <q-select
          v-model="regionFilter"
          :options="regionFilterOptions"
          emit-value
          map-options
          outlined
          dense
          label="篩選區域"
          @update:model-value="loadUsers"
        />
      </div>
      <div class="col-6 col-sm-2">
        <q-select
          v-model="roleFilter"
          :options="roleFilterOptions"
          emit-value
          map-options
          outlined
          dense
          label="篩選角色"
          @update:model-value="loadUsers"
        />
      </div>
      <div class="col-12 col-sm-2">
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
          <q-badge v-if="props.row.isDemo" outline color="amber-9" label="示範帳號" />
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

      <template #body-cell-roleCode="props">
        <q-td :props="props">
          <q-badge
            :color="roleColor(props.row.roleCode)"
            :label="props.row.roleName"
          />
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
              title="編輯帳號"
              :disable="props.row.isDemo"
              @click="openEditDialog(props.row)"
            />
            <q-btn
              flat
              dense
              size="sm"
              :color="props.row.status === 'ACTIVE' ? 'warning' : 'positive'"
              :icon="props.row.status === 'ACTIVE' ? 'block' : 'check_circle'"
              :title="props.row.status === 'ACTIVE' ? '停用帳號' : '啟用帳號'"
              :disable="props.row.isDemo || props.row.id === auth.authUser?.id"
              @click="toggleStatus(props.row)"
            />
            <q-btn
              flat
              dense
              size="sm"
              color="deep-orange"
              icon="lock_reset"
              title="重設密碼"
              :disable="props.row.isDemo"
              @click="openResetDialog(props.row)"
            />
          </div>
        </q-td>
      </template>
    </q-table>

    <!-- Create / Edit Account Dialog -->
    <q-dialog v-model="formOpen" persistent>
      <q-card style="width: 560px; max-width: 95vw">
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
            hint="至少 8 個字元（儲存為 PBKDF2 雜湊，絕不以明文留存）"
          />
          <q-input v-model="form.displayName" outlined dense label="使用者姓名 *" />
          <q-input v-model="form.companyName" outlined dense label="所屬公司" />

          <div class="row q-col-gutter-sm">
            <div class="col-12 col-sm-6">
              <q-select
                v-model="form.roleCode"
                :options="assignableRoleOptions"
                emit-value
                map-options
                outlined
                dense
                label="系統角色 *"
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
              />
            </div>
          </div>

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
            label="可存取區域清單"
          />

          <q-input
            v-if="form.roleCode === 'CONTRACTOR'"
            v-model="form.contractorId"
            outlined
            dense
            label="綁定承攬商代碼 *"
            hint="例如北區 CTR-001、中區 CTR-C01、南區 CTR-S01（後端強制資料隔離用）"
          />

          <q-input
            v-model="form.primarySiteName"
            outlined
            dense
            label="所屬工地名稱（選填，留空依區域預設）"
          />
        </q-card-section>

        <q-card-actions align="right">
          <q-btn flat color="grey-7" label="取消" v-close-popup />
          <q-btn
            unelevated
            color="primary"
            :loading="saving"
            :label="editingUser ? '儲存變更' : '建立帳號'"
            @click="submitForm"
          />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <!-- Reset Password Dialog (Admin NEVER views old password!) -->
    <q-dialog v-model="resetOpen" persistent>
      <q-card style="width: 440px; max-width: 95vw">
        <q-card-section class="bg-grey-1 row items-center justify-between">
          <div class="text-subtitle1 text-weight-bold text-grey-9">
            重設密碼：{{ resetTarget?.username }}
          </div>
          <q-btn flat round dense icon="close" v-close-popup />
        </q-card-section>
        <q-card-section class="q-gutter-sm">
          <div class="text-caption text-grey-7">
            管理員無法檢視使用者原密碼。重設後將立即撤銷該帳號所有既有登入工作階段。
          </div>
          <q-input
            v-model="resetNewPassword"
            type="password"
            outlined
            dense
            label="輸入新臨時密碼（至少 8 碼）"
          />
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat color="grey-7" label="取消" v-close-popup />
          <q-btn
            unelevated
            color="deep-orange"
            label="確認重設密碼"
            :loading="saving"
            @click="submitResetPassword"
          />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useQuasar, type QTableColumn } from 'quasar';
import {
  REGION_FALLBACK_LIST,
  SYSTEM_ROLE_META,
  type AuthUserProfile,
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

const searchQuery = ref('');
const regionFilter = ref<string>('ALL');
const roleFilter = ref<string>('ALL');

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
  primarySiteName: '',
});

const resetOpen = ref(false);
const resetTarget = ref<AuthUserProfile | null>(null);
const resetNewPassword = ref('');

const regionFilterOptions = computed(() => {
  const base = auth.isSuperAdmin ? REGION_FALLBACK_LIST : auth.authorizedRegions;
  return [{ label: '全部授權區域', value: 'ALL' }, ...base.map((r) => ({ label: r.name, value: r.id }))];
});

const roleFilterOptions = [
  { label: '全部角色', value: 'ALL' },
  ...(Object.keys(SYSTEM_ROLE_META) as SystemRoleCode[]).map((code) => ({
    label: SYSTEM_ROLE_META[code].label,
    value: code,
  })),
];

const assignableRoleOptions = computed(() =>
  (Object.keys(SYSTEM_ROLE_META) as SystemRoleCode[])
    .filter((code) => auth.isSuperAdmin || code !== 'SUPER_ADMIN')
    .map((code) => ({
      label: `${SYSTEM_ROLE_META[code].label} (${code})`,
      value: code,
    }))
);

const assignableRegionOptions = computed(() => {
  const base = auth.isSuperAdmin ? REGION_FALLBACK_LIST : auth.authorizedRegions;
  return base.map((r) => ({ label: `${r.name} (${r.id})`, value: r.id }));
});

const columns: QTableColumn<AuthUserProfile>[] = [
  { name: 'username', label: '帳號', field: 'username', align: 'left' },
  { name: 'displayName', label: '使用者姓名', field: 'displayName', align: 'left' },
  { name: 'companyName', label: '所屬公司', field: 'companyName', align: 'left' },
  { name: 'primaryRegionName', label: '所屬區域', field: 'primaryRegionName', align: 'left' },
  { name: 'primarySiteName', label: '所屬工地', field: 'primarySiteName', align: 'left' },
  { name: 'roleCode', label: '系統角色', field: 'roleCode', align: 'left' },
  { name: 'status', label: '帳號狀態', field: 'status', align: 'center' },
  { name: 'lastLoginAt', label: '最後登入時間', field: 'lastLoginAt', align: 'left' },
  { name: 'createdAt', label: '建立時間', field: 'createdAt', align: 'left' },
  { name: 'actions', label: '操作', field: 'id', align: 'right' },
];

function regionLabel(rid: RegionCode): string {
  return REGION_FALLBACK_LIST.find((r) => r.id === rid)?.name ?? rid;
}

function roleColor(code: SystemRoleCode): string {
  return SYSTEM_ROLE_META[code]?.color ?? 'grey-7';
}

async function loadUsers() {
  if (!auth.authToken) return;
  loading.value = true;
  loadError.value = null;
  try {
    const res = await authApiService.listUsers(auth.authToken, {
      regionId: regionFilter.value,
      roleCode: roleFilter.value,
      q: searchQuery.value,
    });
    users.value = res.users;
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : '無法載入帳號列表';
  } finally {
    loading.value = false;
  }
}

function openCreateDialog() {
  editingUser.value = null;
  const defaultRegion = auth.activeRegion.id;
  form.username = '';
  form.password = '';
  form.displayName = '';
  form.companyName = '';
  form.contractorId = '';
  form.roleCode = 'SAFETY_OFFICER';
  form.primaryRegionId = defaultRegion;
  form.assignedRegionIds = [defaultRegion];
  form.primarySiteName = '';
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
  form.primarySiteName = user.primarySiteName;
  formOpen.value = true;
}

async function submitForm() {
  if (!auth.authToken) return;
  saving.value = true;
  try {
    if (editingUser.value) {
      await authApiService.updateUser(auth.authToken, editingUser.value.id, {
        displayName: form.displayName,
        companyName: form.companyName,
        contractorId: form.roleCode === 'CONTRACTOR' ? form.contractorId || null : null,
        roleCode: form.roleCode,
        primaryRegionId: form.primaryRegionId,
        assignedRegionIds: auth.isSuperAdmin ? form.assignedRegionIds : [form.primaryRegionId],
        primarySiteName: form.primarySiteName || undefined,
      });
      $q.notify({ type: 'positive', message: `已更新帳號 ${editingUser.value.username}` });
    } else {
      await authApiService.createUser(auth.authToken, {
        username: form.username,
        password: form.password,
        displayName: form.displayName,
        companyName: form.companyName,
        contractorId: form.roleCode === 'CONTRACTOR' ? form.contractorId || null : null,
        roleCode: form.roleCode,
        primaryRegionId: form.primaryRegionId,
        assignedRegionIds: auth.isSuperAdmin ? form.assignedRegionIds : [form.primaryRegionId],
        primarySiteName: form.primarySiteName || undefined,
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

async function toggleStatus(user: AuthUserProfile) {
  if (!auth.authToken) return;
  const nextStatus = user.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
  try {
    await authApiService.updateUser(auth.authToken, user.id, { status: nextStatus });
    $q.notify({
      type: nextStatus === 'ACTIVE' ? 'positive' : 'warning',
      message: nextStatus === 'ACTIVE' ? `已啟用帳號 ${user.username}` : `已停用帳號 ${user.username} 並撤銷其工作階段`,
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
  resetNewPassword.value = '';
  resetOpen.value = true;
}

async function submitResetPassword() {
  if (!auth.authToken || !resetTarget.value) return;
  saving.value = true;
  try {
    await authApiService.resetUserPassword(
      auth.authToken,
      resetTarget.value.id,
      resetNewPassword.value
    );
    $q.notify({
      type: 'positive',
      message: `已重設 ${resetTarget.value.username} 密碼並強制撤銷舊工作階段`,
    });
    resetOpen.value = false;
  } catch (err) {
    $q.notify({
      type: 'negative',
      message: err instanceof Error ? err.message : '重設密碼失敗',
    });
  } finally {
    saving.value = false;
  }
}

onMounted(() => {
  void loadUsers();
});
</script>

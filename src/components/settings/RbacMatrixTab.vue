<template>
  <div class="q-gutter-md">
    <!-- Section 1: Business Three-Tier Safety Role vs IT IAM Role Mapping -->
    <div class="ss-card q-pa-md">
      <div class="row items-center justify-between q-mb-sm">
        <div>
          <div class="ss-section-title">工安三級管理業務角色 vs 資訊系統存取角色 (IAM) 對照</div>
          <div class="text-caption text-grey-6">
            工安業務責任分級（第一級承攬商／第二級安管中心／第三級業主督導）與系統存取控制角色分開管理，互不覆蓋。
          </div>
        </div>
        <q-btn flat dense color="primary" icon="refresh" label="重新載入" :loading="loading" @click="loadMatrix" />
      </div>

      <q-banner v-if="errorMsg" dense rounded class="bg-red-1 text-negative q-mb-sm">
        {{ errorMsg }}
      </q-banner>

      <q-table
        flat
        bordered
        dense
        class="ss-table-clean"
        row-key="roleCode"
        :rows="tierMappings"
        :columns="tierColumns"
        :pagination="{ rowsPerPage: 10 }"
        hide-pagination
        wrap-cells
      >
        <template #body-cell-iamRoleName="props">
          <q-td :props="props">
            <q-badge :color="roleColor(props.row.roleCode)" :label="props.row.iamRoleName" />
            <span class="ss-mono text-caption text-grey-6 q-ml-xs">{{ props.row.roleCode }}</span>
          </q-td>
        </template>
        <template #body-cell-isDemoOnly="props">
          <q-td :props="props">
            <q-badge
              outline
              :color="props.row.isDemoOnly ? 'orange-9' : 'teal-8'"
              :label="props.row.isDemoOnly ? '隔離示範沙盒' : '正式系統權限'"
            />
          </q-td>
        </template>
      </q-table>
    </div>

    <!-- Section 2: 6+1 Role x 7 Capability Matrix -->
    <div class="ss-card q-pa-md">
      <div class="ss-section-title q-mb-xs">系統角色與功能權限矩陣（後端 Worker 強制驗證）</div>
      <div class="text-caption text-grey-6 q-mb-md">
        所有受保護 API 皆由 Cloudflare Worker 依登入工作階段與 D1 權限表實時驗證，前端僅作介面引導。
      </div>

      <q-table
        flat
        bordered
        dense
        class="ss-table-clean"
        row-key="code"
        :rows="matrixRows"
        :columns="matrixColumns"
        :pagination="{ rowsPerPage: 10 }"
        hide-pagination
        wrap-cells
      >
        <template #body-cell-role="props">
          <q-td :props="props">
            <q-badge :color="roleColor(props.row.code)" :label="props.row.name" />
          </q-td>
        </template>
        <template
          v-for="dim in capabilityDims"
          :key="dim.key"
          #[`body-cell-${dim.key}`]="props"
        >
          <q-td :props="props" class="text-center">
            <q-badge
              outline
              :color="props.row[dim.key].color"
              :label="props.row[dim.key].label"
            />
          </q-td>
        </template>
      </q-table>
    </div>

    <!-- Section 3: Region -> Project Hierarchy -->
    <div class="ss-card q-pa-md">
      <div class="ss-section-title q-mb-xs">區域 → 工地隔離層級清單</div>
      <div class="text-caption text-grey-6 q-mb-sm">
        帳號資料隔離採「區域 → 工地 → 承攬商 → 人員與案件」四層授權；法規與公開工安專業知識庫維持共用。
      </div>
      <div class="row q-col-gutter-sm">
        <div v-for="proj in projects" :key="proj.id" class="col-12 col-sm-6 col-md-4">
          <div class="q-pa-sm rounded-borders" style="border: 1px solid #e0e6ec; background: #fafbfd">
            <div class="row items-center justify-between q-mb-xs">
              <q-badge outline color="primary" :label="regionLabel(proj.regionId)" />
              <span class="ss-mono text-caption text-grey-6">{{ proj.code }}</span>
            </div>
            <div class="text-body2 text-weight-bold text-grey-9">{{ proj.name }}</div>
            <div class="text-caption text-grey-6">{{ proj.location || proj.id }}</div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type { QTableColumn } from 'quasar';
import {
  PROJECT_FALLBACK_LIST,
  REGION_FALLBACK_LIST,
  SYSTEM_ROLE_META,
  type ProjectInfo,
  type RbacRoleInfo,
  type RegionCode,
  type RoleSafetyTierMapping,
  type SystemRoleCode,
} from '@/types/auth';
import { authApiService } from '@/services/authApiService';
import { useAuthStore } from '@/stores/authStore';

const auth = useAuthStore();
const loading = ref(false);
const errorMsg = ref<string | null>(null);

const roles = ref<RbacRoleInfo[]>([]);
const tierMappings = ref<RoleSafetyTierMapping[]>([
  {
    roleCode: 'SUPER_ADMIN',
    iamRoleName: '系統管理員',
    safetyTierCode: 'SYSTEM_GOVERNANCE',
    safetyTierName: '資訊系統治理層（非單一業務層級）',
    businessResponsibility: '全區域系統設定、帳號生命週期、角色權限分配與稽核管理',
    isDemoOnly: false,
  },
  {
    roleCode: 'REGION_ADMIN',
    iamRoleName: '區域管理員',
    safetyTierCode: 'TIER_2_REGIONAL',
    safetyTierName: '第二級：區域安全管理中心主管',
    businessResponsibility: '授權區域及工地之帳號管理、安全績效督導與案件覆核',
    isDemoOnly: false,
  },
  {
    roleCode: 'SAFETY_OFFICER',
    iamRoleName: '工安人員',
    safetyTierCode: 'TIER_2',
    safetyTierName: '第二級：安全管理中心／專任工安人員',
    businessResponsibility: '授權工地巡檢、風險評估、高風險作業許可審核與缺失改善追蹤',
    isDemoOnly: false,
  },
  {
    roleCode: 'CONTRACTOR',
    iamRoleName: '承攬商',
    safetyTierCode: 'TIER_1',
    safetyTierName: '第一級：主承攬商／協力商安全窗口',
    businessResponsibility: '所屬公司人員名單、改善照片上傳與缺失改善回報',
    isDemoOnly: false,
  },
  {
    roleCode: 'GENERAL_USER',
    iamRoleName: '一般人員',
    safetyTierCode: 'FIELD_WORKER',
    safetyTierName: '現場作業人員（非管理職）',
    businessResponsibility: 'AI 工安法規快查、工安專業知識與個人進場資格查閱',
    isDemoOnly: false,
  },
  {
    roleCode: 'VIEWER',
    iamRoleName: '唯讀督導',
    safetyTierCode: 'TIER_3',
    safetyTierName: '第三級：業主安全衛生環境督導（唯讀）',
    businessResponsibility: '授權區域 ESG 績效、案件與報表唯讀督導',
    isDemoOnly: false,
  },
  {
    roleCode: 'DEMO_GUEST',
    iamRoleName: 'Demo 訪客',
    safetyTierCode: 'DEMO_SANDBOX',
    safetyTierName: '示範沙盒體驗（非正式業務角色）',
    businessResponsibility: '隔離之北／中／南區示範資料瀏覽與受控 Demo 操作',
    isDemoOnly: true,
  },
]);
const projects = ref<ProjectInfo[]>(PROJECT_FALLBACK_LIST);

const tierColumns: QTableColumn<RoleSafetyTierMapping>[] = [
  { name: 'iamRoleName', label: '系統存取角色 (IAM)', field: 'iamRoleName', align: 'left' },
  { name: 'safetyTierName', label: '對應工安業務層級', field: 'safetyTierName', align: 'left' },
  { name: 'businessResponsibility', label: '權責與隔離範圍', field: 'businessResponsibility', align: 'left' },
  { name: 'isDemoOnly', label: '環境類型', field: 'isDemoOnly', align: 'center' },
];

const capabilityDims = [
  { key: 'pageAccess', label: '頁面存取' },
  { key: 'dataRead', label: '資料查閱' },
  { key: 'dataCreate', label: '資料新增' },
  { key: 'dataUpdate', label: '資料修改' },
  { key: 'caseApprove', label: '案件審核' },
  { key: 'reportExport', label: '報表匯出' },
  { key: 'systemSettings', label: '系統設定' },
] as const;

const matrixColumns: QTableColumn[] = [
  { name: 'role', label: '系統角色', field: 'name', align: 'left' },
  ...capabilityDims.map((d) => ({
    name: d.key,
    label: d.label,
    field: d.key,
    align: 'center' as const,
  })),
];

function badgeFor(has: boolean, labelYes: string, labelNo = '禁止', colorYes = 'positive') {
  return has
    ? { label: labelYes, color: colorYes }
    : { label: labelNo, color: 'grey-6' };
}

const matrixRows = computed(() => {
  const source: Array<{ code: SystemRoleCode; name: string; permissions: string[] }> =
    roles.value.length > 0
      ? roles.value
      : [
          { code: 'SUPER_ADMIN', name: '系統管理員', permissions: ['DATA_READ_ALL_REGIONS', 'DATA_CREATE_PHOTO', 'DATA_UPDATE_RISK', 'CASE_APPROVE', 'REPORT_EXPORT', 'SYSTEM_MANAGE_USERS'] },
          { code: 'REGION_ADMIN', name: '區域管理員', permissions: ['DATA_READ_REGION', 'DATA_CREATE_PHOTO', 'DATA_UPDATE_RISK', 'CASE_APPROVE', 'REPORT_EXPORT', 'SYSTEM_MANAGE_REGION_USERS'] },
          { code: 'SAFETY_OFFICER', name: '工安人員', permissions: ['DATA_READ_REGION', 'DATA_CREATE_PHOTO', 'DATA_UPDATE_RISK', 'CASE_APPROVE', 'REPORT_EXPORT'] },
          { code: 'CONTRACTOR', name: '承攬商', permissions: ['DATA_READ_OWN_CONTRACTOR', 'DATA_CREATE_PHOTO', 'DATA_UPDATE_PHOTO'] },
          { code: 'GENERAL_USER', name: '一般人員', permissions: ['PAGE_REGULATIONS', 'DATA_READ_SELF'] },
          { code: 'VIEWER', name: '唯讀督導', permissions: ['DATA_READ_REGION', 'REPORT_EXPORT'] },
          { code: 'DEMO_GUEST', name: 'Demo 訪客', permissions: ['DATA_READ_DEMO'] },
        ];

  return source.map((r) => {
    const p = new Set(r.permissions);
    return {
      code: r.code,
      name: SYSTEM_ROLE_META[r.code]?.label ?? r.name,
      pageAccess:
        r.code === 'GENERAL_USER'
          ? { label: '快查＋個人進場', color: 'teal-8' }
          : r.code === 'DEMO_GUEST'
            ? { label: '示範頁面', color: 'orange-9' }
            : { label: '授權模組', color: 'primary' },
      dataRead: p.has('DATA_READ_ALL_REGIONS')
        ? { label: '全區域', color: 'deep-purple-8' }
        : p.has('DATA_READ_REGION')
          ? { label: '授權區／工地', color: 'primary' }
          : p.has('DATA_READ_OWN_CONTRACTOR')
            ? { label: '限所屬承攬商', color: 'amber-9' }
            : p.has('DATA_READ_SELF')
              ? { label: '限個人', color: 'teal-7' }
              : { label: '限示範沙盒', color: 'orange-9' },
      dataCreate: badgeFor(
        p.has('DATA_CREATE_PHOTO') || p.has('DATA_CREATE_ATTENDANCE'),
        r.code === 'CONTRACTOR' ? '限本公司照片' : '允許',
        '禁止',
        r.code === 'CONTRACTOR' ? 'amber-9' : 'positive'
      ),
      dataUpdate: badgeFor(
        p.has('DATA_UPDATE_PHOTO') || p.has('DATA_UPDATE_RISK'),
        r.code === 'CONTRACTOR' ? '限本公司案件' : '允許',
        '禁止',
        r.code === 'CONTRACTOR' ? 'amber-9' : 'positive'
      ),
      caseApprove: badgeFor(p.has('CASE_APPROVE'), '可審核'),
      reportExport: badgeFor(p.has('REPORT_EXPORT'), '可匯出'),
      systemSettings: p.has('SYSTEM_MANAGE_USERS')
        ? { label: '全區管理', color: 'deep-purple-8' }
        : p.has('SYSTEM_MANAGE_REGION_USERS')
          ? { label: '本區帳號', color: 'indigo-8' }
          : { label: '禁止', color: 'grey-6' },
    };
  });
});

function roleColor(code: SystemRoleCode): string {
  return SYSTEM_ROLE_META[code]?.color ?? 'grey-7';
}

function regionLabel(rid: RegionCode): string {
  return REGION_FALLBACK_LIST.find((r) => r.id === rid)?.name ?? rid;
}

async function loadMatrix() {
  if (!auth.authToken) return;
  loading.value = true;
  errorMsg.value = null;
  try {
    const res = await authApiService.getRbacMatrix(auth.authToken);
    roles.value = res.roles;
    if (res.safetyTierMappings.length > 0) tierMappings.value = res.safetyTierMappings;
    if (res.projects.length > 0) projects.value = res.projects;
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : '無法載入角色權限矩陣';
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  void loadMatrix();
});
</script>

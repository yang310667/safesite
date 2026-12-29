<template>
  <q-layout view="lHh Lpr lFf">
    <!-- Left Fixed Deep Navy Sidebar grouped by Management Lifecycle -->
    <q-drawer
      v-model="leftDrawerOpen"
      show-if-above
      dark
      :width="256"
      :breakpoint="960"
      class="ss-sidebar text-white"
      style="background-color: #0f1f38; color: #f8fafc"
    >
      <div
        class="ss-brand-header row items-center no-wrap q-px-md cursor-pointer"
        title="返回安全戰情中心"
        @click="router.push('/dashboard')"
      >
        <div class="ss-brand-logo row items-center justify-center">
          <q-icon name="shield" size="20px" color="white" />
        </div>
        <div class="q-ml-sm overflow-hidden">
          <div class="text-subtitle1 text-weight-bold ellipsis" style="letter-spacing: 0.03em">
            SafeSite
          </div>
          <div class="text-caption ss-brand-sub ellipsis" style="font-size: 11px; margin-top: -2px">
            半導體建廠承攬商安全管理
          </div>
        </div>
      </div>

      <q-separator dark style="opacity: 0.14" />

      <q-scroll-area class="ss-nav-scroll">
        <q-list padding class="q-px-sm">
          <template v-for="group in visibleGroups" :key="group.title">
            <q-item-label header class="ss-group-header row items-center no-wrap">
              <span class="ss-group-dot q-mr-xs" :style="{ backgroundColor: group.accent }" />
              <span>{{ group.title }}</span>
            </q-item-label>

            <q-item
              v-for="item in group.items"
              :key="item.to"
              :to="item.to"
              clickable
              v-ripple
              class="ss-nav-item q-mb-xs"
              active-class="ss-nav-active"
            >
              <q-item-section avatar style="min-width: 32px">
                <q-icon :name="item.icon" size="19px" :style="{ color: group.accent }" />
              </q-item-section>
              <q-item-section>
                <q-item-label class="text-body2 ellipsis">{{ item.label }}</q-item-label>
              </q-item-section>
              <q-item-section v-if="item.badgeCount && item.badgeCount > 0" side>
                <q-badge :color="item.badgeColor || 'negative'" :label="item.badgeCount" rounded />
              </q-item-section>
            </q-item>
          </template>

          <!-- Collapsible Submenu for Planned P1 / P2 Advanced Modules -->
          <q-expansion-item
            v-if="visiblePlannedItems.length > 0"
            dense
            icon="layers"
            label="進階規劃模組 (P1 / P2)"
            header-class="ss-nav-item q-mt-sm"
            expand-icon-class="text-grey-3"
          >
            <q-item
              v-for="item in visiblePlannedItems"
              :key="item.to"
              :to="item.to"
              clickable
              v-ripple
              dense
              class="ss-nav-item q-pl-lg q-mb-xs"
              active-class="ss-nav-active"
            >
              <q-item-section avatar style="min-width: 28px">
                <q-icon :name="item.icon" size="17px" />
              </q-item-section>
              <q-item-section>
                <q-item-label class="text-caption ellipsis">{{ item.label }}</q-item-label>
              </q-item-section>
              <q-item-section side>
                <span class="ss-planned-pill">{{ item.planned }}</span>
              </q-item-section>
            </q-item>
          </q-expansion-item>
        </q-list>
      </q-scroll-area>

      <div class="ss-sidebar-footer q-pa-md">
        <div class="text-caption ss-footer-title">SafeSite Day 9（法規＋風險＋評測）</div>
        <div class="text-caption ss-footer-sub" style="font-size: 11px">
          {{ kbFooterSummary }}
        </div>
      </div>
    </q-drawer>

    <!-- Top Header -->
    <q-header bordered class="bg-white text-slate-900 ss-header">
      <q-toolbar class="q-px-md" style="min-height: 60px">
        <q-btn
          flat
          dense
          round
          icon="menu"
          color="grey-8"
          class="q-mr-sm"
          @click="leftDrawerOpen = !leftDrawerOpen"
        />

        <!-- Region, Site & WorkZone Switcher -->
        <div class="row items-center q-gutter-sm no-wrap">
          <q-badge
            v-if="auth.isDemoSession"
            color="amber-9"
            text-color="white"
            label="示範環境"
            class="q-px-sm q-py-xs text-weight-bold"
          />

          <q-select
            v-if="auth.authorizedRegions.length > 1"
            :model-value="auth.activeRegion.id"
            :options="regionSwitchOptions"
            emit-value
            map-options
            outlined
            dense
            options-dense
            bg-color="teal-1"
            style="min-width: 112px"
            aria-label="切換授權區域"
            @update:model-value="onRegionSwitch"
          >
            <template #prepend>
              <q-icon name="public" size="16px" color="primary" />
            </template>
          </q-select>
          <q-chip
            v-else
            dense
            outline
            color="primary"
            icon="public"
            class="text-weight-bold q-ma-none"
          >
            {{ auth.activeRegion.name }}
          </q-chip>

          <div class="gt-sm">
            <div class="text-caption text-grey-6" style="line-height: 1.1">目前工地</div>
            <div class="text-body2 text-weight-bold text-grey-9 ellipsis" style="max-width: 240px">
              {{ currentSiteName }}
            </div>
          </div>

          <q-select
            :model-value="auth.activeZoneId"
            :options="zoneOptions"
            emit-value
            map-options
            outlined
            dense
            options-dense
            bg-color="grey-1"
            class="gt-xs"
            style="min-width: 155px"
            aria-label="切換施工工區"
            @update:model-value="auth.setZone"
          >
            <template #prepend>
              <q-icon name="place" size="16px" color="primary" />
            </template>
          </q-select>
        </div>

        <q-space />

        <!-- Right Controls: Demo Perspective Switcher (Demo Only), Bell, User + System Role, Logout, Clock -->
        <div class="row items-center q-gutter-sm no-wrap">
          <q-select
            v-if="auth.isContractor && auth.isDemoSession"
            :model-value="auth.activeContractorId"
            :options="contractorScopeOptions"
            emit-value
            map-options
            outlined
            dense
            options-dense
            bg-color="amber-1"
            class="gt-sm"
            style="min-width: 160px"
            aria-label="切換示範承攬商"
            @update:model-value="auth.setContractorScope"
          >
            <template #prepend>
              <q-icon name="business" size="16px" color="amber-9" />
            </template>
          </q-select>

          <q-select
            v-if="auth.isDemoSession"
            :model-value="displayRoleValue"
            :options="roleOptions"
            emit-value
            map-options
            outlined
            dense
            options-dense
            class="gt-sm"
            style="min-width: 195px"
            aria-label="切換 Demo 工安分級視角"
            @update:model-value="onRoleChange"
          >
            <template #prepend>
              <q-icon
                name="admin_panel_settings"
                size="17px"
                :color="ROLE_LABELS[auth.activeRole].color"
              />
            </template>
          </q-select>

          <!-- Action Center Quick Notification Bell -->
          <q-btn flat round dense icon="notifications_none" color="grey-8">
            <q-badge
              v-if="metrics.actionCenterItems.value.length > 0"
              color="negative"
              floating
              :label="metrics.actionCenterItems.value.length"
            />
            <q-menu style="width: 380px">
              <div class="q-pa-sm bg-grey-1 row items-center justify-between">
                <span class="text-subtitle2 text-weight-bold">今日優先處理事項 (Action Center)</span>
                <q-badge color="primary" :label="`${metrics.actionCenterItems.value.length} 項`" />
              </div>
              <q-separator />
              <q-list separator style="max-height: 320px; overflow-y: auto">
                <q-item
                  v-for="item in metrics.actionCenterItems.value.slice(0, 8)"
                  :key="item.id"
                  clickable
                  v-close-popup
                  @click="router.push({ path: item.route, query: item.query })"
                >
                  <q-item-section avatar style="min-width: 28px">
                    <q-icon
                      :name="item.priority === 'CRITICAL' ? 'error' : 'warning'"
                      :color="item.priority === 'CRITICAL' ? 'negative' : 'warning'"
                      size="18px"
                    />
                  </q-item-section>
                  <q-item-section>
                    <q-item-label class="text-caption text-weight-bold">{{ item.title }}</q-item-label>
                    <q-item-label caption class="ellipsis">{{ item.zoneLabel }} · {{ item.responsibleUnit }}</q-item-label>
                  </q-item-section>
                </q-item>
                <q-item v-if="metrics.actionCenterItems.value.length === 0">
                  <q-item-section class="text-center text-grey-6 text-caption q-py-md">
                    目前無待處理安全異常
                  </q-item-section>
                </q-item>
              </q-list>
            </q-menu>
          </q-btn>

          <q-separator vertical inset class="gt-sm" />

          <div class="row items-center no-wrap gt-xs">
            <q-avatar
              size="30px"
              :color="systemRoleBadgeColor"
              text-color="white"
              class="text-weight-bold"
            >
              {{ auth.currentUser.displayName.slice(0, 1) }}
            </q-avatar>
            <div class="q-ml-xs gt-md">
              <div class="text-caption text-weight-bold text-grey-9" style="line-height: 1.2">
                {{ auth.currentUser.displayName }}
              </div>
              <div class="text-caption text-grey-6" style="font-size: 11px; line-height: 1.1">
                {{ systemRoleLabel }}
              </div>
            </div>
          </div>

          <q-btn
            flat
            dense
            no-caps
            color="grey-8"
            icon="logout"
            label="登出"
            class="q-px-xs"
            @click="handleLogout"
          />

          <div class="gt-lg text-right ss-mono text-grey-7 q-pl-xs" style="font-size: 12px; line-height: 1.2">
            <div>{{ clockDate }}</div>
            <div class="text-weight-bold text-grey-9">{{ clockTime }}</div>
          </div>
        </div>
      </q-toolbar>

      <!-- Subtle Role Scope Context Bar -->
      <div
        v-if="auth.isReadOnly"
        class="bg-blue-grey-1 text-blue-grey-9 q-px-md q-py-xs text-caption row items-center q-gutter-xs"
        style="border-top: 1px solid #e2e8f0"
      >
        <q-icon name="visibility" size="15px" />
        <span>第三級業主管理視角（唯讀督導模式）：聚焦全工地安全總覽、三級管理人力、重大異常與承攬商改善進度。</span>
      </div>
      <div
        v-else-if="auth.isContractor"
        class="bg-amber-1 text-amber-10 q-px-md q-py-xs text-caption row items-center q-gutter-xs"
        style="border-top: 1px solid #fde68a"
      >
        <q-icon name="business" size="15px" />
        <span>
          第一級主承攬商視角（{{ store.getContractorName(auth.activeContractorId) }}）：僅顯示所屬人員、課程報名、PTW 與缺失改善，不得審核許可或修改他商資料。
        </span>
      </div>
    </q-header>

    <!-- Main Workspace -->
    <q-page-container class="ss-page-container">
      <q-page>
        <div v-if="store.loading && !store.initialized" class="row justify-center q-pa-xl">
          <q-spinner color="primary" size="42px" />
        </div>
        <div v-else-if="store.errorMessage" class="ss-page">
          <q-banner rounded class="bg-red-1 text-negative">
            {{ store.errorMessage }}
          </q-banner>
        </div>
        <router-view v-else />
      </q-page>
    </q-page-container>
  </q-layout>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useQuasar } from 'quasar';
import { useRoute, useRouter } from 'vue-router';
import type { Role } from '@/types';
import { SYSTEM_ROLE_META, type RegionCode } from '@/types/auth';
import { HEADER_SWITCHABLE_ROLES, ROLE_LABELS } from '@/constants/safety';
import { useAuthStore } from '@/stores/authStore';
import { usePlatformStore } from '@/stores/platformStore';
import { useRiskAssessmentStore } from '@/stores/riskAssessmentStore';
import { useDashboardMetrics } from '@/composables/useDashboardMetrics';
import { regulationApiService } from '@/services/regulationApiService';

const $q = useQuasar();
const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const store = usePlatformStore();
const riskStore = useRiskAssessmentStore();
const metrics = useDashboardMetrics();

const leftDrawerOpen = ref(true);
const clockDate = ref('');
const clockTime = ref('');
const kbFooterSummary = ref('Cloudflare D1 官方法規庫 ＋ Schema v2');
let clockTimer: ReturnType<typeof setInterval> | null = null;

function updateClock() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  clockDate.value = `${y}/${m}/${d}`;
  clockTime.value = `${hh}:${mm}:${ss}`;
}

onMounted(() => {
  updateClock();
  clockTimer = setInterval(updateClock, 1000);
  if (!store.initialized) {
    void store.hydrate();
  }
  void regulationApiService
    .getKbOverview()
    .then((ov) => {
      const fullCount = ov.regulations.filter((r) => r.sourceType !== 'SUPPLEMENTAL_2027_ONLY').length;
      const partCount = ov.regulations.length - fullCount;
      kbFooterSummary.value =
        partCount > 0
          ? `D1 收錄 ${fullCount} 部全文＋${partCount} 部補充（${ov.totalArticles} 條）`
          : `D1 收錄 ${fullCount} 部官方法規（${ov.totalArticles} 條）`;
    })
    .catch(() => {
      // Keep non-blocking default footer text when offline
    });
});

onBeforeUnmount(() => {
  if (clockTimer) clearInterval(clockTimer);
});

const currentSiteName = computed(
  () =>
    store.sites.find((s) => s.id === auth.activeSiteId)?.name ??
    auth.activeRegion.siteName ??
    '新竹先進製程晶圓廠新建工程'
);

const regionSwitchOptions = computed(() =>
  auth.authorizedRegions.map((r) => ({ label: r.name, value: r.id }))
);

const systemRoleLabel = computed(() => {
  if (auth.systemRole && SYSTEM_ROLE_META[auth.systemRole]) {
    return SYSTEM_ROLE_META[auth.systemRole].label;
  }
  return ROLE_LABELS[auth.activeRole].shortLabel;
});

const systemRoleBadgeColor = computed(() => {
  if (auth.systemRole && SYSTEM_ROLE_META[auth.systemRole]) {
    return SYSTEM_ROLE_META[auth.systemRole].color;
  }
  return ROLE_LABELS[auth.activeRole].color;
});

const zoneOptions = computed(() => [
  { label: '全部工區 (All Zones)', value: 'ALL' },
  ...store.zones.map((z) => ({ label: z.name, value: z.id })),
]);

const contractorScopeOptions = computed(() =>
  store.contractors.map((c) => ({ label: c.companyName, value: c.id }))
);

const displayRoleValue = computed<Role>(() => {
  if (auth.activeRole === 'EHS_OFFICER') return 'TIER2_SAFETY_MANAGER';
  if (auth.activeRole === 'CONTRACTOR') return 'TIER1_CONTRACTOR_MANAGER';
  if (auth.activeRole === 'MANAGER') return 'TIER3_OWNER_MANAGER';
  return auth.activeRole;
});

const roleOptions = HEADER_SWITCHABLE_ROLES.map((r) => ({
  label: ROLE_LABELS[r].label,
  value: r,
}));

const ALL_ROLES: Role[] = [
  'ADMIN',
  'EHS_OFFICER',
  'CONTRACTOR',
  'MANAGER',
  'TIER1_CONTRACTOR_MANAGER',
  'TIER2_SAFETY_MANAGER',
  'TIER3_OWNER_MANAGER',
];
const NON_CONTRACTOR_ROLES: Role[] = [
  'ADMIN',
  'EHS_OFFICER',
  'MANAGER',
  'TIER2_SAFETY_MANAGER',
  'TIER3_OWNER_MANAGER',
];

interface MenuItem {
  label: string;
  icon: string;
  to: string;
  planned?: string;
  badgeCount?: number;
  badgeColor?: string;
  roles: Role[];
}

interface MenuGroup {
  title: string;
  accent: string;
  items: MenuItem[];
}

const visibleGroups = computed<MenuGroup[]>(() => {
  const groups: MenuGroup[] = [
    {
      title: '管理總覽',
      accent: '#2dd4bf',
      items: [
        {
          label: '安全戰情中心',
          icon: 'space_dashboard',
          to: '/dashboard',
          roles: ALL_ROLES,
        },
        {
          label: '工安法規快查',
          icon: 'gavel',
          to: '/regulations',
          roles: ALL_ROLES,
        },
      ],
    },
    {
      title: '事前預防',
      accent: '#38bdf8',
      items: [
        {
          label: '承攬商管理',
          icon: 'apartment',
          to: '/contractors',
          roles: ALL_ROLES,
        },
        {
          label: '人員與進場管理',
          icon: 'badge',
          to: '/workers',
          badgeCount: metrics.kpis.value.qualificationIssueCount,
          badgeColor: 'amber-9',
          roles: ALL_ROLES,
        },
        {
          label: '教育訓練與技能認證',
          icon: 'school',
          to: '/training',
          roles: ALL_ROLES,
        },
        {
          label: '高風險作業許可',
          icon: 'assignment_turned_in',
          to: '/permits',
          badgeCount: metrics.kpis.value.pendingPermitsCount,
          badgeColor: 'amber-9',
          roles: ALL_ROLES,
        },
        {
          label: '風險評估管理',
          icon: 'grid_view',
          to: '/risk-assessment',
          roles: ALL_ROLES,
        },
      ],
    },
    {
      title: '事中監督',
      accent: '#fbbf24',
      items: [
        {
          label: '三級安全管理',
          icon: 'supervisor_account',
          to: '/three-tier-safety',
          badgeCount: metrics.threeTierStaffing.value.totalShortage,
          badgeColor: 'negative',
          roles: ALL_ROLES,
        },
        {
          label: '照片紀錄',
          icon: 'photo_camera',
          to: '/photos',
          roles: ALL_ROLES,
        },
      ],
    },
    {
      title: '事後改善',
      accent: '#fb7185',
      items: [
        {
          label: '缺失與違規管理',
          icon: 'fact_check',
          to: '/defects',
          badgeCount: metrics.kpis.value.overdueDefectsCount,
          badgeColor: 'negative',
          roles: ALL_ROLES,
        },
        {
          label: '統計與稽核報表',
          icon: 'bar_chart',
          to: '/reports',
          roles: NON_CONTRACTOR_ROLES,
        },
      ],
    },
    {
      title: '系統管理',
      accent: '#c084fc',
      items: [
        {
          label: '系統設定',
          icon: 'settings',
          to: '/settings',
          roles: ALL_ROLES,
        },
      ],
    },
  ];

  return groups
    .map((g) => ({
      ...g,
      items: g.items.filter((it) => it.roles.includes(auth.activeRole)),
    }))
    .filter((g) => g.items.length > 0);
});

const visiblePlannedItems = computed<MenuItem[]>(() => {
  const items: MenuItem[] = [
    { label: '每日施工管理', icon: 'today', to: '/daily-operations', planned: 'P1', roles: ALL_ROLES },
    { label: 'PIP 資訊保護', icon: 'verified_user', to: '/pip', planned: 'P1', roles: ALL_ROLES },
    { label: '緊急應變與事件通報', icon: 'emergency', to: '/emergency', planned: 'P1', roles: ALL_ROLES },
    { label: '智慧監控中心', icon: 'videocam', to: '/monitoring', planned: 'P2', roles: NON_CONTRACTOR_ROLES },
  ];
  return items.filter((it) => it.roles.includes(auth.activeRole));
});

async function onRegionSwitch(regionId: RegionCode) {
  if (!auth.switchRegion(regionId)) return;
  await Promise.all([store.hydrate(), riskStore.hydrate(true)]);
  $q.notify({
    type: 'info',
    position: 'top',
    message: `已切換至「${auth.activeRegion.name}」— ${auth.activeRegion.siteName}`,
    timeout: 2200,
  });
}

async function handleLogout() {
  await auth.logout();
  $q.notify({
    type: 'info',
    position: 'top',
    message: '已安全登出並撤銷工作階段',
    timeout: 2000,
  });
  await router.replace('/login');
}

function onRoleChange(role: Role) {
  if (!auth.isDemoSession) return;
  auth.setRole(role);
  $q.notify({
    type: 'info',
    position: 'top',
    message: `已切換示範環境視角：${ROLE_LABELS[role].label}（不影響正式後端權限）`,
    timeout: 2200,
  });
  if (route.path === '/settings' && !auth.canManageSettings) {
    void router.push('/dashboard');
  }
}
</script>

<style scoped>
.ss-sidebar {
  background-color: var(--ss-sidebar-bg);
  display: flex;
  flex-direction: column;
}
.ss-brand-header {
  height: 60px;
}
.ss-brand-logo {
  width: 34px;
  height: 34px;
  border-radius: 7px;
  background-color: var(--ss-teal);
  flex-shrink: 0;
}
.ss-nav-scroll {
  height: calc(100vh - 124px);
}
.ss-brand-sub {
  color: #e2e8f0;
}
.ss-group-header {
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.06em;
  color: #cbd5e1;
  padding: 14px 10px 4px;
}
.ss-group-dot {
  display: inline-block;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex-shrink: 0;
}
.ss-nav-item {
  border-radius: 6px;
  color: #f8fafc;
  min-height: 38px;
  transition: background-color 0.15s ease, color 0.15s ease;
}
.ss-nav-item :deep(.q-icon) {
  color: #e2e8f0;
}
.ss-nav-item :deep(.q-item__label) {
  color: #f8fafc;
  font-weight: 500;
}
.ss-nav-item:hover {
  background-color: var(--ss-sidebar-hover);
  color: #ffffff;
}
.ss-nav-item:hover :deep(.q-icon),
.ss-nav-item:hover :deep(.q-item__label) {
  color: #ffffff;
}
.ss-nav-active {
  background-color: var(--ss-sidebar-active) !important;
  color: #ffffff !important;
  font-weight: 700;
  box-shadow: inset 3px 0 0 #2dd4bf;
}
.ss-nav-active :deep(.q-icon) {
  color: #5eead4 !important;
}
.ss-planned-pill {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 4px;
  background: rgba(148, 163, 184, 0.34);
  color: #ffffff;
}
.ss-footer-title {
  color: #f8fafc;
  font-weight: 600;
}
.ss-footer-sub {
  color: #cbd5e1;
}
.ss-sidebar-footer {
  border-top: 1px solid rgba(255, 255, 255, 0.1);
}
.ss-header {
  border-bottom: 1px solid var(--ss-border);
}
.ss-page-container {
  background-color: var(--ss-page-bg);
}
</style>

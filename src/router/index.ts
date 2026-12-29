import { createRouter, createWebHashHistory, type RouteRecordRaw } from 'vue-router';
import MainLayout from '@/layouts/MainLayout.vue';
import { useAuthStore } from '@/stores/authStore';

const routes: RouteRecordRaw[] = [
  {
    path: '/login',
    name: 'login',
    component: () => import('@/pages/auth/LoginPage.vue'),
    meta: { title: '登入', public: true },
  },
  {
    path: '/',
    component: MainLayout,
    redirect: '/dashboard',
    meta: { requiresAuth: true },
    children: [
      {
        path: 'dashboard',
        name: 'dashboard',
        component: () => import('@/pages/dashboard/DashboardPage.vue'),
        meta: { title: '安全戰情中心' },
      },
      {
        path: 'regulations',
        name: 'regulations',
        component: () => import('@/pages/regulations/RegulationSearchPage.vue'),
        meta: { title: '工安法規快查' },
      },
      {
        path: 'contractors',
        name: 'contractors',
        component: () => import('@/pages/contractors/ContractorsPage.vue'),
        meta: { title: '承攬商管理' },
      },
      {
        path: 'workers',
        name: 'workers',
        component: () => import('@/pages/workers/WorkersPage.vue'),
        meta: { title: '人員與進場管理' },
      },
      {
        path: 'training',
        name: 'training',
        component: () => import('@/pages/training/TrainingCertificationPage.vue'),
        meta: { title: '教育訓練與技能認證' },
      },
      {
        path: 'permits',
        name: 'permits',
        component: () => import('@/pages/permits/PermitsPage.vue'),
        meta: { title: '高風險作業許可 (PTW)' },
      },
      {
        path: 'three-tier-safety',
        name: 'three-tier-safety',
        component: () => import('@/pages/three-tier/ThreeTierSafetyPage.vue'),
        meta: { title: '三級安全管理' },
      },
      {
        path: 'photos',
        name: 'photos',
        component: () => import('@/pages/photos/PhotosPage.vue'),
        meta: { title: '工地照片紀錄' },
      },
      {
        path: 'daily-operations',
        name: 'daily-operations',
        component: () => import('@/pages/daily/DailyOperationsPlannedPage.vue'),
        meta: { title: '每日施工管理' },
      },
      {
        path: 'notifications',
        redirect: '/daily-operations',
      },
      {
        path: 'defects',
        name: 'defects',
        component: () => import('@/pages/defects/InspectionsDefectsPage.vue'),
        meta: { title: '缺失與違規管理' },
      },
      {
        path: 'inspections',
        redirect: '/defects',
      },
      {
        path: 'monitoring',
        name: 'monitoring',
        component: () => import('@/pages/monitoring/MonitoringPlannedPage.vue'),
        meta: { title: '智慧監控中心' },
      },
      {
        path: 'emergency',
        name: 'emergency',
        component: () => import('@/pages/emergency/EmergencyPlannedPage.vue'),
        meta: { title: '緊急應變與事件通報' },
      },
      {
        path: 'risk-assessment',
        name: 'risk-assessment',
        component: () => import('@/pages/risk-assessment/RiskAssessmentPage.vue'),
        meta: { title: '風險評估管理' },
      },
      {
        path: 'reports',
        name: 'reports',
        component: () => import('@/pages/reports/ReportsPage.vue'),
        meta: { title: '統計與稽核報表' },
      },
      {
        path: 'pip',
        name: 'pip',
        component: () => import('@/pages/pip/PipPlannedPage.vue'),
        meta: { title: 'PIP 資訊保護' },
      },
      {
        path: 'settings',
        name: 'settings',
        component: () => import('@/pages/settings/SettingsPage.vue'),
        meta: { title: '系統設定' },
      },
    ],
  },
  {
    path: '/:catchAll(.*)*',
    redirect: '/dashboard',
  },
];

export const router = createRouter({
  history: createWebHashHistory(),
  routes,
});

router.beforeEach(async (to) => {
  const auth = useAuthStore();

  // First-load session verification against backend /api/auth/me
  if (!auth.sessionChecked) {
    await auth.restoreAndVerifySession();
  }

  const isPublic = Boolean(to.meta?.public);
  if (!isPublic && !auth.isAuthenticated) {
    return {
      path: '/login',
      query: to.fullPath && to.fullPath !== '/dashboard' ? { redirect: to.fullPath } : undefined,
    };
  }

  if (isPublic && auth.isAuthenticated) {
    return { path: '/dashboard' };
  }

  return true;
});

router.afterEach((to) => {
  const title = to.meta?.title ? `${String(to.meta.title)} | SafeSite` : 'SafeSite — 半導體建廠安全管理平台';
  document.title = title;
});

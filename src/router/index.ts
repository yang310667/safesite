import { createRouter, createWebHashHistory, type RouteRecordRaw } from 'vue-router';
import MainLayout from '@/layouts/MainLayout.vue';

const routes: RouteRecordRaw[] = [
  {
    path: '/',
    component: MainLayout,
    redirect: '/dashboard',
    children: [
      {
        path: 'dashboard',
        name: 'dashboard',
        component: () => import('@/pages/dashboard/DashboardPage.vue'),
        meta: { title: '安全戰情中心' },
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
        meta: { title: '人員與證照管理' },
      },
      {
        path: 'permits',
        name: 'permits',
        component: () => import('@/pages/permits/PermitsPage.vue'),
        meta: { title: '高風險作業許可 (PTW)' },
      },
      {
        path: 'notifications',
        name: 'notifications',
        component: () => import('@/pages/notifications/NotificationsPlannedPage.vue'),
        meta: { title: '危害告知與工具箱會議 (TBM)' },
      },
      {
        path: 'defects',
        name: 'defects',
        component: () => import('@/pages/defects/InspectionsDefectsPage.vue'),
        meta: { title: '安全巡檢與缺失改善' },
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
        component: () => import('@/pages/risk-assessment/RiskAssessmentPlannedPage.vue'),
        meta: { title: 'AI 風險評估助手' },
      },
      {
        path: 'reports',
        name: 'reports',
        component: () => import('@/pages/reports/ReportsPlannedPage.vue'),
        meta: { title: '統計與稽核報表' },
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
  // Required Hash Mode for GitHub Pages static deployment
  history: createWebHashHistory(),
  routes,
});

router.afterEach((to) => {
  const title = to.meta?.title ? `${String(to.meta.title)} | SafeSite` : 'SafeSite — 智慧工地安全管理平台';
  document.title = title;
});

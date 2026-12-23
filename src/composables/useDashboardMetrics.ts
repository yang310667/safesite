import { computed } from 'vue';
import type { PermitStatus, PermitWorkType, RiskLevel } from '@/types';
import { usePlatformStore } from '@/stores/platformStore';
import { isDefectDueSoon, isDefectOverdue } from '@/utils/defectStateMachine';
import { isSameDay, offsetDateOnly } from '@/utils/date';
import { evaluateRecordExpiry } from '@/utils/qualification';
import { PERMIT_STATUS_META, PERMIT_WORK_TYPE_META, RISK_LEVEL_META } from '@/constants/safety';

export function useDashboardMetrics() {
  const store = usePlatformStore();

  const kpis = computed(() => {
    const workers = store.scopedWorkers;
    const contractors = store.scopedContractors;
    const permits = store.scopedPermits;
    const defects = store.scopedDefects;
    const alerts = store.scopedAlerts;

    const onSiteWorkerCount = workers.filter((w) => w.isOnSite).length;
    const activeContractorIdsOnSite = new Set(
      workers.filter((w) => w.isOnSite).map((w) => w.contractorId)
    );
    const activeContractorCount =
      activeContractorIdsOnSite.size > 0
        ? activeContractorIdsOnSite.size
        : contractors.filter((c) => c.status === 'ACTIVE' || c.status === 'WARNING').length;

    const todayPermitsCount = permits.filter(
      (p) => isSameDay(p.startTime) && p.status !== 'CANCELLED' && p.status !== 'REJECTED'
    ).length;
    const pendingPermitsCount = permits.filter((p) => p.status === 'PENDING_APPROVAL').length;
    const inProgressPermitsCount = permits.filter((p) => p.status === 'IN_PROGRESS').length;

    const openDefectsCount = defects.filter((d) => d.status !== 'CLOSED').length;
    const overdueDefectsCount = defects.filter((d) => isDefectOverdue(d)).length;
    const closedDefectsCount = defects.filter((d) => d.status === 'CLOSED').length;
    const defectCompletionRate =
      defects.length === 0 ? 100 : Math.round((closedDefectsCount / defects.length) * 100);

    const todayAlertsCount = alerts.filter((a) => isSameDay(a.occurredAt)).length;

    const workerIdSet = new Set(workers.map((w) => w.id));
    const expiringCertsCount =
      store.certificates.filter((c) => {
        if (!workerIdSet.has(c.workerId)) return false;
        const rule = store.qualificationRules.find((r) => r.id === c.ruleId);
        return evaluateRecordExpiry(c.expiryDate, rule) === 'EXPIRING_SOON';
      }).length +
      store.trainings.filter((t) => {
        if (!workerIdSet.has(t.workerId)) return false;
        const rule = store.qualificationRules.find((r) => r.id === t.ruleId);
        return evaluateRecordExpiry(t.expiryDate, rule) === 'EXPIRING_SOON';
      }).length;

    return {
      onSiteWorkerCount,
      activeContractorCount,
      todayPermitsCount,
      pendingPermitsCount,
      inProgressPermitsCount,
      openDefectsCount,
      overdueDefectsCount,
      todayAlertsCount,
      defectCompletionRate,
      expiringCertsCount,
    };
  });

  // Chart 1: 近七日缺失發現及改善趨勢
  const defectTrend7Days = computed(() => {
    const dates = Array.from({ length: 7 }, (_, i) => offsetDateOnly(-(6 - i)));
    const foundCounts = dates.map(
      (dateStr) => store.scopedDefects.filter((d) => d.foundDate === dateStr).length
    );
    const closedCounts = dates.map(
      (dateStr) =>
        store.scopedDefects.filter(
          (d) => d.closedAt && d.closedAt.slice(0, 10) === dateStr
        ).length
    );
    return {
      dates: dates.map((d) => d.slice(5)),
      foundCounts,
      closedCounts,
    };
  });

  // Chart 2: 高風險作業類型分布
  const permitWorkTypeDistribution = computed(() => {
    const types = Object.keys(PERMIT_WORK_TYPE_META) as PermitWorkType[];
    return types.map((wt) => ({
      name: PERMIT_WORK_TYPE_META[wt].label,
      value: store.scopedPermits.filter((p) => p.workTypes.includes(wt)).length,
    }));
  });

  // Chart 3: 各工區缺失分布
  const defectsByZone = computed(() => {
    return store.zones.map((z) => {
      const zoneDefects = store.scopedDefects.filter((d) => d.zoneId === z.id);
      return {
        name: z.code,
        fullName: z.name,
        open: zoneDefects.filter((d) => d.status !== 'CLOSED').length,
        closed: zoneDefects.filter((d) => d.status === 'CLOSED').length,
      };
    });
  });

  // Chart 4: 承攬商缺失統計
  const defectsByContractor = computed(() => {
    return store.scopedContractors.map((c) => {
      const list = store.scopedDefects.filter((d) => d.contractorId === c.id);
      return {
        name: c.companyName.replace(/股份有限公司|有限公司|企業有限公司|工程行/g, ''),
        total: list.length,
        open: list.filter((d) => d.status !== 'CLOSED').length,
        overdue: list.filter((d) => isDefectOverdue(d)).length,
      };
    });
  });

  // Chart 5: 缺失風險等級分布
  const defectsByRisk = computed(() => {
    const levels: RiskLevel[] = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];
    return levels.map((lvl) => ({
      name: RISK_LEVEL_META[lvl].label,
      value: store.scopedDefects.filter((d) => d.riskLevel === lvl).length,
      itemStyle: { color: RISK_LEVEL_META[lvl].hex },
    }));
  });

  // Chart 6: 作業許可審核狀態分布
  const permitsByStatus = computed(() => {
    const statuses: PermitStatus[] = [
      'DRAFT',
      'PENDING_APPROVAL',
      'RETURNED',
      'APPROVED',
      'IN_PROGRESS',
      'SUSPENDED',
      'PENDING_COMPLETION',
      'CLOSED',
      'OVERDUE',
    ];
    return statuses
      .map((st) => ({
        name: PERMIT_STATUS_META[st].label,
        value: store.scopedPermits.filter((p) => p.status === st).length,
      }))
      .filter((item) => item.value > 0);
  });

  // Operational widgets
  const pendingTasks = computed(() => {
    const items: Array<{
      id: string;
      type: 'PTW_APPROVAL' | 'PTW_COMPLETION' | 'DEFECT_REVIEW' | 'DEFECT_OVERDUE';
      title: string;
      subtitle: string;
      route: string;
      severity: 'critical' | 'warning' | 'info';
    }> = [];

    store.scopedPermits
      .filter((p) => p.status === 'PENDING_APPROVAL')
      .forEach((p) => {
        items.push({
          id: `TASK-${p.id}`,
          type: 'PTW_APPROVAL',
          title: `[待審核] ${p.permitNo} ${p.title}`,
          subtitle: `${store.getContractorName(p.contractorId)} · ${store.getZoneCode(p.zoneId)}`,
          route: '/permits',
          severity: 'warning',
        });
      });

    store.scopedPermits
      .filter((p) => p.status === 'PENDING_COMPLETION')
      .forEach((p) => {
        items.push({
          id: `TASK-CMP-${p.id}`,
          type: 'PTW_COMPLETION',
          title: `[待完工確認] ${p.permitNo} ${p.title}`,
          subtitle: `${store.getContractorName(p.contractorId)} · ${store.getZoneCode(p.zoneId)}`,
          route: '/permits',
          severity: 'info',
        });
      });

    store.scopedDefects
      .filter((d) => d.status === 'PENDING_REVIEW')
      .forEach((d) => {
        items.push({
          id: `TASK-DEF-${d.id}`,
          type: 'DEFECT_REVIEW',
          title: `[缺失待複查] ${d.defectNo} ${d.description.slice(0, 26)}`,
          subtitle: `${store.getContractorName(d.contractorId)} · 期限 ${d.dueDate}`,
          route: '/defects',
          severity: 'info',
        });
      });

    store.scopedDefects
      .filter((d) => isDefectOverdue(d))
      .forEach((d) => {
        items.push({
          id: `TASK-OVD-${d.id}`,
          type: 'DEFECT_OVERDUE',
          title: `[已逾期缺失] ${d.defectNo} ${d.description.slice(0, 24)}`,
          subtitle: `${store.getContractorName(d.contractorId)} · 期限 ${d.dueDate}`,
          route: '/defects',
          severity: 'critical',
        });
      });

    return items;
  });

  const dueSoonOrOverdueDefects = computed(() =>
    store.scopedDefects
      .filter((d) => isDefectOverdue(d) || isDefectDueSoon(d, 2))
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
  );

  const todayWorkPlan = computed(() =>
    store.scopedPermits
      .filter((p) => isSameDay(p.startTime) || p.status === 'IN_PROGRESS')
      .slice(0, 8)
  );

  return {
    kpis,
    defectTrend7Days,
    permitWorkTypeDistribution,
    defectsByZone,
    defectsByContractor,
    defectsByRisk,
    permitsByStatus,
    pendingTasks,
    dueSoonOrOverdueDefects,
    todayWorkPlan,
  };
}

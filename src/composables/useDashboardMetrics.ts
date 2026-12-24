import { computed } from 'vue';
import type { PermitStatus, PermitWorkType, RiskLevel } from '@/types';
import { useAuthStore } from '@/stores/authStore';
import { usePlatformStore } from '@/stores/platformStore';
import { isDefectDueSoon, isDefectOverdue } from '@/utils/defectStateMachine';
import { isSameDay, offsetDateOnly } from '@/utils/date';
import { evaluateRecordExpiry } from '@/utils/qualification';
import { evaluateThreeTierStaffing } from '@/services/threeTierSafetyService';
import { buildActionCenterItems } from '@/services/actionCenterService';
import { PERMIT_STATUS_META, PERMIT_WORK_TYPE_META, RISK_LEVEL_META } from '@/constants/safety';

export function useDashboardMetrics() {
  const auth = useAuthStore();
  const store = usePlatformStore();

  // Workers with qualification / access anomaly (used by Dashboard KPI #3 & Drill-down)
  const qualificationIssueWorkerIds = computed(() => {
    const ids = new Set<string>();
    for (const w of store.scopedWorkers) {
      const access = store.evaluateAccess(w.id);
      if (access && access.status !== 'ELIGIBLE') {
        ids.add(w.id);
        continue;
      }
      if (w.entryStatus !== 'QUALIFIED') {
        ids.add(w.id);
        continue;
      }
      const hasFailedOrExpiredEnr = store.trainingEnrollments.some(
        (e) =>
          e.workerId === w.id &&
          (e.status === 'EXAM_FAILED' || e.status === 'EXPIRED' || e.status === 'SUSPENDED')
      );
      if (hasFailedOrExpiredEnr) {
        ids.add(w.id);
      }
    }
    return ids;
  });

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

    const qualificationIssueCount = qualificationIssueWorkerIds.value.size;

    const openDefectsCount = defects.filter((d) => d.status !== 'CLOSED').length;
    const majorOpenDefectsCount = defects.filter(
      (d) => d.status !== 'CLOSED' && (d.riskLevel === 'CRITICAL' || d.riskLevel === 'HIGH')
    ).length;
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
      qualificationIssueCount,
      openDefectsCount,
      majorOpenDefectsCount,
      overdueDefectsCount,
      todayAlertsCount,
      defectCompletionRate,
      expiringCertsCount,
    };
  });

  // Day 2 Three-Tier Safety Management Overview
  const threeTierStaffing = computed(() => {
    if (!store.snapshotRef) {
      return { tiers: [], zoneBreakdown: [], totalShortage: 0 };
    }
    return evaluateThreeTierStaffing(store.snapshotRef, {
      zoneId: auth.activeZoneId,
      contractorId: auth.isContractor ? auth.activeContractorId : undefined,
    });
  });

  // Day 2 Action Center (Deduplicated & Prioritized)
  const actionCenterItems = computed(() => {
    if (!store.snapshotRef) return [];
    return buildActionCenterItems(store.snapshotRef, {
      zoneId: auth.activeZoneId,
      contractorId: auth.isContractor ? auth.activeContractorId : undefined,
    });
  });

  // Day 2 Contractor Safety Overview Table
  const contractorSafetyOverview = computed(() => {
    return store.scopedContractors.map((c) => {
      const cWorkers = store.scopedWorkers.filter((w) => w.contractorId === c.id);
      const onSiteCount = cWorkers.filter((w) => w.isOnSite).length;
      const qualIssueCount = cWorkers.filter((w) => qualificationIssueWorkerIds.value.has(w.id)).length;
      const cDefects = store.scopedDefects.filter((d) => d.contractorId === c.id);
      const openDefects = cDefects.filter((d) => d.status !== 'CLOSED').length;
      const overdueDefects = cDefects.filter((d) => isDefectOverdue(d)).length;
      return {
        id: c.id,
        code: c.code,
        companyName: c.companyName,
        tier: c.tier,
        status: c.status,
        onSiteCount,
        totalWorkers: cWorkers.length,
        qualIssueCount,
        openDefects,
        overdueDefects,
      };
    });
  });

  // Statistical charts (now served on /reports so Dashboard stays focused & low-density!)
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

  const permitWorkTypeDistribution = computed(() => {
    const types = Object.keys(PERMIT_WORK_TYPE_META) as PermitWorkType[];
    return types
      .map((wt) => ({
        name: PERMIT_WORK_TYPE_META[wt].label,
        value: store.scopedPermits.filter((p) => p.workTypes.includes(wt)).length,
      }))
      .filter((x) => x.value > 0);
  });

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

  const defectsByRisk = computed(() => {
    const levels: RiskLevel[] = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];
    return levels.map((lvl) => ({
      name: RISK_LEVEL_META[lvl].label,
      value: store.scopedDefects.filter((d) => d.riskLevel === lvl).length,
      itemStyle: { color: RISK_LEVEL_META[lvl].hex },
    }));
  });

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

  const dueSoonOrOverdueDefects = computed(() =>
    store.scopedDefects
      .filter((d) => isDefectOverdue(d) || isDefectDueSoon(d, 2))
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
  );

  return {
    kpis,
    qualificationIssueWorkerIds,
    threeTierStaffing,
    actionCenterItems,
    contractorSafetyOverview,
    defectTrend7Days,
    permitWorkTypeDistribution,
    defectsByZone,
    defectsByContractor,
    defectsByRisk,
    permitsByStatus,
    dueSoonOrOverdueDefects,
  };
}

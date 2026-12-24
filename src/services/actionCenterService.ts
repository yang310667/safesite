import type { ActionItem, SafeSiteDatabase } from '@/types';
import { isDefectOverdue } from '@/utils/defectStateMachine';
import { todayDateString } from '@/utils/date';
import { evaluateThreeTierStaffing } from './threeTierSafetyService';
import { evaluateAccessEligibility } from './qualificationEngine';
import { SAFETY_MANAGEMENT_TIERS } from '@/constants/safety';

/**
 * 整合式 Action Center 引擎（自動去重）
 * 統一整合：
 * 1. 人員必要資格缺漏
 * 2. 教育訓練未完成／測驗未通過
 * 3. 作業許可待審核
 * 4. 三級安全管理人力不足
 * 5. 重大缺失未改善
 * 6. 缺失改善逾期
 * 7. 工作證逾期
 * 8. 夜間施工離場待確認
 * 同一事件以 dedupKey 去重，絕不產生重複待辦。
 */
export function buildActionCenterItems(
  db: SafeSiteDatabase,
  scope: {
    zoneId: string;
    contractorId?: string;
  }
): ActionItem[] {
  const map = new Map<string, ActionItem>();

  const getZoneLabel = (zid: string) =>
    zid === 'ALL' ? '全工地' : db.zones.find((z) => z.id === zid)?.code ?? zid;
  const getContractorName = (cid: string) =>
    db.contractors.find((c) => c.id === cid)?.companyName ?? cid;

  const pushUnique = (item: ActionItem) => {
    const existing = map.get(item.dedupKey);
    if (!existing) {
      map.set(item.dedupKey, item);
      return;
    }
    // Keep higher priority if same event triggers two conditions (e.g. Critical + Overdue defect)
    const rank = { CRITICAL: 3, HIGH: 2, MEDIUM: 1 };
    if (rank[item.priority] > rank[existing.priority]) {
      map.set(item.dedupKey, item);
    }
  };

  // 1. 三級管理人力不足
  const staffing = evaluateThreeTierStaffing(db, {
    zoneId: scope.zoneId,
    contractorId: scope.contractorId,
  });
  for (const tierSummary of staffing.tiers) {
    if (tierSummary.staffShortage > 0) {
      const tierMeta = SAFETY_MANAGEMENT_TIERS[tierSummary.tier];
      pushUnique({
        id: `ACT-STAFF-${tierSummary.tier}-${scope.zoneId}`,
        dedupKey: `STAFFING_SHORTAGE:${tierSummary.tier}:${scope.zoneId}`,
        category: 'STAFFING_SHORTAGE',
        priority: tierSummary.tier === 'TIER_1' ? 'CRITICAL' : 'HIGH',
        title: `${tierMeta.title} 人力不足（缺 ${tierSummary.staffShortage} 人）`,
        description: `目前在場 ${tierSummary.workerCount} 人，依規則 1:${tierSummary.workersPerManager} 試算需 ${tierSummary.requiredStaff} 人，現有值勤 ${tierSummary.actualStaff} 人。`,
        zoneId: scope.zoneId,
        zoneLabel: getZoneLabel(scope.zoneId),
        responsibleUnit: tierMeta.roleTitle,
        dueDate: todayDateString(),
        route: '/three-tier-safety',
      });
    }
  }

  // 2. 高風險作業許可待審核
  const permits = db.permits.filter((p) => {
    if (scope.zoneId !== 'ALL' && p.zoneId !== scope.zoneId) return false;
    if (scope.contractorId && p.contractorId !== scope.contractorId) return false;
    return p.status === 'PENDING_APPROVAL';
  });
  for (const p of permits) {
    pushUnique({
      id: `ACT-PTW-${p.id}`,
      dedupKey: `PTW_PENDING:${p.id}`,
      category: 'PTW_PENDING_APPROVAL',
      priority: 'HIGH',
      title: `作業許可待審核：${p.permitNo}`,
      description: p.title,
      zoneId: p.zoneId,
      zoneLabel: getZoneLabel(p.zoneId),
      responsibleUnit: getContractorName(p.contractorId),
      dueDate: p.startTime.slice(0, 10),
      route: '/permits',
      query: { status: 'PENDING_APPROVAL' },
    });
  }

  // 3. 重大缺失未改善 & 缺失改善逾期（同一缺失依 dedupKey 去重，優先標示逾期重大）
  const openDefects = db.defects.filter((d) => {
    if (d.status === 'CLOSED') return false;
    if (scope.zoneId !== 'ALL' && d.zoneId !== scope.zoneId) return false;
    if (scope.contractorId && d.contractorId !== scope.contractorId) return false;
    return true;
  });
  for (const d of openDefects) {
    const overdue = isDefectOverdue(d);
    const major = d.riskLevel === 'CRITICAL' || d.riskLevel === 'HIGH';
    if (overdue) {
      pushUnique({
        id: `ACT-DEF-${d.id}`,
        dedupKey: `DEFECT:${d.id}`,
        category: 'DEFECT_OVERDUE',
        priority: 'CRITICAL',
        title: `缺失改善逾期：${d.defectNo}`,
        description: d.description,
        zoneId: d.zoneId,
        zoneLabel: getZoneLabel(d.zoneId),
        responsibleUnit: getContractorName(d.contractorId),
        dueDate: d.dueDate,
        route: '/defects',
        query: { overdue: '1' },
      });
    } else if (major) {
      pushUnique({
        id: `ACT-DEF-${d.id}`,
        dedupKey: `DEFECT:${d.id}`,
        category: 'CRITICAL_DEFECT_OPEN',
        priority: d.riskLevel === 'CRITICAL' ? 'CRITICAL' : 'HIGH',
        title: `重大未結案缺失：${d.defectNo}`,
        description: d.description,
        zoneId: d.zoneId,
        zoneLabel: getZoneLabel(d.zoneId),
        responsibleUnit: getContractorName(d.contractorId),
        dueDate: d.dueDate,
        route: '/defects',
        query: { severity: 'MAJOR' },
      });
    }
  }

  // 4. 教育訓練未完成／測驗未通過
  const scopedWorkers = db.workers.filter((w) => {
    if (scope.zoneId !== 'ALL' && w.zoneId !== scope.zoneId) return false;
    if (scope.contractorId && w.contractorId !== scope.contractorId) return false;
    return true;
  });
  const scopedWorkerMap = new Map(scopedWorkers.map((w) => [w.id, w]));

  for (const enr of db.trainingEnrollments) {
    const worker = scopedWorkerMap.get(enr.workerId);
    if (!worker) continue;
    const course = db.trainingCourses.find((c) => c.id === enr.courseId);
    if (enr.status === 'EXAM_FAILED') {
      pushUnique({
        id: `ACT-ENR-${enr.id}`,
        dedupKey: `TRAINING:${enr.id}`,
        category: 'TRAINING_INCOMPLETE',
        priority: 'HIGH',
        title: `測驗未通過：${worker.name}`,
        description: `課程「${course?.courseName ?? enr.courseId}」測驗未達合格門檻，不可核發技能認證。`,
        zoneId: worker.zoneId,
        zoneLabel: getZoneLabel(worker.zoneId),
        responsibleUnit: getContractorName(worker.contractorId),
        dueDate: null,
        route: '/training',
        query: { tab: 'enrollments' },
      });
    } else if (enr.status === 'PENDING_ELIGIBILITY') {
      pushUnique({
        id: `ACT-ENR-${enr.id}`,
        dedupKey: `TRAINING:${enr.id}`,
        category: 'TRAINING_INCOMPLETE',
        priority: 'MEDIUM',
        title: `課程報名待資格審查：${worker.name}`,
        description: `申請「${course?.courseName ?? enr.courseId}」等待第二級安管資格審查。`,
        zoneId: worker.zoneId,
        zoneLabel: getZoneLabel(worker.zoneId),
        responsibleUnit: getContractorName(worker.contractorId),
        dueDate: course?.courseDate ?? null,
        route: '/training',
        query: { tab: 'enrollments' },
      });
    }
  }

  // 5. 工作證逾期與人員必要進場資格缺漏（按人員去重）
  for (const worker of scopedWorkers) {
    const card = db.accessCards.find((c) => c.workerId === worker.id);
    const cardExpired = card && (card.status === 'EXPIRED' || card.validTo < todayDateString());
    if (cardExpired) {
      pushUnique({
        id: `ACT-CARD-${worker.id}`,
        dedupKey: `WORKER_ACCESS:${worker.id}`,
        category: 'ACCESS_CARD_EXPIRED',
        priority: 'HIGH',
        title: `工作證逾期：${worker.name} (${card.cardNo})`,
        description: `工作證已於 ${card.validTo} 到期，請辦理展延或重新申請。`,
        zoneId: worker.zoneId,
        zoneLabel: getZoneLabel(worker.zoneId),
        responsibleUnit: getContractorName(worker.contractorId),
        dueDate: card.validTo,
        route: '/workers',
        query: { issue: '1' },
      });
      continue;
    }

    const accessEval = evaluateAccessEligibility(worker, db);
    if (accessEval.status !== 'ELIGIBLE') {
      pushUnique({
        id: `ACT-QUAL-${worker.id}`,
        dedupKey: `WORKER_ACCESS:${worker.id}`,
        category: 'QUALIFICATION_MISSING',
        priority: worker.entryStatus === 'SUSPENDED' ? 'CRITICAL' : 'MEDIUM',
        title: `人員資格異常：${worker.name}`,
        description: accessEval.reasons[0] ?? '進場或訓練資格待補',
        zoneId: worker.zoneId,
        zoneLabel: getZoneLabel(worker.zoneId),
        responsibleUnit: getContractorName(worker.contractorId),
        dueDate: null,
        route: '/workers',
        query: { issue: '1' },
      });
    }
  }

  // 6. 夜間施工離場待確認
  const pendingNightWorks = db.nightWorkApplications.filter((n) => {
    if (scope.zoneId !== 'ALL' && n.zoneId !== scope.zoneId) return false;
    if (scope.contractorId && n.contractorId !== scope.contractorId) return false;
    return n.status === 'PENDING_EXIT_CONFIRM' || n.exitConfirmations.some((e) => !e.confirmedExit);
  });
  for (const nw of pendingNightWorks) {
    if (nw.status === 'CLOSED') continue;
    const unconfirmed = nw.exitConfirmations.filter((e) => !e.confirmedExit).length;
    if (unconfirmed > 0) {
      pushUnique({
        id: `ACT-NW-${nw.id}`,
        dedupKey: `NIGHT_WORK:${nw.id}`,
        category: 'NIGHT_WORK_EXIT_PENDING',
        priority: 'CRITICAL',
        title: `夜間施工離場待確認：${nw.applicationNo}`,
        description: `尚有 ${unconfirmed} 位夜間施工人員未確認離場，禁止完成結案。`,
        zoneId: nw.zoneId,
        zoneLabel: getZoneLabel(nw.zoneId),
        responsibleUnit: getContractorName(nw.contractorId),
        dueDate: nw.workDate,
        route: '/daily-operations',
      });
    }
  }

  const priorityRank = { CRITICAL: 3, HIGH: 2, MEDIUM: 1 };
  return Array.from(map.values()).sort((a, b) => priorityRank[b.priority] - priorityRank[a.priority]);
}

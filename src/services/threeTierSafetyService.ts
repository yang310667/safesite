import type {
  SafeSiteDatabase,
  SafetyManagementTierLevel,
  SafetyStaffAssignment,
  StaffingRatioRule,
  WorkShift,
} from '@/types';
import { nowIso, todayDateString } from '@/utils/date';
import {
  appendAuditLog,
  assertNotReadOnly,
  generateEntityId,
  runMockRequest,
  ServiceError,
  type ActorContext,
} from './mockApiBase';

export interface TierStaffingSummary {
  tier: SafetyManagementTierLevel;
  workerCount: number;
  actualStaff: number;
  requiredStaff: number;
  staffShortage: number;
  workersPerManager: number;
  ruleVersion: string;
  countingScope: string;
  status: 'ADEQUATE' | 'SHORTAGE';
  assignedStaff: SafetyStaffAssignment[];
}

export interface ZoneStaffingBreakdown {
  zoneId: string;
  zoneName: string;
  workerCount: number;
  tier1Actual: number;
  tier1Required: number;
  tier1Shortage: number;
  tier2Actual: number;
  tier2Required: number;
  tier2Shortage: number;
}

/**
 * 依三級安全管理規則計算各層級人力配置。
 * 重要規則：
 * 1. 依唯一 personId 去重，不得重複計算同一位管理人員。
 * 2. 僅計入明確指派且當班值勤 (isOnDuty === true && status === 'ACTIVE') 之管理人員，
 *    不將所有具證照之一般施工人員自動視為當班管理人員。
 * 3. Demo 簡化試算公式：requiredStaff = workerCount === 0 ? 0 : Math.ceil(workerCount / workersPerManager)
 */
export function evaluateThreeTierStaffing(
  db: SafeSiteDatabase,
  options?: {
    zoneId?: string;
    shift?: WorkShift | 'ALL';
    contractorId?: string;
  }
): {
  tiers: TierStaffingSummary[];
  zoneBreakdown: ZoneStaffingBreakdown[];
  totalShortage: number;
} {
  const zoneId = options?.zoneId ?? 'ALL';
  const shift = options?.shift ?? 'ALL';
  const contractorId = options?.contractorId;

  const matchingWorkers = db.workers.filter((w) => {
    if (!w.isOnSite) return false;
    if (zoneId !== 'ALL' && w.zoneId !== zoneId) return false;
    if (shift !== 'ALL' && (w.shift ?? 'DAY') !== shift) return false;
    if (contractorId && w.contractorId !== contractorId) return false;
    return true;
  });

  const workerCount = matchingWorkers.length;

  function findRule(tier: SafetyManagementTierLevel, targetZone: string): StaffingRatioRule | undefined {
    return (
      db.staffingRatioRules.find(
        (r) =>
          r.status === 'ACTIVE' &&
          r.tier === tier &&
          r.zoneId === targetZone &&
          (shift === 'ALL' || r.shift === 'ALL' || r.shift === shift)
      ) ??
      db.staffingRatioRules.find(
        (r) =>
          r.status === 'ACTIVE' &&
          r.tier === tier &&
          r.zoneId === 'ALL' &&
          (shift === 'ALL' || r.shift === 'ALL' || r.shift === shift)
      )
    );
  }

  function uniqueActiveStaff(
    tier: SafetyManagementTierLevel,
    targetZone: string
  ): SafetyStaffAssignment[] {
    const filtered = db.safetyStaffAssignments.filter((a) => {
      if (a.tier !== tier || !a.isOnDuty || a.status !== 'ACTIVE') return false;
      if (targetZone !== 'ALL' && a.zoneId !== targetZone && a.zoneId !== 'ALL') return false;
      if (shift !== 'ALL' && a.shift !== shift) return false;
      if (tier === 'TIER_1' && contractorId && a.contractorId !== contractorId) return false;
      return true;
    });
    // Strictly deduplicate by personId
    const seen = new Set<string>();
    const deduped: SafetyStaffAssignment[] = [];
    for (const item of filtered) {
      if (!seen.has(item.personId)) {
        seen.add(item.personId);
        deduped.push(item);
      }
    }
    return deduped;
  }

  const tierLevels: SafetyManagementTierLevel[] = ['TIER_1', 'TIER_2', 'TIER_3'];
  const tiers: TierStaffingSummary[] = tierLevels.map((tier) => {
    const rule = findRule(tier, zoneId);
    const workersPerManager = rule?.workersPerManager ?? (tier === 'TIER_1' ? 10 : tier === 'TIER_2' ? 20 : 40);
    const assignedStaff = uniqueActiveStaff(tier, zoneId);
    const actualStaff = assignedStaff.length;
    const requiredStaff = workerCount === 0 ? 0 : Math.ceil(workerCount / workersPerManager);
    const staffShortage = Math.max(0, requiredStaff - actualStaff);
    return {
      tier,
      workerCount,
      actualStaff,
      requiredStaff,
      staffShortage,
      workersPerManager,
      ruleVersion: rule?.ruleVersion ?? 'v2.0',
      countingScope: rule?.countingScope ?? '當日在場施工人員',
      status: staffShortage > 0 ? 'SHORTAGE' : 'ADEQUATE',
      assignedStaff,
    };
  });

  const targetZones = zoneId === 'ALL' ? db.zones : db.zones.filter((z) => z.id === zoneId);
  const zoneBreakdown: ZoneStaffingBreakdown[] = targetZones.map((z) => {
    const zWorkers = matchingWorkers.filter((w) => w.zoneId === z.id).length;
    const t1Rule = findRule('TIER_1', z.id);
    const t2Rule = findRule('TIER_2', z.id);
    const t1Actual = uniqueActiveStaff('TIER_1', z.id).length;
    const t2Actual = uniqueActiveStaff('TIER_2', z.id).length;
    const t1Req = zWorkers === 0 ? 0 : Math.ceil(zWorkers / (t1Rule?.workersPerManager ?? 10));
    const t2Req = zWorkers === 0 ? 0 : Math.ceil(zWorkers / (t2Rule?.workersPerManager ?? 20));
    return {
      zoneId: z.id,
      zoneName: z.name,
      workerCount: zWorkers,
      tier1Actual: t1Actual,
      tier1Required: t1Req,
      tier1Shortage: Math.max(0, t1Req - t1Actual),
      tier2Actual: t2Actual,
      tier2Required: t2Req,
      tier2Shortage: Math.max(0, t2Req - t2Actual),
    };
  });

  const totalShortage = tiers.reduce((sum, t) => sum + t.staffShortage, 0);
  return { tiers, zoneBreakdown, totalShortage };
}

export const threeTierSafetyService = {
  async updateStaffingRule(
    ruleId: string,
    patch: Partial<Pick<StaffingRatioRule, 'workersPerManager' | 'countingScope' | 'ruleVersion' | 'shift' | 'zoneId'>>,
    actor: ActorContext
  ): Promise<StaffingRatioRule> {
    assertNotReadOnly(actor);
    if (!['ADMIN', 'EHS_OFFICER', 'TIER2_SAFETY_MANAGER'].includes(actor.actorRole)) {
      throw new ServiceError('僅第二級安全管理中心或系統管理員可調整監工比規則。', 'FORBIDDEN');
    }
    if (patch.workersPerManager !== undefined && patch.workersPerManager < 1) {
      throw new ServiceError('每位管理人員對應施工人數須大於或等於 1');
    }

    return runMockRequest((db) => {
      const idx = db.staffingRatioRules.findIndex((r) => r.id === ruleId);
      if (idx === -1) throw new ServiceError('找不到指定的監工比規則', 'NOT_FOUND');
      const updated: StaffingRatioRule = {
        ...db.staffingRatioRules[idx],
        ...patch,
        updatedAt: nowIso(),
        updatedBy: actor.actorName,
      };
      db.staffingRatioRules[idx] = updated;
      appendAuditLog(
        db,
        actor,
        'THREE_TIER',
        'UPDATE_RATIO_RULE',
        'StaffingRatioRule',
        updated.id,
        `調整 ${updated.tier} 監工比為 1:${updated.workersPerManager}（版本 ${updated.ruleVersion}）`
      );
      return updated;
    }, true);
  },

  async addStaffAssignment(
    payload: {
      siteId: string;
      tier: SafetyManagementTierLevel;
      personId?: string;
      personName: string;
      title: string;
      organization: string;
      contractorId: string | null;
      zoneId: string;
      shift: WorkShift;
    },
    actor: ActorContext
  ): Promise<SafetyStaffAssignment> {
    assertNotReadOnly(actor);
    if (
      (actor.actorRole === 'CONTRACTOR' || actor.actorRole === 'TIER1_CONTRACTOR_MANAGER') &&
      payload.tier !== 'TIER_1'
    ) {
      throw new ServiceError('第一級承攬商管理人員僅可配置第一級安全管理人力。', 'FORBIDDEN');
    }
    if (!payload.personName.trim()) throw new ServiceError('請填寫管理人員姓名');

    return runMockRequest((db) => {
      const now = nowIso();
      const personId = payload.personId?.trim() || generateEntityId('MGR');
      const existingSamePerson = db.safetyStaffAssignments.find(
        (a) => a.personId === personId && a.isOnDuty && a.status === 'ACTIVE' && a.shift === payload.shift
      );
      if (existingSamePerson) {
        throw new ServiceError(
          `管理人員 ${payload.personName} 已於同班別登錄值勤中，系統禁止重複計算同一位管理人員。`
        );
      }

      const created: SafetyStaffAssignment = {
        id: generateEntityId('STA'),
        siteId: payload.siteId,
        tier: payload.tier,
        personId,
        personName: payload.personName.trim(),
        title: payload.title.trim() || '安全管理人員',
        organization: payload.organization.trim() || '工地安全管理單位',
        contractorId: payload.contractorId,
        zoneId: payload.zoneId,
        shift: payload.shift,
        dutyDate: todayDateString(),
        isOnDuty: true,
        status: 'ACTIVE',
        createdAt: now,
        createdBy: actor.actorName,
        updatedAt: now,
        updatedBy: actor.actorName,
      };
      db.safetyStaffAssignments.unshift(created);
      appendAuditLog(
        db,
        actor,
        'THREE_TIER',
        'ASSIGN_STAFF',
        'SafetyStaffAssignment',
        created.id,
        `新增 ${created.tier} 值勤管理人員：${created.personName}（工區 ${created.zoneId}）`
      );
      return created;
    }, true);
  },

  async toggleStaffDuty(assignmentId: string, isOnDuty: boolean, actor: ActorContext): Promise<SafetyStaffAssignment> {
    assertNotReadOnly(actor);
    return runMockRequest((db) => {
      const idx = db.safetyStaffAssignments.findIndex((a) => a.id === assignmentId);
      if (idx === -1) throw new ServiceError('找不到指定的管理人力配置', 'NOT_FOUND');
      const target = db.safetyStaffAssignments[idx];
      if (
        (actor.actorRole === 'CONTRACTOR' || actor.actorRole === 'TIER1_CONTRACTOR_MANAGER') &&
        target.tier !== 'TIER_1'
      ) {
        throw new ServiceError('第一級管理人員僅可調整第一級配置。', 'FORBIDDEN');
      }
      const updated: SafetyStaffAssignment = {
        ...target,
        isOnDuty,
        status: isOnDuty ? 'ACTIVE' : 'OFF_DUTY',
        updatedAt: nowIso(),
        updatedBy: actor.actorName,
      };
      db.safetyStaffAssignments[idx] = updated;
      appendAuditLog(
        db,
        actor,
        'THREE_TIER',
        isOnDuty ? 'STAFF_ON_DUTY' : 'STAFF_OFF_DUTY',
        'SafetyStaffAssignment',
        updated.id,
        `${updated.personName} 變更為${isOnDuty ? '值勤中' : '離班'}`
      );
      return updated;
    }, true);
  },
};

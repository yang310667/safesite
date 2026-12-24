import type { PermitApproval, PermitStatus, Role, WorkPermit } from '@/types';

export type PermitAction = PermitApproval['action'];

const ALLOWED_TRANSITIONS: Record<PermitStatus, Partial<Record<PermitAction, PermitStatus>>> = {
  DRAFT: {
    SUBMIT: 'PENDING_APPROVAL',
    CANCEL: 'CANCELLED',
  },
  RETURNED: {
    SUBMIT: 'PENDING_APPROVAL',
    CANCEL: 'CANCELLED',
  },
  PENDING_APPROVAL: {
    APPROVE: 'APPROVED',
    RETURN: 'RETURNED',
    REJECT: 'REJECTED',
    CANCEL: 'CANCELLED',
  },
  APPROVED: {
    START: 'IN_PROGRESS',
    CANCEL: 'CANCELLED',
    MARK_OVERDUE: 'OVERDUE',
  },
  IN_PROGRESS: {
    SUSPEND: 'SUSPENDED',
    SUBMIT_COMPLETION: 'PENDING_COMPLETION',
    MARK_OVERDUE: 'OVERDUE',
  },
  SUSPENDED: {
    RESUME: 'IN_PROGRESS',
    CANCEL: 'CANCELLED',
  },
  PENDING_COMPLETION: {
    CONFIRM_CLOSE: 'CLOSED',
    RETURN: 'IN_PROGRESS',
  },
  OVERDUE: {
    SUBMIT_COMPLETION: 'PENDING_COMPLETION',
    CANCEL: 'CANCELLED',
  },
  REJECTED: {},
  CLOSED: {},
  CANCELLED: {},
};

const TIER2_ACTIONS: PermitAction[] = [
  'SUBMIT',
  'APPROVE',
  'RETURN',
  'REJECT',
  'SUSPEND',
  'RESUME',
  'CONFIRM_CLOSE',
  'CANCEL',
  'MARK_OVERDUE',
];

const TIER1_ACTIONS: PermitAction[] = ['SUBMIT', 'START', 'SUBMIT_COMPLETION', 'CANCEL'];

const ROLE_ALLOWED_ACTIONS: Record<Role, PermitAction[]> = {
  ADMIN: [
    'SUBMIT',
    'APPROVE',
    'RETURN',
    'REJECT',
    'START',
    'SUSPEND',
    'RESUME',
    'SUBMIT_COMPLETION',
    'CONFIRM_CLOSE',
    'CANCEL',
    'MARK_OVERDUE',
  ],
  EHS_OFFICER: TIER2_ACTIONS,
  TIER2_SAFETY_MANAGER: TIER2_ACTIONS,
  CONTRACTOR: TIER1_ACTIONS,
  TIER1_CONTRACTOR_MANAGER: TIER1_ACTIONS,
  MANAGER: [],
  TIER3_OWNER_MANAGER: [],
};

export function getNextPermitStatus(current: PermitStatus, action: PermitAction): PermitStatus | null {
  return ALLOWED_TRANSITIONS[current]?.[action] ?? null;
}

export function canRolePerformPermitAction(role: Role, action: PermitAction): boolean {
  return ROLE_ALLOWED_ACTIONS[role].includes(action);
}

export function getAvailablePermitActions(permit: WorkPermit, role: Role): PermitAction[] {
  const transitions = ALLOWED_TRANSITIONS[permit.status] || {};
  return (Object.keys(transitions) as PermitAction[]).filter((action) =>
    canRolePerformPermitAction(role, action)
  );
}

export function isPermitTimeOverdue(permit: WorkPermit): boolean {
  if (
    permit.status === 'CLOSED' ||
    permit.status === 'CANCELLED' ||
    permit.status === 'REJECTED' ||
    permit.status === 'DRAFT'
  ) {
    return false;
  }
  if (permit.status === 'OVERDUE') return true;
  return new Date(permit.endTime).getTime() < Date.now();
}

export function validatePermitChecklistReady(permit: WorkPermit): { valid: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (!permit.title.trim()) reasons.push('缺少作業名稱');
  if (permit.workTypes.length === 0) reasons.push('至少需選擇一項高風險作業類型');
  if (!permit.locationDetail.trim()) reasons.push('缺少施工位置說明');
  if (!permit.supervisorName.trim()) reasons.push('缺少作業負責人');
  if (permit.workerIds.length === 0) reasons.push('至少需指派一名合格施工人員');
  if (!permit.potentialHazards.trim()) reasons.push('缺少潛在危害辨識說明');
  if (!permit.safetyMeasures.trim()) reasons.push('缺少安全防護措施');
  if (!permit.emergencyMeasures.trim()) reasons.push('缺少緊急應變措施');

  const mandatoryItems = permit.checklists.filter((c) => c.mandatory);
  if (mandatoryItems.length === 0) {
    reasons.push('缺少作業前安全檢查表項目');
  } else {
    const failed = mandatoryItems.filter((c) => c.result === 'FAIL');
    const unchecked = mandatoryItems.filter((c) => c.result === 'UNCHECKED');
    if (failed.length > 0) {
      reasons.push(`有 ${failed.length} 項必要安全檢核為「不符合」，禁止核准作業`);
    }
    if (unchecked.length > 0) {
      reasons.push(`尚有 ${unchecked.length} 項必要安全檢核未完成`);
    }
  }
  return { valid: reasons.length === 0, reasons };
}

import type { DefectImprovement, DefectStatus, Role, SafetyDefect } from '@/types';

export type DefectAction = DefectImprovement['action'];

const ALLOWED_DEFECT_TRANSITIONS: Record<DefectStatus, Partial<Record<DefectAction, DefectStatus>>> = {
  REPORTED: {
    ASSIGN: 'ASSIGNED',
  },
  ASSIGNED: {
    START_FIX: 'IN_PROGRESS',
    SUBMIT_FIX: 'PENDING_REVIEW',
  },
  IN_PROGRESS: {
    SUBMIT_FIX: 'PENDING_REVIEW',
  },
  PENDING_REVIEW: {
    REVIEW_APPROVE: 'CLOSED',
    REVIEW_REJECT: 'IN_PROGRESS',
  },
  CLOSED: {},
};

const ROLE_DEFECT_ACTIONS: Record<Role, DefectAction[]> = {
  ADMIN: ['REPORT', 'ASSIGN', 'START_FIX', 'SUBMIT_FIX', 'REVIEW_APPROVE', 'REVIEW_REJECT'],
  EHS_OFFICER: ['REPORT', 'ASSIGN', 'REVIEW_APPROVE', 'REVIEW_REJECT'],
  TIER2_SAFETY_MANAGER: ['REPORT', 'ASSIGN', 'REVIEW_APPROVE', 'REVIEW_REJECT'],
  CONTRACTOR: ['START_FIX', 'SUBMIT_FIX'],
  TIER1_CONTRACTOR_MANAGER: ['START_FIX', 'SUBMIT_FIX'],
  MANAGER: [],
  TIER3_OWNER_MANAGER: [],
};

export function getNextDefectStatus(current: DefectStatus, action: DefectAction): DefectStatus | null {
  return ALLOWED_DEFECT_TRANSITIONS[current]?.[action] ?? null;
}

export function canRolePerformDefectAction(role: Role, action: DefectAction): boolean {
  return ROLE_DEFECT_ACTIONS[role].includes(action);
}

/**
 * 逾期為獨立警示標記，不覆蓋缺失原本的流程狀態。
 */
export function isDefectOverdue(defect: SafetyDefect): boolean {
  if (defect.status === 'CLOSED') return false;
  const due = new Date(defect.dueDate);
  if (Number.isNaN(due.getTime())) return false;
  due.setHours(23, 59, 59, 999);
  return due.getTime() < Date.now();
}

export function isDefectDueSoon(defect: SafetyDefect, withinDays = 2): boolean {
  if (defect.status === 'CLOSED' || isDefectOverdue(defect)) return false;
  const due = new Date(defect.dueDate);
  if (Number.isNaN(due.getTime())) return false;
  const diffDays = (due.getTime() - Date.now()) / (1000 * 60 * 60 * 24);
  return diffDays >= 0 && diffDays <= withinDays;
}

import type { PermitApproval, PermitChecklist, PermitWorkType, WorkPermit } from '@/types';
import { nowIso } from '@/utils/date';
import {
  canRolePerformPermitAction,
  getNextPermitStatus,
  validatePermitChecklistReady,
  type PermitAction,
} from '@/utils/permitStateMachine';
import { checkWorkerPermitEligibility } from '@/utils/qualification';
import {
  appendAuditLog,
  assertNotReadOnly,
  generateEntityId,
  runMockRequest,
  ServiceError,
  type ActorContext,
} from './mockApiBase';

export interface CreatePermitInput {
  siteId: string;
  title: string;
  workTypes: PermitWorkType[];
  contractorId: string;
  zoneId: string;
  locationDetail: string;
  startTime: string;
  endTime: string;
  supervisorName: string;
  supervisorPhone: string;
  workerIds: string[];
  workDescription: string;
  potentialHazards: string;
  safetyMeasures: string;
  emergencyMeasures: string;
  checklists: PermitChecklist[];
  submitImmediately?: boolean;
}

export const permitService = {
  async list(actor?: ActorContext): Promise<WorkPermit[]> {
    return runMockRequest((db) => {
      if (actor?.actorRole === 'CONTRACTOR' && actor.actorContractorId) {
        return db.permits.filter((p) => p.contractorId === actor.actorContractorId);
      }
      return db.permits;
    });
  },

  async create(input: CreatePermitInput, actor: ActorContext): Promise<WorkPermit> {
    assertNotReadOnly(actor);
    if (actor.actorRole === 'CONTRACTOR' && input.contractorId !== actor.actorContractorId) {
      throw new ServiceError('承攬商僅能為自身公司申請高風險作業許可。', 'FORBIDDEN');
    }
    if (!input.title.trim()) throw new ServiceError('請填寫作業名稱');
    if (input.workTypes.length === 0) throw new ServiceError('請至少選擇一種高風險作業類型');
    if (new Date(input.endTime).getTime() <= new Date(input.startTime).getTime()) {
      throw new ServiceError('作業結束時間必須晚於開始時間');
    }

    return runMockRequest((db) => {
      // Strictly validate worker qualifications before assigning to high-risk permit
      const blockingReasons: string[] = [];
      for (const wid of input.workerIds) {
        const worker = db.workers.find((w) => w.id === wid);
        if (!worker) {
          blockingReasons.push(`人員 ID ${wid} 不存在`);
          continue;
        }
        if (worker.contractorId !== input.contractorId && actor.actorRole === 'CONTRACTOR') {
          blockingReasons.push(`${worker.name} 非貴公司所屬人員`);
          continue;
        }
        const check = checkWorkerPermitEligibility(
          worker,
          input.workTypes,
          db.certificates,
          db.trainings,
          db.qualificationRules
        );
        if (!check.eligible) {
          blockingReasons.push(...check.reasons);
        }
      }

      if (blockingReasons.length > 0) {
        throw new ServiceError(
          `施工人員資格不符合此高風險作業要求，已阻止指派：\n${blockingReasons.join('；')}`,
          'QUALIFICATION_BLOCKED'
        );
      }

      const now = nowIso();
      const seq = String(db.permits.length + 1).padStart(3, '0');
      const permit: WorkPermit = {
        id: generateEntityId('PTW'),
        siteId: input.siteId,
        permitNo: `PTW-2026-${seq}`,
        title: input.title.trim(),
        workTypes: [...input.workTypes],
        contractorId: input.contractorId,
        zoneId: input.zoneId,
        locationDetail: input.locationDetail.trim(),
        startTime: input.startTime,
        endTime: input.endTime,
        supervisorName: input.supervisorName.trim(),
        supervisorPhone: input.supervisorPhone.trim(),
        workerIds: [...input.workerIds],
        workDescription: input.workDescription.trim(),
        potentialHazards: input.potentialHazards.trim(),
        safetyMeasures: input.safetyMeasures.trim(),
        emergencyMeasures: input.emergencyMeasures.trim(),
        checklists: input.checklists,
        approvals: [],
        completionRemark: '',
        completedAt: null,
        closedBy: null,
        status: 'DRAFT',
        createdAt: now,
        createdBy: actor.actorName,
        updatedAt: now,
        updatedBy: actor.actorName,
      };

      if (input.submitImmediately) {
        const readiness = validatePermitChecklistReady(permit);
        if (!readiness.valid) {
          throw new ServiceError(
            `送審前檢核未通過：\n${readiness.reasons.join('；')}`,
            'CHECKLIST_INCOMPLETE'
          );
        }
        permit.status = 'PENDING_APPROVAL';
        permit.approvals.push({
          id: generateEntityId('APR'),
          action: 'SUBMIT',
          fromStatus: 'DRAFT',
          toStatus: 'PENDING_APPROVAL',
          actorName: actor.actorName,
          actorRole: actor.actorRole,
          timestamp: now,
          comment: '建立申請並送交工安審核',
        });
      }

      db.permits.unshift(permit);
      appendAuditLog(
        db,
        actor,
        'PTW',
        input.submitImmediately ? 'CREATE_AND_SUBMIT' : 'CREATE_DRAFT',
        'WorkPermit',
        permit.id,
        `${input.submitImmediately ? '建立並送審' : '建立草稿'}作業許可 ${permit.permitNo}：${permit.title}`
      );
      return permit;
    }, true);
  },

  async updateDraft(
    id: string,
    patch: Partial<CreatePermitInput>,
    actor: ActorContext
  ): Promise<WorkPermit> {
    assertNotReadOnly(actor);
    return runMockRequest((db) => {
      const idx = db.permits.findIndex((p) => p.id === id);
      if (idx === -1) throw new ServiceError('找不到指定的作業許可證', 'NOT_FOUND');
      const existing = db.permits[idx];

      if (actor.actorRole === 'CONTRACTOR' && existing.contractorId !== actor.actorContractorId) {
        throw new ServiceError('承攬商不得修改其他承攬商之作業許可。', 'FORBIDDEN');
      }
      if (existing.status !== 'DRAFT' && existing.status !== 'RETURNED') {
        throw new ServiceError('僅「草稿」或「退回補件」狀態之作業許可允許修改內容。', 'INVALID_STATE');
      }

      const nextWorkTypes = patch.workTypes ?? existing.workTypes;
      const nextWorkerIds = patch.workerIds ?? existing.workerIds;

      const blockingReasons: string[] = [];
      for (const wid of nextWorkerIds) {
        const worker = db.workers.find((w) => w.id === wid);
        if (!worker) continue;
        const check = checkWorkerPermitEligibility(
          worker,
          nextWorkTypes,
          db.certificates,
          db.trainings,
          db.qualificationRules
        );
        if (!check.eligible) blockingReasons.push(...check.reasons);
      }
      if (blockingReasons.length > 0) {
        throw new ServiceError(
          `施工人員資格不符，無法儲存指派：\n${blockingReasons.join('；')}`,
          'QUALIFICATION_BLOCKED'
        );
      }

      const updated: WorkPermit = {
        ...existing,
        ...patch,
        updatedAt: nowIso(),
        updatedBy: actor.actorName,
      };
      db.permits[idx] = updated;
      appendAuditLog(
        db,
        actor,
        'PTW',
        'UPDATE',
        'WorkPermit',
        updated.id,
        `更新作業許可內容 ${updated.permitNo}`
      );
      return updated;
    }, true);
  },

  async transition(
    id: string,
    action: PermitAction,
    comment: string,
    actor: ActorContext
  ): Promise<WorkPermit> {
    assertNotReadOnly(actor);
    if (!canRolePerformPermitAction(actor.actorRole, action)) {
      throw new ServiceError(
        `目前角色 (${actor.actorRole}) 無權限執行作業許可動作「${action}」。`,
        'FORBIDDEN'
      );
    }

    return runMockRequest((db) => {
      const idx = db.permits.findIndex((p) => p.id === id);
      if (idx === -1) throw new ServiceError('找不到指定的作業許可證', 'NOT_FOUND');
      const permit = db.permits[idx];

      if (actor.actorRole === 'CONTRACTOR' && permit.contractorId !== actor.actorContractorId) {
        throw new ServiceError('承攬商僅可操作自身公司之作業許可。', 'FORBIDDEN');
      }

      const nextStatus = getNextPermitStatus(permit.status, action);
      if (!nextStatus) {
        throw new ServiceError(
          `狀態機禁止從「${permit.status}」執行「${action}」，不得跳過法定審核流程。`,
          'INVALID_TRANSITION'
        );
      }

      // Mandatory validations before SUBMIT or APPROVE
      if (action === 'SUBMIT' || action === 'APPROVE') {
        const readiness = validatePermitChecklistReady(permit);
        if (!readiness.valid) {
          throw new ServiceError(
            `${action === 'APPROVE' ? '安全檢核不符或資料缺漏，禁止核准' : '送審資料不完整'}：\n${readiness.reasons.join('；')}`,
            'CHECKLIST_INCOMPLETE'
          );
        }

        // Re-verify worker qualifications at submission/approval time
        const qualIssues: string[] = [];
        for (const wid of permit.workerIds) {
          const worker = db.workers.find((w) => w.id === wid);
          if (!worker) {
            qualIssues.push(`人員 ${wid} 不存在`);
            continue;
          }
          const res = checkWorkerPermitEligibility(
            worker,
            permit.workTypes,
            db.certificates,
            db.trainings,
            db.qualificationRules
          );
          if (!res.eligible) qualIssues.push(...res.reasons);
        }
        if (qualIssues.length > 0) {
          throw new ServiceError(
            `施工人員資格檢核未通過，禁止${action === 'APPROVE' ? '核准' : '送審'}：\n${qualIssues.join('；')}`,
            'QUALIFICATION_BLOCKED'
          );
        }
      }

      if ((action === 'RETURN' || action === 'REJECT' || action === 'SUSPEND') && !comment.trim()) {
        throw new ServiceError('退回、駁回或暫停作業必須填寫明確原因說明。');
      }

      const now = nowIso();
      const record: PermitApproval = {
        id: generateEntityId('APR'),
        action,
        fromStatus: permit.status,
        toStatus: nextStatus,
        actorName: actor.actorName,
        actorRole: actor.actorRole,
        timestamp: now,
        comment: comment.trim() || `執行狀態變更：${permit.status} → ${nextStatus}`,
      };

      const updated: WorkPermit = {
        ...permit,
        status: nextStatus,
        approvals: [...permit.approvals, record],
        completionRemark:
          action === 'SUBMIT_COMPLETION' || action === 'CONFIRM_CLOSE'
            ? comment.trim() || permit.completionRemark
            : permit.completionRemark,
        completedAt: action === 'CONFIRM_CLOSE' ? now : permit.completedAt,
        closedBy: action === 'CONFIRM_CLOSE' ? actor.actorName : permit.closedBy,
        updatedAt: now,
        updatedBy: actor.actorName,
      };

      db.permits[idx] = updated;
      appendAuditLog(
        db,
        actor,
        'PTW',
        action,
        'WorkPermit',
        updated.id,
        `作業許可 ${updated.permitNo}：${permit.status} → ${nextStatus}${comment ? `（${comment}）` : ''}`
      );
      return updated;
    }, true);
  },
};

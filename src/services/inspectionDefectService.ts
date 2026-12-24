import type {
  DefectImprovement,
  DefectType,
  InspectionCheckItem,
  RiskLevel,
  SafetyDefect,
  SafetyInspection,
} from '@/types';
import { nowIso, offsetDateOnly, todayDateString } from '@/utils/date';
import {
  canRolePerformDefectAction,
  getNextDefectStatus,
} from '@/utils/defectStateMachine';
import {
  appendAuditLog,
  assertNotReadOnly,
  generateEntityId,
  isContractorScopedRole,
  runMockRequest,
  ServiceError,
  type ActorContext,
} from './mockApiBase';

export interface CreateInspectionInput {
  siteId: string;
  inspectionDate: string;
  zoneId: string;
  contractorId: string | null;
  inspectionType: SafetyInspection['inspectionType'];
  items: InspectionCheckItem[];
  photoIds: string[];
  summary: string;
}

export interface CreateDefectInput {
  siteId: string;
  foundDate?: string;
  zoneId: string;
  locationDetail: string;
  defectType: DefectType;
  description: string;
  beforePhotoIds: string[];
  potentialHazard: string;
  riskLevel: RiskLevel;
  immediateAction: string;
  immediateIsolationApplied: boolean;
  affectedWorkSuspended: boolean;
  contractorId: string;
  responsiblePerson: string;
  dueDate: string;
  assignImmediately?: boolean;
  inspectionId?: string | null;
  alertId?: string | null;
}

export const inspectionDefectService = {
  async listInspections(actor?: ActorContext): Promise<SafetyInspection[]> {
    return runMockRequest((db) => {
      if (actor && isContractorScopedRole(actor.actorRole) && actor.actorContractorId) {
        return db.inspections.filter((i) => i.contractorId === actor.actorContractorId);
      }
      return db.inspections;
    });
  },

  async createInspection(
    input: CreateInspectionInput,
    actor: ActorContext
  ): Promise<SafetyInspection> {
    assertNotReadOnly(actor);
    if (isContractorScopedRole(actor.actorRole)) {
      throw new ServiceError('承攬商無權限建立工地正式安全巡檢紀錄，請由第二級安全管理人員建立。', 'FORBIDDEN');
    }
    if (input.items.length === 0) {
      throw new ServiceError('巡檢至少需包含一項檢查項目');
    }

    return runMockRequest((db) => {
      const now = nowIso();
      const seq = String(db.inspections.length + 1).padStart(3, '0');
      const created: SafetyInspection = {
        id: generateEntityId('INS'),
        siteId: input.siteId,
        inspectionNo: `INS-2026-${seq}`,
        inspectionDate: input.inspectionDate || todayDateString(),
        inspectorName: actor.actorName,
        zoneId: input.zoneId,
        contractorId: input.contractorId,
        inspectionType: input.inspectionType,
        items: input.items,
        photoIds: input.photoIds,
        summary: input.summary.trim(),
        status: 'COMPLETED',
        createdAt: now,
        createdBy: actor.actorName,
        updatedAt: now,
        updatedBy: actor.actorName,
      };
      db.inspections.unshift(created);
      appendAuditLog(
        db,
        actor,
        'INSPECTION',
        'CREATE',
        'SafetyInspection',
        created.id,
        `建立安全巡檢 ${created.inspectionNo}（異常項：${created.items.filter((x) => x.result === 'ABNORMAL').length} 項）`
      );
      return created;
    }, true);
  },

  async convertInspectionItemToDefect(
    inspectionId: string,
    itemId: string,
    override: {
      contractorId: string;
      responsiblePerson: string;
      locationDetail: string;
      riskLevel: RiskLevel;
      dueDate: string;
      immediateAction: string;
      immediateIsolationApplied: boolean;
      affectedWorkSuspended: boolean;
    },
    actor: ActorContext
  ): Promise<SafetyDefect> {
    assertNotReadOnly(actor);
    if (isContractorScopedRole(actor.actorRole)) {
      throw new ServiceError('承攬商無權限將巡檢異常轉成缺失案件。', 'FORBIDDEN');
    }

    return runMockRequest((db) => {
      const inspection = db.inspections.find((i) => i.id === inspectionId);
      if (!inspection) throw new ServiceError('找不到指定的巡檢紀錄', 'NOT_FOUND');
      const item = inspection.items.find((it) => it.id === itemId);
      if (!item) throw new ServiceError('找不到指定的巡檢項目', 'NOT_FOUND');
      if (item.result !== 'ABNORMAL') {
        throw new ServiceError('僅「異常」巡檢項目可轉為缺失改善案件。');
      }
      if (item.linkedDefectId) {
        throw new ServiceError('此巡檢異常項目已轉立缺失案件，請勿重複建立。');
      }

      const now = nowIso();
      const seq = String(db.defects.length + 1).padStart(3, '0');
      const defectId = generateEntityId('DEF');
      const defect: SafetyDefect = {
        id: defectId,
        siteId: inspection.siteId,
        defectNo: `DEF-2026-${seq}`,
        foundDate: inspection.inspectionDate,
        foundBy: actor.actorName,
        zoneId: inspection.zoneId,
        locationDetail: override.locationDetail.trim() || `${inspection.zoneId} 巡檢現場`,
        defectType: item.category,
        description: item.abnormalDescription.trim() || `${item.itemName} 檢查異常`,
        beforePhotoIds: [...inspection.photoIds],
        potentialHazard: `${item.itemName} 防護不足可能導致人員傷害或工安事故`,
        riskLevel: override.riskLevel,
        immediateAction: override.immediateAction.trim() || '現場即時口頭告誡並要求改善',
        immediateIsolationApplied: override.immediateIsolationApplied,
        affectedWorkSuspended: override.affectedWorkSuspended,
        contractorId: override.contractorId,
        responsiblePerson: override.responsiblePerson.trim(),
        dueDate: override.dueDate || offsetDateOnly(2),
        improvementDescription: '',
        afterPhotoIds: [],
        reviewResult: 'PENDING',
        reviewComment: '',
        closedAt: null,
        inspectionId: inspection.id,
        alertId: null,
        improvements: [
          {
            id: generateEntityId('IMP'),
            action: 'REPORT',
            fromStatus: 'REPORTED',
            toStatus: 'REPORTED',
            actorName: actor.actorName,
            actorRole: actor.actorRole,
            timestamp: now,
            comment: `由安全巡檢 ${inspection.inspectionNo} 異常項目轉立缺失案件`,
          },
          {
            id: generateEntityId('IMP'),
            action: 'ASSIGN',
            fromStatus: 'REPORTED',
            toStatus: 'ASSIGNED',
            actorName: actor.actorName,
            actorRole: actor.actorRole,
            timestamp: now,
            comment: `指派責任人 ${override.responsiblePerson} 限期於 ${override.dueDate} 前改善`,
          },
        ],
        status: 'ASSIGNED',
        createdAt: now,
        createdBy: actor.actorName,
        updatedAt: now,
        updatedBy: actor.actorName,
      };

      item.linkedDefectId = defect.id;
      inspection.updatedAt = now;
      inspection.updatedBy = actor.actorName;
      db.defects.unshift(defect);

      appendAuditLog(
        db,
        actor,
        'DEFECT',
        'CONVERT_FROM_INSPECTION',
        'SafetyDefect',
        defect.id,
        `巡檢 ${inspection.inspectionNo} 異常轉立缺失 ${defect.defectNo}`
      );
      return defect;
    }, true);
  },

  async listDefects(actor?: ActorContext): Promise<SafetyDefect[]> {
    return runMockRequest((db) => {
      if (actor && isContractorScopedRole(actor.actorRole) && actor.actorContractorId) {
        return db.defects.filter((d) => d.contractorId === actor.actorContractorId);
      }
      return db.defects;
    });
  },

  async createDefect(input: CreateDefectInput, actor: ActorContext): Promise<SafetyDefect> {
    assertNotReadOnly(actor);
    if (isContractorScopedRole(actor.actorRole)) {
      throw new ServiceError('承攬商無法自行開立正式工安稽核缺失，請通報第二級安全管理人員。', 'FORBIDDEN');
    }
    if (!input.description.trim()) throw new ServiceError('請填寫缺失描述');
    if (!input.contractorId) throw new ServiceError('請選擇責任承攬商');
    if (!input.dueDate) throw new ServiceError('請設定改善期限');

    return runMockRequest((db) => {
      const now = nowIso();
      const seq = String(db.defects.length + 1).padStart(3, '0');
      const improvements: DefectImprovement[] = [
        {
          id: generateEntityId('IMP'),
          action: 'REPORT',
          fromStatus: 'REPORTED',
          toStatus: 'REPORTED',
          actorName: actor.actorName,
          actorRole: actor.actorRole,
          timestamp: now,
          comment: `通報缺失：${input.description.trim()}`,
          photoIds: input.beforePhotoIds,
        },
      ];
      let status: SafetyDefect['status'] = 'REPORTED';
      if (input.assignImmediately && input.responsiblePerson.trim()) {
        status = 'ASSIGNED';
        improvements.push({
          id: generateEntityId('IMP'),
          action: 'ASSIGN',
          fromStatus: 'REPORTED',
          toStatus: 'ASSIGNED',
          actorName: actor.actorName,
          actorRole: actor.actorRole,
          timestamp: now,
          comment: `立即指派責任人 ${input.responsiblePerson.trim()} 限期改善`,
        });
      }

      const defect: SafetyDefect = {
        id: generateEntityId('DEF'),
        siteId: input.siteId,
        defectNo: `DEF-2026-${seq}`,
        foundDate: input.foundDate || todayDateString(),
        foundBy: actor.actorName,
        zoneId: input.zoneId,
        locationDetail: input.locationDetail.trim(),
        defectType: input.defectType,
        description: input.description.trim(),
        beforePhotoIds: input.beforePhotoIds,
        potentialHazard: input.potentialHazard.trim(),
        riskLevel: input.riskLevel,
        immediateAction: input.immediateAction.trim(),
        immediateIsolationApplied: input.immediateIsolationApplied,
        affectedWorkSuspended: input.affectedWorkSuspended,
        contractorId: input.contractorId,
        responsiblePerson: input.responsiblePerson.trim(),
        dueDate: input.dueDate,
        improvementDescription: '',
        afterPhotoIds: [],
        reviewResult: 'PENDING',
        reviewComment: '',
        closedAt: null,
        inspectionId: input.inspectionId ?? null,
        alertId: input.alertId ?? null,
        improvements,
        status,
        createdAt: now,
        createdBy: actor.actorName,
        updatedAt: now,
        updatedBy: actor.actorName,
      };
      db.defects.unshift(defect);
      appendAuditLog(
        db,
        actor,
        'DEFECT',
        'CREATE',
        'SafetyDefect',
        defect.id,
        `建立缺失案件 ${defect.defectNo}（風險：${defect.riskLevel}）`
      );
      return defect;
    }, true);
  },

  async assignDefect(
    id: string,
    payload: { contractorId: string; responsiblePerson: string; dueDate: string; comment?: string },
    actor: ActorContext
  ): Promise<SafetyDefect> {
    assertNotReadOnly(actor);
    if (!canRolePerformDefectAction(actor.actorRole, 'ASSIGN')) {
      throw new ServiceError('目前角色無權限指派缺失改善責任。', 'FORBIDDEN');
    }
    if (!payload.responsiblePerson.trim()) throw new ServiceError('請填寫責任人員姓名');

    return runMockRequest((db) => {
      const idx = db.defects.findIndex((d) => d.id === id);
      if (idx === -1) throw new ServiceError('找不到指定的缺失案件', 'NOT_FOUND');
      const defect = db.defects[idx];
      const next = getNextDefectStatus(defect.status, 'ASSIGN');
      if (!next) {
        throw new ServiceError(`缺失狀態為「${defect.status}」，無法執行指派作業。`, 'INVALID_TRANSITION');
      }

      const now = nowIso();
      const updated: SafetyDefect = {
        ...defect,
        contractorId: payload.contractorId,
        responsiblePerson: payload.responsiblePerson.trim(),
        dueDate: payload.dueDate,
        status: next,
        improvements: [
          ...defect.improvements,
          {
            id: generateEntityId('IMP'),
            action: 'ASSIGN',
            fromStatus: defect.status,
            toStatus: next,
            actorName: actor.actorName,
            actorRole: actor.actorRole,
            timestamp: now,
            comment:
              payload.comment?.trim() ||
              `指派予 ${payload.responsiblePerson.trim()}，改善期限 ${payload.dueDate}`,
          },
        ],
        updatedAt: now,
        updatedBy: actor.actorName,
      };
      db.defects[idx] = updated;
      appendAuditLog(
        db,
        actor,
        'DEFECT',
        'ASSIGN',
        'SafetyDefect',
        updated.id,
        `指派缺失 ${updated.defectNo} 予 ${updated.responsiblePerson}`
      );
      return updated;
    }, true);
  },

  async startImprovement(id: string, comment: string, actor: ActorContext): Promise<SafetyDefect> {
    assertNotReadOnly(actor);
    if (!canRolePerformDefectAction(actor.actorRole, 'START_FIX')) {
      throw new ServiceError('目前角色無權限啟動缺失改善作業。', 'FORBIDDEN');
    }

    return runMockRequest((db) => {
      const idx = db.defects.findIndex((d) => d.id === id);
      if (idx === -1) throw new ServiceError('找不到指定的缺失案件', 'NOT_FOUND');
      const defect = db.defects[idx];
      if (isContractorScopedRole(actor.actorRole) && defect.contractorId !== actor.actorContractorId) {
        throw new ServiceError('承攬商僅可處理自身公司責任缺失。', 'FORBIDDEN');
      }
      const next = getNextDefectStatus(defect.status, 'START_FIX');
      if (!next) {
        throw new ServiceError(`目前狀態「${defect.status}」無法開始改善。`, 'INVALID_TRANSITION');
      }
      const now = nowIso();
      const updated: SafetyDefect = {
        ...defect,
        status: next,
        improvements: [
          ...defect.improvements,
          {
            id: generateEntityId('IMP'),
            action: 'START_FIX',
            fromStatus: defect.status,
            toStatus: next,
            actorName: actor.actorName,
            actorRole: actor.actorRole,
            timestamp: now,
            comment: comment.trim() || '承攬商已派員進場改善缺失',
          },
        ],
        updatedAt: now,
        updatedBy: actor.actorName,
      };
      db.defects[idx] = updated;
      appendAuditLog(db, actor, 'DEFECT', 'START_FIX', 'SafetyDefect', updated.id, `開始改善缺失 ${updated.defectNo}`);
      return updated;
    }, true);
  },

  async submitImprovement(
    id: string,
    payload: { improvementDescription: string; afterPhotoIds: string[] },
    actor: ActorContext
  ): Promise<SafetyDefect> {
    assertNotReadOnly(actor);
    if (!canRolePerformDefectAction(actor.actorRole, 'SUBMIT_FIX')) {
      throw new ServiceError('目前角色無權限提交缺失改善結果。', 'FORBIDDEN');
    }
    if (!payload.improvementDescription.trim()) {
      throw new ServiceError('請填寫改善完成內容說明');
    }

    return runMockRequest((db) => {
      const idx = db.defects.findIndex((d) => d.id === id);
      if (idx === -1) throw new ServiceError('找不到指定的缺失案件', 'NOT_FOUND');
      const defect = db.defects[idx];
      if (isContractorScopedRole(actor.actorRole) && defect.contractorId !== actor.actorContractorId) {
        throw new ServiceError('承攬商僅可提交自身公司缺失改善結果。', 'FORBIDDEN');
      }
      const next = getNextDefectStatus(defect.status, 'SUBMIT_FIX');
      if (!next) {
        throw new ServiceError(`目前狀態「${defect.status}」無法提交複查。`, 'INVALID_TRANSITION');
      }
      const now = nowIso();
      const mergedAfterPhotos = payload.afterPhotoIds.length > 0 ? payload.afterPhotoIds : defect.afterPhotoIds;
      const updated: SafetyDefect = {
        ...defect,
        improvementDescription: payload.improvementDescription.trim(),
        afterPhotoIds: mergedAfterPhotos,
        reviewResult: 'PENDING',
        status: next,
        improvements: [
          ...defect.improvements,
          {
            id: generateEntityId('IMP'),
            action: 'SUBMIT_FIX',
            fromStatus: defect.status,
            toStatus: next,
            actorName: actor.actorName,
            actorRole: actor.actorRole,
            timestamp: now,
            comment: payload.improvementDescription.trim(),
            photoIds: mergedAfterPhotos,
          },
        ],
        updatedAt: now,
        updatedBy: actor.actorName,
      };
      db.defects[idx] = updated;
      appendAuditLog(
        db,
        actor,
        'DEFECT',
        'SUBMIT_FIX',
        'SafetyDefect',
        updated.id,
        `提交缺失改善結果 ${updated.defectNo}，等待工安複查`
      );
      return updated;
    }, true);
  },

  async reviewDefect(
    id: string,
    decision: 'APPROVE' | 'REJECT',
    comment: string,
    actor: ActorContext
  ): Promise<SafetyDefect> {
    assertNotReadOnly(actor);
    const action = decision === 'APPROVE' ? 'REVIEW_APPROVE' : 'REVIEW_REJECT';
    if (!canRolePerformDefectAction(actor.actorRole, action)) {
      throw new ServiceError('僅第二級安全管理人員或系統管理員可執行缺失複查與結案。', 'FORBIDDEN');
    }
    if (decision === 'REJECT' && !comment.trim()) {
      throw new ServiceError('複查不通過退回時，請填寫退回原因與待補強事項。');
    }

    return runMockRequest((db) => {
      const idx = db.defects.findIndex((d) => d.id === id);
      if (idx === -1) throw new ServiceError('找不到指定的缺失案件', 'NOT_FOUND');
      const defect = db.defects[idx];
      const next = getNextDefectStatus(defect.status, action);
      if (!next) {
        throw new ServiceError(`僅「待複查」狀態可執行複查作業（目前狀態：${defect.status}）。`, 'INVALID_TRANSITION');
      }

      const now = nowIso();
      const updated: SafetyDefect = {
        ...defect,
        reviewResult: decision === 'APPROVE' ? 'APPROVED' : 'REJECTED',
        reviewComment: comment.trim() || (decision === 'APPROVE' ? '複查合格，准予結案' : ''),
        closedAt: decision === 'APPROVE' ? now : null,
        status: next,
        improvements: [
          ...defect.improvements,
          {
            id: generateEntityId('IMP'),
            action,
            fromStatus: defect.status,
            toStatus: next,
            actorName: actor.actorName,
            actorRole: actor.actorRole,
            timestamp: now,
            comment:
              comment.trim() ||
              (decision === 'APPROVE' ? '現場複查確認改善符合規範，結案' : '複查不通過，退回改善中'),
          },
        ],
        updatedAt: now,
        updatedBy: actor.actorName,
      };
      db.defects[idx] = updated;
      appendAuditLog(
        db,
        actor,
        'DEFECT',
        action,
        'SafetyDefect',
        updated.id,
        decision === 'APPROVE'
          ? `缺失 ${updated.defectNo} 複查通過並結案`
          : `缺失 ${updated.defectNo} 複查不通過，退回改善中（${comment.trim()}）`
      );
      return updated;
    }, true);
  },
};

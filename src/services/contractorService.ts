import type { Contractor } from '@/types';
import { nowIso } from '@/utils/date';
import {
  appendAuditLog,
  assertNotReadOnly,
  generateEntityId,
  isContractorScopedRole,
  runMockRequest,
  ServiceError,
  type ActorContext,
} from './mockApiBase';

export type ContractorPayload = Omit<
  Contractor,
  'id' | 'createdAt' | 'createdBy' | 'updatedAt' | 'updatedBy'
>;

export const contractorService = {
  async list(actor?: ActorContext): Promise<Contractor[]> {
    return runMockRequest((db) => {
      if (actor && isContractorScopedRole(actor.actorRole) && actor.actorContractorId) {
        return db.contractors.filter((c) => c.id === actor.actorContractorId);
      }
      return db.contractors;
    });
  },

  async create(payload: ContractorPayload, actor: ActorContext): Promise<Contractor> {
    assertNotReadOnly(actor);
    if (isContractorScopedRole(actor.actorRole)) {
      throw new ServiceError('承攬商角色無權限新增承攬商主檔，請洽第二級安全管理中心或系統管理員。', 'FORBIDDEN');
    }
    if (!payload.companyName.trim()) {
      throw new ServiceError('請填寫承攬商公司名稱');
    }
    if (!payload.taxId.trim()) {
      throw new ServiceError('請填寫統一編號');
    }

    return runMockRequest((db) => {
      const now = nowIso();
      const seq = String(db.contractors.length + 1).padStart(3, '0');
      const created: Contractor = {
        ...payload,
        id: generateEntityId('CTR'),
        code: payload.code?.trim() || `C-2026-${seq}`,
        createdAt: now,
        createdBy: actor.actorName,
        updatedAt: now,
        updatedBy: actor.actorName,
      };
      db.contractors.push(created);
      appendAuditLog(
        db,
        actor,
        'CONTRACTOR',
        'CREATE',
        'Contractor',
        created.id,
        `新增承攬商：${created.companyName} (${created.code})`
      );
      return created;
    }, true);
  },

  async update(id: string, patch: Partial<ContractorPayload>, actor: ActorContext): Promise<Contractor> {
    assertNotReadOnly(actor);
    if (isContractorScopedRole(actor.actorRole)) {
      throw new ServiceError('承攬商角色不得修改承攬商主檔資料，僅可檢視自身公司資訊。', 'FORBIDDEN');
    }

    return runMockRequest((db) => {
      const idx = db.contractors.findIndex((c) => c.id === id);
      if (idx === -1) {
        throw new ServiceError('找不到指定的承攬商資料', 'NOT_FOUND');
      }
      if (patch.parentContractorId === id) {
        throw new ServiceError('上層承攬商不可指定為自己');
      }
      const updated: Contractor = {
        ...db.contractors[idx],
        ...patch,
        updatedAt: nowIso(),
        updatedBy: actor.actorName,
      };
      db.contractors[idx] = updated;
      appendAuditLog(
        db,
        actor,
        'CONTRACTOR',
        'UPDATE',
        'Contractor',
        updated.id,
        `更新承攬商資料：${updated.companyName}`
      );
      return updated;
    }, true);
  },
};

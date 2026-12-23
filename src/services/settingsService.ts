import type { ChecklistTemplateItem, QualificationRule, SafeSiteDatabase } from '@/types';
import { storageRepository } from '@/repositories/storageRepository';
import {
  appendAuditLog,
  assertNotReadOnly,
  generateEntityId,
  runMockRequest,
  ServiceError,
  type ActorContext,
} from './mockApiBase';

export const systemService = {
  async getSnapshot(): Promise<SafeSiteDatabase> {
    return runMockRequest((db) => db);
  },

  async resetDemoData(actor: ActorContext): Promise<SafeSiteDatabase> {
    assertNotReadOnly(actor);
    if (actor.actorRole !== 'ADMIN' && actor.actorRole !== 'EHS_OFFICER') {
      throw new ServiceError('僅系統管理員或工安管理人員可重置 Demo 資料。', 'FORBIDDEN');
    }
    const fresh = await storageRepository.resetDatabase();
    return fresh;
  },

  async addChecklistTemplate(
    item: Omit<ChecklistTemplateItem, 'id'>,
    actor: ActorContext
  ): Promise<ChecklistTemplateItem> {
    assertNotReadOnly(actor);
    if (actor.actorRole !== 'ADMIN' && actor.actorRole !== 'EHS_OFFICER') {
      throw new ServiceError('無權限修改作業許可檢查表範本。', 'FORBIDDEN');
    }
    return runMockRequest((db) => {
      const created: ChecklistTemplateItem = {
        ...item,
        id: generateEntityId('TPL'),
      };
      db.checklistTemplates.push(created);
      appendAuditLog(
        db,
        actor,
        'SETTINGS',
        'ADD_CHECKLIST_TEMPLATE',
        'ChecklistTemplate',
        created.id,
        `新增 ${created.workType} 檢查表範本項目：${created.label}`
      );
      return created;
    }, true);
  },

  async deleteChecklistTemplate(id: string, actor: ActorContext): Promise<void> {
    assertNotReadOnly(actor);
    if (actor.actorRole !== 'ADMIN' && actor.actorRole !== 'EHS_OFFICER') {
      throw new ServiceError('無權限刪除檢查表範本項目。', 'FORBIDDEN');
    }
    return runMockRequest((db) => {
      db.checklistTemplates = db.checklistTemplates.filter((t) => t.id !== id);
      appendAuditLog(
        db,
        actor,
        'SETTINGS',
        'DELETE_CHECKLIST_TEMPLATE',
        'ChecklistTemplate',
        id,
        `刪除檢查表範本項目 ${id}`
      );
    }, true);
  },

  async updateQualificationRule(
    id: string,
    patch: Partial<Pick<QualificationRule, 'requiresExpiry' | 'defaultValidDays' | 'expiringAlertDays'>>,
    actor: ActorContext
  ): Promise<QualificationRule> {
    assertNotReadOnly(actor);
    if (actor.actorRole !== 'ADMIN' && actor.actorRole !== 'EHS_OFFICER') {
      throw new ServiceError('無權限調整證照與訓練有效期規則。', 'FORBIDDEN');
    }
    return runMockRequest((db) => {
      const idx = db.qualificationRules.findIndex((r) => r.id === id);
      if (idx === -1) throw new ServiceError('找不到指定的資格規則', 'NOT_FOUND');
      const updated: QualificationRule = {
        ...db.qualificationRules[idx],
        ...patch,
      };
      db.qualificationRules[idx] = updated;
      appendAuditLog(
        db,
        actor,
        'SETTINGS',
        'UPDATE_QUALIFICATION_RULE',
        'QualificationRule',
        updated.id,
        `更新資格規則 ${updated.name}（需效期：${updated.requiresExpiry ? '是' : '否'}）`
      );
      return updated;
    }, true);
  },
};

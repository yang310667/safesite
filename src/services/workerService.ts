import type {
  PermitWorkType,
  TrainingRecord,
  Worker,
  WorkerCertificate,
} from '@/types';
import { nowIso, offsetDateOnly } from '@/utils/date';
import { checkWorkerPermitEligibility, type WorkerQualificationCheck } from '@/utils/qualification';
import {
  appendAuditLog,
  assertNotReadOnly,
  generateEntityId,
  isContractorScopedRole,
  runMockRequest,
  ServiceError,
  type ActorContext,
} from './mockApiBase';

export type WorkerPayload = Omit<
  Worker,
  'id' | 'qrToken' | 'status' | 'createdAt' | 'createdBy' | 'updatedAt' | 'updatedBy'
>;

export type CertificatePayload = Omit<
  WorkerCertificate,
  'id' | 'createdAt' | 'createdBy' | 'updatedAt' | 'updatedBy'
>;

export type TrainingPayload = Omit<
  TrainingRecord,
  'id' | 'createdAt' | 'createdBy' | 'updatedAt' | 'updatedBy'
>;

export const workerService = {
  async listAll(actor?: ActorContext): Promise<{
    workers: Worker[];
    certificates: WorkerCertificate[];
    trainings: TrainingRecord[];
  }> {
    return runMockRequest((db) => {
      const workers =
        actor && isContractorScopedRole(actor.actorRole) && actor.actorContractorId
          ? db.workers.filter((w) => w.contractorId === actor.actorContractorId)
          : db.workers;
      const workerIds = new Set(workers.map((w) => w.id));
      return {
        workers,
        certificates: db.certificates.filter((c) => workerIds.has(c.workerId)),
        trainings: db.trainings.filter((t) => workerIds.has(t.workerId)),
      };
    });
  },

  async createWorker(payload: WorkerPayload, actor: ActorContext): Promise<Worker> {
    assertNotReadOnly(actor);
    if (isContractorScopedRole(actor.actorRole) && payload.contractorId !== actor.actorContractorId) {
      throw new ServiceError('承攬商僅可新增所屬公司的施工人員。', 'FORBIDDEN');
    }
    if (!payload.name.trim()) throw new ServiceError('請填寫人員姓名');
    if (!payload.trade.trim()) throw new ServiceError('請填寫工種');

    return runMockRequest((db) => {
      const now = nowIso();
      const id = generateEntityId('WRK');
      const seq = String(db.workers.length + 1).padStart(3, '0');
      const created: Worker = {
        ...payload,
        id,
        shift: payload.shift ?? 'DAY',
        employeeCode: payload.employeeCode?.trim() || `FAB-${seq}`,
        qrToken: `SAFESITE-QR-${id}-FABX1`,
        status: payload.entryStatus,
        createdAt: now,
        createdBy: actor.actorName,
        updatedAt: now,
        updatedBy: actor.actorName,
      };
      db.workers.push(created);

      // Issue a corresponding general AccessCard if entryStatus === 'QUALIFIED'
      if (created.entryStatus === 'QUALIFIED') {
        db.accessCards.push({
          id: generateEntityId('CARD'),
          cardNo: `WC-2026-${seq}`,
          workerId: created.id,
          cardType: 'GENERAL_WORK',
          allowedZoneIds: [created.zoneId],
          validFrom: offsetDateOnly(0),
          validTo: offsetDateOnly(180),
          documentsVerified: true,
          ppeConfirmed: true,
          escortName: null,
          entryRestricted: false,
          restrictionReason: '',
          ruleVersion: 'v2.0',
          status: 'ACTIVE',
          createdAt: now,
          createdBy: actor.actorName,
          updatedAt: now,
          updatedBy: actor.actorName,
        });
      }

      appendAuditLog(
        db,
        actor,
        'WORKER',
        'CREATE',
        'Worker',
        created.id,
        `新增施工人員：${created.name} (${created.employeeCode})`
      );
      return created;
    }, true);
  },

  async updateWorker(
    id: string,
    patch: Partial<WorkerPayload>,
    actor: ActorContext
  ): Promise<Worker> {
    assertNotReadOnly(actor);
    return runMockRequest((db) => {
      const idx = db.workers.findIndex((w) => w.id === id);
      if (idx === -1) throw new ServiceError('找不到指定的施工人員', 'NOT_FOUND');
      const target = db.workers[idx];
      if (isContractorScopedRole(actor.actorRole) && target.contractorId !== actor.actorContractorId) {
        throw new ServiceError('承攬商不得修改其他承攬商所屬人員資料。', 'FORBIDDEN');
      }
      if (
        isContractorScopedRole(actor.actorRole) &&
        patch.contractorId &&
        patch.contractorId !== actor.actorContractorId
      ) {
        throw new ServiceError('承攬商不得變更人員歸屬至其他公司。', 'FORBIDDEN');
      }

      const nextStatus = patch.entryStatus ?? target.entryStatus;
      const updated: Worker = {
        ...target,
        ...patch,
        entryStatus: nextStatus,
        status: nextStatus,
        updatedAt: nowIso(),
        updatedBy: actor.actorName,
      };
      db.workers[idx] = updated;
      appendAuditLog(
        db,
        actor,
        'WORKER',
        'UPDATE',
        'Worker',
        updated.id,
        `更新人員資料：${updated.name}（狀態：${updated.entryStatus}）`
      );
      return updated;
    }, true);
  },

  async toggleAttendance(id: string, action: 'CHECK_IN' | 'CHECK_OUT', actor: ActorContext): Promise<Worker> {
    assertNotReadOnly(actor);
    return runMockRequest((db) => {
      const idx = db.workers.findIndex((w) => w.id === id);
      if (idx === -1) throw new ServiceError('找不到指定的施工人員', 'NOT_FOUND');
      const target = db.workers[idx];
      if (isContractorScopedRole(actor.actorRole) && target.contractorId !== actor.actorContractorId) {
        throw new ServiceError('承攬商僅可操作自身所屬人員之進出模擬。', 'FORBIDDEN');
      }
      if (action === 'CHECK_IN' && target.entryStatus !== 'QUALIFIED') {
        throw new ServiceError(
          `人員 ${target.name} 目前進場資格為「${target.entryStatus}」，不符合進場規定，已阻止進場。`,
          'QUALIFICATION_BLOCKED'
        );
      }

      const now = nowIso();
      const updated: Worker = {
        ...target,
        isOnSite: action === 'CHECK_IN',
        todayCheckInAt: action === 'CHECK_IN' ? now : target.todayCheckInAt,
        todayCheckOutAt: action === 'CHECK_OUT' ? now : null,
        updatedAt: now,
        updatedBy: actor.actorName,
      };
      db.workers[idx] = updated;
      appendAuditLog(
        db,
        actor,
        'WORKER',
        action,
        'Worker',
        updated.id,
        `${action === 'CHECK_IN' ? '模擬進場' : '模擬離場'}：${updated.name}`
      );
      return updated;
    }, true);
  },

  async addCertificate(payload: CertificatePayload, actor: ActorContext): Promise<WorkerCertificate> {
    assertNotReadOnly(actor);
    return runMockRequest((db) => {
      const worker = db.workers.find((w) => w.id === payload.workerId);
      if (!worker) throw new ServiceError('找不到對應人員', 'NOT_FOUND');
      if (isContractorScopedRole(actor.actorRole) && worker.contractorId !== actor.actorContractorId) {
        throw new ServiceError('承攬商不得為其他公司人員新增證照紀錄。', 'FORBIDDEN');
      }
      const now = nowIso();
      const created: WorkerCertificate = {
        ...payload,
        id: generateEntityId('CERT'),
        createdAt: now,
        createdBy: actor.actorName,
        updatedAt: now,
        updatedBy: actor.actorName,
      };
      db.certificates.push(created);
      appendAuditLog(
        db,
        actor,
        'WORKER',
        'ADD_CERTIFICATE',
        'WorkerCertificate',
        created.id,
        `為 ${worker.name} 新增證照：${created.certificateName}`
      );
      return created;
    }, true);
  },

  async addTraining(payload: TrainingPayload, actor: ActorContext): Promise<TrainingRecord> {
    assertNotReadOnly(actor);
    return runMockRequest((db) => {
      const worker = db.workers.find((w) => w.id === payload.workerId);
      if (!worker) throw new ServiceError('找不到對應人員', 'NOT_FOUND');
      if (isContractorScopedRole(actor.actorRole) && worker.contractorId !== actor.actorContractorId) {
        throw new ServiceError('承攬商不得為其他公司人員新增訓練紀錄。', 'FORBIDDEN');
      }
      const now = nowIso();
      const created: TrainingRecord = {
        ...payload,
        id: generateEntityId('TRN'),
        createdAt: now,
        createdBy: actor.actorName,
        updatedAt: now,
        updatedBy: actor.actorName,
      };
      db.trainings.push(created);
      appendAuditLog(
        db,
        actor,
        'WORKER',
        'ADD_TRAINING',
        'TrainingRecord',
        created.id,
        `為 ${worker.name} 新增訓練紀錄：${created.courseName}`
      );
      return created;
    }, true);
  },

  async validateWorkersForWorkTypes(
    workerIds: string[],
    workTypes: PermitWorkType[]
  ): Promise<Record<string, WorkerQualificationCheck>> {
    return runMockRequest((db) => {
      const result: Record<string, WorkerQualificationCheck> = {};
      for (const wid of workerIds) {
        const worker = db.workers.find((w) => w.id === wid);
        if (!worker) {
          result[wid] = { eligible: false, reasons: ['找不到此人員資料'], warnings: [] };
          continue;
        }
        result[wid] = checkWorkerPermitEligibility(
          worker,
          workTypes,
          db.certificates,
          db.trainings,
          db.qualificationRules
        );
      }
      return result;
    });
  },
};

import type { AuditLog, Role, SafeSiteDatabase } from '@/types';
import { storageRepository } from '@/repositories/storageRepository';
import { nowIso } from '@/utils/date';

export interface ActorContext {
  actorName: string;
  actorRole: Role;
  actorContractorId?: string;
}

export class ServiceError extends Error {
  code: string;
  constructor(message: string, code = 'VALIDATION_ERROR') {
    super(message);
    this.name = 'ServiceError';
    this.code = code;
  }
}

export function isReadOnlyRole(role: Role): boolean {
  return role === 'MANAGER' || role === 'TIER3_OWNER_MANAGER';
}

export function isContractorScopedRole(role: Role): boolean {
  return role === 'CONTRACTOR' || role === 'TIER1_CONTRACTOR_MANAGER';
}

export function isSafetyApproverRole(role: Role): boolean {
  return role === 'ADMIN' || role === 'EHS_OFFICER' || role === 'TIER2_SAFETY_MANAGER';
}

export async function runMockRequest<T>(handler: (db: SafeSiteDatabase) => T, mutate = false): Promise<T> {
  await Promise.resolve();
  const db = storageRepository.readDatabase();
  const result = handler(db);
  if (mutate) {
    storageRepository.writeDatabase(db);
  }
  return result;
}

export function generateEntityId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${prefix}-${Date.now().toString().slice(-6)}-${rand}`;
}

export function appendAuditLog(
  db: SafeSiteDatabase,
  actor: ActorContext,
  module: string,
  action: string,
  entityType: string,
  entityId: string,
  summary: string
): AuditLog {
  const log: AuditLog = {
    id: generateEntityId('LOG'),
    timestamp: nowIso(),
    actorName: actor.actorName,
    actorRole: actor.actorRole,
    module,
    action,
    entityType,
    entityId,
    summary,
  };
  db.auditLogs.unshift(log);
  if (db.auditLogs.length > 300) {
    db.auditLogs.length = 300;
  }
  return log;
}

export function assertNotReadOnly(actor: ActorContext): void {
  if (isReadOnlyRole(actor.actorRole)) {
    throw new ServiceError('業主／管理階層角色為唯讀模式，無法執行此變更操作。', 'FORBIDDEN');
  }
}

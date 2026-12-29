import type { Role, SafeSiteDatabase } from '@/types';
import type { PersistedAuthSession, RegionCode } from '@/types/auth';
import { createSeedDatabase, SEED_SCHEMA_VERSION } from '@/mock/seedData';
import { createSeedDatabaseForRegion } from '@/mock/regionalSeedFactory';
import { buildDay2SeedCollections } from '@/mock/day2SeedFactory';
import { DEFAULT_CHECKLIST_TEMPLATES, DEFAULT_QUALIFICATION_RULES } from '@/constants/safety';
import { mediaRepository } from './mediaRepository';

const STORAGE_KEY = 'safesite_db_v1';
const SESSION_KEY = 'safesite_session_v1';
const AUTH_SESSION_KEY = 'safesite_auth_session_v1';

let activeRegionCode: RegionCode = 'NORTH';

function getDatabaseKey(regionId: RegionCode): string {
  return regionId === 'NORTH' ? STORAGE_KEY : `safesite_db_v2_${regionId}`;
}

export interface SessionState {
  activeRole: Role;
  activeSiteId: string;
  activeZoneId: string; // 'ALL' or specific zone id
  activeContractorId: string;
  activeRegionId?: RegionCode;
}

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * Schema Migration (v1 -> v2)
 * 完整保留既有 LocalStorage 業務資料（承攬商、人員、PTW、巡檢、缺失、稽核日誌），
 * 僅針對 Day 2 新增集合與擴充規則進行無損升級，絕不遺失既有操作紀錄。
 */
function migrateV1ToV2(v1: Partial<SafeSiteDatabase>): SafeSiteDatabase {
  const workers = v1.workers ?? [];
  const certificates = v1.certificates ?? [];
  const siteId = v1.sites?.[0]?.id ?? 'SITE-FAB-X1';
  const day2 = buildDay2SeedCollections(siteId, workers, certificates);

  // Merge new Day 2 qualification rules while preserving user-modified v1 rules
  const existingRuleIds = new Set((v1.qualificationRules ?? []).map((r) => r.id));
  const mergedRules = [
    ...(v1.qualificationRules ?? []).map((oldRule) => {
      const enriched = DEFAULT_QUALIFICATION_RULES.find((d) => d.id === oldRule.id);
      return enriched ? { ...enriched, ...oldRule, workType: enriched.workType, workRoleId: enriched.workRoleId, requiredCertificateCodes: enriched.requiredCertificateCodes, requiredCourseIds: enriched.requiredCourseIds, requiresSkillCertification: enriched.requiresSkillCertification, ruleVersion: enriched.ruleVersion } : oldRule;
    }),
    ...DEFAULT_QUALIFICATION_RULES.filter((d) => !existingRuleIds.has(d.id)),
  ];

  // Merge new Day 2 checklist templates for the 4 new work types
  const existingTplIds = new Set((v1.checklistTemplates ?? []).map((t) => t.id));
  const mergedTemplates = [
    ...(v1.checklistTemplates ?? []),
    ...DEFAULT_CHECKLIST_TEMPLATES.filter((t) => !existingTplIds.has(t.id)),
  ];

  const baseSeed = createSeedDatabase();
  return {
    ...baseSeed,
    ...v1,
    schemaVersion: SEED_SCHEMA_VERSION,
    certificates: day2.enrichedCerts,
    qualificationRules: mergedRules,
    checklistTemplates: mergedTemplates,
    workTypes: v1.workTypes ?? day2.workTypes,
    workRoles: v1.workRoles ?? day2.workRoles,
    trainingCourses: v1.trainingCourses ?? day2.trainingCourses,
    trainingEnrollments: v1.trainingEnrollments ?? day2.trainingEnrollments,
    trainingAttendances: v1.trainingAttendances ?? day2.trainingAttendances,
    trainingAssessments: v1.trainingAssessments ?? day2.trainingAssessments,
    skillCertifications: v1.skillCertifications ?? day2.skillCertifications,
    staffingRatioRules: v1.staffingRatioRules ?? day2.staffingRatioRules,
    safetyStaffAssignments: v1.safetyStaffAssignments ?? day2.safetyStaffAssignments,
    accessRules: v1.accessRules ?? day2.accessRules,
    accessCards: v1.accessCards ?? day2.accessCards,
    accessCardApplications: v1.accessCardApplications ?? day2.accessCardApplications,
    dailyWorkPlans: v1.dailyWorkPlans ?? day2.dailyWorkPlans,
    nightWorkApplications: v1.nightWorkApplications ?? day2.nightWorkApplications,
    informationProtectionRules: v1.informationProtectionRules ?? day2.informationProtectionRules,
    attachmentAuthorizations: v1.attachmentAuthorizations ?? day2.attachmentAuthorizations,
    violationRecords: v1.violationRecords ?? day2.violationRecords,
  };
}

export const storageRepository = {
  setActiveRegionContext(regionId: RegionCode): void {
    activeRegionCode = regionId;
  },

  getActiveRegionContext(): RegionCode {
    return activeRegionCode;
  },

  readDatabase(): SafeSiteDatabase {
    const key = getDatabaseKey(activeRegionCode);
    const raw = localStorage.getItem(key);
    if (!raw) {
      const seed = createSeedDatabaseForRegion(activeRegionCode);
      this.writeDatabase(seed);
      return deepClone(seed);
    }
    try {
      const parsed = JSON.parse(raw) as Partial<SafeSiteDatabase>;
      if (!parsed || typeof parsed.schemaVersion !== 'number') {
        const seed = createSeedDatabaseForRegion(activeRegionCode);
        this.writeDatabase(seed);
        return deepClone(seed);
      }
      if (parsed.schemaVersion === 1 && activeRegionCode === 'NORTH') {
        const migrated = migrateV1ToV2(parsed);
        this.writeDatabase(migrated);
        return deepClone(migrated);
      }
      if (parsed.schemaVersion !== SEED_SCHEMA_VERSION) {
        const seed = createSeedDatabaseForRegion(activeRegionCode);
        this.writeDatabase(seed);
        return deepClone(seed);
      }
      return deepClone(parsed as SafeSiteDatabase);
    } catch {
      const seed = createSeedDatabaseForRegion(activeRegionCode);
      this.writeDatabase(seed);
      return deepClone(seed);
    }
  },

  writeDatabase(db: SafeSiteDatabase): void {
    localStorage.setItem(getDatabaseKey(activeRegionCode), JSON.stringify(db));
  },

  async resetDatabase(): Promise<SafeSiteDatabase> {
    await mediaRepository.clearAll();
    const seed = createSeedDatabaseForRegion(activeRegionCode);
    this.writeDatabase(seed);
    return deepClone(seed);
  },

  readSession(): SessionState | null {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as SessionState;
    } catch {
      return null;
    }
  },

  writeSession(session: SessionState): void {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  },

  readAuthSession(): PersistedAuthSession | null {
    const raw = localStorage.getItem(AUTH_SESSION_KEY);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as PersistedAuthSession;
      if (parsed?.token && parsed?.user?.id && parsed?.activeRegion?.id) {
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  },

  writeAuthSession(session: PersistedAuthSession): void {
    localStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
  },

  clearAuthSession(): void {
    localStorage.removeItem(AUTH_SESSION_KEY);
  },
};

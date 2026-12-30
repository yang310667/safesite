import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import type { Role, User } from '@/types';
import {
  REGION_FALLBACK_LIST,
  type AuthUserProfile,
  type PersistedAuthSession,
  type RegionCode,
  type RegionInfo,
  type SystemRoleCode,
} from '@/types/auth';
import { DEMO_USERS } from '@/constants/safety';
import { storageRepository } from '@/repositories/storageRepository';
import { authApiService } from '@/services/authApiService';
import {
  isContractorScopedRole,
  isReadOnlyRole,
  isSafetyApproverRole,
  type ActorContext,
} from '@/services/mockApiBase';

function mapSystemRoleToSafetyTier(roleCode: SystemRoleCode): Role {
  if (roleCode === 'SUPER_ADMIN') return 'ADMIN';
  if (roleCode === 'REGION_ADMIN' || roleCode === 'SAFETY_OFFICER') return 'TIER2_SAFETY_MANAGER';
  if (roleCode === 'CONTRACTOR') return 'TIER1_CONTRACTOR_MANAGER';
  return 'TIER3_OWNER_MANAGER';
}

export const useAuthStore = defineStore('auth', () => {
  const saved = storageRepository.readSession();
  const initialAuth = storageRepository.readAuthSession();

  if (initialAuth?.activeRegion?.id) {
    storageRepository.setActiveRegionContext(initialAuth.activeRegion.id);
  }

  const authSession = ref<PersistedAuthSession | null>(initialAuth);
  const sessionChecked = ref(false);

  const activeRole = ref<Role>(
    initialAuth?.user?.roleCode
      ? mapSystemRoleToSafetyTier(initialAuth.user.roleCode)
      : saved?.activeRole ?? 'TIER2_SAFETY_MANAGER'
  );
  const activeSiteId = ref<string>(
    initialAuth?.activeRegion?.siteId ?? saved?.activeSiteId ?? 'SITE-FAB-X1'
  );
  const activeZoneId = ref<string>(saved?.activeZoneId ?? 'ALL');
  const activeContractorId = ref<string>(
    initialAuth?.user?.contractorId ?? saved?.activeContractorId ?? 'CTR-001'
  );

  const isAuthenticated = computed<boolean>(() => {
    if (!authSession.value?.token) return false;
    const exp = new Date(authSession.value.expiresAt).getTime();
    return Number.isFinite(exp) && exp > Date.now();
  });

  const authToken = computed<string>(() => authSession.value?.token ?? '');
  const authUser = computed<AuthUserProfile | null>(() => authSession.value?.user ?? null);
  const systemRole = computed<SystemRoleCode | null>(
    () => authSession.value?.user?.roleCode ?? null
  );
  const isDemoSession = computed<boolean>(() => Boolean(authSession.value?.user?.isDemo));
  const activeRegion = computed<RegionInfo>(
    () => authSession.value?.activeRegion ?? REGION_FALLBACK_LIST[0]
  );
  const authorizedRegions = computed<RegionInfo[]>(
    () => authSession.value?.authorizedRegions ?? [REGION_FALLBACK_LIST[0]]
  );

  // Strict RBAC flags (NEVER granted to Demo accounts!)
  const permissions = computed<string[]>(() => authSession.value?.permissions ?? []);
  function hasPermission(code: string): boolean {
    return permissions.value.includes(code);
  }
  const isSuperAdmin = computed(
    () => !isDemoSession.value && systemRole.value === 'SUPER_ADMIN'
  );
  const canManageAccounts = computed(
    () =>
      !isDemoSession.value &&
      (systemRole.value === 'SUPER_ADMIN' || systemRole.value === 'REGION_ADMIN')
  );
  const canViewAuditLogs = computed(
    () =>
      !isDemoSession.value &&
      (systemRole.value === 'SUPER_ADMIN' ||
        systemRole.value === 'REGION_ADMIN' ||
        hasPermission('SYSTEM_VIEW_AUDIT'))
  );
  const isGeneralUser = computed(() => systemRole.value === 'GENERAL_USER');
  const canSwitchDemoRole = computed(() => isDemoSession.value || !authSession.value);

  const currentUser = computed<User>(() => {
    if (authSession.value?.user) {
      const u = authSession.value.user;
      return {
        id: u.id,
        username: u.username,
        displayName: u.displayName,
        role: activeRole.value,
        title: u.roleName,
        department: u.companyName || u.primaryRegionName,
        email: `${u.username}@safesite.demo`,
        phone: '0800-000-000',
        contractorId: u.contractorId ?? (isContractorScopedRole(activeRole.value) ? activeContractorId.value : undefined),
      };
    }
    const base = DEMO_USERS[activeRole.value] ?? DEMO_USERS.TIER2_SAFETY_MANAGER;
    if (isContractorScopedRole(activeRole.value)) {
      return {
        ...base,
        contractorId: activeContractorId.value,
      };
    }
    return base;
  });

  const actorContext = computed<ActorContext>(() => ({
    actorName: currentUser.value.displayName,
    actorRole: activeRole.value,
    actorContractorId: isContractorScopedRole(activeRole.value)
      ? activeContractorId.value
      : undefined,
  }));

  const isReadOnly = computed(() => isReadOnlyRole(activeRole.value));
  const isAdmin = computed(() => activeRole.value === 'ADMIN');
  const isEhs = computed(
    () => activeRole.value === 'EHS_OFFICER' || activeRole.value === 'TIER2_SAFETY_MANAGER'
  );
  const isContractor = computed(() => isContractorScopedRole(activeRole.value));

  const canManageContractors = computed(() => isSafetyApproverRole(activeRole.value));
  const canManageWorkers = computed(() => !isReadOnly.value);
  const canCreatePermit = computed(() => !isReadOnly.value);
  const canApprovePermit = computed(() => isSafetyApproverRole(activeRole.value));
  const canCreateInspectionOrDefect = computed(() => isSafetyApproverRole(activeRole.value));
  const canReviewDefect = computed(() => isSafetyApproverRole(activeRole.value));
  const canSubmitDefectFix = computed(
    () => activeRole.value === 'ADMIN' || isContractorScopedRole(activeRole.value)
  );
  const canManageTrainingCourses = computed(() => isSafetyApproverRole(activeRole.value));
  const canEnrollTraining = computed(() => !isReadOnly.value);
  const canManageStaffingRules = computed(() => isSafetyApproverRole(activeRole.value));
  const canAssignSafetyStaff = computed(() => !isReadOnly.value);
  const canManageSettings = computed(() => isSafetyApproverRole(activeRole.value));

  function persist() {
    storageRepository.writeSession({
      activeRole: activeRole.value,
      activeSiteId: activeSiteId.value,
      activeZoneId: activeZoneId.value,
      activeContractorId: activeContractorId.value,
      activeRegionId: activeRegion.value.id,
    });
  }

  function applyAuthSession(session: PersistedAuthSession) {
    authSession.value = session;
    sessionChecked.value = true;
    storageRepository.writeAuthSession(session);
    storageRepository.setActiveRegionContext(session.activeRegion.id);
    activeRole.value = mapSystemRoleToSafetyTier(session.user.roleCode);
    activeSiteId.value = session.activeRegion.siteId;
    activeZoneId.value = 'ALL';
    if (session.user.contractorId) {
      activeContractorId.value = session.user.contractorId;
    } else if (session.activeRegion.id === 'CENTRAL') {
      activeContractorId.value = 'CTR-C01';
    } else if (session.activeRegion.id === 'SOUTH') {
      activeContractorId.value = 'CTR-S01';
    } else {
      activeContractorId.value = 'CTR-001';
    }
    persist();
  }

  async function loginWithCredentials(input: {
    username: string;
    password: string;
    regionId?: RegionCode;
  }): Promise<PersistedAuthSession> {
    const session = await authApiService.login(input);
    applyAuthSession(session);
    return session;
  }

  async function restoreAndVerifySession(): Promise<boolean> {
    const existing = authSession.value ?? storageRepository.readAuthSession();
    if (!existing?.token) {
      sessionChecked.value = true;
      return false;
    }
    const expMs = new Date(existing.expiresAt).getTime();
    if (!Number.isFinite(expMs) || expMs <= Date.now()) {
      clearLocalAuth();
      sessionChecked.value = true;
      return false;
    }
    try {
      const me = await authApiService.getMe(existing.token);
      const refreshed: PersistedAuthSession = {
        token: existing.token,
        expiresAt: me.expiresAt,
        user: me.user,
        authorizedRegions: me.authorizedRegions,
        activeRegion: me.activeRegion,
        permissions: me.permissions,
      };
      // Preserve locally selected region if user has multi-region authorization
      if (
        existing.activeRegion &&
        me.authorizedRegions.some((r) => r.id === existing.activeRegion.id)
      ) {
        refreshed.activeRegion = existing.activeRegion;
      }
      applyAuthSession(refreshed);
      return true;
    } catch {
      clearLocalAuth();
      sessionChecked.value = true;
      return false;
    }
  }

  function clearLocalAuth() {
    authSession.value = null;
    storageRepository.clearAuthSession();
    storageRepository.setActiveRegionContext('NORTH');
  }

  async function logout() {
    const token = authSession.value?.token;
    clearLocalAuth();
    sessionChecked.value = true;
    if (token) {
      await authApiService.logout(token);
    }
  }

  function switchRegion(regionId: RegionCode): boolean {
    if (!authSession.value) return false;
    const found = authSession.value.authorizedRegions.find((r) => r.id === regionId);
    if (!found) return false;
    const updated: PersistedAuthSession = {
      ...authSession.value,
      activeRegion: found,
    };
    applyAuthSession(updated);
    return true;
  }

  function setRole(role: Role) {
    // Only allow Demo perspective switching inside Demo sessions (or standalone unit tests).
    // NEVER alters formal backend systemRole!
    if (authSession.value && !authSession.value.user.isDemo) {
      return;
    }
    activeRole.value = role;
    persist();
  }

  function setSite(siteId: string) {
    activeSiteId.value = siteId;
    activeZoneId.value = 'ALL';
    persist();
  }

  function setZone(zoneId: string) {
    activeZoneId.value = zoneId;
    persist();
  }

  function setContractorScope(contractorId: string) {
    // Formal CONTRACTOR accounts are strictly locked to their backend contractorId
    if (authSession.value && !authSession.value.user.isDemo && authSession.value.user.contractorId) {
      return;
    }
    activeContractorId.value = contractorId;
    persist();
  }

  return {
    authSession,
    sessionChecked,
    isAuthenticated,
    authToken,
    authUser,
    systemRole,
    isDemoSession,
    isSuperAdmin,
    canManageAccounts,
    canViewAuditLogs,
    isGeneralUser,
    permissions,
    hasPermission,
    canSwitchDemoRole,
    activeRegion,
    authorizedRegions,
    activeRole,
    activeSiteId,
    activeZoneId,
    activeContractorId,
    currentUser,
    actorContext,
    isReadOnly,
    isAdmin,
    isEhs,
    isContractor,
    canManageContractors,
    canManageWorkers,
    canCreatePermit,
    canApprovePermit,
    canCreateInspectionOrDefect,
    canReviewDefect,
    canSubmitDefectFix,
    canManageTrainingCourses,
    canEnrollTraining,
    canManageStaffingRules,
    canAssignSafetyStaff,
    canManageSettings,
    loginWithCredentials,
    restoreAndVerifySession,
    logout,
    switchRegion,
    setRole,
    setSite,
    setZone,
    setContractorScope,
  };
});

import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import type { Role, User } from '@/types';
import { DEMO_USERS } from '@/constants/safety';
import { storageRepository } from '@/repositories/storageRepository';
import {
  isContractorScopedRole,
  isReadOnlyRole,
  isSafetyApproverRole,
  type ActorContext,
} from '@/services/mockApiBase';

export const useAuthStore = defineStore('auth', () => {
  const saved = storageRepository.readSession();

  const activeRole = ref<Role>(saved?.activeRole ?? 'TIER2_SAFETY_MANAGER');
  const activeSiteId = ref<string>(saved?.activeSiteId ?? 'SITE-FAB-X1');
  const activeZoneId = ref<string>(saved?.activeZoneId ?? 'ALL');
  const activeContractorId = ref<string>(saved?.activeContractorId ?? 'CTR-001');

  const currentUser = computed<User>(() => {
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
    });
  }

  function setRole(role: Role) {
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
    activeContractorId.value = contractorId;
    persist();
  }

  return {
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
    setRole,
    setSite,
    setZone,
    setContractorScope,
  };
});

import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import type { Role, User } from '@/types';
import { DEMO_USERS } from '@/constants/safety';
import { storageRepository } from '@/repositories/storageRepository';
import type { ActorContext } from '@/services/mockApiBase';

export const useAuthStore = defineStore('auth', () => {
  const saved = storageRepository.readSession();

  const activeRole = ref<Role>(saved?.activeRole ?? 'EHS_OFFICER');
  const activeSiteId = ref<string>(saved?.activeSiteId ?? 'SITE-FAB-X1');
  const activeZoneId = ref<string>(saved?.activeZoneId ?? 'ALL');
  const activeContractorId = ref<string>(saved?.activeContractorId ?? 'CTR-001');

  const currentUser = computed<User>(() => {
    const base = DEMO_USERS[activeRole.value];
    if (activeRole.value === 'CONTRACTOR') {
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
    actorContractorId: activeRole.value === 'CONTRACTOR' ? activeContractorId.value : undefined,
  }));

  const isReadOnly = computed(() => activeRole.value === 'MANAGER');
  const isAdmin = computed(() => activeRole.value === 'ADMIN');
  const isEhs = computed(() => activeRole.value === 'EHS_OFFICER');
  const isContractor = computed(() => activeRole.value === 'CONTRACTOR');

  const canManageContractors = computed(
    () => activeRole.value === 'ADMIN' || activeRole.value === 'EHS_OFFICER'
  );
  const canManageWorkers = computed(() => activeRole.value !== 'MANAGER');
  const canCreatePermit = computed(() => activeRole.value !== 'MANAGER');
  const canApprovePermit = computed(
    () => activeRole.value === 'ADMIN' || activeRole.value === 'EHS_OFFICER'
  );
  const canCreateInspectionOrDefect = computed(
    () => activeRole.value === 'ADMIN' || activeRole.value === 'EHS_OFFICER'
  );
  const canReviewDefect = computed(
    () => activeRole.value === 'ADMIN' || activeRole.value === 'EHS_OFFICER'
  );
  const canSubmitDefectFix = computed(
    () =>
      activeRole.value === 'ADMIN' ||
      activeRole.value === 'CONTRACTOR'
  );
  const canManageSettings = computed(
    () => activeRole.value === 'ADMIN' || activeRole.value === 'EHS_OFFICER'
  );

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
    canManageSettings,
    setRole,
    setSite,
    setZone,
    setContractorScope,
  };
});

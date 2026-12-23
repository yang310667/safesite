import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import type {
  AuditLog,
  ChecklistTemplateItem,
  ConstructionSite,
  Contractor,
  CoordinationMeeting,
  HazardNotification,
  QualificationRule,
  SafeSiteDatabase,
  SafetyAlert,
  SafetyDefect,
  SafetyIncident,
  SafetyInspection,
  SensorDevice,
  ToolboxMeeting,
  TrainingRecord,
  Worker,
  WorkerCertificate,
  WorkPermit,
  WorkZone,
} from '@/types';
import { contractorService, type ContractorPayload } from '@/services/contractorService';
import {
  workerService,
  type CertificatePayload,
  type TrainingPayload,
  type WorkerPayload,
} from '@/services/workerService';
import { permitService, type CreatePermitInput } from '@/services/permitService';
import {
  inspectionDefectService,
  type CreateDefectInput,
  type CreateInspectionInput,
} from '@/services/inspectionDefectService';
import { systemService } from '@/services/settingsService';
import type { PermitAction } from '@/utils/permitStateMachine';
import { useAuthStore } from './authStore';

export const usePlatformStore = defineStore('platform', () => {
  const auth = useAuthStore();

  const loading = ref(false);
  const initialized = ref(false);
  const errorMessage = ref<string | null>(null);

  const sites = ref<ConstructionSite[]>([]);
  const zones = ref<WorkZone[]>([]);
  const contractors = ref<Contractor[]>([]);
  const workers = ref<Worker[]>([]);
  const certificates = ref<WorkerCertificate[]>([]);
  const trainings = ref<TrainingRecord[]>([]);
  const qualificationRules = ref<QualificationRule[]>([]);
  const checklistTemplates = ref<ChecklistTemplateItem[]>([]);
  const hazardNotifications = ref<HazardNotification[]>([]);
  const toolboxMeetings = ref<ToolboxMeeting[]>([]);
  const coordinationMeetings = ref<CoordinationMeeting[]>([]);
  const permits = ref<WorkPermit[]>([]);
  const inspections = ref<SafetyInspection[]>([]);
  const defects = ref<SafetyDefect[]>([]);
  const alerts = ref<SafetyAlert[]>([]);
  const sensors = ref<SensorDevice[]>([]);
  const incidents = ref<SafetyIncident[]>([]);
  const auditLogs = ref<AuditLog[]>([]);

  function applySnapshot(db: SafeSiteDatabase) {
    sites.value = db.sites;
    zones.value = db.zones;
    contractors.value = db.contractors;
    workers.value = db.workers;
    certificates.value = db.certificates;
    trainings.value = db.trainings;
    qualificationRules.value = db.qualificationRules;
    checklistTemplates.value = db.checklistTemplates;
    hazardNotifications.value = db.hazardNotifications;
    toolboxMeetings.value = db.toolboxMeetings;
    coordinationMeetings.value = db.coordinationMeetings;
    permits.value = db.permits;
    inspections.value = db.inspections;
    defects.value = db.defects;
    alerts.value = db.alerts;
    sensors.value = db.sensors;
    incidents.value = db.incidents;
    auditLogs.value = db.auditLogs;
  }

  async function hydrate() {
    loading.value = true;
    errorMessage.value = null;
    try {
      const db = await systemService.getSnapshot();
      applySnapshot(db);
      initialized.value = true;
    } catch (err) {
      errorMessage.value = err instanceof Error ? err.message : '無法載入系統資料';
    } finally {
      loading.value = false;
    }
  }

  // Role & Zone scoped getters
  const scopedContractors = computed(() => {
    let list = contractors.value;
    if (auth.isContractor) {
      list = list.filter((c) => c.id === auth.activeContractorId);
    }
    if (auth.activeZoneId !== 'ALL') {
      list = list.filter((c) => c.zoneIds.includes(auth.activeZoneId));
    }
    return list;
  });

  const scopedWorkers = computed(() => {
    let list = workers.value;
    if (auth.isContractor) {
      list = list.filter((w) => w.contractorId === auth.activeContractorId);
    }
    if (auth.activeZoneId !== 'ALL') {
      list = list.filter((w) => w.zoneId === auth.activeZoneId);
    }
    return list;
  });

  const scopedPermits = computed(() => {
    let list = permits.value;
    if (auth.isContractor) {
      list = list.filter((p) => p.contractorId === auth.activeContractorId);
    }
    if (auth.activeZoneId !== 'ALL') {
      list = list.filter((p) => p.zoneId === auth.activeZoneId);
    }
    return list;
  });

  const scopedInspections = computed(() => {
    let list = inspections.value;
    if (auth.isContractor) {
      list = list.filter((i) => i.contractorId === auth.activeContractorId);
    }
    if (auth.activeZoneId !== 'ALL') {
      list = list.filter((i) => i.zoneId === auth.activeZoneId);
    }
    return list;
  });

  const scopedDefects = computed(() => {
    let list = defects.value;
    if (auth.isContractor) {
      list = list.filter((d) => d.contractorId === auth.activeContractorId);
    }
    if (auth.activeZoneId !== 'ALL') {
      list = list.filter((d) => d.zoneId === auth.activeZoneId);
    }
    return list;
  });

  const scopedAlerts = computed(() => {
    let list = alerts.value;
    if (auth.activeZoneId !== 'ALL') {
      list = list.filter((a) => a.zoneId === auth.activeZoneId);
    }
    return list;
  });

  const scopedIncidents = computed(() => {
    let list = incidents.value;
    if (auth.isContractor) {
      list = list.filter((inc) => inc.contractorId === auth.activeContractorId);
    }
    if (auth.activeZoneId !== 'ALL') {
      list = list.filter((inc) => inc.zoneId === auth.activeZoneId);
    }
    return list;
  });

  // Lookup helpers
  function getContractorName(id: string | null | undefined): string {
    if (!id) return '—';
    return contractors.value.find((c) => c.id === id)?.companyName ?? id;
  }

  function getZoneName(id: string | null | undefined): string {
    if (!id) return '—';
    return zones.value.find((z) => z.id === id)?.name ?? id;
  }

  function getZoneCode(id: string | null | undefined): string {
    if (!id) return '—';
    return zones.value.find((z) => z.id === id)?.code ?? id;
  }

  function getWorkerById(id: string): Worker | undefined {
    return workers.value.find((w) => w.id === id);
  }

  // Domain actions delegating to async Services and syncing snapshot
  async function createContractor(payload: ContractorPayload) {
    const created = await contractorService.create(payload, auth.actorContext);
    await hydrate();
    return created;
  }

  async function updateContractor(id: string, patch: Partial<ContractorPayload>) {
    const updated = await contractorService.update(id, patch, auth.actorContext);
    await hydrate();
    return updated;
  }

  async function createWorker(payload: WorkerPayload) {
    const created = await workerService.createWorker(payload, auth.actorContext);
    await hydrate();
    return created;
  }

  async function updateWorker(id: string, patch: Partial<WorkerPayload>) {
    const updated = await workerService.updateWorker(id, patch, auth.actorContext);
    await hydrate();
    return updated;
  }

  async function toggleWorkerAttendance(id: string, action: 'CHECK_IN' | 'CHECK_OUT') {
    const updated = await workerService.toggleAttendance(id, action, auth.actorContext);
    await hydrate();
    return updated;
  }

  async function addWorkerCertificate(payload: CertificatePayload) {
    const created = await workerService.addCertificate(payload, auth.actorContext);
    await hydrate();
    return created;
  }

  async function addWorkerTraining(payload: TrainingPayload) {
    const created = await workerService.addTraining(payload, auth.actorContext);
    await hydrate();
    return created;
  }

  async function createPermit(input: CreatePermitInput) {
    const created = await permitService.create(input, auth.actorContext);
    await hydrate();
    return created;
  }

  async function updatePermitDraft(id: string, patch: Partial<CreatePermitInput>) {
    const updated = await permitService.updateDraft(id, patch, auth.actorContext);
    await hydrate();
    return updated;
  }

  async function transitionPermit(id: string, action: PermitAction, comment: string) {
    const updated = await permitService.transition(id, action, comment, auth.actorContext);
    await hydrate();
    return updated;
  }

  async function createInspection(input: CreateInspectionInput) {
    const created = await inspectionDefectService.createInspection(input, auth.actorContext);
    await hydrate();
    return created;
  }

  async function convertInspectionItemToDefect(
    inspectionId: string,
    itemId: string,
    override: Parameters<typeof inspectionDefectService.convertInspectionItemToDefect>[2]
  ) {
    const created = await inspectionDefectService.convertInspectionItemToDefect(
      inspectionId,
      itemId,
      override,
      auth.actorContext
    );
    await hydrate();
    return created;
  }

  async function createDefect(input: CreateDefectInput) {
    const created = await inspectionDefectService.createDefect(input, auth.actorContext);
    await hydrate();
    return created;
  }

  async function assignDefect(
    id: string,
    payload: Parameters<typeof inspectionDefectService.assignDefect>[1]
  ) {
    const updated = await inspectionDefectService.assignDefect(id, payload, auth.actorContext);
    await hydrate();
    return updated;
  }

  async function startDefectImprovement(id: string, comment: string) {
    const updated = await inspectionDefectService.startImprovement(id, comment, auth.actorContext);
    await hydrate();
    return updated;
  }

  async function submitDefectImprovement(
    id: string,
    payload: { improvementDescription: string; afterPhotoIds: string[] }
  ) {
    const updated = await inspectionDefectService.submitImprovement(
      id,
      payload,
      auth.actorContext
    );
    await hydrate();
    return updated;
  }

  async function reviewDefect(id: string, decision: 'APPROVE' | 'REJECT', comment: string) {
    const updated = await inspectionDefectService.reviewDefect(
      id,
      decision,
      comment,
      auth.actorContext
    );
    await hydrate();
    return updated;
  }

  async function addChecklistTemplate(item: Omit<ChecklistTemplateItem, 'id'>) {
    const created = await systemService.addChecklistTemplate(item, auth.actorContext);
    await hydrate();
    return created;
  }

  async function deleteChecklistTemplate(id: string) {
    await systemService.deleteChecklistTemplate(id, auth.actorContext);
    await hydrate();
  }

  async function updateQualificationRule(
    id: string,
    patch: Partial<Pick<QualificationRule, 'requiresExpiry' | 'defaultValidDays' | 'expiringAlertDays'>>
  ) {
    const updated = await systemService.updateQualificationRule(id, patch, auth.actorContext);
    await hydrate();
    return updated;
  }

  async function resetDemoData() {
    const fresh = await systemService.resetDemoData(auth.actorContext);
    applySnapshot(fresh);
  }

  return {
    loading,
    initialized,
    errorMessage,
    sites,
    zones,
    contractors,
    workers,
    certificates,
    trainings,
    qualificationRules,
    checklistTemplates,
    hazardNotifications,
    toolboxMeetings,
    coordinationMeetings,
    permits,
    inspections,
    defects,
    alerts,
    sensors,
    incidents,
    auditLogs,
    scopedContractors,
    scopedWorkers,
    scopedPermits,
    scopedInspections,
    scopedDefects,
    scopedAlerts,
    scopedIncidents,
    hydrate,
    getContractorName,
    getZoneName,
    getZoneCode,
    getWorkerById,
    createContractor,
    updateContractor,
    createWorker,
    updateWorker,
    toggleWorkerAttendance,
    addWorkerCertificate,
    addWorkerTraining,
    createPermit,
    updatePermitDraft,
    transitionPermit,
    createInspection,
    convertInspectionItemToDefect,
    createDefect,
    assignDefect,
    startDefectImprovement,
    submitDefectImprovement,
    reviewDefect,
    addChecklistTemplate,
    deleteChecklistTemplate,
    updateQualificationRule,
    resetDemoData,
  };
});

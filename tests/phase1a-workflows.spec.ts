import { beforeEach, describe, expect, it } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { storageRepository } from '@/repositories/storageRepository';
import { mediaRepository } from '@/repositories/mediaRepository';
import { contractorService } from '@/services/contractorService';
import { workerService } from '@/services/workerService';
import { permitService } from '@/services/permitService';
import { inspectionDefectService } from '@/services/inspectionDefectService';
import { isDefectOverdue } from '@/utils/defectStateMachine';
import { DEFAULT_CHECKLIST_TEMPLATES } from '@/constants/safety';
import { offsetDateOnly, offsetDaysIso } from '@/utils/date';
import { useAuthStore } from '@/stores/authStore';
import { usePlatformStore } from '@/stores/platformStore';
import { useDashboardMetrics } from '@/composables/useDashboardMetrics';
import type { ActorContext } from '@/services/mockApiBase';

const contractorActor: ActorContext = {
  actorName: '王建國',
  actorRole: 'CONTRACTOR',
  actorContractorId: 'CTR-001',
};

const ehsActor: ActorContext = {
  actorName: '林雅婷',
  actorRole: 'EHS_OFFICER',
};

const managerActor: ActorContext = {
  actorName: '張明德',
  actorRole: 'MANAGER',
};

describe('SafeSite Phase 1A Core Business Flows', () => {
  beforeEach(async () => {
    localStorage.clear();
    await storageRepository.resetDatabase();
    setActivePinia(createPinia());
  });

  it('Scenario A: Complete High-Risk Work Permit (PTW) workflow & Dashboard sync', async () => {
    const hotWorkChecklists = DEFAULT_CHECKLIST_TEMPLATES.filter((t) => t.workType === 'HOT_WORK').map(
      (t, idx) => ({
        id: `CHK-TEST-${idx}`,
        workType: t.workType,
        itemCode: t.itemCode,
        label: t.label,
        mandatory: t.mandatory,
        result: 'PASS' as const,
        remark: '',
      })
    );

    // 1. Contractor creates & submits Hot Work permit with qualified workers (WRK-001, WRK-002)
    const created = await permitService.create(
      {
        siteId: 'SITE-FAB-X1',
        title: '驗收測試：CUB 棟冷凍管法蘭電焊',
        workTypes: ['HOT_WORK'],
        contractorId: 'CTR-001',
        zoneId: 'ZONE-B',
        locationDetail: 'CUB 2F 東側管架',
        startTime: offsetDaysIso(0, 9, 0),
        endTime: offsetDaysIso(0, 17, 0),
        supervisorName: '王建國',
        supervisorPhone: '0921-000-111',
        workerIds: ['WRK-001', 'WRK-002'],
        workDescription: '冰水幹管法蘭滿焊',
        potentialHazards: '電焊火花引燃可燃物',
        safetyMeasures: '鋪設防火毯與專責監火員',
        emergencyMeasures: '滅火器與通報 #9119',
        checklists: hotWorkChecklists,
        submitImmediately: true,
      },
      contractorActor
    );
    expect(created.status).toBe('PENDING_APPROVAL');

    // Cannot skip directly from PENDING_APPROVAL to IN_PROGRESS
    await expect(
      permitService.transition(created.id, 'START', '嘗試跳關', contractorActor)
    ).rejects.toThrow(/禁止/);

    // 2. Switch to EHS Officer -> Approve
    const approved = await permitService.transition(created.id, 'APPROVE', '檢核合格准予施工', ehsActor);
    expect(approved.status).toBe('APPROVED');

    // 3. Contractor starts work
    const started = await permitService.transition(created.id, 'START', '開工', contractorActor);
    expect(started.status).toBe('IN_PROGRESS');

    // 4. Contractor submits completion
    const pendingClose = await permitService.transition(
      created.id,
      'SUBMIT_COMPLETION',
      '施工完畢清理現場',
      contractorActor
    );
    expect(pendingClose.status).toBe('PENDING_COMPLETION');

    // 5. EHS confirms completion & closes
    const closed = await permitService.transition(created.id, 'CONFIRM_CLOSE', '無餘燼准予結案', ehsActor);
    expect(closed.status).toBe('CLOSED');
    expect(closed.approvals.length).toBe(5);

    // Verify Dashboard store reflects updated permits dynamically
    const store = usePlatformStore();
    await store.hydrate();
    const metrics = useDashboardMetrics();
    expect(store.permits.some((p) => p.id === created.id && p.status === 'CLOSED')).toBe(true);
    expect(metrics.kpis.value.todayPermitsCount).toBeGreaterThan(0);
  });

  it('Scenario A Guard: Fails approval when mandatory checklist item is FAIL', async () => {
    const failedChecklists = DEFAULT_CHECKLIST_TEMPLATES.filter((t) => t.workType === 'HOT_WORK').map(
      (t, idx) => ({
        id: `CHK-FAIL-${idx}`,
        workType: t.workType,
        itemCode: t.itemCode,
        label: t.label,
        mandatory: t.mandatory,
        result: idx === 0 ? ('FAIL' as const) : ('PASS' as const),
        remark: '',
      })
    );

    const draft = await permitService.create(
      {
        siteId: 'SITE-FAB-X1',
        title: '檢查表不符之動火作業',
        workTypes: ['HOT_WORK'],
        contractorId: 'CTR-001',
        zoneId: 'ZONE-B',
        locationDetail: 'CUB 2F',
        startTime: offsetDaysIso(0, 9, 0),
        endTime: offsetDaysIso(0, 17, 0),
        supervisorName: '王建國',
        supervisorPhone: '0921-000-111',
        workerIds: ['WRK-001'],
        workDescription: '焊接',
        potentialHazards: '火災',
        safetyMeasures: '滅火器',
        emergencyMeasures: '通報',
        checklists: failedChecklists,
        submitImmediately: false,
      },
      contractorActor
    );

    await expect(
      permitService.transition(draft.id, 'SUBMIT', '送審', contractorActor)
    ).rejects.toThrow(/不符合/);
  });

  it('Scenario B: Inspection -> Abnormal to Defect -> Fix with Media -> Reject -> Resubmit -> Close & Dashboard Rate Sync', async () => {
    const store = usePlatformStore();
    await store.hydrate();
    const metrics = useDashboardMetrics();
    const initialClosed = store.defects.filter((d) => d.status === 'CLOSED').length;

    // 1. EHS creates inspection with abnormal fall-protection item
    const ins = await inspectionDefectService.createInspection(
      {
        siteId: 'SITE-FAB-X1',
        inspectionDate: offsetDateOnly(0),
        zoneId: 'ZONE-A',
        contractorId: 'CTR-001',
        inspectionType: 'DAILY_PATROL',
        items: [
          {
            id: 'ITEM-OPENING',
            category: 'FALL_PROTECTION',
            itemName: '樓板開口護欄檢查',
            result: 'ABNORMAL',
            abnormalDescription: '3F 管井開口缺少中欄杆與覆蓋固定',
            linkedDefectId: null,
          },
        ],
        photoIds: [],
        summary: '發現開口防護缺失',
      },
      ehsActor
    );

    // 2. Convert abnormal item to Defect (auto ASSIGNED)
    const defect = await inspectionDefectService.convertInspectionItemToDefect(
      ins.id,
      'ITEM-OPENING',
      {
        contractorId: 'CTR-001',
        responsiblePerson: '王建國',
        locationDetail: 'FAB 3F 管井開口',
        riskLevel: 'CRITICAL',
        dueDate: offsetDateOnly(-1), // intentionally past due to verify independent overdue flag
        immediateAction: '已立即圍設警示帶隔離',
        immediateIsolationApplied: true,
        affectedWorkSuspended: true,
      },
      ehsActor
    );
    expect(defect.status).toBe('ASSIGNED');
    expect(isDefectOverdue(defect)).toBe(true); // independent flag, does NOT overwrite status!

    // 3. Contractor uploads after-photo (IndexedDB/memory repo) & submits fix
    const savedPhoto = await mediaRepository.saveMedia('after-fix.png', 'image/png', 'data:image/png;base64,AAAA');
    const pendingReview = await inspectionDefectService.submitImprovement(
      defect.id,
      {
        improvementDescription: '已補裝標準雙層護欄與固定蓋板',
        afterPhotoIds: [savedPhoto.id],
      },
      contractorActor
    );
    expect(pendingReview.status).toBe('PENDING_REVIEW');
    expect(pendingReview.afterPhotoIds).toContain(savedPhoto.id);

    // 4. EHS rejects first review -> returns to IN_PROGRESS
    const rejected = await inspectionDefectService.reviewDefect(
      defect.id,
      'REJECT',
      '踢腳板尚未補齊，請補強後再送複查',
      ehsActor
    );
    expect(rejected.status).toBe('IN_PROGRESS');

    // 5. Contractor resubmits & EHS approves -> CLOSED
    await inspectionDefectService.submitImprovement(
      defect.id,
      {
        improvementDescription: '已補裝踢腳板並加強固定螺絲',
        afterPhotoIds: [savedPhoto.id],
      },
      contractorActor
    );
    const closed = await inspectionDefectService.reviewDefect(defect.id, 'APPROVE', '複查合格結案', ehsActor);
    expect(closed.status).toBe('CLOSED');
    expect(isDefectOverdue(closed)).toBe(false);
    expect(closed.improvements.length).toBeGreaterThanOrEqual(6);

    await store.hydrate();
    const afterClosed = store.defects.filter((d) => d.status === 'CLOSED').length;
    expect(afterClosed).toBe(initialClosed + 1);
    expect(metrics.kpis.value.defectCompletionRate).toBe(
      Math.round((afterClosed / store.defects.length) * 100)
    );
  });

  it('Scenario E: Data persistence survives store re-initialization (simulated page reload)', async () => {
    await contractorService.create(
      {
        siteId: 'SITE-FAB-X1',
        code: 'C-2026-999',
        companyName: '測試持久化工程有限公司',
        taxId: '99887766',
        tier: 'SUB_TIER_1',
        parentContractorId: 'CTR-001',
        representative: '陳測試',
        safetyContact: '林測試',
        phone: '03-555-9999',
        email: 'test@persist.demo',
        workScope: '持久化驗證測試',
        zoneIds: ['ZONE-A'],
        contractStartDate: offsetDateOnly(0),
        contractEndDate: offsetDateOnly(90),
        hazardNotificationStatus: 'COMPLETED',
        status: 'ACTIVE',
      },
      ehsActor
    );

    // Simulate reload with a brand new Pinia instance
    setActivePinia(createPinia());
    const reloadedStore = usePlatformStore();
    await reloadedStore.hydrate();
    expect(reloadedStore.contractors.some((c) => c.companyName === '測試持久化工程有限公司')).toBe(true);
  });

  it('Scenario F: Qualification blocking & Role permission boundaries', async () => {
    // 1. WRK-007 (PENDING_DOCS, no hot work cert) & WRK-008 (EXPIRED hot work cert) must be blocked!
    await expect(
      permitService.create(
        {
          siteId: 'SITE-FAB-X1',
          title: '指派不符資格人員之動火申請',
          workTypes: ['HOT_WORK'],
          contractorId: 'CTR-001',
          zoneId: 'ZONE-B',
          locationDetail: 'CUB 2F',
          startTime: offsetDaysIso(0, 9, 0),
          endTime: offsetDaysIso(0, 17, 0),
          supervisorName: '王建國',
          supervisorPhone: '0921-000-111',
          workerIds: ['WRK-008'], // EXPIRED
          workDescription: '焊接',
          potentialHazards: '火災',
          safetyMeasures: '滅火器',
          emergencyMeasures: '通報',
          checklists: [],
        },
        contractorActor
      )
    ).rejects.toThrow(/資格不符合/);

    // 2. Contractor cannot approve any PTW
    await expect(
      permitService.transition('PTW-002', 'APPROVE', '承攬商越權審核', contractorActor)
    ).rejects.toThrow(/無權限/);

    // 3. Contractor cannot edit other contractor master data or other company's workers
    await expect(
      contractorService.update('CTR-002', { status: 'SUSPENDED' }, contractorActor)
    ).rejects.toThrow(/不得修改/);

    await expect(
      workerService.updateWorker('WRK-010', { trade: '越權修改' }, contractorActor)
    ).rejects.toThrow(/不得修改其他承攬商/);

    // 4. Manager is strictly read-only
    await expect(
      contractorService.update('CTR-001', { status: 'WARNING' }, managerActor)
    ).rejects.toThrow(/唯讀模式/);

    // 5. Role store scoping matches contractor company
    const auth = useAuthStore();
    const store = usePlatformStore();
    await store.hydrate();
    auth.setRole('CONTRACTOR');
    auth.setContractorScope('CTR-001');
    expect(store.scopedWorkers.every((w) => w.contractorId === 'CTR-001')).toBe(true);
    expect(store.scopedPermits.every((p) => p.contractorId === 'CTR-001')).toBe(true);
  });
});

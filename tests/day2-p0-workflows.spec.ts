import { beforeEach, describe, expect, it } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { storageRepository } from '@/repositories/storageRepository';
import { trainingService } from '@/services/trainingService';
import { permitService } from '@/services/permitService';
import { threeTierSafetyService, evaluateThreeTierStaffing } from '@/services/threeTierSafetyService';
import { buildActionCenterItems } from '@/services/actionCenterService';
import {
  evaluateAccessEligibility,
  evaluateWorkerQualification,
} from '@/services/qualificationEngine';
import { workerService } from '@/services/workerService';
import { DEFAULT_CHECKLIST_TEMPLATES } from '@/constants/safety';
import { offsetDaysIso } from '@/utils/date';
import { usePlatformStore } from '@/stores/platformStore';
import type { ActorContext } from '@/services/mockApiBase';

const tier1Actor: ActorContext = {
  actorName: '王建國',
  actorRole: 'TIER1_CONTRACTOR_MANAGER',
  actorContractorId: 'CTR-001',
};

const tier2Actor: ActorContext = {
  actorName: '林雅婷',
  actorRole: 'TIER2_SAFETY_MANAGER',
};

const tier3OwnerActor: ActorContext = {
  actorName: '張明德',
  actorRole: 'TIER3_OWNER_MANAGER',
};

function hotWorkChecklistAllPass() {
  return DEFAULT_CHECKLIST_TEMPLATES.filter((t) => t.workType === 'HOT_WORK').map((t, idx) => ({
    id: `CHK-D2-${idx}`,
    workType: t.workType,
    itemCode: t.itemCode,
    label: t.label,
    mandatory: t.mandatory,
    result: 'PASS' as const,
    remark: '',
  }));
}

describe('SafeSite Day 2 P0 — Semiconductor Fab Safety Management Scenarios', () => {
  beforeEach(async () => {
    localStorage.clear();
    await storageRepository.resetDatabase();
    setActivePinia(createPinia());
  });

  it('Scenario A: Exam failure blocks Skill Certification issuance & blocks High-Risk PTW approval', async () => {
    // WRK-006 (黃冠廷) enrolls in Hot Work Fire Watch course (passingScore = 75)
    const enrollment = await trainingService.enrollWorker('CRS-HW-WATCH', 'WRK-006', 'WR-HW-WATCH', tier1Actor);
    expect(enrollment.status).toBe('PENDING_ELIGIBILITY');

    // Tier 2 approves eligibility & records classroom + practical attendance
    await trainingService.approveEligibility(enrollment.id, '符合參訓資格', tier2Actor);
    await trainingService.recordAttendance(enrollment.id, 'CLASSROOM', 2, tier2Actor);
    const { enrollment: readyForExam } = await trainingService.recordAttendance(
      enrollment.id,
      'PRACTICAL',
      1,
      tier2Actor
    );
    expect(readyForExam.status).toBe('PENDING_EXAM');

    // Fails exam with score 62 (< 75)
    const { assessment, enrollment: failedEnr } = await trainingService.submitAssessment(
      enrollment.id,
      62,
      65,
      '未達合格標準',
      tier2Actor
    );
    expect(assessment.passed).toBe(false);
    expect(failedEnr.status).toBe('EXAM_FAILED');

    // Attempting to issue SkillCertification MUST be rejected
    await expect(
      trainingService.issueSkillCertification(enrollment.id, null, tier2Actor)
    ).rejects.toThrow(/禁止核發|不得核發|PASSED/);

    // Qualification Engine MUST return EXAM_FAILED and eligible=false
    const db = storageRepository.readDatabase();
    const worker = db.workers.find((w) => w.id === 'WRK-006')!;
    const evalResult = evaluateWorkerQualification({
      worker,
      workType: 'HOT_WORK',
      workRoleId: 'WR-HW-WATCH',
      rules: db.qualificationRules,
      certificates: db.certificates,
      trainings: db.trainings,
      courses: db.trainingCourses,
      enrollments: db.trainingEnrollments,
      assessments: db.trainingAssessments,
      certifications: db.skillCertifications,
    });
    expect(evalResult.eligible).toBe(false);
    expect(evalResult.status).toBe('EXAM_FAILED');

    // Creating a PTW assigning WRK-006 as Fire Watch MUST be blocked
    await expect(
      permitService.create(
        {
          siteId: 'SITE-FAB-X1',
          title: 'Day2 Scenario A 動火監火測試',
          workTypes: ['HOT_WORK'],
          contractorId: 'CTR-001',
          zoneId: 'ZONE-B',
          locationDetail: 'CUB 2F',
          startTime: offsetDaysIso(0, 9, 0),
          endTime: offsetDaysIso(0, 17, 0),
          supervisorName: '王建國',
          supervisorPhone: '0921-334-510',
          workerIds: ['WRK-006'],
          workerAssignments: [{ workerId: 'WRK-006', workType: 'HOT_WORK', workRoleId: 'WR-HW-WATCH' }],
          workDescription: '動火監護',
          potentialHazards: '火花',
          safetyMeasures: '滅火器',
          emergencyMeasures: '通報',
          checklists: hotWorkChecklistAllPass(),
          submitImmediately: true,
        },
        tier1Actor
      )
    ).rejects.toThrow(/未通過|資格不符合/);
  });

  it('Scenario B: Passing exam + manual Skill Certification unlocks Qualification Matrix & PTW submission', async () => {
    // WRK-006 retakes / completes Hot Work Fire Watch course and passes with 88 (>= 75)
    const enrollment = await trainingService.enrollWorker('CRS-HW-WATCH', 'WRK-006', 'WR-HW-WATCH', tier1Actor);
    await trainingService.approveEligibility(enrollment.id, '符合資格', tier2Actor);
    await trainingService.recordAttendance(enrollment.id, 'CLASSROOM', 2, tier2Actor);
    await trainingService.recordAttendance(enrollment.id, 'PRACTICAL', 1, tier2Actor);
    const { assessment } = await trainingService.submitAssessment(enrollment.id, 88, 90, '合格', tier2Actor);
    expect(assessment.passed).toBe(true);

    // Tier 2 manually issues Skill Certification
    const cert = await trainingService.issueSkillCertification(enrollment.id, null, tier2Actor);
    expect(cert.status).toBe('ACTIVE');
    expect(cert.workRoleId).toBe('WR-HW-WATCH');

    // Re-evaluate via Qualification Engine -> now ELIGIBLE!
    const db = storageRepository.readDatabase();
    const worker = db.workers.find((w) => w.id === 'WRK-006')!;
    const evalResult = evaluateWorkerQualification({
      worker,
      workType: 'HOT_WORK',
      workRoleId: 'WR-HW-WATCH',
      rules: db.qualificationRules,
      certificates: db.certificates,
      trainings: db.trainings,
      courses: db.trainingCourses,
      enrollments: db.trainingEnrollments,
      assessments: db.trainingAssessments,
      certifications: db.skillCertifications,
    });
    expect(evalResult.eligible).toBe(true);
    expect(evalResult.status).toBe('ELIGIBLE');

    // Now PTW with WRK-006 as WR-HW-WATCH succeeds and saves qualification snapshot!
    const permit = await permitService.create(
      {
        siteId: 'SITE-FAB-X1',
        title: 'Day2 Scenario B 動火監火許可',
        workTypes: ['HOT_WORK'],
        contractorId: 'CTR-001',
        zoneId: 'ZONE-B',
        locationDetail: 'CUB 2F 冰水室',
        startTime: offsetDaysIso(0, 9, 0),
        endTime: offsetDaysIso(0, 17, 0),
        supervisorName: '王建國',
        supervisorPhone: '0921-334-510',
        workerIds: ['WRK-006'],
        workerAssignments: [{ workerId: 'WRK-006', workType: 'HOT_WORK', workRoleId: 'WR-HW-WATCH' }],
        workDescription: '法蘭焊接監護',
        potentialHazards: '火花引燃',
        safetyMeasures: '滅火器與防火毯',
        emergencyMeasures: '通報 #9119',
        checklists: hotWorkChecklistAllPass(),
        submitImmediately: true,
      },
      tier1Actor
    );
    expect(permit.status).toBe('PENDING_APPROVAL');
    expect(permit.qualificationSnapshots?.[0]?.eligible).toBe(true);
    expect(permit.qualificationSnapshots?.[0]?.ruleVersion).toBe('v2.0');
  });

  it('Scenario C: Staffing shortage detected when workers increase, prevented from double-counting, and resolved when adding unique manager', async () => {
    const dbBefore = storageRepository.readDatabase();
    const initial = evaluateThreeTierStaffing(dbBefore, { zoneId: 'ALL' });
    const tier1Before = initial.tiers.find((t) => t.tier === 'TIER_1')!;
    expect(tier1Before.staffShortage).toBeGreaterThan(0);

    // Action Center must contain STAFFING_SHORTAGE item (deduplicated)
    const actionsBefore = buildActionCenterItems(dbBefore, { zoneId: 'ALL' });
    const shortageItems = actionsBefore.filter(
      (a) => a.category === 'STAFFING_SHORTAGE' && a.dedupKey === 'STAFFING_SHORTAGE:TIER_1:ALL'
    );
    expect(shortageItems.length).toBe(1);

    // Duplicate personId assignment MUST be blocked (no double-counting same manager!)
    await expect(
      threeTierSafetyService.addStaffAssignment(
        {
          siteId: 'SITE-FAB-X1',
          tier: 'TIER_1',
          personId: 'MGR-T1-001', // already on duty in seed
          personName: '王建國',
          title: '重複掛名測試',
          organization: '宏泰機電工程有限公司',
          contractorId: 'CTR-001',
          zoneId: 'ZONE-A',
          shift: 'DAY',
        },
        tier1Actor
      )
    ).rejects.toThrow(/禁止重複計算/);

    // Check in an additional qualified worker -> increases workerCount
    await workerService.toggleAttendance('WRK-006', 'CHECK_IN', tier1Actor);

    // Add enough unique Tier 1 managers to resolve shortage
    const dbMid = storageRepository.readDatabase();
    const midShortage = evaluateThreeTierStaffing(dbMid).tiers.find((t) => t.tier === 'TIER_1')!.staffShortage;
    for (let i = 0; i < midShortage; i++) {
      await threeTierSafetyService.addStaffAssignment(
        {
          siteId: 'SITE-FAB-X1',
          tier: 'TIER_1',
          personName: `新增第一級工安員-${i + 1}`,
          title: '現場安全衛生管理員',
          organization: '宏泰機電工程有限公司',
          contractorId: 'CTR-001',
          zoneId: 'ZONE-A',
          shift: 'DAY',
        },
        tier1Actor
      );
    }

    const dbAfter = storageRepository.readDatabase();
    const tier1After = evaluateThreeTierStaffing(dbAfter).tiers.find((t) => t.tier === 'TIER_1')!;
    expect(tier1After.staffShortage).toBe(0);
    expect(tier1After.status).toBe('ADEQUATE');

    const actionsAfter = buildActionCenterItems(dbAfter, { zoneId: 'ALL' });
    expect(
      actionsAfter.some((a) => a.dedupKey === 'STAFFING_SHORTAGE:TIER_1:ALL')
    ).toBe(false);
  });

  it('Scenario D & E: Access Card Eligibility is strictly separated from High-Risk Work Qualification, and Action Center deduplicates items', () => {
    const db = storageRepository.readDatabase();
    // WRK-005 (林柏翰) has ACTIVE general Access Card WC-2026-005, but FAILED Hot Work exam!
    const worker = db.workers.find((w) => w.id === 'WRK-005')!;
    const accessEval = evaluateAccessEligibility(worker, db);
    const hotWorkEval = evaluateWorkerQualification({
      worker,
      workType: 'HOT_WORK',
      workRoleId: 'WR-HW-WELD',
      rules: db.qualificationRules,
      certificates: db.certificates,
      trainings: db.trainings,
      courses: db.trainingCourses,
      enrollments: db.trainingEnrollments,
      assessments: db.trainingAssessments,
      certifications: db.skillCertifications,
    });

    // Access Card is ELIGIBLE, yet High-Risk Work Qualification is NOT eligible!
    expect(accessEval.status).toBe('ELIGIBLE');
    expect(accessEval.cardNo).toBe('WC-2026-005');
    expect(hotWorkEval.eligible).toBe(false);
    expect(hotWorkEval.status).toBe('EXAM_FAILED');

    // Action Center items are strictly deduplicated by dedupKey
    const actions = buildActionCenterItems(db, { zoneId: 'ALL' });
    const keys = actions.map((a) => a.dedupKey);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('Scenario F: Persistence across reload + Lossless LocalStorage Schema v1 -> v2 Migration + Tier 3 Read-Only Guard', async () => {
    // Tier 3 Owner is strictly read-only
    await expect(
      threeTierSafetyService.addStaffAssignment(
        {
          siteId: 'SITE-FAB-X1',
          tier: 'TIER_3',
          personName: '業主測試',
          title: '督導',
          organization: '業主',
          contractorId: null,
          zoneId: 'ALL',
          shift: 'DAY',
        },
        tier3OwnerActor
      )
    ).rejects.toThrow(/唯讀模式/);

    // Persist a new course and verify after Pinia re-hydration
    await trainingService.createCourse(
      {
        siteId: 'SITE-FAB-X1',
        courseCode: 'TRN-PERSIST-99',
        courseName: '持久化驗證特氣課程',
        workType: 'GAS_CYLINDER_CHANGE',
        workRoleIds: ['WR-GC-OP'],
        prerequisites: [],
        classroomRequired: true,
        classroomHours: 2,
        practicalRequired: false,
        practicalHours: 0,
        passingScore: 85,
        requiresExpiry: false,
        defaultValidDays: null,
        courseDate: '2026-12-24',
        instructor: '林雅婷',
        ruleVersion: 'v2.1',
      },
      tier2Actor
    );

    setActivePinia(createPinia());
    const reloaded = usePlatformStore();
    await reloaded.hydrate();
    expect(reloaded.trainingCourses.some((c) => c.courseCode === 'TRN-PERSIST-99')).toBe(true);

    // Simulate legacy Schema v1 database in LocalStorage and verify lossless migration to v2!
    const currentDb = storageRepository.readDatabase();
    const legacyV1: Record<string, unknown> = {
      schemaVersion: 1,
      sites: currentDb.sites,
      zones: currentDb.zones,
      contractors: [
        ...currentDb.contractors,
        {
          ...currentDb.contractors[0],
          id: 'CTR-LEGACY-V1',
          code: 'C-V1-KEEP',
          companyName: '既有第一版保留承攬商',
        },
      ],
      workers: currentDb.workers,
      certificates: currentDb.certificates,
      trainings: currentDb.trainings,
      qualificationRules: currentDb.qualificationRules.slice(0, 3),
      checklistTemplates: currentDb.checklistTemplates.slice(0, 5),
      hazardNotifications: currentDb.hazardNotifications,
      toolboxMeetings: currentDb.toolboxMeetings,
      coordinationMeetings: currentDb.coordinationMeetings,
      permits: currentDb.permits,
      inspections: currentDb.inspections,
      defects: currentDb.defects,
      alerts: currentDb.alerts,
      sensors: currentDb.sensors,
      sensorReadings: currentDb.sensorReadings,
      incidents: currentDb.incidents,
      rollCalls: [],
      riskAssessments: [],
      auditLogs: currentDb.auditLogs,
    };
    localStorage.setItem('safesite_db_v1', JSON.stringify(legacyV1));

    const migrated = storageRepository.readDatabase();
    expect(migrated.schemaVersion).toBe(2);
    expect(migrated.contractors.some((c) => c.id === 'CTR-LEGACY-V1')).toBe(true);
    expect(migrated.trainingCourses.length).toBeGreaterThanOrEqual(10);
    expect(migrated.staffingRatioRules.length).toBe(3);
  });
});

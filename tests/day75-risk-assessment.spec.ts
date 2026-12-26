import { beforeEach, describe, expect, it } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import {
  buildRiskRegulationQuery,
  calculateRiskScore,
  classifyRiskLevel,
  getCaseAssessmentsSorted,
  getLatestVerifiedPostAssessment,
} from '@/types/riskAssessment';
import { riskAssessmentRepository } from '@/repositories/riskAssessmentRepository';
import { riskAssessmentService } from '@/services/riskAssessmentService';
import { useRiskAssessmentStore } from '@/stores/riskAssessmentStore';

describe('SafeSite Day 7.5 — 5×5 Risk Matrix Assessment & Case Records', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    riskAssessmentRepository.clearSandbox();
  });

  it('1. 風險值 R = L × S 計算與預設四級門檻分類正確（1-4 低、5-9 中、10-16 高、17-25 極高）', () => {
    expect(calculateRiskScore(1, 1)).toBe(1);
    expect(calculateRiskScore(2, 2)).toBe(4);
    expect(calculateRiskScore(3, 3)).toBe(9);
    expect(calculateRiskScore(4, 4)).toBe(16);
    expect(calculateRiskScore(5, 5)).toBe(25);

    expect(classifyRiskLevel(1)).toBe('LOW');
    expect(classifyRiskLevel(4)).toBe('LOW');
    expect(classifyRiskLevel(5)).toBe('MEDIUM');
    expect(classifyRiskLevel(9)).toBe('MEDIUM');
    expect(classifyRiskLevel(10)).toBe('HIGH');
    expect(classifyRiskLevel(16)).toBe('HIGH');
    expect(classifyRiskLevel(17)).toBe('CRITICAL');
    expect(classifyRiskLevel(25)).toBe('CRITICAL');
  });

  it('2. 預先匯入 Demo 假資料完整（>=12 筆情境案件、>=24 筆歷史版本、皆標示 Demo）', () => {
    const baseline = riskAssessmentRepository.getBundledDemoBaseline();
    expect(baseline.cases.length).toBeGreaterThanOrEqual(12);
    expect(baseline.assessments.length).toBeGreaterThanOrEqual(24);
    expect(baseline.cases.every((c) => c.isDemoData === true)).toBe(true);
    expect(baseline.matrixConfig.isDemoMethod).toBe(true);

    // Covers all 5 required lifecycle profiles including high residual risk (RA-002)
    const statuses = new Set(baseline.cases.map((c) => c.caseStatus));
    expect(statuses.has('PENDING_IMPROVEMENT')).toBe(true);
    expect(statuses.has('IN_PROGRESS')).toBe(true);
    expect(statuses.has('PENDING_REASSESSMENT')).toBe(true);
    expect(statuses.has('COMPLETED')).toBe(true);

    const ra002Verified = getLatestVerifiedPostAssessment('RA-002', baseline.assessments);
    expect(ra002Verified).not.toBeNull();
    expect(ra002Verified?.riskLevel).toBe('HIGH'); // Still high residual risk (R=12)!
  });

  it('3. 矩陣與案件資料即時同步，點擊矩陣格能準確篩選對應案件，且支援改善前／後切換', () => {
    const store = useRiskAssessmentStore();
    const baseline = riskAssessmentRepository.getBundledDemoBaseline();
    store.matrixConfig = baseline.matrixConfig;
    store.cases = baseline.cases;
    store.hazards = baseline.hazards;
    store.controls = baseline.controls;
    store.assessments = baseline.assessments;
    store.initialized = true;

    // Total across all 25 cells in 'before' mode must equal totalCases (12)
    const totalBeforeInMatrix = store.matrixGrid
      .flat()
      .reduce((sum, cell) => sum + cell.count, 0);
    expect(totalBeforeInMatrix).toBe(store.cases.length);

    // Click cell L=4, S=5 (R=20) in 'before' mode -> should match RA-001, RA-002, RA-003, RA-004
    store.selectMatrixCell(4, 5);
    expect(store.casesInSelectedCell.length).toBe(4);
    expect(store.casesInSelectedCell.map((c) => c.caseNo)).toContain('RA-001');
    expect(store.casesInSelectedCell.map((c) => c.caseNo)).toContain('RA-003');

    // Switch to 'verified_after' mode -> ONLY verified reassessed cases appear in matrix!
    store.setMatrixMode('verified_after');
    const totalVerifiedInMatrix = store.matrixGrid
      .flat()
      .reduce((sum, cell) => sum + cell.count, 0);
    expect(totalVerifiedInMatrix).toBe(store.kpis.verifiedReassessedCount);
    expect(totalVerifiedInMatrix).toBeLessThan(store.cases.length);
  });

  it('4. 尚未完成複評案件（如 RA-001、RA-009）絕不自動視為已降低風險', () => {
    const store = useRiskAssessmentStore();
    const baseline = riskAssessmentRepository.getBundledDemoBaseline();
    store.matrixConfig = baseline.matrixConfig;
    store.cases = baseline.cases;
    store.hazards = baseline.hazards;
    store.controls = baseline.controls;
    store.assessments = baseline.assessments;
    store.initialized = true;

    const ra001 = store.enrichedCases.find((c) => c.id === 'RA-001')!;
    expect(ra001.caseStatus).toBe('PENDING_REASSESSMENT');
    expect(ra001.verifiedPostAssessment).toBeNull();
    expect(ra001.pendingAssessment).not.toBeNull();
    expect(ra001.hasVerifiedReduction).toBe(false);
    expect(store.unverifiedCases.some((c) => c.id === 'RA-001')).toBe(true);
    expect(store.highRiskCases.some((c) => c.id === 'RA-001')).toBe(true);
  });

  it('5. 歷史評估版本嚴格不可覆蓋，新增複評必以 V(n+1) 附加且須填寫依據', async () => {
    const baseline = riskAssessmentRepository.getBundledDemoBaseline();
    const beforeVers = getCaseAssessmentsSorted('RA-001', baseline.assessments);
    expect(beforeVers.length).toBe(2);
    const v1OriginalScore = beforeVers[0].riskScore;

    // Missing rationale must be rejected
    await expect(
      riskAssessmentService.appendAssessmentVersion(
        baseline,
        {
          caseId: 'RA-001',
          assessmentStage: 'REASSESSMENT',
          likelihood: 2,
          severity: 3,
          rationale: '   ',
          controlsSummary: '已滿鋪踏板',
          assessedDate: '2026-12-26',
          assessorName: '林雅婷',
          verificationStatus: 'VERIFIED',
          isVerifiedPostImprovement: true,
        },
        '林雅婷'
      )
    ).rejects.toThrow();

    // Valid reassessment appends V3 and keeps V1 & V2 completely untouched
    const { dataset: updated, createdVersion } = await riskAssessmentService.appendAssessmentVersion(
      baseline,
      {
        caseId: 'RA-001',
        assessmentStage: 'REASSESSMENT',
        likelihood: 2,
        severity: 3,
        rationale: '工安中心實地複查滿鋪踏板、上下欄杆、腳趾板與壁連座全數符合標準，複評確認降為中風險。',
        controlsSummary: '工程控制＋組配作業主管駐點',
        assessedDate: '2026-12-26',
        assessorName: '林雅婷',
        verificationStatus: 'VERIFIED',
        isVerifiedPostImprovement: true,
      },
      '林雅婷'
    );

    expect(createdVersion.versionNo).toBe(3);
    expect(createdVersion.riskScore).toBe(6);
    const afterVers = getCaseAssessmentsSorted('RA-001', updated.assessments);
    expect(afterVers.length).toBe(3);
    expect(afterVers[0].riskScore).toBe(v1OriginalScore); // V1 never overwritten!
    expect(getLatestVerifiedPostAssessment('RA-001', updated.assessments)?.versionNo).toBe(3);
  });

  it('6. 新增案件於本機 Demo 沙盒持久化，重置沙盒後可完整回復預設 Demo 資料', async () => {
    const baseline = riskAssessmentRepository.getBundledDemoBaseline();
    const { savedCase } = await riskAssessmentService.saveCaseInSandbox(
      baseline,
      {
        projectId: 'SITE-FAB-X1',
        projectName: '新竹先進製程晶圓廠新建工程 (Fab-X1)',
        zoneId: 'ZONE-C',
        zoneName: 'Zone-C 屋頂排氣與鋼構高空區',
        contractorId: 'CTR-002',
        contractorName: '巨鼎鋼構重工股份有限公司',
        workItem: '高空工作車管線吊掛',
        hazardType: '墜落與夾擠危害',
        hazardSummary: '示範測試新增案件',
        assessorName: '林雅婷',
        assessedDate: '2026-12-26',
        dueDate: '2027-01-05',
        caseStatus: 'PENDING_IMPROVEMENT',
        hazards: [
          {
            stepNo: 1,
            workStep: '高空工作車舉升定位',
            hazardType: '夾擠與墜落',
            hazardDescription: '上方鋼樑淨高不足易夾擠人員',
            potentialConsequence: '嚴重夾傷',
          },
        ],
        controls: [
          {
            controlPhase: 'NEW_IMPROVEMENT',
            hierarchyLevel: 'ENGINEERING',
            description: '加裝防夾擠感應桿並配掛安全帶',
            ownerName: '蔡佳蓉',
            implementationStatus: 'PLANNED',
          },
        ],
        initialAssessment: {
          likelihood: 3,
          severity: 4,
          rationale: '淨高不足具嚴重夾擠風險',
          controlsSummary: '尚未安裝防夾感應桿',
          assessedDate: '2026-12-26',
          assessorName: '林雅婷',
        },
      },
      '林雅婷'
    );

    expect(savedCase.caseNo).toBe('RA-013');
    expect(riskAssessmentRepository.loadSandbox()?.dataset.cases.length).toBe(13);

    riskAssessmentRepository.clearSandbox();
    expect(riskAssessmentRepository.loadSandbox()).toBeNull();
  });

  it('7. 連動既有 AI 工安法規快查查詢語句正確生成（含施工架、易踏穿屋頂、堆高機）', () => {
    expect(buildRiskRegulationQuery({ workItem: '高處施工架作業', hazardType: '墜落危害' })).toContain('施工架');
    expect(buildRiskRegulationQuery({ workItem: '易踏穿屋頂維修', hazardType: '踏穿墜落' })).toContain('2027');
    expect(buildRiskRegulationQuery({ workItem: '堆高機作業', hazardType: '撞擊危害' })).toContain('116');
  });
});

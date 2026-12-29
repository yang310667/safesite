import {
  calculateRiskScore,
  classifyRiskLevel,
  getCaseAssessmentsSorted,
  type AssessmentStage,
  type AssessmentVerificationStatus,
  type RiskAssessmentDataset,
  type RiskAssessmentVersionItem,
  type RiskCaseItem,
  type RiskControlItem,
  type RiskHazardItem,
  type RiskMatrixConfig,
} from '@/types/riskAssessment';
import { riskAssessmentRepository } from '@/repositories/riskAssessmentRepository';
import { storageRepository } from '@/repositories/storageRepository';
import type { RegionCode } from '@/types/auth';

export type RiskDataSourceType =
  | 'D1_READ_ONLY'
  | 'D1_WITH_LOCAL_SANDBOX'
  | 'LOCAL_DEMO_FALLBACK';

export interface LoadRiskOverviewResult {
  dataset: RiskAssessmentDataset;
  dataSource: RiskDataSourceType;
  hasLocalSandboxEdits: boolean;
  sandboxUpdatedAt: string | null;
  readOnlyD1Notice: string;
}

export interface UpsertRiskCaseInput {
  id?: string;
  projectId: string;
  projectName: string;
  zoneId: string;
  zoneName: string;
  contractorId: string;
  contractorName: string;
  workItem: string;
  hazardType: string;
  hazardSummary: string;
  assessorName: string;
  assessedDate: string;
  dueDate: string;
  caseStatus: RiskCaseItem['caseStatus'];
  hazards: Array<Omit<RiskHazardItem, 'id' | 'caseId'> & { id?: string }>;
  controls: Array<Omit<RiskControlItem, 'id' | 'caseId'> & { id?: string }>;
  initialAssessment?: {
    likelihood: number;
    severity: number;
    rationale: string;
    controlsSummary: string;
    assessedDate: string;
    assessorName: string;
  };
  newReassessment?: {
    assessmentStage: AssessmentStage;
    likelihood: number;
    severity: number;
    rationale: string;
    controlsSummary: string;
    assessedDate: string;
    assessorName: string;
    verificationStatus: AssessmentVerificationStatus;
    isVerifiedPostImprovement: boolean;
  };
}

export interface AppendAssessmentInput {
  caseId: string;
  assessmentStage: AssessmentStage;
  likelihood: number;
  severity: number;
  rationale: string;
  controlsSummary: string;
  assessedDate: string;
  assessorName: string;
  verificationStatus: AssessmentVerificationStatus;
  isVerifiedPostImprovement: boolean;
  nextCaseStatus?: RiskCaseItem['caseStatus'];
}

function getWorkerBaseUrl(): string {
  const configured = import.meta.env.VITE_REGULATION_API_URL as string | undefined;
  return (configured && configured.trim() ? configured.trim() : 'http://127.0.0.1:8787').replace(
    /\/+$/,
    ''
  );
}

interface WorkerOverviewPayload {
  matrixConfig: RiskMatrixConfig | null;
  cases: Array<Record<string, unknown>>;
  hazards: Array<Record<string, unknown>>;
  controls: Array<Record<string, unknown>>;
  assessments: Array<Record<string, unknown>>;
}

function mapWorkerOverviewToDataset(raw: WorkerOverviewPayload): RiskAssessmentDataset | null {
  if (!raw.matrixConfig || !Array.isArray(raw.cases) || raw.cases.length === 0) return null;
  return {
    matrixConfig: raw.matrixConfig,
    cases: raw.cases.map((c) => ({
      id: String(c.id),
      caseNo: String(c.case_no),
      projectId: String(c.project_id),
      projectName: String(c.project_name),
      zoneId: String(c.zone_id),
      zoneName: String(c.zone_name),
      contractorId: String(c.contractor_id),
      contractorName: String(c.contractor_name),
      workItem: String(c.work_item),
      hazardType: String(c.hazard_type),
      hazardSummary: String(c.hazard_summary),
      assessorName: String(c.assessor_name),
      assessedDate: String(c.assessed_date),
      dueDate: String(c.due_date),
      caseStatus: c.case_status as RiskCaseItem['caseStatus'],
      isDemoData: Number(c.is_demo_data) === 1,
      createdAt: String(c.created_at),
      createdBy: String(c.created_by),
      updatedAt: String(c.updated_at),
      updatedBy: String(c.updated_by),
    })),
    hazards: (raw.hazards || []).map((h) => ({
      id: String(h.id),
      caseId: String(h.case_id),
      stepNo: Number(h.step_no),
      workStep: String(h.work_step),
      hazardType: String(h.hazard_type),
      hazardDescription: String(h.hazard_description),
      potentialConsequence: String(h.potential_consequence || ''),
    })),
    controls: (raw.controls || []).map((ctl) => ({
      id: String(ctl.id),
      caseId: String(ctl.case_id),
      controlPhase: ctl.control_phase as RiskControlItem['controlPhase'],
      hierarchyLevel: ctl.hierarchy_level as RiskControlItem['hierarchyLevel'],
      description: String(ctl.description),
      ownerName: String(ctl.owner_name || ''),
      implementationStatus: ctl.implementation_status as RiskControlItem['implementationStatus'],
    })),
    assessments: (raw.assessments || []).map((a) => ({
      id: String(a.id),
      caseId: String(a.case_id),
      versionNo: Number(a.version_no),
      assessmentStage: a.assessment_stage as RiskAssessmentVersionItem['assessmentStage'],
      likelihood: Number(a.likelihood),
      severity: Number(a.severity),
      riskScore: Number(a.risk_score),
      riskLevel: a.risk_level as RiskAssessmentVersionItem['riskLevel'],
      rationale: String(a.rationale),
      controlsSummary: String(a.controls_summary || ''),
      assessorName: String(a.assessor_name),
      assessedDate: String(a.assessed_date),
      methodVersion: String(a.method_version || 'RM-DEMO-v1.0'),
      verificationStatus: a.verification_status as RiskAssessmentVersionItem['verificationStatus'],
      isVerifiedPostImprovement: Number(a.is_verified_post_improvement) === 1,
    })),
  };
}

async function fetchD1Baseline(regionId?: RegionCode): Promise<RiskAssessmentDataset | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const authSession = storageRepository.readAuthSession();
    const targetRegion = regionId || authSession?.activeRegion?.id || storageRepository.getActiveRegionContext();
    const headers: Record<string, string> = {};
    if (authSession?.token) {
      headers.Authorization = `Bearer ${authSession.token}`;
    }
    const qs = targetRegion ? `?regionId=${encodeURIComponent(targetRegion)}` : '';
    const res = await fetch(`${getWorkerBaseUrl()}/api/risk/overview${qs}`, {
      signal: controller.signal,
      headers,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const json = (await res.json()) as WorkerOverviewPayload;
    return mapWorkerOverviewToDataset(json);
  } catch {
    return null;
  }
}

export const riskAssessmentService = {
  async loadOverview(regionId?: RegionCode): Promise<LoadRiskOverviewResult> {
    const activeRegion =
      regionId ||
      storageRepository.readAuthSession()?.activeRegion?.id ||
      storageRepository.getActiveRegionContext();
    const sandbox = riskAssessmentRepository.loadSandbox(activeRegion);
    const d1Baseline = await fetchD1Baseline(activeRegion);

    if (sandbox) {
      return {
        dataset: sandbox.dataset,
        dataSource: d1Baseline ? 'D1_WITH_LOCAL_SANDBOX' : 'LOCAL_DEMO_FALLBACK',
        hasLocalSandboxEdits: true,
        sandboxUpdatedAt: sandbox.updatedAt,
        readOnlyD1Notice:
          `您目前在「${activeRegion}」區域之瀏覽器獨立 Demo 沙盒中操作（新增／編輯／複評已保存於本機，不會修改公開 D1 正式資料庫）。`,
      };
    }

    if (d1Baseline) {
      return {
        dataset: d1Baseline,
        dataSource: 'D1_READ_ONLY',
        hasLocalSandboxEdits: false,
        sandboxUpdatedAt: null,
        readOnlyD1Notice:
          `已從 Cloudflare D1 載入「${activeRegion}」授權區域風險示範資料（${d1Baseline.cases.length} 筆案件、${d1Baseline.assessments.length} 筆評估版本）；任何異動將安全隔離於瀏覽器本機 Demo 沙盒。`,
      };
    }

    return {
      dataset: riskAssessmentRepository.getBundledDemoBaseline(),
      dataSource: 'LOCAL_DEMO_FALLBACK',
      hasLocalSandboxEdits: false,
      sandboxUpdatedAt: null,
      readOnlyD1Notice:
        '目前使用本機預載之工地風險評估 Demo 資料（離線模式），所有操作保存於瀏覽器本機沙盒。',
    };
  },

  async saveCaseInSandbox(
    currentDataset: RiskAssessmentDataset,
    input: UpsertRiskCaseInput,
    actorName: string
  ): Promise<{ dataset: RiskAssessmentDataset; savedCase: RiskCaseItem }> {
    const next = structuredClone(currentDataset);
    const nowIso = new Date().toISOString();
    const isEdit = Boolean(input.id && next.cases.some((c) => c.id === input.id));

    let caseId = input.id || '';
    let caseNo = '';

    if (isEdit) {
      const idx = next.cases.findIndex((c) => c.id === caseId);
      const existing = next.cases[idx];
      caseNo = existing.caseNo;
      next.cases[idx] = {
        ...existing,
        projectId: input.projectId,
        projectName: input.projectName,
        zoneId: input.zoneId,
        zoneName: input.zoneName,
        contractorId: input.contractorId,
        contractorName: input.contractorName,
        workItem: input.workItem.trim(),
        hazardType: input.hazardType.trim(),
        hazardSummary: input.hazardSummary.trim(),
        assessorName: input.assessorName.trim(),
        assessedDate: input.assessedDate,
        dueDate: input.dueDate,
        caseStatus: input.caseStatus,
        updatedAt: nowIso,
        updatedBy: actorName,
      };
    } else {
      const maxNum = next.cases.reduce((max, c) => {
        const m = c.caseNo.match(/RA-(\d+)/);
        return Math.max(max, m ? Number(m[1]) : 0);
      }, 0);
      caseNo = `RA-${String(maxNum + 1).padStart(3, '0')}`;
      caseId = caseNo;
      next.cases.push({
        id: caseId,
        caseNo,
        projectId: input.projectId,
        projectName: input.projectName,
        zoneId: input.zoneId,
        zoneName: input.zoneName,
        contractorId: input.contractorId,
        contractorName: input.contractorName,
        workItem: input.workItem.trim(),
        hazardType: input.hazardType.trim(),
        hazardSummary: input.hazardSummary.trim(),
        assessorName: input.assessorName.trim(),
        assessedDate: input.assessedDate,
        dueDate: input.dueDate,
        caseStatus: input.caseStatus,
        isDemoData: true,
        createdAt: nowIso,
        createdBy: actorName,
        updatedAt: nowIso,
        updatedBy: actorName,
      });
    }

    // Replace hazards & controls for this case (immutable assessment versions are NEVER overwritten!)
    next.hazards = [
      ...next.hazards.filter((h) => h.caseId !== caseId),
      ...input.hazards.map((h, i) => ({
        id: h.id || `HZ-${caseId}-${i + 1}-${Date.now().toString(36)}`,
        caseId,
        stepNo: i + 1,
        workStep: h.workStep.trim(),
        hazardType: h.hazardType.trim(),
        hazardDescription: h.hazardDescription.trim(),
        potentialConsequence: h.potentialConsequence.trim(),
      })),
    ];

    next.controls = [
      ...next.controls.filter((ctl) => ctl.caseId !== caseId),
      ...input.controls.map((ctl, i) => ({
        id: ctl.id || `CTL-${caseId}-${i + 1}-${Date.now().toString(36)}`,
        caseId,
        controlPhase: ctl.controlPhase,
        hierarchyLevel: ctl.hierarchyLevel,
        description: ctl.description.trim(),
        ownerName: ctl.ownerName.trim(),
        implementationStatus: ctl.implementationStatus,
      })),
    ];

    // If new case, append V1 INITIAL assessment
    const existingVers = getCaseAssessmentsSorted(caseId, next.assessments);
    if (existingVers.length === 0 && input.initialAssessment) {
      const score = calculateRiskScore(
        input.initialAssessment.likelihood,
        input.initialAssessment.severity
      );
      next.assessments.push({
        id: `${caseId}-V1`,
        caseId,
        versionNo: 1,
        assessmentStage: 'INITIAL',
        likelihood: input.initialAssessment.likelihood,
        severity: input.initialAssessment.severity,
        riskScore: score,
        riskLevel: classifyRiskLevel(score, next.matrixConfig.thresholds),
        rationale: input.initialAssessment.rationale.trim(),
        controlsSummary: input.initialAssessment.controlsSummary.trim(),
        assessorName: input.initialAssessment.assessorName.trim(),
        assessedDate: input.initialAssessment.assessedDate,
        methodVersion: next.matrixConfig.version,
        verificationStatus: 'VERIFIED',
        isVerifiedPostImprovement: false,
      });
    }

    // If user also submitted a new reassessment during edit, ALWAYS APPEND V(n+1) — NEVER overwrite V1..Vn!
    if (input.newReassessment) {
      const latestVers = getCaseAssessmentsSorted(caseId, next.assessments);
      const nextVersionNo = (latestVers[latestVers.length - 1]?.versionNo ?? 0) + 1;
      const score = calculateRiskScore(
        input.newReassessment.likelihood,
        input.newReassessment.severity
      );
      const isVerifiedPost =
        input.newReassessment.isVerifiedPostImprovement &&
        input.newReassessment.verificationStatus === 'VERIFIED';

      next.assessments.push({
        id: `${caseId}-V${nextVersionNo}`,
        caseId,
        versionNo: nextVersionNo,
        assessmentStage: input.newReassessment.assessmentStage,
        likelihood: input.newReassessment.likelihood,
        severity: input.newReassessment.severity,
        riskScore: score,
        riskLevel: classifyRiskLevel(score, next.matrixConfig.thresholds),
        rationale: input.newReassessment.rationale.trim(),
        controlsSummary: input.newReassessment.controlsSummary.trim(),
        assessorName: input.newReassessment.assessorName.trim(),
        assessedDate: input.newReassessment.assessedDate,
        methodVersion: next.matrixConfig.version,
        verificationStatus: input.newReassessment.verificationStatus,
        isVerifiedPostImprovement: isVerifiedPost,
      });
    }

    const activeRegion =
      storageRepository.readAuthSession()?.activeRegion?.id ||
      storageRepository.getActiveRegionContext();
    riskAssessmentRepository.saveSandbox(next, activeRegion);
    const savedCase = next.cases.find((c) => c.id === caseId)!;
    return { dataset: next, savedCase };
  },

  /**
   * Appends a brand-new immutable version V(n+1) for a case.
   * Strictly NEVER overwrites existing historical versions and NEVER auto-lowers score by control count!
   */
  async appendAssessmentVersion(
    currentDataset: RiskAssessmentDataset,
    input: AppendAssessmentInput,
    actorName: string
  ): Promise<{ dataset: RiskAssessmentDataset; createdVersion: RiskAssessmentVersionItem }> {
    if (!input.rationale.trim()) {
      throw new Error('重新評估必須填寫明確之「評估依據及理由」，不得無故調整分數。');
    }
    const next = structuredClone(currentDataset);
    const targetCase = next.cases.find((c) => c.id === input.caseId);
    if (!targetCase) {
      throw new Error(`找不到風險評估案件 ${input.caseId}`);
    }

    const existingVers = getCaseAssessmentsSorted(input.caseId, next.assessments);
    const nextVersionNo = (existingVers[existingVers.length - 1]?.versionNo ?? 0) + 1;
    const score = calculateRiskScore(input.likelihood, input.severity);
    const isVerifiedPost =
      input.isVerifiedPostImprovement && input.verificationStatus === 'VERIFIED';

    const createdVersion: RiskAssessmentVersionItem = {
      id: `${input.caseId}-V${nextVersionNo}`,
      caseId: input.caseId,
      versionNo: nextVersionNo,
      assessmentStage: input.assessmentStage,
      likelihood: Math.min(5, Math.max(1, Math.round(input.likelihood))),
      severity: Math.min(5, Math.max(1, Math.round(input.severity))),
      riskScore: score,
      riskLevel: classifyRiskLevel(score, next.matrixConfig.thresholds),
      rationale: input.rationale.trim(),
      controlsSummary: input.controlsSummary.trim(),
      assessorName: input.assessorName.trim(),
      assessedDate: input.assessedDate,
      methodVersion: next.matrixConfig.version,
      verificationStatus: input.verificationStatus,
      isVerifiedPostImprovement: isVerifiedPost,
    };

    next.assessments.push(createdVersion);

    if (input.nextCaseStatus) {
      targetCase.caseStatus = input.nextCaseStatus;
    } else if (isVerifiedPost) {
      targetCase.caseStatus = 'COMPLETED';
    } else if (input.verificationStatus === 'PENDING_REVIEW') {
      targetCase.caseStatus = 'PENDING_REASSESSMENT';
    }
    targetCase.updatedAt = new Date().toISOString();
    targetCase.updatedBy = actorName;

    const activeRegion =
      storageRepository.readAuthSession()?.activeRegion?.id ||
      storageRepository.getActiveRegionContext();
    riskAssessmentRepository.saveSandbox(next, activeRegion);
    return { dataset: next, createdVersion };
  },

  async resetDemoSandbox(): Promise<LoadRiskOverviewResult> {
    const activeRegion =
      storageRepository.readAuthSession()?.activeRegion?.id ||
      storageRepository.getActiveRegionContext();
    riskAssessmentRepository.clearSandbox(activeRegion);
    return this.loadOverview(activeRegion);
  },
};

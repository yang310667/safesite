import seededDemoJson from '../../worker/data/seeded-risk-assessment-demo.json';
import type {
  RiskAssessmentDataset,
  RiskAssessmentVersionItem,
  RiskCaseItem,
  RiskControlItem,
  RiskHazardItem,
  RiskMatrixConfig,
} from '@/types/riskAssessment';

import type { RegionCode } from '@/types/auth';

const SANDBOX_STORAGE_KEY = 'safesite_risk_demo_sandbox_v1';

function getSandboxKey(regionId?: RegionCode): string {
  if (!regionId || regionId === 'NORTH') return SANDBOX_STORAGE_KEY;
  return `${SANDBOX_STORAGE_KEY}_${regionId}`;
}

export interface RiskSandboxPayload {
  schemaVersion: 1;
  updatedAt: string;
  dataset: RiskAssessmentDataset;
}

function mapRawSeedToDataset(raw: typeof seededDemoJson): RiskAssessmentDataset {
  const mc = raw.matrixConfig;
  const matrixConfig: RiskMatrixConfig = {
    id: mc.id,
    version: mc.version,
    name: mc.name,
    description: mc.description,
    isDemoMethod: mc.is_demo_method === 1,
    thresholds: JSON.parse(mc.thresholds_json),
    likelihoodScale: JSON.parse(mc.likelihood_scale_json),
    severityScale: JSON.parse(mc.severity_scale_json),
  };

  const cases: RiskCaseItem[] = raw.cases.map((c) => ({
    id: c.id,
    caseNo: c.case_no,
    projectId: c.project_id,
    projectName: c.project_name,
    zoneId: c.zone_id,
    zoneName: c.zone_name,
    contractorId: c.contractor_id,
    contractorName: c.contractor_name,
    workItem: c.work_item,
    hazardType: c.hazard_type,
    hazardSummary: c.hazard_summary,
    assessorName: c.assessor_name,
    assessedDate: c.assessed_date,
    dueDate: c.due_date,
    caseStatus: c.case_status as RiskCaseItem['caseStatus'],
    isDemoData: c.is_demo_data === 1,
    createdAt: c.created_at,
    createdBy: c.created_by,
    updatedAt: c.updated_at,
    updatedBy: c.updated_by,
  }));

  const hazards: RiskHazardItem[] = raw.hazards.map((h) => ({
    id: h.id,
    caseId: h.case_id,
    stepNo: h.step_no,
    workStep: h.work_step,
    hazardType: h.hazard_type,
    hazardDescription: h.hazard_description,
    potentialConsequence: h.potential_consequence,
  }));

  const controls: RiskControlItem[] = raw.controls.map((ctl) => ({
    id: ctl.id,
    caseId: ctl.case_id,
    controlPhase: ctl.control_phase as RiskControlItem['controlPhase'],
    hierarchyLevel: ctl.hierarchy_level as RiskControlItem['hierarchyLevel'],
    description: ctl.description,
    ownerName: ctl.owner_name,
    implementationStatus: ctl.implementation_status as RiskControlItem['implementationStatus'],
  }));

  const assessments: RiskAssessmentVersionItem[] = raw.assessments.map((a) => ({
    id: a.id,
    caseId: a.case_id,
    versionNo: a.version_no,
    assessmentStage: a.assessment_stage as RiskAssessmentVersionItem['assessmentStage'],
    likelihood: a.likelihood,
    severity: a.severity,
    riskScore: a.risk_score,
    riskLevel: a.risk_level as RiskAssessmentVersionItem['riskLevel'],
    rationale: a.rationale,
    controlsSummary: a.controls_summary,
    assessorName: a.assessor_name,
    assessedDate: a.assessed_date,
    methodVersion: a.method_version,
    verificationStatus: a.verification_status as RiskAssessmentVersionItem['verificationStatus'],
    isVerifiedPostImprovement: a.is_verified_post_improvement === 1,
  }));

  return { matrixConfig, cases, hazards, controls, assessments };
}

function getStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

export const riskAssessmentRepository = {
  getBundledDemoBaseline(): RiskAssessmentDataset {
    return structuredClone(mapRawSeedToDataset(seededDemoJson));
  },

  loadSandbox(regionId?: RegionCode): RiskSandboxPayload | null {
    const storage = getStorage();
    if (!storage) return null;
    try {
      const raw = storage.getItem(getSandboxKey(regionId));
      if (!raw) return null;
      const parsed = JSON.parse(raw) as RiskSandboxPayload;
      if (parsed?.schemaVersion === 1 && parsed?.dataset?.cases) {
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  },

  saveSandbox(dataset: RiskAssessmentDataset, regionId?: RegionCode): RiskSandboxPayload {
    const payload: RiskSandboxPayload = {
      schemaVersion: 1,
      updatedAt: new Date().toISOString(),
      dataset: structuredClone(dataset),
    };
    const storage = getStorage();
    if (storage) {
      storage.setItem(getSandboxKey(regionId), JSON.stringify(payload));
    }
    return payload;
  },

  clearSandbox(regionId?: RegionCode): void {
    const storage = getStorage();
    if (storage) {
      storage.removeItem(getSandboxKey(regionId));
    }
  },
};

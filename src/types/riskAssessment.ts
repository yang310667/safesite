export type RiskMatrixLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type RiskCaseStatus =
  | 'PENDING_ASSESSMENT'
  | 'PENDING_IMPROVEMENT'
  | 'IN_PROGRESS'
  | 'PENDING_REASSESSMENT'
  | 'COMPLETED';

export type ControlHierarchyLevel =
  | 'ELIMINATION'
  | 'SUBSTITUTION'
  | 'ENGINEERING'
  | 'ADMINISTRATIVE'
  | 'PPE';

export type ControlPhase = 'EXISTING' | 'NEW_IMPROVEMENT';
export type ControlImplStatus = 'PLANNED' | 'IN_PROGRESS' | 'IMPLEMENTED';
export type AssessmentStage = 'INITIAL' | 'INTERIM' | 'REASSESSMENT';
export type AssessmentVerificationStatus = 'VERIFIED' | 'UNVERIFIED' | 'PENDING_REVIEW';
export type MatrixViewMode = 'before' | 'verified_after';

export interface RiskMatrixThreshold {
  level: RiskMatrixLevel;
  label: string;
  min: number;
  max: number;
  color: string;
  actionHint: string;
}

export interface RiskScaleItem {
  score: number;
  label: string;
  desc: string;
}

export interface RiskMatrixConfig {
  id: string;
  version: string;
  name: string;
  description: string;
  isDemoMethod: boolean;
  thresholds: RiskMatrixThreshold[];
  likelihoodScale: RiskScaleItem[];
  severityScale: RiskScaleItem[];
}

export interface RiskCaseItem {
  id: string;
  caseNo: string;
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
  caseStatus: RiskCaseStatus;
  isDemoData: boolean;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

export interface RiskHazardItem {
  id: string;
  caseId: string;
  stepNo: number;
  workStep: string;
  hazardType: string;
  hazardDescription: string;
  potentialConsequence: string;
}

export interface RiskControlItem {
  id: string;
  caseId: string;
  controlPhase: ControlPhase;
  hierarchyLevel: ControlHierarchyLevel;
  description: string;
  ownerName: string;
  implementationStatus: ControlImplStatus;
}

export interface RiskAssessmentVersionItem {
  id: string;
  caseId: string;
  versionNo: number;
  assessmentStage: AssessmentStage;
  likelihood: number;
  severity: number;
  riskScore: number;
  riskLevel: RiskMatrixLevel;
  rationale: string;
  controlsSummary: string;
  assessorName: string;
  assessedDate: string;
  methodVersion: string;
  verificationStatus: AssessmentVerificationStatus;
  isVerifiedPostImprovement: boolean;
}

export interface RiskAssessmentDataset {
  matrixConfig: RiskMatrixConfig;
  cases: RiskCaseItem[];
  hazards: RiskHazardItem[];
  controls: RiskControlItem[];
  assessments: RiskAssessmentVersionItem[];
}

export const RISK_CASE_STATUS_LABELS: Record<RiskCaseStatus, { label: string; color: string }> = {
  PENDING_ASSESSMENT: { label: '待評估', color: 'grey-7' },
  PENDING_IMPROVEMENT: { label: '待改善', color: 'negative' },
  IN_PROGRESS: { label: '改善中', color: 'amber-9' },
  PENDING_REASSESSMENT: { label: '待複評', color: 'deep-orange-7' },
  COMPLETED: { label: '已完成', color: 'positive' },
};

export const RISK_LEVEL_META: Record<
  RiskMatrixLevel,
  { label: string; color: string; bg: string; textColor: string }
> = {
  LOW: { label: '低風險', color: '#15803D', bg: '#DCFCE7', textColor: '#166534' },
  MEDIUM: { label: '中風險', color: '#CA8A04', bg: '#FEF9C3', textColor: '#854D0E' },
  HIGH: { label: '高風險', color: '#EA580C', bg: '#FFEDD5', textColor: '#9A3412' },
  CRITICAL: { label: '極高風險', color: '#DC2626', bg: '#FEE2E2', textColor: '#991B1B' },
};

export const CONTROL_HIERARCHY_LABELS: Record<ControlHierarchyLevel, string> = {
  ELIMINATION: '消除',
  SUBSTITUTION: '取代',
  ENGINEERING: '工程控制',
  ADMINISTRATIVE: '行政管理',
  PPE: '個人防護具',
};

export const ASSESSMENT_STAGE_LABELS: Record<AssessmentStage, string> = {
  INITIAL: '初始評估',
  INTERIM: '階段追蹤評估',
  REASSESSMENT: '改善後複評',
};

export const VERIFICATION_STATUS_LABELS: Record<AssessmentVerificationStatus, { label: string; color: string }> = {
  VERIFIED: { label: '已驗證', color: 'positive' },
  PENDING_REVIEW: { label: '待複評確認', color: 'warning' },
  UNVERIFIED: { label: '未驗證（改善中）', color: 'grey-7' },
};

export const DEFAULT_MATRIX_THRESHOLDS: RiskMatrixThreshold[] = [
  { level: 'LOW', label: '低風險', min: 1, max: 4, color: '#15803D', actionHint: '維持現行標準作業與自主檢查' },
  { level: 'MEDIUM', label: '中風險', min: 5, max: 9, color: '#CA8A04', actionHint: '落實既有防護並定期巡檢追蹤' },
  { level: 'HIGH', label: '高風險', min: 10, max: 16, color: '#EA580C', actionHint: '限期工程／管理改善並經工安複評' },
  { level: 'CRITICAL', label: '極高風險', min: 17, max: 25, color: '#DC2626', actionHint: '原則禁止逕行施工，應優先消除或工程控制後複評' },
];

export function calculateRiskScore(likelihood: number, severity: number): number {
  const l = Math.min(5, Math.max(1, Math.round(likelihood)));
  const s = Math.min(5, Math.max(1, Math.round(severity)));
  return l * s;
}

export function classifyRiskLevel(
  score: number,
  thresholds: RiskMatrixThreshold[] = DEFAULT_MATRIX_THRESHOLDS
): RiskMatrixLevel {
  for (const t of thresholds) {
    if (score >= t.min && score <= t.max) {
      return t.level;
    }
  }
  if (score >= 17) return 'CRITICAL';
  if (score >= 10) return 'HIGH';
  if (score >= 5) return 'MEDIUM';
  return 'LOW';
}

export function getCaseAssessmentsSorted(
  caseId: string,
  assessments: RiskAssessmentVersionItem[]
): RiskAssessmentVersionItem[] {
  return assessments
    .filter((a) => a.caseId === caseId)
    .sort((a, b) => a.versionNo - b.versionNo);
}

export function getInitialAssessment(
  caseId: string,
  assessments: RiskAssessmentVersionItem[]
): RiskAssessmentVersionItem | null {
  const list = getCaseAssessmentsSorted(caseId, assessments);
  return list.find((a) => a.assessmentStage === 'INITIAL') ?? list[0] ?? null;
}

/**
 * Strictly returns ONLY a verified post-improvement reassessment.
 * Pending-review or unverified interim assessments NEVER qualify as verified risk reduction!
 */
export function getLatestVerifiedPostAssessment(
  caseId: string,
  assessments: RiskAssessmentVersionItem[]
): RiskAssessmentVersionItem | null {
  const list = getCaseAssessmentsSorted(caseId, assessments);
  const verifiedPost = list.filter(
    (a) => a.isVerifiedPostImprovement && a.verificationStatus === 'VERIFIED'
  );
  return verifiedPost.length > 0 ? verifiedPost[verifiedPost.length - 1] : null;
}

/**
 * Returns the latest unverified / pending-review draft assessment (for transparent display without counting as lowered).
 */
export function getLatestPendingAssessment(
  caseId: string,
  assessments: RiskAssessmentVersionItem[]
): RiskAssessmentVersionItem | null {
  const list = getCaseAssessmentsSorted(caseId, assessments);
  const latest = list[list.length - 1];
  if (!latest || latest.assessmentStage === 'INITIAL') return null;
  if (latest.isVerifiedPostImprovement && latest.verificationStatus === 'VERIFIED') return null;
  return latest;
}

/**
 * Builds a non-sensitive Taiwanese OSH regulation query string for AI Regulation Lookup integration.
 */
export function buildRiskRegulationQuery(
  riskCase: Pick<RiskCaseItem, 'workItem' | 'hazardType'>,
  hazards: Array<Pick<RiskHazardItem, 'hazardType'>> = []
): string {
  const work = riskCase.workItem;
  if (/施工架|鷹架/.test(work)) {
    return '施工架工作臺寬度、踏板縫隙、護欄與高處墜落防護有哪些法規規定？';
  }
  if (/易踏穿|屋頂/.test(work)) {
    return '2027 易踏穿屋頂作業風險評估與通報，以及現行屋頂作業防踏穿踏板與安全網規定？';
  }
  if (/吊掛|起重/.test(work)) {
    return '大型起重機吊掛作業安全防護、人員資格與管制區域規定是什麼？';
  }
  if (/局限空間|缺氧/.test(work)) {
    return '局限空間及缺氧作業之通風、氣體測定、監視人員與防護規定？';
  }
  if (/臨時用電|電氣/.test(work)) {
    return '臨時用電漏電斷路器、感電防止及斷電上鎖掛牌第57條規定？';
  }
  if (/動火|電焊/.test(work)) {
    return '電焊及動火作業防火隔離、自動電擊防止裝置與安全規定？';
  }
  if (/開挖|擋土/.test(work)) {
    return '深開挖作業擋土支撐、邊坡防護與露天開挖作業主管規定？';
  }
  if (/堆高機/.test(work)) {
    return '堆高機作業駕駛座安全帶、人員引導及車輛機械第116條安全規定？';
  }
  if (/化學品/.test(work)) {
    return '危害性化學品處置、緊急沖淋設備與教育訓練增列時數規定？';
  }
  if (/高溫|熱危害/.test(work)) {
    return '戶外高氣溫熱危害預防措施與勞工休息補水規定？';
  }
  const extraHazard = hazards[0]?.hazardType || riskCase.hazardType;
  return `${work}涉及${extraHazard}時，台灣職業安全衛生法規有哪些必要防護措施？`;
}

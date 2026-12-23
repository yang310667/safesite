export type Role = 'ADMIN' | 'EHS_OFFICER' | 'CONTRACTOR' | 'MANAGER';

export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export interface BaseEntity {
  id: string;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
  status: string;
}

export interface User {
  id: string;
  username: string;
  displayName: string;
  title: string;
  role: Role;
  email: string;
  phone: string;
  contractorId?: string;
  department: string;
}

export interface ConstructionSite extends BaseEntity {
  code: string;
  name: string;
  location: string;
  clientName: string;
  projectManager: string;
  ehsLead: string;
  startDate: string;
  expectedEndDate: string;
  status: 'ACTIVE' | 'PAUSED' | 'COMPLETED';
}

export interface WorkZone extends BaseEntity {
  siteId: string;
  code: string;
  name: string;
  building: string;
  floorOrArea: string;
  riskProfile: RiskLevel;
  zoneSupervisor: string;
  status: 'ACTIVE' | 'RESTRICTED' | 'CLOSED';
}

export type ContractorTier = 'PRIMARY' | 'SUB_TIER_1' | 'SUB_TIER_2';
export type ContractorStatus = 'ACTIVE' | 'WARNING' | 'SUSPENDED' | 'COMPLETED';
export type HazardNotifyStatus = 'COMPLETED' | 'PENDING' | 'EXPIRED';

export interface Contractor extends BaseEntity {
  siteId: string;
  code: string;
  companyName: string;
  taxId: string;
  tier: ContractorTier;
  parentContractorId: string | null;
  representative: string;
  safetyContact: string;
  phone: string;
  email: string;
  workScope: string;
  zoneIds: string[];
  contractStartDate: string;
  contractEndDate: string;
  hazardNotificationStatus: HazardNotifyStatus;
  status: ContractorStatus;
}

export type WorkerEntryStatus =
  | 'QUALIFIED'
  | 'PENDING_DOCS'
  | 'PENDING_REVIEW'
  | 'EXPIRED'
  | 'SUSPENDED';

export interface Worker extends BaseEntity {
  siteId: string;
  employeeCode: string;
  name: string;
  contractorId: string;
  trade: string;
  zoneId: string;
  phone: string;
  bloodType?: string;
  emergencyContact: string;
  entryStatus: WorkerEntryStatus;
  isOnSite: boolean;
  todayCheckInAt: string | null;
  todayCheckOutAt: string | null;
  qrToken: string;
  status: WorkerEntryStatus;
}

export type QualificationCategory = 'CERTIFICATE' | 'TRAINING';

export interface QualificationRule {
  id: string;
  code: string;
  name: string;
  category: QualificationCategory;
  requiresExpiry: boolean;
  defaultValidDays: number | null;
  expiringAlertDays: number;
  requiredForPermitTypes: PermitWorkType[];
  description: string;
  isDemoConfigurable: boolean;
}

export type CertificateStatus = 'VALID' | 'EXPIRING_SOON' | 'EXPIRED' | 'PENDING_VERIFY';

export interface WorkerCertificate extends BaseEntity {
  workerId: string;
  ruleId: string;
  certificateName: string;
  certificateNo: string;
  issuer: string;
  issuedDate: string;
  expiryDate: string | null;
  status: CertificateStatus;
}

export type TrainingStatus = 'COMPLETED' | 'PENDING' | 'EXPIRED';

export interface TrainingRecord extends BaseEntity {
  workerId: string;
  ruleId: string;
  courseName: string;
  trainer: string;
  completedDate: string | null;
  expiryDate: string | null;
  hours: number;
  status: TrainingStatus;
}

export interface HazardNotification extends BaseEntity {
  siteId: string;
  code: string;
  contractorId: string;
  zoneId: string;
  workLocation: string;
  workContent: string;
  hazards: string[];
  protectiveMeasures: string[];
  notifiedDate: string;
  notifiedBy: string;
  contractorSignedBy: string | null;
  contractorSignedAt: string | null;
  status: 'DRAFT' | 'SIGNED' | 'EXPIRED';
}

export interface ToolboxMeeting extends BaseEntity {
  siteId: string;
  code: string;
  meetingDate: string;
  contractorId: string;
  zoneId: string;
  leaderName: string;
  dailyWorkItems: string;
  hazardsAndPrecautions: string;
  attendeeWorkerIds: string[];
  photoIds: string[];
  status: 'OPEN' | 'COMPLETED';
}

export interface CoordinationMeeting extends BaseEntity {
  siteId: string;
  code: string;
  meetingDate: string;
  chairperson: string;
  participatingContractorIds: string[];
  coordinationItems: string;
  crossWorkRisks: string;
  actionItems: {
    id: string;
    description: string;
    owner: string;
    dueDate: string;
    completed: boolean;
  }[];
  status: 'SCHEDULED' | 'COMPLETED';
}

export type PermitWorkType =
  | 'HOT_WORK'
  | 'WORK_AT_HEIGHT'
  | 'LIFTING'
  | 'CONFINED_SPACE'
  | 'EXCAVATION'
  | 'ELECTRICAL';

export type PermitStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'RETURNED'
  | 'REJECTED'
  | 'APPROVED'
  | 'IN_PROGRESS'
  | 'SUSPENDED'
  | 'PENDING_COMPLETION'
  | 'CLOSED'
  | 'CANCELLED'
  | 'OVERDUE';

export type ChecklistResult = 'PASS' | 'FAIL' | 'NA' | 'UNCHECKED';

export interface PermitChecklist {
  id: string;
  workType: PermitWorkType;
  itemCode: string;
  label: string;
  mandatory: boolean;
  result: ChecklistResult;
  remark: string;
}

export interface ChecklistTemplateItem {
  id: string;
  workType: PermitWorkType;
  itemCode: string;
  label: string;
  mandatory: boolean;
}

export interface PermitApproval {
  id: string;
  action:
    | 'SUBMIT'
    | 'APPROVE'
    | 'RETURN'
    | 'REJECT'
    | 'START'
    | 'SUSPEND'
    | 'RESUME'
    | 'SUBMIT_COMPLETION'
    | 'CONFIRM_CLOSE'
    | 'CANCEL'
    | 'MARK_OVERDUE';
  fromStatus: PermitStatus;
  toStatus: PermitStatus;
  actorName: string;
  actorRole: Role;
  timestamp: string;
  comment: string;
}

export interface WorkPermit extends BaseEntity {
  siteId: string;
  permitNo: string;
  title: string;
  workTypes: PermitWorkType[];
  contractorId: string;
  zoneId: string;
  locationDetail: string;
  startTime: string;
  endTime: string;
  supervisorName: string;
  supervisorPhone: string;
  workerIds: string[];
  workDescription: string;
  potentialHazards: string;
  safetyMeasures: string;
  emergencyMeasures: string;
  checklists: PermitChecklist[];
  approvals: PermitApproval[];
  completionRemark: string;
  completedAt: string | null;
  closedBy: string | null;
  status: PermitStatus;
}

export type InspectionItemResult = 'NORMAL' | 'ABNORMAL' | 'NA';

export interface InspectionCheckItem {
  id: string;
  category: DefectType;
  itemName: string;
  result: InspectionItemResult;
  abnormalDescription: string;
  linkedDefectId: string | null;
}

export interface SafetyInspection extends BaseEntity {
  siteId: string;
  inspectionNo: string;
  inspectionDate: string;
  inspectorName: string;
  zoneId: string;
  contractorId: string | null;
  inspectionType: 'DAILY_PATROL' | 'SPECIAL_HIGH_RISK' | 'JOINT_AUDIT' | 'PRE_WORK';
  items: InspectionCheckItem[];
  photoIds: string[];
  summary: string;
  status: 'DRAFT' | 'COMPLETED';
}

export type DefectType =
  | 'FALL_PROTECTION'
  | 'ELECTRICAL_HAZARD'
  | 'LIFTING_OPERATION'
  | 'HOT_WORK'
  | 'PPE'
  | 'SCAFFOLDING'
  | 'EQUIPMENT'
  | 'CHEMICAL'
  | 'CONFINED_SPACE'
  | 'HOUSEKEEPING';

export type DefectStatus =
  | 'REPORTED'
  | 'ASSIGNED'
  | 'IN_PROGRESS'
  | 'PENDING_REVIEW'
  | 'CLOSED';

export interface DefectImprovement {
  id: string;
  action:
    | 'REPORT'
    | 'ASSIGN'
    | 'START_FIX'
    | 'SUBMIT_FIX'
    | 'REVIEW_APPROVE'
    | 'REVIEW_REJECT';
  fromStatus: DefectStatus;
  toStatus: DefectStatus;
  actorName: string;
  actorRole: Role;
  timestamp: string;
  comment: string;
  photoIds?: string[];
}

export interface SafetyDefect extends BaseEntity {
  siteId: string;
  defectNo: string;
  foundDate: string;
  foundBy: string;
  zoneId: string;
  locationDetail: string;
  defectType: DefectType;
  description: string;
  beforePhotoIds: string[];
  potentialHazard: string;
  riskLevel: RiskLevel;
  immediateAction: string;
  immediateIsolationApplied: boolean;
  affectedWorkSuspended: boolean;
  contractorId: string;
  responsiblePerson: string;
  dueDate: string;
  improvementDescription: string;
  afterPhotoIds: string[];
  reviewResult: 'PENDING' | 'APPROVED' | 'REJECTED';
  reviewComment: string;
  closedAt: string | null;
  inspectionId: string | null;
  alertId: string | null;
  improvements: DefectImprovement[];
  status: DefectStatus;
}

export type AlertType =
  | 'NO_HELMET'
  | 'NO_VEST'
  | 'SUSPECTED_FALL_PPE'
  | 'LIFTING_ZONE_INTRUSION'
  | 'DANGER_ZONE_INTRUSION'
  | 'SMOKE_OR_FIRE';

export interface SafetyAlert extends BaseEntity {
  siteId: string;
  alertNo: string;
  occurredAt: string;
  cameraCode: string;
  zoneId: string;
  alertType: AlertType;
  confidence: number;
  snapshotLabel: string;
  riskLevel: RiskLevel;
  linkedDefectId: string | null;
  isSimulated: true;
  status: 'NEW' | 'ACKNOWLEDGED' | 'CONVERTED_TO_DEFECT' | 'RESOLVED';
}

export type SensorMetricType =
  | 'TEMPERATURE'
  | 'HUMIDITY'
  | 'PM25'
  | 'NOISE'
  | 'O2'
  | 'LEL'
  | 'H2S'
  | 'CO'
  | 'HEAT_INDEX';

export interface SensorDevice extends BaseEntity {
  siteId: string;
  deviceCode: string;
  name: string;
  zoneId: string;
  metricType: SensorMetricType;
  unit: string;
  currentValue: number;
  warningThreshold: number;
  criticalThreshold: number;
  thresholdDirection: 'ABOVE' | 'BELOW';
  isSimulated: true;
  status: 'ONLINE' | 'WARNING' | 'CRITICAL' | 'OFFLINE';
}

export interface SensorReading {
  id: string;
  sensorId: string;
  timestamp: string;
  value: number;
  isSimulated: true;
}

export type IncidentType =
  | 'INJURY'
  | 'FIRE'
  | 'ELECTRIC_SHOCK'
  | 'FALL'
  | 'CHEMICAL_SPILL'
  | 'NEAR_MISS'
  | 'OTHER';

export interface SafetyIncident extends BaseEntity {
  siteId: string;
  incidentNo: string;
  incidentType: IncidentType;
  occurredAt: string;
  zoneId: string;
  locationDetail: string;
  contractorId: string | null;
  summary: string;
  initialResponse: string;
  responsiblePerson: string;
  investigationAndActions: string;
  severity: RiskLevel;
  status: 'REPORTED' | 'INVESTIGATING' | 'CLOSED';
}

export interface EmergencyRollCall extends BaseEntity {
  siteId: string;
  incidentId: string;
  workerId: string;
  workerName: string;
  contractorId: string;
  zoneId: string;
  checkedAt: string | null;
  checkedBy: string | null;
  remark: string;
  status: 'SAFE' | 'UNCONFIRMED' | 'NEED_HELP';
}

export interface RiskAssessment extends BaseEntity {
  siteId: string;
  assessmentNo: string;
  zoneId: string;
  inputDescription: string;
  identifiedWorkTypes: PermitWorkType[];
  hazards: string[];
  initialLikelihood: number;
  initialSeverity: number;
  initialScore: number;
  protectiveMeasures: string[];
  residualLikelihood: number;
  residualSeverity: number;
  residualScore: number;
  manualChecksRequired: string[];
  linkedPermitId: string | null;
  isRuleBasedSimulation: true;
  status: 'DRAFT' | 'CONFIRMED' | 'CONVERTED';
}

export interface AuditLog {
  id: string;
  timestamp: string;
  actorName: string;
  actorRole: Role;
  module: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
}

export interface SafeSiteDatabase {
  schemaVersion: number;
  sites: ConstructionSite[];
  zones: WorkZone[];
  contractors: Contractor[];
  workers: Worker[];
  certificates: WorkerCertificate[];
  trainings: TrainingRecord[];
  qualificationRules: QualificationRule[];
  checklistTemplates: ChecklistTemplateItem[];
  hazardNotifications: HazardNotification[];
  toolboxMeetings: ToolboxMeeting[];
  coordinationMeetings: CoordinationMeeting[];
  permits: WorkPermit[];
  inspections: SafetyInspection[];
  defects: SafetyDefect[];
  alerts: SafetyAlert[];
  sensors: SensorDevice[];
  sensorReadings: SensorReading[];
  incidents: SafetyIncident[];
  rollCalls: EmergencyRollCall[];
  riskAssessments: RiskAssessment[];
  auditLogs: AuditLog[];
}

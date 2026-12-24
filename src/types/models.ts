export type Role =
  | 'ADMIN'
  | 'EHS_OFFICER'
  | 'CONTRACTOR'
  | 'MANAGER'
  | 'TIER1_CONTRACTOR_MANAGER'
  | 'TIER2_SAFETY_MANAGER'
  | 'TIER3_OWNER_MANAGER';

export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type WorkShift = 'DAY' | 'SWING' | 'NIGHT';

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
  managementTier?: SafetyManagementTierLevel;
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
  pipControlLevel?: 'GENERAL' | 'CONTROLLED' | 'RESTRICTED';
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
  shift?: WorkShift;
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

// ============================================================
// Day 2 Extended Work Types, Roles, Qualification & Training
// ============================================================

export type PermitWorkType =
  | 'LIFTING'
  | 'HOT_WORK'
  | 'ELECTRICAL'
  | 'CONFINED_SPACE'
  | 'FORKLIFT'
  | 'EXCAVATION'
  | 'WORK_AT_HEIGHT'
  | 'AERIAL_WORK_PLATFORM'
  | 'CHEMICAL_HANDLING'
  | 'GAS_CYLINDER_CHANGE';

export interface WorkType {
  id: PermitWorkType;
  code: string;
  name: string;
  enName: string;
  icon: string;
  color: string;
  riskLevel: RiskLevel;
  description: string;
}

export interface WorkRole {
  id: string;
  workType: PermitWorkType;
  code: string;
  name: string;
  description: string;
}

export type QualificationCategory = 'CERTIFICATE' | 'TRAINING' | 'SKILL_CERTIFICATION';

export interface QualificationRule {
  id: string;
  code: string;
  name: string;
  category: QualificationCategory;
  requiresExpiry: boolean;
  defaultValidDays: number | null;
  expiringAlertDays: number;
  requiredForPermitTypes: PermitWorkType[];
  // Day 2 role-level rule granularity + versioning
  workType?: PermitWorkType;
  workRoleId?: string;
  requiredCertificateCodes?: string[];
  requiredCourseIds?: string[];
  requiresSkillCertification?: boolean;
  otherConditions?: string[];
  effectiveFrom?: string;
  effectiveTo?: string | null;
  ruleVersion?: string;
  description: string;
  isDemoConfigurable: boolean;
}

export type QualificationStatusCode =
  | 'ELIGIBLE'
  | 'MISSING_CERTIFICATE'
  | 'TRAINING_INCOMPLETE'
  | 'EXAM_FAILED'
  | 'MISSING_CERTIFICATION'
  | 'EXPIRED'
  | 'PENDING_MANUAL_REVIEW'
  | 'NOT_ACQUIRED';

export interface QualificationEvaluation {
  workerId: string;
  workType: PermitWorkType;
  workRoleId: string;
  eligible: boolean;
  status: QualificationStatusCode;
  missingRequirements: string[];
  warnings: string[];
  matchedRules: string[];
  evaluatedAt: string;
  ruleVersion: string;
}

export type CertificateStatus = 'VALID' | 'EXPIRING_SOON' | 'EXPIRED' | 'PENDING_VERIFY';

export interface WorkerCertificate extends BaseEntity {
  workerId: string;
  ruleId: string;
  certificateCode?: string;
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
  courseId?: string;
  courseName: string;
  trainer: string;
  completedDate: string | null;
  expiryDate: string | null;
  hours: number;
  status: TrainingStatus;
}

export type TrainingCourseStatus = 'OPEN' | 'IN_SESSION' | 'COMPLETED' | 'ARCHIVED';

export interface TrainingCourse extends BaseEntity {
  siteId: string;
  courseCode: string;
  courseName: string;
  workType: PermitWorkType;
  workRoleIds: string[];
  prerequisites: string[];
  classroomRequired: boolean;
  classroomHours: number;
  practicalRequired: boolean;
  practicalHours: number;
  passingScore: number;
  requiresExpiry: boolean;
  defaultValidDays: number | null;
  courseDate: string;
  instructor: string;
  ruleVersion: string;
  status: TrainingCourseStatus;
}

export type TrainingEnrollmentStatus =
  | 'PENDING_ELIGIBILITY'
  | 'PENDING_CLASS'
  | 'IN_TRAINING'
  | 'PENDING_EXAM'
  | 'EXAM_FAILED'
  | 'PASSED'
  | 'CERTIFIED'
  | 'SUSPENDED'
  | 'EXPIRED';

export interface TrainingEnrollment extends BaseEntity {
  courseId: string;
  workerId: string;
  workRoleId: string;
  enrolledAt: string;
  eligibilityReviewedBy: string | null;
  eligibilityReviewedAt: string | null;
  eligibilityRemark: string;
  ruleVersion: string;
  status: TrainingEnrollmentStatus;
}

export interface TrainingAttendance extends BaseEntity {
  enrollmentId: string;
  courseId: string;
  workerId: string;
  sessionType: 'CLASSROOM' | 'PRACTICAL';
  attendedDate: string;
  hoursCompleted: number;
  instructorSignOff: string;
  status: 'ATTENDED' | 'ABSENT';
}

export interface TrainingAssessment extends BaseEntity {
  enrollmentId: string;
  courseId: string;
  workerId: string;
  examDate: string;
  writtenScore: number;
  practicalScore: number | null;
  passingScoreSnapshot: number;
  passed: boolean;
  evaluatorName: string;
  remark: string;
  ruleVersion: string;
  status: 'CONFIRMED' | 'PENDING_CONFIRM';
}

export type SkillCertificationStatus = 'ACTIVE' | 'SUSPENDED' | 'EXPIRED' | 'PENDING_APPROVAL';

export interface SkillCertification extends BaseEntity {
  certNo: string;
  workerId: string;
  workType: PermitWorkType;
  workRoleId: string;
  courseId: string;
  enrollmentId: string;
  assessmentId: string;
  examScoreSnapshot: number;
  certifiedDate: string;
  expiryDate: string | null;
  approverName: string;
  badgeCode: string;
  ruleVersion: string;
  status: SkillCertificationStatus;
}

// ============================================================
// Day 2 Three-Tier Safety Management
// ============================================================

export type SafetyManagementTierLevel = 'TIER_1' | 'TIER_2' | 'TIER_3';

export interface SafetyManagementTier {
  level: SafetyManagementTierLevel;
  title: string;
  roleTitle: string;
  responsibilities: string[];
}

export interface StaffingRatioRule extends BaseEntity {
  siteId: string;
  tier: SafetyManagementTierLevel;
  zoneId: string; // 'ALL' or specific zone
  shift: WorkShift | 'ALL';
  workersPerManager: number;
  countingScope: string;
  effectiveDate: string;
  ruleVersion: string;
  isDemoSimplifiedFormula: true;
  status: 'ACTIVE' | 'INACTIVE';
}

export interface SafetyStaffAssignment extends BaseEntity {
  siteId: string;
  tier: SafetyManagementTierLevel;
  personId: string; // unique person identifier to prevent double counting
  personName: string;
  title: string;
  organization: string;
  contractorId: string | null;
  zoneId: string;
  shift: WorkShift;
  dutyDate: string;
  isOnDuty: boolean;
  status: 'ACTIVE' | 'OFF_DUTY';
}

// ============================================================
// Day 2 Access Card, Daily Work, Night Work & PIP (P1 Models Ready)
// ============================================================

export type AccessCardType =
  | 'GENERAL_WORK'
  | 'TEMPORARY_WORK'
  | 'EMERGENCY_REPAIR'
  | 'GUEST'
  | 'VISITOR';

export interface AccessRule extends BaseEntity {
  cardType: AccessCardType;
  name: string;
  allowedZoneIds: string[];
  maxValidDays: number;
  applicationLimitPerMonth: number | null;
  requiresGeneralTraining: boolean;
  requiresDailyTbm: boolean;
  requiredDocuments: string[];
  escortRequired: boolean;
  approvalSteps: string[];
  effectiveDate: string;
  ruleVersion: string;
  status: 'ACTIVE' | 'INACTIVE';
}

export interface AccessCard extends BaseEntity {
  cardNo: string;
  workerId: string;
  cardType: AccessCardType;
  allowedZoneIds: string[];
  validFrom: string;
  validTo: string;
  documentsVerified: boolean;
  ppeConfirmed: boolean;
  escortName: string | null;
  entryRestricted: boolean;
  restrictionReason: string;
  ruleVersion: string;
  status: 'ACTIVE' | 'EXPIRED' | 'SUSPENDED' | 'PENDING';
}

export interface AccessCardApplication extends BaseEntity {
  applicationNo: string;
  workerId: string;
  contractorId: string;
  cardType: AccessCardType;
  requestedZoneIds: string[];
  validFrom: string;
  validTo: string;
  reviewerName: string | null;
  reviewComment: string;
  ruleVersion: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
}

export interface AccessEvaluation {
  workerId: string;
  status: 'ELIGIBLE' | 'INELIGIBLE' | 'PENDING_MANUAL_REVIEW';
  reasons: string[];
  warnings: string[];
  cardNo: string | null;
  cardType: AccessCardType | null;
  evaluatedAt: string;
  ruleVersion: string;
}

export interface DailyWorkPlan extends BaseEntity {
  siteId: string;
  workDate: string;
  zoneId: string;
  contractorId: string;
  shift: WorkShift;
  plannedWorkers: number;
  permitIds: string[];
  tbmId: string | null;
  status: 'PLANNED' | 'ACTIVE' | 'COMPLETED';
}

export interface ExitConfirmation {
  workerId: string;
  workerName: string;
  confirmedExit: boolean;
  confirmedAt: string | null;
  confirmedBy: string | null;
}

export interface NightWorkApplication extends BaseEntity {
  siteId: string;
  applicationNo: string;
  workDate: string;
  zoneId: string;
  contractorId: string;
  startTime: string;
  endTime: string;
  managerInCharge: string;
  workerIds: string[];
  exitConfirmations: ExitConfirmation[];
  finalConfirmedBy: string | null;
  finalConfirmedAt: string | null;
  ruleVersion: string;
  status: 'PENDING_APPROVAL' | 'APPROVED' | 'IN_PROGRESS' | 'PENDING_EXIT_CONFIRM' | 'CLOSED';
}

export interface InformationProtectionRule extends BaseEntity {
  siteId: string;
  zoneId: string;
  controlLevel: 'GENERAL' | 'CONTROLLED' | 'RESTRICTED';
  cameraAllowedWithAuth: boolean;
  personalPhoneProhibited: boolean;
  watermarkRequired: boolean;
  effectiveDate: string;
  ruleVersion: string;
  status: 'ACTIVE';
}

export interface AttachmentAuthorization extends BaseEntity {
  mediaId: string;
  entityType: 'SafetyDefect' | 'SafetyInspection' | 'ToolboxMeeting';
  entityId: string;
  sourceType: 'AUTHORIZED_DEVICE' | 'EHS_CAMERA' | 'NO_PHOTO_TEXT_ONLY';
  sensitivityLevel: 'INTERNAL' | 'CONFIDENTIAL' | 'RESTRICTED';
  uploadedBy: string;
  authorizedBy: string | null;
  accessRoles: Role[];
  status: 'AUTHORIZED' | 'PENDING_AUTH' | 'REVOKED';
}

export interface ViolationRecord extends BaseEntity {
  siteId: string;
  violationNo: string;
  category: 'SAFETY_RULE' | 'PIP_INFO_SECURITY' | 'ACCESS_CONTROL';
  occurredAt: string;
  zoneId: string;
  contractorId: string;
  workerId: string | null;
  description: string;
  investigator: string;
  reviewHistory: Array<{
    timestamp: string;
    actorName: string;
    action: string;
    comment: string;
  }>;
  status: 'REPORTED' | 'INVESTIGATING' | 'PENDING_REVIEW' | 'CLOSED';
}

export type ActionItemCategory =
  | 'QUALIFICATION_MISSING'
  | 'TRAINING_INCOMPLETE'
  | 'PTW_PENDING_APPROVAL'
  | 'STAFFING_SHORTAGE'
  | 'CRITICAL_DEFECT_OPEN'
  | 'DEFECT_OVERDUE'
  | 'ACCESS_CARD_EXPIRED'
  | 'NIGHT_WORK_EXIT_PENDING';

export interface ActionItem {
  id: string;
  dedupKey: string;
  category: ActionItemCategory;
  priority: 'CRITICAL' | 'HIGH' | 'MEDIUM';
  title: string;
  description: string;
  zoneId: string;
  zoneLabel: string;
  responsibleUnit: string;
  dueDate: string | null;
  route: string;
  query?: Record<string, string>;
}

// ============================================================
// Existing Core Modules (Hazard, TBM, Coordination, PTW, Defect, etc.)
// ============================================================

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
  shift?: WorkShift;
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

export interface PermitWorkerAssignment {
  workerId: string;
  workType: PermitWorkType;
  workRoleId: string;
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
  ruleVersionSnapshot?: string;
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
  workerAssignments?: PermitWorkerAssignment[];
  qualificationSnapshots?: QualificationEvaluation[];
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
  // Day 2 Collections
  workTypes: WorkType[];
  workRoles: WorkRole[];
  trainingCourses: TrainingCourse[];
  trainingEnrollments: TrainingEnrollment[];
  trainingAttendances: TrainingAttendance[];
  trainingAssessments: TrainingAssessment[];
  skillCertifications: SkillCertification[];
  staffingRatioRules: StaffingRatioRule[];
  safetyStaffAssignments: SafetyStaffAssignment[];
  accessRules: AccessRule[];
  accessCards: AccessCard[];
  accessCardApplications: AccessCardApplication[];
  dailyWorkPlans: DailyWorkPlan[];
  nightWorkApplications: NightWorkApplication[];
  informationProtectionRules: InformationProtectionRule[];
  attachmentAuthorizations: AttachmentAuthorization[];
  violationRecords: ViolationRecord[];
  // Existing Collections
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

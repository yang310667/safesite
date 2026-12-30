export type SystemRoleCode =
  | 'SUPER_ADMIN'
  | 'REGION_ADMIN'
  | 'SAFETY_OFFICER'
  | 'CONTRACTOR'
  | 'GENERAL_USER'
  | 'VIEWER'
  | 'DEMO_GUEST';

export type RegionCode = 'NORTH' | 'CENTRAL' | 'SOUTH';

export interface RegionInfo {
  id: RegionCode;
  code: RegionCode;
  name: string;
  siteId: string;
  siteName: string;
  siteLocation: string;
  description: string;
  status: string;
}

export interface ProjectInfo {
  id: string;
  regionId: RegionCode;
  code: string;
  name: string;
  location: string;
  status: string;
  isDemo: boolean;
}

export interface PermissionItem {
  code: string;
  category:
    | 'PAGE_ACCESS'
    | 'DATA_READ'
    | 'DATA_CREATE'
    | 'DATA_UPDATE'
    | 'CASE_APPROVE'
    | 'REPORT_EXPORT'
    | 'SYSTEM_SETTINGS';
  name: string;
  description: string;
}

export interface RoleSafetyTierMapping {
  roleCode: SystemRoleCode;
  iamRoleName: string;
  safetyTierCode: string;
  safetyTierName: string;
  businessResponsibility: string;
  isDemoOnly: boolean;
}

export interface RbacRoleInfo {
  code: SystemRoleCode;
  name: string;
  description: string;
  permissions: string[];
}

export interface RbacMatrixResponse {
  roles: RbacRoleInfo[];
  permissions: PermissionItem[];
  safetyTierMappings: RoleSafetyTierMapping[];
  regions: RegionInfo[];
  projects: ProjectInfo[];
}

export interface LoginLogItem {
  id: string;
  userId: string | null;
  username: string;
  roleCode: string;
  regionId: string | null;
  projectId: string | null;
  result: 'SUCCESS' | 'FAILED' | 'LOCKED' | 'DISABLED' | 'REGION_DENIED';
  failureReason: string;
  ipAddress: string;
  userAgent: string;
  isDemo: boolean;
  createdAt: string;
}

export interface IamAuditLogItem {
  id: string;
  actorUserId: string | null;
  actorUsername: string;
  actorRole: string;
  regionId: string | null;
  module: string;
  action: string;
  targetType: string;
  targetId: string | null;
  result: 'SUCCESS' | 'DENIED' | 'FAILED';
  ipAddress: string;
  detail: string;
  createdAt: string;
}

export interface PasswordResetResponse {
  ok: boolean;
  reset: true;
  mode: 'ONE_TIME_TOKEN' | 'DIRECT_TEMP_PASSWORD';
  resetToken?: string;
  expiresAt?: string;
}

export interface AuthUserProfile {
  id: string;
  username: string;
  displayName: string;
  companyName: string;
  contractorId: string | null;
  roleCode: SystemRoleCode;
  roleName: string;
  safetyTierCode?: string;
  safetyTierName?: string;
  primaryRegionId: RegionCode;
  primaryRegionName: string;
  primarySiteId: string;
  primarySiteName: string;
  assignedRegionIds: RegionCode[];
  assignedProjectIds?: string[];
  status: 'ACTIVE' | 'DISABLED';
  isDemo: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PersistedAuthSession {
  token: string;
  expiresAt: string;
  user: AuthUserProfile;
  authorizedRegions: RegionInfo[];
  activeRegion: RegionInfo;
  permissions: string[];
}

export const SYSTEM_ROLE_META: Record<
  SystemRoleCode,
  { label: string; shortLabel: string; color: string; description: string; safetyTierLabel: string }
> = {
  SUPER_ADMIN: {
    label: '系統管理員',
    shortLabel: '系統管理員',
    color: 'deep-purple-8',
    description: '全區域系統、帳號及權限管理',
    safetyTierLabel: '資訊系統治理層（非單一業務層級）',
  },
  REGION_ADMIN: {
    label: '區域管理員',
    shortLabel: '區域管理員',
    color: 'indigo-8',
    description: '所授權區域及工地帳號與安全管理',
    safetyTierLabel: '第二級：區域安全管理中心主管',
  },
  SAFETY_OFFICER: {
    label: '工安人員',
    shortLabel: '工安人員',
    color: 'primary',
    description: '巡檢、風險評估、缺失及安全管理',
    safetyTierLabel: '第二級：安全管理中心／專任工安人員',
  },
  CONTRACTOR: {
    label: '承攬商',
    shortLabel: '承攬商',
    color: 'amber-9',
    description: '所屬公司人員、照片及改善案件',
    safetyTierLabel: '第一級：主承攬商／協力商安全窗口',
  },
  GENERAL_USER: {
    label: '一般人員',
    shortLabel: '一般人員',
    color: 'teal-7',
    description: 'AI 工安快查、個人進場資訊',
    safetyTierLabel: '現場作業人員（非管理職）',
  },
  VIEWER: {
    label: '唯讀督導',
    shortLabel: '唯讀督導',
    color: 'blue-grey-7',
    description: '僅可唯讀檢視授權區域內容與報表',
    safetyTierLabel: '第三級：業主安全衛生環境督導（唯讀）',
  },
  DEMO_GUEST: {
    label: 'Demo 訪客',
    shortLabel: 'Demo 訪客',
    color: 'orange-8',
    description: '隔離的示範資料及受控示範操作',
    safetyTierLabel: '示範沙盒體驗（非正式業務角色）',
  },
};

export const REGION_FALLBACK_LIST: RegionInfo[] = [
  {
    id: 'NORTH',
    code: 'NORTH',
    name: '北區',
    siteId: 'SITE-FAB-X1',
    siteName: '新竹先進製程晶圓廠新建工程 (Fab-X1)',
    siteLocation: '新竹科學園區擴建基地北側 B2 區',
    description: '北區主廠房潔淨室棟、動力廠務棟與化學品供應區',
    status: 'ACTIVE',
  },
  {
    id: 'CENTRAL',
    code: 'CENTRAL',
    name: '中區',
    siteId: 'SITE-CENTRAL-FAB2',
    siteName: '台中精密封測與廠務擴建工程 (Fab-C2)',
    siteLocation: '中部科學園區后里基地 C3 區',
    description: '中區封裝無塵廠房、冰水機房與戶外管橋吊裝區',
    status: 'ACTIVE',
  },
  {
    id: 'SOUTH',
    code: 'SOUTH',
    name: '南區',
    siteId: 'SITE-SOUTH-FAB3',
    siteName: '台南先進微影廠房統包工程 (Fab-S3)',
    siteLocation: '南部科學園區特定區南側 S1 區',
    description: '南區微影主棟、純廢水廠務與地下深開挖基礎區',
    status: 'ACTIVE',
  },
];

export const PROJECT_FALLBACK_LIST: ProjectInfo[] = [
  {
    id: 'SITE-FAB-X1',
    regionId: 'NORTH',
    code: 'PRJ-N-01',
    name: '新竹先進製程晶圓廠新建工程 (Fab-X1)',
    location: '新竹科學園區擴建基地北側 B2 區',
    status: 'ACTIVE',
    isDemo: true,
  },
  {
    id: 'SITE-FAB-X2',
    regionId: 'NORTH',
    code: 'PRJ-N-02',
    name: '新竹動力廠務與純水系統二期工程 (Fab-X2)',
    location: '新竹科學園區擴建基地北側 B4 區',
    status: 'ACTIVE',
    isDemo: true,
  },
  {
    id: 'SITE-CENTRAL-FAB2',
    regionId: 'CENTRAL',
    code: 'PRJ-C-01',
    name: '台中精密封測與廠務擴建工程 (Fab-C2)',
    location: '中部科學園區后里基地 C3 區',
    status: 'ACTIVE',
    isDemo: true,
  },
  {
    id: 'SITE-CENTRAL-C3',
    regionId: 'CENTRAL',
    code: 'PRJ-C-02',
    name: '台中冰水機房與戶外管橋工程 (Fab-C3)',
    location: '中部科學園區后里基地 C5 區',
    status: 'ACTIVE',
    isDemo: true,
  },
  {
    id: 'SITE-SOUTH-FAB3',
    regionId: 'SOUTH',
    code: 'PRJ-S-01',
    name: '台南先進微影廠房統包工程 (Fab-S3)',
    location: '南部科學園區特定區南側 S1 區',
    status: 'ACTIVE',
    isDemo: true,
  },
  {
    id: 'SITE-SOUTH-S4',
    regionId: 'SOUTH',
    code: 'PRJ-S-02',
    name: '台南超純水與特氣供應棟工程 (Fab-S4)',
    location: '南部科學園區特定區南側 S3 區',
    status: 'ACTIVE',
    isDemo: true,
  },
];

// Publicly documented Demo credentials (Non-Admin sandbox accounts ONLY; NEVER formal credentials)
export const DEMO_REGION_CREDENTIALS: Record<
  RegionCode,
  { username: string; password: string; regionLabel: string; siteSummary: string }
> = {
  NORTH: {
    username: 'demo_north',
    password: 'SafeSiteDemo123!',
    regionLabel: '北區',
    siteSummary: '新竹先進製程晶圓廠 (Fab-X1)',
  },
  CENTRAL: {
    username: 'demo_central',
    password: 'SafeSiteDemo123!',
    regionLabel: '中區',
    siteSummary: '台中精密封測擴建工程 (Fab-C2)',
  },
  SOUTH: {
    username: 'demo_south',
    password: 'SafeSiteDemo123!',
    regionLabel: '南區',
    siteSummary: '台南先進微影廠房統包 (Fab-S3)',
  },
};

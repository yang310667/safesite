export type SystemRoleCode =
  | 'SUPER_ADMIN'
  | 'REGION_ADMIN'
  | 'SAFETY_OFFICER'
  | 'CONTRACTOR'
  | 'VIEWER';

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

export interface AuthUserProfile {
  id: string;
  username: string;
  displayName: string;
  companyName: string;
  contractorId: string | null;
  roleCode: SystemRoleCode;
  roleName: string;
  primaryRegionId: RegionCode;
  primaryRegionName: string;
  primarySiteId: string;
  primarySiteName: string;
  assignedRegionIds: RegionCode[];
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
  { label: string; shortLabel: string; color: string; description: string }
> = {
  SUPER_ADMIN: {
    label: '平台管理員',
    shortLabel: '平台管理員',
    color: 'deep-purple-8',
    description: '可管理全部區域與系統帳號生命週期',
  },
  REGION_ADMIN: {
    label: '區域管理員',
    shortLabel: '區域管理員',
    color: 'indigo-8',
    description: '僅管理授權區域之帳號與工安作業',
  },
  SAFETY_OFFICER: {
    label: '工安管理人員',
    shortLabel: '工安管理員',
    color: 'primary',
    description: '操作授權工地之風險評估、人員、巡檢與改善紀錄',
  },
  CONTRACTOR: {
    label: '承攬商',
    shortLabel: '承攬商',
    color: 'amber-9',
    description: '僅查看及操作自身公司被授權之資料',
  },
  VIEWER: {
    label: '唯讀使用者',
    shortLabel: '唯讀督導',
    color: 'blue-grey-7',
    description: '僅可唯讀檢視授權區域與報表',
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

// Publicly documented Demo credentials (Non-Admin SAFETY_OFFICER sandbox accounts ONLY)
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

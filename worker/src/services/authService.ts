import type {
  AuthAuditLogRecord,
  AuthDataStore,
  LoginLogRecord,
  PermissionRecord,
  ProjectRecord,
  RegionCode,
  RegionRecord,
  RoleRecord,
  RoleSafetyTierMappingRecord,
  SessionRecord,
  SystemRoleCode,
  UserInternalRecord,
  UserPublicDto,
  UserRegionAssignmentRecord,
  UserScopeRecord,
} from '../repositories/authRepository';
import {
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  verifyPassword,
} from './authCrypto';

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const RESET_TOKEN_TTL_MS = 30 * 60 * 1000; // 30 minutes
const LOGIN_FAIL_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const LOGIN_FAIL_MAX_ATTEMPTS = 5;

const VALID_ROLES = new Set<SystemRoleCode>([
  'SUPER_ADMIN',
  'REGION_ADMIN',
  'SAFETY_OFFICER',
  'CONTRACTOR',
  'GENERAL_USER',
  'VIEWER',
  'DEMO_GUEST',
]);
const VALID_REGIONS = new Set<RegionCode>(['NORTH', 'CENTRAL', 'SOUTH']);

export const SYSTEM_ROLE_NAMES: Record<SystemRoleCode, string> = {
  SUPER_ADMIN: '系統管理員',
  REGION_ADMIN: '區域管理員',
  SAFETY_OFFICER: '工安人員',
  CONTRACTOR: '承攬商',
  GENERAL_USER: '一般人員',
  VIEWER: '唯讀督導',
  DEMO_GUEST: 'Demo 訪客',
};

export const REGION_NAMES: Record<RegionCode, string> = {
  NORTH: '北區',
  CENTRAL: '中區',
  SOUTH: '南區',
};

/**
 * Default fine-grained permissions per IAM role (used as authoritative baseline & fallback
 * even before migration 0022 is applied remotely).
 * Demo sessions (`isDemo = true`) NEVER receive formal admin/owner-KB permissions!
 */
export const DEFAULT_ROLE_PERMISSIONS: Record<SystemRoleCode, string[]> = {
  SUPER_ADMIN: [
    'ALL_REGIONS',
    'MANAGE_USERS',
    'RESET_PASSWORD',
    'MANAGE_SITE_SAFETY',
    'APPROVE_PTW',
    'VIEW_ALL',
    'PAGE_HOME',
    'PAGE_REGULATIONS',
    'PAGE_PHOTOS',
    'PAGE_CONTRACTORS',
    'PAGE_ATTENDANCE',
    'PAGE_RISK',
    'PAGE_SETTINGS',
    'PAGE_AUDIT',
    'DATA_READ_ALL_REGIONS',
    'DATA_READ_REGION',
    'DATA_READ_OWNER_KB',
    'DATA_CREATE_PHOTO',
    'DATA_CREATE_ATTENDANCE',
    'DATA_CREATE_RISK',
    'DATA_UPDATE_PHOTO',
    'DATA_UPDATE_RISK',
    'CASE_APPROVE',
    'REPORT_EXPORT',
    'SYSTEM_MANAGE_USERS',
    'SYSTEM_MANAGE_REGION_USERS',
    'SYSTEM_MANAGE_SETTINGS',
    'SYSTEM_VIEW_AUDIT',
  ],
  REGION_ADMIN: [
    'ASSIGNED_REGIONS',
    'MANAGE_REGION_USERS',
    'MANAGE_SITE_SAFETY',
    'APPROVE_PTW',
    'VIEW_ASSIGNED',
    'PAGE_HOME',
    'PAGE_REGULATIONS',
    'PAGE_PHOTOS',
    'PAGE_CONTRACTORS',
    'PAGE_ATTENDANCE',
    'PAGE_RISK',
    'PAGE_SETTINGS',
    'PAGE_AUDIT',
    'DATA_READ_REGION',
    'DATA_READ_OWNER_KB',
    'DATA_CREATE_PHOTO',
    'DATA_CREATE_ATTENDANCE',
    'DATA_CREATE_RISK',
    'DATA_UPDATE_PHOTO',
    'DATA_UPDATE_RISK',
    'CASE_APPROVE',
    'REPORT_EXPORT',
    'SYSTEM_MANAGE_REGION_USERS',
    'SYSTEM_VIEW_AUDIT',
  ],
  SAFETY_OFFICER: [
    'ASSIGNED_REGIONS',
    'MANAGE_SITE_SAFETY',
    'APPROVE_PTW',
    'VIEW_ASSIGNED',
    'PAGE_HOME',
    'PAGE_REGULATIONS',
    'PAGE_PHOTOS',
    'PAGE_CONTRACTORS',
    'PAGE_ATTENDANCE',
    'PAGE_RISK',
    'DATA_READ_REGION',
    'DATA_READ_OWNER_KB',
    'DATA_CREATE_PHOTO',
    'DATA_CREATE_ATTENDANCE',
    'DATA_CREATE_RISK',
    'DATA_UPDATE_PHOTO',
    'DATA_UPDATE_RISK',
    'CASE_APPROVE',
    'REPORT_EXPORT',
  ],
  CONTRACTOR: [
    'ASSIGNED_REGIONS',
    'OWN_CONTRACTOR_ONLY',
    'SUBMIT_PTW',
    'SUBMIT_DEFECT_FIX',
    'PAGE_HOME',
    'PAGE_REGULATIONS',
    'PAGE_PHOTOS',
    'PAGE_CONTRACTORS',
    'PAGE_ATTENDANCE',
    'PAGE_RISK',
    'DATA_READ_OWN_CONTRACTOR',
    'DATA_CREATE_PHOTO',
    'DATA_UPDATE_PHOTO',
    'DATA_UPDATE_RISK',
  ],
  GENERAL_USER: [
    'ASSIGNED_REGIONS',
    'PAGE_HOME',
    'PAGE_REGULATIONS',
    'PAGE_ATTENDANCE_SELF',
    'DATA_READ_SELF',
  ],
  VIEWER: [
    'ASSIGNED_REGIONS',
    'READ_ONLY',
    'PAGE_HOME',
    'PAGE_REGULATIONS',
    'PAGE_PHOTOS',
    'PAGE_CONTRACTORS',
    'PAGE_ATTENDANCE',
    'PAGE_RISK',
    'DATA_READ_REGION',
    'REPORT_EXPORT',
  ],
  DEMO_GUEST: [
    'ASSIGNED_REGIONS',
    'DEMO_SANDBOX_ONLY',
    'PAGE_HOME',
    'PAGE_REGULATIONS',
    'PAGE_PHOTOS',
    'PAGE_CONTRACTORS',
    'PAGE_ATTENDANCE',
    'PAGE_RISK',
    'DATA_READ_DEMO',
  ],
};

/**
 * Explicit separation & mapping between IT System Access Roles (IAM) and
 * Three-Tier Construction Safety Management Business Roles.
 */
export const DEFAULT_SAFETY_TIER_MAPPINGS: RoleSafetyTierMappingRecord[] = [
  {
    roleCode: 'SUPER_ADMIN',
    iamRoleName: '系統管理員',
    safetyTierCode: 'SYSTEM_GOVERNANCE',
    safetyTierName: '資訊系統治理層（非單一工地業務角色）',
    businessResponsibility: '全區域系統設定、帳號生命週期、角色權限分配與稽核管理',
    isDemoOnly: false,
  },
  {
    roleCode: 'REGION_ADMIN',
    iamRoleName: '區域管理員',
    safetyTierCode: 'TIER_2_REGIONAL',
    safetyTierName: '第二級：區域安全管理中心主管',
    businessResponsibility: '授權區域及工地之帳號管理、安全績效督導與案件覆核',
    isDemoOnly: false,
  },
  {
    roleCode: 'SAFETY_OFFICER',
    iamRoleName: '工安人員',
    safetyTierCode: 'TIER_2',
    safetyTierName: '第二級：安全管理中心／專任工安人員',
    businessResponsibility: '授權工地巡檢、風險評估、高風險作業許可審核、缺失追蹤與進場查核',
    isDemoOnly: false,
  },
  {
    roleCode: 'CONTRACTOR',
    iamRoleName: '承攬商',
    safetyTierCode: 'TIER_1',
    safetyTierName: '第一級：主承攬商／協力商安全管理窗口',
    businessResponsibility: '所屬公司人員名單、工地改善照片上傳、缺失改善回報與施工申請',
    isDemoOnly: false,
  },
  {
    roleCode: 'GENERAL_USER',
    iamRoleName: '一般人員',
    safetyTierCode: 'FIELD_WORKER',
    safetyTierName: '現場作業人員（非管理職）',
    businessResponsibility: 'AI 工安法規快查、工安專業知識查閱與個人進場資格檢視',
    isDemoOnly: false,
  },
  {
    roleCode: 'VIEWER',
    iamRoleName: '唯讀督導',
    safetyTierCode: 'TIER_3',
    safetyTierName: '第三級：業主安全衛生環境督導（唯讀）',
    businessResponsibility: '授權區域 ESG 績效、案件與報表唯讀督導，不介入現場資料異動',
    isDemoOnly: false,
  },
  {
    roleCode: 'DEMO_GUEST',
    iamRoleName: 'Demo 訪客',
    safetyTierCode: 'DEMO_SANDBOX',
    safetyTierName: '示範沙盒體驗（非正式業務角色）',
    businessResponsibility: '北／中／南區隔離示範資料瀏覽與受控 Demo 操作，嚴格禁止存取正式資料',
    isDemoOnly: true,
  },
];

const DEMO_FORBIDDEN_PERMS = new Set<string>([
  'ALL_REGIONS',
  'MANAGE_USERS',
  'MANAGE_REGION_USERS',
  'RESET_PASSWORD',
  'VIEW_ALL',
  'PAGE_SETTINGS',
  'PAGE_AUDIT',
  'DATA_READ_ALL_REGIONS',
  'DATA_READ_OWNER_KB',
  'SYSTEM_MANAGE_USERS',
  'SYSTEM_MANAGE_REGION_USERS',
  'SYSTEM_MANAGE_SETTINGS',
  'SYSTEM_VIEW_AUDIT',
]);

// In-memory login failure fallback for test environments without DB login_logs
const fallbackLoginFailures = new Map<string, number[]>();

export function clearFallbackLoginFailures(): void {
  fallbackLoginFailures.clear();
}

export interface AuthenticatedContext {
  session: SessionRecord;
  user: UserPublicDto;
  authorizedRegions: RegionRecord[];
  activeRegion: RegionRecord;
  authorizedProjectIds?: string[];
  permissions: string[];
}

export type ServiceResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; error: string };

function randomId(prefix: string): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${prefix}-${Date.now().toString(36)}-${hex}`;
}

export function extractBearerToken(request: Request): string | null {
  const auth = request.headers.get('Authorization') || '';
  if (!auth.toLowerCase().startsWith('bearer ')) return null;
  const token = auth.slice(7).trim();
  return token.length >= 16 ? token : null;
}

/**
 * Sanitizes audit details so passwords, full bearer tokens, reset tokens, or API keys
 * are NEVER stored in login_logs or auth_audit_logs.
 */
export function sanitizeAuditDetail(raw: string): string {
  return raw
    .replace(/Bearer\s+[A-Za-z0-9._-]{12,}/gi, 'Bearer [REDACTED]')
    .replace(/SS-RST-[A-Za-z0-9_-]{8,}/gi, '[REDACTED_RESET_TOKEN]')
    .replace(/pbkdf2_sha256\$[^\s]+/gi, '[REDACTED_HASH]')
    .replace(/(password|passwd|secret|token|apikey|api_key)\s*[:=]\s*\S+/gi, '$1=[REDACTED]')
    .slice(0, 400);
}

function resolveEffectivePermissions(
  user: UserInternalRecord,
  roleInfo?: RoleRecord
): string[] {
  const base = new Set<string>([
    ...(DEFAULT_ROLE_PERMISSIONS[user.roleCode] ?? []),
    ...(roleInfo?.permissions ?? []),
  ]);
  if (user.isDemo || user.roleCode === 'DEMO_GUEST') {
    for (const p of DEMO_FORBIDDEN_PERMS) {
      base.delete(p);
    }
    base.add('DEMO_SANDBOX_ONLY');
    base.add('DATA_READ_DEMO');
  }
  return Array.from(base);
}

function toPublicDto(
  u: UserInternalRecord,
  assignedRegionIds: RegionCode[],
  assignedProjectIds: string[] = []
): UserPublicDto {
  const uniqueRegions = Array.from(new Set<RegionCode>([u.primaryRegionId, ...assignedRegionIds]));
  const uniqueProjects = Array.from(
    new Set<string>([u.primarySiteId, ...assignedProjectIds].filter(Boolean))
  );
  const tierMeta =
    DEFAULT_SAFETY_TIER_MAPPINGS.find((m) =>
      u.isDemo ? m.roleCode === 'DEMO_GUEST' : m.roleCode === u.roleCode
    ) ?? DEFAULT_SAFETY_TIER_MAPPINGS[0];

  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    companyName: u.companyName,
    contractorId: u.contractorId,
    roleCode: u.roleCode,
    roleName: u.isDemo && u.roleCode === 'DEMO_GUEST'
      ? 'Demo 訪客'
      : SYSTEM_ROLE_NAMES[u.roleCode] || u.roleCode,
    safetyTierCode: tierMeta.safetyTierCode,
    safetyTierName: tierMeta.safetyTierName,
    primaryRegionId: u.primaryRegionId,
    primaryRegionName: REGION_NAMES[u.primaryRegionId] || u.primaryRegionId,
    primarySiteId: u.primarySiteId,
    primarySiteName: u.primarySiteName,
    assignedRegionIds: uniqueRegions,
    assignedProjectIds: uniqueProjects,
    status: u.status,
    isDemo: u.isDemo,
    mustChangePassword: u.mustChangePassword,
    lastLoginAt: u.lastLoginAt,
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
  };
}

async function checkLoginFailureRateLimit(
  store: AuthDataStore,
  username: string,
  ipAddress: string,
  nowMs: number
): Promise<{ locked: boolean; failedCount: number }> {
  const sinceIso = new Date(nowMs - LOGIN_FAIL_WINDOW_MS).toISOString();
  if (store.countRecentFailedLogins) {
    const cnt = await store.countRecentFailedLogins(username, ipAddress, sinceIso);
    return { locked: cnt >= LOGIN_FAIL_MAX_ATTEMPTS, failedCount: cnt };
  }
  const key = `${username.toLowerCase()}|${ipAddress}`;
  const list = (fallbackLoginFailures.get(key) ?? []).filter(
    (ts) => ts >= nowMs - LOGIN_FAIL_WINDOW_MS
  );
  fallbackLoginFailures.set(key, list);
  return { locked: list.length >= LOGIN_FAIL_MAX_ATTEMPTS, failedCount: list.length };
}

async function recordLoginLog(
  store: AuthDataStore,
  entry: Omit<LoginLogRecord, 'id'>
): Promise<void> {
  if (!store.writeLoginLog) {
    if (entry.result === 'FAILED' || entry.result === 'LOCKED') {
      const key = `${entry.username.toLowerCase()}|${entry.ipAddress}`;
      const list = fallbackLoginFailures.get(key) ?? [];
      list.push(new Date(entry.createdAt).getTime());
      fallbackLoginFailures.set(key, list);
    }
    return;
  }
  await store.writeLoginLog({
    id: randomId('LOG'),
    ...entry,
    failureReason: sanitizeAuditDetail(entry.failureReason),
  });
}

export async function recordSecurityAuditEvent(
  store: AuthDataStore,
  entry: Omit<AuthAuditLogRecord, 'id' | 'createdAt'> & { createdAt?: string }
): Promise<void> {
  await store.writeAuditLog({
    id: randomId('AUD'),
    actorUserId: entry.actorUserId,
    actorUsername: entry.actorUsername,
    actorRole: entry.actorRole,
    regionId: entry.regionId,
    module: entry.module || 'IAM',
    action: entry.action,
    targetType: entry.targetType,
    targetId: entry.targetId,
    result: entry.result || 'SUCCESS',
    ipAddress: entry.ipAddress || '',
    detail: sanitizeAuditDetail(entry.detail),
    createdAt: entry.createdAt || new Date().toISOString(),
  });
}

export async function loginUser(
  store: AuthDataStore,
  input: {
    username: string;
    password: string;
    regionId?: string;
    userAgent?: string;
    ipAddress?: string;
    nowMs?: number;
  }
): Promise<
  ServiceResult<{
    token: string;
    expiresAt: string;
    user: UserPublicDto;
    authorizedRegions: RegionRecord[];
    activeRegion: RegionRecord;
    permissions: string[];
  }>
> {
  const username = input.username.trim();
  const password = input.password;
  const ipAddress = (input.ipAddress || '').trim().slice(0, 64);
  const userAgent = (input.userAgent || '').slice(0, 160);
  const nowMs = input.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();

  if (!username || !password) {
    return { ok: false, status: 400, error: '請輸入帳號與密碼。' };
  }

  // OWASP brute-force protection: check recent failed attempts before PBKDF2 work
  const rateCheck = await checkLoginFailureRateLimit(store, username, ipAddress, nowMs);
  if (rateCheck.locked) {
    await recordLoginLog(store, {
      userId: null,
      username,
      roleCode: '',
      regionId: input.regionId?.trim().toUpperCase() || null,
      projectId: null,
      result: 'LOCKED',
      failureReason: '登入失敗次數超過上限，暫時鎖定 15 分鐘',
      ipAddress,
      userAgent,
      isDemo: false,
      createdAt: nowIso,
    });
    await recordSecurityAuditEvent(store, {
      actorUserId: null,
      actorUsername: username,
      actorRole: 'ANONYMOUS',
      regionId: input.regionId?.trim().toUpperCase() || null,
      module: 'AUTH',
      action: 'AUTH_LOGIN_LOCKED',
      targetType: 'USER',
      targetId: null,
      result: 'DENIED',
      ipAddress,
      detail: `帳號 ${username} 於 15 分鐘內連續登入失敗達上限（${rateCheck.failedCount} 次），暫時封鎖登入`,
      createdAt: nowIso,
    });
    return {
      ok: false,
      status: 429,
      error: '登入失敗次數過多，為保護帳號安全已暫時鎖定 15 分鐘，請稍後再試或聯繫管理員。',
    };
  }

  const user = await store.findUserByUsername(username);
  if (!user) {
    await recordLoginLog(store, {
      userId: null,
      username,
      roleCode: '',
      regionId: input.regionId?.trim().toUpperCase() || null,
      projectId: null,
      result: 'FAILED',
      failureReason: '帳號不存在或密碼錯誤',
      ipAddress,
      userAgent,
      isDemo: false,
      createdAt: nowIso,
    });
    await recordSecurityAuditEvent(store, {
      actorUserId: null,
      actorUsername: username,
      actorRole: 'ANONYMOUS',
      regionId: input.regionId?.trim().toUpperCase() || null,
      module: 'AUTH',
      action: 'AUTH_LOGIN_FAILED',
      targetType: 'USER',
      targetId: null,
      result: 'FAILED',
      ipAddress,
      detail: `登入失敗（未知帳號 ${username}）`,
      createdAt: nowIso,
    });
    return { ok: false, status: 401, error: '帳號或密碼錯誤。' };
  }

  if (user.status !== 'ACTIVE') {
    await recordLoginLog(store, {
      userId: user.id,
      username: user.username,
      roleCode: user.roleCode,
      regionId: user.primaryRegionId,
      projectId: user.primarySiteId,
      result: 'DISABLED',
      failureReason: '帳號已停用',
      ipAddress,
      userAgent,
      isDemo: user.isDemo,
      createdAt: nowIso,
    });
    await recordSecurityAuditEvent(store, {
      actorUserId: user.id,
      actorUsername: user.username,
      actorRole: user.roleCode,
      regionId: user.primaryRegionId,
      module: 'AUTH',
      action: 'AUTH_LOGIN_DISABLED',
      targetType: 'USER',
      targetId: user.id,
      result: 'DENIED',
      ipAddress,
      detail: '已停用帳號嘗試登入遭拒',
      createdAt: nowIso,
    });
    return { ok: false, status: 403, error: '此帳號已停用，請聯繫系統管理員。' };
  }

  const passwordValid = await verifyPassword(password, user.passwordHash);
  if (!passwordValid) {
    await recordLoginLog(store, {
      userId: user.id,
      username: user.username,
      roleCode: user.roleCode,
      regionId: user.primaryRegionId,
      projectId: user.primarySiteId,
      result: 'FAILED',
      failureReason: '密碼驗證失敗',
      ipAddress,
      userAgent,
      isDemo: user.isDemo,
      createdAt: nowIso,
    });
    await recordSecurityAuditEvent(store, {
      actorUserId: user.id,
      actorUsername: user.username,
      actorRole: user.roleCode,
      regionId: user.primaryRegionId,
      module: 'AUTH',
      action: 'AUTH_LOGIN_FAILED',
      targetType: 'USER',
      targetId: user.id,
      result: 'FAILED',
      ipAddress,
      detail: '密碼驗證失敗',
      createdAt: nowIso,
    });
    return { ok: false, status: 401, error: '帳號或密碼錯誤。' };
  }

  const [allRegions, allRoles, assignments, scopes] = await Promise.all([
    store.listRegions(),
    store.listRoles(),
    store.listUserRegionAssignments(user.id),
    store.listUserScopes ? store.listUserScopes(user.id) : Promise.resolve([]),
  ]);

  const authorizedRegions =
    user.roleCode === 'SUPER_ADMIN' && !user.isDemo
      ? allRegions
      : allRegions.filter(
          (r) =>
            r.id === user.primaryRegionId ||
            assignments.some((a) => a.regionId === r.id) ||
            scopes.some((s) => s.regionId === r.id)
        );

  const requestedRegion = (input.regionId || '').trim().toUpperCase() as RegionCode;
  let activeRegion: RegionRecord | undefined;

  if (requestedRegion) {
    activeRegion = authorizedRegions.find((r) => r.id === requestedRegion);
    if (!activeRegion) {
      await recordLoginLog(store, {
        userId: user.id,
        username: user.username,
        roleCode: user.roleCode,
        regionId: requestedRegion,
        projectId: null,
        result: 'REGION_DENIED',
        failureReason: `未授權存取區域 ${requestedRegion}`,
        ipAddress,
        userAgent,
        isDemo: user.isDemo,
        createdAt: nowIso,
      });
      await recordSecurityAuditEvent(store, {
        actorUserId: user.id,
        actorUsername: user.username,
        actorRole: user.roleCode,
        regionId: requestedRegion,
        module: 'AUTH',
        action: 'UNAUTHORIZED_REGION_LOGIN',
        targetType: 'REGION',
        targetId: requestedRegion,
        result: 'DENIED',
        ipAddress,
        detail: `嘗試跨區登入未授權區域 ${requestedRegion} 遭後端拒絕`,
        createdAt: nowIso,
      });
      return {
        ok: false,
        status: 403,
        error: `您所登入的帳號未授權存取「${REGION_NAMES[requestedRegion] || requestedRegion}」區域資料。`,
      };
    }
  } else {
    activeRegion =
      authorizedRegions.find((r) => r.id === user.primaryRegionId) ?? authorizedRegions[0];
  }

  if (!activeRegion) {
    return { ok: false, status: 403, error: '此帳號尚未指派有效之授權區域。' };
  }

  const rawToken = generateSessionToken();
  const tokenHash = await hashSessionToken(rawToken);
  const expiresAt = new Date(nowMs + SESSION_TTL_MS).toISOString();

  await store.createSession({
    id: randomId('SES'),
    tokenHash,
    userId: user.id,
    activeRegionId: activeRegion.id,
    activeProjectId: user.primarySiteId || activeRegion.siteId,
    isDemo: user.isDemo || user.roleCode === 'DEMO_GUEST',
    expiresAt,
    revokedAt: null,
    revokeReason: '',
    createdAt: nowIso,
    lastSeenAt: nowIso,
    userAgent,
  });

  await store.touchLastLogin(user.id, nowIso);
  await recordLoginLog(store, {
    userId: user.id,
    username: user.username,
    roleCode: user.roleCode,
    regionId: activeRegion.id,
    projectId: activeRegion.siteId,
    result: 'SUCCESS',
    failureReason: '',
    ipAddress,
    userAgent,
    isDemo: user.isDemo || user.roleCode === 'DEMO_GUEST',
    createdAt: nowIso,
  });
  await recordSecurityAuditEvent(store, {
    actorUserId: user.id,
    actorUsername: user.username,
    actorRole: user.roleCode,
    regionId: activeRegion.id,
    module: 'AUTH',
    action: user.isDemo ? 'AUTH_DEMO_LOGIN' : 'AUTH_LOGIN',
    targetType: 'SESSION',
    targetId: user.id,
    result: 'SUCCESS',
    ipAddress,
    detail: `成功登入區域 ${activeRegion.name} (${activeRegion.siteName})`,
    createdAt: nowIso,
  });

  const roleInfo = allRoles.find((r) => r.code === user.roleCode);
  const effectivePermissions = resolveEffectivePermissions(user, roleInfo);
  const assignedProjectIds = scopes
    .map((s) => s.projectId)
    .filter((pid): pid is string => Boolean(pid));
  const publicUser = toPublicDto(
    { ...user, lastLoginAt: nowIso },
    authorizedRegions.map((r) => r.id),
    assignedProjectIds
  );

  return {
    ok: true,
    status: 200,
    data: {
      token: rawToken,
      expiresAt,
      user: publicUser,
      authorizedRegions,
      activeRegion,
      permissions: effectivePermissions,
    },
  };
}

export async function authenticateSessionToken(
  store: AuthDataStore,
  rawToken: string | null,
  nowMs = Date.now()
): Promise<ServiceResult<AuthenticatedContext>> {
  if (!rawToken) {
    return { ok: false, status: 401, error: '尚未登入或缺少授權憑證，請重新登入。' };
  }
  const tokenHash = await hashSessionToken(rawToken);
  const session = await store.findSessionByTokenHash(tokenHash);
  if (!session) {
    return { ok: false, status: 401, error: '無效的登入工作階段，請重新登入。' };
  }
  if (session.revokedAt) {
    return { ok: false, status: 401, error: '此登入工作階段已登出或遭撤銷，請重新登入。' };
  }
  if (new Date(session.expiresAt).getTime() <= nowMs) {
    return { ok: false, status: 401, error: '登入工作階段已過期，請重新登入。' };
  }

  const user = await store.findUserById(session.userId);
  if (!user || user.status !== 'ACTIVE') {
    return { ok: false, status: 401, error: '帳號已停用或不存在，工作階段已失效。' };
  }

  const [allRegions, allRoles, assignments, scopes] = await Promise.all([
    store.listRegions(),
    store.listRoles(),
    store.listUserRegionAssignments(user.id),
    store.listUserScopes ? store.listUserScopes(user.id) : Promise.resolve([]),
  ]);

  const authorizedRegions =
    user.roleCode === 'SUPER_ADMIN' && !user.isDemo
      ? allRegions
      : allRegions.filter(
          (r) =>
            r.id === user.primaryRegionId ||
            assignments.some((a) => a.regionId === r.id) ||
            scopes.some((s) => s.regionId === r.id)
        );

  const activeRegion =
    authorizedRegions.find((r) => r.id === session.activeRegionId) ??
    authorizedRegions.find((r) => r.id === user.primaryRegionId) ??
    authorizedRegions[0];

  if (!activeRegion) {
    return { ok: false, status: 403, error: '帳號無有效授權區域。' };
  }

  const roleInfo = allRoles.find((r) => r.code === user.roleCode);
  const effectivePermissions = resolveEffectivePermissions(user, roleInfo);
  const assignedProjectIds = Array.from(
    new Set<string>(
      [
        user.primarySiteId,
        activeRegion.siteId,
        ...assignments.map((a) => a.siteId),
        ...scopes.map((s) => s.projectId).filter((pid): pid is string => Boolean(pid)),
      ].filter(Boolean)
    )
  );

  return {
    ok: true,
    status: 200,
    data: {
      session,
      user: toPublicDto(
        user,
        authorizedRegions.map((r) => r.id),
        assignedProjectIds
      ),
      authorizedRegions,
      activeRegion,
      authorizedProjectIds: assignedProjectIds,
      permissions: effectivePermissions,
    },
  };
}

export async function logoutSessionToken(
  store: AuthDataStore,
  rawToken: string | null,
  ipAddress = ''
): Promise<ServiceResult<{ loggedOut: true }>> {
  if (!rawToken) {
    return { ok: true, status: 200, data: { loggedOut: true } };
  }
  const tokenHash = await hashSessionToken(rawToken);
  const session = await store.findSessionByTokenHash(tokenHash);
  const nowIso = new Date().toISOString();
  await store.revokeSessionByTokenHash(tokenHash, nowIso);
  if (session) {
    const user = await store.findUserById(session.userId);
    if (user) {
      await recordSecurityAuditEvent(store, {
        actorUserId: user.id,
        actorUsername: user.username,
        actorRole: user.roleCode,
        regionId: session.activeRegionId,
        module: 'AUTH',
        action: 'AUTH_LOGOUT',
        targetType: 'SESSION',
        targetId: session.id,
        result: 'SUCCESS',
        ipAddress,
        detail: '使用者主動登出並撤銷工作階段',
        createdAt: nowIso,
      });
    }
  }
  return { ok: true, status: 200, data: { loggedOut: true } };
}

export async function changeOwnPassword(
  store: AuthDataStore,
  ctx: AuthenticatedContext,
  input: { currentPassword: string; newPassword: string; ipAddress?: string }
): Promise<ServiceResult<{ changed: true }>> {
  if (ctx.user.isDemo || ctx.user.roleCode === 'DEMO_GUEST') {
    return {
      ok: false,
      status: 403,
      error: '公開示範帳號不可變更共用密碼，避免影響其他訪客體驗。',
    };
  }
  if (!input.currentPassword || !input.newPassword) {
    return { ok: false, status: 400, error: '請填寫原密碼與新密碼。' };
  }
  if (input.newPassword.length < 8) {
    return { ok: false, status: 400, error: '新密碼長度至少須為 8 個字元。' };
  }
  if (input.currentPassword === input.newPassword) {
    return { ok: false, status: 400, error: '新密碼不可與原密碼相同。' };
  }

  const user = await store.findUserById(ctx.user.id);
  if (!user) {
    return { ok: false, status: 404, error: '找不到帳號資料。' };
  }
  const ok = await verifyPassword(input.currentPassword, user.passwordHash);
  if (!ok) {
    return { ok: false, status: 400, error: '原密碼驗證失敗，請確認後再試。' };
  }

  const newHash = await hashPassword(input.newPassword);
  const nowIso = new Date().toISOString();
  await store.updateUserPassword(user.id, newHash, false, nowIso);
  await store.revokeAllUserSessions(user.id, nowIso, ctx.session.tokenHash);
  await recordSecurityAuditEvent(store, {
    actorUserId: user.id,
    actorUsername: user.username,
    actorRole: user.roleCode,
    regionId: ctx.activeRegion.id,
    module: 'AUTH',
    action: 'AUTH_CHANGE_PASSWORD',
    targetType: 'USER',
    targetId: user.id,
    result: 'SUCCESS',
    ipAddress: input.ipAddress || '',
    detail: '使用者自行修改密碼並撤銷其餘裝置工作階段',
    createdAt: nowIso,
  });

  return { ok: true, status: 200, data: { changed: true } };
}

export function hasPermission(ctx: AuthenticatedContext, permissionCode: string): boolean {
  return ctx.permissions.includes(permissionCode);
}

function canManageAccounts(ctx: AuthenticatedContext): boolean {
  if (ctx.user.isDemo || ctx.user.roleCode === 'DEMO_GUEST') return false;
  return ctx.user.roleCode === 'SUPER_ADMIN' || ctx.user.roleCode === 'REGION_ADMIN';
}

export async function listUsersForAdmin(
  store: AuthDataStore,
  ctx: AuthenticatedContext,
  filters?: { regionId?: string; roleCode?: string; status?: string; q?: string },
  ipAddress = ''
): Promise<ServiceResult<{ users: UserPublicDto[]; total: number }>> {
  if (!canManageAccounts(ctx)) {
    await recordSecurityAuditEvent(store, {
      actorUserId: ctx.user.id,
      actorUsername: ctx.user.username,
      actorRole: ctx.user.roleCode,
      regionId: ctx.activeRegion.id,
      module: 'IAM',
      action: 'UNAUTHORIZED_ACCESS',
      targetType: 'USER_LIST',
      targetId: null,
      result: 'DENIED',
      ipAddress,
      detail: '無帳號管理權限之使用者嘗試查詢系統帳號清單遭拒',
    });
    return {
      ok: false,
      status: 403,
      error: '權限不足：僅正式系統管理員或區域管理員可查詢帳號管理清單（示範帳號無權存取）。',
    };
  }

  const isSuper = ctx.user.roleCode === 'SUPER_ADMIN';
  const requestedRegion = (filters?.regionId || '').trim().toUpperCase();
  if (!isSuper && requestedRegion && requestedRegion !== 'ALL') {
    if (!ctx.user.assignedRegionIds.includes(requestedRegion as RegionCode)) {
      await recordSecurityAuditEvent(store, {
        actorUserId: ctx.user.id,
        actorUsername: ctx.user.username,
        actorRole: ctx.user.roleCode,
        regionId: requestedRegion,
        module: 'IAM',
        action: 'UNAUTHORIZED_ACCESS',
        targetType: 'USER_LIST',
        targetId: requestedRegion,
        result: 'DENIED',
        ipAddress,
        detail: `區域管理員嘗試跨區查詢 ${requestedRegion} 帳號清單遭拒`,
      });
      return {
        ok: false,
        status: 403,
        error: '權限不足：區域管理員不可跨區查詢未授權區域之帳號資料。',
      };
    }
  }

  const [rows, allAssignments, allScopes] = await Promise.all([
    store.listUsers({
      allowedRegionIds: isSuper ? undefined : ctx.user.assignedRegionIds,
      regionId: requestedRegion || undefined,
      roleCode: filters?.roleCode,
      status: filters?.status,
      q: filters?.q,
    }),
    store.listAllUserRegionAssignments(),
    store.listAllUserScopes ? store.listAllUserScopes() : Promise.resolve([]),
  ]);

  const byUser = new Map<string, RegionCode[]>();
  for (const a of allAssignments) {
    const arr = byUser.get(a.userId) ?? [];
    arr.push(a.regionId);
    byUser.set(a.userId, arr);
  }
  const projectsByUser = new Map<string, string[]>();
  for (const s of allScopes) {
    if (!s.projectId) continue;
    const arr = projectsByUser.get(s.userId) ?? [];
    arr.push(s.projectId);
    projectsByUser.set(s.userId, arr);
  }

  const users = rows.map((u) =>
    toPublicDto(u, byUser.get(u.id) ?? [], projectsByUser.get(u.id) ?? [])
  );
  return { ok: true, status: 200, data: { users, total: users.length } };
}

export async function createUserByAdmin(
  store: AuthDataStore,
  ctx: AuthenticatedContext,
  input: {
    username: string;
    password: string;
    displayName: string;
    companyName?: string;
    contractorId?: string | null;
    roleCode: SystemRoleCode;
    primaryRegionId: RegionCode;
    assignedRegionIds?: RegionCode[];
    assignedProjectIds?: string[];
    primarySiteId?: string;
    primarySiteName?: string;
  },
  ipAddress = ''
): Promise<ServiceResult<{ user: UserPublicDto }>> {
  if (!canManageAccounts(ctx)) {
    await recordSecurityAuditEvent(store, {
      actorUserId: ctx.user.id,
      actorUsername: ctx.user.username,
      actorRole: ctx.user.roleCode,
      regionId: ctx.activeRegion.id,
      module: 'IAM',
      action: 'UNAUTHORIZED_ACCESS',
      targetType: 'USER',
      targetId: input.username?.trim() || null,
      result: 'DENIED',
      ipAddress,
      detail: `非管理員嘗試建立帳號（目標角色 ${input.roleCode}）遭拒`,
    });
    return { ok: false, status: 403, error: '權限不足：僅系統管理員或區域管理員可建立帳號。' };
  }
  const isSuper = ctx.user.roleCode === 'SUPER_ADMIN';

  const username = input.username.trim();
  if (!/^[a-zA-Z0-9._-]{4,32}$/.test(username)) {
    return { ok: false, status: 400, error: '帳號格式須為 4～32 碼英數字或 . _ - 符號。' };
  }
  if (!input.password || input.password.length < 8) {
    return { ok: false, status: 400, error: '初始密碼長度至少須為 8 個字元。' };
  }
  if (!input.displayName?.trim()) {
    return { ok: false, status: 400, error: '請填寫使用者姓名。' };
  }
  if (!VALID_ROLES.has(input.roleCode)) {
    return { ok: false, status: 400, error: '無效的系統角色代碼。' };
  }
  if (!VALID_REGIONS.has(input.primaryRegionId)) {
    return { ok: false, status: 400, error: '無效的區域代碼（限 NORTH / CENTRAL / SOUTH）。' };
  }
  if (!isSuper) {
    if (input.roleCode === 'SUPER_ADMIN') {
      await recordSecurityAuditEvent(store, {
        actorUserId: ctx.user.id,
        actorUsername: ctx.user.username,
        actorRole: ctx.user.roleCode,
        regionId: ctx.activeRegion.id,
        module: 'IAM',
        action: 'UNAUTHORIZED_PRIVILEGE_ESCALATION',
        targetType: 'USER',
        targetId: username,
        result: 'DENIED',
        ipAddress,
        detail: '區域管理員嘗試建立系統管理員帳號遭拒',
      });
      return { ok: false, status: 403, error: '區域管理員不得建立系統管理員帳號。' };
    }
    if (!ctx.user.assignedRegionIds.includes(input.primaryRegionId)) {
      return { ok: false, status: 403, error: '區域管理員不可跨區建立帳號。' };
    }
  }

  const existing = await store.findUserByUsername(username);
  if (existing) {
    return { ok: false, status: 409, error: `帳號「${username}」已存在，請改用其他帳號名稱。` };
  }

  const [regions, allProjects] = await Promise.all([
    store.listRegions(),
    store.listProjects ? store.listProjects() : Promise.resolve([]),
  ]);
  const regionMap = new Map(regions.map((r) => [r.id, r]));
  const projectMap = new Map(allProjects.map((p) => [p.id, p]));
  const primaryRegion = regionMap.get(input.primaryRegionId);
  if (!primaryRegion) {
    return { ok: false, status: 400, error: '找不到指定區域設定。' };
  }

  const rawAssigned =
    input.assignedRegionIds && input.assignedRegionIds.length > 0
      ? input.assignedRegionIds.filter((r) => VALID_REGIONS.has(r))
      : [input.primaryRegionId];
  const uniqueAssigned = Array.from(new Set<RegionCode>([input.primaryRegionId, ...rawAssigned]));
  if (!isSuper && uniqueAssigned.some((r) => !ctx.user.assignedRegionIds.includes(r))) {
    return { ok: false, status: 403, error: '區域管理員不可指派未授權之區域。' };
  }

  const chosenPrimaryProject =
    input.primarySiteId && projectMap.get(input.primarySiteId)?.regionId === primaryRegion.id
      ? projectMap.get(input.primarySiteId)!
      : null;

  const nowIso = new Date().toISOString();
  const userId = randomId('USR');
  const passwordHash = await hashPassword(input.password);
  const effectiveContractorId =
    input.roleCode === 'CONTRACTOR' || input.roleCode === 'GENERAL_USER'
      ? input.contractorId?.trim() || null
      : null;

  const newUser: UserInternalRecord = {
    id: userId,
    username,
    displayName: input.displayName.trim(),
    companyName: (input.companyName || '').trim(),
    contractorId: effectiveContractorId,
    roleCode: input.roleCode,
    primaryRegionId: primaryRegion.id,
    primarySiteId: chosenPrimaryProject?.id || primaryRegion.siteId,
    primarySiteName:
      input.primarySiteName?.trim() || chosenPrimaryProject?.name || primaryRegion.siteName,
    passwordHash,
    status: 'ACTIVE',
    isDemo: input.roleCode === 'DEMO_GUEST',
    mustChangePassword: true,
    lastLoginAt: null,
    createdAt: nowIso,
    updatedAt: nowIso,
    createdBy: ctx.user.username,
  };

  const assignments: UserRegionAssignmentRecord[] = uniqueAssigned.map((rid) => {
    const reg = regionMap.get(rid)!;
    return {
      id: randomId('URA'),
      userId,
      regionId: rid,
      siteId: rid === primaryRegion.id ? newUser.primarySiteId : reg.siteId,
      siteName: rid === primaryRegion.id ? newUser.primarySiteName : reg.siteName,
      createdAt: nowIso,
    };
  });

  await store.createUser(newUser, assignments);

  // Sync normalized user_scopes & user_roles
  const selectedProjects = (input.assignedProjectIds ?? [])
    .map((pid) => projectMap.get(pid))
    .filter((p): p is ProjectRecord => Boolean(p && uniqueAssigned.includes(p.regionId)));

  const scopeLevel =
    newUser.roleCode === 'SUPER_ADMIN'
      ? 'ALL'
      : newUser.roleCode === 'CONTRACTOR'
        ? 'CONTRACTOR'
        : newUser.roleCode === 'GENERAL_USER'
          ? 'SELF'
          : 'PROJECT';

  const scopes: UserScopeRecord[] =
    selectedProjects.length > 0
      ? selectedProjects.map((proj) => ({
          id: randomId('USC'),
          userId,
          regionId: proj.regionId,
          projectId: proj.id,
          contractorId: effectiveContractorId,
          scopeLevel,
          createdAt: nowIso,
        }))
      : assignments.map((a) => ({
          id: randomId('USC'),
          userId,
          regionId: a.regionId,
          projectId: projectMap.has(a.siteId) ? a.siteId : null,
          contractorId: effectiveContractorId,
          scopeLevel,
          createdAt: nowIso,
        }));

  if (store.replaceUserScopes) {
    await store.replaceUserScopes(userId, scopes);
  }

  await recordSecurityAuditEvent(store, {
    actorUserId: ctx.user.id,
    actorUsername: ctx.user.username,
    actorRole: ctx.user.roleCode,
    regionId: primaryRegion.id,
    module: 'IAM',
    action: 'USER_CREATED',
    targetType: 'USER',
    targetId: userId,
    result: 'SUCCESS',
    ipAddress,
    detail: `建立帳號 ${username}（角色 ${input.roleCode}、區域 ${uniqueAssigned.join(',')}、工地 ${newUser.primarySiteId}）`,
    createdAt: nowIso,
  });

  return {
    ok: true,
    status: 201,
    data: {
      user: toPublicDto(
        newUser,
        uniqueAssigned,
        scopes.map((s) => s.projectId).filter((pid): pid is string => Boolean(pid))
      ),
    },
  };
}

export async function updateUserByAdmin(
  store: AuthDataStore,
  ctx: AuthenticatedContext,
  targetUserId: string,
  patch: {
    displayName?: string;
    companyName?: string;
    contractorId?: string | null;
    roleCode?: SystemRoleCode;
    primaryRegionId?: RegionCode;
    assignedRegionIds?: RegionCode[];
    assignedProjectIds?: string[];
    primarySiteId?: string;
    primarySiteName?: string;
    status?: 'ACTIVE' | 'DISABLED';
  },
  ipAddress = ''
): Promise<ServiceResult<{ user: UserPublicDto; sessionsRevoked: boolean }>> {
  if (!canManageAccounts(ctx)) {
    await recordSecurityAuditEvent(store, {
      actorUserId: ctx.user.id,
      actorUsername: ctx.user.username,
      actorRole: ctx.user.roleCode,
      regionId: ctx.activeRegion.id,
      module: 'IAM',
      action: 'UNAUTHORIZED_ACCESS',
      targetType: 'USER',
      targetId: targetUserId,
      result: 'DENIED',
      ipAddress,
      detail: '無權限使用者嘗試修改帳號或提升權限遭拒',
    });
    return { ok: false, status: 403, error: '權限不足：僅系統管理員或區域管理員可編輯帳號。' };
  }
  const target = await store.findUserById(targetUserId);
  if (!target) {
    return { ok: false, status: 404, error: '找不到指定帳號。' };
  }
  if (target.isDemo) {
    return { ok: false, status: 403, error: '內建公開示範帳號受保護，不可修改角色或停用。' };
  }

  const isSuper = ctx.user.roleCode === 'SUPER_ADMIN';
  if (!isSuper) {
    if (target.roleCode === 'SUPER_ADMIN' || patch.roleCode === 'SUPER_ADMIN') {
      await recordSecurityAuditEvent(store, {
        actorUserId: ctx.user.id,
        actorUsername: ctx.user.username,
        actorRole: ctx.user.roleCode,
        regionId: ctx.activeRegion.id,
        module: 'IAM',
        action: 'UNAUTHORIZED_PRIVILEGE_ESCALATION',
        targetType: 'USER',
        targetId: target.id,
        result: 'DENIED',
        ipAddress,
        detail: '區域管理員嘗試異動系統管理員權限遭拒',
      });
      return { ok: false, status: 403, error: '區域管理員不得異動系統管理員帳號。' };
    }
    if (!ctx.user.assignedRegionIds.includes(target.primaryRegionId)) {
      return { ok: false, status: 403, error: '區域管理員不可跨區修改其他區域之帳號。' };
    }
  }
  if (target.id === ctx.user.id && patch.status === 'DISABLED') {
    return { ok: false, status: 400, error: '不可停用目前登入中的自身帳號。' };
  }

  const [regions, allProjects, prevAssignments] = await Promise.all([
    store.listRegions(),
    store.listProjects ? store.listProjects() : Promise.resolve([]),
    store.listUserRegionAssignments(target.id),
  ]);
  const regionMap = new Map(regions.map((r) => [r.id, r]));
  const projectMap = new Map(allProjects.map((p) => [p.id, p]));
  const nextPrimaryRegionId = patch.primaryRegionId ?? target.primaryRegionId;
  if (!VALID_REGIONS.has(nextPrimaryRegionId)) {
    return { ok: false, status: 400, error: '無效的區域代碼。' };
  }
  const primaryRegion = regionMap.get(nextPrimaryRegionId)!;

  const chosenPrimaryProject =
    patch.primarySiteId && projectMap.get(patch.primarySiteId)?.regionId === nextPrimaryRegionId
      ? projectMap.get(patch.primarySiteId)!
      : null;

  let replaceAssignments: UserRegionAssignmentRecord[] | undefined;
  let nextAssignedIds: RegionCode[];
  const nowIso = new Date().toISOString();

  if (patch.assignedRegionIds || patch.primaryRegionId) {
    const rawIds = (patch.assignedRegionIds ?? [nextPrimaryRegionId]).filter((r) =>
      VALID_REGIONS.has(r)
    );
    nextAssignedIds = Array.from(new Set<RegionCode>([nextPrimaryRegionId, ...rawIds]));
    if (!isSuper && nextAssignedIds.some((r) => !ctx.user.assignedRegionIds.includes(r))) {
      return { ok: false, status: 403, error: '區域管理員不可將帳號調整至未授權區域。' };
    }
    replaceAssignments = nextAssignedIds.map((rid) => {
      const reg = regionMap.get(rid)!;
      return {
        id: randomId('URA'),
        userId: target.id,
        regionId: rid,
        siteId:
          rid === nextPrimaryRegionId
            ? chosenPrimaryProject?.id || reg.siteId
            : reg.siteId,
        siteName:
          rid === nextPrimaryRegionId
            ? patch.primarySiteName?.trim() || chosenPrimaryProject?.name || reg.siteName
            : reg.siteName,
        createdAt: nowIso,
      };
    });
  } else {
    nextAssignedIds = prevAssignments.map((a) => a.regionId);
  }

  const nextRole = patch.roleCode ?? target.roleCode;
  if (!VALID_ROLES.has(nextRole)) {
    return { ok: false, status: 400, error: '無效的角色代碼。' };
  }

  const nextContractorId =
    nextRole === 'CONTRACTOR' || nextRole === 'GENERAL_USER'
      ? patch.contractorId !== undefined
        ? patch.contractorId
        : target.contractorId
      : null;

  const nextPrimarySiteId =
    chosenPrimaryProject?.id ||
    (patch.primaryRegionId && patch.primaryRegionId !== target.primaryRegionId
      ? primaryRegion.siteId
      : target.primarySiteId);
  const nextPrimarySiteName =
    patch.primarySiteName?.trim() ||
    chosenPrimaryProject?.name ||
    (patch.primaryRegionId && patch.primaryRegionId !== target.primaryRegionId
      ? primaryRegion.siteName
      : target.primarySiteName);

  await store.updateUser(
    target.id,
    {
      displayName: patch.displayName?.trim() ?? target.displayName,
      companyName: patch.companyName !== undefined ? patch.companyName.trim() : target.companyName,
      contractorId: nextContractorId,
      roleCode: nextRole,
      primaryRegionId: nextPrimaryRegionId,
      primarySiteId: nextPrimarySiteId,
      primarySiteName: nextPrimarySiteName,
      status: patch.status ?? target.status,
      updatedAt: nowIso,
    },
    replaceAssignments
  );

  if (store.syncUserRole && nextRole !== target.roleCode) {
    await store.syncUserRole(target.id, nextRole, ctx.user.username, nowIso);
  }

  // Sync user_scopes if regions, projects, role, or contractor changed
  const prevRegionSorted = [...new Set(prevAssignments.map((a) => a.regionId))].sort().join(',');
  const nextRegionSorted = [...new Set(nextAssignedIds)].sort().join(',');
  const scopeChanged =
    nextRole !== target.roleCode ||
    nextPrimaryRegionId !== target.primaryRegionId ||
    nextRegionSorted !== prevRegionSorted ||
    nextContractorId !== target.contractorId ||
    Boolean(patch.assignedProjectIds);

  let nextProjectIds: string[] = [nextPrimarySiteId];
  if (scopeChanged && store.replaceUserScopes) {
    const scopeLevel =
      nextRole === 'SUPER_ADMIN'
        ? 'ALL'
        : nextRole === 'CONTRACTOR'
          ? 'CONTRACTOR'
          : nextRole === 'GENERAL_USER'
            ? 'SELF'
            : 'PROJECT';

    const selectedProjects = (patch.assignedProjectIds ?? [])
      .map((pid) => projectMap.get(pid))
      .filter((p): p is ProjectRecord => Boolean(p && nextAssignedIds.includes(p.regionId)));

    const newScopes: UserScopeRecord[] =
      selectedProjects.length > 0
        ? selectedProjects.map((proj) => ({
            id: randomId('USC'),
            userId: target.id,
            regionId: proj.regionId,
            projectId: proj.id,
            contractorId: nextContractorId,
            scopeLevel,
            createdAt: nowIso,
          }))
        : nextAssignedIds.map((rid) => {
            const reg = regionMap.get(rid)!;
            const pid = rid === nextPrimaryRegionId ? nextPrimarySiteId : reg.siteId;
            return {
              id: randomId('USC'),
              userId: target.id,
              regionId: rid,
              projectId: projectMap.has(pid) ? pid : null,
              contractorId: nextContractorId,
              scopeLevel,
              createdAt: nowIso,
            };
          });
    await store.replaceUserScopes(target.id, newScopes);
    nextProjectIds = newScopes
      .map((s) => s.projectId)
      .filter((pid): pid is string => Boolean(pid));
  }

  // OWASP Session Management: IMMEDIATELY revoke active sessions on account disable OR major permission/scope change!
  const shouldRevokeSessions = patch.status === 'DISABLED' || scopeChanged;
  if (shouldRevokeSessions) {
    await store.revokeAllUserSessions(target.id, nowIso);
  }

  const actionCode =
    patch.status && patch.status !== target.status
      ? `USER_${patch.status}`
      : scopeChanged
        ? 'USER_PERMISSIONS_CHANGED'
        : 'USER_UPDATED';

  await recordSecurityAuditEvent(store, {
    actorUserId: ctx.user.id,
    actorUsername: ctx.user.username,
    actorRole: ctx.user.roleCode,
    regionId: nextPrimaryRegionId,
    module: 'IAM',
    action: actionCode,
    targetType: 'USER',
    targetId: target.id,
    result: 'SUCCESS',
    ipAddress,
    detail: `更新帳號 ${target.username}（角色 ${nextRole}、區域 ${nextAssignedIds.join(',')}、狀態 ${patch.status ?? target.status}${shouldRevokeSessions ? '；已自動撤銷既有工作階段' : ''}）`,
    createdAt: nowIso,
  });

  const refreshed = (await store.findUserById(target.id))!;
  return {
    ok: true,
    status: 200,
    data: {
      user: toPublicDto(refreshed, nextAssignedIds, nextProjectIds),
      sessionsRevoked: shouldRevokeSessions,
    },
  };
}

/**
 * Admin-initiated password reset:
 * - Recommended secure Day 8 mode (when `newPassword` is omitted): generates a single-use
 *   30-minute hashed reset token (`SS-RST-...`) returned ONCE to the admin; NEVER exposes existing password;
 *   immediately revokes all active sessions for the target user.
 * - Backward-compatible mode (when `newPassword` is explicitly passed): updates PBKDF2 hash,
 *   flags `must_change_password = 1`, and revokes all active sessions.
 */
export async function resetPasswordByAdmin(
  store: AuthDataStore,
  ctx: AuthenticatedContext,
  targetUserId: string,
  newPassword?: string,
  ipAddress = ''
): Promise<
  ServiceResult<{
    reset: true;
    mode: 'ONE_TIME_TOKEN' | 'DIRECT_TEMP_PASSWORD';
    resetToken?: string;
    expiresAt?: string;
  }>
> {
  if (!canManageAccounts(ctx)) {
    await recordSecurityAuditEvent(store, {
      actorUserId: ctx.user.id,
      actorUsername: ctx.user.username,
      actorRole: ctx.user.roleCode,
      regionId: ctx.activeRegion.id,
      module: 'IAM',
      action: 'UNAUTHORIZED_ACCESS',
      targetType: 'USER',
      targetId: targetUserId,
      result: 'DENIED',
      ipAddress,
      detail: '無管理權限者嘗試重設他人密碼遭拒',
    });
    return { ok: false, status: 403, error: '權限不足：僅系統管理員或區域管理員可重設密碼。' };
  }

  const target = await store.findUserById(targetUserId);
  if (!target) {
    return { ok: false, status: 404, error: '找不到指定帳號。' };
  }
  if (target.isDemo) {
    return { ok: false, status: 403, error: '內建公開示範帳號不可重設密碼。' };
  }

  const isSuper = ctx.user.roleCode === 'SUPER_ADMIN';
  if (!isSuper) {
    if (target.roleCode === 'SUPER_ADMIN') {
      return { ok: false, status: 403, error: '區域管理員不得重設系統管理員密碼。' };
    }
    if (!ctx.user.assignedRegionIds.includes(target.primaryRegionId)) {
      return { ok: false, status: 403, error: '區域管理員不可跨區重設他區帳號密碼。' };
    }
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  // Secure One-Time Reset Token Mode (default when newPassword is not supplied)
  if (!newPassword || !newPassword.trim()) {
    if (!store.createPasswordResetToken) {
      return { ok: false, status: 400, error: '請提供至少 8 個字元之新臨時密碼。' };
    }
    const rawResetToken = `SS-RST-${generateSessionToken().slice(0, 24).toUpperCase()}`;
    const tokenHash = await hashSessionToken(rawResetToken);
    const expiresAt = new Date(nowMs + RESET_TOKEN_TTL_MS).toISOString();

    if (store.revokeUserPasswordResetTokens) {
      await store.revokeUserPasswordResetTokens(target.id, nowIso);
    }
    await store.createPasswordResetToken({
      id: randomId('RST'),
      userId: target.id,
      tokenHash,
      createdByUserId: ctx.user.id,
      createdByUsername: ctx.user.username,
      expiresAt,
      usedAt: null,
      revokedAt: null,
      createdAt: nowIso,
    });
    await store.revokeAllUserSessions(target.id, nowIso);

    await recordSecurityAuditEvent(store, {
      actorUserId: ctx.user.id,
      actorUsername: ctx.user.username,
      actorRole: ctx.user.roleCode,
      regionId: target.primaryRegionId,
      module: 'IAM',
      action: 'USER_PASSWORD_RESET_INITIATED',
      targetType: 'USER',
      targetId: target.id,
      result: 'SUCCESS',
      ipAddress,
      detail: `管理員為帳號 ${target.username} 產生一次性密碼重設憑證（30 分鐘有效）並撤銷所有既有工作階段`,
      createdAt: nowIso,
    });

    return {
      ok: true,
      status: 200,
      data: {
        reset: true,
        mode: 'ONE_TIME_TOKEN',
        resetToken: rawResetToken,
        expiresAt,
      },
    };
  }

  // Backward-compatible temporary password reset mode
  if (newPassword.length < 8) {
    return { ok: false, status: 400, error: '重設之新密碼長度至少須為 8 個字元。' };
  }

  const newHash = await hashPassword(newPassword);
  await store.updateUserPassword(target.id, newHash, true, nowIso);
  await store.revokeAllUserSessions(target.id, nowIso);

  await recordSecurityAuditEvent(store, {
    actorUserId: ctx.user.id,
    actorUsername: ctx.user.username,
    actorRole: ctx.user.roleCode,
    regionId: target.primaryRegionId,
    module: 'IAM',
    action: 'USER_PASSWORD_RESET',
    targetType: 'USER',
    targetId: target.id,
    result: 'SUCCESS',
    ipAddress,
    detail: `管理員重設帳號 ${target.username} 之密碼並撤銷其舊工作階段（管理員不可檢視原密碼）`,
    createdAt: nowIso,
  });

  return { ok: true, status: 200, data: { reset: true, mode: 'DIRECT_TEMP_PASSWORD' } };
}

export async function completePasswordResetWithToken(
  store: AuthDataStore,
  input: { resetToken: string; newPassword: string; ipAddress?: string; nowMs?: number }
): Promise<ServiceResult<{ completed: true; username: string }>> {
  const rawToken = input.resetToken.trim();
  const newPassword = input.newPassword;
  if (!rawToken || !newPassword) {
    return { ok: false, status: 400, error: '請輸入一次性重設代碼與新密碼。' };
  }
  if (newPassword.length < 8) {
    return { ok: false, status: 400, error: '新密碼長度至少須為 8 個字元。' };
  }
  if (!store.findPasswordResetTokenByHash || !store.markPasswordResetTokenUsed) {
    return { ok: false, status: 503, error: '密碼重設服務尚未啟用。' };
  }

  const nowMs = input.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const tokenHash = await hashSessionToken(rawToken);
  const tokenRow = await store.findPasswordResetTokenByHash(tokenHash);
  if (!tokenRow || tokenRow.usedAt || tokenRow.revokedAt) {
    return { ok: false, status: 400, error: '一次性密碼重設代碼無效或已使用。' };
  }
  if (new Date(tokenRow.expiresAt).getTime() <= nowMs) {
    return { ok: false, status: 400, error: '一次性密碼重設代碼已過期，請聯繫管理員重新發起。' };
  }

  const user = await store.findUserById(tokenRow.userId);
  if (!user || user.status !== 'ACTIVE' || user.isDemo) {
    return { ok: false, status: 403, error: '目標帳號無法執行密碼重設。' };
  }

  const newHash = await hashPassword(newPassword);
  await store.updateUserPassword(user.id, newHash, false, nowIso);
  await store.markPasswordResetTokenUsed(tokenRow.id, nowIso);
  await store.revokeAllUserSessions(user.id, nowIso);

  await recordSecurityAuditEvent(store, {
    actorUserId: user.id,
    actorUsername: user.username,
    actorRole: user.roleCode,
    regionId: user.primaryRegionId,
    module: 'AUTH',
    action: 'AUTH_PASSWORD_RESET_COMPLETED',
    targetType: 'USER',
    targetId: user.id,
    result: 'SUCCESS',
    ipAddress: input.ipAddress || '',
    detail: `使用者透過一次性重設代碼完成密碼設定（原重設憑證已作廢）`,
    createdAt: nowIso,
  });

  return { ok: true, status: 200, data: { completed: true, username: user.username } };
}

/**
 * Enforces server-side Region -> Project -> Contractor data isolation for business APIs.
 * NEVER trusts client-provided regionId, projectId, contractorId, or role outside the authenticated session!
 */
export function enforceBusinessDataScope(
  ctx: AuthenticatedContext,
  requestedRegionId?: string,
  requestedContractorId?: string,
  requestedProjectId?: string
):
  | {
      ok: true;
      effectiveRegionId: RegionCode;
      effectiveContractorId?: string;
      effectiveProjectId?: string;
      isDemoOnly: boolean;
    }
  | { ok: false; status: 403; error: string } {
  const isDemoOnly = ctx.user.isDemo || ctx.user.roleCode === 'DEMO_GUEST';
  const isSuper = ctx.user.roleCode === 'SUPER_ADMIN' && !isDemoOnly;
  const reqRegion = (requestedRegionId || '').trim().toUpperCase() as RegionCode | '';

  let effectiveRegionId: RegionCode = ctx.activeRegion.id;
  if (reqRegion) {
    if (!VALID_REGIONS.has(reqRegion)) {
      return { ok: false, status: 403, error: `無效的區域代碼：${reqRegion}` };
    }
    if (!isSuper && !ctx.user.assignedRegionIds.includes(reqRegion)) {
      return {
        ok: false,
        status: 403,
        error: `存取遭拒：您無權跨區查詢「${REGION_NAMES[reqRegion]}」區域資料。`,
      };
    }
    effectiveRegionId = reqRegion;
  }

  const effectiveProjectId = requestedProjectId?.trim() || undefined;
  const allowedProjects = ctx.authorizedProjectIds ?? [];
  if (
    effectiveProjectId &&
    !isSuper &&
    allowedProjects.length > 0 &&
    !allowedProjects.includes(effectiveProjectId)
  ) {
    return {
      ok: false,
      status: 403,
      error: '存取遭拒：您無權存取未授權工地之資料。',
    };
  }

  let effectiveContractorId = requestedContractorId?.trim() || undefined;
  if (ctx.user.roleCode === 'CONTRACTOR') {
    const boundCtr = ctx.user.contractorId;
    if (!boundCtr) {
      return { ok: false, status: 403, error: '承攬商帳號尚未綁定所屬公司代碼。' };
    }
    if (effectiveContractorId && effectiveContractorId !== boundCtr) {
      return {
        ok: false,
        status: 403,
        error: '存取遭拒：承攬商僅能查看所屬公司資料，不得查詢其他承攬商資料。',
      };
    }
    effectiveContractorId = boundCtr;
  }

  return {
    ok: true,
    effectiveRegionId,
    effectiveContractorId,
    effectiveProjectId,
    isDemoOnly,
  };
}

export async function switchSessionRegion(
  store: AuthDataStore,
  ctx: AuthenticatedContext,
  targetRegionId: string,
  ipAddress = ''
): Promise<
  ServiceResult<{
    user: UserPublicDto;
    authorizedRegions: RegionRecord[];
    activeRegion: RegionRecord;
    permissions: string[];
    expiresAt: string;
  }>
> {
  const reqRegion = targetRegionId.trim().toUpperCase() as RegionCode;
  if (!VALID_REGIONS.has(reqRegion)) {
    return { ok: false, status: 400, error: `無效的目標區域代碼：${targetRegionId}` };
  }
  const targetRegion = ctx.authorizedRegions.find((r) => r.id === reqRegion);
  if (!targetRegion) {
    await recordSecurityAuditEvent(store, {
      actorUserId: ctx.user.id,
      actorUsername: ctx.user.username,
      actorRole: ctx.user.roleCode,
      regionId: reqRegion,
      module: 'AUTH',
      action: 'UNAUTHORIZED_ACCESS',
      targetType: 'REGION',
      targetId: reqRegion,
      result: 'DENIED',
      ipAddress,
      detail: `嘗試切換至未授權區域 ${reqRegion} 遭後端拒絕`,
    });
    return {
      ok: false,
      status: 403,
      error: `權限不足：您的帳號未授權切換至「${REGION_NAMES[reqRegion] || reqRegion}」。`,
    };
  }
  const nowIso = new Date().toISOString();
  if (store.updateSessionActiveRegion) {
    await store.updateSessionActiveRegion(ctx.session.tokenHash, targetRegion.id, nowIso);
  }
  await recordSecurityAuditEvent(store, {
    actorUserId: ctx.user.id,
    actorUsername: ctx.user.username,
    actorRole: ctx.user.roleCode,
    regionId: targetRegion.id,
    module: 'AUTH',
    action: 'AUTH_SWITCH_REGION',
    targetType: 'SESSION',
    targetId: ctx.session.id,
    result: 'SUCCESS',
    ipAddress,
    detail: `切換工作區域至 ${targetRegion.name} (${targetRegion.siteName})`,
    createdAt: nowIso,
  });
  return {
    ok: true,
    status: 200,
    data: {
      user: ctx.user,
      authorizedRegions: ctx.authorizedRegions,
      activeRegion: targetRegion,
      permissions: ctx.permissions,
      expiresAt: ctx.session.expiresAt,
    },
  };
}

export async function getRbacMatrixForAdmin(
  store: AuthDataStore,
  ctx: AuthenticatedContext
): Promise<
  ServiceResult<{
    roles: RoleRecord[];
    permissions: PermissionRecord[];
    safetyTierMappings: RoleSafetyTierMappingRecord[];
    regions: RegionRecord[];
    projects: ProjectRecord[];
  }>
> {
  if (!canManageAccounts(ctx)) {
    return { ok: false, status: 403, error: '權限不足：僅系統管理員或區域管理員可查閱角色權限矩陣。' };
  }
  const isSuper = ctx.user.roleCode === 'SUPER_ADMIN';
  const [roles, permissions, mappings, allRegions, allProjects] = await Promise.all([
    store.listRoles(),
    store.listPermissions ? store.listPermissions() : Promise.resolve([]),
    store.listRoleSafetyTierMappings ? store.listRoleSafetyTierMappings() : Promise.resolve([]),
    store.listRegions(),
    store.listProjects ? store.listProjects() : Promise.resolve([]),
  ]);

  const enrichedRoles: RoleRecord[] = roles.map((r) => ({
    ...r,
    name: SYSTEM_ROLE_NAMES[r.code] || r.name,
    permissions: Array.from(
      new Set([...(DEFAULT_ROLE_PERMISSIONS[r.code] ?? []), ...r.permissions])
    ),
  }));

  const allowedRegionSet = new Set(ctx.user.assignedRegionIds);
  return {
    ok: true,
    status: 200,
    data: {
      roles: enrichedRoles,
      permissions,
      safetyTierMappings: mappings.length > 0 ? mappings : DEFAULT_SAFETY_TIER_MAPPINGS,
      regions: isSuper ? allRegions : allRegions.filter((r) => allowedRegionSet.has(r.id)),
      projects: isSuper ? allProjects : allProjects.filter((p) => allowedRegionSet.has(p.regionId)),
    },
  };
}

export async function listAuditLogsForAdmin(
  store: AuthDataStore,
  ctx: AuthenticatedContext,
  filters?: { regionId?: string; action?: string; result?: string; q?: string; limit?: number }
): Promise<ServiceResult<{ logs: AuthAuditLogRecord[]; total: number }>> {
  if (!canManageAccounts(ctx) || !hasPermission(ctx, 'SYSTEM_VIEW_AUDIT')) {
    return { ok: false, status: 403, error: '權限不足：僅系統管理員或區域管理員可查閱操作稽核紀錄。' };
  }
  const isSuper = ctx.user.roleCode === 'SUPER_ADMIN';
  const requestedRegion = (filters?.regionId || '').trim().toUpperCase();
  if (!isSuper && requestedRegion && requestedRegion !== 'ALL') {
    if (!ctx.user.assignedRegionIds.includes(requestedRegion as RegionCode)) {
      return { ok: false, status: 403, error: '權限不足：區域管理員不可跨區查詢操作稽核紀錄。' };
    }
  }
  const logs = store.listAuditLogs
    ? await store.listAuditLogs({
        allowedRegionIds: isSuper ? undefined : ctx.user.assignedRegionIds,
        regionId: requestedRegion || undefined,
        action: filters?.action,
        result: filters?.result,
        q: filters?.q,
        limit: filters?.limit,
      })
    : [];
  return { ok: true, status: 200, data: { logs, total: logs.length } };
}

export async function listLoginLogsForAdmin(
  store: AuthDataStore,
  ctx: AuthenticatedContext,
  filters?: { userId?: string; username?: string; result?: string; regionId?: string; limit?: number }
): Promise<ServiceResult<{ logs: LoginLogRecord[]; total: number }>> {
  if (!canManageAccounts(ctx)) {
    return { ok: false, status: 403, error: '權限不足：僅系統管理員或區域管理員可查閱登入紀錄。' };
  }
  const isSuper = ctx.user.roleCode === 'SUPER_ADMIN';
  if (filters?.userId && !isSuper) {
    const target = await store.findUserById(filters.userId);
    if (target && !ctx.user.assignedRegionIds.includes(target.primaryRegionId)) {
      return { ok: false, status: 403, error: '權限不足：區域管理員不可跨區查閱他區帳號之登入紀錄。' };
    }
  }
  const logs = store.listLoginLogs
    ? await store.listLoginLogs({
        allowedRegionIds: isSuper ? undefined : ctx.user.assignedRegionIds,
        userId: filters?.userId,
        username: filters?.username,
        result: filters?.result,
        regionId: filters?.regionId,
        limit: filters?.limit,
      })
    : [];
  return { ok: true, status: 200, data: { logs, total: logs.length } };
}

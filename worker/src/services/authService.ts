import type {
  AuthDataStore,
  RegionCode,
  RegionRecord,
  SessionRecord,
  SystemRoleCode,
  UserInternalRecord,
  UserPublicDto,
  UserRegionAssignmentRecord,
} from '../repositories/authRepository';
import {
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  verifyPassword,
} from './authCrypto';

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const VALID_ROLES = new Set<SystemRoleCode>([
  'SUPER_ADMIN',
  'REGION_ADMIN',
  'SAFETY_OFFICER',
  'CONTRACTOR',
  'VIEWER',
]);
const VALID_REGIONS = new Set<RegionCode>(['NORTH', 'CENTRAL', 'SOUTH']);

export const SYSTEM_ROLE_NAMES: Record<SystemRoleCode, string> = {
  SUPER_ADMIN: '平台管理員',
  REGION_ADMIN: '區域管理員',
  SAFETY_OFFICER: '工安管理人員',
  CONTRACTOR: '承攬商',
  VIEWER: '唯讀使用者',
};

export const REGION_NAMES: Record<RegionCode, string> = {
  NORTH: '北區',
  CENTRAL: '中區',
  SOUTH: '南區',
};

export interface AuthenticatedContext {
  session: SessionRecord;
  user: UserPublicDto;
  authorizedRegions: RegionRecord[];
  activeRegion: RegionRecord;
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

function toPublicDto(
  u: UserInternalRecord,
  assignedRegionIds: RegionCode[]
): UserPublicDto {
  const uniqueRegions = Array.from(new Set<RegionCode>([u.primaryRegionId, ...assignedRegionIds]));
  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    companyName: u.companyName,
    contractorId: u.contractorId,
    roleCode: u.roleCode,
    roleName: SYSTEM_ROLE_NAMES[u.roleCode] || u.roleCode,
    primaryRegionId: u.primaryRegionId,
    primaryRegionName: REGION_NAMES[u.primaryRegionId] || u.primaryRegionId,
    primarySiteId: u.primarySiteId,
    primarySiteName: u.primarySiteName,
    assignedRegionIds: uniqueRegions,
    status: u.status,
    isDemo: u.isDemo,
    mustChangePassword: u.mustChangePassword,
    lastLoginAt: u.lastLoginAt,
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
  };
}

export async function loginUser(
  store: AuthDataStore,
  input: {
    username: string;
    password: string;
    regionId?: string;
    userAgent?: string;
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
  if (!username || !password) {
    return { ok: false, status: 400, error: '請輸入帳號與密碼。' };
  }

  const user = await store.findUserByUsername(username);
  if (!user) {
    return { ok: false, status: 401, error: '帳號或密碼錯誤。' };
  }
  if (user.status !== 'ACTIVE') {
    return { ok: false, status: 403, error: '此帳號已停用，請聯繫平台管理員。' };
  }

  const passwordValid = await verifyPassword(password, user.passwordHash);
  if (!passwordValid) {
    await store.writeAuditLog({
      id: randomId('AUD'),
      actorUserId: user.id,
      actorUsername: user.username,
      actorRole: user.roleCode,
      regionId: user.primaryRegionId,
      action: 'AUTH_LOGIN_FAILED',
      targetType: 'USER',
      targetId: user.id,
      detail: '密碼驗證失敗',
      createdAt: new Date().toISOString(),
    });
    return { ok: false, status: 401, error: '帳號或密碼錯誤。' };
  }

  const [allRegions, allRoles, assignments] = await Promise.all([
    store.listRegions(),
    store.listRoles(),
    store.listUserRegionAssignments(user.id),
  ]);

  const authorizedRegions =
    user.roleCode === 'SUPER_ADMIN' && !user.isDemo
      ? allRegions
      : allRegions.filter(
          (r) =>
            r.id === user.primaryRegionId ||
            assignments.some((a) => a.regionId === r.id)
        );

  const requestedRegion = (input.regionId || '').trim().toUpperCase() as RegionCode;
  let activeRegion: RegionRecord | undefined;

  if (requestedRegion) {
    activeRegion = authorizedRegions.find((r) => r.id === requestedRegion);
    if (!activeRegion) {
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
  const now = new Date();
  const nowIso = now.toISOString();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();

  await store.createSession({
    id: randomId('SES'),
    tokenHash,
    userId: user.id,
    activeRegionId: activeRegion.id,
    isDemo: user.isDemo,
    expiresAt,
    revokedAt: null,
    createdAt: nowIso,
    lastSeenAt: nowIso,
    userAgent: (input.userAgent || '').slice(0, 160),
  });

  await store.touchLastLogin(user.id, nowIso);
  await store.writeAuditLog({
    id: randomId('AUD'),
    actorUserId: user.id,
    actorUsername: user.username,
    actorRole: user.roleCode,
    regionId: activeRegion.id,
    action: user.isDemo ? 'AUTH_DEMO_LOGIN' : 'AUTH_LOGIN',
    targetType: 'SESSION',
    targetId: user.id,
    detail: `成功登入區域 ${activeRegion.name} (${activeRegion.siteName})`,
    createdAt: nowIso,
  });

  const roleInfo = allRoles.find((r) => r.code === user.roleCode);
  const publicUser = toPublicDto(
    { ...user, lastLoginAt: nowIso },
    authorizedRegions.map((r) => r.id)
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
      permissions: roleInfo?.permissions ?? [],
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

  const [allRegions, allRoles, assignments] = await Promise.all([
    store.listRegions(),
    store.listRoles(),
    store.listUserRegionAssignments(user.id),
  ]);

  const authorizedRegions =
    user.roleCode === 'SUPER_ADMIN' && !user.isDemo
      ? allRegions
      : allRegions.filter(
          (r) =>
            r.id === user.primaryRegionId ||
            assignments.some((a) => a.regionId === r.id)
        );

  const activeRegion =
    authorizedRegions.find((r) => r.id === session.activeRegionId) ??
    authorizedRegions.find((r) => r.id === user.primaryRegionId) ??
    authorizedRegions[0];

  if (!activeRegion) {
    return { ok: false, status: 403, error: '帳號無有效授權區域。' };
  }

  const roleInfo = allRoles.find((r) => r.code === user.roleCode);
  return {
    ok: true,
    status: 200,
    data: {
      session,
      user: toPublicDto(user, authorizedRegions.map((r) => r.id)),
      authorizedRegions,
      activeRegion,
      permissions: roleInfo?.permissions ?? [],
    },
  };
}

export async function logoutSessionToken(
  store: AuthDataStore,
  rawToken: string | null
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
      await store.writeAuditLog({
        id: randomId('AUD'),
        actorUserId: user.id,
        actorUsername: user.username,
        actorRole: user.roleCode,
        regionId: session.activeRegionId,
        action: 'AUTH_LOGOUT',
        targetType: 'SESSION',
        targetId: session.id,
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
  input: { currentPassword: string; newPassword: string }
): Promise<ServiceResult<{ changed: true }>> {
  if (ctx.user.isDemo) {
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
  await store.writeAuditLog({
    id: randomId('AUD'),
    actorUserId: user.id,
    actorUsername: user.username,
    actorRole: user.roleCode,
    regionId: ctx.activeRegion.id,
    action: 'AUTH_CHANGE_PASSWORD',
    targetType: 'USER',
    targetId: user.id,
    detail: '使用者自行修改密碼並撤銷其餘裝置工作階段',
    createdAt: nowIso,
  });

  return { ok: true, status: 200, data: { changed: true } };
}

function canManageAccounts(ctx: AuthenticatedContext): boolean {
  if (ctx.user.isDemo) return false;
  return ctx.user.roleCode === 'SUPER_ADMIN' || ctx.user.roleCode === 'REGION_ADMIN';
}

export async function listUsersForAdmin(
  store: AuthDataStore,
  ctx: AuthenticatedContext,
  filters?: { regionId?: string; roleCode?: string; status?: string; q?: string }
): Promise<ServiceResult<{ users: UserPublicDto[]; total: number }>> {
  if (!canManageAccounts(ctx)) {
    return {
      ok: false,
      status: 403,
      error: '權限不足：僅正式平台管理員或區域管理員可查詢帳號管理清單（示範帳號無權存取）。',
    };
  }

  const isSuper = ctx.user.roleCode === 'SUPER_ADMIN';
  const requestedRegion = (filters?.regionId || '').trim().toUpperCase();
  if (!isSuper && requestedRegion && requestedRegion !== 'ALL') {
    if (!ctx.user.assignedRegionIds.includes(requestedRegion as RegionCode)) {
      return {
        ok: false,
        status: 403,
        error: '權限不足：區域管理員不可跨區查詢未授權區域之帳號資料。',
      };
    }
  }

  const [rows, allAssignments] = await Promise.all([
    store.listUsers({
      allowedRegionIds: isSuper ? undefined : ctx.user.assignedRegionIds,
      regionId: requestedRegion || undefined,
      roleCode: filters?.roleCode,
      status: filters?.status,
      q: filters?.q,
    }),
    store.listAllUserRegionAssignments(),
  ]);

  const byUser = new Map<string, RegionCode[]>();
  for (const a of allAssignments) {
    const arr = byUser.get(a.userId) ?? [];
    arr.push(a.regionId);
    byUser.set(a.userId, arr);
  }

  const users = rows.map((u) => toPublicDto(u, byUser.get(u.id) ?? []));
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
    primarySiteName?: string;
  }
): Promise<ServiceResult<{ user: UserPublicDto }>> {
  if (!canManageAccounts(ctx)) {
    return { ok: false, status: 403, error: '權限不足：僅平台或區域管理員可建立帳號。' };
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
      return { ok: false, status: 403, error: '區域管理員不得建立平台管理員帳號。' };
    }
    if (!ctx.user.assignedRegionIds.includes(input.primaryRegionId)) {
      return { ok: false, status: 403, error: '區域管理員不可跨區建立帳號。' };
    }
  }

  const existing = await store.findUserByUsername(username);
  if (existing) {
    return { ok: false, status: 409, error: `帳號「${username}」已存在，請改用其他帳號名稱。` };
  }

  const regions = await store.listRegions();
  const regionMap = new Map(regions.map((r) => [r.id, r]));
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

  const nowIso = new Date().toISOString();
  const userId = randomId('USR');
  const passwordHash = await hashPassword(input.password);
  const newUser: UserInternalRecord = {
    id: userId,
    username,
    displayName: input.displayName.trim(),
    companyName: (input.companyName || '').trim(),
    contractorId: input.roleCode === 'CONTRACTOR' ? (input.contractorId || null) : null,
    roleCode: input.roleCode,
    primaryRegionId: primaryRegion.id,
    primarySiteId: primaryRegion.siteId,
    primarySiteName: input.primarySiteName?.trim() || primaryRegion.siteName,
    passwordHash,
    status: 'ACTIVE',
    isDemo: false,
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
      siteId: reg.siteId,
      siteName: rid === primaryRegion.id ? newUser.primarySiteName : reg.siteName,
      createdAt: nowIso,
    };
  });

  await store.createUser(newUser, assignments);
  await store.writeAuditLog({
    id: randomId('AUD'),
    actorUserId: ctx.user.id,
    actorUsername: ctx.user.username,
    actorRole: ctx.user.roleCode,
    regionId: primaryRegion.id,
    action: 'USER_CREATED',
    targetType: 'USER',
    targetId: userId,
    detail: `建立帳號 ${username}（角色 ${input.roleCode}、區域 ${uniqueAssigned.join(',')}）`,
    createdAt: nowIso,
  });

  return { ok: true, status: 201, data: { user: toPublicDto(newUser, uniqueAssigned) } };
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
    primarySiteName?: string;
    status?: 'ACTIVE' | 'DISABLED';
  }
): Promise<ServiceResult<{ user: UserPublicDto }>> {
  if (!canManageAccounts(ctx)) {
    return { ok: false, status: 403, error: '權限不足：僅平台或區域管理員可編輯帳號。' };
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
      return { ok: false, status: 403, error: '區域管理員不得異動平台管理員帳號。' };
    }
    if (!ctx.user.assignedRegionIds.includes(target.primaryRegionId)) {
      return { ok: false, status: 403, error: '區域管理員不可跨區修改其他區域之帳號。' };
    }
  }
  if (target.id === ctx.user.id && patch.status === 'DISABLED') {
    return { ok: false, status: 400, error: '不可停用目前登入中的自身帳號。' };
  }

  const regions = await store.listRegions();
  const regionMap = new Map(regions.map((r) => [r.id, r]));
  const nextPrimaryRegionId = patch.primaryRegionId ?? target.primaryRegionId;
  if (!VALID_REGIONS.has(nextPrimaryRegionId)) {
    return { ok: false, status: 400, error: '無效的區域代碼。' };
  }
  const primaryRegion = regionMap.get(nextPrimaryRegionId)!;

  let replaceAssignments: UserRegionAssignmentRecord[] | undefined;
  let nextAssignedIds: RegionCode[];

  if (patch.assignedRegionIds || patch.primaryRegionId) {
    const rawIds = (patch.assignedRegionIds ?? [nextPrimaryRegionId]).filter((r) =>
      VALID_REGIONS.has(r)
    );
    nextAssignedIds = Array.from(new Set<RegionCode>([nextPrimaryRegionId, ...rawIds]));
    if (!isSuper && nextAssignedIds.some((r) => !ctx.user.assignedRegionIds.includes(r))) {
      return { ok: false, status: 403, error: '區域管理員不可將帳號調整至未授權區域。' };
    }
    const nowIso = new Date().toISOString();
    replaceAssignments = nextAssignedIds.map((rid) => {
      const reg = regionMap.get(rid)!;
      return {
        id: randomId('URA'),
        userId: target.id,
        regionId: rid,
        siteId: reg.siteId,
        siteName:
          rid === nextPrimaryRegionId
            ? patch.primarySiteName?.trim() || reg.siteName
            : reg.siteName,
        createdAt: nowIso,
      };
    });
  } else {
    const currentAssignments = await store.listUserRegionAssignments(target.id);
    nextAssignedIds = currentAssignments.map((a) => a.regionId);
  }

  const nowIso = new Date().toISOString();
  const nextRole = patch.roleCode ?? target.roleCode;
  if (!VALID_ROLES.has(nextRole)) {
    return { ok: false, status: 400, error: '無效的角色代碼。' };
  }

  await store.updateUser(
    target.id,
    {
      displayName: patch.displayName?.trim() ?? target.displayName,
      companyName: patch.companyName !== undefined ? patch.companyName.trim() : target.companyName,
      contractorId:
        nextRole === 'CONTRACTOR'
          ? patch.contractorId !== undefined
            ? patch.contractorId
            : target.contractorId
          : null,
      roleCode: nextRole,
      primaryRegionId: nextPrimaryRegionId,
      primarySiteId: primaryRegion.siteId,
      primarySiteName: patch.primarySiteName?.trim() || primaryRegion.siteName,
      status: patch.status ?? target.status,
      updatedAt: nowIso,
    },
    replaceAssignments
  );

  if (patch.status === 'DISABLED') {
    await store.revokeAllUserSessions(target.id, nowIso);
  }

  await store.writeAuditLog({
    id: randomId('AUD'),
    actorUserId: ctx.user.id,
    actorUsername: ctx.user.username,
    actorRole: ctx.user.roleCode,
    regionId: nextPrimaryRegionId,
    action: patch.status && patch.status !== target.status ? `USER_${patch.status}` : 'USER_UPDATED',
    targetType: 'USER',
    targetId: target.id,
    detail: `更新帳號 ${target.username}（角色 ${nextRole}、狀態 ${patch.status ?? target.status}）`,
    createdAt: nowIso,
  });

  const refreshed = (await store.findUserById(target.id))!;
  return { ok: true, status: 200, data: { user: toPublicDto(refreshed, nextAssignedIds) } };
}

export async function resetPasswordByAdmin(
  store: AuthDataStore,
  ctx: AuthenticatedContext,
  targetUserId: string,
  newPassword: string
): Promise<ServiceResult<{ reset: true }>> {
  if (!canManageAccounts(ctx)) {
    return { ok: false, status: 403, error: '權限不足：僅平台或區域管理員可重設密碼。' };
  }
  if (!newPassword || newPassword.length < 8) {
    return { ok: false, status: 400, error: '重設之新密碼長度至少須為 8 個字元。' };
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
      return { ok: false, status: 403, error: '區域管理員不得重設平台管理員密碼。' };
    }
    if (!ctx.user.assignedRegionIds.includes(target.primaryRegionId)) {
      return { ok: false, status: 403, error: '區域管理員不可跨區重設他區帳號密碼。' };
    }
  }

  const nowIso = new Date().toISOString();
  const newHash = await hashPassword(newPassword);
  await store.updateUserPassword(target.id, newHash, true, nowIso);
  await store.revokeAllUserSessions(target.id, nowIso);

  await store.writeAuditLog({
    id: randomId('AUD'),
    actorUserId: ctx.user.id,
    actorUsername: ctx.user.username,
    actorRole: ctx.user.roleCode,
    regionId: target.primaryRegionId,
    action: 'USER_PASSWORD_RESET',
    targetType: 'USER',
    targetId: target.id,
    detail: `管理員重設帳號 ${target.username} 之密碼並撤銷其舊工作階段（管理員不可檢視原密碼）`,
    createdAt: nowIso,
  });

  return { ok: true, status: 200, data: { reset: true } };
}

/**
 * Enforces server-side region & contractor data isolation for business APIs (e.g. /api/risk/*).
 * NEVER trusts client-provided region_id or contractor_id outside the authenticated user's scope!
 */
export function enforceBusinessDataScope(
  ctx: AuthenticatedContext,
  requestedRegionId?: string,
  requestedContractorId?: string
):
  | { ok: true; effectiveRegionId: RegionCode; effectiveContractorId?: string }
  | { ok: false; status: 403; error: string } {
  const isSuper = ctx.user.roleCode === 'SUPER_ADMIN' && !ctx.user.isDemo;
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

  return { ok: true, effectiveRegionId, effectiveContractorId };
}

export async function switchSessionRegion(
  store: AuthDataStore,
  ctx: AuthenticatedContext,
  targetRegionId: string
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
  await store.writeAuditLog({
    id: randomId('AUD'),
    actorUserId: ctx.user.id,
    actorUsername: ctx.user.username,
    actorRole: ctx.user.roleCode,
    regionId: targetRegion.id,
    action: 'AUTH_SWITCH_REGION',
    targetType: 'SESSION',
    targetId: ctx.session.id,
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

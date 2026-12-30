import type { D1DatabaseLike } from '../types';

export type SystemRoleCode =
  | 'SUPER_ADMIN'
  | 'REGION_ADMIN'
  | 'SAFETY_OFFICER'
  | 'CONTRACTOR'
  | 'GENERAL_USER'
  | 'VIEWER'
  | 'DEMO_GUEST';

export type RegionCode = 'NORTH' | 'CENTRAL' | 'SOUTH';

export type ScopeLevel = 'ALL' | 'REGION' | 'PROJECT' | 'CONTRACTOR' | 'SELF';

export type PermissionCategory =
  | 'PAGE_ACCESS'
  | 'DATA_READ'
  | 'DATA_CREATE'
  | 'DATA_UPDATE'
  | 'CASE_APPROVE'
  | 'REPORT_EXPORT'
  | 'SYSTEM_SETTINGS';

export type LoginResultCode = 'SUCCESS' | 'FAILED' | 'LOCKED' | 'DISABLED' | 'REGION_DENIED';

export interface RegionRecord {
  id: RegionCode;
  code: RegionCode;
  name: string;
  siteId: string;
  siteName: string;
  siteLocation: string;
  description: string;
  status: string;
}

export interface ProjectRecord {
  id: string;
  regionId: RegionCode;
  code: string;
  name: string;
  location: string;
  status: string;
  isDemo: boolean;
}

export interface PermissionRecord {
  code: string;
  category: PermissionCategory;
  name: string;
  description: string;
}

export interface RoleSafetyTierMappingRecord {
  roleCode: SystemRoleCode;
  iamRoleName: string;
  safetyTierCode: string;
  safetyTierName: string;
  businessResponsibility: string;
  isDemoOnly: boolean;
}

export interface RoleRecord {
  code: SystemRoleCode;
  name: string;
  description: string;
  permissions: string[];
}

export interface UserScopeRecord {
  id: string;
  userId: string;
  regionId: RegionCode;
  projectId: string | null;
  contractorId: string | null;
  scopeLevel: ScopeLevel;
  createdAt: string;
}

export interface UserInternalRecord {
  id: string;
  username: string;
  displayName: string;
  companyName: string;
  contractorId: string | null;
  roleCode: SystemRoleCode;
  primaryRegionId: RegionCode;
  primarySiteId: string;
  primarySiteName: string;
  passwordHash: string;
  status: 'ACTIVE' | 'DISABLED';
  isDemo: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface UserPublicDto {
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

export interface UserRegionAssignmentRecord {
  id: string;
  userId: string;
  regionId: RegionCode;
  siteId: string;
  siteName: string;
  createdAt: string;
}

export interface SessionRecord {
  id: string;
  tokenHash: string;
  userId: string;
  activeRegionId: RegionCode;
  activeProjectId?: string | null;
  isDemo: boolean;
  expiresAt: string;
  revokedAt: string | null;
  revokeReason?: string;
  createdAt: string;
  lastSeenAt: string;
  userAgent: string;
}

export interface PasswordResetTokenRecord {
  id: string;
  userId: string;
  tokenHash: string;
  createdByUserId: string | null;
  createdByUsername: string;
  expiresAt: string;
  usedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface LoginLogRecord {
  id: string;
  userId: string | null;
  username: string;
  roleCode: string;
  regionId: string | null;
  projectId: string | null;
  result: LoginResultCode;
  failureReason: string;
  ipAddress: string;
  userAgent: string;
  isDemo: boolean;
  createdAt: string;
}

export interface AuthAuditLogRecord {
  id: string;
  actorUserId: string | null;
  actorUsername: string;
  actorRole: string;
  regionId: string | null;
  module?: string;
  action: string;
  targetType: string;
  targetId: string | null;
  result?: 'SUCCESS' | 'DENIED' | 'FAILED';
  ipAddress?: string;
  detail: string;
  createdAt: string;
}

export interface AuthDataStore {
  listRegions(): Promise<RegionRecord[]>;
  getRegionById(regionId: string): Promise<RegionRecord | null>;
  listRoles(): Promise<RoleRecord[]>;
  listProjects?(regionId?: string): Promise<ProjectRecord[]>;
  listPermissions?(): Promise<PermissionRecord[]>;
  listRolePermissions?(roleCode?: SystemRoleCode): Promise<Array<{ roleCode: SystemRoleCode; permissionCode: string }>>;
  listRoleSafetyTierMappings?(): Promise<RoleSafetyTierMappingRecord[]>;
  findUserByUsername(username: string): Promise<UserInternalRecord | null>;
  findUserById(userId: string): Promise<UserInternalRecord | null>;
  listUsers(filters?: {
    allowedRegionIds?: RegionCode[];
    regionId?: string;
    roleCode?: string;
    status?: string;
    q?: string;
  }): Promise<UserInternalRecord[]>;
  listUserRegionAssignments(userId: string): Promise<UserRegionAssignmentRecord[]>;
  listAllUserRegionAssignments(): Promise<UserRegionAssignmentRecord[]>;
  listUserScopes?(userId: string): Promise<UserScopeRecord[]>;
  listAllUserScopes?(): Promise<UserScopeRecord[]>;
  replaceUserScopes?(userId: string, scopes: UserScopeRecord[]): Promise<void>;
  syncUserRole?(
    userId: string,
    roleCode: SystemRoleCode,
    assignedBy: string,
    assignedAt: string
  ): Promise<void>;
  createUser(
    user: UserInternalRecord,
    assignments: UserRegionAssignmentRecord[]
  ): Promise<void>;
  updateUser(
    userId: string,
    patch: Partial<
      Pick<
        UserInternalRecord,
        | 'displayName'
        | 'companyName'
        | 'contractorId'
        | 'roleCode'
        | 'primaryRegionId'
        | 'primarySiteId'
        | 'primarySiteName'
        | 'status'
        | 'updatedAt'
      >
    >,
    replaceAssignments?: UserRegionAssignmentRecord[]
  ): Promise<void>;
  updateUserPassword(
    userId: string,
    passwordHash: string,
    mustChangePassword: boolean,
    updatedAt: string
  ): Promise<void>;
  touchLastLogin(userId: string, loginAt: string): Promise<void>;
  createSession(session: SessionRecord): Promise<void>;
  findSessionByTokenHash(tokenHash: string): Promise<SessionRecord | null>;
  updateSessionActiveRegion?(
    tokenHash: string,
    activeRegionId: RegionCode,
    lastSeenAt: string
  ): Promise<void>;
  revokeSessionByTokenHash(tokenHash: string, revokedAt: string): Promise<void>;
  revokeAllUserSessions(userId: string, revokedAt: string, exceptTokenHash?: string): Promise<void>;
  createPasswordResetToken?(record: PasswordResetTokenRecord): Promise<void>;
  findPasswordResetTokenByHash?(tokenHash: string): Promise<PasswordResetTokenRecord | null>;
  markPasswordResetTokenUsed?(id: string, usedAt: string): Promise<void>;
  revokeUserPasswordResetTokens?(userId: string, revokedAt: string): Promise<void>;
  writeLoginLog?(entry: LoginLogRecord): Promise<void>;
  countRecentFailedLogins?(username: string, ipAddress: string, sinceIso: string): Promise<number>;
  listLoginLogs?(filters?: {
    allowedRegionIds?: RegionCode[];
    userId?: string;
    username?: string;
    result?: string;
    regionId?: string;
    limit?: number;
  }): Promise<LoginLogRecord[]>;
  writeAuditLog(entry: AuthAuditLogRecord): Promise<void>;
  listAuditLogs?(filters?: {
    allowedRegionIds?: RegionCode[];
    regionId?: string;
    action?: string;
    result?: string;
    actorUsername?: string;
    q?: string;
    limit?: number;
  }): Promise<AuthAuditLogRecord[]>;
}

interface RawRegionRow {
  id: string;
  code: string;
  name: string;
  site_id: string;
  site_name: string;
  site_location: string;
  description: string;
  status: string;
}

interface RawProjectRow {
  id: string;
  region_id: string;
  code: string;
  name: string;
  location: string;
  status: string;
  is_demo: number;
}

interface RawPermissionRow {
  code: string;
  category: string;
  name: string;
  description: string;
}

interface RawRolePermissionRow {
  role_code: string;
  permission_code: string;
}

interface RawRoleSafetyTierRow {
  role_code: string;
  iam_role_name: string;
  safety_tier_code: string;
  safety_tier_name: string;
  business_responsibility: string;
  is_demo_only: number;
}

interface RawRoleRow {
  code: string;
  name: string;
  description: string;
  permissions_json: string;
}

interface RawUserRow {
  id: string;
  username: string;
  display_name: string;
  company_name: string;
  contractor_id: string | null;
  role_code: string;
  primary_region_id: string;
  primary_site_id: string;
  primary_site_name: string;
  password_hash: string;
  status: string;
  is_demo: number;
  must_change_password: number;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
  created_by: string;
}

interface RawAssignmentRow {
  id: string;
  user_id: string;
  region_id: string;
  site_id: string;
  site_name: string;
  created_at: string;
}

interface RawUserScopeRow {
  id: string;
  user_id: string;
  region_id: string;
  project_id: string | null;
  contractor_id: string | null;
  scope_level: string;
  created_at: string;
}

interface RawSessionRow {
  id: string;
  token_hash: string;
  user_id: string;
  active_region_id: string;
  active_project_id?: string | null;
  is_demo: number;
  expires_at: string;
  revoked_at: string | null;
  revoke_reason?: string;
  created_at: string;
  last_seen_at: string;
  user_agent: string;
}

interface RawPasswordResetRow {
  id: string;
  user_id: string;
  token_hash: string;
  created_by_user_id: string | null;
  created_by_username: string;
  expires_at: string;
  used_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

interface RawLoginLogRow {
  id: string;
  user_id: string | null;
  username: string;
  role_code: string;
  region_id: string | null;
  project_id: string | null;
  result: string;
  failure_reason: string;
  ip_address: string;
  user_agent: string;
  is_demo: number;
  created_at: string;
}

interface RawAuditLogRow {
  id: string;
  actor_user_id: string | null;
  actor_username: string;
  actor_role: string;
  region_id: string | null;
  module?: string;
  action: string;
  target_type: string;
  target_id: string | null;
  result?: string;
  ip_address?: string;
  detail: string;
  created_at: string;
}

function mapRegion(r: RawRegionRow): RegionRecord {
  return {
    id: r.id as RegionCode,
    code: r.code as RegionCode,
    name: r.name,
    siteId: r.site_id,
    siteName: r.site_name,
    siteLocation: r.site_location || '',
    description: r.description || '',
    status: r.status,
  };
}

function mapProject(r: RawProjectRow): ProjectRecord {
  return {
    id: r.id,
    regionId: r.region_id as RegionCode,
    code: r.code,
    name: r.name,
    location: r.location || '',
    status: r.status,
    isDemo: r.is_demo === 1,
  };
}

function mapUser(r: RawUserRow): UserInternalRecord {
  return {
    id: r.id,
    username: r.username,
    displayName: r.display_name,
    companyName: r.company_name || '',
    contractorId: r.contractor_id,
    roleCode: r.role_code as SystemRoleCode,
    primaryRegionId: r.primary_region_id as RegionCode,
    primarySiteId: r.primary_site_id,
    primarySiteName: r.primary_site_name,
    passwordHash: r.password_hash,
    status: r.status === 'DISABLED' ? 'DISABLED' : 'ACTIVE',
    isDemo: r.is_demo === 1,
    mustChangePassword: r.must_change_password === 1,
    lastLoginAt: r.last_login_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    createdBy: r.created_by,
  };
}

function mapAssignment(r: RawAssignmentRow): UserRegionAssignmentRecord {
  return {
    id: r.id,
    userId: r.user_id,
    regionId: r.region_id as RegionCode,
    siteId: r.site_id,
    siteName: r.site_name,
    createdAt: r.created_at,
  };
}

function mapUserScope(r: RawUserScopeRow): UserScopeRecord {
  return {
    id: r.id,
    userId: r.user_id,
    regionId: r.region_id as RegionCode,
    projectId: r.project_id,
    contractorId: r.contractor_id,
    scopeLevel: r.scope_level as ScopeLevel,
    createdAt: r.created_at,
  };
}

function mapSession(r: RawSessionRow): SessionRecord {
  return {
    id: r.id,
    tokenHash: r.token_hash,
    userId: r.user_id,
    activeRegionId: r.active_region_id as RegionCode,
    activeProjectId: r.active_project_id ?? null,
    isDemo: r.is_demo === 1,
    expiresAt: r.expires_at,
    revokedAt: r.revoked_at,
    revokeReason: r.revoke_reason || '',
    createdAt: r.created_at,
    lastSeenAt: r.last_seen_at,
    userAgent: r.user_agent || '',
  };
}

function mapLoginLog(r: RawLoginLogRow): LoginLogRecord {
  return {
    id: r.id,
    userId: r.user_id,
    username: r.username,
    roleCode: r.role_code || '',
    regionId: r.region_id,
    projectId: r.project_id,
    result: r.result as LoginResultCode,
    failureReason: r.failure_reason || '',
    ipAddress: r.ip_address || '',
    userAgent: r.user_agent || '',
    isDemo: r.is_demo === 1,
    createdAt: r.created_at,
  };
}

function mapAuditLog(r: RawAuditLogRow): AuthAuditLogRecord {
  return {
    id: r.id,
    actorUserId: r.actor_user_id,
    actorUsername: r.actor_username,
    actorRole: r.actor_role,
    regionId: r.region_id,
    module: r.module || 'IAM',
    action: r.action,
    targetType: r.target_type,
    targetId: r.target_id,
    result: (r.result as 'SUCCESS' | 'DENIED' | 'FAILED') || 'SUCCESS',
    ipAddress: r.ip_address || '',
    detail: r.detail || '',
    createdAt: r.created_at,
  };
}

export class D1AuthRepository implements AuthDataStore {
  constructor(private readonly db: D1DatabaseLike) {}

  async listRegions(): Promise<RegionRecord[]> {
    const res = await this.db
      .prepare(
        "SELECT * FROM regions WHERE status = 'ACTIVE' ORDER BY CASE id WHEN 'NORTH' THEN 1 WHEN 'CENTRAL' THEN 2 WHEN 'SOUTH' THEN 3 ELSE 4 END"
      )
      .all<RawRegionRow>();
    return (res.results ?? []).map(mapRegion);
  }

  async getRegionById(regionId: string): Promise<RegionRecord | null> {
    const row = await this.db
      .prepare('SELECT * FROM regions WHERE id = ?1 LIMIT 1')
      .bind(regionId)
      .first<RawRegionRow>();
    return row ? mapRegion(row) : null;
  }

  async listProjects(regionId?: string): Promise<ProjectRecord[]> {
    try {
      if (regionId && regionId !== 'ALL') {
        const res = await this.db
          .prepare("SELECT * FROM projects WHERE region_id = ?1 AND status = 'ACTIVE' ORDER BY code ASC")
          .bind(regionId)
          .all<RawProjectRow>();
        return (res.results ?? []).map(mapProject);
      }
      const res = await this.db
        .prepare("SELECT * FROM projects WHERE status = 'ACTIVE' ORDER BY region_id ASC, code ASC")
        .all<RawProjectRow>();
      return (res.results ?? []).map(mapProject);
    } catch {
      // Pre-0022 fallback: derive 1 primary project per region
      const regs = await this.listRegions();
      return regs
        .filter((r) => !regionId || regionId === 'ALL' || r.id === regionId)
        .map((r) => ({
          id: r.siteId,
          regionId: r.id,
          code: r.siteId,
          name: r.siteName,
          location: r.siteLocation,
          status: r.status,
          isDemo: true,
        }));
    }
  }

  async listRoles(): Promise<RoleRecord[]> {
    const res = await this.db.prepare('SELECT * FROM roles').all<RawRoleRow>();
    const normalized = await this.listRolePermissions();
    const permByRole = new Map<string, Set<string>>();
    for (const rp of normalized) {
      const s = permByRole.get(rp.roleCode) ?? new Set<string>();
      s.add(rp.permissionCode);
      permByRole.set(rp.roleCode, s);
    }

    return (res.results ?? []).map((r) => {
      const legacyPerms = JSON.parse(r.permissions_json || '[]') as string[];
      const merged = new Set<string>([...legacyPerms, ...(permByRole.get(r.code) ?? [])]);
      return {
        code: r.code as SystemRoleCode,
        name: r.name,
        description: r.description,
        permissions: Array.from(merged),
      };
    });
  }

  async listPermissions(): Promise<PermissionRecord[]> {
    try {
      const res = await this.db
        .prepare('SELECT * FROM permissions ORDER BY category ASC, code ASC')
        .all<RawPermissionRow>();
      return (res.results ?? []).map((p) => ({
        code: p.code,
        category: p.category as PermissionCategory,
        name: p.name,
        description: p.description || '',
      }));
    } catch {
      return [];
    }
  }

  async listRolePermissions(
    roleCode?: SystemRoleCode
  ): Promise<Array<{ roleCode: SystemRoleCode; permissionCode: string }>> {
    try {
      if (roleCode) {
        const res = await this.db
          .prepare('SELECT role_code, permission_code FROM role_permissions WHERE role_code = ?1')
          .bind(roleCode)
          .all<RawRolePermissionRow>();
        return (res.results ?? []).map((r) => ({
          roleCode: r.role_code as SystemRoleCode,
          permissionCode: r.permission_code,
        }));
      }
      const res = await this.db
        .prepare('SELECT role_code, permission_code FROM role_permissions')
        .all<RawRolePermissionRow>();
      return (res.results ?? []).map((r) => ({
        roleCode: r.role_code as SystemRoleCode,
        permissionCode: r.permission_code,
      }));
    } catch {
      return [];
    }
  }

  async listRoleSafetyTierMappings(): Promise<RoleSafetyTierMappingRecord[]> {
    try {
      const res = await this.db
        .prepare('SELECT * FROM role_safety_tier_mappings ORDER BY is_demo_only ASC, role_code ASC')
        .all<RawRoleSafetyTierRow>();
      return (res.results ?? []).map((r) => ({
        roleCode: r.role_code as SystemRoleCode,
        iamRoleName: r.iam_role_name,
        safetyTierCode: r.safety_tier_code,
        safetyTierName: r.safety_tier_name,
        businessResponsibility: r.business_responsibility,
        isDemoOnly: r.is_demo_only === 1,
      }));
    } catch {
      return [];
    }
  }

  async findUserByUsername(username: string): Promise<UserInternalRecord | null> {
    const row = await this.db
      .prepare('SELECT * FROM users WHERE LOWER(username) = LOWER(?1) LIMIT 1')
      .bind(username.trim())
      .first<RawUserRow>();
    return row ? mapUser(row) : null;
  }

  async findUserById(userId: string): Promise<UserInternalRecord | null> {
    const row = await this.db
      .prepare('SELECT * FROM users WHERE id = ?1 LIMIT 1')
      .bind(userId)
      .first<RawUserRow>();
    return row ? mapUser(row) : null;
  }

  async listUsers(filters?: {
    allowedRegionIds?: RegionCode[];
    regionId?: string;
    roleCode?: string;
    status?: string;
    q?: string;
  }): Promise<UserInternalRecord[]> {
    const conds: string[] = [];
    const binds: (string | number)[] = [];
    let idx = 1;

    if (filters?.allowedRegionIds && filters.allowedRegionIds.length > 0) {
      const ph1 = filters.allowedRegionIds.map(() => `?${idx++}`).join(', ');
      const ph2 = filters.allowedRegionIds.map(() => `?${idx++}`).join(', ');
      conds.push(
        `(primary_region_id IN (${ph1}) OR id IN (SELECT user_id FROM user_region_assignments WHERE region_id IN (${ph2})))`
      );
      binds.push(...filters.allowedRegionIds, ...filters.allowedRegionIds);
    }

    if (filters?.regionId && filters.regionId !== 'ALL') {
      conds.push(
        `(primary_region_id = ?${idx} OR id IN (SELECT user_id FROM user_region_assignments WHERE region_id = ?${idx}))`
      );
      binds.push(filters.regionId);
      idx += 1;
    }

    if (filters?.roleCode && filters.roleCode !== 'ALL') {
      conds.push(`role_code = ?${idx++}`);
      binds.push(filters.roleCode);
    }

    if (filters?.status && filters.status !== 'ALL') {
      conds.push(`status = ?${idx++}`);
      binds.push(filters.status);
    }

    if (filters?.q?.trim()) {
      const pattern = `%${filters.q.trim()}%`;
      conds.push(
        `(username LIKE ?${idx} OR display_name LIKE ?${idx} OR company_name LIKE ?${idx} OR primary_site_name LIKE ?${idx} OR COALESCE(contractor_id, '') LIKE ?${idx})`
      );
      binds.push(pattern);
      idx += 1;
    }

    const where = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';
    const res = await this.db
      .prepare(`SELECT * FROM users ${where} ORDER BY is_demo ASC, created_at DESC`)
      .bind(...binds)
      .all<RawUserRow>();
    return (res.results ?? []).map(mapUser);
  }

  async listUserRegionAssignments(userId: string): Promise<UserRegionAssignmentRecord[]> {
    const res = await this.db
      .prepare('SELECT * FROM user_region_assignments WHERE user_id = ?1 ORDER BY region_id ASC')
      .bind(userId)
      .all<RawAssignmentRow>();
    return (res.results ?? []).map(mapAssignment);
  }

  async listAllUserRegionAssignments(): Promise<UserRegionAssignmentRecord[]> {
    const res = await this.db
      .prepare('SELECT * FROM user_region_assignments ORDER BY user_id ASC, region_id ASC')
      .all<RawAssignmentRow>();
    return (res.results ?? []).map(mapAssignment);
  }

  async listUserScopes(userId: string): Promise<UserScopeRecord[]> {
    try {
      const res = await this.db
        .prepare('SELECT * FROM user_scopes WHERE user_id = ?1 ORDER BY region_id ASC, project_id ASC')
        .bind(userId)
        .all<RawUserScopeRow>();
      return (res.results ?? []).map(mapUserScope);
    } catch {
      return [];
    }
  }

  async listAllUserScopes(): Promise<UserScopeRecord[]> {
    try {
      const res = await this.db
        .prepare('SELECT * FROM user_scopes ORDER BY user_id ASC, region_id ASC')
        .all<RawUserScopeRow>();
      return (res.results ?? []).map(mapUserScope);
    } catch {
      return [];
    }
  }

  async replaceUserScopes(userId: string, scopes: UserScopeRecord[]): Promise<void> {
    try {
      await this.db.prepare('DELETE FROM user_scopes WHERE user_id = ?1').bind(userId).run();
      for (const s of scopes) {
        await this.db
          .prepare(
            `INSERT OR IGNORE INTO user_scopes (id, user_id, region_id, project_id, contractor_id, scope_level, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`
          )
          .bind(s.id, s.userId, s.regionId, s.projectId, s.contractorId, s.scopeLevel, s.createdAt)
          .run();
      }
    } catch {
      // Pre-0022 compatibility
    }
  }

  async syncUserRole(
    userId: string,
    roleCode: SystemRoleCode,
    assignedBy: string,
    assignedAt: string
  ): Promise<void> {
    try {
      await this.db.prepare('DELETE FROM user_roles WHERE user_id = ?1').bind(userId).run();
      await this.db
        .prepare(
          'INSERT OR IGNORE INTO user_roles (user_id, role_code, assigned_by, assigned_at) VALUES (?1, ?2, ?3, ?4)'
        )
        .bind(userId, roleCode, assignedBy, assignedAt)
        .run();
    } catch {
      // Pre-0022 compatibility
    }
  }

  async createUser(
    user: UserInternalRecord,
    assignments: UserRegionAssignmentRecord[]
  ): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO users (
          id, username, display_name, company_name, contractor_id, role_code,
          primary_region_id, primary_site_id, primary_site_name, password_hash,
          status, is_demo, must_change_password, last_login_at, created_at, updated_at, created_by
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17)`
      )
      .bind(
        user.id,
        user.username,
        user.displayName,
        user.companyName,
        user.contractorId,
        user.roleCode,
        user.primaryRegionId,
        user.primarySiteId,
        user.primarySiteName,
        user.passwordHash,
        user.status,
        user.isDemo ? 1 : 0,
        user.mustChangePassword ? 1 : 0,
        user.lastLoginAt,
        user.createdAt,
        user.updatedAt,
        user.createdBy
      )
      .run();

    for (const a of assignments) {
      await this.db
        .prepare(
          `INSERT OR IGNORE INTO user_region_assignments (id, user_id, region_id, site_id, site_name, created_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6)`
        )
        .bind(a.id, a.userId, a.regionId, a.siteId, a.siteName, a.createdAt)
        .run();
    }

    await this.syncUserRole(user.id, user.roleCode, user.createdBy, user.createdAt);
  }

  async updateUser(
    userId: string,
    patch: Partial<
      Pick<
        UserInternalRecord,
        | 'displayName'
        | 'companyName'
        | 'contractorId'
        | 'roleCode'
        | 'primaryRegionId'
        | 'primarySiteId'
        | 'primarySiteName'
        | 'status'
        | 'updatedAt'
      >
    >,
    replaceAssignments?: UserRegionAssignmentRecord[]
  ): Promise<void> {
    const sets: string[] = [];
    const binds: (string | number | null)[] = [];
    let idx = 1;

    if (patch.displayName !== undefined) {
      sets.push(`display_name = ?${idx++}`);
      binds.push(patch.displayName);
    }
    if (patch.companyName !== undefined) {
      sets.push(`company_name = ?${idx++}`);
      binds.push(patch.companyName);
    }
    if (patch.contractorId !== undefined) {
      sets.push(`contractor_id = ?${idx++}`);
      binds.push(patch.contractorId);
    }
    if (patch.roleCode !== undefined) {
      sets.push(`role_code = ?${idx++}`);
      binds.push(patch.roleCode);
    }
    if (patch.primaryRegionId !== undefined) {
      sets.push(`primary_region_id = ?${idx++}`);
      binds.push(patch.primaryRegionId);
    }
    if (patch.primarySiteId !== undefined) {
      sets.push(`primary_site_id = ?${idx++}`);
      binds.push(patch.primarySiteId);
    }
    if (patch.primarySiteName !== undefined) {
      sets.push(`primary_site_name = ?${idx++}`);
      binds.push(patch.primarySiteName);
    }
    if (patch.status !== undefined) {
      sets.push(`status = ?${idx++}`);
      binds.push(patch.status);
    }
    sets.push(`updated_at = ?${idx++}`);
    binds.push(patch.updatedAt ?? new Date().toISOString());
    binds.push(userId);

    await this.db
      .prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?${idx}`)
      .bind(...binds)
      .run();

    if (replaceAssignments) {
      await this.db
        .prepare('DELETE FROM user_region_assignments WHERE user_id = ?1')
        .bind(userId)
        .run();
      for (const a of replaceAssignments) {
        await this.db
          .prepare(
            `INSERT OR IGNORE INTO user_region_assignments (id, user_id, region_id, site_id, site_name, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)`
          )
          .bind(a.id, a.userId, a.regionId, a.siteId, a.siteName, a.createdAt)
          .run();
      }
    }
  }

  async updateUserPassword(
    userId: string,
    passwordHash: string,
    mustChangePassword: boolean,
    updatedAt: string
  ): Promise<void> {
    await this.db
      .prepare(
        'UPDATE users SET password_hash = ?1, must_change_password = ?2, updated_at = ?3 WHERE id = ?4'
      )
      .bind(passwordHash, mustChangePassword ? 1 : 0, updatedAt, userId)
      .run();
  }

  async touchLastLogin(userId: string, loginAt: string): Promise<void> {
    await this.db
      .prepare('UPDATE users SET last_login_at = ?1, updated_at = ?1 WHERE id = ?2')
      .bind(loginAt, userId)
      .run();
  }

  async createSession(session: SessionRecord): Promise<void> {
    try {
      await this.db
        .prepare(
          `INSERT INTO sessions (
            id, token_hash, user_id, active_region_id, active_project_id, is_demo, expires_at, revoked_at, revoke_reason, created_at, last_seen_at, user_agent
          ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)`
        )
        .bind(
          session.id,
          session.tokenHash,
          session.userId,
          session.activeRegionId,
          session.activeProjectId ?? null,
          session.isDemo ? 1 : 0,
          session.expiresAt,
          session.revokedAt,
          session.revokeReason ?? '',
          session.createdAt,
          session.lastSeenAt,
          session.userAgent
        )
        .run();
    } catch {
      await this.db
        .prepare(
          `INSERT INTO sessions (
            id, token_hash, user_id, active_region_id, is_demo, expires_at, revoked_at, created_at, last_seen_at, user_agent
          ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)`
        )
        .bind(
          session.id,
          session.tokenHash,
          session.userId,
          session.activeRegionId,
          session.isDemo ? 1 : 0,
          session.expiresAt,
          session.revokedAt,
          session.createdAt,
          session.lastSeenAt,
          session.userAgent
        )
        .run();
    }
  }

  async findSessionByTokenHash(tokenHash: string): Promise<SessionRecord | null> {
    const row = await this.db
      .prepare('SELECT * FROM sessions WHERE token_hash = ?1 LIMIT 1')
      .bind(tokenHash)
      .first<RawSessionRow>();
    return row ? mapSession(row) : null;
  }

  async updateSessionActiveRegion(
    tokenHash: string,
    activeRegionId: RegionCode,
    lastSeenAt: string
  ): Promise<void> {
    await this.db
      .prepare(
        'UPDATE sessions SET active_region_id = ?1, last_seen_at = ?2 WHERE token_hash = ?3 AND revoked_at IS NULL'
      )
      .bind(activeRegionId, lastSeenAt, tokenHash)
      .run();
  }

  async revokeSessionByTokenHash(tokenHash: string, revokedAt: string): Promise<void> {
    await this.db
      .prepare('UPDATE sessions SET revoked_at = ?1 WHERE token_hash = ?2 AND revoked_at IS NULL')
      .bind(revokedAt, tokenHash)
      .run();
  }

  async revokeAllUserSessions(
    userId: string,
    revokedAt: string,
    exceptTokenHash?: string
  ): Promise<void> {
    if (exceptTokenHash) {
      await this.db
        .prepare(
          'UPDATE sessions SET revoked_at = ?1 WHERE user_id = ?2 AND token_hash != ?3 AND revoked_at IS NULL'
        )
        .bind(revokedAt, userId, exceptTokenHash)
        .run();
      return;
    }
    await this.db
      .prepare('UPDATE sessions SET revoked_at = ?1 WHERE user_id = ?2 AND revoked_at IS NULL')
      .bind(revokedAt, userId)
      .run();
  }

  async createPasswordResetToken(record: PasswordResetTokenRecord): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO password_reset_tokens (
          id, user_id, token_hash, created_by_user_id, created_by_username, expires_at, used_at, revoked_at, created_at
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`
      )
      .bind(
        record.id,
        record.userId,
        record.tokenHash,
        record.createdByUserId,
        record.createdByUsername,
        record.expiresAt,
        record.usedAt,
        record.revokedAt,
        record.createdAt
      )
      .run();
  }

  async findPasswordResetTokenByHash(tokenHash: string): Promise<PasswordResetTokenRecord | null> {
    const row = await this.db
      .prepare('SELECT * FROM password_reset_tokens WHERE token_hash = ?1 LIMIT 1')
      .bind(tokenHash)
      .first<RawPasswordResetRow>();
    if (!row) return null;
    return {
      id: row.id,
      userId: row.user_id,
      tokenHash: row.token_hash,
      createdByUserId: row.created_by_user_id,
      createdByUsername: row.created_by_username,
      expiresAt: row.expires_at,
      usedAt: row.used_at,
      revokedAt: row.revoked_at,
      createdAt: row.created_at,
    };
  }

  async markPasswordResetTokenUsed(id: string, usedAt: string): Promise<void> {
    await this.db
      .prepare('UPDATE password_reset_tokens SET used_at = ?1 WHERE id = ?2')
      .bind(usedAt, id)
      .run();
  }

  async revokeUserPasswordResetTokens(userId: string, revokedAt: string): Promise<void> {
    await this.db
      .prepare(
        'UPDATE password_reset_tokens SET revoked_at = ?1 WHERE user_id = ?2 AND used_at IS NULL AND revoked_at IS NULL'
      )
      .bind(revokedAt, userId)
      .run();
  }

  async writeLoginLog(entry: LoginLogRecord): Promise<void> {
    try {
      await this.db
        .prepare(
          `INSERT INTO login_logs (
            id, user_id, username, role_code, region_id, project_id, result, failure_reason, ip_address, user_agent, is_demo, created_at
          ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)`
        )
        .bind(
          entry.id,
          entry.userId,
          entry.username,
          entry.roleCode,
          entry.regionId,
          entry.projectId,
          entry.result,
          entry.failureReason,
          entry.ipAddress,
          entry.userAgent,
          entry.isDemo ? 1 : 0,
          entry.createdAt
        )
        .run();
    } catch {
      // Pre-0022 fallback: non-fatal
    }
  }

  async countRecentFailedLogins(
    username: string,
    ipAddress: string,
    sinceIso: string
  ): Promise<number> {
    try {
      const row = await this.db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM login_logs
           WHERE result IN ('FAILED', 'LOCKED')
             AND created_at >= ?1
             AND (LOWER(username) = LOWER(?2) OR (ip_address != '' AND ip_address = ?3))`
        )
        .bind(sinceIso, username.trim(), ipAddress.trim())
        .first<{ cnt: number }>();
      return Number(row?.cnt ?? 0);
    } catch {
      return 0;
    }
  }

  async listLoginLogs(filters?: {
    allowedRegionIds?: RegionCode[];
    userId?: string;
    username?: string;
    result?: string;
    regionId?: string;
    limit?: number;
  }): Promise<LoginLogRecord[]> {
    try {
      const conds: string[] = [];
      const binds: (string | number)[] = [];
      let idx = 1;

      if (filters?.allowedRegionIds && filters.allowedRegionIds.length > 0) {
        const ph = filters.allowedRegionIds.map(() => `?${idx++}`).join(', ');
        conds.push(`region_id IN (${ph})`);
        binds.push(...filters.allowedRegionIds);
      }
      if (filters?.userId) {
        conds.push(`user_id = ?${idx++}`);
        binds.push(filters.userId);
      }
      if (filters?.username?.trim()) {
        conds.push(`LOWER(username) LIKE LOWER(?${idx++})`);
        binds.push(`%${filters.username.trim()}%`);
      }
      if (filters?.result && filters.result !== 'ALL') {
        conds.push(`result = ?${idx++}`);
        binds.push(filters.result);
      }
      if (filters?.regionId && filters.regionId !== 'ALL') {
        conds.push(`region_id = ?${idx++}`);
        binds.push(filters.regionId);
      }

      const where = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';
      const limit = Math.min(200, Math.max(1, filters?.limit ?? 80));
      binds.push(limit);

      const res = await this.db
        .prepare(`SELECT * FROM login_logs ${where} ORDER BY created_at DESC LIMIT ?${idx}`)
        .bind(...binds)
        .all<RawLoginLogRow>();
      return (res.results ?? []).map(mapLoginLog);
    } catch {
      return [];
    }
  }

  async writeAuditLog(entry: AuthAuditLogRecord): Promise<void> {
    try {
      await this.db
        .prepare(
          `INSERT INTO auth_audit_logs (
            id, actor_user_id, actor_username, actor_role, region_id, module, action, target_type, target_id, result, ip_address, detail, created_at
          ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)`
        )
        .bind(
          entry.id,
          entry.actorUserId,
          entry.actorUsername,
          entry.actorRole,
          entry.regionId,
          entry.module || 'IAM',
          entry.action,
          entry.targetType,
          entry.targetId,
          entry.result || 'SUCCESS',
          entry.ipAddress || '',
          entry.detail,
          entry.createdAt
        )
        .run();
    } catch {
      await this.db
        .prepare(
          `INSERT INTO auth_audit_logs (
            id, actor_user_id, actor_username, actor_role, region_id, action, target_type, target_id, detail, created_at
          ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)`
        )
        .bind(
          entry.id,
          entry.actorUserId,
          entry.actorUsername,
          entry.actorRole,
          entry.regionId,
          entry.action,
          entry.targetType,
          entry.targetId,
          entry.detail,
          entry.createdAt
        )
        .run();
    }
  }

  async listAuditLogs(filters?: {
    allowedRegionIds?: RegionCode[];
    regionId?: string;
    action?: string;
    result?: string;
    actorUsername?: string;
    q?: string;
    limit?: number;
  }): Promise<AuthAuditLogRecord[]> {
    const conds: string[] = [];
    const binds: (string | number)[] = [];
    let idx = 1;

    if (filters?.allowedRegionIds && filters.allowedRegionIds.length > 0) {
      const ph = filters.allowedRegionIds.map(() => `?${idx++}`).join(', ');
      conds.push(`region_id IN (${ph})`);
      binds.push(...filters.allowedRegionIds);
    }
    if (filters?.regionId && filters.regionId !== 'ALL') {
      conds.push(`region_id = ?${idx++}`);
      binds.push(filters.regionId);
    }
    if (filters?.action && filters.action !== 'ALL') {
      conds.push(`action = ?${idx++}`);
      binds.push(filters.action);
    }
    if (filters?.result && filters.result !== 'ALL') {
      conds.push(`COALESCE(result, 'SUCCESS') = ?${idx++}`);
      binds.push(filters.result);
    }
    if (filters?.actorUsername?.trim()) {
      conds.push(`LOWER(actor_username) LIKE LOWER(?${idx++})`);
      binds.push(`%${filters.actorUsername.trim()}%`);
    }
    if (filters?.q?.trim()) {
      const p = `%${filters.q.trim()}%`;
      conds.push(
        `(actor_username LIKE ?${idx} OR action LIKE ?${idx} OR target_type LIKE ?${idx} OR COALESCE(target_id, '') LIKE ?${idx} OR detail LIKE ?${idx})`
      );
      binds.push(p);
      idx += 1;
    }

    const where = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';
    const limit = Math.min(200, Math.max(1, filters?.limit ?? 100));
    binds.push(limit);

    const res = await this.db
      .prepare(`SELECT * FROM auth_audit_logs ${where} ORDER BY created_at DESC LIMIT ?${idx}`)
      .bind(...binds)
      .all<RawAuditLogRow>();
    return (res.results ?? []).map(mapAuditLog);
  }
}

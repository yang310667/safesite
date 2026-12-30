import type { D1DatabaseLike } from '../types';

export type SystemRoleCode =
  | 'SUPER_ADMIN'
  | 'REGION_ADMIN'
  | 'SAFETY_OFFICER'
  | 'CONTRACTOR'
  | 'VIEWER';

export type RegionCode = 'NORTH' | 'CENTRAL' | 'SOUTH';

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

export interface RoleRecord {
  code: SystemRoleCode;
  name: string;
  description: string;
  permissions: string[];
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
  isDemo: boolean;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
  lastSeenAt: string;
  userAgent: string;
}

export interface AuthAuditLogRecord {
  id: string;
  actorUserId: string | null;
  actorUsername: string;
  actorRole: string;
  regionId: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  detail: string;
  createdAt: string;
}

export interface AuthDataStore {
  listRegions(): Promise<RegionRecord[]>;
  getRegionById(regionId: string): Promise<RegionRecord | null>;
  listRoles(): Promise<RoleRecord[]>;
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
  writeAuditLog(entry: AuthAuditLogRecord): Promise<void>;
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

interface RawSessionRow {
  id: string;
  token_hash: string;
  user_id: string;
  active_region_id: string;
  is_demo: number;
  expires_at: string;
  revoked_at: string | null;
  created_at: string;
  last_seen_at: string;
  user_agent: string;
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

function mapSession(r: RawSessionRow): SessionRecord {
  return {
    id: r.id,
    tokenHash: r.token_hash,
    userId: r.user_id,
    activeRegionId: r.active_region_id as RegionCode,
    isDemo: r.is_demo === 1,
    expiresAt: r.expires_at,
    revokedAt: r.revoked_at,
    createdAt: r.created_at,
    lastSeenAt: r.last_seen_at,
    userAgent: r.user_agent || '',
  };
}

export class D1AuthRepository implements AuthDataStore {
  constructor(private readonly db: D1DatabaseLike) {}

  async listRegions(): Promise<RegionRecord[]> {
    const res = await this.db
      .prepare("SELECT * FROM regions WHERE status = 'ACTIVE' ORDER BY CASE id WHEN 'NORTH' THEN 1 WHEN 'CENTRAL' THEN 2 WHEN 'SOUTH' THEN 3 ELSE 4 END")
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

  async listRoles(): Promise<RoleRecord[]> {
    const res = await this.db.prepare('SELECT * FROM roles').all<RawRoleRow>();
    return (res.results ?? []).map((r) => ({
      code: r.code as SystemRoleCode,
      name: r.name,
      description: r.description,
      permissions: JSON.parse(r.permissions_json || '[]') as string[],
    }));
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
        `(username LIKE ?${idx} OR display_name LIKE ?${idx} OR company_name LIKE ?${idx} OR primary_site_name LIKE ?${idx})`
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

  async writeAuditLog(entry: AuthAuditLogRecord): Promise<void> {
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

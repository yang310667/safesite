import { beforeEach, describe, expect, it } from 'vitest';
import {
  hashPassword,
  verifyPassword,
} from '../worker/src/services/authCrypto';
import type {
  AuthAuditLogRecord,
  AuthDataStore,
  RegionCode,
  RegionRecord,
  RoleRecord,
  SessionRecord,
  UserInternalRecord,
  UserRegionAssignmentRecord,
} from '../worker/src/repositories/authRepository';
import {
  authenticateSessionToken,
  changeOwnPassword,
  createUserByAdmin,
  enforceBusinessDataScope,
  listUsersForAdmin,
  loginUser,
  logoutSessionToken,
  resetPasswordByAdmin,
  updateUserByAdmin,
} from '../worker/src/services/authService';
import { DEMO_REGION_CREDENTIALS } from '@/types/auth';
import { createSeedDatabaseForRegion } from '@/mock/regionalSeedFactory';

class MemoryAuthStore implements AuthDataStore {
  regions: RegionRecord[] = [
    {
      id: 'NORTH',
      code: 'NORTH',
      name: '北區',
      siteId: 'SITE-FAB-X1',
      siteName: '新竹先進製程晶圓廠新建工程 (Fab-X1)',
      siteLocation: '新竹',
      description: '北區',
      status: 'ACTIVE',
    },
    {
      id: 'CENTRAL',
      code: 'CENTRAL',
      name: '中區',
      siteId: 'SITE-CENTRAL-FAB2',
      siteName: '台中精密封測與廠務擴建工程 (Fab-C2)',
      siteLocation: '台中',
      description: '中區',
      status: 'ACTIVE',
    },
    {
      id: 'SOUTH',
      code: 'SOUTH',
      name: '南區',
      siteId: 'SITE-SOUTH-FAB3',
      siteName: '台南先進微影廠房統包工程 (Fab-S3)',
      siteLocation: '台南',
      description: '南區',
      status: 'ACTIVE',
    },
  ];
  roles: RoleRecord[] = [
    { code: 'SUPER_ADMIN', name: '平台管理員', description: '', permissions: ['ALL_REGIONS', 'MANAGE_USERS'] },
    { code: 'REGION_ADMIN', name: '區域管理員', description: '', permissions: ['ASSIGNED_REGIONS', 'MANAGE_REGION_USERS'] },
    { code: 'SAFETY_OFFICER', name: '工安管理人員', description: '', permissions: ['ASSIGNED_REGIONS', 'MANAGE_SITE_SAFETY'] },
    { code: 'CONTRACTOR', name: '承攬商', description: '', permissions: ['ASSIGNED_REGIONS', 'OWN_CONTRACTOR_ONLY'] },
    { code: 'VIEWER', name: '唯讀使用者', description: '', permissions: ['ASSIGNED_REGIONS', 'READ_ONLY'] },
  ];
  users: UserInternalRecord[] = [];
  assignments: UserRegionAssignmentRecord[] = [];
  sessions: SessionRecord[] = [];
  auditLogs: AuthAuditLogRecord[] = [];

  async listRegions() {
    return this.regions;
  }
  async getRegionById(regionId: string) {
    return this.regions.find((r) => r.id === regionId) ?? null;
  }
  async listRoles() {
    return this.roles;
  }
  async findUserByUsername(username: string) {
    return this.users.find((u) => u.username.toLowerCase() === username.toLowerCase()) ?? null;
  }
  async findUserById(userId: string) {
    return this.users.find((u) => u.id === userId) ?? null;
  }
  async listUsers(filters?: {
    allowedRegionIds?: RegionCode[];
    regionId?: string;
    roleCode?: string;
    status?: string;
    q?: string;
  }) {
    return this.users.filter((u) => {
      const assigned = this.assignments.filter((a) => a.userId === u.id).map((a) => a.regionId);
      const userRegs = new Set([u.primaryRegionId, ...assigned]);
      if (filters?.allowedRegionIds?.length) {
        if (!filters.allowedRegionIds.some((r) => userRegs.has(r))) return false;
      }
      if (filters?.regionId && filters.regionId !== 'ALL') {
        if (!userRegs.has(filters.regionId as RegionCode)) return false;
      }
      if (filters?.roleCode && filters.roleCode !== 'ALL' && u.roleCode !== filters.roleCode) {
        return false;
      }
      if (filters?.status && filters.status !== 'ALL' && u.status !== filters.status) {
        return false;
      }
      if (filters?.q?.trim()) {
        const q = filters.q.trim().toLowerCase();
        if (
          !u.username.toLowerCase().includes(q) &&
          !u.displayName.toLowerCase().includes(q) &&
          !u.companyName.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }
  async listUserRegionAssignments(userId: string) {
    return this.assignments.filter((a) => a.userId === userId);
  }
  async listAllUserRegionAssignments() {
    return this.assignments;
  }
  async createUser(user: UserInternalRecord, assignments: UserRegionAssignmentRecord[]) {
    this.users.push({ ...user });
    this.assignments.push(...assignments);
  }
  async updateUser(
    userId: string,
    patch: Partial<UserInternalRecord>,
    replaceAssignments?: UserRegionAssignmentRecord[]
  ) {
    const idx = this.users.findIndex((u) => u.id === userId);
    if (idx >= 0) {
      this.users[idx] = { ...this.users[idx], ...patch };
    }
    if (replaceAssignments) {
      this.assignments = this.assignments.filter((a) => a.userId !== userId);
      this.assignments.push(...replaceAssignments);
    }
  }
  async updateUserPassword(
    userId: string,
    passwordHash: string,
    mustChangePassword: boolean,
    updatedAt: string
  ) {
    const u = this.users.find((x) => x.id === userId);
    if (u) {
      u.passwordHash = passwordHash;
      u.mustChangePassword = mustChangePassword;
      u.updatedAt = updatedAt;
    }
  }
  async touchLastLogin(userId: string, loginAt: string) {
    const u = this.users.find((x) => x.id === userId);
    if (u) u.lastLoginAt = loginAt;
  }
  async createSession(session: SessionRecord) {
    this.sessions.push({ ...session });
  }
  async findSessionByTokenHash(tokenHash: string) {
    return this.sessions.find((s) => s.tokenHash === tokenHash) ?? null;
  }
  async revokeSessionByTokenHash(tokenHash: string, revokedAt: string) {
    const s = this.sessions.find((x) => x.tokenHash === tokenHash);
    if (s && !s.revokedAt) s.revokedAt = revokedAt;
  }
  async revokeAllUserSessions(userId: string, revokedAt: string, exceptTokenHash?: string) {
    for (const s of this.sessions) {
      if (s.userId === userId && s.tokenHash !== exceptTokenHash && !s.revokedAt) {
        s.revokedAt = revokedAt;
      }
    }
  }
  async writeAuditLog(entry: AuthAuditLogRecord) {
    this.auditLogs.push(entry);
  }
}

async function seedStore(): Promise<MemoryAuthStore> {
  const store = new MemoryAuthStore();
  const now = '2026-12-29T00:00:00.000Z';
  const [demoHash, adminHash, regHash, ctrHash, disHash] = await Promise.all([
    hashPassword('SafeSiteDemo123!'),
    hashPassword('SuperAdminPass#99'),
    hashPassword('RegionNorth2026!'),
    hashPassword('Contractor2026!'),
    hashPassword('DisabledAcc2026!'),
  ]);

  const seedUsers: Array<[UserInternalRecord, RegionCode[]]> = [
    [
      {
        id: 'USR-DEMO-NORTH',
        username: 'demo_north',
        displayName: '北區工安示範帳號',
        companyName: 'SafeSite 北區示範',
        contractorId: null,
        roleCode: 'SAFETY_OFFICER',
        primaryRegionId: 'NORTH',
        primarySiteId: 'SITE-FAB-X1',
        primarySiteName: '新竹先進製程晶圓廠新建工程 (Fab-X1)',
        passwordHash: demoHash,
        status: 'ACTIVE',
        isDemo: true,
        mustChangePassword: false,
        lastLoginAt: null,
        createdAt: now,
        updatedAt: now,
        createdBy: 'SYSTEM',
      },
      ['NORTH'],
    ],
    [
      {
        id: 'USR-DEMO-CENTRAL',
        username: 'demo_central',
        displayName: '中區工安示範帳號',
        companyName: 'SafeSite 中區示範',
        contractorId: null,
        roleCode: 'SAFETY_OFFICER',
        primaryRegionId: 'CENTRAL',
        primarySiteId: 'SITE-CENTRAL-FAB2',
        primarySiteName: '台中精密封測與廠務擴建工程 (Fab-C2)',
        passwordHash: demoHash,
        status: 'ACTIVE',
        isDemo: true,
        mustChangePassword: false,
        lastLoginAt: null,
        createdAt: now,
        updatedAt: now,
        createdBy: 'SYSTEM',
      },
      ['CENTRAL'],
    ],
    [
      {
        id: 'USR-DEMO-SOUTH',
        username: 'demo_south',
        displayName: '南區工安示範帳號',
        companyName: 'SafeSite 南區示範',
        contractorId: null,
        roleCode: 'SAFETY_OFFICER',
        primaryRegionId: 'SOUTH',
        primarySiteId: 'SITE-SOUTH-FAB3',
        primarySiteName: '台南先進微影廠房統包工程 (Fab-S3)',
        passwordHash: demoHash,
        status: 'ACTIVE',
        isDemo: true,
        mustChangePassword: false,
        lastLoginAt: null,
        createdAt: now,
        updatedAt: now,
        createdBy: 'SYSTEM',
      },
      ['SOUTH'],
    ],
    [
      {
        id: 'USR-SUPER',
        username: 'safesite_admin',
        displayName: '平台系統管理員',
        companyName: 'SafeSite 總部',
        contractorId: null,
        roleCode: 'SUPER_ADMIN',
        primaryRegionId: 'NORTH',
        primarySiteId: 'SITE-FAB-X1',
        primarySiteName: '新竹先進製程晶圓廠新建工程 (Fab-X1)',
        passwordHash: adminHash,
        status: 'ACTIVE',
        isDemo: false,
        mustChangePassword: false,
        lastLoginAt: null,
        createdAt: now,
        updatedAt: now,
        createdBy: 'BOOTSTRAP',
      },
      ['NORTH', 'CENTRAL', 'SOUTH'],
    ],
    [
      {
        id: 'USR-REG-NORTH',
        username: 'region_north',
        displayName: '北區管理員',
        companyName: '北區營運處',
        contractorId: null,
        roleCode: 'REGION_ADMIN',
        primaryRegionId: 'NORTH',
        primarySiteId: 'SITE-FAB-X1',
        primarySiteName: '新竹先進製程晶圓廠新建工程 (Fab-X1)',
        passwordHash: regHash,
        status: 'ACTIVE',
        isDemo: false,
        mustChangePassword: false,
        lastLoginAt: null,
        createdAt: now,
        updatedAt: now,
        createdBy: 'BOOTSTRAP',
      },
      ['NORTH'],
    ],
    [
      {
        id: 'USR-CTR-NORTH',
        username: 'contractor_north',
        displayName: '大華機電承攬商',
        companyName: '大華機電',
        contractorId: 'CTR-001',
        roleCode: 'CONTRACTOR',
        primaryRegionId: 'NORTH',
        primarySiteId: 'SITE-FAB-X1',
        primarySiteName: '新竹先進製程晶圓廠新建工程 (Fab-X1)',
        passwordHash: ctrHash,
        status: 'ACTIVE',
        isDemo: false,
        mustChangePassword: false,
        lastLoginAt: null,
        createdAt: now,
        updatedAt: now,
        createdBy: 'BOOTSTRAP',
      },
      ['NORTH'],
    ],
    [
      {
        id: 'USR-DISABLED',
        username: 'disabled_demo',
        displayName: '已停用帳號',
        companyName: '測試',
        contractorId: null,
        roleCode: 'VIEWER',
        primaryRegionId: 'NORTH',
        primarySiteId: 'SITE-FAB-X1',
        primarySiteName: '新竹先進製程晶圓廠新建工程 (Fab-X1)',
        passwordHash: disHash,
        status: 'DISABLED',
        isDemo: false,
        mustChangePassword: false,
        lastLoginAt: null,
        createdAt: now,
        updatedAt: now,
        createdBy: 'BOOTSTRAP',
      },
      ['NORTH'],
    ],
  ];

  for (const [u, regs] of seedUsers) {
    await store.createUser(
      u,
      regs.map((r) => ({
        id: `URA-${u.id}-${r}`,
        userId: u.id,
        regionId: r,
        siteId: u.primarySiteId,
        siteName: u.primarySiteName,
        createdAt: now,
      }))
    );
  }
  return store;
}

describe('SafeSite Auth, RBAC & North/Central/South Region Isolation', () => {
  let store: MemoryAuthStore;

  beforeEach(async () => {
    store = await seedStore();
  });

  it('1. 北、中、南區 Demo 帳密正確配置，三區皆可一鍵登入並取得各自區域工地', async () => {
    expect(DEMO_REGION_CREDENTIALS.NORTH.username).toBe('demo_north');
    expect(DEMO_REGION_CREDENTIALS.CENTRAL.username).toBe('demo_central');
    expect(DEMO_REGION_CREDENTIALS.SOUTH.username).toBe('demo_south');
    expect(DEMO_REGION_CREDENTIALS.NORTH.password).toBe('SafeSiteDemo123!');

    for (const region of ['NORTH', 'CENTRAL', 'SOUTH'] as RegionCode[]) {
      const cred = DEMO_REGION_CREDENTIALS[region];
      const loginRes = await loginUser(store, {
        username: cred.username,
        password: cred.password,
        regionId: region,
      });
      expect(loginRes.ok).toBe(true);
      if (loginRes.ok) {
        expect(loginRes.data.activeRegion.id).toBe(region);
        expect(loginRes.data.user.isDemo).toBe(true);
        expect(loginRes.data.user.roleCode).toBe('SAFETY_OFFICER'); // NEVER SUPER_ADMIN
        expect('passwordHash' in loginRes.data.user).toBe(false);
      }
    }
  });

  it('2. 三區登入後顯示各自不同的工地、工區、承攬商、人員、PTW 與缺失資料', () => {
    const north = createSeedDatabaseForRegion('NORTH');
    const central = createSeedDatabaseForRegion('CENTRAL');
    const south = createSeedDatabaseForRegion('SOUTH');

    expect(north.sites[0].id).toBe('SITE-FAB-X1');
    expect(central.sites[0].id).toBe('SITE-CENTRAL-FAB2');
    expect(south.sites[0].id).toBe('SITE-SOUTH-FAB3');

    expect(north.sites[0].name).not.toBe(central.sites[0].name);
    expect(central.sites[0].name).not.toBe(south.sites[0].name);
    expect(north.contractors[0].companyName).not.toBe(central.contractors[0].companyName);
    expect(central.contractors[0].companyName).not.toBe(south.contractors[0].companyName);
    expect(north.permits[0].permitNo).not.toBe(central.permits[0].permitNo);
    expect(central.defects[0].defectNo).not.toBe(south.defects[0].defectNo);
  });

  it('3. PBKDF2 密碼雜湊驗證、錯誤密碼 (401) 與停用帳號 (403) 無法登入', async () => {
    const h = await hashPassword('MySecurePass#1');
    expect(h.startsWith('pbkdf2_sha256$100000$')).toBe(true);
    expect(await verifyPassword('MySecurePass#1', h)).toBe(true);
    expect(await verifyPassword('WrongPass', h)).toBe(false);

    const wrongPwd = await loginUser(store, {
      username: 'region_north',
      password: 'WrongPassword!',
      regionId: 'NORTH',
    });
    expect(wrongPwd.ok).toBe(false);
    if (!wrongPwd.ok) expect(wrongPwd.status).toBe(401);

    const disabledRes = await loginUser(store, {
      username: 'disabled_demo',
      password: 'DisabledAcc2026!',
      regionId: 'NORTH',
    });
    expect(disabledRes.ok).toBe(false);
    if (!disabledRes.ok) expect(disabledRes.status).toBe(403);
  });

  it('4. 承攬商 (CONTRACTOR) 嚴格隔離：不可讀取其他公司資料', async () => {
    const login = await loginUser(store, {
      username: 'contractor_north',
      password: 'Contractor2026!',
      regionId: 'NORTH',
    });
    expect(login.ok).toBe(true);
    const auth = await authenticateSessionToken(store, login.ok ? login.data.token : null);
    expect(auth.ok).toBe(true);
    if (!auth.ok) return;

    const ownScope = enforceBusinessDataScope(auth.data, 'NORTH', 'CTR-001');
    expect(ownScope.ok).toBe(true);

    const otherCompany = enforceBusinessDataScope(auth.data, 'NORTH', 'CTR-002');
    expect(otherCompany.ok).toBe(false);
    if (!otherCompany.ok) expect(otherCompany.status).toBe(403);
  });

  it('5. 區域帳號 (REGION_ADMIN) 不可跨區查詢或修改資料', async () => {
    const crossLogin = await loginUser(store, {
      username: 'region_north',
      password: 'RegionNorth2026!',
      regionId: 'SOUTH',
    });
    expect(crossLogin.ok).toBe(false);
    if (!crossLogin.ok) expect(crossLogin.status).toBe(403);

    const login = await loginUser(store, {
      username: 'region_north',
      password: 'RegionNorth2026!',
      regionId: 'NORTH',
    });
    const auth = await authenticateSessionToken(store, login.ok ? login.data.token : null);
    expect(auth.ok).toBe(true);
    if (!auth.ok) return;

    // Cross-region risk data blocked
    const crossData = enforceBusinessDataScope(auth.data, 'CENTRAL');
    expect(crossData.ok).toBe(false);
    if (!crossData.ok) expect(crossData.status).toBe(403);

    // Cross-region user listing blocked
    const crossUsers = await listUsersForAdmin(store, auth.data, { regionId: 'SOUTH' });
    expect(crossUsers.ok).toBe(false);
    if (!crossUsers.ok) expect(crossUsers.status).toBe(403);

    // Cross-region user creation blocked
    const crossCreate = await createUserByAdmin(store, auth.data, {
      username: 'south_new_01',
      password: 'Password123!',
      displayName: '跨區測試',
      roleCode: 'SAFETY_OFFICER',
      primaryRegionId: 'SOUTH',
    });
    expect(crossCreate.ok).toBe(false);
    if (!crossCreate.ok) expect(crossCreate.status).toBe(403);
  });

  it('6. Demo 帳號不可取得平台管理員權限，不可存取帳號管理或修改共用密碼', async () => {
    const login = await loginUser(store, {
      username: 'demo_north',
      password: 'SafeSiteDemo123!',
      regionId: 'NORTH',
    });
    const auth = await authenticateSessionToken(store, login.ok ? login.data.token : null);
    expect(auth.ok).toBe(true);
    if (!auth.ok) return;

    const usersRes = await listUsersForAdmin(store, auth.data);
    expect(usersRes.ok).toBe(false);
    if (!usersRes.ok) expect(usersRes.status).toBe(403);

    const pwdRes = await changeOwnPassword(store, auth.data, {
      currentPassword: 'SafeSiteDemo123!',
      newPassword: 'HackedPassword99!',
    });
    expect(pwdRes.ok).toBe(false);
    if (!pwdRes.ok) expect(pwdRes.status).toBe(403);
  });

  it('7. 平台管理員帳號 CRUD、重設密碼與登出／Session 過期撤銷驗證', async () => {
    const login = await loginUser(store, {
      username: 'safesite_admin',
      password: 'SuperAdminPass#99',
      regionId: 'NORTH',
    });
    expect(login.ok).toBe(true);
    if (!login.ok) return;

    const adminAuth = await authenticateSessionToken(store, login.data.token);
    expect(adminAuth.ok).toBe(true);
    if (!adminAuth.ok) return;

    // Create new central officer
    const created = await createUserByAdmin(store, adminAuth.data, {
      username: 'central_ehs_01',
      password: 'InitialPass#2026',
      displayName: '中區正式工安',
      companyName: 'SafeSite 中區',
      roleCode: 'SAFETY_OFFICER',
      primaryRegionId: 'CENTRAL',
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect('passwordHash' in created.data.user).toBe(false);

    // New user logs in and changes own password
    const newLogin = await loginUser(store, {
      username: 'central_ehs_01',
      password: 'InitialPass#2026',
      regionId: 'CENTRAL',
    });
    expect(newLogin.ok).toBe(true);
    if (!newLogin.ok) return;
    const newAuth = await authenticateSessionToken(store, newLogin.data.token);
    expect(newAuth.ok).toBe(true);
    if (!newAuth.ok) return;

    const chPwd = await changeOwnPassword(store, newAuth.data, {
      currentPassword: 'InitialPass#2026',
      newPassword: 'UpdatedPass#2027',
    });
    expect(chPwd.ok).toBe(true);

    // Admin resets password -> revokes user's active session immediately
    const resetRes = await resetPasswordByAdmin(
      store,
      adminAuth.data,
      created.data.user.id,
      'AdminReset#2027'
    );
    expect(resetRes.ok).toBe(true);
    const revokedCheck = await authenticateSessionToken(store, newLogin.data.token);
    expect(revokedCheck.ok).toBe(false);
    if (!revokedCheck.ok) expect(revokedCheck.status).toBe(401);

    // Admin disables user -> cannot login
    const disRes = await updateUserByAdmin(store, adminAuth.data, created.data.user.id, {
      status: 'DISABLED',
    });
    expect(disRes.ok).toBe(true);
    const loginAfterDisable = await loginUser(store, {
      username: 'central_ehs_01',
      password: 'AdminReset#2027',
      regionId: 'CENTRAL',
    });
    expect(loginAfterDisable.ok).toBe(false);

    // Session expiration check (simulate future timestamp past 12h TTL)
    const futureMs = Date.now() + 24 * 60 * 60 * 1000;
    const expiredCheck = await authenticateSessionToken(store, login.data.token, futureMs);
    expect(expiredCheck.ok).toBe(false);
    if (!expiredCheck.ok) expect(expiredCheck.status).toBe(401);

    // Logout immediately revokes token
    await logoutSessionToken(store, login.data.token);
    const postLogout = await authenticateSessionToken(store, login.data.token);
    expect(postLogout.ok).toBe(false);
    if (!postLogout.ok) expect(postLogout.status).toBe(401);
  });
});

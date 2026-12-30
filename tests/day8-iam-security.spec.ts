import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import worker from '../worker/src/index';
import type { D1DatabaseLike, D1PreparedStatementLike, WorkerEnv } from '../worker/src/types';
import { hashPassword } from '../worker/src/services/authCrypto';
import { clearFallbackLoginFailures } from '../worker/src/services/authService';

/**
 * Real SQLite-backed D1DatabaseLike harness executing actual Cloudflare D1 migrations
 * (0012, 0015, 0015_day2, 0016_day3, 0016_esg, 0018, 0019, 0022) in-memory.
 * Tests the REAL Worker fetch router, REAL SQL queries, REAL foreign keys, and REAL R2 mock.
 */
class SqliteD1Adapter implements D1DatabaseLike {
  readonly sqlite: DatabaseSync;

  constructor() {
    this.sqlite = new DatabaseSync(':memory:');
    this.sqlite.exec('PRAGMA foreign_keys = ON;');
  }

  execFile(sqlPath: string) {
    const sql = fs.readFileSync(sqlPath, 'utf-8');
    this.sqlite.exec(sql);
  }

  prepare(query: string): D1PreparedStatementLike {
    const db = this.sqlite;
    // Normalize Cloudflare D1 `?1`, `?2` positional placeholders cleanly for node:sqlite
    const makeStmt = (values: unknown[]): D1PreparedStatementLike => ({
      bind(...nextValues: unknown[]) {
        return makeStmt(nextValues);
      },
      async first<T = Record<string, unknown>>(): Promise<T | null> {
        const stmt = db.prepare(query);
        const row = stmt.get(...(values as never[])) as T | undefined;
        return row ?? null;
      },
      async all<T = Record<string, unknown>>(): Promise<{ results?: T[] }> {
        const stmt = db.prepare(query);
        const rows = stmt.all(...(values as never[])) as T[];
        return { results: rows };
      },
      async run(): Promise<{ success: boolean; meta?: { changes?: number } }> {
        const stmt = db.prepare(query);
        const res = stmt.run(...(values as never[]));
        return { success: true, meta: { changes: Number(res.changes ?? 0) } };
      },
    });
    return makeStmt([]);
  }
}

class MemoryR2Bucket {
  readonly objects = new Map<string, { body: Uint8Array; httpMetadata?: Record<string, string> }>();

  async put(
    key: string,
    value: ArrayBuffer | ArrayBufferView | string | ReadableStream<Uint8Array> | Blob,
    options?: { httpMetadata?: { contentType?: string } }
  ) {
    let bytes: Uint8Array;
    if (value instanceof Uint8Array) {
      bytes = value;
    } else if (ArrayBuffer.isView(value)) {
      bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    } else if (value instanceof ArrayBuffer) {
      bytes = new Uint8Array(value);
    } else {
      bytes = new TextEncoder().encode(String(value));
    }
    this.objects.set(key, {
      body: bytes,
      httpMetadata: { contentType: options?.httpMetadata?.contentType ?? 'image/jpeg' },
    });
    return { key, size: bytes.byteLength };
  }

  async get(key: string) {
    const obj = this.objects.get(key);
    if (!obj) return null;
    return {
      key,
      size: obj.body.byteLength,
      body: new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(obj.body);
          controller.close();
        },
      }),
      httpMetadata: obj.httpMetadata,
    };
  }

  async delete(key: string | string[]) {
    const keys = Array.isArray(key) ? key : [key];
    for (const k of keys) this.objects.delete(k);
  }

  async list(options?: { prefix?: string }) {
    const prefix = options?.prefix ?? '';
    const matched = Array.from(this.objects.entries())
      .filter(([k]) => k.startsWith(prefix))
      .map(([key, v]) => ({ key, size: v.body.byteLength }));
    return { objects: matched, truncated: false };
  }
}

// Valid minimal JPEG binary header (magic bytes FF D8 FF E0)
const VALID_JPEG_BYTES = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01,
  0x00, 0x01, 0x00, 0x00, 0xff, 0xd9,
]);

async function buildTestEnv() {
  clearFallbackLoginFailures();
  const db = new SqliteD1Adapter();
  const migDir = path.resolve(__dirname, '../worker/migrations');
  db.execFile(path.join(migDir, '0012_day75_risk_assessment.sql'));
  db.execFile(path.join(migDir, '0015_auth_rbac_regions.sql'));
  db.execFile(path.join(migDir, '0015_day2_photo_records_and_comparisons.sql'));
  db.execFile(path.join(migDir, '0016_day3_contractors_workers_attendance.sql'));
  db.execFile(path.join(migDir, '0016_esg_safety_performance.sql'));
  db.execFile(path.join(migDir, '0018_day4_worker_qr_tokens.sql'));
  db.execFile(path.join(migDir, '0019_day6_regional_isolation_workforce_photos.sql'));
  db.execFile(path.join(migDir, '0022_day8_iam_rbac_scopes_audit.sql'));

  // Seed deterministic test passwords (in-memory ONLY; never committed for production)
  const [superHash, regNorthHash, ehsNorthHash, ctrNorthHash, genNorthHash, demoHash] =
    await Promise.all([
      hashPassword('SuperTest#2026'),
      hashPassword('RegionNorth#2026'),
      hashPassword('EhsNorth#2026'),
      hashPassword('Contractor#2026'),
      hashPassword('GeneralUser#2026'),
      hashPassword('SafeSiteDemo123!'),
    ]);

  const now = '2026-12-30T00:00:00.000Z';

  // Ensure NORTH contractors & workers exist for CTR-001 and CTR-002
  db.sqlite.exec(`
    INSERT OR IGNORE INTO contractors (
      id, code, company_name, engineering_category, scope_of_work,
      primary_zone_id, primary_zone_name, contact_person, safety_status, is_demo, region_id
    ) VALUES
      ('CTR-001', 'N-001', '大華機電工程股份有限公司', '機電工程', '北區機電配管', 'ZONE-A', 'A區', '黃聯絡人', 'NORMAL', 0, 'NORTH'),
      ('CTR-002', 'N-002', '泰安鋼構工程股份有限公司', '鋼構工程', '北區鋼構吊裝', 'ZONE-B', 'B區', '林聯絡人', 'CAUTION', 0, 'NORTH');

    INSERT OR IGNORE INTO workers (
      id, worker_code, name, contractor_id, trade, assigned_zone_id, assigned_zone_name,
      is_entry_banned, ban_reason, missing_basic_docs, qr_token, is_demo, region_id
    ) VALUES
      ('WRK-N-001', 'N-W-001', '王大明（北區大華）', 'CTR-001', '電氣工', 'ZONE-A', 'A區', 0, '', 0, 'QRN001', 0, 'NORTH'),
      ('WRK-N-002', 'N-W-002', '李小華（北區泰安）', 'CTR-002', '鋼構工', 'ZONE-B', 'B區', 0, '', 0, 'QRN002', 0, 'NORTH');
  `);

  // Seed test accounts into memory SQLite DB
  const upsertUser = db.sqlite.prepare(`
    INSERT OR REPLACE INTO users (
      id, username, display_name, company_name, contractor_id, role_code,
      primary_region_id, primary_site_id, primary_site_name, password_hash,
      status, is_demo, must_change_password, created_at, updated_at, created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, 0, ?, ?, 'TEST')
  `);
  const upsertUra = db.sqlite.prepare(`
    INSERT OR IGNORE INTO user_region_assignments (id, user_id, region_id, site_id, site_name, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  upsertUser.run('USR-SUPER', 'sys_admin', '系統管理員', 'SafeSite 總部', null, 'SUPER_ADMIN', 'NORTH', 'SITE-FAB-X1', '新竹 Fab-X1', superHash, 0, now, now);
  upsertUra.run('URA-SUP-N', 'USR-SUPER', 'NORTH', 'SITE-FAB-X1', '新竹 Fab-X1', now);
  upsertUra.run('URA-SUP-C', 'USR-SUPER', 'CENTRAL', 'SITE-CENTRAL-FAB2', '台中 Fab-C2', now);
  upsertUra.run('URA-SUP-S', 'USR-SUPER', 'SOUTH', 'SITE-SOUTH-FAB3', '台南 Fab-S3', now);

  upsertUser.run('USR-REG-NORTH', 'region_north', '林雅婷（北區管理員）', '北區工安處', null, 'REGION_ADMIN', 'NORTH', 'SITE-FAB-X1', '新竹 Fab-X1', regNorthHash, 0, now, now);
  upsertUra.run('URA-RN', 'USR-REG-NORTH', 'NORTH', 'SITE-FAB-X1', '新竹 Fab-X1', now);

  upsertUser.run('USR-EHS-NORTH', 'ehs_north', '陳工安（北區工安）', '北區工安處', null, 'SAFETY_OFFICER', 'NORTH', 'SITE-FAB-X1', '新竹 Fab-X1', ehsNorthHash, 0, now, now);
  upsertUra.run('URA-EN', 'USR-EHS-NORTH', 'NORTH', 'SITE-FAB-X1', '新竹 Fab-X1', now);

  upsertUser.run('USR-CTR-NORTH', 'contractor_north', '黃建銘（大華機電）', '大華機電工程股份有限公司', 'CTR-001', 'CONTRACTOR', 'NORTH', 'SITE-FAB-X1', '新竹 Fab-X1', ctrNorthHash, 0, now, now);
  upsertUra.run('URA-CN', 'USR-CTR-NORTH', 'NORTH', 'SITE-FAB-X1', '新竹 Fab-X1', now);

  upsertUser.run('USR-GEN-NORTH', 'worker_north', '陳志明（一般人員）', '大華機電工程股份有限公司', 'CTR-001', 'GENERAL_USER', 'NORTH', 'SITE-FAB-X1', '新竹 Fab-X1', genNorthHash, 0, now, now);
  upsertUra.run('URA-GN', 'USR-GEN-NORTH', 'NORTH', 'SITE-FAB-X1', '新竹 Fab-X1', now);

  upsertUser.run('USR-DEMO-NORTH', 'demo_north', '北區工安示範帳號', 'SafeSite 北區示範', null, 'SAFETY_OFFICER', 'NORTH', 'SITE-FAB-X1', '新竹 Fab-X1', demoHash, 1, now, now);
  upsertUra.run('URA-DN', 'USR-DEMO-NORTH', 'NORTH', 'SITE-FAB-X1', '新竹 Fab-X1', now);

  const r2 = new MemoryR2Bucket();
  const env: WorkerEnv = {
    DB: db,
    PHOTOS_BUCKET: r2 as unknown as WorkerEnv['PHOTOS_BUCKET'],
    ENVIRONMENT: 'test',
  };

  return { db, r2, env };
}

async function apiCall(
  env: WorkerEnv,
  method: string,
  urlPath: string,
  options?: { token?: string; body?: unknown; rawBody?: Uint8Array; contentType?: string; ip?: string }
) {
  const headers: Record<string, string> = {
    'CF-Connecting-IP': options?.ip ?? '203.0.113.10',
  };
  if (options?.token) headers.Authorization = `Bearer ${options.token}`;
  if (options?.contentType) {
    headers['Content-Type'] = options.contentType;
  } else if (options?.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const req = new Request(`https://safesite.test${urlPath}`, {
    method,
    headers,
    body: options?.rawBody
      ? options.rawBody
      : options?.body !== undefined
        ? JSON.stringify(options.body)
        : undefined,
  });
  const resp = await worker.fetch(req, env);
  const ct = resp.headers.get('Content-Type') || '';
  const data = ct.includes('application/json') ? await resp.json() : await resp.arrayBuffer();
  return { status: resp.status, data };
}

async function loginAs(env: WorkerEnv, username: string, password: string, regionId?: string) {
  const res = await apiCall(env, 'POST', '/api/auth/login', {
    body: { username, password, regionId },
  });
  expect(res.status).toBe(200);
  return (res.data as { token: string; user: { id: string; roleCode: string } }).token;
}

describe('SafeSite Day 8 IAM — 10 Mandatory Security & Functional Acceptance Cases', () => {
  let db: SqliteD1Adapter;
  let r2: MemoryR2Bucket;
  let env: WorkerEnv;

  beforeEach(async () => {
    const built = await buildTestEnv();
    db = built.db;
    r2 = built.r2;
    env = built.env;
  });

  it('驗收 1: 北區帳號無法取得中、南區的未授權資料 (Users / Contractors / Workers / Photos / Risk / ESG / Audit)', async () => {
    const northToken = await loginAs(env, 'region_north', 'RegionNorth#2026', 'NORTH');

    // Cross-region endpoints MUST ALL return HTTP 403
    expect((await apiCall(env, 'GET', '/api/users?regionId=CENTRAL', { token: northToken })).status).toBe(403);
    expect((await apiCall(env, 'GET', '/api/users?regionId=SOUTH', { token: northToken })).status).toBe(403);
    expect((await apiCall(env, 'GET', '/api/contractors?regionId=CENTRAL', { token: northToken })).status).toBe(403);
    expect((await apiCall(env, 'GET', '/api/contractors/CTR-C-01', { token: northToken })).status).toBe(403);
    expect((await apiCall(env, 'GET', '/api/workers/WRK-S-001', { token: northToken })).status).toBe(403);
    expect((await apiCall(env, 'GET', '/api/photos?regionId=SOUTH', { token: northToken })).status).toBe(403);
    expect((await apiCall(env, 'GET', '/api/photos/demo-photo-s01', { token: northToken })).status).toBe(403);
    expect((await apiCall(env, 'GET', '/api/risk/cases?regionId=CENTRAL', { token: northToken })).status).toBe(403);
    expect((await apiCall(env, 'GET', '/api/risk/cases/RC-S01', { token: northToken })).status).toBe(403);
    expect((await apiCall(env, 'GET', '/api/esg/overview?regionId=SOUTH', { token: northToken })).status).toBe(403);
    expect((await apiCall(env, 'GET', '/api/audit-logs?regionId=CENTRAL', { token: northToken })).status).toBe(403);

    // Own NORTH region works cleanly
    expect((await apiCall(env, 'GET', '/api/contractors?regionId=NORTH', { token: northToken })).status).toBe(200);
  });

  it('驗收 2: 承攬商 (CONTRACTOR) 只能查閱及操作所屬公司授權資料，跨公司一律 HTTP 403', async () => {
    const ctrToken = await loginAs(env, 'contractor_north', 'Contractor#2026', 'NORTH');

    // Own contractor CTR-001 allowed
    expect((await apiCall(env, 'GET', '/api/contractors/CTR-001', { token: ctrToken })).status).toBe(200);
    expect((await apiCall(env, 'GET', '/api/workers/WRK-N-001', { token: ctrToken })).status).toBe(200);

    // Other contractor CTR-002 strictly blocked (403)
    expect((await apiCall(env, 'GET', '/api/contractors/CTR-002', { token: ctrToken })).status).toBe(403);
    expect((await apiCall(env, 'GET', '/api/contractors/CTR-002/workers', { token: ctrToken })).status).toBe(403);
    expect((await apiCall(env, 'GET', '/api/workers/WRK-N-002', { token: ctrToken })).status).toBe(403);
    expect((await apiCall(env, 'GET', '/api/workers/WRK-N-002/qualifications', { token: ctrToken })).status).toBe(403);
    expect(
      (await apiCall(env, 'POST', '/api/workers/resolve-qr', {
        token: ctrToken,
        body: { manualCode: 'N-W-002' },
      })).status
    ).toBe(403);

    // Contractor can create own-company improvement photo, CANNOT spoof another contractorId
    const ownPhoto = await apiCall(env, 'POST', '/api/photos', {
      token: ctrToken,
      body: { title: '大華機電改善後照片', zoneId: 'ZONE-A', category: '改善後', contractorId: 'CTR-001' },
    });
    expect(ownPhoto.status).toBe(201);

    const spoofPhoto = await apiCall(env, 'POST', '/api/photos', {
      token: ctrToken,
      body: { title: '冒充他公司照片', zoneId: 'ZONE-B', category: '改善後', contractorId: 'CTR-002' },
    });
    expect(spoofPhoto.status).toBe(403);
  });

  it('驗收 3: 一般人員 (GENERAL_USER) 無法新增管理員、自行提升權限或存取管理模組', async () => {
    const genToken = await loginAs(env, 'worker_north', 'GeneralUser#2026', 'NORTH');

    // Cannot list users, create admin, or elevate own role
    expect((await apiCall(env, 'GET', '/api/users', { token: genToken })).status).toBe(403);
    expect(
      (await apiCall(env, 'POST', '/api/users', {
        token: genToken,
        body: {
          username: 'hacker_admin',
          password: 'Password#1234',
          displayName: '非法提權',
          roleCode: 'SUPER_ADMIN',
          primaryRegionId: 'NORTH',
        },
      })).status
    ).toBe(403);
    expect(
      (await apiCall(env, 'PATCH', '/api/users/USR-GEN-NORTH', {
        token: genToken,
        body: { roleCode: 'SUPER_ADMIN' },
      })).status
    ).toBe(403);

    // Cannot access contractors, site photos, risk admin, or other workers
    expect((await apiCall(env, 'GET', '/api/contractors', { token: genToken })).status).toBe(403);
    expect((await apiCall(env, 'GET', '/api/photos', { token: genToken })).status).toBe(403);
    expect((await apiCall(env, 'GET', '/api/risk/cases', { token: genToken })).status).toBe(403);
    expect((await apiCall(env, 'GET', '/api/workers/WRK-N-002', { token: genToken })).status).toBe(403);
    expect((await apiCall(env, 'GET', '/api/audit-logs', { token: genToken })).status).toBe(403);
  });

  it('驗收 4: 停用帳號或變更角色權限後，原有工作階段立即失效 (HTTP 401)', async () => {
    const adminToken = await loginAs(env, 'sys_admin', 'SuperTest#2026', 'NORTH');
    const ehsToken = await loginAs(env, 'ehs_north', 'EhsNorth#2026', 'NORTH');

    // Verify ehs session works initially
    expect((await apiCall(env, 'GET', '/api/auth/me', { token: ehsToken })).status).toBe(200);

    // Role change immediately revokes active sessions
    const rolePatch = await apiCall(env, 'PATCH', '/api/users/USR-EHS-NORTH', {
      token: adminToken,
      body: { roleCode: 'VIEWER' },
    });
    expect(rolePatch.status).toBe(200);
    expect((await apiCall(env, 'GET', '/api/auth/me', { token: ehsToken })).status).toBe(401);

    // Re-login then disable account -> active session immediately returns 401 and future login returns 403
    const ehsToken2 = await loginAs(env, 'ehs_north', 'EhsNorth#2026', 'NORTH');
    expect((await apiCall(env, 'GET', '/api/auth/me', { token: ehsToken2 })).status).toBe(200);

    const disableRes = await apiCall(env, 'PATCH', '/api/users/USR-EHS-NORTH', {
      token: adminToken,
      body: { status: 'DISABLED' },
    });
    expect(disableRes.status).toBe(200);
    expect((await apiCall(env, 'GET', '/api/auth/me', { token: ehsToken2 })).status).toBe(401);
    expect(
      (await apiCall(env, 'POST', '/api/auth/login', {
        body: { username: 'ehs_north', password: 'EhsNorth#2026', regionId: 'NORTH' },
      })).status
    ).toBe(403);
  });

  it('驗收 5: Demo 帳號無法取得正式管理權限、正式帳號資料、正式 R2 私有檔案或寫入正式業務紀錄', async () => {
    const ehsToken = await loginAs(env, 'ehs_north', 'EhsNorth#2026', 'NORTH');
    const demoToken = await loginAs(env, 'demo_north', 'SafeSiteDemo123!', 'NORTH');

    // Formal user creates a formal (is_demo = 0) private photo + uploads binary to R2
    const formalPhotoRes = await apiCall(env, 'POST', '/api/photos', {
      token: ehsToken,
      body: { title: '北區正式機密巡檢照', zoneId: 'ZONE-A', category: '工安缺失' },
    });
    expect(formalPhotoRes.status).toBe(201);
    const formalPhotoId = (formalPhotoRes.data as { record: { id: string; isDemo: boolean } }).record.id;
    expect((formalPhotoRes.data as { record: { isDemo: boolean } }).record.isDemo).toBe(false);

    const uploadRes = await apiCall(env, 'POST', `/api/photos/${formalPhotoId}/assets`, {
      token: ehsToken,
      rawBody: VALID_JPEG_BYTES,
      contentType: 'image/jpeg',
    });
    expect(uploadRes.status).toBe(201);
    const assetId = (uploadRes.data as { asset: { id: string } }).asset.id;

    // Demo CANNOT access IAM users, RBAC matrix, audit logs, login logs, or change shared password
    expect((await apiCall(env, 'GET', '/api/users', { token: demoToken })).status).toBe(403);
    expect((await apiCall(env, 'GET', '/api/iam/rbac-matrix', { token: demoToken })).status).toBe(403);
    expect((await apiCall(env, 'GET', '/api/audit-logs', { token: demoToken })).status).toBe(403);
    expect((await apiCall(env, 'GET', '/api/login-logs', { token: demoToken })).status).toBe(403);
    expect(
      (await apiCall(env, 'POST', '/api/auth/change-password', {
        token: demoToken,
        body: { currentPassword: 'SafeSiteDemo123!', newPassword: 'HackedDemo#999' },
      })).status
    ).toBe(403);

    // Demo CANNOT read or download formal (is_demo = 0) photo or R2 asset!
    expect((await apiCall(env, 'GET', `/api/photos/${formalPhotoId}`, { token: demoToken })).status).toBe(403);
    expect(
      (await apiCall(env, 'GET', `/api/photos/${formalPhotoId}/assets/${assetId}`, { token: demoToken })).status
    ).toBe(403);

    // Any photo created by Demo is strictly quarantined with isDemo = true (NEVER writes is_demo = 0 formal row!)
    const demoPhotoRes = await apiCall(env, 'POST', '/api/photos', {
      token: demoToken,
      body: { title: 'Demo 沙盒測試照', zoneId: 'ZONE-A', category: '日常巡檢' },
    });
    expect(demoPhotoRes.status).toBe(201);
    expect((demoPhotoRes.data as { record: { isDemo: boolean } }).record.isDemo).toBe(true);
  });

  it('驗收 6: 登出、Token 過期、一次性密碼重設流程與連續登入失敗頻率限制 (HTTP 429)', async () => {
    const adminToken = await loginAs(env, 'sys_admin', 'SuperTest#2026', 'NORTH');
    const ehsToken = await loginAs(env, 'ehs_north', 'EhsNorth#2026', 'NORTH');

    // Logout immediately revokes token
    expect((await apiCall(env, 'POST', '/api/auth/logout', { token: ehsToken })).status).toBe(200);
    expect((await apiCall(env, 'GET', '/api/auth/me', { token: ehsToken })).status).toBe(401);

    // Expired token returns 401
    const ehsToken2 = await loginAs(env, 'ehs_north', 'EhsNorth#2026', 'NORTH');
    db.sqlite.exec(`UPDATE sessions SET expires_at = '2020-01-01T00:00:00.000Z' WHERE user_id = 'USR-EHS-NORTH'`);
    expect((await apiCall(env, 'GET', '/api/auth/me', { token: ehsToken2 })).status).toBe(401);

    // Admin initiates ONE-TIME password reset token -> never exposes old password; single-use redemption works once
    const resetInit = await apiCall(env, 'POST', '/api/users/USR-EHS-NORTH/reset-password', {
      token: adminToken,
      body: { mode: 'ONE_TIME_TOKEN' },
    });
    expect(resetInit.status).toBe(200);
    const resetToken = (resetInit.data as { resetToken: string }).resetToken;
    expect(resetToken.startsWith('SS-RST-')).toBe(true);

    const redeem1 = await apiCall(env, 'POST', '/api/auth/complete-password-reset', {
      body: { resetToken, newPassword: 'BrandNewPass#2027' },
    });
    expect(redeem1.status).toBe(200);

    // Reusing the same one-time reset token MUST fail (400)
    const redeem2 = await apiCall(env, 'POST', '/api/auth/complete-password-reset', {
      body: { resetToken, newPassword: 'AnotherPass#2028' },
    });
    expect(redeem2.status).toBe(400);

    // New password logs in cleanly
    const newSession = await loginAs(env, 'ehs_north', 'BrandNewPass#2027', 'NORTH');
    expect(newSession.length).toBeGreaterThan(20);

    // Brute-force login failure rate limiting (5 failures -> 6th locked with HTTP 429)
    for (let i = 0; i < 5; i++) {
      const fail = await apiCall(env, 'POST', '/api/auth/login', {
        ip: '198.51.100.77',
        body: { username: 'ehs_north', password: `WrongPwd#${i}`, regionId: 'NORTH' },
      });
      expect(fail.status).toBe(401);
    }
    const locked = await apiCall(env, 'POST', '/api/auth/login', {
      ip: '198.51.100.77',
      body: { username: 'ehs_north', password: 'BrandNewPass#2027', regionId: 'NORTH' },
    });
    expect(locked.status).toBe(429);
  });

  it('驗收 7: 直接篡改 API 參數 (regionId / contractorId / role) 無法繞過後端檢核', async () => {
    const ctrToken = await loginAs(env, 'contractor_north', 'Contractor#2026', 'NORTH');
    const regNorthToken = await loginAs(env, 'region_north', 'RegionNorth#2026', 'NORTH');

    // Contractor tampering query ?contractorId=CTR-002 or ?regionId=SOUTH -> strictly 403
    expect(
      (await apiCall(env, 'GET', '/api/workers?contractorId=CTR-002', { token: ctrToken })).status
    ).toBe(403);
    expect(
      (await apiCall(env, 'GET', '/api/attendance?regionId=SOUTH', { token: ctrToken })).status
    ).toBe(403);

    // Region admin attempting to tamper roleCode=SUPER_ADMIN when creating/updating user -> strictly 403
    expect(
      (await apiCall(env, 'POST', '/api/users', {
        token: regNorthToken,
        body: {
          username: 'sneaky_super',
          password: 'Password#1234',
          displayName: '越權管理員',
          roleCode: 'SUPER_ADMIN',
          primaryRegionId: 'NORTH',
        },
      })).status
    ).toBe(403);

    // Region admin attempting to switch to SOUTH -> strictly 403
    expect(
      (await apiCall(env, 'POST', '/api/auth/switch-region', {
        token: regNorthToken,
        body: { regionId: 'SOUTH' },
      })).status
    ).toBe(403);
  });

  it('驗收 8: 未授權者無法直接下載 R2 私有檔案 (未登入 401、跨區 403、他公司承攬商 403、Demo 403、一般人員 403)', async () => {
    const ehsToken = await loginAs(env, 'ehs_north', 'EhsNorth#2026', 'NORTH');
    const ctrToken = await loginAs(env, 'contractor_north', 'Contractor#2026', 'NORTH');
    const demoToken = await loginAs(env, 'demo_north', 'SafeSiteDemo123!', 'NORTH');
    const genToken = await loginAs(env, 'worker_north', 'GeneralUser#2026', 'NORTH');

    // Upload private formal R2 photo owned by CTR-002 in NORTH
    const photoRes = await apiCall(env, 'POST', '/api/photos', {
      token: ehsToken,
      body: {
        title: '泰安鋼構私有缺失照片',
        zoneId: 'ZONE-B',
        category: '工安缺失',
        contractorId: 'CTR-002',
      },
    });
    expect(photoRes.status).toBe(201);
    const photoId = (photoRes.data as { record: { id: string } }).record.id;

    const assetRes = await apiCall(env, 'POST', `/api/photos/${photoId}/assets`, {
      token: ehsToken,
      rawBody: VALID_JPEG_BYTES,
      contentType: 'image/jpeg',
    });
    expect(assetRes.status).toBe(201);
    const assetId = (assetRes.data as { asset: { id: string } }).asset.id;
    expect(r2.objects.size).toBe(1);

    const downloadPath = `/api/photos/${photoId}/assets/${assetId}`;

    // 1. Unauthenticated -> HTTP 401
    expect((await apiCall(env, 'GET', downloadPath)).status).toBe(401);
    // 2. Demo account -> HTTP 403
    expect((await apiCall(env, 'GET', downloadPath, { token: demoToken })).status).toBe(403);
    // 3. Different contractor (CTR-001 accessing CTR-002 photo) -> HTTP 403
    expect((await apiCall(env, 'GET', downloadPath, { token: ctrToken })).status).toBe(403);
    // 4. General user -> HTTP 403
    expect((await apiCall(env, 'GET', downloadPath, { token: genToken })).status).toBe(403);
    // 5. Authorized formal EHS officer in NORTH -> HTTP 200 & exact JPEG bytes
    const okDownload = await apiCall(env, 'GET', downloadPath, { token: ehsToken });
    expect(okDownload.status).toBe(200);
    expect((okDownload.data as ArrayBuffer).byteLength).toBe(VALID_JPEG_BYTES.byteLength);
  });

  it('驗收 9: Web 與 APP 共用登入、權限矩陣、三級業務角色對應與區域工地資料完全一致', async () => {
    const adminToken = await loginAs(env, 'sys_admin', 'SuperTest#2026', 'NORTH');
    const me = await apiCall(env, 'GET', '/api/auth/me', { token: adminToken });
    expect(me.status).toBe(200);
    const meData = me.data as {
      user: { roleCode: string; safetyTierCode: string; safetyTierName: string };
      authorizedRegions: Array<{ id: string }>;
      permissions: string[];
    };
    expect(meData.user.roleCode).toBe('SUPER_ADMIN');
    expect(meData.user.safetyTierCode).toBe('SYSTEM_GOVERNANCE');
    expect(meData.authorizedRegions.map((r) => r.id)).toEqual(['NORTH', 'CENTRAL', 'SOUTH']);
    expect(meData.permissions).toContain('SYSTEM_MANAGE_USERS');

    const matrix = await apiCall(env, 'GET', '/api/iam/rbac-matrix', { token: adminToken });
    expect(matrix.status).toBe(200);
    const matrixData = matrix.data as {
      roles: Array<{ code: string }>;
      safetyTierMappings: Array<{ roleCode: string; safetyTierCode: string }>;
      projects: Array<{ id: string; regionId: string }>;
    };
    const roleCodes = matrixData.roles.map((r) => r.code);
    expect(roleCodes).toEqual(
      expect.arrayContaining([
        'SUPER_ADMIN',
        'REGION_ADMIN',
        'SAFETY_OFFICER',
        'CONTRACTOR',
        'GENERAL_USER',
        'DEMO_GUEST',
      ])
    );
    expect(matrixData.safetyTierMappings.length).toBeGreaterThanOrEqual(6);
    expect(matrixData.projects.length).toBeGreaterThanOrEqual(6);
  });

  it('驗收 10: 登入紀錄與操作稽核完整記錄且絕不洩漏密碼、完整 Token 或重設代碼', async () => {
    const adminToken = await loginAs(env, 'sys_admin', 'SuperTest#2026', 'NORTH');

    // Trigger reset token + audited export + unauthorized attempt
    const resetRes = await apiCall(env, 'POST', '/api/users/USR-EHS-NORTH/reset-password', {
      token: adminToken,
      body: { mode: 'ONE_TIME_TOKEN' },
    });
    const issuedResetCode = (resetRes.data as { resetToken: string }).resetToken;

    const exportRes = await apiCall(env, 'POST', '/api/audit-logs/export', {
      token: adminToken,
      body: { reportType: 'DAY8_SECURITY_AUDIT' },
    });
    expect(exportRes.status).toBe(200);

    const auditList = await apiCall(env, 'GET', '/api/audit-logs?limit=50', { token: adminToken });
    expect(auditList.status).toBe(200);
    const auditJson = JSON.stringify(auditList.data);
    expect(auditJson).toContain('USER_PASSWORD_RESET_INITIATED');
    expect(auditJson).toContain('REPORT_EXPORTED');
    // Strictly ZERO secret leaks in audit logs!
    expect(auditJson).not.toContain('SuperTest#2026');
    expect(auditJson).not.toContain(adminToken);
    expect(auditJson).not.toContain(issuedResetCode);
    expect(auditJson).not.toContain('pbkdf2_sha256$');

    const loginList = await apiCall(env, 'GET', '/api/login-logs?limit=50', { token: adminToken });
    expect(loginList.status).toBe(200);
    const loginJson = JSON.stringify(loginList.data);
    expect(loginJson).toContain('sys_admin');
    expect(loginJson).not.toContain('SuperTest#2026');
    expect(loginJson).not.toContain(adminToken);
  });
});

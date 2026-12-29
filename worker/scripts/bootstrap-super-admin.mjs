/**
 * Secure Server-Side SUPER_ADMIN Account Bootstrap Script
 * Reads SUPER_ADMIN credentials ONLY from runtime environment variables (NEVER hardcoded in Git or frontend).
 *
 * Usage:
 *   SAFESITE_ADMIN_USERNAME=admin \
 *   SAFESITE_ADMIN_PASSWORD='<StrongPassword>' \
 *   SAFESITE_ADMIN_NAME='平台系統管理員' \
 *   node worker/scripts/bootstrap-super-admin.mjs [--remote]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { webcrypto } from 'node:crypto';

const subtle = webcrypto.subtle;

function bytesToHex(bytes) {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function hashPassword(plain) {
  const enc = new TextEncoder();
  const salt = webcrypto.getRandomValues(new Uint8Array(16));
  const key = await subtle.importKey('raw', enc.encode(plain), 'PBKDF2', false, ['deriveBits']);
  const derived = await subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    key,
    256
  );
  return `pbkdf2_sha256$100000$${bytesToHex(salt)}$${bytesToHex(new Uint8Array(derived))}`;
}

function sqlStr(v) {
  return `'${String(v).replace(/'/g, "''")}'`;
}

async function main() {
  const username = (process.env.SAFESITE_ADMIN_USERNAME || 'safesite_admin').trim();
  const password = (process.env.SAFESITE_ADMIN_PASSWORD || '').trim();
  const displayName = (process.env.SAFESITE_ADMIN_NAME || 'SafeSite 平台管理員').trim();
  const isRemote = process.argv.includes('--remote');

  if (!password || password.length < 10) {
    console.error('Error: Please provide SAFESITE_ADMIN_PASSWORD (>= 10 characters) via environment variable.');
    process.exit(1);
  }

  const passwordHash = await hashPassword(password);
  const now = new Date().toISOString();
  const userId = 'USR-SUPER-ADMIN-01';

  const sql = [
    `INSERT INTO users (id, username, display_name, company_name, contractor_id, role_code, primary_region_id, primary_site_id, primary_site_name, password_hash, status, is_demo, must_change_password, created_at, updated_at, created_by)`,
    `VALUES (${sqlStr(userId)}, ${sqlStr(username)}, ${sqlStr(displayName)}, 'SafeSite 企業安全營運中心', NULL, 'SUPER_ADMIN', 'NORTH', 'SITE-FAB-X1', '新竹先進製程晶圓廠新建工程 (Fab-X1)', ${sqlStr(passwordHash)}, 'ACTIVE', 0, 0, ${sqlStr(now)}, ${sqlStr(now)}, 'SECURE_BOOTSTRAP')`,
    `ON CONFLICT(username) DO UPDATE SET display_name = excluded.display_name, role_code = 'SUPER_ADMIN', password_hash = excluded.password_hash, status = 'ACTIVE', is_demo = 0, updated_at = excluded.updated_at;`,
    `INSERT OR IGNORE INTO user_region_assignments (id, user_id, region_id, site_id, site_name, created_at) VALUES`,
    `  ('URA-SA-NORTH', ${sqlStr(userId)}, 'NORTH', 'SITE-FAB-X1', '新竹先進製程晶圓廠新建工程 (Fab-X1)', ${sqlStr(now)}),`,
    `  ('URA-SA-CENTRAL', ${sqlStr(userId)}, 'CENTRAL', 'SITE-CENTRAL-FAB2', '台中精密封測與廠務擴建工程 (Fab-C2)', ${sqlStr(now)}),`,
    `  ('URA-SA-SOUTH', ${sqlStr(userId)}, 'SOUTH', 'SITE-SOUTH-FAB3', '台南先進微影廠房統包工程 (Fab-S3)', ${sqlStr(now)});`,
  ].join('\n');

  const tmpFile = path.join(os.tmpdir(), `safesite-bootstrap-admin-${Date.now()}.sql`);
  fs.writeFileSync(tmpFile, sql, { mode: 0o600 });
  try {
    const args = ['wrangler', 'd1', 'execute', 'safesite-regulations', isRemote ? '--remote' : '--local', `--file=${tmpFile}`, '--yes'];
    execFileSync('npx', args, {
      cwd: path.resolve(process.cwd(), 'worker'),
      stdio: 'inherit',
      env: process.env,
    });
    console.log(`Successfully bootstrapped SUPER_ADMIN (${username}) on ${isRemote ? 'REMOTE' : 'LOCAL'} D1.`);
  } finally {
    fs.rmSync(tmpFile, { force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

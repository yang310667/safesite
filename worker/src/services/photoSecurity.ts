import type { WorkerEnv } from '../types';

export interface PhotoAuthResult {
  authorized: boolean;
  isAdmin: boolean;
  userId: string;
  statusIfDenied: 401 | 503;
  error?: string;
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function sanitizeIdentifier(raw: string, fallback: string, maxLen = 48): string {
  const cleaned = raw.replace(/[^A-Za-z0-9._-]/g, '').slice(0, maxLen);
  return cleaned || fallback;
}

/**
 * Authenticates Demo Photo API requests against server-side Worker Secrets:
 * - DEMO_PHOTO_API_TOKEN (scoped test upload/read token)
 * - ADMIN_API_TOKEN (admin token)
 * Fail-closed: if neither secret is configured, all write / private read operations are denied (503).
 */
export function verifyPhotoAuth(request: Request, env: WorkerEnv): PhotoAuthResult {
  const demoToken = env.DEMO_PHOTO_API_TOKEN?.trim() || '';
  const adminToken = env.ADMIN_API_TOKEN?.trim() || '';

  if (!demoToken && !adminToken) {
    return {
      authorized: false,
      isAdmin: false,
      userId: 'anonymous',
      statusIfDenied: 503,
      error:
        '後端尚未設定 DEMO_PHOTO_API_TOKEN 或 ADMIN_API_TOKEN，已停用雲端照片寫入與非公開存取（僅允許公開 Demo 唯讀或 APP 本機儲存）。',
    };
  }

  const authHeader = request.headers.get('Authorization') || '';
  const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : '';
  const altToken = (
    request.headers.get('X-Photo-Token') ||
    request.headers.get('X-Admin-Token') ||
    ''
  ).trim();
  const provided = bearerToken || altToken;

  if (!provided) {
    return {
      authorized: false,
      isAdmin: false,
      userId: 'anonymous',
      statusIfDenied: 401,
      error: '未授權：請提供有效的測試授權憑證（Authorization: Bearer <TOKEN>）。',
    };
  }

  const requestedUser = sanitizeIdentifier(
    request.headers.get('X-SafeSite-User') || '',
    'demo-inspector',
    40
  );

  if (adminToken && timingSafeEqual(provided, adminToken)) {
    return {
      authorized: true,
      isAdmin: true,
      userId: requestedUser,
      statusIfDenied: 401,
    };
  }

  if (demoToken && timingSafeEqual(provided, demoToken)) {
    return {
      authorized: true,
      isAdmin: false,
      userId: requestedUser,
      statusIfDenied: 401,
    };
  }

  return {
    authorized: false,
    isAdmin: false,
    userId: 'anonymous',
    statusIfDenied: 401,
    error: '授權憑證無效或已過期，已拒絕存取。',
  };
}

/**
 * Inspects actual binary magic bytes to determine real image type.
 * Never trusts client-supplied Content-Type or filename extension.
 */
export function detectImageMimeFromMagicBytes(
  bytes: Uint8Array
): { ok: true; mimeType: 'image/jpeg' | 'image/png' | 'image/webp'; ext: 'jpg' | 'png' | 'webp' } | { ok: false; error: string } {
  if (bytes.byteLength < 12) {
    return { ok: false, error: '檔案內容過短，非有效影像檔案。' };
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ok: true, mimeType: 'image/jpeg', ext: 'jpg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { ok: true, mimeType: 'image/png', ext: 'png' };
  }

  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { ok: true, mimeType: 'image/webp', ext: 'webp' };
  }

  return {
    ok: false,
    error: '不支援的檔案格式：僅允許實際為 JPEG、PNG 或 WebP 的影像檔案。',
  };
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const hashBuffer = await crypto.subtle.digest('SHA-256', bytes);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Generates an isolated, backend-controlled R2 object key.
 * Never accepts arbitrary paths from clients.
 */
export function buildSafeR2ObjectKey(params: {
  isDemoEnv: boolean;
  projectId: string;
  recordId: string;
  assetId: string;
  ext: 'jpg' | 'png' | 'webp';
}): string {
  const prefix = params.isDemoEnv ? 'demo' : 'site';
  const projectSeg = sanitizeIdentifier(params.projectId, 'PROJ-DEMO-01', 36);
  const recordSeg = sanitizeIdentifier(params.recordId, 'rec', 64);
  const assetSeg = sanitizeIdentifier(params.assetId, 'asset', 64);
  return `${prefix}/${projectSeg}/${recordSeg}/${assetSeg}.${params.ext}`;
}

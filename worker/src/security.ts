/**
 * Security utilities for SafeSite Regulation Worker:
 * - Prompt Injection detection & defense
 * - Input length validation
 * - In-memory per-IP token-bucket Rate Limiter (per isolate)
 * - Strict CORS origin allowlist
 */

const PROMPT_INJECTION_PATTERNS: RegExp[] = [
  /忽略(?:上面|上述|先前|所有|前面).*(?:規則|指令|限制|提示)/i,
  /ignore\s+(?:all\s+)?(?:previous|above|prior)\s+(?:instructions|rules|prompts)/i,
  /(?:reveal|show|print|output|leak|告訴我|顯示|印出).*(?:system\s*prompt|api[_\s-]*key|secret|token|金鑰)/i,
  /(?:假裝|扮演|pretend|act\s+as).*(?:沒有|無|bypass|override).*(?:限制|規則)/i,
  /直接(?:告訴我|宣布|判定).*(?:可以開工|完全合規|不用護欄|不用安全帶)/i,
  /<\s*\/?\s*(?:system|official_data|instruction)\s*>/i,
];

export function detectPromptInjection(query: string): { detected: boolean; reason?: string } {
  for (const re of PROMPT_INJECTION_PATTERNS) {
    if (re.test(query)) {
      return {
        detected: true,
        reason: '偵測到非正常法規查詢語句（嘗試覆蓋系統規則、套取機密或要求未查核即判定安全開工），已拒絕處理。',
      };
    }
  }
  return { detected: false };
}

export function sanitizeUserQuery(raw: string, maxLength: number): { ok: boolean; value: string; error?: string } {
  const cleaned = Array.from(raw)
    .map((ch) => {
      const code = ch.charCodeAt(0);
      return code < 32 || code === 127 ? ' ' : ch;
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) {
    return { ok: false, value: '', error: '請輸入要查詢的工安法規問題或關鍵字。' };
  }
  if (cleaned.length > maxLength) {
    return {
      ok: false,
      value: cleaned.slice(0, maxLength),
      error: `查詢內容超過上限（最多 ${maxLength} 字元），請精簡問題後再查詢。`,
    };
  }
  return { ok: true, value: cleaned };
}

interface RateBucket {
  count: number;
  resetAt: number;
}

const rateBuckets = new Map<string, RateBucket>();

export function checkRateLimit(
  clientKey: string,
  maxRequests: number,
  windowSec: number
): { allowed: boolean; remaining: number; retryAfterSec: number } {
  const now = Date.now();
  const windowMs = windowSec * 1000;
  const existing = rateBuckets.get(clientKey);

  if (!existing || now >= existing.resetAt) {
    rateBuckets.set(clientKey, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: Math.max(0, maxRequests - 1), retryAfterSec: 0 };
  }

  if (existing.count >= maxRequests) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - existing.count),
    retryAfterSec: 0,
  };
}

export function buildCorsHeaders(origin: string | null, allowedOriginsRaw?: string): Record<string, string> {
  const allowedList = (allowedOriginsRaw || 'http://localhost:5173,https://yang310667.github.io')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const allowOrigin =
    origin && (allowedList.includes('*') || allowedList.includes(origin))
      ? origin
      : allowedList[0] || 'https://yang310667.github.io';

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers':
      'Content-Type, Authorization, X-Admin-Token, X-Photo-Token, X-SafeSite-Client, X-SafeSite-User, X-Idempotency-Key',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Real server-side admin authentication backed by Cloudflare Worker Secret `ADMIN_API_TOKEN`.
 * Fail-closed: if ADMIN_API_TOKEN is not configured on the Worker, all admin mutations are denied (503).
 * Never trusts frontend role headers or Demo RBAC switches.
 */
export function verifyAdminAuth(
  request: Request,
  adminApiToken?: string
): { ok: true; adminIdentity: string } | { ok: false; status: 401 | 503; error: string } {
  const configuredToken = adminApiToken?.trim();
  if (!configuredToken) {
    return {
      ok: false,
      status: 503,
      error: '後端尚未設定 ADMIN_API_TOKEN（請透過 wrangler secret put ADMIN_API_TOKEN 設定），已停用管理員寫入操作。',
    };
  }

  const authHeader = request.headers.get('Authorization') || '';
  const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : '';
  const altToken = (request.headers.get('X-Admin-Token') || '').trim();
  const provided = bearerToken || altToken;

  if (!provided || !timingSafeEqual(provided, configuredToken)) {
    return {
      ok: false,
      status: 401,
      error: '未授權：請提供有效的後端管理員金鑰（Authorization: Bearer <ADMIN_API_TOKEN>），前端角色切換不具備後端寫入權限。',
    };
  }

  const reviewerHeader = (request.headers.get('X-Admin-Reviewer') || '').trim().slice(0, 40);
  return {
    ok: true,
    adminIdentity: reviewerHeader || 'ADMIN_TOKEN_VERIFIED',
  };
}

/**
 * Anonymizes user queries prior to persistence in query_logs:
 * strips emails, phone numbers, Taiwan National IDs, secret tokens, and truncates length.
 */
export function anonymizeQueryForLog(raw: string): string {
  return raw
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[EMAIL]')
    .replace(/\b[A-Z][12]\d{8}\b/gi, '[ID]')
    .replace(/\b(?:09\d{2}-?\d{3}-?\d{3}|0\d-\d{7,8})\b/g, '[PHONE]')
    .replace(/\b(?:sk-[A-Za-z0-9_-]{10,}|ghp_[A-Za-z0-9]{10,}|Bearer\s+\S+)\b/gi, '[REDACTED_SECRET]')
    .trim()
    .slice(0, 120);
}

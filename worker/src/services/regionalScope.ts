import type { WorkerEnv } from '../types';
import {
  D1AuthRepository,
  type RegionCode,
  type SystemRoleCode,
} from '../repositories/authRepository';
import {
  authenticateSessionToken,
  enforceBusinessDataScope,
  extractBearerToken,
  recordSecurityAuditEvent,
  type AuthenticatedContext,
} from './authService';
import { verifyPhotoAuth, type PhotoAuthResult } from './photoSecurity';

const VALID_REGIONS = new Set<RegionCode>(['NORTH', 'CENTRAL', 'SOUTH']);

export interface ResolvedRegionalAccess {
  /** Authenticated session context if logged in via /api/auth/login */
  authCtx: AuthenticatedContext | null;
  /** Legacy or session-derived write authorization (used by photo & attendance write routes) */
  writeAuth: PhotoAuthResult & {
    /** Whether the authenticated user is a formal (non-demo) account */
    isFormalAccount: boolean;
    /** Role code when authenticated via session */
    roleCode?: SystemRoleCode;
  };
  /** Enforced region scope (never bypassable by query params when authenticated) */
  effectiveRegionId: RegionCode;
  /** Enforced contractor filter for CONTRACTOR role */
  effectiveContractorId?: string;
  /** Enforced project scope if explicitly requested */
  effectiveProjectId?: string;
  /** True when authenticated as Demo sandbox account (is_demo = 1 or DEMO_GUEST) */
  isDemoSession: boolean;
  /** True when authenticated as GENERAL_USER (AI QA + own attendance info only) */
  isGeneralUser: boolean;
  /** True if caller may create/update site photos within their authorized scope */
  canMutatePhotos: boolean;
  /** True if caller may execute site attendance check-in/check-out */
  canMutateAttendance: boolean;
}

/**
 * Unified regional access & write-permission resolver for Contractors, Workers, Attendance, and Photos.
 *
 * Security rules:
 * 1. If the caller presents a valid legacy `DEMO_PHOTO_API_TOKEN` or `ADMIN_API_TOKEN`, preserve full
 *    Day 2–5 backward compatibility and honor optional `regionId` (defaulting to `NORTH`).
 * 2. Otherwise, if a Bearer token is provided, authenticate it as a D1 user session (`sessions` table):
 *    - Invalid/expired/revoked/disabled token -> HTTP 401.
 *    - Enforce `enforceBusinessDataScope`: cross-region/cross-project/cross-contractor -> HTTP 403 + Audit Log!
 *    - Formal accounts (`isDemo = false`) and Demo accounts (`isDemo = true`) stay strictly isolated:
 *      - `SUPER_ADMIN`, `REGION_ADMIN`, `SAFETY_OFFICER`: site photos & attendance within authorized scope.
 *      - `CONTRACTOR`: own contractor's data & own contractor's improvement photos ONLY (no attendance mutations).
 *      - `GENERAL_USER`: AI QA & personal attendance info ONLY (denied contractor/photo admin access).
 *      - `VIEWER`: strictly read-only within authorized region.
 *      - `DEMO_GUEST` / `isDemo = true`: isolated to `is_demo = 1` sandbox records ONLY; NEVER reads/writes formal records!
 * 3. If NO Bearer token is provided:
 *    - Public read-only demo endpoints default to `requestedRegionId || 'NORTH'` (public_demo rows only).
 *    - All write endpoints & private formal R2 downloads remain strictly blocked (HTTP 401).
 */
export async function resolveRegionalAccess(
  request: Request,
  env: WorkerEnv,
  requestedRegionId?: string,
  requestedContractorId?: string,
  requestedProjectId?: string
): Promise<
  | { ok: true; access: ResolvedRegionalAccess }
  | { ok: false; status: 401 | 403; error: string }
> {
  const reqRegionRaw = (requestedRegionId || '').trim().toUpperCase();
  const safeFallbackRegion: RegionCode = VALID_REGIONS.has(reqRegionRaw as RegionCode)
    ? (reqRegionRaw as RegionCode)
    : 'NORTH';
  const clientIp =
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For') ||
    'local';

  // 1. Check legacy DEMO_PHOTO_API_TOKEN / ADMIN_API_TOKEN first
  const legacyAuth = verifyPhotoAuth(request, env);
  if (legacyAuth.authorized) {
    return {
      ok: true,
      access: {
        authCtx: null,
        writeAuth: {
          ...legacyAuth,
          isFormalAccount: legacyAuth.isAdmin,
        },
        effectiveRegionId: safeFallbackRegion,
        effectiveContractorId: requestedContractorId?.trim() || undefined,
        effectiveProjectId: requestedProjectId?.trim() || undefined,
        isDemoSession: !legacyAuth.isAdmin,
        isGeneralUser: false,
        canMutatePhotos: true,
        canMutateAttendance: true,
      },
    };
  }

  // 2. Check D1 Session Bearer token
  const rawBearer = extractBearerToken(request);
  if (rawBearer) {
    const authRepo = new D1AuthRepository(env.DB);
    const sessionRes = await authenticateSessionToken(authRepo, rawBearer);
    if (!sessionRes.ok) {
      return {
        ok: false,
        status: sessionRes.status === 403 ? 403 : 401,
        error: sessionRes.error,
      };
    }

    const authCtx = sessionRes.data;
    const scope = enforceBusinessDataScope(
      authCtx,
      reqRegionRaw || undefined,
      requestedContractorId,
      requestedProjectId
    );
    if (!scope.ok) {
      try {
        await recordSecurityAuditEvent(authRepo, {
          actorUserId: authCtx.user.id,
          actorUsername: authCtx.user.username,
          actorRole: authCtx.user.roleCode,
          regionId: reqRegionRaw || authCtx.activeRegion.id,
          module: 'RBAC',
          action: 'UNAUTHORIZED_ACCESS',
          targetType: 'API_RESOURCE',
          targetId: new URL(request.url).pathname,
          result: 'DENIED',
          ipAddress: clientIp,
          detail: scope.error,
        });
      } catch {
        // Best-effort audit write
      }
      return { ok: false, status: 403, error: scope.error };
    }

    const role = authCtx.user.roleCode;
    const isDemoSession = scope.isDemoOnly;
    const isGeneralUser = role === 'GENERAL_USER';

    // Formal operational writes vs Contractor own-company photo writes vs Demo sandbox
    const canMutateAttendance =
      role === 'SUPER_ADMIN' ||
      role === 'REGION_ADMIN' ||
      (role === 'SAFETY_OFFICER' && !isDemoSession) ||
      (role === 'SAFETY_OFFICER' && isDemoSession); // Demo sandbox check-in restricted to is_demo=1 workers in route handler
    const canMutatePhotos =
      canMutateAttendance || (role === 'CONTRACTOR' && Boolean(scope.effectiveContractorId));

    const writeAuth: ResolvedRegionalAccess['writeAuth'] = canMutatePhotos
      ? {
          authorized: true,
          isAdmin: role === 'SUPER_ADMIN' && !isDemoSession,
          userId: authCtx.user.username,
          statusIfDenied: 401,
          isFormalAccount: !isDemoSession,
          roleCode: role,
        }
      : {
          authorized: false,
          isAdmin: false,
          userId: authCtx.user.username,
          statusIfDenied: 401,
          error: `權限不足：目前角色（${authCtx.user.roleName}）為唯讀或受限權限，無法執行現場寫入操作。`,
          isFormalAccount: !isDemoSession,
          roleCode: role,
        };

    return {
      ok: true,
      access: {
        authCtx,
        writeAuth,
        effectiveRegionId: scope.effectiveRegionId,
        effectiveContractorId: scope.effectiveContractorId,
        effectiveProjectId: scope.effectiveProjectId,
        isDemoSession,
        isGeneralUser,
        canMutatePhotos,
        canMutateAttendance,
      },
    };
  }

  // 3. Unauthenticated public read-only fallback (writes & private formal R2 strictly denied)
  return {
    ok: true,
    access: {
      authCtx: null,
      writeAuth: {
        ...legacyAuth,
        isFormalAccount: false,
      },
      effectiveRegionId: safeFallbackRegion,
      effectiveContractorId: requestedContractorId?.trim() || undefined,
      effectiveProjectId: requestedProjectId?.trim() || undefined,
      isDemoSession: true,
      isGeneralUser: false,
      canMutatePhotos: false,
      canMutateAttendance: false,
    },
  };
}

/**
 * Helper to convert writeAuth denial into 403 when caller IS authenticated (e.g. VIEWER/GENERAL_USER) vs 401 when unauthenticated.
 */
export function writeDeniedStatus(access: ResolvedRegionalAccess): 401 | 403 | 503 {
  if (access.authCtx) return 403;
  return access.writeAuth.statusIfDenied;
}

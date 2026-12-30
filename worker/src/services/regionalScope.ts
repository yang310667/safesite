import type { WorkerEnv } from '../types';
import { D1AuthRepository, type RegionCode } from '../repositories/authRepository';
import {
  authenticateSessionToken,
  enforceBusinessDataScope,
  extractBearerToken,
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
    roleCode?: string;
  };
  /** Enforced region scope (never bypassable by query params when authenticated) */
  effectiveRegionId: RegionCode;
  /** Enforced contractor filter for CONTRACTOR role */
  effectiveContractorId?: string;
}

/**
 * Unified regional access & write-permission resolver for Contractors, Workers, Attendance, and Photos.
 *
 * Security rules:
 * 1. If the caller presents a valid legacy `DEMO_PHOTO_API_TOKEN` or `ADMIN_API_TOKEN`, preserve full
 *    Day 2–5 backward compatibility and honor optional `regionId` (defaulting to `NORTH`).
 * 2. Otherwise, if a Bearer token is provided, authenticate it as a D1 user session (`sessions` table):
 *    - Invalid/expired/revoked token -> HTTP 401.
 *    - Enforce `enforceBusinessDataScope`: cross-region requests -> HTTP 403!
 *    - Formal accounts (`isDemo = false`) and Demo accounts (`isDemo = true`) stay strictly isolated:
 *      - `SUPER_ADMIN`, `REGION_ADMIN`, `SAFETY_OFFICER` may execute controlled operational writes
 *        within their authorized region (and only own/region records).
 *      - `VIEWER` and `CONTRACTOR` are denied write access (HTTP 403).
 * 3. If NO Bearer token is provided:
 *    - Public read-only demo endpoints default to `requestedRegionId || 'NORTH'`.
 *    - All write endpoints remain strictly blocked (`writeAuth.authorized = false`, HTTP 401).
 */
export async function resolveRegionalAccess(
  request: Request,
  env: WorkerEnv,
  requestedRegionId?: string,
  requestedContractorId?: string
): Promise<
  | { ok: true; access: ResolvedRegionalAccess }
  | { ok: false; status: 401 | 403; error: string }
> {
  const reqRegionRaw = (requestedRegionId || '').trim().toUpperCase();
  const safeFallbackRegion: RegionCode = VALID_REGIONS.has(reqRegionRaw as RegionCode)
    ? (reqRegionRaw as RegionCode)
    : 'NORTH';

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
    const scope = enforceBusinessDataScope(authCtx, reqRegionRaw || undefined, requestedContractorId);
    if (!scope.ok) {
      return { ok: false, status: 403, error: scope.error };
    }

    const role = authCtx.user.roleCode;
    const canWrite =
      role === 'SUPER_ADMIN' || role === 'REGION_ADMIN' || role === 'SAFETY_OFFICER';

    const writeAuth: ResolvedRegionalAccess['writeAuth'] = canWrite
      ? {
          authorized: true,
          isAdmin: role === 'SUPER_ADMIN' && !authCtx.user.isDemo,
          userId: authCtx.user.username,
          statusIfDenied: 401,
          isFormalAccount: !authCtx.user.isDemo,
          roleCode: role,
        }
      : {
          authorized: false,
          isAdmin: false,
          userId: authCtx.user.username,
          statusIfDenied: 401,
          error: `權限不足：目前角色（${authCtx.user.roleName}）為唯讀或受限權限，無法執行現場寫入操作。`,
          isFormalAccount: !authCtx.user.isDemo,
          roleCode: role,
        };

    return {
      ok: true,
      access: {
        authCtx,
        writeAuth,
        effectiveRegionId: scope.effectiveRegionId,
        effectiveContractorId: scope.effectiveContractorId,
      },
    };
  }

  // 3. Unauthenticated public read-only fallback (writes remain strictly denied)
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
    },
  };
}

/**
 * Helper to convert writeAuth denial into 403 when caller IS authenticated (e.g. VIEWER) vs 401 when unauthenticated.
 */
export function writeDeniedStatus(access: ResolvedRegionalAccess): 401 | 403 | 503 {
  if (access.authCtx) return 403;
  return access.writeAuth.statusIfDenied;
}

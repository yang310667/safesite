import type { WorkerEnv } from '../types';
import { checkRateLimit } from '../security';
import {
  D1PhotoRepository,
  VALID_PHOTO_CATEGORIES,
  type PhotoAssetRow,
  type PhotoRecordRow,
} from '../repositories/photoRepository';
import {
  buildSafeR2ObjectKey,
  detectImageMimeFromMagicBytes,
  sha256Hex,
} from './photoSecurity';
import {
  resolveRegionalAccess,
  writeDeniedStatus,
  type ResolvedRegionalAccess,
} from './regionalScope';

const DEFAULT_MAX_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB

function jsonResp(
  body: unknown,
  status: number,
  corsHeaders: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      ...corsHeaders,
    },
  });
}

function serializeAsset(recordId: string, asset: PhotoAssetRow) {
  return {
    id: asset.id,
    recordId: asset.record_id,
    assetRole: asset.asset_role,
    parentAssetId: asset.parent_asset_id,
    objectKey: asset.object_key,
    mimeType: asset.mime_type,
    fileSize: asset.file_size,
    width: asset.width,
    height: asset.height,
    contentHash: asset.content_hash,
    uploadedAt: asset.uploaded_at,
    uploadStatus: asset.upload_status,
    assetUrl: `/api/photos/${encodeURIComponent(recordId)}/assets/${encodeURIComponent(asset.id)}`,
  };
}

function serializeRecord(row: PhotoRecordRow & { assets?: PhotoAssetRow[] }) {
  return {
    id: row.id,
    photoCode: row.photo_code,
    projectId: row.project_id,
    regionId: row.region_id || 'NORTH',
    zoneId: row.zone_id,
    zoneName: row.zone_name || row.zone_id,
    contractorId: row.contractor_id,
    contractorName: row.contractor_name,
    title: row.title,
    category: row.category,
    description: row.description,
    workType: row.work_type,
    relatedCaseId: row.related_case_id,
    createdBy: row.created_by,
    capturedAt: row.captured_at,
    capturedTimeSource: row.captured_time_source,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    isDemo: row.is_demo === 1,
    visibility: row.visibility,
    assets: (row.assets ?? []).map((a) => serializeAsset(row.id, a)),
  };
}

function canReadRecord(
  record: PhotoRecordRow,
  access: ResolvedRegionalAccess
): { ok: true } | { ok: false; status: 401 | 403 | 503; error: string } {
  const auth = access.writeAuth;
  const enforceRegionIsolation = Boolean(access.authCtx);
  const recRegion = (record.region_id || 'NORTH').toUpperCase();

  if (access.isGeneralUser) {
    return {
      ok: false,
      status: 403,
      error: '存取遭拒：一般人員角色無法查閱工地照片紀錄管理資料。',
    };
  }
  if (enforceRegionIsolation && recRegion !== access.effectiveRegionId) {
    return {
      ok: false,
      status: 403,
      error: '存取遭拒：您無權讀取其他區域之工地照片紀錄。',
    };
  }
  if (
    access.effectiveContractorId &&
    record.contractor_id &&
    record.contractor_id !== access.effectiveContractorId
  ) {
    return {
      ok: false,
      status: 403,
      error: '存取遭拒：承攬商僅可查閱所屬公司之工地照片紀錄。',
    };
  }
  if (
    access.effectiveContractorId &&
    !record.contractor_id &&
    record.visibility !== 'public_demo'
  ) {
    return {
      ok: false,
      status: 403,
      error: '存取遭拒：承攬商無權存取未歸屬本公司之私有照片紀錄。',
    };
  }

  // Public demo showcase records are readable within authorized region
  if (record.is_demo === 1 && record.visibility === 'public_demo') {
    return { ok: true };
  }

  // Non-public or formal private photos MUST be authenticated!
  if (!access.authCtx && !auth.authorized) {
    return {
      ok: false,
      status: 401,
      error: '未登入或缺少授權憑證：非公開工地照片與 R2 私有檔案僅限授權帳號下載。',
    };
  }

  // Demo isolation: Demo sessions can NEVER read formal (is_demo = 0) private R2 files!
  if (access.isDemoSession && record.is_demo === 0) {
    return {
      ok: false,
      status: 403,
      error: '存取遭拒：示範帳號僅限存取隔離之示範資料，不可下載正式私有照片檔案。',
    };
  }

  // Formal accounts with region safety/admin/viewer role may read private records in their authorized region;
  // CONTRACTOR may read own contractor's records; legacy token checks owner/admin.
  if (access.authCtx) {
    const role = access.authCtx.user.roleCode;
    if (
      (role === 'SUPER_ADMIN' ||
        role === 'REGION_ADMIN' ||
        role === 'SAFETY_OFFICER' ||
        role === 'VIEWER') &&
      !access.isDemoSession
    ) {
      return { ok: true };
    }
    if (role === 'CONTRACTOR' && record.contractor_id === access.effectiveContractorId) {
      return { ok: true };
    }
  }

  if (!auth.isAdmin && record.created_by !== auth.userId) {
    return {
      ok: false,
      status: 403,
      error: '無權限讀取其他使用者建立之私有照片紀錄。',
    };
  }
  return { ok: true };
}

function canMutateRecord(
  record: PhotoRecordRow,
  access: ResolvedRegionalAccess,
  deniedStatus: 401 | 403 | 503
): { ok: true } | { ok: false; status: 401 | 403 | 503; error: string } {
  const auth = access.writeAuth;
  const enforceRegionIsolation = Boolean(access.authCtx);
  if (!access.canMutatePhotos || !auth.authorized) {
    return {
      ok: false,
      status: deniedStatus,
      error: auth.error || '寫入照片資料需要有效授權憑證。',
    };
  }
  const recRegion = (record.region_id || 'NORTH').toUpperCase();
  if (enforceRegionIsolation && recRegion !== access.effectiveRegionId) {
    return {
      ok: false,
      status: 403,
      error: '存取遭拒：您無權異動其他區域之工地照片紀錄。',
    };
  }
  if (access.isDemoSession && record.is_demo === 0) {
    return {
      ok: false,
      status: 403,
      error: '存取遭拒：示範帳號不得修改或刪除正式工地照片紀錄。',
    };
  }
  if (access.effectiveContractorId && record.contractor_id !== access.effectiveContractorId) {
    return {
      ok: false,
      status: 403,
      error: '存取遭拒：承攬商僅可修改所屬公司之工地照片紀錄。',
    };
  }
  if (record.visibility === 'public_demo' && !auth.isAdmin) {
    return {
      ok: false,
      status: 403,
      error: '內建公開 Demo 展示資料僅供唯讀瀏覽，無法直接修改或刪除。',
    };
  }
  if (!auth.isAdmin && record.created_by !== auth.userId) {
    return {
      ok: false,
      status: 403,
      error: '無權限修改或刪除其他使用者建立之照片紀錄。',
    };
  }
  return { ok: true };
}

export async function cleanupOrphanR2Photos(env: WorkerEnv): Promise<{
  scanned: number;
  deletedKeys: string[];
}> {
  if (!env.PHOTOS_BUCKET) {
    return { scanned: 0, deletedKeys: [] };
  }
  const repo = new D1PhotoRepository(env.DB);
  const referenced = await repo.listAllReferencedObjectKeys();

  const deletedKeys: string[] = [];
  let scanned = 0;
  let cursor: string | undefined;

  do {
    const listed = await env.PHOTOS_BUCKET.list({
      prefix: 'demo/',
      cursor,
      limit: 500,
    });
    for (const obj of listed.objects) {
      scanned += 1;
      if (!referenced.has(obj.key)) {
        await env.PHOTOS_BUCKET.delete(obj.key);
        deletedKeys.push(obj.key);
      }
    }
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor);

  return { scanned, deletedKeys };
}

/**
 * Handles all `/api/photos*` endpoints. Returns `null` if pathname does not match.
 */
export async function handlePhotoRoutes(
  request: Request,
  env: WorkerEnv,
  url: URL,
  pathname: string,
  corsHeaders: Record<string, string>
): Promise<Response | null> {
  if (pathname !== '/api/photos' && !pathname.startsWith('/api/photos/')) {
    return null;
  }

  const repo = new D1PhotoRepository(env.DB);
  const accessRes = await resolveRegionalAccess(
    request,
    env,
    url.searchParams.get('regionId')?.trim() || undefined,
    url.searchParams.get('contractorId')?.trim() || undefined
  );
  if (!accessRes.ok) {
    return jsonResp({ ok: false, error: accessRes.error }, accessRes.status, corsHeaders);
  }
  const access = accessRes.access;
  const auth = access.writeAuth;
  const effectiveRegionId = access.effectiveRegionId;
  const deniedStatus = writeDeniedStatus(access);
  if (access.isGeneralUser) {
    return jsonResp(
      { ok: false, error: '存取遭拒：一般人員角色僅可使用 AI 工安快查與個人進場資訊。' },
      403,
      corsHeaders
    );
  }
  const clientIp = request.headers.get('CF-Connecting-IP') || 'local';
  const maxBytes = Math.max(
    1024 * 100,
    Number(env.PHOTO_MAX_SIZE_BYTES || DEFAULT_MAX_PHOTO_BYTES)
  );
  const uploadRateMax = Math.max(5, Number(env.PHOTO_UPLOAD_RATE_LIMIT || '20'));
  const uploadRateWindow = Math.max(10, Number(env.PHOTO_UPLOAD_WINDOW_SEC || '60'));

  // -------------------------------------------------------------------------
  // 1. GET /api/photos/comparisons
  // -------------------------------------------------------------------------
  if (request.method === 'GET' && pathname === '/api/photos/comparisons') {
    const includePrivate = auth.authorized;
    const relatedCaseId = url.searchParams.get('relatedCaseId')?.trim() || undefined;
    const rows = await repo.listComparisons({
      includePrivate,
      callerUserId: auth.userId,
      isAdmin: auth.isAdmin,
      relatedCaseId,
      regionId: effectiveRegionId,
    });

    const enriched = await Promise.all(
      rows.map(async (cmp) => {
        const [beforeRec, afterRec] = await Promise.all([
          repo.getRecordById(cmp.before_record_id),
          repo.getRecordById(cmp.after_record_id),
        ]);
        return {
          id: cmp.id,
          beforeRecordId: cmp.before_record_id,
          afterRecordId: cmp.after_record_id,
          relatedCaseId: cmp.related_case_id,
          description: cmp.description,
          createdBy: cmp.created_by,
          createdAt: cmp.created_at,
          isDemo: cmp.is_demo === 1,
          visibility: cmp.visibility,
          beforeRecord: beforeRec ? serializeRecord(beforeRec) : null,
          afterRecord: afterRec ? serializeRecord(afterRec) : null,
        };
      })
    );

    return jsonResp(
      {
        ok: true,
        authorizedView: auth.authorized,
        total: enriched.length,
        comparisons: enriched,
        complianceNotice:
          '改善前後照片對照僅供工地安全紀錄與現場比對，不代表改善已正式通過複查或完成結案。',
      },
      200,
      corsHeaders
    );
  }

  // -------------------------------------------------------------------------
  // 2. POST /api/photos/comparisons
  // -------------------------------------------------------------------------
  if (request.method === 'POST' && pathname === '/api/photos/comparisons') {
    if (!auth.authorized) {
      return jsonResp({ ok: false, error: auth.error }, deniedStatus, corsHeaders);
    }

    const rl = checkRateLimit(`photo-write:${clientIp}`, uploadRateMax, uploadRateWindow);
    if (!rl.allowed) {
      return jsonResp(
        { ok: false, error: `操作過於頻繁，請於 ${rl.retryAfterSec} 秒後再試。` },
        429,
        corsHeaders
      );
    }

    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return jsonResp({ ok: false, error: '無效的 JSON 內容。' }, 400, corsHeaders);
    }

    const beforeRecordId = String(body.beforeRecordId || body.before_record_id || '').trim();
    const afterRecordId = String(body.afterRecordId || body.after_record_id || '').trim();
    const relatedCaseId = String(body.relatedCaseId || body.related_case_id || '').trim() || null;
    const description = String(body.description || '').trim().slice(0, 500);

    if (!beforeRecordId || !afterRecordId || beforeRecordId === afterRecordId) {
      return jsonResp(
        { ok: false, error: '請指定兩筆不同的改善前與改善後照片紀錄編號。' },
        400,
        corsHeaders
      );
    }

    const [beforeRec, afterRec] = await Promise.all([
      repo.getRecordById(beforeRecordId),
      repo.getRecordById(afterRecordId),
    ]);
    if (!beforeRec || !afterRec) {
      return jsonResp(
        { ok: false, error: '找不到指定的改善前或改善後照片紀錄。' },
        404,
        corsHeaders
      );
    }

    const canBefore = canReadRecord(beforeRec, access);
    const canAfter = canReadRecord(afterRec, access);
    if (!canBefore.ok) {
      return jsonResp({ ok: false, error: canBefore.error }, canBefore.status, corsHeaders);
    }
    if (!canAfter.ok) {
      return jsonResp({ ok: false, error: canAfter.error }, canAfter.status, corsHeaders);
    }

    const id = `cmp-${crypto.randomUUID().slice(0, 12)}`;
    const created = await repo.createComparison({
      id,
      beforeRecordId,
      afterRecordId,
      relatedCaseId,
      description,
      createdBy: auth.userId,
      isDemo: access.isDemoSession,
      visibility: 'private_test',
      regionId: effectiveRegionId,
    });

    return jsonResp(
      {
        ok: true,
        comparison: {
          id: created.id,
          beforeRecordId: created.before_record_id,
          afterRecordId: created.after_record_id,
          relatedCaseId: created.related_case_id,
          description: created.description,
          createdBy: created.created_by,
          createdAt: created.created_at,
          isDemo: created.is_demo === 1,
          visibility: created.visibility,
        },
        complianceNotice:
          '已建立改善前後照片比較組；照片上傳與關聯不代表改善已正式通過複查，系統不會自動判定合規或結案。',
      },
      201,
      corsHeaders
    );
  }

  // -------------------------------------------------------------------------
  // 3. POST /api/photos/maintenance/cleanup-orphans
  // -------------------------------------------------------------------------
  if (request.method === 'POST' && pathname === '/api/photos/maintenance/cleanup-orphans') {
    if (!auth.authorized) {
      return jsonResp({ ok: false, error: auth.error }, auth.statusIfDenied, corsHeaders);
    }
    const result = await cleanupOrphanR2Photos(env);
    return jsonResp({ ok: true, ...result }, 200, corsHeaders);
  }

  // -------------------------------------------------------------------------
  // 4. GET /api/photos (list + pagination + filtering)
  // -------------------------------------------------------------------------
  if (request.method === 'GET' && pathname === '/api/photos') {
    const page = Math.max(1, Number(url.searchParams.get('page') || '1') || 1);
    const pageSize = Math.min(
      50,
      Math.max(1, Number(url.searchParams.get('pageSize') || '20') || 20)
    );
    const wantsPrivate = url.searchParams.get('includePrivate') !== 'false';
    const includePrivate = auth.authorized && wantsPrivate;

    const result = await repo.listRecords({
      page,
      pageSize,
      regionId: effectiveRegionId,
      dateFrom: url.searchParams.get('dateFrom')?.trim() || undefined,
      dateTo: url.searchParams.get('dateTo')?.trim() || undefined,
      zoneId: url.searchParams.get('zoneId')?.trim() || undefined,
      contractorId: access.effectiveContractorId || url.searchParams.get('contractorId')?.trim() || undefined,
      category: url.searchParams.get('category')?.trim() || undefined,
      relatedCaseId: url.searchParams.get('relatedCaseId')?.trim() || undefined,
      q: url.searchParams.get('q')?.trim() || undefined,
      includePrivate,
      callerUserId: auth.userId,
      isAdmin: auth.isAdmin,
    });

    const filteredRecords = result.records.filter((r) => {
      if (access.isDemoSession && r.is_demo === 0) return false;
      if (access.effectiveContractorId && r.contractor_id !== access.effectiveContractorId) {
        return false;
      }
      return true;
    });

    return jsonResp(
      {
        ok: true,
        regionId: effectiveRegionId,
        authorizedView: auth.authorized,
        total: access.isDemoSession || access.effectiveContractorId ? filteredRecords.length : result.total,
        page: result.page,
        pageSize: result.pageSize,
        totalPages: Math.max(
          1,
          Math.ceil(
            (access.isDemoSession || access.effectiveContractorId
              ? filteredRecords.length
              : result.total) / result.pageSize
          )
        ),
        records: filteredRecords.map(serializeRecord),
      },
      200,
      corsHeaders
    );
  }

  // -------------------------------------------------------------------------
  // 5. POST /api/photos (create photo record metadata)
  // -------------------------------------------------------------------------
  if (request.method === 'POST' && pathname === '/api/photos') {
    if (!auth.authorized) {
      return jsonResp({ ok: false, error: auth.error }, deniedStatus, corsHeaders);
    }

    const rl = checkRateLimit(`photo-write:${clientIp}`, uploadRateMax, uploadRateWindow);
    if (!rl.allowed) {
      return jsonResp(
        { ok: false, error: `建立照片紀錄過於頻繁，請於 ${rl.retryAfterSec} 秒後再試。` },
        429,
        corsHeaders
      );
    }

    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return jsonResp({ ok: false, error: '無效的 JSON 內容。' }, 400, corsHeaders);
    }

    const title = String(body.title || '').trim().slice(0, 120);
    const zoneId = String(body.zoneId || body.zone_id || '').trim().slice(0, 64);
    const zoneName = String(body.zoneName || body.zone_name || zoneId).trim().slice(0, 64);
    const category = String(body.category || '').trim();
    const requestedContractorId =
      String(body.contractorId || body.contractor_id || '').trim().slice(0, 64) || null;
    if (
      access.effectiveContractorId &&
      requestedContractorId &&
      requestedContractorId !== access.effectiveContractorId
    ) {
      return jsonResp(
        { ok: false, error: '存取遭拒：承攬商僅可為所屬公司建立工地照片紀錄。' },
        403,
        corsHeaders
      );
    }
    const contractorId = access.effectiveContractorId ?? requestedContractorId;
    const contractorName = String(body.contractorName || body.contractor_name || '').trim().slice(0, 100);
    const description = String(body.description || '').trim().slice(0, 1000);
    const workType = String(body.workType || body.work_type || '').trim().slice(0, 80);
    const relatedCaseId = String(body.relatedCaseId || body.related_case_id || '').trim().slice(0, 64) || null;
    const projectId = String(body.projectId || body.project_id || 'PROJ-DEMO-01').trim().slice(0, 48);
    const capturedAt = String(body.capturedAt || body.captured_at || new Date().toISOString()).trim();
    const capturedTimeSource = String(
      body.capturedTimeSource || body.captured_time_source || 'device_clock'
    )
      .trim()
      .slice(0, 40);

    if (!title) {
      return jsonResp({ ok: false, error: '照片標題為必填欄位。' }, 400, corsHeaders);
    }
    if (!zoneId) {
      return jsonResp({ ok: false, error: '工區為必填欄位。' }, 400, corsHeaders);
    }
    if (!VALID_PHOTO_CATEGORIES.has(category)) {
      return jsonResp(
        { ok: false, error: '無效的照片分類，請選擇系統允許之工安照片分類。' },
        400,
        corsHeaders
      );
    }

    // Optional client-provided idempotency ID (sanitized) to prevent duplicate records on retry
    const rawId = String(body.id || '').trim();
    const sanitizedId = rawId && /^[A-Za-z0-9_-]{6,64}$/.test(rawId) ? rawId : `photo-${crypto.randomUUID().slice(0, 12)}`;
    const existing = await repo.getRecordById(sanitizedId);
    if (existing) {
      const scope = canMutateRecord(existing, access, deniedStatus);
      if (!scope.ok) {
        return jsonResp({ ok: false, error: scope.error }, scope.status, corsHeaders);
      }
      return jsonResp(
        { ok: true, deduplicated: true, record: serializeRecord(existing) },
        200,
        corsHeaders
      );
    }

    const photoCode =
      String(body.photoCode || body.photo_code || '').trim().slice(0, 48) ||
      `PH-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${sanitizedId.slice(-4).toUpperCase()}`;

    const created = await repo.createRecord({
      id: sanitizedId,
      photoCode,
      projectId,
      regionId: effectiveRegionId,
      zoneId,
      zoneName,
      contractorId,
      contractorName,
      title,
      category,
      description,
      workType,
      relatedCaseId,
      createdBy: auth.userId,
      capturedAt,
      capturedTimeSource,
      isDemo: access.isDemoSession,
      visibility: 'private_test',
    });

    return jsonResp(
      { ok: true, deduplicated: false, record: serializeRecord({ ...created, assets: [] }) },
      201,
      corsHeaders
    );
  }

  // Match /api/photos/:id/assets/:assetId
  const assetMatch = pathname.match(/^\/api\/photos\/([^/]+)\/assets\/([^/]+)$/);
  if (assetMatch && request.method === 'GET') {
    const recordId = decodeURIComponent(assetMatch[1]);
    const assetId = decodeURIComponent(assetMatch[2]);

    const record = await repo.getRecordById(recordId);
    if (!record) {
      return jsonResp({ ok: false, error: '找不到指定的照片紀錄。' }, 404, corsHeaders);
    }
    const readCheck = canReadRecord(record, access);
    if (!readCheck.ok) {
      return jsonResp({ ok: false, error: readCheck.error }, readCheck.status, corsHeaders);
    }

    const asset = await repo.getAssetById(recordId, assetId);
    if (!asset) {
      return jsonResp({ ok: false, error: '找不到指定的照片影像檔案。' }, 404, corsHeaders);
    }
    if (!env.PHOTOS_BUCKET) {
      return jsonResp({ ok: false, error: '後端尚未綁定 R2 PHOTOS_BUCKET。' }, 503, corsHeaders);
    }

    const r2Obj = await env.PHOTOS_BUCKET.get(asset.object_key);
    if (!r2Obj) {
      return jsonResp({ ok: false, error: 'R2 物件儲存中找不到對應影像。' }, 404, corsHeaders);
    }

    return new Response(r2Obj.body, {
      status: 200,
      headers: {
        'Content-Type': asset.mime_type || 'image/jpeg',
        'Content-Length': String(r2Obj.size),
        'Cache-Control': 'private, max-age=300',
        'X-Content-Type-Options': 'nosniff',
        ...corsHeaders,
      },
    });
  }

  // Match /api/photos/:id/assets (POST upload binary asset to R2 + record in D1)
  const assetsPostMatch = pathname.match(/^\/api\/photos\/([^/]+)\/assets$/);
  if (assetsPostMatch && request.method === 'POST') {
    if (!auth.authorized) {
      return jsonResp({ ok: false, error: auth.error }, deniedStatus, corsHeaders);
    }

    if (!env.PHOTOS_BUCKET) {
      return jsonResp(
        { ok: false, error: '後端尚未綁定 Cloudflare R2 PHOTOS_BUCKET，無法接收照片上傳。' },
        503,
        corsHeaders
      );
    }

    const rl = checkRateLimit(`photo-upload:${clientIp}`, uploadRateMax, uploadRateWindow);
    if (!rl.allowed) {
      return jsonResp(
        { ok: false, error: `照片上傳頻率超過上限，請於 ${rl.retryAfterSec} 秒後再試。` },
        429,
        corsHeaders
      );
    }

    const recordId = decodeURIComponent(assetsPostMatch[1]);
    const record = await repo.getRecordById(recordId);
    if (!record) {
      return jsonResp({ ok: false, error: '找不到對應的照片紀錄，請先建立紀錄再上傳影像。' }, 404, corsHeaders);
    }

    const writeCheck = canMutateRecord(record, access, deniedStatus);
    if (!writeCheck.ok) {
      return jsonResp({ ok: false, error: writeCheck.error }, writeCheck.status, corsHeaders);
    }

    // Parse multipart/form-data or raw image bytes
    let bytes: Uint8Array;
    let assetRole: 'original' | 'annotated' = 'original';
    let parentAssetId: string | null = null;
    let width: number | null = null;
    let height: number | null = null;

    const contentTypeHeader = (request.headers.get('Content-Type') || '').toLowerCase();
    if (contentTypeHeader.includes('multipart/form-data')) {
      let form: FormData;
      try {
        form = await request.formData();
      } catch {
        return jsonResp({ ok: false, error: '無法解析 multipart 表單內容。' }, 400, corsHeaders);
      }
      const fileEntry = form.get('file') as unknown;
      if (
        !fileEntry ||
        typeof fileEntry === 'string' ||
        typeof (fileEntry as { arrayBuffer?: unknown }).arrayBuffer !== 'function'
      ) {
        return jsonResp({ ok: false, error: '請於 file 欄位附上要上傳的影像檔案。' }, 400, corsHeaders);
      }
      const roleVal = String(form.get('assetRole') || 'original').trim();
      assetRole = roleVal === 'annotated' ? 'annotated' : 'original';
      const parentVal = String(form.get('parentAssetId') || '').trim();
      parentAssetId = parentVal || null;
      const wVal = Number(form.get('width') || '');
      const hVal = Number(form.get('height') || '');
      width = Number.isFinite(wVal) && wVal > 0 ? Math.round(wVal) : null;
      height = Number.isFinite(hVal) && hVal > 0 ? Math.round(hVal) : null;
      bytes = new Uint8Array(
        await (fileEntry as { arrayBuffer(): Promise<ArrayBuffer> }).arrayBuffer()
      );
    } else {
      bytes = new Uint8Array(await request.arrayBuffer());
      const roleHeader = (request.headers.get('X-Asset-Role') || 'original').trim();
      assetRole = roleHeader === 'annotated' ? 'annotated' : 'original';
      parentAssetId = (request.headers.get('X-Parent-Asset-Id') || '').trim() || null;
    }

    // Validate actual byte size BEFORE R2 upload
    if (bytes.byteLength === 0) {
      return jsonResp({ ok: false, error: '上傳的檔案大小為 0 bytes。' }, 400, corsHeaders);
    }
    if (bytes.byteLength > maxBytes) {
      return jsonResp(
        {
          ok: false,
          error: `檔案大小 ${(bytes.byteLength / (1024 * 1024)).toFixed(2)} MB 超過上限（單張上限 ${(maxBytes / (1024 * 1024)).toFixed(0)} MB）。`,
        },
        413,
        corsHeaders
      );
    }

    // Validate actual binary magic bytes (never trust filename or Content-Type)
    const detected = detectImageMimeFromMagicBytes(bytes);
    if (!detected.ok) {
      return jsonResp({ ok: false, error: detected.error }, 415, corsHeaders);
    }

    // Server-side SHA-256 content hash for deduplication
    const contentHash = await sha256Hex(bytes);
    const duplicate = await repo.findDuplicateAsset(recordId, contentHash, assetRole);
    if (duplicate) {
      return jsonResp(
        {
          ok: true,
          deduplicated: true,
          asset: serializeAsset(recordId, duplicate),
        },
        200,
        corsHeaders
      );
    }

    // Backend-generated R2 Object Key (never accepts user path)
    const assetId = `ast-${crypto.randomUUID().slice(0, 12)}`;
    const objectKey = buildSafeR2ObjectKey({
      isDemoEnv: (env.ENVIRONMENT || 'development') !== 'production',
      projectId: record.project_id,
      recordId,
      assetId,
      ext: detected.ext,
    });

    // Write to R2 first, then D1; compensate by deleting R2 object if D1 write fails.
    await env.PHOTOS_BUCKET.put(objectKey, bytes, {
      httpMetadata: {
        contentType: detected.mimeType,
        cacheControl: 'private, max-age=300',
      },
      customMetadata: {
        recordId,
        assetId,
        assetRole,
        contentHash,
        uploadedBy: auth.userId,
      },
    });

    try {
      const inserted = await repo.insertAsset({
        id: assetId,
        recordId,
        assetRole,
        parentAssetId,
        objectKey,
        mimeType: detected.mimeType,
        fileSize: bytes.byteLength,
        width,
        height,
        contentHash,
      });

      return jsonResp(
        {
          ok: true,
          deduplicated: false,
          asset: serializeAsset(recordId, inserted),
        },
        201,
        corsHeaders
      );
    } catch (dbErr) {
      // Compensation: remove orphan R2 object when D1 write fails
      try {
        await env.PHOTOS_BUCKET.delete(objectKey);
      } catch {
        // Scheduled orphan cleanup will catch any remaining keys
      }
      const msg = dbErr instanceof Error ? dbErr.message : '寫入資料庫失敗';
      return jsonResp(
        {
          ok: false,
          error: '資料庫寫入照片資訊失敗，已自動回滾並清理 R2 暫存影像，請重試。',
          detail: env.ENVIRONMENT === 'development' ? msg : undefined,
        },
        500,
        corsHeaders
      );
    }
  }

  // Match /api/photos/:id (GET, PATCH, DELETE)
  const recordMatch = pathname.match(/^\/api\/photos\/([^/]+)$/);
  if (recordMatch) {
    const recordId = decodeURIComponent(recordMatch[1]);

    if (request.method === 'GET') {
      const record = await repo.getRecordById(recordId);
      if (!record) {
        return jsonResp({ ok: false, error: '找不到指定的照片紀錄。' }, 404, corsHeaders);
      }
      const readCheck = canReadRecord(record, access);
      if (!readCheck.ok) {
        return jsonResp({ ok: false, error: readCheck.error }, readCheck.status, corsHeaders);
      }
      return jsonResp({ ok: true, record: serializeRecord(record) }, 200, corsHeaders);
    }

    if (request.method === 'PATCH') {
      const record = await repo.getRecordById(recordId);
      if (!record) {
        return jsonResp({ ok: false, error: '找不到指定的照片紀錄。' }, 404, corsHeaders);
      }
      const writeCheck = canMutateRecord(
        record,
        auth,
        deniedStatus,
        effectiveRegionId,
        enforceRegionIsolation
      );
      if (!writeCheck.ok) {
        return jsonResp({ ok: false, error: writeCheck.error }, writeCheck.status, corsHeaders);
      }

      let body: Record<string, unknown>;
      try {
        body = (await request.json()) as Record<string, unknown>;
      } catch {
        return jsonResp({ ok: false, error: '無效的 JSON 內容。' }, 400, corsHeaders);
      }

      if (body.category !== undefined && !VALID_PHOTO_CATEGORIES.has(String(body.category))) {
        return jsonResp({ ok: false, error: '無效的照片分類。' }, 400, corsHeaders);
      }

      const updated = await repo.updateRecord(recordId, {
        title: body.title !== undefined ? String(body.title).trim().slice(0, 120) : undefined,
        zoneId: body.zoneId !== undefined ? String(body.zoneId).trim().slice(0, 64) : undefined,
        zoneName: body.zoneName !== undefined ? String(body.zoneName).trim().slice(0, 64) : undefined,
        contractorId:
          body.contractorId !== undefined
            ? String(body.contractorId || '').trim().slice(0, 64) || null
            : undefined,
        contractorName:
          body.contractorName !== undefined
            ? String(body.contractorName).trim().slice(0, 100)
            : undefined,
        category: body.category !== undefined ? String(body.category).trim() : undefined,
        description:
          body.description !== undefined
            ? String(body.description).trim().slice(0, 1000)
            : undefined,
        workType:
          body.workType !== undefined ? String(body.workType).trim().slice(0, 80) : undefined,
        relatedCaseId:
          body.relatedCaseId !== undefined
            ? String(body.relatedCaseId || '').trim().slice(0, 64) || null
            : undefined,
        capturedAt: body.capturedAt !== undefined ? String(body.capturedAt).trim() : undefined,
      });

      const refreshed = updated ? await repo.getRecordById(recordId) : null;
      return jsonResp(
        { ok: true, record: refreshed ? serializeRecord(refreshed) : null },
        200,
        corsHeaders
      );
    }

    if (request.method === 'DELETE') {
      const record = await repo.getRecordById(recordId);
      if (!record) {
        return jsonResp({ ok: false, error: '找不到指定的照片紀錄。' }, 404, corsHeaders);
      }
      const writeCheck = canMutateRecord(
        record,
        auth,
        deniedStatus,
        effectiveRegionId,
        enforceRegionIsolation
      );
      if (!writeCheck.ok) {
        return jsonResp({ ok: false, error: writeCheck.error }, writeCheck.status, corsHeaders);
      }

      const deletedAssets = await repo.deleteRecord(recordId);
      const removedKeys: string[] = [];
      if (env.PHOTOS_BUCKET && deletedAssets.length > 0) {
        for (const a of deletedAssets) {
          try {
            await env.PHOTOS_BUCKET.delete(a.object_key);
            removedKeys.push(a.object_key);
          } catch {
            // Scheduled orphan cleanup will purge any residual object
          }
        }
      }

      return jsonResp(
        {
          ok: true,
          deletedId: recordId,
          deletedAssetCount: deletedAssets.length,
          removedR2Keys: removedKeys,
        },
        200,
        corsHeaders
      );
    }
  }

  return jsonResp({ ok: false, error: 'Not Found' }, 404, corsHeaders);
}

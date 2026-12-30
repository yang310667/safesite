import type { WorkerEnv } from '../types';
import { checkRateLimit } from '../security';
import { resolveRegionalAccess, writeDeniedStatus } from './regionalScope';
import {
  D1ContractorWorkerRepository,
  getZonesForRegion,
} from '../repositories/contractorWorkerRepository';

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

/**
 * Handles Day 3 Contractors, Workers, Qualifications & Attendance API routes:
 * - GET  /api/contractors
 * - GET  /api/contractors/:id
 * - GET  /api/contractors/:id/workers
 * - GET  /api/workers
 * - GET  /api/workers/:id
 * - GET  /api/workers/:id/qualifications
 * - GET  /api/attendance
 * - GET  /api/attendance/summary
 * - POST /api/attendance/check-in  (Protected Demo write)
 * - POST /api/attendance/check-out (Protected Demo write)
 */
export async function handleContractorWorkerRoutes(
  request: Request,
  env: WorkerEnv,
  url: URL,
  pathname: string,
  corsHeaders: Record<string, string>
): Promise<Response | null> {
  const isTarget =
    pathname === '/api/contractors' ||
    pathname.startsWith('/api/contractors/') ||
    pathname === '/api/workers' ||
    pathname.startsWith('/api/workers/') ||
    pathname === '/api/attendance' ||
    pathname.startsWith('/api/attendance/');

  if (!isTarget) return null;

  const repo = new D1ContractorWorkerRepository(env.DB);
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
  const effectiveRegionId = access.effectiveRegionId;
  const enforceRegionIsolation = Boolean(access.authCtx);
  const regionZones = getZonesForRegion(effectiveRegionId);

  // 1. GET /api/contractors
  if (request.method === 'GET' && pathname === '/api/contractors') {
    if (access.isGeneralUser) {
      return jsonResp(
        { ok: false, error: '存取遭拒：一般人員角色無法查閱承攬商管理資料。' },
        403,
        corsHeaders
      );
    }
    const page = Math.max(1, Number(url.searchParams.get('page') || '1') || 1);
    const pageSize = Math.min(50, Math.max(1, Number(url.searchParams.get('pageSize') || '20') || 20));
    const data = await repo.listContractors({
      page,
      pageSize,
      regionId: effectiveRegionId,
      contractorId: access.effectiveContractorId,
      zoneId: url.searchParams.get('zoneId')?.trim() || undefined,
      q: url.searchParams.get('q')?.trim() || undefined,
    });
    return jsonResp({ ok: true, regionId: effectiveRegionId, zones: regionZones, ...data }, 200, corsHeaders);
  }

  // 2. GET /api/contractors/:id/workers
  const contractorWorkersMatch = pathname.match(/^\/api\/contractors\/([^/]+)\/workers$/);
  if (contractorWorkersMatch && request.method === 'GET') {
    if (access.isGeneralUser) {
      return jsonResp(
        { ok: false, error: '存取遭拒：一般人員角色無法查閱承攬商人員名單。' },
        403,
        corsHeaders
      );
    }
    const contractorId = decodeURIComponent(contractorWorkersMatch[1]);
    if (access.effectiveContractorId && contractorId !== access.effectiveContractorId) {
      return jsonResp({ ok: false, error: '存取遭拒：您無權查閱其他承攬商人員名單。' }, 403, corsHeaders);
    }
    const page = Math.max(1, Number(url.searchParams.get('page') || '1') || 1);
    const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get('pageSize') || '50') || 50));
    const data = await repo.listWorkers({
      page,
      pageSize,
      regionId: effectiveRegionId,
      contractorId,
      zoneId: url.searchParams.get('zoneId')?.trim() || undefined,
      q: url.searchParams.get('q')?.trim() || undefined,
      attendanceStatus: url.searchParams.get('attendanceStatus')?.trim() || undefined,
      qualificationFilter: url.searchParams.get('qualificationStatus')?.trim() || undefined,
    });
    return jsonResp({ ok: true, regionId: effectiveRegionId, contractorId, ...data }, 200, corsHeaders);
  }

  // 3. GET /api/contractors/:id
  const contractorDetailMatch = pathname.match(/^\/api\/contractors\/([^/]+)$/);
  if (contractorDetailMatch && request.method === 'GET') {
    if (access.isGeneralUser) {
      return jsonResp(
        { ok: false, error: '存取遭拒：一般人員角色無法查閱承攬商詳細資料。' },
        403,
        corsHeaders
      );
    }
    const contractorId = decodeURIComponent(contractorDetailMatch[1]);
    if (access.effectiveContractorId && contractorId !== access.effectiveContractorId) {
      return jsonResp({ ok: false, error: '存取遭拒：承攬商僅可檢視自身公司資料。' }, 403, corsHeaders);
    }
    const detail = await repo.getContractorDetail(contractorId);
    if (!detail) {
      return jsonResp({ ok: false, error: '找不到指定的承攬商資料。' }, 404, corsHeaders);
    }
    if (enforceRegionIsolation && (detail.regionId || 'NORTH') !== effectiveRegionId) {
      return jsonResp({ ok: false, error: '存取遭拒：您無權跨區查閱其他區域承攬商資料。' }, 403, corsHeaders);
    }
    return jsonResp({ ok: true, regionId: effectiveRegionId, contractor: detail }, 200, corsHeaders);
  }

  // 4. GET /api/workers
  if (request.method === 'GET' && pathname === '/api/workers') {
    const page = Math.max(1, Number(url.searchParams.get('page') || '1') || 1);
    const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get('pageSize') || '25') || 25));
    const data = await repo.listWorkers({
      page,
      pageSize,
      regionId: effectiveRegionId,
      contractorId: access.effectiveContractorId || url.searchParams.get('contractorId')?.trim() || undefined,
      zoneId: url.searchParams.get('zoneId')?.trim() || undefined,
      q: url.searchParams.get('q')?.trim() || undefined,
      attendanceStatus: url.searchParams.get('attendanceStatus')?.trim() || undefined,
      qualificationFilter: url.searchParams.get('qualificationStatus')?.trim() || undefined,
    });
    return jsonResp({ ok: true, regionId: effectiveRegionId, zones: regionZones, ...data }, 200, corsHeaders);
  }

  // 4b. POST /api/workers/resolve-qr (Day 4: QR Code & Manual Code Qualification Check)
  if (request.method === 'POST' && pathname === '/api/workers/resolve-qr') {
    const clientIp = request.headers.get('CF-Connecting-IP') || 'local';
    const rl = checkRateLimit(`resolve-qr:${clientIp}`, 60, 60);
    if (!rl.allowed) {
      return jsonResp(
        { ok: false, error: `查詢頻率過高，請於 ${rl.retryAfterSec} 秒後再試。` },
        429,
        corsHeaders
      );
    }

    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return jsonResp({ ok: false, error: '無效的 JSON 請求內容。' }, 400, corsHeaders);
    }

    const qrPayload = String(body.qrPayload || body.qr_payload || body.qr || '').trim();
    const manualCode = String(body.manualCode || body.manual_code || body.workerCode || '').trim();

    const result = await repo.resolveQrCode({
      qrPayload: qrPayload || undefined,
      manualCode: manualCode || undefined,
    });

    if (!result.ok) {
      return jsonResp(
        { ok: false, code: result.code, error: result.error },
        result.status,
        corsHeaders
      );
    }

    const resolvedRegion = (
      (result.detail.worker as { regionId?: string }).regionId || 'NORTH'
    ).toUpperCase();
    if (enforceRegionIsolation && resolvedRegion !== effectiveRegionId) {
      return jsonResp(
        {
          ok: false,
          code: 'REGION_FORBIDDEN',
          error: '存取遭拒：此 QR Code／人員編號隸屬其他區域工地，您目前登入的區域帳號無權查核。',
        },
        403,
        corsHeaders
      );
    }
    if (
      access.effectiveContractorId &&
      result.detail.worker.contractorId !== access.effectiveContractorId
    ) {
      return jsonResp(
        {
          ok: false,
          code: 'CONTRACTOR_FORBIDDEN',
          error: '存取遭拒：承攬商僅可查核所屬公司人員之 QR Code。',
        },
        403,
        corsHeaders
      );
    }

    return jsonResp(
      {
        ok: true,
        regionId: effectiveRegionId,
        source: result.source,
        queriedAtTaipei: result.queriedAtTaipei,
        canNormalCheckIn: result.detail.worker.qualification.canDemoCheckIn,
        zones: regionZones,
        ...result.detail,
      },
      200,
      corsHeaders
    );
  }

  // 4c. GET /api/workers/demo-qr-samples (Day 4: Curated Test QR Codes per Region)
  if (request.method === 'GET' && pathname === '/api/workers/demo-qr-samples') {
    const samples = await repo.listDemoQrSamples(effectiveRegionId);
    return jsonResp(
      {
        ok: true,
        regionId: effectiveRegionId,
        total: samples.length,
        formatVersion: 'SAFESITE:v1:DEMO:<opaque_worker_id>',
        samples,
      },
      200,
      corsHeaders
    );
  }

  // 5. GET /api/workers/:id/qualifications
  const workerQualMatch = pathname.match(/^\/api\/workers\/([^/]+)\/qualifications$/);
  if (workerQualMatch && request.method === 'GET') {
    const workerId = decodeURIComponent(workerQualMatch[1]);
    const detail = await repo.getWorkerDetail(workerId);
    if (!detail) {
      return jsonResp({ ok: false, error: '找不到指定的人員資料。' }, 404, corsHeaders);
    }
    if (
      enforceRegionIsolation &&
      ((detail.worker as { regionId?: string }).regionId || 'NORTH') !== effectiveRegionId
    ) {
      return jsonResp({ ok: false, error: '存取遭拒：您無權跨區查閱他區人員資格。' }, 403, corsHeaders);
    }
    if (
      access.effectiveContractorId &&
      detail.worker.contractorId !== access.effectiveContractorId
    ) {
      return jsonResp({ ok: false, error: '存取遭拒：承攬商僅可查閱所屬公司人員資格。' }, 403, corsHeaders);
    }
    if (access.isGeneralUser) {
      return jsonResp({ ok: false, error: '存取遭拒：一般人員無權查閱其他人員之資格檔案。' }, 403, corsHeaders);
    }
    return jsonResp(
      {
        ok: true,
        regionId: effectiveRegionId,
        workerId: detail.worker.id,
        workerCode: detail.worker.workerCode,
        qualification: detail.worker.qualification,
        trainings: detail.trainings,
        certificates: detail.certificates,
      },
      200,
      corsHeaders
    );
  }

  // 6. GET /api/workers/:id
  const workerDetailMatch = pathname.match(/^\/api\/workers\/([^/]+)$/);
  if (workerDetailMatch && request.method === 'GET') {
    const workerId = decodeURIComponent(workerDetailMatch[1]);
    const detail = await repo.getWorkerDetail(workerId);
    if (!detail) {
      return jsonResp({ ok: false, error: '找不到指定的人員資料。' }, 404, corsHeaders);
    }
    if (
      enforceRegionIsolation &&
      ((detail.worker as { regionId?: string }).regionId || 'NORTH') !== effectiveRegionId
    ) {
      return jsonResp({ ok: false, error: '存取遭拒：您無權跨區查閱他區人員詳細資料。' }, 403, corsHeaders);
    }
    if (
      access.effectiveContractorId &&
      detail.worker.contractorId !== access.effectiveContractorId
    ) {
      return jsonResp({ ok: false, error: '存取遭拒：承攬商僅可查閱所屬公司人員詳細資料。' }, 403, corsHeaders);
    }
    if (access.isGeneralUser) {
      return jsonResp({ ok: false, error: '存取遭拒：一般人員無權查閱其他人員之詳細資料。' }, 403, corsHeaders);
    }
    return jsonResp({ ok: true, regionId: effectiveRegionId, ...detail }, 200, corsHeaders);
  }

  // 7. GET /api/attendance/summary
  if (request.method === 'GET' && pathname === '/api/attendance/summary') {
    const summary = await repo.getAttendanceSummary(effectiveRegionId);
    return jsonResp({ ok: true, regionId: effectiveRegionId, summary, zones: regionZones }, 200, corsHeaders);
  }

  // 8. GET /api/attendance
  if (request.method === 'GET' && pathname === '/api/attendance') {
    const page = Math.max(1, Number(url.searchParams.get('page') || '1') || 1);
    const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get('pageSize') || '30') || 30));
    const data = await repo.listAttendanceRecords({
      page,
      pageSize,
      regionId: effectiveRegionId,
      dateFrom: url.searchParams.get('dateFrom')?.trim() || undefined,
      dateTo: url.searchParams.get('dateTo')?.trim() || undefined,
      zoneId: url.searchParams.get('zoneId')?.trim() || undefined,
      contractorId: access.effectiveContractorId || url.searchParams.get('contractorId')?.trim() || undefined,
      workerId: url.searchParams.get('workerId')?.trim() || undefined,
      status: url.searchParams.get('status')?.trim() || undefined,
    });
    return jsonResp({ ok: true, regionId: effectiveRegionId, ...data }, 200, corsHeaders);
  }

  // 9. POST /api/attendance/check-in (Protected Demo Operation)
  if (request.method === 'POST' && pathname === '/api/attendance/check-in') {
    const auth = access.writeAuth;
    if (!access.canMutateAttendance || !auth.authorized) {
      return jsonResp(
        {
          ok: false,
          error:
            auth.error ||
            '權限不足：僅工安管理人員、區域管理員或系統管理員可執行人員進場操作。',
        },
        writeDeniedStatus(access),
        corsHeaders
      );
    }

    const clientIp = request.headers.get('CF-Connecting-IP') || 'local';
    const rl = checkRateLimit(`attendance-write:${clientIp}`, 40, 60);
    if (!rl.allowed) {
      return jsonResp(
        { ok: false, error: `進出場操作過於頻繁，請於 ${rl.retryAfterSec} 秒後再試。` },
        429,
        corsHeaders
      );
    }

    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return jsonResp({ ok: false, error: '無效的 JSON 請求內容。' }, 400, corsHeaders);
    }

    const workerId = String(body.workerId || body.worker_id || '').trim();
    const zoneId = String(body.zoneId || body.zone_id || '').trim();
    const note = String(body.note || '').trim();
    const idempotencyKey = String(
      request.headers.get('X-Idempotency-Key') || body.idempotencyKey || body.idempotency_key || ''
    )
      .trim()
      .slice(0, 80);

    if (!workerId || !zoneId) {
      return jsonResp({ ok: false, error: '請提供人員編號（workerId）與工區（zoneId）。' }, 400, corsHeaders);
    }

    const result = await repo.checkIn({
      workerId,
      zoneId,
      note,
      idempotencyKey,
      operatedBy: auth.userId,
      enforceRegionId: enforceRegionIsolation ? effectiveRegionId : undefined,
    });

    if (!result.ok) {
      return jsonResp({ ok: false, error: result.error }, result.status, corsHeaders);
    }

    const summary = await repo.getAttendanceSummary(effectiveRegionId);
    return jsonResp(
      {
        ok: true,
        regionId: effectiveRegionId,
        deduplicated: result.deduplicated,
        record: {
          id: result.record.id,
          workerId: result.record.worker_id,
          contractorId: result.record.contractor_id,
          zoneId: result.record.zone_id,
          zoneName: result.record.zone_name,
          checkInAt: result.record.check_in_at,
          checkInDateTaipei: result.record.check_in_date_taipei,
          checkOutAt: result.record.check_out_at,
          status: result.record.status,
          operatedBy: result.record.operated_by,
          note: result.record.note,
        },
        summary,
        notice: '此為示範進場紀錄（後端伺服器 Asia/Taipei 時間），不代表控制真實工地門禁硬體。',
      },
      result.status,
      corsHeaders
    );
  }

  // 10. POST /api/attendance/check-out (Protected Demo Operation)
  if (request.method === 'POST' && pathname === '/api/attendance/check-out') {
    const auth = access.writeAuth;
    if (!access.canMutateAttendance || !auth.authorized) {
      return jsonResp(
        {
          ok: false,
          error:
            auth.error ||
            '權限不足：僅工安管理人員、區域管理員或系統管理員可執行人員離場操作。',
        },
        writeDeniedStatus(access),
        corsHeaders
      );
    }

    const clientIp = request.headers.get('CF-Connecting-IP') || 'local';
    const rl = checkRateLimit(`attendance-write:${clientIp}`, 40, 60);
    if (!rl.allowed) {
      return jsonResp(
        { ok: false, error: `進出場操作過於頻繁，請於 ${rl.retryAfterSec} 秒後再試。` },
        429,
        corsHeaders
      );
    }

    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return jsonResp({ ok: false, error: '無效的 JSON 請求內容。' }, 400, corsHeaders);
    }

    const workerId = String(body.workerId || body.worker_id || '').trim() || undefined;
    const attendanceId = String(body.attendanceId || body.attendance_id || '').trim() || undefined;
    const note = String(body.note || '').trim();
    const idempotencyKey = String(
      request.headers.get('X-Idempotency-Key') || body.idempotencyKey || body.idempotency_key || ''
    )
      .trim()
      .slice(0, 80);

    const result = await repo.checkOut({
      workerId,
      attendanceId,
      note,
      idempotencyKey,
      operatedBy: auth.userId,
      enforceRegionId: enforceRegionIsolation ? effectiveRegionId : undefined,
    });

    if (!result.ok) {
      return jsonResp({ ok: false, error: result.error }, result.status, corsHeaders);
    }

    const summary = await repo.getAttendanceSummary(effectiveRegionId);
    return jsonResp(
      {
        ok: true,
        regionId: effectiveRegionId,
        deduplicated: result.deduplicated,
        record: {
          id: result.record.id,
          workerId: result.record.worker_id,
          contractorId: result.record.contractor_id,
          zoneId: result.record.zone_id,
          zoneName: result.record.zone_name,
          checkInAt: result.record.check_in_at,
          checkInDateTaipei: result.record.check_in_date_taipei,
          checkOutAt: result.record.check_out_at,
          status: result.record.status,
          operatedBy: result.record.operated_by,
          note: result.record.note,
        },
        summary,
      },
      200,
      corsHeaders
    );
  }

  return jsonResp({ ok: false, error: 'Not Found' }, 404, corsHeaders);
}

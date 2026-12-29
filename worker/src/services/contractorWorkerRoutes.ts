import type { WorkerEnv } from '../types';
import { checkRateLimit } from '../security';
import { verifyPhotoAuth } from './photoSecurity';
import {
  D1ContractorWorkerRepository,
  VALID_ZONES,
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

  // 1. GET /api/contractors
  if (request.method === 'GET' && pathname === '/api/contractors') {
    const page = Math.max(1, Number(url.searchParams.get('page') || '1') || 1);
    const pageSize = Math.min(50, Math.max(1, Number(url.searchParams.get('pageSize') || '20') || 20));
    const data = await repo.listContractors({
      page,
      pageSize,
      zoneId: url.searchParams.get('zoneId')?.trim() || undefined,
      q: url.searchParams.get('q')?.trim() || undefined,
    });
    return jsonResp({ ok: true, zones: VALID_ZONES, ...data }, 200, corsHeaders);
  }

  // 2. GET /api/contractors/:id/workers
  const contractorWorkersMatch = pathname.match(/^\/api\/contractors\/([^/]+)\/workers$/);
  if (contractorWorkersMatch && request.method === 'GET') {
    const contractorId = decodeURIComponent(contractorWorkersMatch[1]);
    const page = Math.max(1, Number(url.searchParams.get('page') || '1') || 1);
    const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get('pageSize') || '50') || 50));
    const data = await repo.listWorkers({
      page,
      pageSize,
      contractorId,
      zoneId: url.searchParams.get('zoneId')?.trim() || undefined,
      q: url.searchParams.get('q')?.trim() || undefined,
      attendanceStatus: url.searchParams.get('attendanceStatus')?.trim() || undefined,
      qualificationFilter: url.searchParams.get('qualificationStatus')?.trim() || undefined,
    });
    return jsonResp({ ok: true, contractorId, ...data }, 200, corsHeaders);
  }

  // 3. GET /api/contractors/:id
  const contractorDetailMatch = pathname.match(/^\/api\/contractors\/([^/]+)$/);
  if (contractorDetailMatch && request.method === 'GET') {
    const contractorId = decodeURIComponent(contractorDetailMatch[1]);
    const detail = await repo.getContractorDetail(contractorId);
    if (!detail) {
      return jsonResp({ ok: false, error: '找不到指定的承攬商資料。' }, 404, corsHeaders);
    }
    return jsonResp({ ok: true, contractor: detail }, 200, corsHeaders);
  }

  // 4. GET /api/workers
  if (request.method === 'GET' && pathname === '/api/workers') {
    const page = Math.max(1, Number(url.searchParams.get('page') || '1') || 1);
    const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get('pageSize') || '25') || 25));
    const data = await repo.listWorkers({
      page,
      pageSize,
      contractorId: url.searchParams.get('contractorId')?.trim() || undefined,
      zoneId: url.searchParams.get('zoneId')?.trim() || undefined,
      q: url.searchParams.get('q')?.trim() || undefined,
      attendanceStatus: url.searchParams.get('attendanceStatus')?.trim() || undefined,
      qualificationFilter: url.searchParams.get('qualificationStatus')?.trim() || undefined,
    });
    return jsonResp({ ok: true, zones: VALID_ZONES, ...data }, 200, corsHeaders);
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

    return jsonResp(
      {
        ok: true,
        source: result.source,
        queriedAtTaipei: result.queriedAtTaipei,
        canNormalCheckIn: result.detail.worker.qualification.canDemoCheckIn,
        zones: VALID_ZONES,
        ...result.detail,
      },
      200,
      corsHeaders
    );
  }

  // 4c. GET /api/workers/demo-qr-samples (Day 4: Curated 12 Test QR Codes)
  if (request.method === 'GET' && pathname === '/api/workers/demo-qr-samples') {
    const samples = await repo.listDemoQrSamples();
    return jsonResp(
      {
        ok: true,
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
    return jsonResp(
      {
        ok: true,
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
    return jsonResp({ ok: true, ...detail }, 200, corsHeaders);
  }

  // 7. GET /api/attendance/summary
  if (request.method === 'GET' && pathname === '/api/attendance/summary') {
    const summary = await repo.getAttendanceSummary();
    return jsonResp({ ok: true, summary, zones: VALID_ZONES }, 200, corsHeaders);
  }

  // 8. GET /api/attendance
  if (request.method === 'GET' && pathname === '/api/attendance') {
    const page = Math.max(1, Number(url.searchParams.get('page') || '1') || 1);
    const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get('pageSize') || '30') || 30));
    const data = await repo.listAttendanceRecords({
      page,
      pageSize,
      dateFrom: url.searchParams.get('dateFrom')?.trim() || undefined,
      dateTo: url.searchParams.get('dateTo')?.trim() || undefined,
      zoneId: url.searchParams.get('zoneId')?.trim() || undefined,
      contractorId: url.searchParams.get('contractorId')?.trim() || undefined,
      workerId: url.searchParams.get('workerId')?.trim() || undefined,
      status: url.searchParams.get('status')?.trim() || undefined,
    });
    return jsonResp({ ok: true, ...data }, 200, corsHeaders);
  }

  // 9. POST /api/attendance/check-in (Protected Demo Operation)
  if (request.method === 'POST' && pathname === '/api/attendance/check-in') {
    const auth = verifyPhotoAuth(request, env);
    if (!auth.authorized) {
      return jsonResp(
        {
          ok: false,
          error:
            auth.error ||
            '未授權：執行示範進場操作需要有效的授權憑證（Authorization: Bearer <TOKEN>）。',
        },
        auth.statusIfDenied,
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
    });

    if (!result.ok) {
      return jsonResp({ ok: false, error: result.error }, result.status, corsHeaders);
    }

    const summary = await repo.getAttendanceSummary();
    return jsonResp(
      {
        ok: true,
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
    const auth = verifyPhotoAuth(request, env);
    if (!auth.authorized) {
      return jsonResp(
        {
          ok: false,
          error:
            auth.error ||
            '未授權：執行示範離場操作需要有效的授權憑證（Authorization: Bearer <TOKEN>）。',
        },
        auth.statusIfDenied,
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
    });

    if (!result.ok) {
      return jsonResp({ ok: false, error: result.error }, result.status, corsHeaders);
    }

    const summary = await repo.getAttendanceSummary();
    return jsonResp(
      {
        ok: true,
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

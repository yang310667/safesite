import type { D1DatabaseLike } from '../types';
import {
  buildOpaqueWorkerId,
  buildSafeSiteQrPayload,
  DEFAULT_QUALIFICATION_RULES,
  evaluateWorkerQualification,
  getNowTaipeiIso,
  getTodayTaipeiDate,
  parseSafeSiteQrPayload,
  type QualificationEvaluation,
  type QualificationStatusCode,
} from '../services/qualificationEngine';

export const VALID_ZONES: ReadonlyArray<{ id: string; name: string }> = [
  { id: 'ZONE-A', name: 'A區 鋼構主體' },
  { id: 'ZONE-B', name: 'B區 地下室開挖' },
  { id: 'ZONE-C', name: 'C區 機電管道間' },
  { id: 'ZONE-D', name: 'D區 屋頂與吊運區' },
];

export const ZONES_BY_REGION: Record<string, ReadonlyArray<{ id: string; name: string }>> = {
  NORTH: VALID_ZONES,
  CENTRAL: [
    { id: 'ZONE-C1', name: 'C1區 封測廠主體' },
    { id: 'ZONE-C2', name: 'C2區 廠務冰水機房' },
    { id: 'ZONE-C3', name: 'C3區 無塵室吊裝區' },
  ],
  SOUTH: [
    { id: 'ZONE-S1', name: 'S1區 微影主廠房' },
    { id: 'ZONE-S2', name: 'S2區 超純水系統區' },
    { id: 'ZONE-S3', name: 'S3區 外牆施工架區' },
  ],
};

export function getZonesForRegion(regionId?: string): ReadonlyArray<{ id: string; name: string }> {
  const key = (regionId || 'NORTH').toUpperCase();
  return ZONES_BY_REGION[key] ?? VALID_ZONES;
}

export const ALL_VALID_ZONES: ReadonlyArray<{ id: string; name: string }> = [
  ...ZONES_BY_REGION.NORTH,
  ...ZONES_BY_REGION.CENTRAL,
  ...ZONES_BY_REGION.SOUTH,
];

export interface ContractorRow {
  id: string;
  code: string;
  company_name: string;
  engineering_category: string;
  scope_of_work: string;
  primary_zone_id: string;
  primary_zone_name: string;
  contact_person: string;
  contact_office_ext: string;
  safety_officer_name: string;
  contract_period: string;
  safety_status: 'NORMAL' | 'CAUTION' | 'ALERT';
  pending_defect_count: number;
  closed_defect_count: number;
  defects_summary_json: string;
  is_demo: number;
  region_id?: string;
}

export interface AssignmentRow {
  id: string;
  contractor_id: string;
  project_id: string;
  project_name: string;
  zone_id: string;
  zone_name: string;
  work_scope: string;
  status: string;
}

export interface WorkerRow {
  id: string;
  worker_code: string;
  name: string;
  contractor_id: string;
  contractor_name?: string;
  trade: string;
  assigned_zone_id: string;
  assigned_zone_name: string;
  is_entry_banned: number;
  ban_reason: string;
  missing_basic_docs: number;
  qr_token?: string | null;
  is_demo: number;
  region_id?: string;
}

export interface TrainingRow {
  id: string;
  worker_id: string;
  course_name: string;
  course_type: string;
  hours: number;
  completed_date: string;
  expires_at: string | null;
  status: string;
}

export interface CertificateRow {
  id: string;
  worker_id: string;
  cert_type: string;
  cert_name: string;
  issued_date: string;
  expiry_date: string | null;
  status: string;
}

export interface AttendanceRow {
  id: string;
  worker_id: string;
  contractor_id: string;
  zone_id: string;
  zone_name: string;
  check_in_at: string;
  check_in_date_taipei: string;
  check_out_at: string | null;
  status: 'ON_SITE' | 'CHECKED_OUT';
  idempotency_key: string | null;
  checkout_idempotency_key: string | null;
  operated_by: string;
  note: string;
  is_demo: number;
  region_id?: string;
  worker_code?: string;
  worker_name?: string;
  contractor_name?: string;
}

export interface EnrichedWorker {
  id: string;
  workerCode: string;
  qrOpaqueId: string;
  qrPayload: string;
  name: string;
  contractorId: string;
  contractorName: string;
  trade: string;
  assignedZoneId: string;
  assignedZoneName: string;
  zoneAuthorized: boolean;
  zoneAuthorizationLabel: string;
  isEntryBanned: boolean;
  banReason: string;
  isDemo: boolean;
  attendanceStatus: 'ON_SITE' | 'CHECKED_OUT' | 'NOT_CHECKED_IN';
  isCrossMidnightOnSite: boolean;
  activeAttendanceId: string | null;
  activeZoneId: string | null;
  activeZoneName: string | null;
  latestCheckInAt: string | null;
  latestCheckOutAt: string | null;
  qualification: QualificationEvaluation;
  trainingsCount: number;
  certificatesCount: number;
}

export class D1ContractorWorkerRepository {
  constructor(private readonly db: D1DatabaseLike) {}

  private async loadTrainingsAndCertsByWorkerIds(workerIds: string[]): Promise<{
    trainingsByWorker: Map<string, TrainingRow[]>;
    certsByWorker: Map<string, CertificateRow[]>;
  }> {
    const trainingsByWorker = new Map<string, TrainingRow[]>();
    const certsByWorker = new Map<string, CertificateRow[]>();
    if (workerIds.length === 0) return { trainingsByWorker, certsByWorker };

    // Chunk IN queries to stay safely below SQLite bind parameter limits
    const chunkSize = 80;
    for (let i = 0; i < workerIds.length; i += chunkSize) {
      const slice = workerIds.slice(i, i + chunkSize);
      const ph = slice.map(() => '?').join(', ');
      const [tRes, cRes] = await Promise.all([
        this.db
          .prepare(`SELECT * FROM worker_training WHERE worker_id IN (${ph}) ORDER BY completed_date DESC`)
          .bind(...slice)
          .all<TrainingRow>(),
        this.db
          .prepare(`SELECT * FROM worker_certificates WHERE worker_id IN (${ph}) ORDER BY expiry_date ASC`)
          .bind(...slice)
          .all<CertificateRow>(),
      ]);

      for (const tr of tRes.results ?? []) {
        const list = trainingsByWorker.get(tr.worker_id) ?? [];
        list.push(tr);
        trainingsByWorker.set(tr.worker_id, list);
      }
      for (const cert of cRes.results ?? []) {
        const list = certsByWorker.get(cert.worker_id) ?? [];
        list.push(cert);
        certsByWorker.set(cert.worker_id, list);
      }
    }

    return { trainingsByWorker, certsByWorker };
  }

  private async loadLatestAttendanceMap(
    workerIds: string[],
    todayTaipei: string
  ): Promise<{
    activeByWorker: Map<string, AttendanceRow>;
    todayLatestByWorker: Map<string, AttendanceRow>;
  }> {
    const activeByWorker = new Map<string, AttendanceRow>();
    const todayLatestByWorker = new Map<string, AttendanceRow>();
    if (workerIds.length === 0) return { activeByWorker, todayLatestByWorker };

    const chunkSize = 80;
    for (let i = 0; i < workerIds.length; i += chunkSize) {
      const slice = workerIds.slice(i, i + chunkSize);
      const ph = slice.map(() => '?').join(', ');
      const [activeRes, todayRes] = await Promise.all([
        this.db
          .prepare(
            `SELECT * FROM attendance_records WHERE worker_id IN (${ph}) AND status = 'ON_SITE' AND check_out_at IS NULL`
          )
          .bind(...slice)
          .all<AttendanceRow>(),
        this.db
          .prepare(
            `SELECT * FROM attendance_records WHERE worker_id IN (${ph}) AND check_in_date_taipei = ? ORDER BY check_in_at DESC`
          )
          .bind(...slice, todayTaipei)
          .all<AttendanceRow>(),
      ]);

      for (const a of activeRes.results ?? []) {
        activeByWorker.set(a.worker_id, a);
      }
      for (const t of todayRes.results ?? []) {
        if (!todayLatestByWorker.has(t.worker_id)) {
          todayLatestByWorker.set(t.worker_id, t);
        }
      }
    }

    return { activeByWorker, todayLatestByWorker };
  }

  private async enrichWorkers(
    rows: WorkerRow[],
    todayTaipei: string
  ): Promise<EnrichedWorker[]> {
    const ids = rows.map((r) => r.id);
    const [{ trainingsByWorker, certsByWorker }, { activeByWorker, todayLatestByWorker }] =
      await Promise.all([
        this.loadTrainingsAndCertsByWorkerIds(ids),
        this.loadLatestAttendanceMap(ids, todayTaipei),
      ]);

    return rows.map((w) => {
      const trainings = trainingsByWorker.get(w.id) ?? [];
      const certs = certsByWorker.get(w.id) ?? [];
      const qual = evaluateWorkerQualification(w, trainings, certs, todayTaipei);

      const active = activeByWorker.get(w.id) ?? null;
      const todayLatest = todayLatestByWorker.get(w.id) ?? null;

      let attendanceStatus: 'ON_SITE' | 'CHECKED_OUT' | 'NOT_CHECKED_IN' = 'NOT_CHECKED_IN';
      let isCrossMidnightOnSite = false;
      let latestCheckInAt: string | null = null;
      let latestCheckOutAt: string | null = null;

      if (active) {
        attendanceStatus = 'ON_SITE';
        isCrossMidnightOnSite = active.check_in_date_taipei < todayTaipei;
        latestCheckInAt = active.check_in_at;
        latestCheckOutAt = null;
      } else if (todayLatest) {
        attendanceStatus = 'CHECKED_OUT';
        latestCheckInAt = todayLatest.check_in_at;
        latestCheckOutAt = todayLatest.check_out_at;
      }

      const opaqueId = w.qr_token?.trim() || buildOpaqueWorkerId(w.id);
      const qrPayload = buildSafeSiteQrPayload(opaqueId);
      const zoneAuthorized = qual.canDemoCheckIn;
      const zoneAuthorizationLabel = zoneAuthorized
        ? `已授權進入 ${w.assigned_zone_name}（示範）`
        : w.is_entry_banned === 1
          ? '工區進場權限已停權'
          : `尚未具備 ${w.assigned_zone_name} 正常進場授權（${qual.statusLabel}）`;

      return {
        id: w.id,
        workerCode: w.worker_code,
        qrOpaqueId: opaqueId,
        qrPayload,
        name: w.name,
        contractorId: w.contractor_id,
        contractorName: w.contractor_name ?? '',
        trade: w.trade,
        assignedZoneId: w.assigned_zone_id,
        assignedZoneName: w.assigned_zone_name,
        zoneAuthorized,
        zoneAuthorizationLabel,
        isEntryBanned: w.is_entry_banned === 1,
        banReason: w.ban_reason,
        isDemo: w.is_demo === 1,
        attendanceStatus,
        isCrossMidnightOnSite,
        activeAttendanceId: active?.id ?? null,
        activeZoneId: active?.zone_id ?? null,
        activeZoneName: active?.zone_name ?? null,
        latestCheckInAt,
        latestCheckOutAt,
        qualification: qual,
        trainingsCount: trainings.length,
        certificatesCount: certs.length,
      };
    });
  }

  async listContractors(params: {
    page: number;
    pageSize: number;
    regionId?: string;
    contractorId?: string;
    zoneId?: string;
    q?: string;
    todayTaipei?: string;
  }) {
    const today = params.todayTaipei || getTodayTaipeiDate();
    const where: string[] = [];
    const binds: unknown[] = [];

    if (params.regionId) {
      where.push(`COALESCE(c.region_id, 'NORTH') = ?`);
      binds.push(params.regionId);
    }
    if (params.contractorId) {
      where.push(`c.id = ?`);
      binds.push(params.contractorId);
    }
    if (params.zoneId) {
      where.push(
        `(c.primary_zone_id = ? OR c.primary_zone_name = ? OR EXISTS (SELECT 1 FROM contractor_project_assignments a WHERE a.contractor_id = c.id AND (a.zone_id = ? OR a.zone_name = ?)))`
      );
      binds.push(params.zoneId, params.zoneId, params.zoneId, params.zoneId);
    }
    if (params.q) {
      const like = `%${params.q.trim()}%`;
      where.push(
        `(c.company_name LIKE ? OR c.engineering_category LIKE ? OR c.scope_of_work LIKE ? OR c.contact_person LIKE ?)`
      );
      binds.push(like, like, like, like);
    }

    const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const countRow = await this.db
      .prepare(`SELECT COUNT(*) AS cnt FROM contractors c ${whereClause}`)
      .bind(...binds)
      .first<{ cnt: number }>();
    const total = Number(countRow?.cnt ?? 0);

    const offset = (params.page - 1) * params.pageSize;
    const rowsRes = await this.db
      .prepare(`SELECT c.* FROM contractors c ${whereClause} ORDER BY c.id ASC LIMIT ? OFFSET ?`)
      .bind(...binds, params.pageSize, offset)
      .all<ContractorRow>();
    const rows = rowsRes.results ?? [];

    // Compute live attendance counts per contractor from attendance_records
    const [todayCountsRes, onSiteCountsRes, workerCountsRes] = await Promise.all([
      this.db
        .prepare(
          `SELECT contractor_id, COUNT(DISTINCT worker_id) AS cnt FROM attendance_records WHERE check_in_date_taipei = ? GROUP BY contractor_id`
        )
        .bind(today)
        .all<{ contractor_id: string; cnt: number }>(),
      this.db
        .prepare(
          `SELECT contractor_id, COUNT(DISTINCT worker_id) AS cnt FROM attendance_records WHERE status = 'ON_SITE' AND check_out_at IS NULL GROUP BY contractor_id`
        )
        .all<{ contractor_id: string; cnt: number }>(),
      this.db
        .prepare(`SELECT contractor_id, COUNT(*) AS cnt FROM workers GROUP BY contractor_id`)
        .all<{ contractor_id: string; cnt: number }>(),
    ]);

    const todayMap = new Map((todayCountsRes.results ?? []).map((r) => [r.contractor_id, Number(r.cnt)]));
    const onSiteMap = new Map((onSiteCountsRes.results ?? []).map((r) => [r.contractor_id, Number(r.cnt)]));
    const workerMap = new Map((workerCountsRes.results ?? []).map((r) => [r.contractor_id, Number(r.cnt)]));

    return {
      total,
      page: params.page,
      pageSize: params.pageSize,
      totalPages: Math.max(1, Math.ceil(total / params.pageSize)),
      dateTaipei: today,
      contractors: rows.map((c) => ({
        id: c.id,
        code: c.code,
        companyName: c.company_name,
        engineeringCategory: c.engineering_category,
        scopeOfWork: c.scope_of_work,
        primaryZoneId: c.primary_zone_id,
        primaryZoneName: c.primary_zone_name,
        contactPerson: c.contact_person,
        contactOfficeExt: c.contact_office_ext,
        safetyOfficerName: c.safety_officer_name,
        contractPeriod: c.contract_period,
        safetyStatus: c.safety_status,
        pendingDefectCount: c.pending_defect_count,
        closedDefectCount: c.closed_defect_count,
        totalWorkersCount: workerMap.get(c.id) ?? 0,
        todayAttendanceCount: todayMap.get(c.id) ?? 0,
        currentlyOnSiteCount: onSiteMap.get(c.id) ?? 0,
        regionId: c.region_id || 'NORTH',
        isDemo: c.is_demo === 1,
      })),
    };
  }

  async getContractorDetail(id: string, todayTaipei?: string) {
    const today = todayTaipei || getTodayTaipeiDate();
    const row = await this.db
      .prepare(`SELECT * FROM contractors WHERE id = ?`)
      .bind(id)
      .first<ContractorRow>();
    if (!row) return null;

    const [assignmentsRes, workersRes, photosRes] = await Promise.all([
      this.db
        .prepare(`SELECT * FROM contractor_project_assignments WHERE contractor_id = ? ORDER BY id ASC`)
        .bind(id)
        .all<AssignmentRow>(),
      this.db
        .prepare(
          `SELECT w.*, c.company_name AS contractor_name FROM workers w JOIN contractors c ON c.id = w.contractor_id WHERE w.contractor_id = ? ORDER BY w.worker_code ASC`
        )
        .bind(id)
        .all<WorkerRow>(),
      this.db
        .prepare(
          `SELECT id, photo_code, title, category, zone_name, captured_at, is_demo FROM photo_records WHERE (contractor_id = ? OR contractor_name = ?) AND visibility = 'public_demo' ORDER BY captured_at DESC LIMIT 6`
        )
        .bind(id, row.company_name)
        .all<Record<string, unknown>>(),
    ]);

    const enrichedWorkers = await this.enrichWorkers(workersRes.results ?? [], today);
    const onSiteCount = enrichedWorkers.filter((w) => w.attendanceStatus === 'ON_SITE').length;
    const todayCheckInRes = await this.db
      .prepare(
        `SELECT COUNT(DISTINCT worker_id) AS cnt FROM attendance_records WHERE contractor_id = ? AND check_in_date_taipei = ?`
      )
      .bind(id, today)
      .first<{ cnt: number }>();

    const meetsCriteriaCount = enrichedWorkers.filter(
      (w) => w.qualification.status === 'MEETS_DEMO_CRITERIA'
    ).length;
    const expiredCount = enrichedWorkers.filter(
      (w) => w.qualification.status === 'CERT_EXPIRED'
    ).length;
    const pendingOrInsufficientCount = enrichedWorkers.filter(
      (w) =>
        w.qualification.status === 'PENDING_CONFIRMATION' ||
        w.qualification.status === 'INSUFFICIENT_DATA'
    ).length;
    const bannedCount = enrichedWorkers.filter(
      (w) => w.qualification.status === 'ENTRY_BANNED'
    ).length;

    let defects: unknown[] = [];
    try {
      defects = JSON.parse(row.defects_summary_json || '[]');
    } catch {
      defects = [];
    }

    return {
      id: row.id,
      code: row.code,
      companyName: row.company_name,
      engineeringCategory: row.engineering_category,
      scopeOfWork: row.scope_of_work,
      primaryZoneId: row.primary_zone_id,
      primaryZoneName: row.primary_zone_name,
      contactPerson: row.contact_person,
      contactOfficeExt: row.contact_office_ext,
      safetyOfficerName: row.safety_officer_name,
      contractPeriod: row.contract_period,
      safetyStatus: row.safety_status,
      pendingDefectCount: row.pending_defect_count,
      closedDefectCount: row.closed_defect_count,
      totalWorkersCount: enrichedWorkers.length,
      todayAttendanceCount: Number(todayCheckInRes?.cnt ?? 0),
      currentlyOnSiteCount: onSiteCount,
      regionId: row.region_id || 'NORTH',
      isDemo: row.is_demo === 1,
      assignments: (assignmentsRes.results ?? []).map((a) => ({
        id: a.id,
        projectId: a.project_id,
        projectName: a.project_name,
        zoneId: a.zone_id,
        zoneName: a.zone_name,
        workScope: a.work_scope,
        status: a.status,
      })),
      qualificationSummary: {
        totalWorkers: enrichedWorkers.length,
        meetsDemoCriteria: meetsCriteriaCount,
        pendingOrInsufficient: pendingOrInsufficientCount,
        certExpired: expiredCount,
        entryBanned: bannedCount,
        ruleVersion: DEFAULT_QUALIFICATION_RULES.ruleVersion,
      },
      defects,
      relatedPhotos: (photosRes.results ?? []).map((p) => ({
        id: String(p.id),
        photoCode: String(p.photo_code),
        title: String(p.title),
        category: String(p.category),
        zoneName: String(p.zone_name || ''),
        capturedAt: String(p.captured_at),
        isDemo: Number(p.is_demo) === 1,
      })),
      workers: enrichedWorkers,
    };
  }

  async listWorkers(params: {
    page: number;
    pageSize: number;
    regionId?: string;
    contractorId?: string;
    zoneId?: string;
    q?: string;
    attendanceStatus?: string;
    qualificationFilter?: string;
    todayTaipei?: string;
  }) {
    const today = params.todayTaipei || getTodayTaipeiDate();
    const where: string[] = [];
    const binds: unknown[] = [];

    if (params.regionId) {
      where.push(`COALESCE(w.region_id, 'NORTH') = ?`);
      binds.push(params.regionId);
    }
    if (params.contractorId) {
      where.push(`(w.contractor_id = ? OR c.company_name = ?)`);
      binds.push(params.contractorId, params.contractorId);
    }
    if (params.zoneId) {
      where.push(`(w.assigned_zone_id = ? OR w.assigned_zone_name = ?)`);
      binds.push(params.zoneId, params.zoneId);
    }
    if (params.q) {
      const like = `%${params.q.trim()}%`;
      where.push(
        `(w.name LIKE ? OR w.worker_code LIKE ? OR w.trade LIKE ? OR c.company_name LIKE ?)`
      );
      binds.push(like, like, like, like);
    }

    const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const rowsRes = await this.db
      .prepare(
        `SELECT w.*, c.company_name AS contractor_name FROM workers w JOIN contractors c ON c.id = w.contractor_id ${whereClause} ORDER BY w.worker_code ASC`
      )
      .bind(...binds)
      .all<WorkerRow>();

    let enriched = await this.enrichWorkers(rowsRes.results ?? [], today);

    if (params.attendanceStatus) {
      const target = params.attendanceStatus.toUpperCase();
      if (target === 'ON_SITE' || target === 'CHECKED_OUT' || target === 'NOT_CHECKED_IN') {
        enriched = enriched.filter((w) => w.attendanceStatus === target);
      }
    }

    if (params.qualificationFilter) {
      const qf = params.qualificationFilter.toUpperCase();
      if (qf === 'NEEDS_ATTENTION' || qf === 'PENDING') {
        enriched = enriched.filter((w) => w.qualification.needsAttention);
      } else {
        enriched = enriched.filter((w) => w.qualification.status === (qf as QualificationStatusCode));
      }
    }

    const total = enriched.length;
    const start = (params.page - 1) * params.pageSize;
    const paged = enriched.slice(start, start + params.pageSize);

    return {
      total,
      page: params.page,
      pageSize: params.pageSize,
      totalPages: Math.max(1, Math.ceil(total / params.pageSize)),
      dateTaipei: today,
      workers: paged,
    };
  }

  async getWorkerDetail(workerId: string, todayTaipei?: string) {
    const today = todayTaipei || getTodayTaipeiDate();
    const row = await this.db
      .prepare(
        `SELECT w.*, c.company_name AS contractor_name FROM workers w JOIN contractors c ON c.id = w.contractor_id WHERE w.id = ? OR w.worker_code = ? OR w.qr_token = ? LIMIT 1`
      )
      .bind(workerId, workerId, workerId)
      .first<WorkerRow>();
    if (!row) return null;

    const [enrichedList, trainingsRes, certsRes, historyRes] = await Promise.all([
      this.enrichWorkers([row], today),
      this.db
        .prepare(`SELECT * FROM worker_training WHERE worker_id = ? ORDER BY completed_date DESC`)
        .bind(row.id)
        .all<TrainingRow>(),
      this.db
        .prepare(`SELECT * FROM worker_certificates WHERE worker_id = ? ORDER BY expiry_date ASC`)
        .bind(row.id)
        .all<CertificateRow>(),
      this.db
        .prepare(
          `SELECT * FROM attendance_records WHERE worker_id = ? ORDER BY check_in_at DESC LIMIT 20`
        )
        .bind(row.id)
        .all<AttendanceRow>(),
    ]);

    return {
      worker: { ...enrichedList[0], regionId: row.region_id || 'NORTH' },
      trainings: (trainingsRes.results ?? []).map((t) => ({
        id: t.id,
        courseName: t.course_name,
        courseType: t.course_type,
        hours: t.hours,
        completedDate: t.completed_date,
        expiresAt: t.expires_at,
        status: t.status,
      })),
      certificates: (certsRes.results ?? []).map((c) => ({
        id: c.id,
        certType: c.cert_type,
        certName: c.cert_name,
        issuedDate: c.issued_date,
        expiryDate: c.expiry_date,
        status: c.status,
      })),
      attendanceHistory: (historyRes.results ?? []).map((a) => ({
        id: a.id,
        zoneId: a.zone_id,
        zoneName: a.zone_name,
        checkInAt: a.check_in_at,
        checkInDateTaipei: a.check_in_date_taipei,
        checkOutAt: a.check_out_at,
        status: a.status,
        isCrossMidnight: a.status === 'ON_SITE' && a.check_in_date_taipei < today,
        operatedBy: a.operated_by,
        note: a.note,
      })),
    };
  }

  async getAttendanceSummary(regionId?: string, todayTaipei?: string) {
    const today = todayTaipei || getTodayTaipeiDate();
    const serverTimeTaipei = getNowTaipeiIso();
    const regFilter = regionId ? `AND COALESCE(region_id, 'NORTH') = ?` : '';
    const regBinds = regionId ? [regionId] : [];
    const workerRegWhere = regionId ? `WHERE COALESCE(w.region_id, 'NORTH') = ?` : '';

    const [todayDistinctRes, onSiteRes, crossMidnightRes, allWorkersRes] = await Promise.all([
      this.db
        .prepare(
          `SELECT COUNT(DISTINCT worker_id) AS cnt FROM attendance_records WHERE check_in_date_taipei = ? ${regFilter}`
        )
        .bind(today, ...regBinds)
        .first<{ cnt: number }>(),
      this.db
        .prepare(
          `SELECT COUNT(DISTINCT worker_id) AS cnt FROM attendance_records WHERE status = 'ON_SITE' AND check_out_at IS NULL ${regFilter}`
        )
        .bind(...regBinds)
        .first<{ cnt: number }>(),
      this.db
        .prepare(
          `SELECT COUNT(DISTINCT worker_id) AS cnt FROM attendance_records WHERE status = 'ON_SITE' AND check_out_at IS NULL AND check_in_date_taipei < ? ${regFilter}`
        )
        .bind(today, ...regBinds)
        .first<{ cnt: number }>(),
      this.db
        .prepare(
          `SELECT w.*, c.company_name AS contractor_name FROM workers w JOIN contractors c ON c.id = w.contractor_id ${workerRegWhere}`
        )
        .bind(...regBinds)
        .all<WorkerRow>(),
    ]);

    const enrichedAll = await this.enrichWorkers(allWorkersRes.results ?? [], today);
    const qualificationPendingCount = enrichedAll.filter((w) => w.qualification.needsAttention).length;

    return {
      regionId: regionId || 'NORTH',
      dateTaipei: today,
      serverTimeTaipei,
      timezone: 'Asia/Taipei',
      totalWorkers: enrichedAll.length,
      todayCheckedInCount: Number(todayDistinctRes?.cnt ?? 0),
      currentlyOnSiteCount: Number(onSiteRes?.cnt ?? 0),
      crossMidnightOnSiteCount: Number(crossMidnightRes?.cnt ?? 0),
      qualificationPendingCount,
      ruleVersion: DEFAULT_QUALIFICATION_RULES.ruleVersion,
      isDemo: true,
    };
  }

  async listAttendanceRecords(params: {
    page: number;
    pageSize: number;
    regionId?: string;
    dateFrom?: string;
    dateTo?: string;
    zoneId?: string;
    contractorId?: string;
    workerId?: string;
    status?: string;
  }) {
    const today = getTodayTaipeiDate();
    const where: string[] = [];
    const binds: unknown[] = [];

    if (params.regionId) {
      where.push(`COALESCE(a.region_id, 'NORTH') = ?`);
      binds.push(params.regionId);
    }
    if (params.dateFrom) {
      where.push(`a.check_in_date_taipei >= ?`);
      binds.push(params.dateFrom.slice(0, 10));
    }
    if (params.dateTo) {
      where.push(`a.check_in_date_taipei <= ?`);
      binds.push(params.dateTo.slice(0, 10));
    }
    if (params.zoneId) {
      where.push(`(a.zone_id = ? OR a.zone_name = ?)`);
      binds.push(params.zoneId, params.zoneId);
    }
    if (params.contractorId) {
      where.push(`(a.contractor_id = ? OR c.company_name = ?)`);
      binds.push(params.contractorId, params.contractorId);
    }
    if (params.workerId) {
      where.push(`(a.worker_id = ? OR w.worker_code = ?)`);
      binds.push(params.workerId, params.workerId);
    }
    if (params.status) {
      where.push(`a.status = ?`);
      binds.push(params.status.toUpperCase());
    }

    const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const countRow = await this.db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM attendance_records a JOIN workers w ON w.id = a.worker_id JOIN contractors c ON c.id = a.contractor_id ${whereClause}`
      )
      .bind(...binds)
      .first<{ cnt: number }>();
    const total = Number(countRow?.cnt ?? 0);

    const offset = (params.page - 1) * params.pageSize;
    const rowsRes = await this.db
      .prepare(
        `SELECT a.*, w.worker_code, w.name AS worker_name, c.company_name AS contractor_name
         FROM attendance_records a
         JOIN workers w ON w.id = a.worker_id
         JOIN contractors c ON c.id = a.contractor_id
         ${whereClause}
         ORDER BY a.check_in_at DESC
         LIMIT ? OFFSET ?`
      )
      .bind(...binds, params.pageSize, offset)
      .all<AttendanceRow>();

    return {
      total,
      page: params.page,
      pageSize: params.pageSize,
      totalPages: Math.max(1, Math.ceil(total / params.pageSize)),
      records: (rowsRes.results ?? []).map((a) => ({
        id: a.id,
        workerId: a.worker_id,
        workerCode: a.worker_code || '',
        workerName: a.worker_name || '',
        contractorId: a.contractor_id,
        contractorName: a.contractor_name || '',
        zoneId: a.zone_id,
        zoneName: a.zone_name,
        checkInAt: a.check_in_at,
        checkInDateTaipei: a.check_in_date_taipei,
        checkOutAt: a.check_out_at,
        status: a.status,
        isCrossMidnight: a.status === 'ON_SITE' && a.check_in_date_taipei < today,
        operatedBy: a.operated_by,
        note: a.note,
      })),
    };
  }

  async checkIn(input: {
    workerId: string;
    zoneId: string;
    note: string;
    idempotencyKey: string;
    operatedBy: string;
    enforceRegionId?: string;
  }): Promise<
    | { ok: true; status: 200 | 201; deduplicated: boolean; record: AttendanceRow }
    | { ok: false; status: 400 | 403 | 404 | 409; error: string }
  > {
    // 1. Idempotency check first (safe retry on timeout / double click)
    if (input.idempotencyKey) {
      const existingByKey = await this.db
        .prepare(`SELECT * FROM attendance_records WHERE idempotency_key = ? LIMIT 1`)
        .bind(input.idempotencyKey)
        .first<AttendanceRow>();
      if (existingByKey) {
        return { ok: true, status: 200, deduplicated: true, record: existingByKey };
      }
    }

    // 2. Validate worker exists
    const worker = await this.db
      .prepare(`SELECT * FROM workers WHERE id = ? OR worker_code = ? LIMIT 1`)
      .bind(input.workerId, input.workerId)
      .first<WorkerRow>();
    if (!worker) {
      return { ok: false, status: 404, error: '找不到指定人員資料，無法辦理進場。' };
    }
    const workerRegion = (worker.region_id || 'NORTH').toUpperCase();
    if (input.enforceRegionId && workerRegion !== input.enforceRegionId) {
      return {
        ok: false,
        status: 403,
        error: '存取遭拒：該人員不屬於目前登入之授權區域，不可跨區辦理進場。',
      };
    }

    // 3. Re-evaluate worker qualification on backend (Day 4: block insufficient / expired / pending / banned)
    const today = getTodayTaipeiDate();
    const { trainingsByWorker, certsByWorker } = await this.loadTrainingsAndCertsByWorkerIds([
      worker.id,
    ]);
    const qualification = evaluateWorkerQualification(
      worker,
      trainingsByWorker.get(worker.id) ?? [],
      certsByWorker.get(worker.id) ?? [],
      today
    );

    if (worker.is_entry_banned === 1) {
      return {
        ok: false,
        status: 403,
        error: `該人員目前處於「停止進場」狀態，系統已禁止辦理進場。${worker.ban_reason ? `（原因：${worker.ban_reason}）` : ''}`,
      };
    }

    if (!qualification.canDemoCheckIn) {
      const reasonText = qualification.reasons.join('；');
      return {
        ok: false,
        status: 403,
        error: `資格不足，禁止正常進場（狀態：${qualification.statusLabel}${reasonText ? `；原因：${reasonText}` : ''}）。`,
      };
    }

    // 4. Validate zone exists (region-aware)
    const regionZones = getZonesForRegion(workerRegion);
    const zone =
      regionZones.find((z) => z.id === input.zoneId || z.name === input.zoneId) ??
      ALL_VALID_ZONES.find((z) => z.id === input.zoneId || z.name === input.zoneId);
    if (!zone) {
      return { ok: false, status: 400, error: '無效的工區代碼，請選擇系統設定之工區。' };
    }

    // 5. Check active ON_SITE record
    const existingActive = await this.db
      .prepare(
        `SELECT * FROM attendance_records WHERE worker_id = ? AND status = 'ON_SITE' AND check_out_at IS NULL LIMIT 1`
      )
      .bind(worker.id)
      .first<AttendanceRow>();
    if (existingActive) {
      return {
        ok: false,
        status: 409,
        error: `該人員目前已在場內（進場時間 ${existingActive.check_in_at}，工區 ${existingActive.zone_name}），不可重複進場。`,
      };
    }

    // 6. Insert using server Asia/Taipei time; partial unique index protects against concurrent races
    const now = new Date();
    const checkInAt = getNowTaipeiIso(now);
    const checkInDateTaipei = getTodayTaipeiDate(now);
    const id = `ATT-${crypto.randomUUID().slice(0, 12)}`;

    try {
      await this.db
        .prepare(
          `INSERT INTO attendance_records (
            id, worker_id, contractor_id, zone_id, zone_name,
            check_in_at, check_in_date_taipei, check_out_at, status,
            idempotency_key, operated_by, note, is_demo, region_id
          ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 'ON_SITE', ?, ?, ?, 1, ?)`
        )
        .bind(
          id,
          worker.id,
          worker.contractor_id,
          zone.id,
          zone.name,
          checkInAt,
          checkInDateTaipei,
          input.idempotencyKey || null,
          input.operatedBy,
          input.note.slice(0, 300),
          workerRegion
        )
        .run();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.toUpperCase().includes('UNIQUE')) {
        if (input.idempotencyKey) {
          const raceKey = await this.db
            .prepare(`SELECT * FROM attendance_records WHERE idempotency_key = ? LIMIT 1`)
            .bind(input.idempotencyKey)
            .first<AttendanceRow>();
          if (raceKey) {
            return { ok: true, status: 200, deduplicated: true, record: raceKey };
          }
        }
        return {
          ok: false,
          status: 409,
          error: '偵測到重複或併發進場請求，該人員目前已在場內。',
        };
      }
      throw err;
    }

    const inserted = await this.db
      .prepare(`SELECT * FROM attendance_records WHERE id = ?`)
      .bind(id)
      .first<AttendanceRow>();
    return { ok: true, status: 201, deduplicated: false, record: inserted! };
  }

  async checkOut(input: {
    workerId?: string;
    attendanceId?: string;
    note: string;
    idempotencyKey: string;
    operatedBy: string;
    enforceRegionId?: string;
  }): Promise<
    | { ok: true; status: 200; deduplicated: boolean; record: AttendanceRow }
    | { ok: false; status: 400 | 403 | 404 | 409; error: string }
  > {
    // 1. Idempotency check first
    if (input.idempotencyKey) {
      const existingByKey = await this.db
        .prepare(`SELECT * FROM attendance_records WHERE checkout_idempotency_key = ? LIMIT 1`)
        .bind(input.idempotencyKey)
        .first<AttendanceRow>();
      if (existingByKey) {
        return { ok: true, status: 200, deduplicated: true, record: existingByKey };
      }
    }

    if (!input.workerId && !input.attendanceId) {
      return { ok: false, status: 400, error: '請提供人員編號或進場紀錄編號以辦理離場。' };
    }

    let active: AttendanceRow | null = null;
    if (input.attendanceId) {
      active = await this.db
        .prepare(`SELECT * FROM attendance_records WHERE id = ? LIMIT 1`)
        .bind(input.attendanceId)
        .first<AttendanceRow>();
      if (!active) {
        return { ok: false, status: 404, error: '找不到指定的進場紀錄。' };
      }
      if (
        input.enforceRegionId &&
        (active.region_id || 'NORTH').toUpperCase() !== input.enforceRegionId
      ) {
        return {
          ok: false,
          status: 403,
          error: '存取遭拒：該進場紀錄不屬於目前登入之授權區域，不可跨區辦理離場。',
        };
      }
      if (active.status === 'CHECKED_OUT' || active.check_out_at !== null) {
        return {
          ok: false,
          status: 409,
          error: `該筆進場紀錄已於 ${active.check_out_at} 完成離場，不可重複離場。`,
        };
      }
    } else if (input.workerId) {
      const worker = await this.db
        .prepare(`SELECT id, region_id FROM workers WHERE id = ? OR worker_code = ? LIMIT 1`)
        .bind(input.workerId, input.workerId)
        .first<{ id: string; region_id?: string }>();
      if (!worker) {
        return { ok: false, status: 404, error: '找不到指定人員資料。' };
      }
      if (
        input.enforceRegionId &&
        (worker.region_id || 'NORTH').toUpperCase() !== input.enforceRegionId
      ) {
        return {
          ok: false,
          status: 403,
          error: '存取遭拒：該人員不屬於目前登入之授權區域，不可跨區辦理離場。',
        };
      }
      active = await this.db
        .prepare(
          `SELECT * FROM attendance_records WHERE worker_id = ? AND status = 'ON_SITE' AND check_out_at IS NULL LIMIT 1`
        )
        .bind(worker.id)
        .first<AttendanceRow>();
      if (!active) {
        return {
          ok: false,
          status: 409,
          error: '該人員目前無有效在場紀錄（可能已離場或尚未進場），無法重複辦理離場。',
        };
      }
    }

    const checkOutAt = getNowTaipeiIso(new Date());
    const mergedNote = input.note.trim()
      ? `${active!.note ? `${active!.note} | ` : ''}離場備註：${input.note.trim().slice(0, 200)}`
      : active!.note;

    const res = await this.db
      .prepare(
        `UPDATE attendance_records
         SET status = 'CHECKED_OUT',
             check_out_at = ?,
             checkout_idempotency_key = ?,
             note = ?,
             updated_at = datetime('now')
         WHERE id = ? AND status = 'ON_SITE' AND check_out_at IS NULL`
      )
      .bind(checkOutAt, input.idempotencyKey || null, mergedNote, active!.id)
      .run();

    if ((res.meta?.changes ?? 0) === 0) {
      return {
        ok: false,
        status: 409,
        error: '偵測到併發或重複離場請求，該紀錄已完成離場。',
      };
    }

    const updated = await this.db
      .prepare(`SELECT * FROM attendance_records WHERE id = ?`)
      .bind(active!.id)
      .first<AttendanceRow>();
    return { ok: true, status: 200, deduplicated: false, record: updated! };
  }

  /**
   * Day 4: Resolves a scanned SafeSite QR payload (`SAFESITE:v1:DEMO:<opaque_id>`)
   * or an explicit manual worker code lookup.
   * Strictly rejects external URLs and returns fresh D1 qualification & attendance state.
   */
  async resolveQrCode(input: { qrPayload?: string; manualCode?: string }): Promise<
    | {
        ok: true;
        queriedAtTaipei: string;
        source: 'QR_SCAN' | 'MANUAL_CODE';
        detail: NonNullable<Awaited<ReturnType<D1ContractorWorkerRepository['getWorkerDetail']>>>;
      }
    | { ok: false; status: 400 | 404; code: string; error: string }
  > {
    const queriedAtTaipei = getNowTaipeiIso();
    const qrRaw = (input.qrPayload || '').trim();
    const manualRaw = (input.manualCode || '').trim();

    if (qrRaw) {
      const parsed = parseSafeSiteQrPayload(qrRaw);
      if (!parsed.ok) {
        return {
          ok: false,
          status: 400,
          code: parsed.code,
          error: parsed.error,
        };
      }

      const detail = await this.getWorkerDetail(parsed.opaqueWorkerId);
      if (!detail) {
        return {
          ok: false,
          status: 404,
          code: 'WORKER_NOT_FOUND',
          error: `找不到對應的示範人員識別碼（${parsed.opaqueWorkerId}），請確認 QR Code 是否正確。`,
        };
      }

      return {
        ok: true,
        queriedAtTaipei,
        source: 'QR_SCAN',
        detail,
      };
    }

    if (manualRaw) {
      const lower = manualRaw.toLowerCase();
      if (lower.includes('://') || lower.startsWith('www.')) {
        return {
          ok: false,
          status: 400,
          code: 'EXTERNAL_URL_BLOCKED',
          error: '手動查詢欄位僅接受人員編號或 SafeSite 識別碼，不可輸入外部網址。',
        };
      }

      // Allow pasting full SAFESITE:v1:DEMO:... string into manual input too
      let lookupKey = manualRaw;
      if (manualRaw.toUpperCase().startsWith('SAFESITE:')) {
        const parsed = parseSafeSiteQrPayload(manualRaw);
        if (!parsed.ok) {
          return {
            ok: false,
            status: 400,
            code: parsed.code,
            error: parsed.error,
          };
        }
        lookupKey = parsed.opaqueWorkerId;
      }

      const detail = await this.getWorkerDetail(lookupKey);
      if (!detail) {
        return {
          ok: false,
          status: 404,
          code: 'WORKER_NOT_FOUND',
          error: `查無人員編號或識別碼「${manualRaw}」，請核對後重新輸入（例如 DEMO-W-075）。`,
        };
      }

      return {
        ok: true,
        queriedAtTaipei,
        source: 'MANUAL_CODE',
        detail,
      };
    }

    return {
      ok: false,
      status: 400,
      code: 'EMPTY',
      error: '請提供 QR Code 內容或人員編號進行查詢。',
    };
  }

  /**
   * Day 4: Curated 12 Demo QR Codes covering all 6 required test scenarios:
   * - Normal qualified (not checked in / on-site / cross-midnight / checked out)
   * - Expired certificate
   * - Insufficient training/doc data
   * - Pending confirmation
   * - Entry banned
   */
  async listDemoQrSamples(regionId?: string) {
    const reg = (regionId || 'NORTH').toUpperCase();
    const curatedByRegion: Record<
      string,
      ReadonlyArray<{ workerId: string; scenarioTag: string; scenarioNote: string }>
    > = {
      NORTH: [
        { workerId: 'WRK-DEMO-075', scenarioTag: '正常資格・未進場', scenarioNote: '綠燈：可測試人工確認進場流程' },
        { workerId: 'WRK-DEMO-076', scenarioTag: '正常資格・未進場', scenarioNote: '綠燈：可測試人工確認進場與防重複進場' },
        { workerId: 'WRK-DEMO-034', scenarioTag: '正常資格・已進場', scenarioNote: '綠燈在場：可測試重複進場阻擋與辦理離場' },
        { workerId: 'WRK-DEMO-035', scenarioTag: '正常資格・已進場', scenarioNote: '綠燈在場：可測試離場同步更新 Web' },
        { workerId: 'WRK-DEMO-030', scenarioTag: '正常資格・跨夜在場', scenarioNote: '綠燈跨午夜仍在場：驗證跨日不消失' },
        { workerId: 'WRK-DEMO-058', scenarioTag: '正常資格・已離場', scenarioNote: '綠燈今日已離場：可檢視歷史與再次進場' },
        { workerId: 'WRK-DEMO-059', scenarioTag: '正常資格・已離場', scenarioNote: '綠燈今日已離場：可測試 Web/APP 同步' },
        { workerId: 'WRK-DEMO-006', scenarioTag: '證照已過期', scenarioNote: '紅燈：資格不足，後端禁止正常進場' },
        { workerId: 'WRK-DEMO-007', scenarioTag: '證照已過期', scenarioNote: '紅燈：顯示過期證照名稱與效期' },
        { workerId: 'WRK-DEMO-014', scenarioTag: '教育訓練資料不足', scenarioNote: '灰燈：缺基本訓練／文件，禁止正常進場' },
        { workerId: 'WRK-DEMO-021', scenarioTag: '資格待確認', scenarioNote: '橘燈：證照即將到期或待複核，禁止正常進場' },
        { workerId: 'WRK-DEMO-001', scenarioTag: '停止進場', scenarioNote: '紅燈停權：顯示停止進場原因並禁止進場' },
      ],
      CENTRAL: [
        { workerId: 'WRK-C-003', scenarioTag: '正常資格・未進場', scenarioNote: '中區綠燈：可測試進場流程' },
        { workerId: 'WRK-C-001', scenarioTag: '正常資格・已進場', scenarioNote: '中區綠燈在場：可測試離場流程' },
        { workerId: 'WRK-C-002', scenarioTag: '正常資格・跨夜在場', scenarioNote: '中區跨午夜在場人員' },
        { workerId: 'WRK-C-006', scenarioTag: '正常資格・已離場', scenarioNote: '中區今日已離場人員' },
        { workerId: 'WRK-C-004', scenarioTag: '證照已過期', scenarioNote: '中區紅燈：禁止正常進場' },
        { workerId: 'WRK-C-010', scenarioTag: '教育訓練資料不足', scenarioNote: '中區灰燈：資料不足' },
        { workerId: 'WRK-C-011', scenarioTag: '資格待確認', scenarioNote: '中區橘燈：證照即將到期' },
        { workerId: 'WRK-C-012', scenarioTag: '停止進場', scenarioNote: '中區紅燈停權：禁止進場' },
      ],
      SOUTH: [
        { workerId: 'WRK-S-003', scenarioTag: '正常資格・未進場', scenarioNote: '南區綠燈：可測試進場流程' },
        { workerId: 'WRK-S-001', scenarioTag: '正常資格・已進場', scenarioNote: '南區綠燈在場：可測試離場流程' },
        { workerId: 'WRK-S-005', scenarioTag: '正常資格・跨夜在場', scenarioNote: '南區跨午夜在場人員' },
        { workerId: 'WRK-S-006', scenarioTag: '正常資格・已離場', scenarioNote: '南區今日已離場人員' },
        { workerId: 'WRK-S-007', scenarioTag: '證照已過期', scenarioNote: '南區紅燈：禁止正常進場' },
        { workerId: 'WRK-S-008', scenarioTag: '教育訓練資料不足', scenarioNote: '南區灰燈：資料不足' },
        { workerId: 'WRK-S-011', scenarioTag: '資格待確認', scenarioNote: '南區橘燈：證照即將到期' },
        { workerId: 'WRK-S-012', scenarioTag: '停止進場', scenarioNote: '南區紅燈停權：禁止進場' },
      ],
    };
    const curated = curatedByRegion[reg] ?? curatedByRegion.NORTH;

    const today = getTodayTaipeiDate();
    const ids = curated.map((c) => c.workerId);
    const ph = ids.map(() => '?').join(', ');
    const rowsRes = await this.db
      .prepare(
        `SELECT w.*, c.company_name AS contractor_name FROM workers w JOIN contractors c ON c.id = w.contractor_id WHERE w.id IN (${ph})`
      )
      .bind(...ids)
      .all<WorkerRow>();

    const enriched = await this.enrichWorkers(rowsRes.results ?? [], today);
    const byId = new Map(enriched.map((w) => [w.id, w]));

    return curated
      .map((item) => {
        const w = byId.get(item.workerId);
        if (!w) return null;
        return {
          scenarioTag: item.scenarioTag,
          scenarioNote: item.scenarioNote,
          worker: w,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }
}

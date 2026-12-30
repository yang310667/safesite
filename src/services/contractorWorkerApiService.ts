/**
 * SafeSite Web — Shared Day 3 Contractors, Workers, Qualifications & Attendance API Client
 * Uses the exact same Cloudflare Worker + D1 API and record IDs as SafeSite Mobile.
 * Public Web reads Demo D1 records only; protected Demo check-in/check-out writes require
 * a runtime Bearer token (never hardcoded in source).
 */

import { storageRepository } from '@/repositories/storageRepository';
import { getPhotoApiBaseUrl } from './photoApiService';

export interface LiveZoneOption {
  id: string;
  name: string;
}

export type LiveQualificationStatus =
  | 'MEETS_DEMO_CRITERIA'
  | 'PENDING_CONFIRMATION'
  | 'INSUFFICIENT_DATA'
  | 'CERT_EXPIRED'
  | 'ENTRY_BANNED';

export interface LiveQualificationEvaluation {
  status: LiveQualificationStatus;
  label: string;
  statusLabel?: string;
  badgeColor?: 'GREEN' | 'ORANGE' | 'RED' | 'GRAY';
  canDemoCheckIn?: boolean;
  needsAttention: boolean;
  reasons: string[];
  ruleVersion: string;
  disclaimer: string;
}

export interface LiveContractorItem {
  id: string;
  code: string;
  companyName: string;
  engineeringCategory: string;
  scopeOfWork: string;
  primaryZoneId: string;
  primaryZoneName: string;
  contactPerson: string;
  contactOfficeExt: string;
  safetyOfficerName: string;
  contractPeriod: string;
  safetyStatus: 'NORMAL' | 'CAUTION' | 'ALERT';
  pendingDefectCount: number;
  closedDefectCount: number;
  totalWorkersCount: number;
  todayAttendanceCount: number;
  currentlyOnSiteCount: number;
  isDemo: boolean;
}

export interface LiveWorkerItem {
  id: string;
  workerCode: string;
  qrOpaqueId?: string;
  qrPayload?: string;
  name: string;
  contractorId: string;
  contractorName: string;
  trade: string;
  assignedZoneId: string;
  assignedZoneName: string;
  zoneAuthorized?: boolean;
  zoneAuthorizationLabel?: string;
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
  qualification: LiveQualificationEvaluation;
  trainingsCount: number;
  certificatesCount: number;
}

export interface LiveDemoQrSample {
  scenarioTag: string;
  scenarioNote: string;
  worker: LiveWorkerItem;
}

export interface LiveAttendanceSummary {
  dateTaipei: string;
  serverTimeTaipei: string;
  timezone: string;
  totalWorkers: number;
  todayCheckedInCount: number;
  currentlyOnSiteCount: number;
  crossMidnightOnSiteCount: number;
  qualificationPendingCount: number;
  ruleVersion: string;
  isDemo: boolean;
}

export interface LiveAttendanceRecord {
  id: string;
  workerId: string;
  workerCode: string;
  workerName: string;
  contractorId: string;
  contractorName: string;
  zoneId: string;
  zoneName: string;
  checkInAt: string;
  checkInDateTaipei: string;
  checkOutAt: string | null;
  status: 'ON_SITE' | 'CHECKED_OUT';
  isCrossMidnight: boolean;
  operatedBy: string;
  note: string;
}

export interface LiveContractorDetail extends LiveContractorItem {
  assignments: Array<{
    id: string;
    projectId: string;
    projectName: string;
    zoneId: string;
    zoneName: string;
    workScope: string;
    status: string;
  }>;
  qualificationSummary: {
    totalWorkers: number;
    meetsDemoCriteria: number;
    pendingOrInsufficient: number;
    certExpired: number;
    entryBanned: number;
    ruleVersion: string;
  };
  defects: Array<{
    code: string;
    title: string;
    severity: string;
    status: string;
    dueDate: string;
  }>;
  relatedPhotos: Array<{
    id: string;
    photoCode: string;
    title: string;
    category: string;
    zoneName: string;
    capturedAt: string;
    isDemo: boolean;
  }>;
  workers: LiveWorkerItem[];
}

export interface LiveWorkerDetailResponse {
  worker: LiveWorkerItem;
  trainings: Array<{
    id: string;
    courseName: string;
    courseType: string;
    hours: number;
    completedDate: string;
    expiresAt: string | null;
    status: string;
  }>;
  certificates: Array<{
    id: string;
    certType: string;
    certName: string;
    issuedDate: string;
    expiryDate: string | null;
    status: string;
  }>;
  attendanceHistory: Array<{
    id: string;
    zoneId: string;
    zoneName: string;
    checkInAt: string;
    checkInDateTaipei: string;
    checkOutAt: string | null;
    status: 'ON_SITE' | 'CHECKED_OUT';
    isCrossMidnight: boolean;
    operatedBy: string;
    note: string;
  }>;
}

export const QUALIFICATION_STATUS_META: Record<
  LiveQualificationStatus,
  { label: string; color: string; bgHex: string; textHex: string }
> = {
  MEETS_DEMO_CRITERIA: {
    label: '符合目前示範檢核條件',
    color: 'positive',
    bgHex: '#DCFCE7',
    textHex: '#166534',
  },
  PENDING_CONFIRMATION: {
    label: '資格待確認',
    color: 'warning',
    bgHex: '#FEF3C7',
    textHex: '#92400E',
  },
  INSUFFICIENT_DATA: {
    label: '資料不足',
    color: 'orange-8',
    bgHex: '#FFEDD5',
    textHex: '#9A3412',
  },
  CERT_EXPIRED: {
    label: '證照已過期',
    color: 'negative',
    bgHex: '#FEE2E2',
    textHex: '#991B1B',
  },
  ENTRY_BANNED: {
    label: '停止進場',
    color: 'negative',
    bgHex: '#991B1B',
    textHex: '#FFFFFF',
  },
};

export function formatTaipeiDisplay(iso: string | null | undefined): string {
  if (!iso) return '—';
  // Server returns Asia/Taipei ISO strings (e.g. 2026-12-29T08:15:00+08:00)
  const clean = iso.replace('T', ' ').replace(/\+08:00$/, '').replace(/Z$/, '');
  return clean.slice(0, 16);
}

async function fetchJson<T>(path: string, init?: RequestInit): Promise<T> {
  const authSession = storageRepository.readAuthSession();
  const mergedHeaders = new Headers(init?.headers || {});
  if (!mergedHeaders.has('Authorization') && authSession?.token) {
    mergedHeaders.set('Authorization', `Bearer ${authSession.token}`);
  }
  let finalPath = path;
  if (authSession?.activeRegion?.id && !path.includes('regionId=')) {
    const sep = path.includes('?') ? '&' : '?';
    finalPath = `${path}${sep}regionId=${encodeURIComponent(authSession.activeRegion.id)}`;
  }
  const res = await fetch(`${getPhotoApiBaseUrl()}${finalPath}`, {
    ...init,
    headers: mergedHeaders,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data as T;
}

export const contractorWorkerApiService = {
  async listContractors(params: {
    page?: number;
    pageSize?: number;
    zoneId?: string;
    q?: string;
  } = {}): Promise<{
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
    dateTaipei: string;
    zones: LiveZoneOption[];
    contractors: LiveContractorItem[];
  }> {
    const qs = new URLSearchParams();
    if (params.page) qs.set('page', String(params.page));
    if (params.pageSize) qs.set('pageSize', String(params.pageSize));
    if (params.zoneId && params.zoneId !== 'ALL') qs.set('zoneId', params.zoneId);
    if (params.q?.trim()) qs.set('q', params.q.trim());
    return fetchJson(`/api/contractors?${qs.toString()}`);
  },

  async getContractorDetail(id: string): Promise<{ contractor: LiveContractorDetail }> {
    return fetchJson(`/api/contractors/${encodeURIComponent(id)}`);
  },

  async listWorkers(params: {
    page?: number;
    pageSize?: number;
    contractorId?: string;
    zoneId?: string;
    q?: string;
    attendanceStatus?: string;
    qualificationStatus?: string;
  } = {}): Promise<{
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
    dateTaipei: string;
    zones: LiveZoneOption[];
    workers: LiveWorkerItem[];
  }> {
    const qs = new URLSearchParams();
    if (params.page) qs.set('page', String(params.page));
    if (params.pageSize) qs.set('pageSize', String(params.pageSize));
    if (params.contractorId && params.contractorId !== 'ALL') qs.set('contractorId', params.contractorId);
    if (params.zoneId && params.zoneId !== 'ALL') qs.set('zoneId', params.zoneId);
    if (params.q?.trim()) qs.set('q', params.q.trim());
    if (params.attendanceStatus && params.attendanceStatus !== 'ALL') {
      qs.set('attendanceStatus', params.attendanceStatus);
    }
    if (params.qualificationStatus && params.qualificationStatus !== 'ALL') {
      qs.set('qualificationStatus', params.qualificationStatus);
    }
    return fetchJson(`/api/workers?${qs.toString()}`);
  },

  async getWorkerDetail(id: string): Promise<LiveWorkerDetailResponse> {
    return fetchJson(`/api/workers/${encodeURIComponent(id)}`);
  },

  async listDemoQrSamples(): Promise<{
    total: number;
    formatVersion: string;
    samples: LiveDemoQrSample[];
  }> {
    return fetchJson('/api/workers/demo-qr-samples');
  },

  async getAttendanceSummary(): Promise<{
    summary: LiveAttendanceSummary;
    zones: LiveZoneOption[];
  }> {
    return fetchJson('/api/attendance/summary');
  },

  async listAttendance(params: {
    page?: number;
    pageSize?: number;
    zoneId?: string;
    contractorId?: string;
    workerId?: string;
    status?: string;
  } = {}): Promise<{
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
    records: LiveAttendanceRecord[];
  }> {
    const qs = new URLSearchParams();
    if (params.page) qs.set('page', String(params.page));
    if (params.pageSize) qs.set('pageSize', String(params.pageSize));
    if (params.zoneId && params.zoneId !== 'ALL') qs.set('zoneId', params.zoneId);
    if (params.contractorId && params.contractorId !== 'ALL') qs.set('contractorId', params.contractorId);
    if (params.workerId) qs.set('workerId', params.workerId);
    if (params.status && params.status !== 'ALL') qs.set('status', params.status);
    return fetchJson(`/api/attendance?${qs.toString()}`);
  },
};

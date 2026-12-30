/**
 * SafeSite Web — Photo Records & Before/After Comparisons API Client
 * Shares the exact same Cloudflare Worker API and data IDs as SafeSite Mobile.
 * Public Web displays ONLY Demo data (`public_demo`); viewing private test uploads
 * requires an authorized session token provided at runtime (never hardcoded).
 */

import { storageRepository } from '@/repositories/storageRepository';

export interface WebPhotoAsset {
  id: string;
  recordId: string;
  assetRole: 'original' | 'annotated';
  parentAssetId: string | null;
  objectKey: string;
  mimeType: string;
  fileSize: number;
  width: number | null;
  height: number | null;
  contentHash: string;
  uploadedAt: string;
  uploadStatus: string;
  assetUrl: string;
}

export interface WebPhotoRecord {
  id: string;
  photoCode: string;
  projectId: string;
  zoneId: string;
  zoneName: string;
  contractorId: string | null;
  contractorName: string;
  title: string;
  category: string;
  description: string;
  workType: string;
  relatedCaseId: string | null;
  createdBy: string;
  capturedAt: string;
  capturedTimeSource: string;
  createdAt: string;
  updatedAt: string;
  isDemo: boolean;
  visibility: 'public_demo' | 'private_test';
  assets: WebPhotoAsset[];
}

export interface WebPhotoComparison {
  id: string;
  beforeRecordId: string;
  afterRecordId: string;
  relatedCaseId: string | null;
  description: string;
  createdBy: string;
  createdAt: string;
  isDemo: boolean;
  visibility: 'public_demo' | 'private_test';
  beforeRecord: WebPhotoRecord | null;
  afterRecord: WebPhotoRecord | null;
}

export interface ListPhotosParams {
  page?: number;
  pageSize?: number;
  dateFrom?: string;
  dateTo?: string;
  zoneId?: string;
  contractorId?: string;
  category?: string;
  relatedCaseId?: string;
  q?: string;
  authToken?: string;
  userId?: string;
}

export function getPhotoApiBaseUrl(): string {
  const configured = (import.meta.env.VITE_REGULATION_API_URL as string | undefined)?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  if (
    typeof window !== 'undefined' &&
    ['localhost', '127.0.0.1'].includes(window.location.hostname)
  ) {
    return 'http://127.0.0.1:8787';
  }
  return 'https://safesite-regulation-worker.yanglo100379.workers.dev';
}

function buildAuthHeaders(authToken?: string, userId?: string): Record<string, string> {
  const headers: Record<string, string> = {};
  const session = storageRepository.readAuthSession();
  const effectiveToken = authToken?.trim() || session?.token?.trim() || '';
  if (effectiveToken) {
    headers.Authorization = `Bearer ${effectiveToken}`;
  }
  if (userId?.trim()) {
    headers['X-SafeSite-User'] = userId.trim();
  } else if (session?.user?.username) {
    headers['X-SafeSite-User'] = session.user.username;
  }
  return headers;
}

export const DEMO_FALLBACK_IMAGE_MAP: Record<string, string> = {
  'demo-photo-001': 'demo-photos/demo_01.png',
  'demo-photo-002': 'demo-photos/demo_02.png',
  'demo-photo-003': 'demo-photos/demo_03.png',
  'demo-photo-004': 'demo-photos/demo_04.png',
  'demo-photo-005': 'demo-photos/demo_05.png',
  'demo-photo-006': 'demo-photos/demo_06.png',
  'demo-photo-007': 'demo-photos/demo_07.png',
  'demo-photo-008': 'demo-photos/demo_08.png',
  'demo-photo-009': 'demo-photos/demo_09.png',
  'demo-photo-010': 'demo-photos/demo_10.png',
  'demo-photo-011': 'demo-photos/demo_11.png',
  'demo-photo-012': 'demo-photos/demo_12.png',
  'demo-photo-c01': 'demo-photos/demo_07.png',
  'demo-photo-c02': 'demo-photos/demo_02.png',
  'demo-photo-c03': 'demo-photos/demo_04.png',
  'demo-photo-c04': 'demo-photos/demo_05.png',
  'demo-photo-s01': 'demo-photos/demo_10.png',
  'demo-photo-s02': 'demo-photos/demo_02.png',
  'demo-photo-s03': 'demo-photos/demo_01.png',
  'demo-photo-s04': 'demo-photos/demo_09.png',
};

export function resolveDemoFallbackUrl(recordId: string): string {
  const rel = DEMO_FALLBACK_IMAGE_MAP[recordId] || 'demo-photos/demo_01.png';
  const base = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');
  return `${base}${rel}`;
}

export const photoApiService = {
  async listPhotos(params: ListPhotosParams = {}): Promise<{
    authorizedView: boolean;
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
    records: WebPhotoRecord[];
  }> {
    const qs = new URLSearchParams();
    const session = storageRepository.readAuthSession();
    if (session?.activeRegion?.id) qs.set('regionId', session.activeRegion.id);
    if (params.page) qs.set('page', String(params.page));
    if (params.pageSize) qs.set('pageSize', String(params.pageSize));
    if (params.dateFrom) qs.set('dateFrom', params.dateFrom);
    if (params.dateTo) qs.set('dateTo', params.dateTo);
    if (params.zoneId) qs.set('zoneId', params.zoneId);
    if (params.contractorId) qs.set('contractorId', params.contractorId);
    if (params.category) qs.set('category', params.category);
    if (params.relatedCaseId) qs.set('relatedCaseId', params.relatedCaseId);
    if (params.q) qs.set('q', params.q);

    const res = await fetch(`${getPhotoApiBaseUrl()}/api/photos?${qs.toString()}`, {
      headers: buildAuthHeaders(params.authToken, params.userId),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    return data;
  },

  async listComparisons(params: {
    relatedCaseId?: string;
    authToken?: string;
    userId?: string;
  } = {}): Promise<{
    authorizedView: boolean;
    total: number;
    comparisons: WebPhotoComparison[];
    complianceNotice: string;
  }> {
    const qs = new URLSearchParams();
    const session = storageRepository.readAuthSession();
    if (session?.activeRegion?.id) qs.set('regionId', session.activeRegion.id);
    if (params.relatedCaseId) qs.set('relatedCaseId', params.relatedCaseId);

    const res = await fetch(`${getPhotoApiBaseUrl()}/api/photos/comparisons?${qs.toString()}`, {
      headers: buildAuthHeaders(params.authToken, params.userId),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    return data;
  },

  /**
   * Fetches an authenticated R2 photo asset via Worker Gateway and returns an Object URL.
   * Caller should revoke unused Object URLs when unmounting.
   */
  async fetchAuthorizedAssetObjectUrl(
    assetUrl: string,
    authToken?: string,
    userId?: string
  ): Promise<string> {
    const fullUrl = assetUrl.startsWith('http')
      ? assetUrl
      : `${getPhotoApiBaseUrl()}${assetUrl}`;
    const res = await fetch(fullUrl, {
      headers: buildAuthHeaders(authToken, userId),
    });
    if (!res.ok) {
      throw new Error(`無法載入照片影像 (HTTP ${res.status})`);
    }
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  },
};

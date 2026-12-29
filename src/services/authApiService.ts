import type {
  AuthUserProfile,
  PersistedAuthSession,
  RegionCode,
  RegionInfo,
  SystemRoleCode,
} from '@/types/auth';
import { getRegulationApiBaseUrl } from './regulationApiService';

function getApiBase(): string {
  return getRegulationApiBaseUrl() || 'http://127.0.0.1:8787';
}

async function requestAuthJson<T>(
  path: string,
  options?: { method?: string; token?: string; body?: unknown }
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (options?.token) {
      headers.Authorization = `Bearer ${options.token}`;
    }
    const resp = await fetch(`${getApiBase()}${path}`, {
      method: options?.method ?? 'GET',
      signal: controller.signal,
      headers,
      body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    const data = (await resp.json()) as T & { ok?: boolean; error?: string };
    if (!resp.ok) {
      throw new Error(data.error || `HTTP ${resp.status}`);
    }
    return data;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('驗證服務連線逾時，請稍後再試。');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export interface CreateUserInput {
  username: string;
  password: string;
  displayName: string;
  companyName: string;
  contractorId?: string | null;
  roleCode: SystemRoleCode;
  primaryRegionId: RegionCode;
  assignedRegionIds?: RegionCode[];
  primarySiteName?: string;
}

export interface UpdateUserInput {
  displayName?: string;
  companyName?: string;
  contractorId?: string | null;
  roleCode?: SystemRoleCode;
  primaryRegionId?: RegionCode;
  assignedRegionIds?: RegionCode[];
  primarySiteName?: string;
  status?: 'ACTIVE' | 'DISABLED';
}

export const authApiService = {
  async listRegions(): Promise<RegionInfo[]> {
    const res = await requestAuthJson<{ regions: RegionInfo[] }>('/api/regions');
    return res.regions ?? [];
  },

  async login(payload: {
    username: string;
    password: string;
    regionId?: RegionCode;
  }): Promise<PersistedAuthSession> {
    const res = await requestAuthJson<PersistedAuthSession & { ok: boolean }>('/api/auth/login', {
      method: 'POST',
      body: payload,
    });
    return {
      token: res.token,
      expiresAt: res.expiresAt,
      user: res.user,
      authorizedRegions: res.authorizedRegions,
      activeRegion: res.activeRegion,
      permissions: res.permissions,
    };
  },

  async getMe(token: string): Promise<Omit<PersistedAuthSession, 'token'>> {
    const res = await requestAuthJson<Omit<PersistedAuthSession, 'token'> & { ok: boolean }>(
      '/api/auth/me',
      { token }
    );
    return {
      expiresAt: res.expiresAt,
      user: res.user,
      authorizedRegions: res.authorizedRegions,
      activeRegion: res.activeRegion,
      permissions: res.permissions,
    };
  },

  async logout(token: string): Promise<void> {
    try {
      await requestAuthJson('/api/auth/logout', { method: 'POST', token });
    } catch {
      // Best-effort revocation; local session is always cleared
    }
  },

  async changePassword(
    token: string,
    payload: { currentPassword: string; newPassword: string }
  ): Promise<void> {
    await requestAuthJson('/api/auth/change-password', {
      method: 'POST',
      token,
      body: payload,
    });
  },

  async listUsers(
    token: string,
    params?: { regionId?: string; roleCode?: string; status?: string; q?: string }
  ): Promise<{ users: AuthUserProfile[]; total: number }> {
    const qs = new URLSearchParams();
    if (params?.regionId && params.regionId !== 'ALL') qs.set('regionId', params.regionId);
    if (params?.roleCode && params.roleCode !== 'ALL') qs.set('roleCode', params.roleCode);
    if (params?.status && params.status !== 'ALL') qs.set('status', params.status);
    if (params?.q?.trim()) qs.set('q', params.q.trim());
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return requestAuthJson(`/api/users${suffix}`, { token });
  },

  async createUser(token: string, payload: CreateUserInput): Promise<AuthUserProfile> {
    const res = await requestAuthJson<{ user: AuthUserProfile }>('/api/users', {
      method: 'POST',
      token,
      body: payload,
    });
    return res.user;
  },

  async updateUser(
    token: string,
    userId: string,
    payload: UpdateUserInput
  ): Promise<AuthUserProfile> {
    const res = await requestAuthJson<{ user: AuthUserProfile }>(
      `/api/users/${encodeURIComponent(userId)}`,
      {
        method: 'PATCH',
        token,
        body: payload,
      }
    );
    return res.user;
  },

  async resetUserPassword(token: string, userId: string, newPassword: string): Promise<void> {
    await requestAuthJson(`/api/users/${encodeURIComponent(userId)}/reset-password`, {
      method: 'POST',
      token,
      body: { newPassword },
    });
  },
};

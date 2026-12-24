/**
 * SafeSite Frontend Client for Cloudflare Worker Regulation API
 * Strictly uses public Worker base URL from VITE_REGULATION_API_URL.
 * NEVER stores or transmits any LLM API keys in frontend code.
 */

export type EffectiveStatus =
  | 'EFFECTIVE'
  | 'NOT_YET_EFFECTIVE'
  | 'ABOLISHED'
  | 'PENDING_CONFIRMATION';

export interface KeyRequirementCard {
  id: string;
  requirementItem: string;
  workType: string;
  equipmentType: string;
  operator: string;
  operatorLabel: string;
  numericValue: number | null;
  numericValueMax: number | null;
  unit: string;
  formattedValue: string;
  applicableConditions: string;
  exceptions: string;
  regulationName: string;
  pcode: string;
  articleNo: string;
  paragraphRef: string;
  verbatimExcerpt: string;
  officialUrl: string;
  reviewStatus: string;
  sourceType: string;
}

export interface RegulationCitation {
  articleId: string;
  pcode: string;
  regulationName: string;
  chapter: string;
  articleNo: string;
  fullText: string;
  officialUrl: string;
  modifiedDate: string | null;
  effectiveDate: string | null;
  effectiveStatus: EffectiveStatus;
  sourceType: string;
}

export interface ClarificationOption {
  label: string;
  suggestedQuery: string;
  topic: string;
}

export type HighlightType =
  | 'keyword'
  | 'numeric'
  | 'obligation'
  | 'prohibition'
  | 'condition'
  | 'exception';

export interface RegulationHighlight {
  articleId: string;
  text: string;
  type: HighlightType;
  reason: string;
  startOffset: number;
  endOffset: number;
}

export interface RegulationQueryResponse {
  queryLogId: string | null;
  status: 'answered' | 'clarification_required' | 'insufficient_evidence' | 'error';
  answer: string;
  answerMode: 'LLM_SYNTHESIZED' | 'RULE_BASED_VERIFIED' | 'CLARIFICATION' | 'REFUSED';
  llmStatus: 'USED' | 'API_KEY_NOT_CONFIGURED' | 'TIMEOUT_FALLBACK' | 'ERROR_FALLBACK' | 'SKIPPED';
  keyRequirements: KeyRequirementCard[];
  applicableConditions: string[];
  exceptions: string[];
  safetyNotes: string[];
  citations: RegulationCitation[];
  highlights?: RegulationHighlight[];
  clarificationOptions: ClarificationOption[];
  verificationStatus: string;
  verificationNotes: string[];
  knowledgeBaseVersion: string;
  lastSyncedAt: string | null;
  responseTime: number;
  disclaimer: string;
}

export interface RegulationCategoryItem {
  id: string;
  label: string;
  description: string;
  sampleQuery: string;
  articleCount: number;
  verifiedRequirementCount: number;
}

export interface HealthCheckResponse {
  status: string;
  service: string;
  environment: string;
  llmConfigured: boolean;
  llmProvider: string;
  regulationsCount: number;
  verifiedRequirementsCount: number;
  regulations: Array<{
    pcode: string;
    name: string;
    modifiedDate: string | null;
    effectiveDate: string | null;
    effectiveStatus: EffectiveStatus;
    lastSyncedAt: string;
  }>;
  timestamp: string;
}

export interface RawArticleSearchItem {
  id: string;
  pcode: string;
  regulationName: string;
  chapter: string;
  articleNo: string;
  articleNoNormalized: string;
  fullText: string;
  topicTags: string[];
  officialUrl: string;
  modifiedDate: string | null;
  effectiveDate: string | null;
  effectiveStatus: EffectiveStatus;
}

const REQUEST_TIMEOUT_MS = 18000;

export function getRegulationApiBaseUrl(): string {
  const configured = (import.meta.env.VITE_REGULATION_API_URL as string | undefined)?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  if (typeof window !== 'undefined' && ['localhost', '127.0.0.1'].includes(window.location.hostname)) {
    return 'http://127.0.0.1:8787';
  }
  return '';
}

async function fetchJsonWithTimeout<T>(url: string, init?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const resp = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers || {}),
      },
    });
    const data = (await resp.json()) as T & { answer?: string; error?: string };
    if (!resp.ok && resp.status !== 400) {
      throw new Error(data.answer || data.error || `HTTP ${resp.status}`);
    }
    return data;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('法規查詢服務連線逾時（超過 18 秒），請稍後再試。');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export const regulationApiService = {
  isConfigured(): boolean {
    return Boolean(getRegulationApiBaseUrl());
  },

  async checkHealth(): Promise<HealthCheckResponse> {
    const base = getRegulationApiBaseUrl();
    if (!base) {
      throw new Error('尚未設定法規查詢後端網址 (VITE_REGULATION_API_URL)。');
    }
    return fetchJsonWithTimeout<HealthCheckResponse>(`${base}/api/health`);
  },

  async getCategories(): Promise<{
    categories: RegulationCategoryItem[];
    regulations: HealthCheckResponse['regulations'];
  }> {
    const base = getRegulationApiBaseUrl();
    if (!base) {
      throw new Error('尚未設定法規查詢後端網址 (VITE_REGULATION_API_URL)。');
    }
    return fetchJsonWithTimeout(`${base}/api/regulations/categories`);
  },

  async queryRegulations(query: string): Promise<RegulationQueryResponse> {
    const base = getRegulationApiBaseUrl();
    if (!base) {
      return {
        queryLogId: null,
        status: 'error',
        answer:
          '目前尚未連結 Cloudflare Worker 法規查詢後端（未設定 VITE_REGULATION_API_URL）。為確保法規精確性，本系統不於純前端提供模擬 AI 法規回答；請先啟動本機 Worker 或部署 Cloudflare Worker 後設定 API 網址。',
        answerMode: 'REFUSED',
        llmStatus: 'SKIPPED',
        keyRequirements: [],
        applicableConditions: [],
        exceptions: [],
        safetyNotes: [],
        citations: [],
        highlights: [],
        clarificationOptions: [],
        verificationStatus: 'NOT_APPLICABLE',
        verificationNotes: ['前端環境變數 VITE_REGULATION_API_URL 未設定。'],
        knowledgeBaseVersion: 'UNCONNECTED',
        lastSyncedAt: null,
        responseTime: 0,
        disclaimer: '請至全國法規資料庫官網 (https://law.moj.gov.tw/) 查閱最新條文。',
      };
    }

    return fetchJsonWithTimeout<RegulationQueryResponse>(`${base}/api/regulations/query`, {
      method: 'POST',
      body: JSON.stringify({ query }),
    });
  },

  async searchArticles(params: {
    q?: string;
    topic?: string;
    pcode?: string;
    limit?: number;
  }): Promise<{ query: string; total: number; articles: RawArticleSearchItem[] }> {
    const base = getRegulationApiBaseUrl();
    if (!base) {
      throw new Error('尚未設定法規查詢後端網址 (VITE_REGULATION_API_URL)。');
    }
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.topic) qs.set('topic', params.topic);
    if (params.pcode) qs.set('pcode', params.pcode);
    if (params.limit) qs.set('limit', String(params.limit));
    return fetchJsonWithTimeout(`${base}/api/regulations/search?${qs.toString()}`);
  },

  async submitFeedback(queryLogId: string, feedback: 'HELPFUL' | 'NOT_HELPFUL'): Promise<boolean> {
    const base = getRegulationApiBaseUrl();
    if (!base || !queryLogId) return false;
    const res = await fetchJsonWithTimeout<{ ok: boolean }>(`${base}/api/regulations/feedback`, {
      method: 'POST',
      body: JSON.stringify({ queryLogId, feedback }),
    });
    return Boolean(res.ok);
  },
};

/**
 * SafeSite Frontend Client for Cloudflare Worker Regulation API (Day 3 + Day 4)
 * Strictly uses public Worker base URL from VITE_REGULATION_API_URL.
 * NEVER stores or embeds any LLM or Admin API keys in frontend code.
 */

export type EffectiveStatus =
  | 'EFFECTIVE'
  | 'NOT_YET_EFFECTIVE'
  | 'ABOLISHED'
  | 'PENDING_CONFIRMATION';

export type ArticleStatus = 'active' | 'pending' | 'repealed' | 'historical' | 'unknown';

export type VerificationTier =
  | 'MOJ_TEXT_MATCHED'
  | 'AI_EXTRACTED_PENDING'
  | 'EHS_HUMAN_VERIFIED';

export type NormalizedReviewStatus = 'pending' | 'approved' | 'rejected' | 'outdated';

export type QueryFeedbackType =
  | 'HELPFUL'
  | 'NOT_HELPFUL'
  | 'SUSPECTED_ERROR'
  | 'MISSING_CONDITION';

export type QueryMode = 'current' | 'upcoming' | 'compare' | 'as_of_date';

export interface CrossLawReferenceCheck {
  sourceArticleId: string;
  referencedArticleId: string;
  referencedLabel: string;
  effectiveDate: string | null;
  statusAtAsOfDate: 'active' | 'pending' | 'repealed' | 'unknown';
  warning: string;
  officialUrl: string;
}

export interface ArticleComparisonDiff {
  articleId: string;
  pcode: string;
  regulationName: string;
  articleNo: string;
  effectiveDate: string | null;
  priorVersionStatus: 'NEW_ARTICLE_NO_PRIOR' | 'OFFICIAL_PRIOR_AVAILABLE' | 'PRIOR_UNAVAILABLE_PENDING_ARCHIVE';
  priorVersionLabel: string;
  newVersionLabel: string;
  comparable: boolean;
  notice: string;
  lines: ReformDiffLine[];
  counts: {
    added: number;
    removed: number;
    modified: number;
    unchanged: number;
  };
  officialPriorUrl?: string;
  officialNewUrl: string;
}

export interface ScheduleEntryItem {
  id: string;
  pcode: string;
  regulationName: string;
  articleNo: string;
  scheduleNo: string;
  scheduleTitle: string;
  targetRole: string;
  metricItem: string;
  valueText: string;
  applicableConditions: string;
  exceptionsNotes: string;
  effectiveVersion: string;
  effectiveDate: string | null;
  officialPdfUrl: string;
  sourcePage: number;
  reviewStatus: 'MOJ_PDF_TEXT_PARSED' | 'PENDING_HUMAN_REVIEW' | 'EHS_HUMAN_VERIFIED';
}

export interface RegulationAttachmentItem {
  id: string;
  pcode: string;
  articleNo: string;
  title: string;
  officialUrl: string;
  effectiveDate: string | null;
  parseStatus: string;
  parseNote: string;
}

export interface ReformDiffLine {
  type: 'added' | 'removed' | 'modified' | 'unchanged';
  oldLine?: string;
  newLine?: string;
}

export interface ReformHubItem {
  id: string;
  reformYear: number;
  pcode: string;
  regulationName: string;
  title: string;
  topic: string;
  targetArticles: string[];
  targetAttachments: string[];
  modifiedDate: string | null;
  effectiveDate: string | null;
  isPhased: boolean;
  dynamicStatus: 'UPCOMING' | 'EFFECTIVE' | 'PHASED' | 'PENDING_CONFIRMATION';
  dynamicStatusLabel: string;
  daysRemaining: number | null;
  scopeNote: string;
  changeType: 'NEW_ARTICLE' | 'AMENDED_ARTICLE' | 'AMENDED_ATTACHMENT' | 'ANNOUNCEMENT';
  impactedGroups: string[];
  summary: {
    whatChanged?: string;
    whoIsImpacted?: string;
    differenceFromPast?: string;
    sitePreparation?: string[];
    effectiveFrom?: string;
    relatedSources?: string[];
  };
  checklist: string[];
  officialSources: Array<{ label: string; url: string }>;
  priorVersionStatus: 'NEW_ARTICLE_NO_PRIOR' | 'OFFICIAL_PRIOR_AVAILABLE' | 'PRIOR_UNAVAILABLE_PENDING_ARCHIVE';
  priorVersionLabel: string;
  diff: {
    comparable: boolean;
    notice: string;
    lines: ReformDiffLine[];
  };
  articles: Array<RegulationCitation & { highlights?: RegulationHighlight[] }>;
  attachments: Array<{
    id: string;
    title: string;
    officialUrl: string;
    effectiveDate: string | null;
    parseStatus: string;
    parseNote: string;
  }>;
}

export interface ReformHubResponse {
  year: number;
  timezone: string;
  asOfDate: string;
  total: number;
  reforms: ReformHubItem[];
}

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
  verificationTier?: VerificationTier;
  verificationTierLabel?: string;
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
  articleEffectiveDate?: string | null;
  articleEffectiveNote?: string;
  articleStatus?: ArticleStatus;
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

export type KnowledgeSourceType = 'STATUTORY_LAW' | 'PROFESSIONAL_KB' | 'OWNER_STANDARD' | 'HYBRID';

export interface ProfessionalKnowledgeEntry {
  id: string;
  category: string;
  zhName: string;
  enName: string;
  abbreviations: string[];
  synonyms: string[];
  definition: string;
  siteApplication: string;
  managementKeyPoints: string[];
  referenceSource: string;
  referenceVersion: string;
  referenceUrl: string;
  dataType: 'PROFESSIONAL_TERMINOLOGY' | 'MANAGEMENT_METHOD' | 'SEMICONDUCTOR_FAB_PRACTICE' | string;
  dataTypeLabel: string;
  reviewStatus: 'DRAFT' | 'PENDING_HUMAN_REVIEW' | 'HUMAN_VERIFIED' | 'ARCHIVED' | string;
  reviewStatusLabel: string;
  sourceCheckStatus: string;
  sourceCheckNote: string;
  relatedLawNote: string;
  isActive: boolean;
  reviewedBy: string | null;
  reviewedAt: string | null;
}

export interface ProfessionalKnowledgeListResponse {
  ok: boolean;
  knowledgeBaseType: string;
  knowledgeBaseLabel: string;
  governanceNotice: string;
  total: number;
  page: number;
  pageSize: number;
  categories: string[];
  reviewSummary: Record<string, number>;
  items: ProfessionalKnowledgeEntry[];
}

export interface RegulationQueryResponse {
  queryLogId: string | null;
  status: 'answered' | 'clarification_required' | 'insufficient_evidence' | 'error';
  answer: string;
  answerMode: string;
  llmStatus: string;
  directMatchStatus?: string;
  knowledgeSourceType?: KnowledgeSourceType;
  knowledgeSourceLabel?: string;
  legalVsAdvisoryNotice?: string;
  ownerStandardStatus?: string;
  professionalKnowledgeEntries?: ProfessionalKnowledgeEntry[];
  keyRequirements: KeyRequirementCard[];
  applicableConditions: string[];
  exceptions: string[];
  safetyNotes: string[];
  citations: RegulationCitation[];
  attachments?: RegulationAttachmentItem[];
  scheduleEntries?: ScheduleEntryItem[];
  crossLawChecks?: CrossLawReferenceCheck[];
  comparisonDiff?: ArticleComparisonDiff | null;
  highlights?: RegulationHighlight[];
  clarificationOptions: ClarificationOption[];
  verificationStatus: string;
  verificationNotes: string[];
  knowledgeBaseVersion: string;
  lastSyncedAt: string | null;
  asOfDate?: string;
  queryMode?: QueryMode;
  responseTime: number;
  tokenUsage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
  ragLayers?: {
    detectedTopic: string;
    workType: string | null;
    equipmentName: string | null;
    prioritizedPcodes: string[];
    expandedRetrieval: boolean;
  };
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
  adminAuthConfigured?: boolean;
  llmProvider: string;
  regulationsCount: number;
  verifiedRequirementsCount: number;
  regulations: Array<{
    pcode: string;
    name: string;
    modifiedDate: string | null;
    effectiveDate: string | null;
    versionLabel?: string;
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
  articleEffectiveDate?: string | null;
  articleEffectiveNote?: string;
  articleStatus?: ArticleStatus;
  effectiveStatus: EffectiveStatus;
  highlights?: RegulationHighlight[];
}

export interface KbOverviewResponse {
  regulations: Array<{
    id: string;
    pcode: string;
    name: string;
    category: string;
    sourceType: string;
    officialUrl: string;
    modifiedDate: string | null;
    effectiveDate: string | null;
    effectiveNote: string;
    versionLabel: string;
    effectiveStatus: EffectiveStatus;
    lastSyncedAt: string;
    totalArticles: number;
    effectiveArticles: number;
    activeArticles?: number;
    futureArticles: number;
    pendingArticles?: number;
    repealedArticles?: number;
    unknownArticles?: number;
    approvedRequirements: number;
    pendingRequirements: number;
    outdatedRequirements: number;
  }>;
  requirementCounts: Record<NormalizedReviewStatus, number>;
  verificationTierCounts?: Record<VerificationTier, number>;
  totalArticles: number;
  effectiveArticles: number;
  activeArticles?: number;
  futureArticles: number;
  pendingArticles?: number;
  repealedArticles?: number;
  unknownArticles?: number;
  aliasCount: number;
  lastUpdatedAt: string | null;
  officialSources: Array<{ name: string; url: string }>;
}

export interface KbChapterItem {
  pcode: string;
  chapter: string;
  articleCount: number;
}

export interface AdminRequirementItem {
  id: string;
  regulationId: string;
  pcode: string;
  regulationName: string;
  regulationVersion: string;
  articleId: string;
  articleNo: string;
  paragraphRef: string;
  topic: string;
  workType: string;
  equipmentType: string;
  requirementItem: string;
  operator: string;
  numericValue: number | null;
  numericValueMax: number | null;
  unit: string;
  applicableConditions: string;
  exceptions: string;
  verbatimExcerpt: string;
  articleFullText: string;
  reviewStatus: NormalizedReviewStatus;
  verificationTier?: VerificationTier;
  verificationTierLabel?: string;
  extractedBy: string;
  verifiedBy: string | null;
  verifiedAt: string | null;
  reviewNote: string;
  officialUrl: string;
  effectiveStatus: EffectiveStatus;
}

export interface AdminVersionsResponse {
  versions: Array<{
    id: string;
    pcode: string;
    regulationName: string;
    versionLabel: string;
    modifiedDate: string | null;
    effectiveDate: string | null;
    effectiveStatus: EffectiveStatus;
    articleCount: number;
    hasRollbackSnapshot: boolean;
    isActive: boolean;
    createdAt: string;
    activatedAt: string | null;
    activatedBy: string | null;
  }>;
  diffs: Array<{
    id: string;
    pcode: string;
    regulationName: string;
    fromVersion: string;
    toVersion: string;
    newModifiedDate: string | null;
    newEffectiveDate: string | null;
    newEffectiveStatus: EffectiveStatus;
    addedCount: number;
    modifiedCount: number;
    removedCount: number;
    diffItems: Array<{
      articleId: string;
      articleNo: string;
      chapter: string;
      changeType: 'ADDED' | 'MODIFIED' | 'REMOVED';
      oldTextSnippet?: string;
      newTextSnippet?: string;
    }>;
    affectedRequirementIds: string[];
    status: 'PENDING_REVIEW' | 'APPLIED' | 'REJECTED' | 'ROLLED_BACK';
    checkedAt: string;
    checkedBy: string;
    reviewedBy: string | null;
    reviewedAt: string | null;
    reviewNote: string;
  }>;
}

export interface EvalCategoryStat {
  category: string;
  total: number;
  passed: number;
  failed: number;
  needsReview: number;
  passRate: number;
  avgScore: number;
  citationAccuracyRate: number;
  numericAccuracyRate: number | null;
  criticalFailures: number;
}

export interface EvalCaseItem {
  id: string;
  bankVersion: string;
  category: string;
  questionType: string;
  question: string;
  asOfDate: string;
  queryMode: QueryMode;
  expectedStatus: string;
  expectedArticleStatus: string;
  officialAnswer: string;
  requiredCitations: Array<{ pcode: string; articleNo: string }>;
  requiredNumbers: Array<{ value: string; unit: string; operator: string }>;
  requiredConditions: string[];
  requiredExceptions: string[];
  officialSourceUrl: string;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD';
  reviewStatus: 'MOJ_OFFICIAL_VERIFIED' | 'PENDING_HUMAN_REVIEW' | 'EHS_HUMAN_VERIFIED';
  isQuickRegression: boolean;
}

export interface EvalRunItem {
  id: string;
  runLabel: string;
  scope: 'SINGLE' | 'CATEGORY' | 'QUICK_REGRESSION' | 'FULL_BANK';
  llmModel: string;
  promptVersion: string;
  kbVersion: string;
  retrievalStrategyVersion: string;
  evalBankVersion: string;
  totalCases: number;
  passedCases: number;
  failedCases: number;
  needsReviewCases: number;
  passRate: number;
  avgScore: number;
  citationAccuracyRate: number;
  numericAccuracyRate: number;
  criticalFailureCount: number;
  avgResponseMs: number;
  p95ResponseMs: number;
  totalTokens: number;
  estimatedCostUsd: number;
  isSimulated: boolean;
  status: string;
  startedAt: string;
  completedAt: string;
  notes: string;
}

export interface EvalResultDetailItem {
  id: string;
  runId: string;
  caseId: string;
  category: string;
  question: string;
  asOfDate: string;
  queryMode?: QueryMode;
  actualStatus: string;
  actualAnswer: string;
  actualAnswerMode: string;
  actualCitations: string[];
  dimensionScores: {
    citation: number | null;
    numeric: number | null;
    conditions: number | null;
    version: number;
    clarity: number;
  };
  normalizedWeights: {
    citation: number;
    numeric: number;
    conditions: number;
    version: number;
    clarity: number;
  };
  totalScore: number;
  citationPassed: boolean;
  numericPassed: boolean;
  numericApplicable: boolean;
  criticalFailures: Array<{ code: string; label: string; detail: string }>;
  outcome: 'PASS' | 'FAIL' | 'NEEDS_HUMAN_REVIEW';
  failureReasons: string[];
  improvementSuggestion: string;
  responseTimeMs: number;
  promptTokens: number;
  completionTokens: number;
  evaluatedAt: string;
  officialAnswer?: string;
  officialSourceUrl?: string;
  requiredCitations?: Array<{ pcode: string; articleNo: string }>;
  requiredNumbers?: Array<{ value: string; unit: string; operator: string }>;
  requiredConditions?: string[];
  requiredExceptions?: string[];
  difficulty?: string;
  questionType?: string;
  caseReviewStatus?: string;
}

export interface EvalOverviewResponse {
  adminAuthConfigured: boolean;
  llmConfigured: boolean;
  llmModel: string;
  bankSummary: {
    bankVersion: string;
    totalCases: number;
    quickRegressionCases: number;
    categories: Array<{ category: string; totalCases: number; quickCases: number }>;
    reviewStatusCounts: Record<string, number>;
  };
  costEstimates: {
    model: string;
    quickRegression15Usd: number;
    fullBank60Usd: number;
    note: string;
  };
  realRuns: EvalRunItem[];
  simulatedRuns: EvalRunItem[];
  latestRealRun: EvalRunItem | null;
  latestRealCategoryStats: EvalCategoryStat[];
  latestSimulatedRun: EvalRunItem | null;
  latestSimulatedCategoryStats: EvalCategoryStat[];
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

function adminHeaders(adminToken: string, reviewerName?: string): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${adminToken.trim()}`,
  };
  if (reviewerName?.trim()) {
    headers['X-Admin-Reviewer'] = reviewerName.trim();
  }
  return headers;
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
      throw new Error(data.error || data.answer || `HTTP ${resp.status}`);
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

  async queryRegulations(
    query: string,
    options?: { asOfDate?: string; queryMode?: QueryMode }
  ): Promise<RegulationQueryResponse> {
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
      body: JSON.stringify({
        query,
        asOfDate: options?.asOfDate || undefined,
        queryMode: options?.queryMode || undefined,
      }),
    });
  },

  async getReforms(params?: {
    year?: number;
    asOfDate?: string;
    topic?: string;
    q?: string;
  }): Promise<ReformHubResponse> {
    const base = getRegulationApiBaseUrl();
    if (!base) throw new Error('尚未設定法規查詢後端網址 (VITE_REGULATION_API_URL)。');
    const qs = new URLSearchParams();
    if (params?.year) qs.set('year', String(params.year));
    if (params?.asOfDate) qs.set('asOfDate', params.asOfDate);
    if (params?.topic) qs.set('topic', params.topic);
    if (params?.q) qs.set('q', params.q);
    return fetchJsonWithTimeout<ReformHubResponse>(`${base}/api/reforms?${qs.toString()}`);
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

  async getKbOverview(): Promise<KbOverviewResponse> {
    const base = getRegulationApiBaseUrl();
    if (!base) throw new Error('尚未設定法規查詢後端網址 (VITE_REGULATION_API_URL)。');
    return fetchJsonWithTimeout<KbOverviewResponse>(`${base}/api/kb/overview`);
  },

  async getGovernancePreview(params?: {
    status?: string;
    pcode?: string;
  }): Promise<{
    readOnly: boolean;
    adminAuthConfigured: boolean;
    requirements: AdminRequirementItem[];
    versions: AdminVersionsResponse['versions'];
    diffs: AdminVersionsResponse['diffs'];
  }> {
    const base = getRegulationApiBaseUrl();
    if (!base) throw new Error('尚未設定法規查詢後端網址 (VITE_REGULATION_API_URL)。');
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.pcode) qs.set('pcode', params.pcode);
    return fetchJsonWithTimeout(`${base}/api/kb/governance-preview?${qs.toString()}`);
  },

  async getKbChapters(pcode: string): Promise<{ pcode: string; chapters: KbChapterItem[] }> {
    const base = getRegulationApiBaseUrl();
    if (!base) throw new Error('尚未設定法規查詢後端網址 (VITE_REGULATION_API_URL)。');
    return fetchJsonWithTimeout(`${base}/api/kb/chapters?pcode=${encodeURIComponent(pcode)}`);
  },

  async browseKbArticles(params: {
    pcode?: string;
    chapter?: string;
    q?: string;
    articleNo?: string;
    limit?: number;
    offset?: number;
  }): Promise<{ total: number; limit: number; offset: number; articles: RawArticleSearchItem[] }> {
    const base = getRegulationApiBaseUrl();
    if (!base) throw new Error('尚未設定法規查詢後端網址 (VITE_REGULATION_API_URL)。');
    const qs = new URLSearchParams();
    if (params.pcode) qs.set('pcode', params.pcode);
    if (params.chapter) qs.set('chapter', params.chapter);
    if (params.q) qs.set('q', params.q);
    if (params.articleNo) qs.set('articleNo', params.articleNo);
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.offset) qs.set('offset', String(params.offset));
    return fetchJsonWithTimeout(`${base}/api/kb/articles?${qs.toString()}`);
  },

  async getArticleById(articleId: string): Promise<{
    article: RawArticleSearchItem;
    highlights: RegulationHighlight[];
  }> {
    const base = getRegulationApiBaseUrl();
    if (!base) throw new Error('尚未設定法規查詢後端網址 (VITE_REGULATION_API_URL)。');
    return fetchJsonWithTimeout(`${base}/api/regulations/articles/${encodeURIComponent(articleId)}`);
  },

  async submitFeedback(
    queryLogId: string,
    feedback: QueryFeedbackType,
    note = ''
  ): Promise<boolean> {
    const base = getRegulationApiBaseUrl();
    if (!base || !queryLogId) return false;
    const res = await fetchJsonWithTimeout<{ ok: boolean }>(`${base}/api/regulations/feedback`, {
      method: 'POST',
      body: JSON.stringify({ queryLogId, feedback, note }),
    });
    return Boolean(res.ok);
  },

  // =========================================================================
  // Admin-Authenticated Governance API (requires Cloudflare Secret ADMIN_API_TOKEN)
  // =========================================================================
  async verifyAdminToken(
    adminToken: string,
    reviewerName?: string
  ): Promise<{ ok: boolean; adminIdentity: string }> {
    const base = getRegulationApiBaseUrl();
    if (!base) throw new Error('尚未設定法規查詢後端網址。');
    return fetchJsonWithTimeout(`${base}/api/admin/auth/verify`, {
      headers: adminHeaders(adminToken, reviewerName),
    });
  },

  async listAdminRequirements(
    adminToken: string,
    params?: { status?: string; pcode?: string }
  ): Promise<{ total: number; requirements: AdminRequirementItem[] }> {
    const base = getRegulationApiBaseUrl();
    if (!base) throw new Error('尚未設定法規查詢後端網址。');
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.pcode) qs.set('pcode', params.pcode);
    return fetchJsonWithTimeout(`${base}/api/admin/requirements?${qs.toString()}`, {
      headers: adminHeaders(adminToken),
    });
  },

  async updateAdminRequirement(
    adminToken: string,
    id: string,
    payload: {
      requirementItem: string;
      operator: string;
      numericValue: number | null;
      numericValueMax: number | null;
      unit: string;
      applicableConditions: string;
      exceptions: string;
      reviewStatus: NormalizedReviewStatus;
      reviewNote: string;
      reviewerName?: string;
    }
  ): Promise<{ ok: boolean }> {
    const base = getRegulationApiBaseUrl();
    if (!base) throw new Error('尚未設定法規查詢後端網址。');
    return fetchJsonWithTimeout(`${base}/api/admin/requirements/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: adminHeaders(adminToken, payload.reviewerName),
      body: JSON.stringify(payload),
    });
  },

  async getAdminVersions(adminToken: string): Promise<AdminVersionsResponse> {
    const base = getRegulationApiBaseUrl();
    if (!base) throw new Error('尚未設定法規查詢後端網址。');
    return fetchJsonWithTimeout(`${base}/api/admin/versions`, {
      headers: adminHeaders(adminToken),
    });
  },

  async activateUpdateDiff(
    adminToken: string,
    diffId: string,
    reviewNote = ''
  ): Promise<{ ok: boolean; outdatedRequirementsCount: number }> {
    const base = getRegulationApiBaseUrl();
    if (!base) throw new Error('尚未設定法規查詢後端網址。');
    return fetchJsonWithTimeout(
      `${base}/api/admin/updates/${encodeURIComponent(diffId)}/activate`,
      {
        method: 'POST',
        headers: adminHeaders(adminToken),
        body: JSON.stringify({ reviewNote }),
      }
    );
  },

  async rejectUpdateDiff(
    adminToken: string,
    diffId: string,
    reviewNote = ''
  ): Promise<{ ok: boolean }> {
    const base = getRegulationApiBaseUrl();
    if (!base) throw new Error('尚未設定法規查詢後端網址。');
    return fetchJsonWithTimeout(
      `${base}/api/admin/updates/${encodeURIComponent(diffId)}/reject`,
      {
        method: 'POST',
        headers: adminHeaders(adminToken),
        body: JSON.stringify({ reviewNote }),
      }
    );
  },

  async rollbackVersion(
    adminToken: string,
    versionId: string
  ): Promise<{ ok: boolean; restoredVersion: string; restoredArticleCount: number }> {
    const base = getRegulationApiBaseUrl();
    if (!base) throw new Error('尚未設定法規查詢後端網址。');
    return fetchJsonWithTimeout(
      `${base}/api/admin/versions/${encodeURIComponent(versionId)}/rollback`,
      {
        method: 'POST',
        headers: adminHeaders(adminToken),
      }
    );
  },

  // =========================================================================
  // Day 9 AI OSH QA Evaluation API (Public Read-Only + Admin-Protected Execute)
  // =========================================================================
  async getEvalOverview(): Promise<EvalOverviewResponse> {
    const base = getRegulationApiBaseUrl();
    if (!base) throw new Error('尚未設定法規查詢後端網址。');
    return fetchJsonWithTimeout<EvalOverviewResponse>(`${base}/api/eval/overview`);
  },

  async getEvalCases(params?: {
    category?: string;
    difficulty?: string;
    quickOnly?: boolean;
  }): Promise<{ total: number; cases: EvalCaseItem[] }> {
    const base = getRegulationApiBaseUrl();
    if (!base) throw new Error('尚未設定法規查詢後端網址。');
    const qs = new URLSearchParams();
    if (params?.category) qs.set('category', params.category);
    if (params?.difficulty) qs.set('difficulty', params.difficulty);
    if (params?.quickOnly) qs.set('quickOnly', 'true');
    return fetchJsonWithTimeout(`${base}/api/eval/cases?${qs.toString()}`);
  },

  async getEvalRunDetail(runId: string): Promise<{
    run: EvalRunItem;
    categoryStats: EvalCategoryStat[];
    results: EvalResultDetailItem[];
  }> {
    const base = getRegulationApiBaseUrl();
    if (!base) throw new Error('尚未設定法規查詢後端網址。');
    return fetchJsonWithTimeout(`${base}/api/eval/runs/${encodeURIComponent(runId)}`);
  },

  async executeEvalRun(
    adminToken: string,
    payload: {
      scope: 'SINGLE' | 'CATEGORY' | 'QUICK_REGRESSION' | 'FULL_BANK';
      caseId?: string;
      category?: string;
      runLabel?: string;
      batchOffset?: number;
      batchLimit?: number;
    }
  ): Promise<{ ok: boolean; run: EvalRunItem; results: EvalResultDetailItem[] }> {
    const base = getRegulationApiBaseUrl();
    if (!base) throw new Error('尚未設定法規查詢後端網址。');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 90000);
    try {
      const resp = await fetch(`${base}/api/eval/runs/execute`, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          ...adminHeaders(adminToken),
        },
        body: JSON.stringify(payload),
      });
      const data = (await resp.json()) as { ok: boolean; error?: string; run: EvalRunItem; results: EvalResultDetailItem[] };
      if (!resp.ok) {
        throw new Error(data.error || `HTTP ${resp.status}`);
      }
      return data;
    } finally {
      clearTimeout(timer);
    }
  },

  async fetchProfessionalKnowledge(params?: {
    q?: string;
    category?: string;
    dataType?: string;
    reviewStatus?: string;
  }): Promise<ProfessionalKnowledgeListResponse> {
    const base = getRegulationApiBaseUrl();
    if (!base) throw new Error('尚未設定後端 API 網址。');
    const qs = new URLSearchParams();
    if (params?.q?.trim()) qs.set('q', params.q.trim());
    if (params?.category && params.category !== 'ALL') qs.set('category', params.category);
    if (params?.dataType && params.dataType !== 'ALL') qs.set('dataType', params.dataType);
    if (params?.reviewStatus && params.reviewStatus !== 'ALL') {
      qs.set('reviewStatus', params.reviewStatus);
    }
    const queryStr = qs.toString();
    return fetchJsonWithTimeout<ProfessionalKnowledgeListResponse>(
      `${base}/api/knowledge/professional${queryStr ? `?${queryStr}` : ''}`
    );
  },
};

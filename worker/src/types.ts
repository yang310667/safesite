export type EffectiveStatus =
  | 'EFFECTIVE'
  | 'NOT_YET_EFFECTIVE'
  | 'ABOLISHED'
  | 'PENDING_CONFIRMATION';

/**
 * Canonical 5-state per-article lifecycle status (Day 5 Phase 1)
 */
export type ArticleStatus = 'active' | 'pending' | 'repealed' | 'historical' | 'unknown';

/**
 * Honest 3-tier verification classification (Day 5 Phase 1):
 * - MOJ_TEXT_MATCHED:     官方法規原文比對通過（系統／匯入核對，不等同工安專業人員人工審核）
 * - AI_EXTRACTED_PENDING: AI 自動抽取，待確認
 * - EHS_HUMAN_VERIFIED:   工安專業人員人工審核通過
 */
export type VerificationTier =
  | 'MOJ_TEXT_MATCHED'
  | 'AI_EXTRACTED_PENDING'
  | 'EHS_HUMAN_VERIFIED';

export type QueryIntentType =
  | 'SINGLE_NUMERIC'
  | 'MULTI_REQUIREMENT'
  | 'RAW_ARTICLE'
  | 'FIELD_SCENARIO'
  | 'CONTRACTOR_LIABILITY'
  | 'COMPLIANCE_DOUBT';

export function normalizeArticleStatus(
  articleStatus?: string | null,
  legacyEffectiveStatus?: string | null
): ArticleStatus {
  if (
    articleStatus === 'active' ||
    articleStatus === 'pending' ||
    articleStatus === 'repealed' ||
    articleStatus === 'historical' ||
    articleStatus === 'unknown'
  ) {
    return articleStatus;
  }
  if (legacyEffectiveStatus === 'EFFECTIVE') return 'active';
  if (legacyEffectiveStatus === 'NOT_YET_EFFECTIVE') return 'pending';
  if (legacyEffectiveStatus === 'ABOLISHED') return 'repealed';
  return 'unknown';
}

export type QueryMode = 'current' | 'upcoming' | 'compare' | 'as_of_date';

export type ReformDynamicStatus =
  | 'UPCOMING'
  | 'EFFECTIVE'
  | 'PHASED'
  | 'PENDING_CONFIRMATION';

export type PriorVersionStatus =
  | 'NEW_ARTICLE_NO_PRIOR'
  | 'OFFICIAL_PRIOR_AVAILABLE'
  | 'PRIOR_UNAVAILABLE_PENDING_ARCHIVE';

export interface TextDiffLine {
  type: 'added' | 'removed' | 'modified' | 'unchanged';
  oldLine?: string;
  newLine?: string;
}

export interface RegulationAttachmentRecord {
  id: string;
  pcode: string;
  regulation_name: string;
  article_no_normalized: string;
  article_id: string | null;
  title: string;
  file_name: string;
  official_url: string;
  effective_date: string | null;
  parse_status: 'OFFICIAL_PDF_LINK_ONLY' | 'TEXT_PARSED' | 'UNPARSED_PDF';
  parse_note: string;
}

export interface ArticlePriorVersionRecord {
  id: string;
  article_id: string;
  pcode: string;
  article_no: string;
  version_id?: string;
  version_label: string;
  published_date?: string | null;
  effective_from: string | null;
  effective_until: string | null;
  full_text: string;
  official_source_url: string;
  content_hash?: string;
  review_status?: string;
  lifecycle_status?: string;
  imported_at?: string;
}

export type ScheduleReviewStatus =
  | 'MOJ_PDF_TEXT_PARSED'
  | 'PENDING_HUMAN_REVIEW'
  | 'EHS_HUMAN_VERIFIED';

export interface ScheduleEntryRecord {
  id: string;
  attachment_id: string;
  pcode: string;
  regulation_name: string;
  article_no: string;
  article_id: string;
  schedule_no: string;
  schedule_title: string;
  target_role: string;
  category: string;
  metric_item: string;
  operator: string;
  value_text: string;
  unit: string;
  numeric_value: number | null;
  applicable_conditions: string;
  exceptions_notes: string;
  effective_version: string;
  effective_date: string | null;
  official_pdf_url: string;
  source_page: number;
  review_status: ScheduleReviewStatus;
}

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
  priorVersionStatus: PriorVersionStatus;
  priorVersionLabel: string;
  newVersionLabel: string;
  comparable: boolean;
  notice: string;
  lines: TextDiffLine[];
  counts: {
    added: number;
    removed: number;
    modified: number;
    unchanged: number;
  };
  officialPriorUrl?: string;
  officialNewUrl: string;
}

export interface RegulationReformRecord {
  id: string;
  reform_year: number;
  pcode: string;
  regulation_name: string;
  title: string;
  topic: string;
  target_articles_json: string;
  target_article_ids_json: string;
  target_attachments_json: string;
  modified_date: string | null;
  effective_date: string | null;
  is_phased: number;
  scope_note: string;
  change_type: 'NEW_ARTICLE' | 'AMENDED_ARTICLE' | 'AMENDED_ATTACHMENT' | 'ANNOUNCEMENT';
  impacted_groups_json: string;
  summary_json: string;
  checklist_json: string;
  official_sources_json: string;
  prior_version_status: PriorVersionStatus;
  prior_version_label: string;
  prior_text: string;
}

export function isArticleCurrentlyActive(
  article: {
    article_status?: string | null;
    effective_status?: string | null;
    article_effective_date?: string | null;
  },
  asOfDate?: string
): boolean {
  const refDate = asOfDate && /^\d{4}-\d{2}-\d{2}$/.test(asOfDate)
    ? asOfDate
    : new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const st = normalizeArticleStatus(article.article_status, article.effective_status);
  if (st === 'repealed' || st === 'historical' || st === 'unknown') return false;
  // Time-aware evaluation: if an article has an explicit effective date (e.g. 2027-01-01),
  // it becomes active automatically once asOfDate >= article_effective_date!
  if (article.article_effective_date) {
    return article.article_effective_date <= refDate;
  }
  return st === 'active';
}

export function deriveVerificationTier(req: {
  verification_tier?: string | null;
  extracted_by?: string | null;
  review_status?: string | null;
  verified_by?: string | null;
}): VerificationTier {
  if (
    req.verification_tier === 'MOJ_TEXT_MATCHED' ||
    req.verification_tier === 'AI_EXTRACTED_PENDING' ||
    req.verification_tier === 'EHS_HUMAN_VERIFIED'
  ) {
    return req.verification_tier;
  }
  const norm = normalizeReviewStatus(req.review_status || 'pending');
  if (req.extracted_by === 'AI_EXTRACTED' || norm === 'pending') {
    return 'AI_EXTRACTED_PENDING';
  }
  if (
    norm === 'approved' &&
    req.verified_by &&
    req.verified_by !== 'MOJ-XML-VERIFIED'
  ) {
    return 'EHS_HUMAN_VERIFIED';
  }
  return 'MOJ_TEXT_MATCHED';
}

export type ReviewStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'outdated'
  | 'VERIFIED'
  | 'PENDING_REVIEW'
  | 'REJECTED'
  | 'OUTDATED';

export type NormalizedReviewStatus = 'pending' | 'approved' | 'rejected' | 'outdated';

export type QueryFeedbackType =
  | 'HELPFUL'
  | 'NOT_HELPFUL'
  | 'SUSPECTED_ERROR'
  | 'MISSING_CONDITION';

export function normalizeReviewStatus(status: string): NormalizedReviewStatus {
  switch (status) {
    case 'VERIFIED':
    case 'approved':
      return 'approved';
    case 'REJECTED':
    case 'rejected':
      return 'rejected';
    case 'OUTDATED':
    case 'outdated':
      return 'outdated';
    default:
      return 'pending';
  }
}

export type RequirementOperator = '>=' | '<=' | '>' | '<' | '=' | 'RANGE' | 'REQUIREMENT';

export type QueryResponseStatus =
  | 'answered'
  | 'clarification_required'
  | 'insufficient_evidence'
  | 'error';

export type VerificationStatus =
  | 'VERIFIED_STRUCTURED'
  | 'VERIFIED_WITH_LLM'
  | 'PARTIAL_MANUAL_CHECK'
  | 'UNVERIFIED_BLOCKED'
  | 'NOT_APPLICABLE';

export interface RegulationRecord {
  id: string;
  pcode: string;
  name: string;
  category: string;
  source_type: string;
  official_url: string;
  modified_date: string | null;
  effective_date: string | null;
  effective_note: string;
  version_label: string;
  effective_status: EffectiveStatus;
  last_synced_at: string;
}

export interface RegulationArticleRecord {
  id: string;
  regulation_id: string;
  pcode: string;
  regulation_name?: string;
  modified_date?: string | null;
  effective_date?: string | null;
  chapter: string;
  article_no: string;
  article_no_normalized: string;
  paragraphs_json: string;
  full_text: string;
  topic_tags: string;
  official_url: string;
  effective_status: EffectiveStatus;
  article_status?: ArticleStatus;
  article_effective_date?: string | null;
  article_effective_note?: string;
}

export interface SafetyRequirementRecord {
  id: string;
  regulation_id: string;
  pcode: string;
  regulation_name?: string;
  article_id: string;
  article_no: string;
  paragraph_ref: string;
  topic: string;
  work_type: string;
  equipment_type: string;
  requirement_item: string;
  operator: RequirementOperator;
  numeric_value: number | null;
  numeric_value_max: number | null;
  unit: string;
  applicable_conditions: string;
  exceptions: string;
  verbatim_excerpt: string;
  keywords: string;
  review_status: ReviewStatus;
  verification_tier?: VerificationTier;
  extracted_by?: string;
  regulation_version?: string;
  verified_by: string | null;
  verified_at: string | null;
  review_note?: string;
  updated_at?: string;
  source_type: string;
  official_url?: string;
  effective_status?: EffectiveStatus;
  article_full_text?: string;
}

export interface RegulationVersionRecord {
  id: string;
  regulation_id: string;
  pcode: string;
  regulation_name: string;
  version_label: string;
  modified_date: string | null;
  effective_date: string | null;
  effective_status: EffectiveStatus;
  article_count: number;
  source_url: string;
  articles_snapshot_json: string;
  is_active: number;
  created_at: string;
  activated_at: string | null;
  activated_by: string | null;
}

export interface RegulationArticleDiffItem {
  articleId: string;
  articleNo: string;
  chapter: string;
  changeType: 'ADDED' | 'MODIFIED' | 'REMOVED';
  oldTextSnippet?: string;
  newTextSnippet?: string;
  effectiveStatus?: EffectiveStatus;
}

export interface RegulationUpdateDiffRecord {
  id: string;
  pcode: string;
  regulation_name: string;
  from_version: string;
  to_version: string;
  new_modified_date: string | null;
  new_effective_date: string | null;
  new_effective_status: EffectiveStatus;
  source_url: string;
  added_count: number;
  modified_count: number;
  removed_count: number;
  diff_summary_json: string;
  affected_requirement_ids_json: string;
  candidate_articles_json: string;
  status: 'PENDING_REVIEW' | 'APPLIED' | 'REJECTED' | 'ROLLED_BACK';
  checked_at: string;
  checked_by: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_note: string;
}

export interface QueryLogRecord {
  id: string;
  queried_at: string;
  topic_category: string;
  anonymized_query: string;
  retrieved_articles_json: string;
  retrieval_success: number;
  clarification_needed: number;
  evidence_found: number;
  response_status: string;
  response_time_ms: number;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  user_feedback: QueryFeedbackType | null;
  feedback_note: string;
  expires_at: string;
}

export interface TokenUsageInfo {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface RegulationAliasRecord {
  id: string;
  colloquial_term: string;
  official_term: string;
  topic: string;
  notes: string;
}

export interface KeyRequirementCard {
  id: string;
  requirementItem: string;
  workType: string;
  equipmentType: string;
  operator: RequirementOperator;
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
  reviewStatus: ReviewStatus;
  verificationTier: VerificationTier;
  verificationTierLabel: string;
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
  articleEffectiveDate: string | null;
  articleEffectiveNote?: string;
  articleStatus: ArticleStatus;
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

export interface LlmHighlightCandidate {
  articleId: string;
  text: string;
  context?: string;
  type: HighlightType;
  reason: string;
}

export interface RegulationQueryResponse {
  queryLogId: string | null;
  status: QueryResponseStatus;
  answer: string;
  answerMode: 'LLM_SYNTHESIZED' | 'RULE_BASED_VERIFIED' | 'CLARIFICATION' | 'REFUSED';
  llmStatus: 'USED' | 'API_KEY_NOT_CONFIGURED' | 'TIMEOUT_FALLBACK' | 'ERROR_FALLBACK' | 'SKIPPED';
  keyRequirements: KeyRequirementCard[];
  applicableConditions: string[];
  exceptions: string[];
  safetyNotes: string[];
  citations: RegulationCitation[];
  attachments?: Array<{
    id: string;
    pcode: string;
    articleNo: string;
    title: string;
    officialUrl: string;
    effectiveDate: string | null;
    parseStatus: string;
    parseNote: string;
  }>;
  scheduleEntries?: Array<{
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
    reviewStatus: ScheduleReviewStatus;
  }>;
  crossLawChecks?: CrossLawReferenceCheck[];
  comparisonDiff?: ArticleComparisonDiff | null;
  highlights: RegulationHighlight[];
  clarificationOptions: ClarificationOption[];
  verificationStatus: VerificationStatus;
  verificationNotes: string[];
  knowledgeBaseVersion: string;
  lastSyncedAt: string | null;
  asOfDate?: string;
  queryMode?: QueryMode;
  responseTime: number;
  tokenUsage?: TokenUsageInfo;
  ragLayers?: {
    intentType: QueryIntentType;
    detectedTopic: string;
    workType: string | null;
    equipmentName: string | null;
    prioritizedPcodes: string[];
    expandedRetrieval: boolean;
    secondPassReformulated?: boolean;
  };
  intentAnalysis?: {
    workType: string;
    topic: string;
    targetObject: string | null;
    queryPurpose: string;
    numericRequired: boolean;
    numericDimension: string | null;
    expectedUnits: string[];
    applicableConditions: string[];
    expandedSynonyms: Array<{ from: string; to: string }>;
  };
  directMatchStatus?: 'DIRECT_MATCH' | 'PARTIAL_TOPIC_ONLY' | 'NO_DIRECT_RULE';
  noDirectRuleGuidance?: {
    missingDetail: string;
    relatedRegulationNote: string;
    ownerSpecNote: string;
    generalSafetyAdvice: string;
    clarificationPrompt: string;
  } | null;
  disclaimer: string;
}

export interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  all<T = Record<string, unknown>>(): Promise<{ results?: T[] }>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<{ meta?: { changes?: number } }>;
}

export interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatementLike;
}

export interface R2ObjectBodyLike {
  key: string;
  size: number;
  etag?: string;
  httpMetadata?: {
    contentType?: string;
    cacheControl?: string;
  };
  customMetadata?: Record<string, string>;
  body: ReadableStream<Uint8Array>;
  arrayBuffer(): Promise<ArrayBuffer>;
}

export interface R2ListResultLike {
  objects: Array<{ key: string; size: number; uploaded?: Date }>;
  truncated: boolean;
  cursor?: string;
}

export interface R2BucketLike {
  get(key: string): Promise<R2ObjectBodyLike | null>;
  put(
    key: string,
    value: ArrayBuffer | ArrayBufferView | ReadableStream<Uint8Array> | string,
    options?: {
      httpMetadata?: { contentType?: string; cacheControl?: string };
      customMetadata?: Record<string, string>;
    }
  ): Promise<unknown>;
  delete(keys: string | string[]): Promise<void>;
  list(options?: { prefix?: string; cursor?: string; limit?: number }): Promise<R2ListResultLike>;
}

export interface WorkerEnv {
  DB: D1DatabaseLike;
  PHOTOS_BUCKET?: R2BucketLike;
  ENVIRONMENT?: string;
  ALLOWED_ORIGINS?: string;
  LLM_PROVIDER?: string;
  LLM_MODEL?: string;
  LLM_API_BASE_URL?: string;
  LLM_API_KEY?: string;
  LLM_TIMEOUT_MS?: string;
  LLM_MAX_TOKENS?: string;
  MAX_QUERY_LENGTH?: string;
  RATE_LIMIT_MAX_REQUESTS?: string;
  RATE_LIMIT_WINDOW_SEC?: string;
  ADMIN_API_TOKEN?: string;
  DEMO_PHOTO_API_TOKEN?: string;
  PHOTO_MAX_SIZE_BYTES?: string;
  PHOTO_UPLOAD_RATE_LIMIT?: string;
  PHOTO_UPLOAD_WINDOW_SEC?: string;
  QUERY_LOG_RETENTION_DAYS?: string;
}

export type EffectiveStatus =
  | 'EFFECTIVE'
  | 'NOT_YET_EFFECTIVE'
  | 'ABOLISHED'
  | 'PENDING_CONFIRMATION';

export type ReviewStatus = 'VERIFIED' | 'PENDING_REVIEW' | 'REJECTED';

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
  verified_by: string | null;
  verified_at: string | null;
  source_type: string;
  official_url?: string;
  effective_status?: EffectiveStatus;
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
  highlights: RegulationHighlight[];
  clarificationOptions: ClarificationOption[];
  verificationStatus: VerificationStatus;
  verificationNotes: string[];
  knowledgeBaseVersion: string;
  lastSyncedAt: string | null;
  responseTime: number;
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

export interface WorkerEnv {
  DB: D1DatabaseLike;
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
}

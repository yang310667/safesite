import type { D1DatabaseLike } from '../types';
import type {
  EvalCaseDefinition,
  EvalRunSummary,
  SingleEvalResult,
} from '../services/aiEvalEngine';

interface EvalCaseRow {
  id: string;
  bank_version: string;
  category: string;
  question_type: string;
  question: string;
  as_of_date: string;
  query_mode: string;
  expected_status: string;
  expected_article_status: string;
  official_answer: string;
  required_citations_json: string;
  required_numbers_json: string;
  required_conditions_json: string;
  required_exceptions_json: string;
  forbidden_phrases_json: string;
  official_source_url: string;
  difficulty: string;
  review_status: string;
  is_quick_regression: number;
}

interface EvalRunRow {
  id: string;
  run_label: string;
  scope: string;
  llm_model: string;
  prompt_version: string;
  kb_version: string;
  retrieval_strategy_version: string;
  eval_bank_version: string;
  total_cases: number;
  passed_cases: number;
  failed_cases: number;
  needs_review_cases: number;
  pass_rate: number;
  avg_score: number;
  citation_accuracy_rate: number;
  numeric_accuracy_rate: number;
  critical_failure_count: number;
  avg_response_ms: number;
  p95_response_ms: number;
  total_tokens: number;
  estimated_cost_usd: number;
  is_simulated: number;
  status: string;
  started_at: string;
  completed_at: string | null;
  notes: string;
}

interface EvalResultRow {
  id: string;
  run_id: string;
  case_id: string;
  category: string;
  question: string;
  as_of_date: string;
  actual_status: string;
  actual_answer: string;
  actual_answer_mode: string;
  actual_citations_json: string;
  dimension_scores_json: string;
  normalized_weights_json: string;
  total_score: number;
  citation_passed: number;
  numeric_passed: number;
  numeric_applicable: number;
  critical_failures_json: string;
  outcome: string;
  failure_reasons_json: string;
  improvement_suggestion: string;
  response_time_ms: number;
  prompt_tokens: number;
  completion_tokens: number;
  evaluated_at: string;
}

function mapCaseRow(r: EvalCaseRow): EvalCaseDefinition {
  return {
    id: r.id,
    bankVersion: r.bank_version,
    category: r.category,
    questionType: r.question_type,
    question: r.question,
    asOfDate: r.as_of_date,
    queryMode: r.query_mode as EvalCaseDefinition['queryMode'],
    expectedStatus: r.expected_status as EvalCaseDefinition['expectedStatus'],
    expectedArticleStatus: r.expected_article_status as EvalCaseDefinition['expectedArticleStatus'],
    officialAnswer: r.official_answer,
    requiredCitations: JSON.parse(r.required_citations_json || '[]'),
    requiredNumbers: JSON.parse(r.required_numbers_json || '[]'),
    requiredConditions: JSON.parse(r.required_conditions_json || '[]'),
    requiredExceptions: JSON.parse(r.required_exceptions_json || '[]'),
    forbiddenPhrases: JSON.parse(r.forbidden_phrases_json || '[]'),
    officialSourceUrl: r.official_source_url,
    difficulty: r.difficulty as EvalCaseDefinition['difficulty'],
    reviewStatus: r.review_status as EvalCaseDefinition['reviewStatus'],
    isQuickRegression: r.is_quick_regression === 1,
  };
}

function mapRunRow(r: EvalRunRow): EvalRunSummary {
  return {
    id: r.id,
    runLabel: r.run_label,
    scope: r.scope as EvalRunSummary['scope'],
    llmModel: r.llm_model,
    promptVersion: r.prompt_version,
    kbVersion: r.kb_version,
    retrievalStrategyVersion: r.retrieval_strategy_version,
    evalBankVersion: r.eval_bank_version,
    totalCases: r.total_cases,
    passedCases: r.passed_cases,
    failedCases: r.failed_cases,
    needsReviewCases: r.needs_review_cases,
    passRate: r.pass_rate,
    avgScore: r.avg_score,
    citationAccuracyRate: r.citation_accuracy_rate,
    numericAccuracyRate: r.numeric_accuracy_rate,
    criticalFailureCount: r.critical_failure_count,
    avgResponseMs: r.avg_response_ms,
    p95ResponseMs: r.p95_response_ms,
    totalTokens: r.total_tokens,
    estimatedCostUsd: r.estimated_cost_usd,
    isSimulated: r.is_simulated === 1,
    status: r.status as EvalRunSummary['status'],
    startedAt: r.started_at,
    completedAt: r.completed_at ?? r.started_at,
    notes: r.notes,
  };
}

function mapResultRow(r: EvalResultRow): SingleEvalResult {
  return {
    id: r.id,
    runId: r.run_id,
    caseId: r.case_id,
    category: r.category,
    question: r.question,
    asOfDate: r.as_of_date,
    actualStatus: r.actual_status,
    actualAnswer: r.actual_answer,
    actualAnswerMode: r.actual_answer_mode,
    actualCitations: JSON.parse(r.actual_citations_json || '[]'),
    dimensionScores: JSON.parse(r.dimension_scores_json || '{}'),
    normalizedWeights: JSON.parse(r.normalized_weights_json || '{}'),
    totalScore: r.total_score,
    citationPassed: r.citation_passed === 1,
    numericPassed: r.numeric_passed === 1,
    numericApplicable: r.numeric_applicable === 1,
    criticalFailures: JSON.parse(r.critical_failures_json || '[]'),
    outcome: r.outcome as SingleEvalResult['outcome'],
    failureReasons: JSON.parse(r.failure_reasons_json || '[]'),
    improvementSuggestion: r.improvement_suggestion,
    responseTimeMs: r.response_time_ms,
    promptTokens: r.prompt_tokens,
    completionTokens: r.completion_tokens,
    evaluatedAt: r.evaluated_at,
  };
}

export class D1AiEvalRepository {
  constructor(private readonly db: D1DatabaseLike) {}

  async listCases(params?: {
    category?: string;
    difficulty?: string;
    quickOnly?: boolean;
    caseId?: string;
  }): Promise<EvalCaseDefinition[]> {
    const conds: string[] = [];
    const binds: (string | number)[] = [];
    let idx = 1;
    if (params?.caseId) {
      conds.push(`id = ?${idx++}`);
      binds.push(params.caseId);
    }
    if (params?.category) {
      conds.push(`category = ?${idx++}`);
      binds.push(params.category);
    }
    if (params?.difficulty) {
      conds.push(`difficulty = ?${idx++}`);
      binds.push(params.difficulty);
    }
    if (params?.quickOnly) {
      conds.push(`is_quick_regression = 1`);
    }
    const where = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';
    const res = await this.db
      .prepare(`SELECT * FROM ai_eval_cases ${where} ORDER BY id ASC`)
      .bind(...binds)
      .all<EvalCaseRow>();
    return (res.results ?? []).map(mapCaseRow);
  }

  async listRuns(includeSimulated = true): Promise<EvalRunSummary[]> {
    const where = includeSimulated ? '' : 'WHERE is_simulated = 0';
    const res = await this.db
      .prepare(`SELECT * FROM ai_eval_runs ${where} ORDER BY started_at DESC`)
      .all<EvalRunRow>();
    return (res.results ?? []).map(mapRunRow);
  }

  async getRunById(runId: string): Promise<EvalRunSummary | null> {
    const row = await this.db
      .prepare('SELECT * FROM ai_eval_runs WHERE id = ?1')
      .bind(runId)
      .first<EvalRunRow>();
    return row ? mapRunRow(row) : null;
  }

  async listResultsByRun(runId: string): Promise<SingleEvalResult[]> {
    const res = await this.db
      .prepare('SELECT * FROM ai_eval_results WHERE run_id = ?1 ORDER BY case_id ASC')
      .bind(runId)
      .all<EvalResultRow>();
    return (res.results ?? []).map(mapResultRow);
  }

  async saveRunAndResults(run: EvalRunSummary, results: SingleEvalResult[]): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO ai_eval_runs (
          id, run_label, scope, llm_model, prompt_version, kb_version, retrieval_strategy_version,
          eval_bank_version, total_cases, passed_cases, failed_cases, needs_review_cases,
          pass_rate, avg_score, citation_accuracy_rate, numeric_accuracy_rate, critical_failure_count,
          avg_response_ms, p95_response_ms, total_tokens, estimated_cost_usd, is_simulated,
          status, started_at, completed_at, notes
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23, ?24, ?25, ?26)`
      )
      .bind(
        run.id,
        run.runLabel,
        run.scope,
        run.llmModel,
        run.promptVersion,
        run.kbVersion,
        run.retrievalStrategyVersion,
        run.evalBankVersion,
        run.totalCases,
        run.passedCases,
        run.failedCases,
        run.needsReviewCases,
        run.passRate,
        run.avgScore,
        run.citationAccuracyRate,
        run.numericAccuracyRate,
        run.criticalFailureCount,
        run.avgResponseMs,
        run.p95ResponseMs,
        run.totalTokens,
        run.estimatedCostUsd,
        run.isSimulated ? 1 : 0,
        run.status,
        run.startedAt,
        run.completedAt,
        run.notes
      )
      .run();

    for (const r of results) {
      await this.db
        .prepare(
          `INSERT INTO ai_eval_results (
            id, run_id, case_id, category, question, as_of_date, actual_status, actual_answer,
            actual_answer_mode, actual_citations_json, dimension_scores_json, normalized_weights_json,
            total_score, citation_passed, numeric_passed, numeric_applicable, critical_failures_json,
            outcome, failure_reasons_json, improvement_suggestion, response_time_ms,
            prompt_tokens, completion_tokens, evaluated_at
          ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23, ?24)`
        )
        .bind(
          r.id,
          r.runId,
          r.caseId,
          r.category,
          r.question,
          r.asOfDate,
          r.actualStatus,
          r.actualAnswer,
          r.actualAnswerMode,
          JSON.stringify(r.actualCitations),
          JSON.stringify(r.dimensionScores),
          JSON.stringify(r.normalizedWeights),
          r.totalScore,
          r.citationPassed ? 1 : 0,
          r.numericPassed ? 1 : 0,
          r.numericApplicable ? 1 : 0,
          JSON.stringify(r.criticalFailures),
          r.outcome,
          JSON.stringify(r.failureReasons),
          r.improvementSuggestion,
          r.responseTimeMs,
          r.promptTokens,
          r.completionTokens,
          r.evaluatedAt
        )
        .run();
    }
  }
}

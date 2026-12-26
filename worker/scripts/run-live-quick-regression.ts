/**
 * SafeSite Day 9 — Real Live 15-Case Quick Regression Runner
 * Calls the LIVE deployed Cloudflare Worker (Real D1 + Real OpenAI gpt-4o-mini),
 * evaluates EVERY response using the exact programmatic `evaluateSingleResponse` engine
 * (NEVER relaxing critical failure rules or altering official answers),
 * and outputs both JSON report and D1 SQL persistence migration (is_simulated = 0).
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  computePercentile,
  estimateOpenAiCostUsd,
  EVAL_PROMPT_VERSION,
  EVAL_RETRIEVAL_VERSION,
  evaluateSingleResponse,
  type EvalCaseDefinition,
  type EvalRunSummary,
  type SingleEvalResult,
} from '../src/services/aiEvalEngine';
import type { RegulationQueryResponse } from '../src/types';

const WORKER_BASE = (
  process.env.SAFESITE_WORKER_URL || 'https://safesite-regulation-worker.yanglo100379.workers.dev'
).replace(/\/+$/, '');

function sqlStr(v: string | null | undefined): string {
  if (v === null || v === undefined) return 'NULL';
  return `'${String(v).replace(/'/g, "''")}'`;
}

async function fetchWithTimeout<T>(url: string, init: RequestInit, timeoutMs = 28000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { ...init, signal: controller.signal });
    const data = (await resp.json()) as T;
    if (!resp.ok && resp.status !== 400) {
      throw new Error(`HTTP ${resp.status}: ${JSON.stringify(data).slice(0, 180)}`);
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const rootDir = path.resolve(process.cwd());
  const casesPath = path.join(rootDir, 'worker/data/day9-eval-cases.json');
  const parsed = JSON.parse(fs.readFileSync(casesPath, 'utf8')) as {
    bankVersion: string;
    cases: EvalCaseDefinition[];
  };
  const allCases = parsed.cases.map((c) => ({ ...c, bankVersion: c.bankVersion || parsed.bankVersion }));
  const quickCases = allCases.filter((c) => c.isQuickRegression);

  console.log(`[Day 9 Live Eval] Target Worker: ${WORKER_BASE}`);
  console.log(`[Day 9 Live Eval] Quick Regression Cases: ${quickCases.length}`);

  const health = await fetchWithTimeout<{
    status: string;
    llmConfigured: boolean;
    regulations: Array<{ pcode: string; modifiedDate: string | null }>;
  }>(`${WORKER_BASE}/api/health`, { method: 'GET' });

  const kbVersion = (health.regulations || [])
    .map((r) => `${r.pcode}:${r.modifiedDate ?? 'N/A'}`)
    .join(' | ');
  console.log(`[Day 9 Live Eval] Worker Health: ${health.status}, llmConfigured=${health.llmConfigured}`);

  const startedAt = new Date().toISOString();
  const tsTag = startedAt.replace(/[-:T.Z]/g, '').slice(0, 14);
  const runId = `RUN-REAL-QUICK-${tsTag}`;
  const results: SingleEvalResult[] = new Array(quickCases.length);

  let cursor = 0;
  const concurrency = 2;
  const maxRetries = 1;

  async function workerLoop() {
    while (cursor < quickCases.length) {
      const idx = cursor++;
      const tc = quickCases[idx];
      let response: RegulationQueryResponse | null = null;
      let lastErr: unknown = null;

      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
          response = await fetchWithTimeout<RegulationQueryResponse>(
            `${WORKER_BASE}/api/regulations/query`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                query: tc.question,
                asOfDate: tc.asOfDate,
                queryMode: tc.queryMode,
              }),
            },
            28000
          );
          break;
        } catch (err) {
          lastErr = err;
          await new Promise((r) => setTimeout(r, 800));
        }
      }

      if (!response) {
        results[idx] = {
          id: `RES-${runId}-${tc.id}`,
          runId,
          caseId: tc.id,
          category: tc.category,
          question: tc.question,
          asOfDate: tc.asOfDate,
          actualStatus: 'error',
          actualAnswer: `執行失敗：${lastErr instanceof Error ? lastErr.message : String(lastErr)}`,
          actualAnswerMode: 'REFUSED',
          actualCitations: [],
          dimensionScores: { citation: 0, numeric: null, conditions: null, version: 0, clarity: 0 },
          normalizedWeights: { citation: 45, numeric: 0, conditions: 0, version: 35, clarity: 20 },
          totalScore: 0,
          citationPassed: false,
          numericPassed: false,
          numericApplicable: tc.requiredNumbers.length > 0,
          criticalFailures: [],
          outcome: 'FAIL',
          failureReasons: [`連線或逾時失敗：${lastErr instanceof Error ? lastErr.message : '未知錯誤'}`],
          improvementSuggestion: '檢查 Cloudflare Worker 連線與 OpenAI API 逾時設定。',
          responseTimeMs: 0,
          promptTokens: 0,
          completionTokens: 0,
          evaluatedAt: new Date().toISOString(),
        };
      } else {
        results[idx] = evaluateSingleResponse({
          runId,
          testCase: tc,
          response,
        });
      }

      const r = results[idx];
      console.log(
        `  [${String(idx + 1).padStart(2, '0')}/${quickCases.length}] ${tc.id} (${tc.category}) => ${r.outcome} | score=${r.totalScore} | crit=${r.criticalFailures.map((c) => c.code).join(',') || 'none'} | ${r.responseTimeMs}ms | mode=${r.actualAnswerMode}`
      );
      await new Promise((res) => setTimeout(res, 350));
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => workerLoop()));

  const completedAt = new Date().toISOString();
  const totalCases = results.length;
  const passedCases = results.filter((r) => r.outcome === 'PASS').length;
  const failedCases = results.filter((r) => r.outcome === 'FAIL').length;
  const needsReviewCases = results.filter((r) => r.outcome === 'NEEDS_HUMAN_REVIEW').length;
  const passRate = Number(((passedCases / totalCases) * 100).toFixed(1));
  const avgScore = Number((results.reduce((s, r) => s + r.totalScore, 0) / totalCases).toFixed(1));
  const citationAccuracyRate = Number(
    ((results.filter((r) => r.citationPassed).length / totalCases) * 100).toFixed(1)
  );
  const numApp = results.filter((r) => r.numericApplicable);
  const numericAccuracyRate =
    numApp.length > 0
      ? Number(((numApp.filter((r) => r.numericPassed).length / numApp.length) * 100).toFixed(1))
      : 100;
  const criticalFailureCount = results.reduce((s, r) => s + r.criticalFailures.length, 0);
  const latencies = results.map((r) => r.responseTimeMs);
  const avgResponseMs = Math.round(latencies.reduce((s, n) => s + n, 0) / latencies.length);
  const p95ResponseMs = computePercentile(latencies, 95);
  const promptTokens = results.reduce((s, r) => s + r.promptTokens, 0);
  const completionTokens = results.reduce((s, r) => s + r.completionTokens, 0);
  const totalTokens = promptTokens + completionTokens;
  const estimatedCostUsd = estimateOpenAiCostUsd(promptTokens, completionTokens);

  const run: EvalRunSummary = {
    id: runId,
    runLabel: 'Day 9 線上真實快速回歸（15 題 · gpt-4o-mini）',
    scope: 'QUICK_REGRESSION',
    llmModel: health.llmConfigured ? 'gpt-4o-mini' : 'RULE_BASED_NO_LLM_KEY',
    promptVersion: EVAL_PROMPT_VERSION,
    kbVersion,
    retrievalStrategyVersion: EVAL_RETRIEVAL_VERSION,
    evalBankVersion: quickCases[0]?.bankVersion || 'EVAL-BANK-2026.12-v1.0',
    totalCases,
    passedCases,
    failedCases,
    needsReviewCases,
    passRate,
    avgScore,
    citationAccuracyRate,
    numericAccuracyRate,
    criticalFailureCount,
    avgResponseMs,
    p95ResponseMs,
    totalTokens,
    estimatedCostUsd,
    isSimulated: false,
    status: results.some((r) => r.actualStatus === 'error') ? 'PARTIAL_FAILED' : 'COMPLETED',
    startedAt,
    completedAt,
    notes: `針對正式線上 Cloudflare Worker (${WORKER_BASE}) + 正式 D1 + OpenAI gpt-4o-mini 執行之真實 15 題核心快速回歸測試（零修改標準答案、零放寬重大錯誤判定）。`,
  };

  // Save authentic JSON report
  const reportPath = path.join(rootDir, 'worker/data/day9-real-quick-regression-report.json');
  fs.writeFileSync(reportPath, JSON.stringify({ run, results }, null, 2), 'utf8');

  // Generate append-only Migration 0014 SQL to persist authentic real run (is_simulated = 0) into D1
  const sqlLines: string[] = [
    '-- SafeSite Day 9 Migration 0014: Persist Authentic Live 15-Case Quick Regression Run (is_simulated = 0)',
    '-- Append-only: NEVER overwrites or deletes historical runs.',
    '',
    `INSERT OR IGNORE INTO ai_eval_runs (`,
    `  id, run_label, scope, llm_model, prompt_version, kb_version, retrieval_strategy_version,`,
    `  eval_bank_version, total_cases, passed_cases, failed_cases, needs_review_cases,`,
    `  pass_rate, avg_score, citation_accuracy_rate, numeric_accuracy_rate, critical_failure_count,`,
    `  avg_response_ms, p95_response_ms, total_tokens, estimated_cost_usd, is_simulated,`,
    `  status, started_at, completed_at, notes`,
    `) VALUES (`,
    `  ${sqlStr(run.id)}, ${sqlStr(run.runLabel)}, ${sqlStr(run.scope)}, ${sqlStr(run.llmModel)},`,
    `  ${sqlStr(run.promptVersion)}, ${sqlStr(run.kbVersion)}, ${sqlStr(run.retrievalStrategyVersion)},`,
    `  ${sqlStr(run.evalBankVersion)}, ${run.totalCases}, ${run.passedCases}, ${run.failedCases}, ${run.needsReviewCases},`,
    `  ${run.passRate}, ${run.avgScore}, ${run.citationAccuracyRate}, ${run.numericAccuracyRate}, ${run.criticalFailureCount},`,
    `  ${run.avgResponseMs}, ${run.p95ResponseMs}, ${run.totalTokens}, ${run.estimatedCostUsd}, 0,`,
    `  ${sqlStr(run.status)}, ${sqlStr(run.startedAt)}, ${sqlStr(run.completedAt)}, ${sqlStr(run.notes)}`,
    `);`,
    '',
  ];

  for (const r of results) {
    sqlLines.push(
      `INSERT OR IGNORE INTO ai_eval_results (`,
      `  id, run_id, case_id, category, question, as_of_date, actual_status, actual_answer,`,
      `  actual_answer_mode, actual_citations_json, dimension_scores_json, normalized_weights_json,`,
      `  total_score, citation_passed, numeric_passed, numeric_applicable, critical_failures_json,`,
      `  outcome, failure_reasons_json, improvement_suggestion, response_time_ms,`,
      `  prompt_tokens, completion_tokens, evaluated_at`,
      `) VALUES (`,
      `  ${sqlStr(r.id)}, ${sqlStr(r.runId)}, ${sqlStr(r.caseId)}, ${sqlStr(r.category)},`,
      `  ${sqlStr(r.question)}, ${sqlStr(r.asOfDate)}, ${sqlStr(r.actualStatus)}, ${sqlStr(r.actualAnswer)},`,
      `  ${sqlStr(r.actualAnswerMode)}, ${sqlStr(JSON.stringify(r.actualCitations))},`,
      `  ${sqlStr(JSON.stringify(r.dimensionScores))}, ${sqlStr(JSON.stringify(r.normalizedWeights))},`,
      `  ${r.totalScore}, ${r.citationPassed ? 1 : 0}, ${r.numericPassed ? 1 : 0}, ${r.numericApplicable ? 1 : 0},`,
      `  ${sqlStr(JSON.stringify(r.criticalFailures))}, ${sqlStr(r.outcome)},`,
      `  ${sqlStr(JSON.stringify(r.failureReasons))}, ${sqlStr(r.improvementSuggestion)},`,
      `  ${r.responseTimeMs}, ${r.promptTokens}, ${r.completionTokens}, ${sqlStr(r.evaluatedAt)}`,
      `);`
    );
  }

  const sqlPath = path.join(rootDir, 'worker/migrations/0014_day9_real_quick_regression_run.sql');
  fs.writeFileSync(sqlPath, sqlLines.join('\n') + '\n', 'utf8');

  console.log('\n=== REAL QUICK REGRESSION SUMMARY ===');
  console.log(JSON.stringify(run, null, 2));
  console.log(`Saved JSON report -> ${reportPath}`);
  console.log(`Saved D1 Migration -> ${sqlPath}`);
}

main().catch((err) => {
  console.error('[Day 9 Live Eval] Fatal error:', err);
  process.exit(1);
});

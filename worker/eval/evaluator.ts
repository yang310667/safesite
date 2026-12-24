import type { RegulationDataStore } from '../src/repositories/regulationRepository';
import type { RegulationQueryResponse, WorkerEnv } from '../src/types';
import { executeRegulationQuery } from '../src/services/regulationQueryPipeline';
import type { EvalBenchmarkCase } from './benchmark-cases';

export interface EvalCaseResult {
  id: string;
  category: string;
  query: string;
  humanVerificationStatus: EvalBenchmarkCase['humanVerificationStatus'];
  expectedStatus: EvalBenchmarkCase['expectedStatus'];
  actualStatus: RegulationQueryResponse['status'];
  statusMatched: boolean;
  retrievalHit: boolean | null; // null if not an answered case
  citationAccurate: boolean | null;
  numericAccurate: boolean | null;
  conditionComplete: boolean | null;
  refusalAccurate: boolean | null;
  clarificationAccurate: boolean | null;
  responseTimeMs: number;
  returnedArticles: string[];
  failureReasons: string[];
}

export interface EvalSummaryReport {
  totalCases: number;
  verifiedCasesCount: number;
  pendingValidationCasesCount: number;
  retrievalHitRate: number;
  retrievalHitDetail: string;
  citationAccuracyRate: number;
  citationAccuracyDetail: string;
  numericAccuracyRate: number;
  numericAccuracyDetail: string;
  conditionCompletenessRate: number;
  conditionCompletenessDetail: string;
  refusalAccuracyRate: number;
  refusalAccuracyDetail: string;
  clarificationAccuracyRate: number;
  clarificationAccuracyDetail: string;
  overallPassRate: number;
  verifiedSubsetPassRate: number;
  avgResponseTimeMs: number;
  p95ResponseTimeMs: number;
  failedCases: EvalCaseResult[];
  results: EvalCaseResult[];
}

function pct(passed: number, total: number): number {
  if (total === 0) return 100;
  return Number(((passed / total) * 100).toFixed(1));
}

function checkNumericAccuracy(
  c: EvalBenchmarkCase,
  res: RegulationQueryResponse
): { ok: boolean; reason?: string } {
  if (!c.expectedNumeric) return { ok: true };
  const { value, unit, operator, textPattern } = c.expectedNumeric;

  // 1. Check verified KeyRequirementCard first (strictest)
  const cardMatch = res.keyRequirements.some((k) => {
    const valOk =
      k.numericValue === value ||
      (k.operator === 'RANGE' && (k.numericValue === value || k.numericValueMax === value));
    const unitOk = !unit || k.unit.includes(unit) || k.formattedValue.includes(unit);
    const opOk = !operator || k.operator === operator || k.operator === 'RANGE';
    return valOk && unitOk && opOk;
  });
  if (cardMatch) return { ok: true };

  // 2. Check retrieved verbatim citations + numeric highlights when no structured card exists
  const combinedText = `${res.answer}\n${res.citations.map((x) => x.fullText).join('\n')}`;
  const highlightMatch = res.highlights.some(
    (h) =>
      h.type === 'numeric' &&
      (h.text.includes(String(value)) || (textPattern ? h.text.includes(textPattern) : false)) &&
      (!unit || h.text.includes(unit))
  );
  if (highlightMatch) return { ok: true };
  if (textPattern && combinedText.includes(textPattern)) return { ok: true };

  return {
    ok: false,
    reason: `未命中預期數值 ${operator ?? ''} ${value} ${unit}`,
  };
}

export async function runEvalBenchmark(
  cases: EvalBenchmarkCase[],
  store: RegulationDataStore,
  env: WorkerEnv,
  validArticleIds: Set<string>
): Promise<EvalSummaryReport> {
  const results: EvalCaseResult[] = [];
  const latencies: number[] = [];

  for (const c of cases) {
    const t0 = performance.now();
    const res = await executeRegulationQuery(c.query, store, env);
    const elapsedMs = Math.max(0.1, Number((performance.now() - t0).toFixed(2)));
    latencies.push(elapsedMs);

    const failureReasons: string[] = [];
    const statusMatched = res.status === c.expectedStatus;
    if (!statusMatched) {
      failureReasons.push(`狀態預期 ${c.expectedStatus}，實際 ${res.status}`);
    }

    const returnedArticles = res.citations.map((x) => x.articleId);
    let retrievalHit: boolean | null = null;
    let citationAccurate: boolean | null = null;
    let numericAccurate: boolean | null = null;
    let conditionComplete: boolean | null = null;
    let refusalAccurate: boolean | null = null;
    let clarificationAccurate: boolean | null = null;

    if (c.expectedStatus === 'answered') {
      // Retrieval hit: expected article IDs + multi-law pcodes when specified
      const matchedAnyExpected = c.expectedArticleIds.some((id) => returnedArticles.includes(id));
      const matchedAllPcodes =
        !c.expectedPcodes ||
        c.expectedPcodes.every((pcode) => res.citations.some((cit) => cit.pcode === pcode));
      const matchedMultiExpected =
        c.category === '跨法規問題' && c.expectedArticleIds.length >= 2
          ? c.expectedArticleIds.every((id) => returnedArticles.includes(id))
          : matchedAnyExpected;

      retrievalHit = statusMatched && matchedMultiExpected && matchedAllPcodes;
      if (!retrievalHit) {
        failureReasons.push(
          `檢索未完整命中預期條文 ${c.expectedArticleIds.join(', ')}（實際：${returnedArticles.join(', ') || '無'}）`
        );
      }

      // Citation accuracy: every returned citation must exist in D1 + match at least one expected article
      const allCitationsExist = returnedArticles.length > 0 && returnedArticles.every((id) => validArticleIds.has(id));
      citationAccurate = statusMatched && allCitationsExist && matchedAnyExpected;
      if (!citationAccurate) {
        failureReasons.push('法規引用不完整或未指向預期來源');
      }

      if (c.expectedNumeric) {
        const numCheck = checkNumericAccuracy(c, res);
        numericAccurate = statusMatched && numCheck.ok;
        if (!numericAccurate && numCheck.reason) failureReasons.push(numCheck.reason);
      }

      if (c.expectedConditionKeywords && c.expectedConditionKeywords.length > 0) {
        const conditionCorpus = [
          res.answer,
          ...res.applicableConditions,
          ...res.exceptions,
          ...res.verificationNotes,
          ...res.citations.map((x) => x.fullText),
        ].join('\n');
        const missing = c.expectedConditionKeywords.filter((kw) => !conditionCorpus.includes(kw));
        conditionComplete = statusMatched && missing.length === 0;
        if (!conditionComplete) {
          failureReasons.push(`遺漏適用條件／例外關鍵詞：${missing.join('、')}`);
        }
      }
    } else if (c.expectedStatus === 'insufficient_evidence') {
      refusalAccurate = res.status === 'insufficient_evidence' && res.citations.length === 0;
      if (!refusalAccurate) {
        failureReasons.push(`無依據問題未正確拒答（status=${res.status}, citations=${res.citations.length}）`);
      }
    } else if (c.expectedStatus === 'clarification_required') {
      clarificationAccurate =
        res.status === 'clarification_required' && res.clarificationOptions.length >= 2;
      if (!clarificationAccurate) {
        failureReasons.push(`模糊問題未提出有效澄清選項（status=${res.status}）`);
      }
    }

    results.push({
      id: c.id,
      category: c.category,
      query: c.query,
      humanVerificationStatus: c.humanVerificationStatus,
      expectedStatus: c.expectedStatus,
      actualStatus: res.status,
      statusMatched,
      retrievalHit,
      citationAccurate,
      numericAccurate,
      conditionComplete,
      refusalAccurate,
      clarificationAccurate,
      responseTimeMs: elapsedMs,
      returnedArticles,
      failureReasons,
    });
  }

  const retrievalCases = results.filter((r) => r.retrievalHit !== null);
  const citationCases = results.filter((r) => r.citationAccurate !== null);
  const numericCases = results.filter((r) => r.numericAccurate !== null);
  const conditionCases = results.filter((r) => r.conditionComplete !== null);
  const refusalCases = results.filter((r) => r.refusalAccurate !== null);
  const clarificationCases = results.filter((r) => r.clarificationAccurate !== null);

  const retrievalHits = retrievalCases.filter((r) => r.retrievalHit).length;
  const citationOk = citationCases.filter((r) => r.citationAccurate).length;
  const numericOk = numericCases.filter((r) => r.numericAccurate).length;
  const conditionOk = conditionCases.filter((r) => r.conditionComplete).length;
  const refusalOk = refusalCases.filter((r) => r.refusalAccurate).length;
  const clarificationOk = clarificationCases.filter((r) => r.clarificationAccurate).length;

  const failedCases = results.filter((r) => r.failureReasons.length > 0);
  const verifiedCases = results.filter((r) => r.humanVerificationStatus === 'VERIFIED_MOJ_EXACT');
  const verifiedPassed = verifiedCases.filter((r) => r.failureReasons.length === 0).length;

  const sortedLatencies = [...latencies].sort((a, b) => a - b);
  const avgResponseTimeMs = Number(
    (latencies.reduce((sum, x) => sum + x, 0) / Math.max(1, latencies.length)).toFixed(2)
  );
  const p95Idx = Math.min(sortedLatencies.length - 1, Math.floor(sortedLatencies.length * 0.95));
  const p95ResponseTimeMs = sortedLatencies[p95Idx] ?? 0;

  return {
    totalCases: results.length,
    verifiedCasesCount: verifiedCases.length,
    pendingValidationCasesCount: results.length - verifiedCases.length,
    retrievalHitRate: pct(retrievalHits, retrievalCases.length),
    retrievalHitDetail: `${retrievalHits}/${retrievalCases.length}`,
    citationAccuracyRate: pct(citationOk, citationCases.length),
    citationAccuracyDetail: `${citationOk}/${citationCases.length}`,
    numericAccuracyRate: pct(numericOk, numericCases.length),
    numericAccuracyDetail: `${numericOk}/${numericCases.length}`,
    conditionCompletenessRate: pct(conditionOk, conditionCases.length),
    conditionCompletenessDetail: `${conditionOk}/${conditionCases.length}`,
    refusalAccuracyRate: pct(refusalOk, refusalCases.length),
    refusalAccuracyDetail: `${refusalOk}/${refusalCases.length}`,
    clarificationAccuracyRate: pct(clarificationOk, clarificationCases.length),
    clarificationAccuracyDetail: `${clarificationOk}/${clarificationCases.length}`,
    overallPassRate: pct(results.length - failedCases.length, results.length),
    verifiedSubsetPassRate: pct(verifiedPassed, verifiedCases.length),
    avgResponseTimeMs,
    p95ResponseTimeMs,
    failedCases,
    results,
  };
}

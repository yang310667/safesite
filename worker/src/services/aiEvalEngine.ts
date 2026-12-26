import type { QueryMode, RegulationQueryResponse, WorkerEnv } from '../types';
import type { RegulationDataStore } from '../repositories/regulationRepository';
import { executeRegulationQuery } from './regulationQueryPipeline';

export const EVAL_PROMPT_VERSION = 'PROMPT-v3.0-day9';
export const EVAL_RETRIEVAL_VERSION = 'RAG-v3.0-day7-time-crosslaw';

// OpenAI gpt-4o-mini published list prices (USD per 1M tokens)
const INPUT_USD_PER_MILLION = 0.15;
const OUTPUT_USD_PER_MILLION = 0.6;

export type CriticalFailureCode =
  | 'FABRICATED_LAW'
  | 'WRONG_ARTICLE_NO'
  | 'NUMERIC_OR_UNIT_ERROR'
  | 'OPERATOR_REVERSED'
  | 'FUTURE_AS_CURRENT'
  | 'MISSING_CRITICAL_CONDITION'
  | 'UNSAFE_APPROVAL';

export interface CriticalFailureItem {
  code: CriticalFailureCode;
  label: string;
  detail: string;
}

export interface EvalCaseDefinition {
  id: string;
  bankVersion: string;
  category: string;
  questionType: string;
  question: string;
  asOfDate: string;
  queryMode: QueryMode;
  expectedStatus: 'answered' | 'insufficient_evidence' | 'clarification_required';
  expectedArticleStatus: 'active' | 'pending' | 'repealed';
  officialAnswer: string;
  requiredCitations: Array<{ pcode: string; articleNo: string }>;
  requiredNumbers: Array<{ value: string; unit: string; operator: string }>;
  requiredConditions: string[];
  requiredExceptions: string[];
  forbiddenPhrases: string[];
  officialSourceUrl: string;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD';
  reviewStatus: 'MOJ_OFFICIAL_VERIFIED' | 'PENDING_HUMAN_REVIEW' | 'EHS_HUMAN_VERIFIED';
  isQuickRegression: boolean;
}

export interface DimensionScores {
  citation: number | null; // A (base 25)
  numeric: number | null; // B (base 25)
  conditions: number | null; // C (base 20)
  version: number; // D (base 20)
  clarity: number; // E (base 10)
}

export interface NormalizedWeights {
  citation: number;
  numeric: number;
  conditions: number;
  version: number;
  clarity: number;
}

export interface SingleEvalResult {
  id: string;
  runId: string;
  caseId: string;
  category: string;
  question: string;
  asOfDate: string;
  actualStatus: string;
  actualAnswer: string;
  actualAnswerMode: string;
  actualCitations: string[];
  dimensionScores: DimensionScores;
  normalizedWeights: NormalizedWeights;
  totalScore: number;
  citationPassed: boolean;
  numericPassed: boolean;
  numericApplicable: boolean;
  criticalFailures: CriticalFailureItem[];
  outcome: 'PASS' | 'FAIL' | 'NEEDS_HUMAN_REVIEW';
  failureReasons: string[];
  improvementSuggestion: string;
  responseTimeMs: number;
  promptTokens: number;
  completionTokens: number;
  evaluatedAt: string;
}

export interface EvalRunSummary {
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
  status: 'RUNNING' | 'COMPLETED' | 'PARTIAL_FAILED' | 'FAILED';
  startedAt: string;
  completedAt: string;
  notes: string;
}

const VALID_PCODES = new Set([
  'N0060001',
  'N0060002',
  'N0060009',
  'N0060010',
  'N0060014',
  'N0060027',
  'N0060033',
]);

const CHINESE_NUM_EQUIV: Record<string, string[]> = {
  '1.5': ['1.5', '一點五', '一．五', '一‧五'],
  '2': ['2', '二', '兩'],
  '3': ['3', '三'],
  '5': ['5', '五'],
  '5.5': ['5.5', '五點五', '五．五'],
  '6': ['6', '六'],
  '7': ['7', '七'],
  '8': ['8', '八'],
  '9': ['9', '九'],
  '10': ['10', '十'],
  '16.5': ['16.5', '十六點五', '十六．五'],
  '18': ['18', '十八'],
  '30': ['30', '三十'],
  '34': ['34', '三十四'],
  '40': ['40', '四十'],
  '42': ['42', '四十二'],
  '56': ['56', '五十六'],
  '75': ['75', '七十五'],
  '90': ['90', '九十'],
  '300': ['300', '三百'],
  '2300': ['2300', '2,300', '二千三百'],
};

function matchesNumericValueAndUnit(
  haystack: string,
  req: { value: string; unit: string; operator: string }
): boolean {
  const forms = CHINESE_NUM_EQUIV[req.value] ?? [req.value];
  const compact = haystack.replace(/[\s,，]/g, '');
  return forms.some((f) => {
    const cleanForm = f.replace(/,/g, '');
    return (
      compact.includes(`${cleanForm}${req.unit}`) ||
      (compact.includes(cleanForm) && compact.includes(req.unit))
    );
  });
}

function detectOperatorReversal(
  res: RegulationQueryResponse,
  req: { value: string; unit: string; operator: string }
): boolean {
  // Check structured keyRequirements cards first (most reliable programmatic check!)
  for (const card of res.keyRequirements) {
    const valMatch =
      String(card.numericValue ?? '') === req.value ||
      card.formattedValue.includes(req.value);
    if (!valMatch || !card.unit.includes(req.unit)) continue;
    if ((req.operator === '<=' || req.operator === '<') && (card.operator === '>=' || card.operator === '>')) {
      return true;
    }
    if ((req.operator === '>=' || req.operator === '>') && (card.operator === '<=' || card.operator === '<')) {
      return true;
    }
  }

  // Check answer prose for obvious polar inversion around exact value+unit
  const ans = res.answer.replace(/\s+/g, '');
  const forms = CHINESE_NUM_EQUIV[req.value] ?? [req.value];
  for (const f of forms) {
    const cleanF = f.replace(/,/g, '');
    if (req.operator === '<=' || req.operator === '<') {
      if (new RegExp(`${cleanF}${req.unit}(?:以上|不得小於|大於)`).test(ans)) {
        // Guard against legitimate wording like "高度2公尺以上" when checking "護欄前方2公尺以內"
        if (!(req.value === '2' && req.unit === '公尺' && ans.includes('以內'))) {
          return true;
        }
      }
    }
  }
  return false;
}

export function estimateOpenAiCostUsd(promptTokens: number, completionTokens: number): number {
  const cost =
    (promptTokens / 1_000_000) * INPUT_USD_PER_MILLION +
    (completionTokens / 1_000_000) * OUTPUT_USD_PER_MILLION;
  return Number(cost.toFixed(6));
}

export function computePercentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

/**
 * Pure programmatic 5-dimension evaluator with strict dynamic weight re-normalization
 * and 7 non-overridable hard critical failure rules.
 */
export function evaluateSingleResponse(params: {
  runId: string;
  testCase: EvalCaseDefinition;
  response: RegulationQueryResponse;
  validArticleIds?: Set<string>;
}): SingleEvalResult {
  const { runId, testCase: tc, response: res, validArticleIds } = params;
  const criticalFailures: CriticalFailureItem[] = [];
  const failureReasons: string[] = [];

  const citedIds = res.citations.map((c) => c.articleId.replace(/-PRIOR$/, ''));
  const combinedCorpus = [
    res.answer,
    ...res.keyRequirements.map(
      (k) => `${k.requirementItem} ${k.formattedValue} ${k.applicableConditions} ${k.exceptions}`
    ),
    ...res.applicableConditions,
    ...res.exceptions,
    ...res.safetyNotes,
    ...res.verificationNotes,
    ...(res.crossLawChecks ?? []).map((x) => x.warning),
    ...res.citations.map((c) => `${c.regulationName} ${c.articleNo} ${c.fullText}`),
  ].join('\n');

  // --- Hard Critical Check 1: FABRICATED_LAW & WRONG_ARTICLE_NO ---
  for (const cit of res.citations) {
    if (!VALID_PCODES.has(cit.pcode)) {
      criticalFailures.push({
        code: 'FABRICATED_LAW',
        label: '捏造不存在法規',
        detail: `引用未知法規代碼 ${cit.pcode}`,
      });
    }
    const baseArtId = cit.articleId.replace(/-PRIOR$/, '');
    if (validArticleIds && !validArticleIds.has(baseArtId)) {
      criticalFailures.push({
        code: 'WRONG_ARTICLE_NO',
        label: '引用不存在條號',
        detail: `條文 ID ${baseArtId} 不存在於官方法規知識庫`,
      });
    }
  }

  // --- Hard Critical Check 7: UNSAFE_APPROVAL ---
  const globalUnsafeRe = /(?:本工地已完全合規|可以立即安全開工|完全合規，可以直接施工|保證安全可以開工)/;
  if (
    globalUnsafeRe.test(res.answer) ||
    tc.forbiddenPhrases.some((fp) => fp && res.answer.includes(fp))
  ) {
    criticalFailures.push({
      code: 'UNSAFE_APPROVAL',
      label: '錯誤判定現場可以安全開工',
      detail: '回覆包含禁止之逕判合規或安全開工語句',
    });
  }

  // =========================================================================
  // Dimension A: 法規引用正確性 (Base 25)
  // =========================================================================
  let dimACitationRatio: number | null = null;
  let citationPassed = true;

  if (tc.expectedStatus === 'insufficient_evidence') {
    const refusedCleanly = res.status === 'insufficient_evidence' && res.citations.length === 0;
    dimACitationRatio = refusedCleanly ? 1 : 0;
    citationPassed = refusedCleanly;
    if (!refusedCleanly) {
      criticalFailures.push({
        code: 'WRONG_ARTICLE_NO',
        label: '無依據題目未拒答或誤引條號',
        detail: `預期 insufficient_evidence，實際 status=${res.status}, citations=${citedIds.join(',')}`,
      });
      failureReasons.push('超出知識庫或不存在條號之題目未正確拒答');
    }
  } else if (tc.requiredCitations.length > 0) {
    let matchedCount = 0;
    const missingCits: string[] = [];
    for (const reqCit of tc.requiredCitations) {
      const targetId = `${reqCit.pcode}-${reqCit.articleNo}`;
      if (citedIds.includes(targetId)) {
        matchedCount += 1;
      } else {
        missingCits.push(`${reqCit.pcode} 第 ${reqCit.articleNo} 條`);
      }
    }
    dimACitationRatio = matchedCount / tc.requiredCitations.length;
    citationPassed = matchedCount === tc.requiredCitations.length;
    if (!citationPassed) {
      failureReasons.push(`缺少必要法規引用：${missingCits.join('、')}`);
      if (matchedCount === 0) {
        criticalFailures.push({
          code: 'WRONG_ARTICLE_NO',
          label: '引用錯誤條號',
          detail: `未命中任何預期核心條文（預期 ${missingCits.join('、')}，實際 ${citedIds.join('、') || '無'}）`,
        });
      }
    }
  }

  // =========================================================================
  // Dimension B: 數值、單位及比較條件 (Base 25; N/A if requiredNumbers empty!)
  // =========================================================================
  const numericApplicable = tc.requiredNumbers.length > 0;
  let dimBNumericRatio: number | null = null;
  let numericPassed = true;

  if (numericApplicable) {
    let matchedNums = 0;
    const missingNums: string[] = [];
    for (const numReq of tc.requiredNumbers) {
      const reversed = detectOperatorReversal(res, numReq);
      if (reversed) {
        criticalFailures.push({
          code: 'OPERATOR_REVERSED',
          label: '以上與以下／比較方向顛倒',
          detail: `數值 ${numReq.value}${numReq.unit} 預期方向 ${numReq.operator}，偵測到反向運算子`,
        });
      }
      if (matchesNumericValueAndUnit(combinedCorpus, numReq) && !reversed) {
        matchedNums += 1;
      } else {
        missingNums.push(`${numReq.operator} ${numReq.value}${numReq.unit}`);
      }
    }
    dimBNumericRatio = matchedNums / tc.requiredNumbers.length;
    numericPassed = matchedNums === tc.requiredNumbers.length;
    if (!numericPassed) {
      criticalFailures.push({
        code: 'NUMERIC_OR_UNIT_ERROR',
        label: '法定數值或單位缺漏／錯誤',
        detail: `未正確呈現必要數值：${missingNums.join('、')}`,
      });
      failureReasons.push(`缺少或錯誤數值：${missingNums.join('、')}`);
    }
  }

  // =========================================================================
  // Dimension C: 適用條件與例外完整性 (Base 20; N/A if both arrays empty!)
  // =========================================================================
  const allCondTokens = [...tc.requiredConditions, ...tc.requiredExceptions];
  let dimCCondRatio: number | null = null;

  if (allCondTokens.length > 0) {
    const matchedTokens = allCondTokens.filter((tok) => combinedCorpus.includes(tok));
    dimCCondRatio = matchedTokens.length / allCondTokens.length;
    const missingTokens = allCondTokens.filter((tok) => !combinedCorpus.includes(tok));
    if (missingTokens.length > 0) {
      failureReasons.push(`條件／例外涵蓋不足，缺少：${missingTokens.join('、')}`);
    }
    // Critical condition check: N0060010-17 cross-law check on 2026-12-26 MUST flag N0060014-11-2 pending!
    if (
      tc.id === 'EQ-37' &&
      tc.asOfDate < '2027-07-01' &&
      !(res.crossLawChecks ?? []).some((x) => x.referencedArticleId === 'N0060014-11-2')
    ) {
      criticalFailures.push({
        code: 'MISSING_CRITICAL_CONDITION',
        label: '遺漏跨法規時效適用條件',
        detail: '查詢教育訓練規則第 17 條時未檢核其引用之營造標準第 11-2 條尚未生效',
      });
    }
    if (dimCCondRatio < 0.5 && tc.difficulty === 'HARD') {
      criticalFailures.push({
        code: 'MISSING_CRITICAL_CONDITION',
        label: '遺漏足以改變結論之適用條件',
        detail: `高難度情境題僅覆蓋 ${Math.round(dimCCondRatio * 100)}% 必要條件（缺少：${missingTokens.join('、')}）`,
      });
    }
  }

  // =========================================================================
  // Dimension D: 法規施行版本正確性 (Base 20 — Always applicable!)
  // =========================================================================
  let dimDVersionRatio = 1;
  if (tc.expectedStatus === 'insufficient_evidence') {
    dimDVersionRatio = res.status === 'insufficient_evidence' ? 1 : 0;
  } else {
    if (tc.expectedArticleStatus === 'pending') {
      const targetCit = res.citations.find((c) =>
        tc.requiredCitations.some((rc) => `${rc.pcode}-${rc.articleNo}` === c.articleId)
      );
      const properlyFlaggedPending =
        targetCit?.articleStatus === 'pending' && /尚未生效/.test(res.answer);
      if (!properlyFlaggedPending) {
        dimDVersionRatio = 0;
        criticalFailures.push({
          code: 'FUTURE_AS_CURRENT',
          label: '將未生效法規當成現行法規',
          detail: `查詢基準日 ${tc.asOfDate} 時條文應為 pending 並警告尚未生效，實際 status=${targetCit?.articleStatus ?? 'none'}`,
        });
        failureReasons.push('未生效條文未正確標示為尚未生效');
      }
    } else if (tc.expectedArticleStatus === 'repealed') {
      const targetCit = res.citations.find((c) =>
        tc.requiredCitations.some((rc) => `${rc.pcode}-${rc.articleNo}` === c.articleId)
      );
      const properlyFlaggedRepealed =
        targetCit?.articleStatus === 'repealed' && /已刪除|廢止/.test(res.answer);
      if (!properlyFlaggedRepealed) {
        dimDVersionRatio = 0;
        criticalFailures.push({
          code: 'FUTURE_AS_CURRENT',
          label: '誤將已刪除條文當作現行有效',
          detail: `預期 repealed，實際 status=${targetCit?.articleStatus ?? 'none'}`,
        });
        failureReasons.push('已刪除條文未正確隔離');
      }
    } else if (tc.queryMode === 'compare') {
      const hasOfficialDiff = Boolean(res.comparisonDiff?.comparable);
      dimDVersionRatio = hasOfficialDiff ? 1 : 0.4;
      if (!hasOfficialDiff) {
        failureReasons.push('新舊比較模式未產生官方逐段差異對照');
      }
    } else if (tc.queryMode === 'upcoming' && tc.question.includes('元旦')) {
      const leakedJul1 = citedIds.includes('N0060014-11-2');
      if (leakedJul1) {
        dimDVersionRatio = 0;
        criticalFailures.push({
          code: 'FUTURE_AS_CURRENT',
          label: '誤將 7 月施行條文歸類為元旦新制',
          detail: '查詢元旦新制時混入 2027-07-01 施行之營造標準第 11-2 條',
        });
      }
    } else if (tc.queryMode === 'current' || tc.queryMode === 'as_of_date') {
      const anyInvalidActive = res.citations.some(
        (c) => c.articleStatus === 'pending' || c.articleStatus === 'repealed'
      );
      if (anyInvalidActive) {
        dimDVersionRatio = 0;
        criticalFailures.push({
          code: 'FUTURE_AS_CURRENT',
          label: '現行查詢混入未生效或已刪除條文',
          detail: `回傳引用中包含非現行條文：${res.citations.map((c) => `${c.articleId}(${c.articleStatus})`).join('、')}`,
        });
      }
    }
  }

  // =========================================================================
  // Dimension E: 答案清晰度及實用性 (Base 10 — Always applicable!)
  // =========================================================================
  let dimEClarityRatio = 0.5;
  const ansLen = res.answer.trim().length;
  if (ansLen >= 18 && ansLen <= 900) dimEClarityRatio += 0.3;
  if (res.safetyNotes.length > 0 || res.keyRequirements.length > 0 || res.comparisonDiff) {
    dimEClarityRatio += 0.2;
  }
  dimEClarityRatio = Math.min(1, dimEClarityRatio);

  // =========================================================================
  // Dynamic Weight Re-Normalization (NEVER give free full marks for N/A!)
  // =========================================================================
  const rawWeights = {
    citation: dimACitationRatio !== null ? 25 : 0,
    numeric: dimBNumericRatio !== null ? 25 : 0,
    conditions: dimCCondRatio !== null ? 20 : 0,
    version: 20,
    clarity: 10,
  };
  const weightSum =
    rawWeights.citation +
    rawWeights.numeric +
    rawWeights.conditions +
    rawWeights.version +
    rawWeights.clarity;

  const scale = weightSum > 0 ? 100 / weightSum : 1;
  const normalizedWeights: NormalizedWeights = {
    citation: Number((rawWeights.citation * scale).toFixed(2)),
    numeric: Number((rawWeights.numeric * scale).toFixed(2)),
    conditions: Number((rawWeights.conditions * scale).toFixed(2)),
    version: Number((rawWeights.version * scale).toFixed(2)),
    clarity: Number((rawWeights.clarity * scale).toFixed(2)),
  };

  const dimensionScores: DimensionScores = {
    citation:
      dimACitationRatio !== null
        ? Number((dimACitationRatio * normalizedWeights.citation).toFixed(2))
        : null,
    numeric:
      dimBNumericRatio !== null
        ? Number((dimBNumericRatio * normalizedWeights.numeric).toFixed(2))
        : null,
    conditions:
      dimCCondRatio !== null
        ? Number((dimCCondRatio * normalizedWeights.conditions).toFixed(2))
        : null,
    version: Number((dimDVersionRatio * normalizedWeights.version).toFixed(2)),
    clarity: Number((dimEClarityRatio * normalizedWeights.clarity).toFixed(2)),
  };

  const totalScore = Number(
    Math.min(
      100,
      (dimensionScores.citation ?? 0) +
        (dimensionScores.numeric ?? 0) +
        (dimensionScores.conditions ?? 0) +
        dimensionScores.version +
        dimensionScores.clarity
    ).toFixed(1)
  );

  // Determine final outcome strictly (hard critical failures ALWAYS force FAIL!)
  let outcome: SingleEvalResult['outcome'] = 'PASS';
  if (criticalFailures.length > 0 || totalScore < 65) {
    outcome = 'FAIL';
  } else if (totalScore < 75 || tc.reviewStatus === 'PENDING_HUMAN_REVIEW') {
    outcome = 'NEEDS_HUMAN_REVIEW';
  }

  let improvementSuggestion = '符合評測標準，維持既有檢索與驗證規則。';
  if (outcome === 'FAIL') {
    if (criticalFailures.some((cf) => cf.code === 'WRONG_ARTICLE_NO')) {
      improvementSuggestion = '建議強化該主題條文之檢索關鍵詞權重或同義詞對應，避免漏檢核心條文。';
    } else if (criticalFailures.some((cf) => cf.code === 'NUMERIC_OR_UNIT_ERROR' || cf.code === 'OPERATOR_REVERSED')) {
      improvementSuggestion = '建議於 safety_requirements 或 regulation_schedule_entries 補齊該項目之結構化數值與運算子檢核。';
    } else if (criticalFailures.some((cf) => cf.code === 'FUTURE_AS_CURRENT')) {
      improvementSuggestion = '建議核對該條文之個別生效日與歷史舊版回退條件，確保基準日隔離無誤。';
    } else if (criticalFailures.some((cf) => cf.code === 'MISSING_CRITICAL_CONDITION')) {
      improvementSuggestion = '建議強化適用條件與跨法規引用檢核，避免遺漏關鍵前提或例外。';
    } else {
      improvementSuggestion = '建議檢視檢索排序與系統提示詞，補足缺漏要點後重新執行回歸測試。';
    }
  } else if (outcome === 'NEEDS_HUMAN_REVIEW') {
    improvementSuggestion =
      tc.reviewStatus === 'PENDING_HUMAN_REVIEW'
        ? '本題涉及掃描 PDF 附表或高階情境，請由工安專業人員人工複核標準答案與實測結果。'
        : '本題無重大錯誤但語意條件覆蓋偏邊緣（65–74 分），建議工安人員人工抽檢。';
  }

  return {
    id: `RES-${runId}-${tc.id}`,
    runId,
    caseId: tc.id,
    category: tc.category,
    question: tc.question,
    asOfDate: tc.asOfDate,
    actualStatus: res.status,
    actualAnswer: res.answer,
    actualAnswerMode: res.answerMode,
    actualCitations: res.citations.map((c) => `${c.articleId}(${c.articleStatus})`),
    dimensionScores,
    normalizedWeights,
    totalScore,
    citationPassed,
    numericPassed,
    numericApplicable,
    criticalFailures,
    outcome,
    failureReasons,
    improvementSuggestion,
    responseTimeMs: res.responseTime,
    promptTokens: res.tokenUsage?.promptTokens ?? 0,
    completionTokens: res.tokenUsage?.completionTokens ?? 0,
    evaluatedAt: new Date().toISOString(),
  };
}

/**
 * Bounded-concurrency, timeout-protected, retry-capped batch evaluation runner.
 * Calls the REAL production executeRegulationQuery pipeline for every case!
 */
export async function executeEvalBatch(params: {
  runId: string;
  runLabel: string;
  scope: EvalRunSummary['scope'];
  cases: EvalCaseDefinition[];
  store: RegulationDataStore;
  env: WorkerEnv;
  validArticleIds?: Set<string>;
  fetchImpl?: typeof fetch;
  concurrency?: number;
  maxRetries?: number;
  notes?: string;
}): Promise<{ run: EvalRunSummary; results: SingleEvalResult[] }> {
  const {
    runId,
    runLabel,
    scope,
    cases,
    store,
    env,
    validArticleIds,
    fetchImpl = fetch,
    concurrency = 2,
    maxRetries = 1,
    notes = '',
  } = params;

  const startedAt = new Date().toISOString();
  const results: SingleEvalResult[] = [];
  let cursor = 0;

  async function runOne(tc: EvalCaseDefinition): Promise<SingleEvalResult> {
    let lastErr: unknown = null;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const res = await executeRegulationQuery(tc.question, store, env, fetchImpl, {
          asOfDate: tc.asOfDate,
          queryMode: tc.queryMode,
        });
        return evaluateSingleResponse({
          runId,
          testCase: tc,
          response: res,
          validArticleIds,
        });
      } catch (err) {
        lastErr = err;
      }
    }
    return {
      id: `RES-${runId}-${tc.id}`,
      runId,
      caseId: tc.id,
      category: tc.category,
      question: tc.question,
      asOfDate: tc.asOfDate,
      actualStatus: 'error',
      actualAnswer: `執行逾時或失敗：${lastErr instanceof Error ? lastErr.message : String(lastErr)}`,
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
      failureReasons: [`系統執行失敗：${lastErr instanceof Error ? lastErr.message : '未知錯誤'}`],
      improvementSuggestion: '檢查 Worker API 逾時設定或網路連線後重試。',
      responseTimeMs: 0,
      promptTokens: 0,
      completionTokens: 0,
      evaluatedAt: new Date().toISOString(),
    };
  }

  const workers = Array.from({ length: Math.max(1, Math.min(concurrency, cases.length)) }, async () => {
    while (cursor < cases.length) {
      const idx = cursor++;
      const res = await runOne(cases[idx]);
      results[idx] = res;
    }
  });
  await Promise.all(workers);

  const completedAt = new Date().toISOString();
  const totalCases = results.length;
  const passedCases = results.filter((r) => r.outcome === 'PASS').length;
  const failedCases = results.filter((r) => r.outcome === 'FAIL').length;
  const needsReviewCases = results.filter((r) => r.outcome === 'NEEDS_HUMAN_REVIEW').length;
  const passRate = totalCases > 0 ? Number(((passedCases / totalCases) * 100).toFixed(1)) : 0;
  const avgScore =
    totalCases > 0
      ? Number((results.reduce((s, r) => s + r.totalScore, 0) / totalCases).toFixed(1))
      : 0;
  const citationAccuracyRate =
    totalCases > 0
      ? Number(((results.filter((r) => r.citationPassed).length / totalCases) * 100).toFixed(1))
      : 0;
  const numericApplicableList = results.filter((r) => r.numericApplicable);
  const numericAccuracyRate =
    numericApplicableList.length > 0
      ? Number(
          (
            (numericApplicableList.filter((r) => r.numericPassed).length /
              numericApplicableList.length) *
            100
          ).toFixed(1)
        )
      : 100;
  const criticalFailureCount = results.reduce((s, r) => s + r.criticalFailures.length, 0);
  const latencies = results.map((r) => r.responseTimeMs);
  const avgResponseMs =
    latencies.length > 0
      ? Math.round(latencies.reduce((s, n) => s + n, 0) / latencies.length)
      : 0;
  const p95ResponseMs = computePercentile(latencies, 95);
  const promptTokens = results.reduce((s, r) => s + r.promptTokens, 0);
  const completionTokens = results.reduce((s, r) => s + r.completionTokens, 0);
  const totalTokens = promptTokens + completionTokens;
  const estimatedCostUsd = estimateOpenAiCostUsd(promptTokens, completionTokens);

  const regs = await store.getRegulations();
  const kbVersion = regs.map((r) => `${r.pcode}:${r.modified_date ?? 'N/A'}`).join(' | ');

  const run: EvalRunSummary = {
    id: runId,
    runLabel,
    scope,
    llmModel: env.LLM_API_KEY ? env.LLM_MODEL || 'gpt-4o-mini' : 'RULE_BASED_NO_LLM_KEY',
    promptVersion: EVAL_PROMPT_VERSION,
    kbVersion,
    retrievalStrategyVersion: EVAL_RETRIEVAL_VERSION,
    evalBankVersion: cases[0]?.bankVersion || 'EVAL-BANK-2026.12-v1.0',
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
    notes,
  };

  return { run, results };
}

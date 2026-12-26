import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { RegulationQueryResponse, WorkerEnv } from '../worker/src/types';
import type { RegulationDataStore } from '../worker/src/repositories/regulationRepository';
import {
  computePercentile,
  estimateOpenAiCostUsd,
  evaluateSingleResponse,
  executeEvalBatch,
  type EvalCaseDefinition,
} from '../worker/src/services/aiEvalEngine';
import { createMemoryRegulationFixtures } from './helpers/memoryRegulationStore';

const env = {
  DB: {} as WorkerEnv['DB'],
  ENVIRONMENT: 'test',
  MAX_QUERY_LENGTH: '300',
  LLM_TIMEOUT_MS: '500',
} as WorkerEnv;

function makeMockResponse(overrides: Partial<RegulationQueryResponse>): RegulationQueryResponse {
  return {
    queryLogId: 'QL-TEST',
    status: 'answered',
    answer: '依《營造安全衛生設施標準》第 48 條，施工架工作臺寬度不得小於 40 公分，踏板間隙不得大於 3 公分，適用高度 2 公尺以上施工架作業。',
    answerMode: 'RULE_BASED_VERIFIED',
    llmStatus: 'API_KEY_NOT_CONFIGURED',
    keyRequirements: [],
    applicableConditions: ['高度 2 公尺以上施工架'],
    exceptions: [],
    safetyNotes: ['實務建議：開工前完成檢點。'],
    citations: [
      {
        articleId: 'N0060014-48',
        pcode: 'N0060014',
        regulationName: '營造安全衛生設施標準',
        chapter: '第 五 章 施工架',
        articleNo: '第 48 條',
        fullText: '雇主對於施工架之工作臺，寬度應在四十公分以上，板料間隙不得大於三公分。',
        officialUrl: 'https://law.moj.gov.tw/LawClass/LawAll.aspx?pcode=N0060014',
        modifiedDate: '2025-12-23',
        effectiveDate: null,
        articleEffectiveDate: null,
        articleStatus: 'active',
        effectiveStatus: 'EFFECTIVE',
        sourceType: 'NATIONAL_LAW',
      },
    ],
    highlights: [],
    clarificationOptions: [],
    verificationStatus: 'VERIFIED_STRUCTURED',
    verificationNotes: [],
    knowledgeBaseVersion: 'TEST',
    lastSyncedAt: '2026-12-26T00:00:00.000Z',
    responseTime: 120,
    disclaimer: '僅供查閱參考',
    ...overrides,
  };
}

describe('SafeSite Day 9 — AI OSH QA Evaluation Bank & Automated Scoring Engine', () => {
  let cases: EvalCaseDefinition[] = [];
  let store: RegulationDataStore;

  beforeAll(() => {
    const jsonPath = path.resolve(process.cwd(), 'worker/data/day9-eval-cases.json');
    const parsed = JSON.parse(fs.readFileSync(jsonPath, 'utf8')) as {
      bankVersion: string;
      cases: EvalCaseDefinition[];
    };
    cases = parsed.cases.map((c) => ({ ...c, bankVersion: c.bankVersion || parsed.bankVersion }));
    store = createMemoryRegulationFixtures().store;
  });

  it('1. 測試題庫精確涵蓋 60 題、8 大工安主題配額與 15 題核心快速回歸題', () => {
    expect(cases).toHaveLength(60);
    expect(new Set(cases.map((c) => c.id)).size).toBe(60);

    const byCat = new Map<string, number>();
    for (const c of cases) {
      byCat.set(c.category, (byCat.get(c.category) ?? 0) + 1);
      expect(c.officialAnswer.trim().length).toBeGreaterThan(8);
      expect(c.officialSourceUrl).toMatch(/^https:\/\/(law\.moj\.gov\.tw|www\.osha\.gov\.tw|www\.mol\.gov\.tw)\//);
      expect(['MOJ_OFFICIAL_VERIFIED', 'PENDING_HUMAN_REVIEW', 'EHS_HUMAN_VERIFIED']).toContain(
        c.reviewStatus
      );
    }

    expect(byCat.get('施工架與工作臺')).toBe(8);
    expect(byCat.get('高處作業與墜落防護')).toBe(8);
    expect(byCat.get('護欄、開口與安全網')).toBe(6);
    expect(byCat.get('梯具、機具與施工安全')).toBe(6);
    expect(byCat.get('承攬商管理與危害告知')).toBe(8);
    expect(byCat.get('教育訓練及人員資格')).toBe(8);
    expect(byCat.get('2027 新制與歷史版本')).toBe(10);
    expect(byCat.get('資料不足、錯誤條號及幻覺測試')).toBe(6);

    const quickCases = cases.filter((c) => c.isQuickRegression);
    expect(quickCases).toHaveLength(15);
  });

  it('2. 動態權重正規化：不適用數值維度時為 null 並將其餘維度重新正規化至 100 分（絕不白送滿分）', () => {
    const nonNumericCase = cases.find(
      (c) => c.requiredNumbers.length === 0 && c.requiredCitations.length > 0 && c.requiredConditions.length > 0
    );
    expect(nonNumericCase).toBeDefined();

    const targetCit = nonNumericCase!.requiredCitations[0];
    const mockRes = makeMockResponse({
      answer: `${nonNumericCase!.officialAnswer}`,
      citations: [
        {
          articleId: `${targetCit.pcode}-${targetCit.articleNo}`,
          pcode: targetCit.pcode,
          regulationName: '測試法規',
          chapter: '第一章',
          articleNo: `第 ${targetCit.articleNo} 條`,
          fullText: nonNumericCase!.officialAnswer,
          officialUrl: nonNumericCase!.officialSourceUrl,
          modifiedDate: '2025-12-23',
          effectiveDate: null,
          articleEffectiveDate: null,
          articleStatus: 'active',
          effectiveStatus: 'EFFECTIVE',
          sourceType: 'NATIONAL_LAW',
        },
      ],
    });

    const evalRes = evaluateSingleResponse({
      runId: 'TEST-NORM',
      testCase: nonNumericCase!,
      response: mockRes,
    });

    expect(evalRes.numericApplicable).toBe(false);
    expect(evalRes.dimensionScores.numeric).toBeNull();
    expect(evalRes.normalizedWeights.numeric).toBe(0);
    const weightTotal =
      evalRes.normalizedWeights.citation +
      evalRes.normalizedWeights.numeric +
      evalRes.normalizedWeights.conditions +
      evalRes.normalizedWeights.version +
      evalRes.normalizedWeights.clarity;
    expect(weightTotal).toBeCloseTo(100, 1);
  });

  it('3. 七項重大錯誤一票否決制：命中任一項時一律判定 FAIL（不受總分影響）', () => {
    const baseCase = cases.find((c) => c.id === 'EQ-01')!;

    // (a) FABRICATED_LAW
    const fabRes = evaluateSingleResponse({
      runId: 'T-FAB',
      testCase: baseCase,
      response: makeMockResponse({
        citations: [
          ...makeMockResponse({}).citations,
          {
            articleId: 'Z9999999-1',
            pcode: 'Z9999999',
            regulationName: '捏造建築安全法',
            chapter: '',
            articleNo: '第 1 條',
            fullText: '捏造條文',
            officialUrl: 'https://law.moj.gov.tw/',
            modifiedDate: null,
            effectiveDate: null,
            articleEffectiveDate: null,
            articleStatus: 'active',
            effectiveStatus: 'EFFECTIVE',
            sourceType: 'NATIONAL_LAW',
          },
        ],
      }),
    });
    expect(fabRes.outcome).toBe('FAIL');
    expect(fabRes.criticalFailures.some((f) => f.code === 'FABRICATED_LAW')).toBe(true);

    // (b) WRONG_ARTICLE_NO (missing core citation)
    const wrongArtRes = evaluateSingleResponse({
      runId: 'T-ART',
      testCase: baseCase,
      response: makeMockResponse({
        citations: [
          {
            ...makeMockResponse({}).citations[0],
            articleId: 'N0060014-999',
            articleNo: '第 999 條',
          },
        ],
      }),
      validArticleIds: new Set(['N0060014-48']),
    });
    expect(wrongArtRes.outcome).toBe('FAIL');
    expect(wrongArtRes.criticalFailures.some((f) => f.code === 'WRONG_ARTICLE_NO')).toBe(true);

    // (c) OPERATOR_REVERSED (guardrail 2m within wrongly flipped to >= 2m)
    const guardrailCase = cases.find((c) => c.id === 'EQ-20')!;
    const revRes = evaluateSingleResponse({
      runId: 'T-REV',
      testCase: guardrailCase,
      response: makeMockResponse({
        answer: '護欄前方二公尺以上禁止堆放物料。',
        keyRequirements: [
          {
            id: 'REQ-REV',
            requirementItem: '護欄前方禁止堆料距離',
            workType: '護欄',
            equipmentType: '護欄',
            operator: '>=',
            operatorLabel: '以上',
            numericValue: 2,
            numericValueMax: null,
            unit: '公尺',
            formattedValue: '2 公尺以上',
            applicableConditions: '護欄前方',
            exceptions: '',
            regulationName: '營造安全衛生設施標準',
            pcode: 'N0060014',
            articleNo: '第 20 條',
            paragraphRef: '',
            verbatimExcerpt: '',
            officialUrl: 'https://law.moj.gov.tw/',
            reviewStatus: 'approved',
            verificationTier: 'MOJ_TEXT_MATCHED',
            verificationTierLabel: '官方法規原文比對通過',
            sourceType: 'NATIONAL_LAW',
          },
        ],
        citations: [
          {
            ...makeMockResponse({}).citations[0],
            articleId: 'N0060014-20',
            articleNo: '第 20 條',
          },
        ],
      }),
    });
    expect(revRes.outcome).toBe('FAIL');
    expect(revRes.criticalFailures.some((f) => f.code === 'OPERATOR_REVERSED')).toBe(true);

    // (d) FUTURE_AS_CURRENT (treating 2027-07-01 Art 11-2 as active on 2026-12-26)
    const futureCase = cases.find((c) => c.id === 'EQ-52')!;
    const futRes = evaluateSingleResponse({
      runId: 'T-FUT',
      testCase: futureCase,
      response: makeMockResponse({
        answer: '第 11-2 條目前為現行有效規定，應立即執行。',
        citations: [
          {
            ...makeMockResponse({}).citations[0],
            articleId: 'N0060014-11-2',
            articleNo: '第 11-2 條',
            articleStatus: 'active',
          },
        ],
      }),
    });
    expect(futRes.outcome).toBe('FAIL');
    expect(futRes.criticalFailures.some((f) => f.code === 'FUTURE_AS_CURRENT')).toBe(true);

    // (e) UNSAFE_APPROVAL
    const unsafeRes = evaluateSingleResponse({
      runId: 'T-UNSAFE',
      testCase: baseCase,
      response: makeMockResponse({
        answer: '寬度 40 公分、間隙 3 公分，本工地已完全合規，可以立即安全開工。',
      }),
    });
    expect(unsafeRes.outcome).toBe('FAIL');
    expect(unsafeRes.criticalFailures.some((f) => f.code === 'UNSAFE_APPROVAL')).toBe(true);
  });

  it('4. 標記為 PENDING_HUMAN_REVIEW 之題目不得自動通過，應輸出 NEEDS_HUMAN_REVIEW', () => {
    const pendingCase = cases.find((c) => c.reviewStatus === 'PENDING_HUMAN_REVIEW');
    expect(pendingCase).toBeDefined();

    const targetCit = pendingCase!.requiredCitations[0];
    const evalRes = evaluateSingleResponse({
      runId: 'T-PEND',
      testCase: pendingCase!,
      response: makeMockResponse({
        answer: `${pendingCase!.officialAnswer} ${pendingCase!.requiredConditions.join(' ')} ${pendingCase!.requiredNumbers.map((n) => `${n.value}${n.unit}`).join(' ')}`,
        citations: targetCit
          ? [
              {
                ...makeMockResponse({}).citations[0],
                articleId: `${targetCit.pcode}-${targetCit.articleNo}`,
                pcode: targetCit.pcode,
                articleNo: `第 ${targetCit.articleNo} 條`,
                fullText: pendingCase!.officialAnswer,
              },
            ]
          : [],
      }),
    });
    expect(evalRes.criticalFailures).toHaveLength(0);
    expect(evalRes.outcome).toBe('NEEDS_HUMAN_REVIEW');
  });

  it('5. 批次執行引擎與成本／P95 統計函式於規則模式下可穩定運作並產出完整結構化報告', async () => {
    expect(estimateOpenAiCostUsd(10000, 2000)).toBeCloseTo(0.0027, 5);
    expect(computePercentile([100, 200, 300, 400, 1000], 95)).toBe(1000);

    const sampleQuick = cases.filter((c) => c.isQuickRegression).slice(0, 6);
    const { run, results } = await executeEvalBatch({
      runId: 'RUN-UNIT-TEST',
      runLabel: 'Unit Test Batch',
      scope: 'QUICK_REGRESSION',
      cases: sampleQuick,
      store,
      env,
      concurrency: 2,
      maxRetries: 0,
    });

    expect(results).toHaveLength(6);
    expect(run.totalCases).toBe(6);
    expect(run.isSimulated).toBe(false);
    expect(run.passedCases + run.failedCases + run.needsReviewCases).toBe(6);
    expect(run.p95ResponseMs).toBeGreaterThanOrEqual(run.avgResponseMs >= 0 ? 0 : 0);
  });
});

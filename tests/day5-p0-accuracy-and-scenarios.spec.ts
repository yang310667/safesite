import { beforeAll, describe, expect, it } from 'vitest';
import type { WorkerEnv } from '../worker/src/types';
import type { RegulationDataStore } from '../worker/src/repositories/regulationRepository';
import { executeRegulationQuery } from '../worker/src/services/regulationQueryPipeline';
import {
  buildVerifiedRequirementCards,
  formatRequirementValue,
  verifyLlmOutput,
} from '../worker/src/services/answerVerifier';
import { createMemoryRegulationFixtures } from './helpers/memoryRegulationStore';

const env = {
  DB: {} as WorkerEnv['DB'],
  ENVIRONMENT: 'test',
  MAX_QUERY_LENGTH: '300',
  LLM_TIMEOUT_MS: '500',
} as WorkerEnv;

describe('SafeSite Day 5 Phase 1 & Phase 2 (P0) — Legal Accuracy & Scenario-Aware RAG', () => {
  let store: RegulationDataStore;

  beforeAll(() => {
    store = createMemoryRegulationFixtures().store;
  });

  // =========================================================================
  // Phase 1: Data Accuracy (Effective dates, repealed articles, operators, 3-tier verification)
  // =========================================================================
  it('P0-01: N0060014 第 48 條不誤套第 11-2 條之 2027-07-01 未來生效日；第 11-2 條獨立標示 pending', async () => {
    const art48 = await store.getArticleById('N0060014-48');
    const art112 = await store.getArticleById('N0060014-11-2');
    expect(art48?.article_status).toBe('active');
    expect(art48?.article_effective_date).toBeNull();
    expect(art112?.article_status).toBe('pending');
    expect(art112?.article_effective_date).toBe('2027-07-01');

    const res48 = await executeRegulationQuery('營造安全衛生設施標準第48條規定什麼？', store, env);
    expect(res48.status).toBe('answered');
    const cit48 = res48.citations.find((c) => c.articleId === 'N0060014-48');
    expect(cit48?.articleStatus).toBe('active');
    expect(cit48?.articleEffectiveDate).toBeNull();
  });

  it('P0-02: 內容為「（刪除）」之條文正確標示為 repealed，且不得作為現行有效法規答案依據', async () => {
    const repealedArt = await store.getArticleById('N0060009-10');
    expect(repealedArt?.full_text.trim()).toBe('（刪除）');
    expect(repealedArt?.article_status).toBe('repealed');
    expect(repealedArt?.effective_status).toBe('ABOLISHED');

    // Explicitly asking for a repealed article warns clearly and returns PARTIAL_MANUAL_CHECK (not active law)
    const res = await executeRegulationQuery('職業安全衛生設施規則第10條規定什麼？', store, env);
    expect(res.verificationStatus).toBe('PARTIAL_MANUAL_CHECK');
    expect(res.answer).toContain('已刪除或廢止');
    expect(res.citations[0].articleStatus).toBe('repealed');
  });

  it('P0-03: 護欄前方禁止堆料距離正確呈現為「2 公尺內禁止...」，絕不錯誤顯示為「2 公尺以上」', async () => {
    const res = await executeRegulationQuery('護欄前方幾公尺內不得堆放物料或使用梯子？', store, env);
    expect(res.status).toBe('answered');
    const clearanceCard = res.keyRequirements.find((k) => k.id === 'REQ-GUARDRAIL-CLEARANCE');
    expect(clearanceCard).toBeDefined();
    expect(clearanceCard!.operator).toBe('<=');
    expect(clearanceCard!.formattedValue).toContain('2 公尺內禁止');
    expect(clearanceCard!.formattedValue).not.toContain('以上');

    // Also verify ">" operator formats naturally as "超過 1.5 公尺"
    expect(
      formatRequirementValue({
        operator: '>',
        numeric_value: 1.5,
        numeric_value_max: null,
        unit: '公尺',
      } as Parameters<typeof formatRequirementValue>[0])
    ).toBe('超過 1.5 公尺');
  });

  it('P0-04: 審核狀態三級分層——MOJ-XML-VERIFIED 不得偽稱工安專業人員人工審核通過', async () => {
    const reqs = await store.getVerifiedRequirements();
    const cards = buildVerifiedRequirementCards(reqs);
    expect(cards.length).toBeGreaterThan(0);
    // System-seeded MOJ-XML-VERIFIED items must carry MOJ_TEXT_MATCHED, NOT EHS_HUMAN_VERIFIED!
    expect(cards.every((c) => c.verificationTier === 'MOJ_TEXT_MATCHED')).toBe(true);
    expect(cards.every((c) => c.verificationTierLabel === '官方法規原文比對通過')).toBe(true);
  });

  // =========================================================================
  // Phase 2: Three Real-World Field Test Regression Scenarios (Generic RAG, NOT hardcoded!)
  // =========================================================================
  it('P0-S1: 實測題 1 — 施工架工作臺最小寬度與踏板最大間距（多項規範查詢）', async () => {
    const res = await executeRegulationQuery('施工架工作臺最小寬度與踏板最大間距', store, env);
    expect(res.status).toBe('answered');
    expect(res.ragLayers?.intentType).toBe('MULTI_REQUIREMENT');

    const ids = res.keyRequirements.map((k) => k.id);
    expect(ids).toContain('REQ-SCAFFOLD-WIDTH');
    expect(ids).toContain('REQ-SCAFFOLD-PLANK-GAP');
    expect(res.answer).toContain('40 公分');
    expect(res.answer).toContain('3 公分');
    expect(res.citations.some((c) => c.articleId === 'N0060014-48')).toBe(true);

    // Completeness verifier rejects an LLM summary that omits the 2nd numeric requirement (3 cm)!
    const incompleteLlm = verifyLlmOutput(
      '依《營造安全衛生設施標準》第48條規定，施工架工作臺寬度應在 40 公分以上。',
      res.keyRequirements,
      res.citations,
      { intentType: 'MULTI_REQUIREMENT', userQuery: '施工架工作臺最小寬度與踏板最大間距' }
    );
    expect(incompleteLlm.passed).toBe(false);
    expect(incompleteLlm.safeSummary).toContain('40 公分');
    expect(incompleteLlm.safeSummary).toContain('3 公分');
  });

  it('P0-S2: 實測題 2 — 三公尺高的平台沒有護欄，但作業人員已穿安全帶（現場情境分析）', async () => {
    const query = '三公尺高的平台沒有護欄，但作業人員已穿安全帶';
    const res = await executeRegulationQuery(query, store, env);
    expect(res.status).toBe('answered');
    expect(['FIELD_SCENARIO', 'COMPLIANCE_DOUBT']).toContain(res.ragLayers?.intentType);

    // Must prioritize mandatory fall-protection obligation & exception articles, NOT guardrail dimensions!
    const citedIds = res.citations.map((c) => c.articleId);
    expect(citedIds).toContain('N0060014-19');
    expect(citedIds).toContain('N0060009-281');
    expect(citedIds).toContain('N0060009-224');
    // Must NOT flood user with guardrail-dimension cards (90cm/55cm/10cm/75kg)
    expect(res.keyRequirements.some((k) => k.id === 'REQ-GUARDRAIL-HEIGHT')).toBe(false);
    expect(res.keyRequirements.some((k) => k.id === 'REQ-GUARDRAIL-TOEBOARD')).toBe(false);

    // Answer must clearly state principle (護欄優先), exception (設置有困難/臨時拆除), and NOT declare site safe!
    expect(res.answer).toContain('設置護欄');
    expect(res.answer).toMatch(/設置護欄顯有困難|設置有困難/);
    expect(res.answer).toContain('CNS 14253-1');
    expect(res.answer).not.toContain('可以直接安全開工');
  });

  it('P0-S3: 實測題 3 — 兩家承攬商在同一區域進行不同工項時，原事業單位的管理責任與危害告知義務', async () => {
    const query = '兩家承攬商在同一區域進行不同工項時，原事業單位的管理責任與危害告知義務';
    const res = await executeRegulationQuery(query, store, env);
    expect(res.status).toBe('answered');
    expect(res.ragLayers?.intentType).toBe('CONTRACTOR_LIABILITY');

    const reqIds = res.keyRequirements.map((k) => k.id);
    expect(reqIds).toContain('REQ-HAZARD-NOTIFY-26');
    expect(reqIds).toContain('REQ-CONTRACTOR-JOINT-27');

    const citedIds = res.citations.map((c) => c.articleId);
    expect(citedIds).toContain('N0060001-26');
    expect(citedIds).toContain('N0060001-27');
    expect(citedIds).toContain('N0060001-25');

    // Must cover事前危害告知, 協議組織/進場管制, AND the critical Art. 27(2) exception when prime contractor doesn't join work!
    expect(res.answer).toContain('事前');
    expect(res.answer).toContain('協議組織');
    expect(res.answer).toContain('指定承攬人之一');
    expect(res.answer).toContain('連帶責任');
  });
});

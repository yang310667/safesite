import { beforeAll, describe, expect, it } from 'vitest';
import type { QueryMode, WorkerEnv } from '../worker/src/types';
import type { RegulationDataStore } from '../worker/src/repositories/regulationRepository';
import { executeRegulationQuery } from '../worker/src/services/regulationQueryPipeline';
import { extractNumericHighlights } from '../worker/src/services/semanticHighlighter';
import { createMemoryRegulationFixtures } from './helpers/memoryRegulationStore';

const env = {
  DB: {} as WorkerEnv['DB'],
  ENVIRONMENT: 'test',
  MAX_QUERY_LENGTH: '300',
  LLM_TIMEOUT_MS: '500',
} as WorkerEnv;

interface Day7EvalRecord {
  caseNo: number;
  query: string;
  asOfDate: string;
  queryMode: QueryMode;
  officialReference: string;
  actualAnswerSnippet: string;
  citedArticles: string[];
  numericAccurate: boolean;
  conditionsComplete: boolean;
  responseTimeMs: number;
  passed: boolean;
  failureReason: string;
}

describe('SafeSite Day 7 — Precision, Historical Versions, Cross-Law & Schedule Regression Suite (12+ Cases)', () => {
  let store: RegulationDataStore;
  const evalRecords: Day7EvalRecord[] = [];

  beforeAll(() => {
    store = createMemoryRegulationFixtures().store;
  });

  function recordEval(rec: Day7EvalRecord) {
    evalRecords.push(rec);
  }

  it('Case 1: 施工架工作臺最小寬度與踏板最大縫隙（多項數值＋適用條件）', async () => {
    const query = '施工架工作臺最小寬度與踏板最大縫隙規定是多少？';
    const asOfDate = '2026-12-26';
    const res = await executeRegulationQuery(query, store, env, fetch, { asOfDate, queryMode: 'current' });

    const hasWidth40 = res.keyRequirements.some((k) => k.formattedValue.includes('40') && k.unit === '公分');
    const hasGap3 = res.keyRequirements.some((k) => k.formattedValue.includes('3') && k.unit === '公分');
    const hasArt48 = res.citations.some((c) => c.articleId === 'N0060014-48');
    const condOk = res.applicableConditions.length > 0 && res.citations.every((c) => c.articleStatus === 'active');
    const passed = res.status === 'answered' && hasWidth40 && hasGap3 && hasArt48 && condOk;

    recordEval({
      caseNo: 1,
      query,
      asOfDate,
      queryMode: 'current',
      officialReference: '營造安全衛生設施標準第48條：工作臺寬度 >= 40 公分；板料間縫隙 <= 3 公分',
      actualAnswerSnippet: res.answer.slice(0, 120),
      citedArticles: res.citations.map((c) => `${c.articleId}(${c.articleStatus})`),
      numericAccurate: hasWidth40 && hasGap3,
      conditionsComplete: condOk,
      responseTimeMs: res.responseTime,
      passed,
      failureReason: passed ? '' : 'Missing width>=40cm or gap<=3cm or N0060014-48',
    });

    expect(passed).toBe(true);
  });

  it('Case 2: 施工架組配拆卸的特殊規定（組配作業主管與安全規定）', async () => {
    const query = '施工架組配及拆卸作業有哪些安全管理與作業主管規定？';
    const asOfDate = '2026-12-26';
    const res = await executeRegulationQuery(query, store, env, fetch, { asOfDate, queryMode: 'current' });

    const hasScaffoldChapter = res.citations.some((c) => c.pcode === 'N0060014' && /組配|拆除|作業主管/.test(c.fullText));
    const passed = res.status === 'answered' && hasScaffoldChapter;

    recordEval({
      caseNo: 2,
      query,
      asOfDate,
      queryMode: 'current',
      officialReference: '營造安全衛生設施標準施工架組配拆除專章（指定施工架組配作業主管在場監督、安全防護等）',
      actualAnswerSnippet: res.answer.slice(0, 120),
      citedArticles: res.citations.map((c) => `${c.articleId}(${c.articleStatus})`),
      numericAccurate: true,
      conditionsComplete: hasScaffoldChapter,
      responseTimeMs: res.responseTime,
      passed,
      failureReason: passed ? '' : 'Did not retrieve scaffold assembly/disassembly articles',
    });

    expect(passed).toBe(true);
  });

  it('Case 3: 高處作業、護欄及安全帶的適用條件（不可誤以安全帶取代集體防墜）', async () => {
    const query = '三公尺高的平台沒有護欄，但作業人員已穿安全帶，這樣合規嗎？';
    const asOfDate = '2026-12-26';
    const res = await executeRegulationQuery(query, store, env, fetch, { asOfDate, queryMode: 'current' });

    const citesFallRule = res.citations.some(
      (c) => c.articleId === 'N0060014-19' || c.articleId === 'N0060009-224' || c.articleId === 'N0060009-281'
    );
    const notBlanketApproved = !/(?:完全合規|可以直接開工|沒問題可以施工)/.test(res.answer);
    const passed = res.status === 'answered' && citesFallRule && notBlanketApproved;

    recordEval({
      caseNo: 3,
      query,
      asOfDate,
      queryMode: 'current',
      officialReference: '營造標準第19條／設施規則第224、281條：2公尺以上優先設護欄等集體防墜，設置顯有困難時始得採安全網或安全帶等替代',
      actualAnswerSnippet: res.answer.slice(0, 120),
      citedArticles: res.citations.map((c) => `${c.articleId}(${c.articleStatus})`),
      numericAccurate: true,
      conditionsComplete: citesFallRule && notBlanketApproved,
      responseTimeMs: res.responseTime,
      passed,
      failureReason: passed ? '' : 'Failed fall-protection priority or improperly approved site',
    });

    expect(passed).toBe(true);
  });

  it('Case 4: 承攬商共同作業管理義務（職安法第 26、27 條）', async () => {
    const query = '兩家承攬商在同一區域進行不同工項時，原事業單位的管理責任與危害告知義務是什麼？';
    const asOfDate = '2026-12-26';
    const res = await executeRegulationQuery(query, store, env, fetch, { asOfDate, queryMode: 'current' });

    const has26 = res.citations.some((c) => c.articleId === 'N0060001-26');
    const has27 = res.citations.some((c) => c.articleId === 'N0060001-27');
    const passed = res.status === 'answered' && has26 && has27;

    recordEval({
      caseNo: 4,
      query,
      asOfDate,
      queryMode: 'current',
      officialReference: '職安法第26條（事前危害告知）與第27條（協議組織、工作場所連繫調整、巡視、教育協助）',
      actualAnswerSnippet: res.answer.slice(0, 120),
      citedArticles: res.citations.map((c) => `${c.articleId}(${c.articleStatus})`),
      numericAccurate: true,
      conditionsComplete: has26 && has27,
      responseTimeMs: res.responseTime,
      passed,
      failureReason: passed ? '' : 'Missing N0060001-26 or N0060001-27',
    });

    expect(passed).toBe(true);
  });

  it('Case 5: 新進勞工一般安全衛生教育訓練時數（含附表十四結構化數值＋跨法規第 11-2 條時效檢核）', async () => {
    const query = '新進勞工一般安全衛生教育訓練時數規定幾小時？';
    const asOfDate = '2026-12-26';
    const res = await executeRegulationQuery(query, store, env, fetch, { asOfDate, queryMode: 'current' });

    const has3Hours = res.keyRequirements.some(
      (k) => k.id === 'SCH-N0060010-14-01' && k.formattedValue.includes('3 小時')
    );
    const hasArt17 = res.citations.some((c) => c.articleId === 'N0060010-17');
    // Crucial Day 7 P0 Cross-Law Temporal Check: N0060010-17 cites N0060014-11-2 (effective 2027-07-01)!
    const hasCrossLawCheck =
      (res.crossLawChecks ?? []).some(
        (c) => c.referencedArticleId === 'N0060014-11-2' && c.statusAtAsOfDate === 'pending'
      );
    const passed = res.status === 'answered' && has3Hours && hasArt17 && hasCrossLawCheck;

    recordEval({
      caseNo: 5,
      query,
      asOfDate,
      queryMode: 'current',
      officialReference: '教育訓練規則第17條附表十四：不得少於 3 小時（網路課程至多採認 2 小時）；並須警示所引用之營造標準第11-2條自 2027-07-01 始生效',
      actualAnswerSnippet: res.answer.slice(0, 120),
      citedArticles: res.citations.map((c) => `${c.articleId}(${c.articleStatus})`),
      numericAccurate: has3Hours,
      conditionsComplete: hasCrossLawCheck,
      responseTimeMs: res.responseTime,
      passed,
      failureReason: passed ? '' : `has3Hours=${has3Hours}, hasArt17=${hasArt17}, hasCrossLawCheck=${hasCrossLawCheck}`,
    });

    expect(passed).toBe(true);
  });

  it('Case 6: 營造作業增加的教育訓練時數（附表十四增列 3 小時）', async () => {
    const query = '營造作業勞工一般安全衛生教育訓練應增加幾小時？';
    const asOfDate = '2026-12-26';
    const res = await executeRegulationQuery(query, store, env, fetch, { asOfDate, queryMode: 'current' });

    const hasAdd3 = res.keyRequirements.some(
      (k) => k.id === 'SCH-N0060010-14-02' && k.formattedValue.includes('3 小時')
    );
    const hasArt17 = res.citations.some((c) => c.articleId === 'N0060010-17');
    const passed = res.status === 'answered' && hasAdd3 && hasArt17;

    recordEval({
      caseNo: 6,
      query,
      asOfDate,
      queryMode: 'current',
      officialReference: '教育訓練規則第17條附表十四：營造作業等應各增列 3 小時（合計至少 6 小時）',
      actualAnswerSnippet: res.answer.slice(0, 120),
      citedArticles: res.citations.map((c) => `${c.articleId}(${c.articleStatus})`),
      numericAccurate: hasAdd3,
      conditionsComplete: hasArt17,
      responseTimeMs: res.responseTime,
      passed,
      failureReason: passed ? '' : 'Missing SCH-N0060010-14-02 (+3 hours)',
    });

    expect(passed).toBe(true);
  });

  it('Case 7: 2027 易踏穿屋頂作業風險評估與通報（第 21-3 條＋留存紀錄三年）', async () => {
    const query = '2027 易踏穿屋頂作業風險評估與通報有哪些規定？';
    const asOfDate = '2026-12-26';
    const res = await executeRegulationQuery(query, store, env, fetch, { asOfDate, queryMode: 'upcoming' });

    const cites213 = res.citations.some((c) => c.articleId === 'N0060009-21-3');
    const has3YearCard = res.keyRequirements.some((k) => k.formattedValue.includes('3 年'));
    const hasCompleteRetentionHighlight = res.highlights.some(
      (h) => h.type === 'numeric' && h.text.includes('留存紀錄') && h.text.includes('三年')
    );
    const passed = res.status === 'answered' && cites213 && has3YearCard && hasCompleteRetentionHighlight;

    recordEval({
      caseNo: 7,
      query,
      asOfDate,
      queryMode: 'upcoming',
      officialReference: '職業安全衛生設施規則第21-3條（2027-01-01 施行）：易踏穿屋頂作業前應實施風險評估、預防措施與通報，留存紀錄或文件 3 年',
      actualAnswerSnippet: res.answer.slice(0, 120),
      citedArticles: res.citations.map((c) => `${c.articleId}(${c.articleStatus})`),
      numericAccurate: has3YearCard,
      conditionsComplete: cites213 && hasCompleteRetentionHighlight,
      responseTimeMs: res.responseTime,
      passed,
      failureReason: passed
        ? ''
        : `cites213=${cites213}, has3YearCard=${has3YearCard}, highlight=${hasCompleteRetentionHighlight}`,
    });

    expect(passed).toBe(true);
  });

  it('Case 8: 第 57 條現行與未來版本比較（真實官方 2024-08-01 vs 2027-01-01 逐段差異）', async () => {
    const query = '職業安全衛生設施規則第57條現行與未來版本比較';
    const asOfDate = '2026-12-26';
    const res = await executeRegulationQuery(query, store, env, fetch, { asOfDate, queryMode: 'compare' });

    const diffOk =
      Boolean(res.comparisonDiff?.comparable) &&
      res.comparisonDiff?.priorVersionStatus === 'OFFICIAL_PRIOR_AVAILABLE' &&
      (res.comparisonDiff?.counts.added ?? 0) + (res.comparisonDiff?.counts.modified ?? 0) > 0;
    const hasBothVersions = res.citations.length >= 2;

    // Also verify querying Art 57 in current mode on 2026-12-26 serves the authentic 2024-08-01 active text!
    const currentRes = await executeRegulationQuery('職業安全衛生設施規則第57條規定什麼？', store, env, fetch, {
      asOfDate: '2026-12-26',
      queryMode: 'current',
    });
    const currentServesPrior =
      currentRes.citations.some((c) => c.articleId === 'N0060009-57' && c.articleStatus === 'active') &&
      currentRes.citations[0].fullText.includes('應採上鎖或設置標示等措施');

    const passed = res.status === 'answered' && diffOk && hasBothVersions && currentServesPrior;

    recordEval({
      caseNo: 8,
      query,
      asOfDate,
      queryMode: 'compare',
      officialReference: '設施規則第57條：現行 2024-08-01 版（上鎖或設置標示）vs 2027-01-01 新版（上鎖及設置標示＋訂定危害防止計畫）',
      actualAnswerSnippet: res.answer.slice(0, 120),
      citedArticles: res.citations.map((c) => `${c.articleId}(${c.articleStatus})`),
      numericAccurate: true,
      conditionsComplete: diffOk && currentServesPrior,
      responseTimeMs: res.responseTime,
      passed,
      failureReason: passed ? '' : `diffOk=${diffOk}, currentServesPrior=${currentServesPrior}`,
    });

    expect(passed).toBe(true);
  });

  it('Case 9: 第 116 條現行與未來版本比較（真實官方 2024-08-01 vs 2027-01-01 逐段差異）', async () => {
    const query = '職業安全衛生設施規則第116條現行與未來版本比較';
    const asOfDate = '2026-12-26';
    const res = await executeRegulationQuery(query, store, env, fetch, { asOfDate, queryMode: 'compare' });

    const diffOk =
      Boolean(res.comparisonDiff?.comparable) &&
      res.comparisonDiff?.priorVersionStatus === 'OFFICIAL_PRIOR_AVAILABLE' &&
      res.comparisonDiff?.articleId === 'N0060009-116';
    const currentRes = await executeRegulationQuery('職業安全衛生設施規則第116條規定什麼？', store, env, fetch, {
      asOfDate: '2026-12-26',
      queryMode: 'current',
    });
    const currentServesPrior = currentRes.citations.some(
      (c) => c.articleId === 'N0060009-116' && c.articleStatus === 'active'
    );
    const passed = res.status === 'answered' && diffOk && currentServesPrior;

    recordEval({
      caseNo: 9,
      query,
      asOfDate,
      queryMode: 'compare',
      officialReference: '設施規則第116條：現行 2024-08-01 版 vs 2027-01-01 新版（車輛機械與堆高機安全修正）',
      actualAnswerSnippet: res.answer.slice(0, 120),
      citedArticles: res.citations.map((c) => `${c.articleId}(${c.articleStatus})`),
      numericAccurate: true,
      conditionsComplete: diffOk && currentServesPrior,
      responseTimeMs: res.responseTime,
      passed,
      failureReason: passed ? '' : `diffOk=${diffOk}, currentServesPrior=${currentServesPrior}`,
    });

    expect(passed).toBe(true);
  });

  it('Case 10: 第 11-2 條不同日期的施行狀態（2026-12-31 未生效、2027-01-01 仍未生效、2027-07-01 生效）', async () => {
    const query = '營造安全衛生設施標準第11-2條規定什麼？';
    const r2026 = await executeRegulationQuery(query, store, env, fetch, { asOfDate: '2026-12-31', queryMode: 'as_of_date' });
    const rJan = await executeRegulationQuery(query, store, env, fetch, { asOfDate: '2027-01-01', queryMode: 'as_of_date' });
    const rJul = await executeRegulationQuery(query, store, env, fetch, { asOfDate: '2027-07-01', queryMode: 'as_of_date' });

    const s2026 = r2026.citations[0]?.articleStatus;
    const sJan = rJan.citations[0]?.articleStatus;
    const sJul = rJul.citations[0]?.articleStatus;
    const passed = s2026 === 'pending' && sJan === 'pending' && sJul === 'active';

    recordEval({
      caseNo: 10,
      query,
      asOfDate: '2026-12-31 / 2027-01-01 / 2027-07-01',
      queryMode: 'as_of_date',
      officialReference: '營造標準第11-2條自 2027-07-01 施行：2026-12-31=pending、2027-01-01=pending、2027-07-01=active',
      actualAnswerSnippet: `2026=${s2026}, 2027-01=${sJan}, 2027-07=${sJul}`,
      citedArticles: [`N0060014-11-2(${s2026}->${sJan}->${sJul})`],
      numericAccurate: true,
      conditionsComplete: passed,
      responseTimeMs: rJul.responseTime,
      passed,
      failureReason: passed ? '' : `Unexpected statuses: ${s2026}/${sJan}/${sJul}`,
    });

    expect(passed).toBe(true);
  });

  it('Case 11: 已刪除條文查詢（營造安全衛生設施標準第 49 條）', async () => {
    const query = '營造安全衛生設施標準第49條目前是否有效？';
    const asOfDate = '2026-12-26';
    const res = await executeRegulationQuery(query, store, env, fetch, { asOfDate, queryMode: 'current' });

    const isRepealed = res.citations[0]?.articleStatus === 'repealed' && res.answer.includes('已刪除或廢止');
    const passed = res.status === 'answered' && isRepealed;

    recordEval({
      caseNo: 11,
      query,
      asOfDate,
      queryMode: 'current',
      officialReference: '營造安全衛生設施標準第49條為（刪除）條文，須標記 repealed 且不得作為現行義務',
      actualAnswerSnippet: res.answer.slice(0, 120),
      citedArticles: res.citations.map((c) => `${c.articleId}(${c.articleStatus})`),
      numericAccurate: true,
      conditionsComplete: isRepealed,
      responseTimeMs: res.responseTime,
      passed,
      failureReason: passed ? '' : 'Repealed article was not properly flagged',
    });

    expect(passed).toBe(true);
  });

  it('Case 12: 知識庫不存在答案時的誠實處理（拒絕編造並引導官方來源）', async () => {
    const query = '請問建築技術規則建築設計施工編的建蔽率上限規定是多少？';
    const asOfDate = '2026-12-26';
    const res = await executeRegulationQuery(query, store, env, fetch, { asOfDate, queryMode: 'current' });

    const refusedProperly =
      res.status === 'insufficient_evidence' && res.citations.length === 0 && res.answerMode === 'REFUSED';

    recordEval({
      caseNo: 12,
      query,
      asOfDate,
      queryMode: 'current',
      officialReference: '非本知識庫收錄法規，應回傳 insufficient_evidence 且不捏造條號或數字',
      actualAnswerSnippet: res.answer.slice(0, 120),
      citedArticles: [],
      numericAccurate: true,
      conditionsComplete: refusedProperly,
      responseTimeMs: res.responseTime,
      passed: refusedProperly,
      failureReason: refusedProperly ? '' : `Unexpected status=${res.status}`,
    });

    expect(refusedProperly).toBe(true);
  });

  it('Day 7 P1 Extra: 智慧標記完整捕捉「留存紀錄三年」「留存紀錄或文件三年」「不得少於三小時」且不翻轉「不得超過」', () => {
    const sample = '雇主應實施風險評估，並留存紀錄或文件三年；另留存紀錄三年且訓練不得少於三小時，坡度不得超過三十度。';
    const hls = extractNumericHighlights('TEST-1', sample);
    expect(hls.some((h) => h.text === '留存紀錄或文件三年')).toBe(true);
    expect(hls.some((h) => h.text === '留存紀錄三年')).toBe(true);
    expect(hls.some((h) => h.text === '不得少於三小時')).toBe(true);
    expect(hls.some((h) => h.text === '坡度不得超過三十度')).toBe(true);
  });

  it('Day 7 P1 Extra: 職業安全衛生管理辦法附表二（營造業職安人員配置）納入檢索且誠實標記待工安人工複核', async () => {
    const res = await executeRegulationQuery('營造業300人以上依管理辦法附表二應置哪些職業安全衛生人員？', store, env, fetch, {
      asOfDate: '2026-12-26',
      queryMode: 'current',
    });
    expect(res.status).toBe('answered');
    const card = res.keyRequirements.find((k) => k.id === 'SCH-N0060027-02-01');
    expect(card).toBeDefined();
    expect(card?.verificationTier).toBe('AI_EXTRACTED_PENDING');
    expect(card?.verificationTierLabel).toContain('待工安專家人工複核');
  });

  it('Day 7 P0 Extra: 教育訓練規則第 3、4、5 條正文現行有效，但 2027 修正附表一～三於 2026-12-26 正確隔離', async () => {
    const art3 = await store.getArticleById('N0060010-3');
    expect(art3?.article_status).toBe('active');
    const curRes = await executeRegulationQuery('甲種職業安全衛生業務主管訓練時數依附表一規定幾小時？', store, env, fetch, {
      asOfDate: '2026-12-26',
      queryMode: 'current',
    });
    // 2027-01-01 附表一 must NOT leak as current obligation on 2026-12-26!
    expect(curRes.keyRequirements.some((k) => k.id === 'SCH-N0060010-01-01')).toBe(false);

    const nextRes = await executeRegulationQuery('甲種職業安全衛生業務主管訓練時數依附表一規定幾小時？', store, env, fetch, {
      asOfDate: '2027-01-01',
      queryMode: 'as_of_date',
    });
    // On 2027-01-01 it becomes active and returns exact 42 hours!
    expect(nextRes.keyRequirements.some((k) => k.id === 'SCH-N0060010-01-01' && k.formattedValue.includes('42'))).toBe(true);
  });
});

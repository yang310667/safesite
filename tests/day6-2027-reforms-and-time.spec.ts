import { describe, expect, it } from 'vitest';
import type { WorkerEnv } from '../worker/src/types';
import { executeRegulationQuery } from '../worker/src/services/regulationQueryPipeline';
import {
  computeDynamicReformStatus,
  computeOfficialTextDiff,
  getTaipeiTodayIso,
} from '../worker/src/services/reformService';
import { createMemoryRegulationFixtures } from './helpers/memoryRegulationStore';

const env = {
  DB: {} as WorkerEnv['DB'],
  ENVIRONMENT: 'test',
  MAX_QUERY_LENGTH: '300',
  LLM_TIMEOUT_MS: '500',
} as WorkerEnv;

describe('SafeSite Day 6 — 2027 Reforms, Time-Aware RAG (2026-12-31 / 2027-01-01 / 2027-07-01) & Credibility', () => {
  // =========================================================================
  // 1. Dynamic Asia/Taipei Status & Date Simulation Tests
  // =========================================================================
  it('T-01: Asia/Taipei 動態施行狀態計算（2026-12-31 vs 2027-01-01 vs 2027-07-01）絕不寫死', () => {
    // Verify Asia/Taipei date helper outputs YYYY-MM-DD
    expect(getTaipeiTodayIso(new Date('2026-12-31T16:30:00Z'))).toBe('2027-01-01'); // UTC+8 crosses midnight!

    // On 2026-12-31: Jan 1 reform is UPCOMING (1 day left), Jul 1 reform is PHASED
    const jan1Before = computeDynamicReformStatus('2027-01-01', false, '2026-12-31');
    expect(jan1Before.status).toBe('UPCOMING');
    expect(jan1Before.label).toBe('即將施行');
    expect(jan1Before.daysRemaining).toBe(1);

    const jul1Before = computeDynamicReformStatus('2027-07-01', true, '2026-12-31');
    expect(jul1Before.status).toBe('PHASED');
    expect(jul1Before.label).toBe('分階段施行');

    // On 2027-01-01: Jan 1 reform flips to EFFECTIVE, Jul 1 reform STILL stays PHASED!
    const jan1OnDay = computeDynamicReformStatus('2027-01-01', false, '2027-01-01');
    expect(jan1OnDay.status).toBe('EFFECTIVE');
    expect(jan1OnDay.label).toBe('已正式施行');

    const jul1OnJan1 = computeDynamicReformStatus('2027-07-01', true, '2027-01-01');
    expect(jul1OnJan1.status).toBe('PHASED');

    // On 2027-07-01: Jul 1 reform also becomes EFFECTIVE
    const jul1OnDay = computeDynamicReformStatus('2027-07-01', true, '2027-07-01');
    expect(jul1OnDay.status).toBe('EFFECTIVE');

    // Unknown effectiveDate -> PENDING_CONFIRMATION
    const unknown = computeDynamicReformStatus(null, false, '2026-12-31');
    expect(unknown.status).toBe('PENDING_CONFIRMATION');
    expect(unknown.label).toBe('生效狀態待確認');
  });

  it('T-02: 日期模擬 2026-12-31 vs 2027-01-01 vs 2027-07-01 — 條文生效隔離與分階段施行精準驗證', async () => {
    const { store } = createMemoryRegulationFixtures();

    // 2026-12-31: N0060009 第 21-3 條 MUST NOT be treated as active current law
    const dec31 = await executeRegulationQuery(
      '職業安全衛生設施規則第21-3條規定什麼？',
      store,
      env,
      fetch,
      { asOfDate: '2026-12-31', queryMode: 'current' }
    );
    expect(dec31.verificationStatus).toBe('PARTIAL_MANUAL_CHECK');
    expect(dec31.answer).toContain('尚未生效');
    expect(dec31.citations[0].articleStatus).toBe('pending');

    // 2027-01-01: N0060009 第 21-3 條 automatically becomes active!
    const jan1 = await executeRegulationQuery(
      '職業安全衛生設施規則第21-3條規定什麼？',
      store,
      env,
      fetch,
      { asOfDate: '2027-01-01', queryMode: 'current' }
    );
    expect(jan1.status).toBe('answered');
    expect(jan1.citations[0].articleStatus).toBe('active');
    expect(jan1.answer).not.toContain('尚未生效');

    // 2027-01-01: N0060014 第 11-2 條 (effective 2027-07-01) MUST STILL remain pending!
    const jul1StillPending = await executeRegulationQuery(
      '營造安全衛生設施標準第11-2條規定什麼？',
      store,
      env,
      fetch,
      { asOfDate: '2027-01-01', queryMode: 'current' }
    );
    expect(jul1StillPending.citations[0].articleStatus).toBe('pending');
    expect(jul1StillPending.answer).toContain('尚未生效');

    // 2027-07-01: N0060014 第 11-2 條 automatically becomes active!
    const jul1Active = await executeRegulationQuery(
      '營造安全衛生設施標準第11-2條規定什麼？',
      store,
      env,
      fetch,
      { asOfDate: '2027-07-01', queryMode: 'current' }
    );
    expect(jul1Active.citations[0].articleStatus).toBe('active');
    expect(jul1Active.answer).not.toContain('尚未生效');
  });

  it('T-03: 條文有未生效新版本時，current 模式保留並檢索現行有效之官方原版本（不將整個條號排除）', async () => {
    const { store } = createMemoryRegulationFixtures({
      priorVersions: [
        {
          id: 'PRIOR-N0060009-57',
          article_id: 'N0060009-57',
          pcode: 'N0060009',
          article_no: '第 57 條',
          version_label: 'MOJ-2024-08-01（現行原版）',
          effective_from: '2024-08-01',
          effective_until: '2026-12-31',
          full_text: '雇主對於機械之掃除、上油、檢查、修理或調整有導致危害勞工之虞者，應停止相關機械運轉及送料，並採上鎖或設置標示等措施。',
          official_source_url: 'https://law.moj.gov.tw/LawClass/LawSingle.aspx?pcode=N0060009&flno=57',
        },
      ],
    });

    // On 2026-12-31 in current mode -> serves active prior version + notes upcoming 2027-01-01 amendment!
    const res = await executeRegulationQuery(
      '職業安全衛生設施規則第57條規定什麼？',
      store,
      env,
      fetch,
      { asOfDate: '2026-12-31', queryMode: 'current' }
    );
    expect(res.status).toBe('answered');
    expect(res.citations[0].articleStatus).toBe('active');
    expect(res.citations[0].fullText).toContain('應停止相關機械運轉及送料');
    expect(res.verificationNotes.some((n) => n.includes('2027-01-01') && n.includes('原版本'))).toBe(true);
  });

  // =========================================================================
  // 2. 2027 New Reform Hub Queries (Section 4.5)
  // =========================================================================
  it('T-04: 「明年元旦開始有哪些工安新規定？」僅回傳 2027-01-01 元旦新制，不混入 2027-07-01 條文', async () => {
    const { store } = createMemoryRegulationFixtures();
    const res = await executeRegulationQuery(
      '明年元旦開始有哪些工安新規定？',
      store,
      env,
      fetch,
      { asOfDate: '2026-12-25', queryMode: 'upcoming' }
    );
    expect(res.status).toBe('answered');
    expect(res.answer).toContain('2027-01-01');
    expect(res.answer).toContain('第 21-3 條');
    // Must NOT misclassify 2027-07-01 N0060014-11-2 as 元旦新制!
    expect(res.citations.some((c) => c.articleId === 'N0060014-11-2')).toBe(false);
  });

  it('T-05: 「哪些危險作業需要事前通報？」命中設施規則第 21-3 條並列出五大類作業與 3 年紀錄保存', async () => {
    const { store } = createMemoryRegulationFixtures();
    const res = await executeRegulationQuery(
      '哪些危險作業需要事前通報？',
      store,
      env,
      fetch,
      { asOfDate: '2026-12-25', queryMode: 'upcoming' }
    );
    expect(res.status).toBe('answered');
    expect(res.citations.some((c) => c.articleId === 'N0060009-21-3')).toBe(true);
    expect(res.answer).toContain('風險評估');
    expect(res.answer).toContain('3 年');
  });

  it('T-06: 「2027年的教育訓練規定有何改變？」連結附表一～三官方 PDF 且不以 AI 捏造附表時數', async () => {
    const { store } = createMemoryRegulationFixtures();
    const res = await executeRegulationQuery(
      '2027年的教育訓練規定有何改變？',
      store,
      env,
      fetch,
      { asOfDate: '2026-12-25', queryMode: 'compare' }
    );
    expect(res.status).toBe('answered');
    expect(res.answer).toContain('附表一');
    expect((res.attachments || []).some((a) => a.pcode === 'N0060010')).toBe(true);
    expect(res.answer).toContain('絕不以 AI 憑空生成舊法規');
  });

  // =========================================================================
  // 3. Diff Credibility & Honesty Tests (Section 8)
  // =========================================================================
  it('T-07: 新舊條文比較安全防線 — 缺官方舊版誠實拒絕捏造；有官方舊版時精確標示增刪修', () => {
    // Missing official prior archive -> comparable=false, explicit honest warning
    const missingPrior = computeOfficialTextDiff({
      priorVersionStatus: 'PRIOR_UNAVAILABLE_PENDING_ARCHIVE',
      priorText: '',
      newText: '修正後條文第一項\n修正後條文第二項',
    });
    expect(missingPrior.comparable).toBe(false);
    expect(missingPrior.notice).toContain('尚無匯入之官方歷史舊版本');
    expect(missingPrior.notice).toContain('絕不以 AI 憑空生成舊法規');

    // Newly added article -> all lines marked 'added'
    const newArticle = computeOfficialTextDiff({
      priorVersionStatus: 'NEW_ARTICLE_NO_PRIOR',
      priorText: '',
      newText: '增訂條文第一項\n增訂條文第二項',
    });
    expect(newArticle.comparable).toBe(true);
    expect(newArticle.lines.every((l) => l.type === 'added')).toBe(true);

    // Official prior available -> accurate added / modified / unchanged / removed diff
    const officialDiff = computeOfficialTextDiff({
      priorVersionStatus: 'OFFICIAL_PRIOR_AVAILABLE',
      priorText: '第一項不變條文。\n第二項原規定上鎖標示。\n第三項已刪除規定。',
      newText: '第一項不變條文。\n第二項修正為上鎖標示並訂定危害防止計畫。',
    });
    expect(officialDiff.comparable).toBe(true);
    expect(officialDiff.lines[0].type).toBe('unchanged');
    expect(officialDiff.lines[1].type).toBe('modified');
    expect(officialDiff.lines[2].type).toBe('removed');
  });
});

import { beforeAll, describe, expect, it } from 'vitest';
import type { WorkerEnv } from '../worker/src/types';
import type { RegulationDataStore } from '../worker/src/repositories/regulationRepository';
import { executeRegulationQuery } from '../worker/src/services/regulationQueryPipeline';
import { createMemoryRegulationFixtures } from './helpers/memoryRegulationStore';

const env = {
  DB: {} as WorkerEnv['DB'],
  ENVIRONMENT: 'test',
  MAX_QUERY_LENGTH: '300',
  LLM_TIMEOUT_MS: '500',
} as WorkerEnv;

describe('SafeSite Day 6 — Expanded 3 Regulations 30-Case Suite (10 per Regulation)', () => {
  let store: RegulationDataStore;

  beforeAll(() => {
    store = createMemoryRegulationFixtures().store;
  });

  // =========================================================================
  // Part A: 職業安全衛生法施行細則 (N0060002) — 10 cases
  // =========================================================================
  describe('A. 職業安全衛生法施行細則 (N0060002) — 10 題', () => {
    const cases: Array<{ id: string; query: string; expectArticle?: string }> = [
      { id: 'D6-02-01', query: '職業安全衛生法施行細則第36條關於危害告知方式有什麼規定？', expectArticle: 'N0060002-36' },
      { id: 'D6-02-02', query: '職業安全衛生法施行細則第37條共同作業的定義是什麼？', expectArticle: 'N0060002-37' },
      { id: 'D6-02-03', query: '職業安全衛生法施行細則第38條協議組織應協議哪些事項？', expectArticle: 'N0060002-38' },
      { id: 'D6-02-04', query: '職業安全衛生法施行細則第31條目前是否有效？', expectArticle: 'N0060002-31' }, // repealed check!
      { id: 'D6-02-05', query: '職業安全衛生法施行細則第41條關於安全衛生工作守則內容的規定？', expectArticle: 'N0060002-41' },
      { id: 'D6-02-06', query: '職業安全衛生法施行細則第25條關於立即發生危險之虞的規定？', expectArticle: 'N0060002-25' },
      { id: 'D6-02-07', query: '職業安全衛生法施行細則第32條關於職業安全衛生管理計畫事項？', expectArticle: 'N0060002-32' },
      { id: 'D6-02-08', query: '職業安全衛生法施行細則第36-1條的內容是什麼？', expectArticle: 'N0060002-36-1' },
      { id: 'D6-02-09', query: '職業安全衛生法施行細則第51條關於職業災害調查紀錄規定？', expectArticle: 'N0060002-51' },
      { id: 'D6-02-10', query: '職業安全衛生法施行細則對承攬共同作業協議組織與危害告知的規定？' },
    ];

    for (const tc of cases) {
      it(`${tc.id}: ${tc.query}`, async () => {
        const res = await executeRegulationQuery(tc.query, store, env, fetch, { asOfDate: '2026-12-25' });
        expect(res.status).toBe('answered');
        expect(res.citations.some((c) => c.pcode === 'N0060002')).toBe(true);
        if (tc.expectArticle) {
          expect(res.citations.some((c) => c.articleId === tc.expectArticle)).toBe(true);
        }
        if (tc.expectArticle === 'N0060002-31') {
          expect(res.citations[0].articleStatus).toBe('repealed');
          expect(res.answer).toContain('已刪除或廢止');
        }
      });
    }
  });

  // =========================================================================
  // Part B: 職業安全衛生管理辦法 (N0060027) — 10 cases
  // =========================================================================
  describe('B. 職業安全衛生管理辦法 (N0060027) — 10 題', () => {
    const cases: Array<{ id: string; query: string; expectArticle?: string; expectAttachment?: boolean }> = [
      { id: 'D6-27-01', query: '職業安全衛生管理辦法第3條關於各類事業應置職業安全衛生人員配置與附表二規定？', expectArticle: 'N0060027-3', expectAttachment: true },
      { id: 'D6-27-02', query: '職業安全衛生管理辦法第2-1條關於職業安全衛生管理單位設置規定？', expectArticle: 'N0060027-2-1' },
      { id: 'D6-27-03', query: '職業安全衛生管理辦法第5-1條關於職業安全衛生管理業務職責？', expectArticle: 'N0060027-5-1' },
      { id: 'D6-27-04', query: '職業安全衛生管理辦法第10條職業安全衛生委員會組成與開會頻率？', expectArticle: 'N0060027-10' },
      { id: 'D6-27-05', query: '職業安全衛生管理辦法第12-1條職業安全衛生管理計畫訂定規定？', expectArticle: 'N0060027-12-1' },
      { id: 'D6-27-06', query: '職業安全衛生管理辦法第12-2條職業安全衛生管理系統建置對象？', expectArticle: 'N0060027-12-2' },
      { id: 'D6-27-07', query: '職業安全衛生管理辦法第43條施工架定期檢查規定？', expectArticle: 'N0060027-43' },
      { id: 'D6-27-08', query: '職業安全衛生管理辦法第79條自動檢查計畫訂定規定？', expectArticle: 'N0060027-79' },
      { id: 'D6-27-09', query: '職業安全衛生管理辦法第80條自動檢查紀錄保存年限規定？', expectArticle: 'N0060027-80' },
      { id: 'D6-27-10', query: '工安人員配置與職業安全衛生管理辦法自動檢查有什麼規定？' },
    ];

    for (const tc of cases) {
      it(`${tc.id}: ${tc.query}`, async () => {
        const res = await executeRegulationQuery(tc.query, store, env, fetch, { asOfDate: '2026-12-25' });
        expect(res.status).toBe('answered');
        expect(res.citations.some((c) => c.pcode === 'N0060027')).toBe(true);
        if (tc.expectArticle) {
          expect(res.citations.some((c) => c.articleId === tc.expectArticle)).toBe(true);
        }
        if (tc.expectAttachment) {
          expect((res.attachments || []).length).toBeGreaterThan(0);
          expect((res.attachments || []).some((a) => a.title.includes('附表二'))).toBe(true);
        }
      });
    }
  });

  // =========================================================================
  // Part C: 職業安全衛生教育訓練規則 (N0060010) — 10 cases
  // =========================================================================
  describe('C. 職業安全衛生教育訓練規則 (N0060010) — 10 題', () => {
    const cases: Array<{ id: string; query: string; expectArticle?: string; asOf?: string; expectAttachment?: boolean }> = [
      { id: 'D6-10-01', query: '職業安全衛生教育訓練規則第17條一般安全衛生教育訓練規定？', expectArticle: 'N0060010-17', expectAttachment: true },
      { id: 'D6-10-02', query: '職業安全衛生教育訓練規則第18條作業主管及一般勞工在職教育訓練規定？', expectArticle: 'N0060010-18', expectAttachment: true },
      { id: 'D6-10-03', query: '職業安全衛生教育訓練規則第11條有害作業主管安全衛生教育訓練？', expectArticle: 'N0060010-11', expectAttachment: true },
      { id: 'D6-10-04', query: '職業安全衛生教育訓練規則第12條營造作業主管教育訓練？', expectArticle: 'N0060010-12', expectAttachment: true },
      { id: 'D6-10-05', query: '職業安全衛生教育訓練規則第13條危險性機械操作人員訓練？', expectArticle: 'N0060010-13', expectAttachment: true },
      { id: 'D6-10-06', query: '職業安全衛生教育訓練規則第14條特殊作業人員安全衛生教育訓練？', expectArticle: 'N0060010-14', expectAttachment: true },
      { id: 'D6-10-07', query: '職業安全衛生教育訓練規則第15條急救人員教育訓練？', expectArticle: 'N0060010-15', expectAttachment: true },
      { id: 'D6-10-08', query: '職業安全衛生教育訓練規則第3條職業安全衛生業務主管訓練與附表一？', expectArticle: 'N0060010-3', asOf: '2027-01-01', expectAttachment: true },
      { id: 'D6-10-09', query: '職業安全衛生教育訓練規則第4條營造業職業安全衛生業務主管訓練？', expectArticle: 'N0060010-4', asOf: '2027-01-01', expectAttachment: true },
      { id: 'D6-10-10', query: '作業主管資格與一般安全衛生教育訓練在職回訓規定有哪些？' },
    ];

    for (const tc of cases) {
      it(`${tc.id}: ${tc.query}`, async () => {
        const res = await executeRegulationQuery(tc.query, store, env, fetch, {
          asOfDate: tc.asOf || '2026-12-25',
        });
        expect(res.status).toBe('answered');
        expect(res.citations.some((c) => c.pcode === 'N0060010')).toBe(true);
        if (tc.expectArticle) {
          expect(res.citations.some((c) => c.articleId === tc.expectArticle)).toBe(true);
        }
        if (tc.expectAttachment) {
          expect((res.attachments || []).length).toBeGreaterThan(0);
          expect(res.attachments!.every((a) => a.officialUrl.includes('law.moj.gov.tw'))).toBe(true);
        }
      });
    }
  });
});

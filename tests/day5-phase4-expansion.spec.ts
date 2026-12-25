import { beforeAll, describe, expect, it } from 'vitest';
import type { WorkerEnv } from '../worker/src/types';
import type { RegulationDataStore } from '../worker/src/repositories/regulationRepository';
import { executeRegulationQuery } from '../worker/src/services/regulationQueryPipeline';
import { createMemoryRegulationFixtures } from './helpers/memoryRegulationStore';
import { buildNonSensitiveDefectRegulationQuery } from '../src/utils/defectRegulationQuery';

const env = {
  DB: {} as WorkerEnv['DB'],
  ENVIRONMENT: 'test',
  MAX_QUERY_LENGTH: '300',
  LLM_TIMEOUT_MS: '500',
} as WorkerEnv;

describe('SafeSite Day 5 Phase 4 — Expanded 3 Regulations Dedicated Verification', () => {
  let store: RegulationDataStore;

  beforeAll(() => {
    store = createMemoryRegulationFixtures().store;
  });

  it('P4-01: 職業安全衛生法施行細則 (N0060002) — 協議組織應協議事項與共同作業定義查詢', async () => {
    const res = await executeRegulationQuery(
      '職業安全衛生法施行細則關於共同作業與協議組織應協議事項的規定是什麼？',
      store,
      env
    );
    expect(res.status).toBe('answered');
    expect(res.citations.some((c) => c.pcode === 'N0060002')).toBe(true);
    expect(res.citations.every((c) => c.articleStatus === 'active')).toBe(true);
  });

  it('P4-02: 職業安全衛生管理辦法 (N0060027) — 職業安全衛生管理人員與自動檢查規定查詢', async () => {
    const res = await executeRegulationQuery(
      '職業安全衛生管理辦法對於職業安全衛生管理計畫與自動檢查有什麼規定？',
      store,
      env
    );
    expect(res.status).toBe('answered');
    expect(res.citations.some((c) => c.pcode === 'N0060027')).toBe(true);
    expect(res.citations.every((c) => c.articleStatus === 'active')).toBe(true);
  });

  it('P4-03: 職業安全衛生教育訓練規則 (N0060010) — 一般安全衛生教育訓練與在職教育訓練時數查詢', async () => {
    const res = await executeRegulationQuery(
      '職業安全衛生教育訓練規則對一般安全衛生教育訓練及在職教育訓練時數有什麼規定？',
      store,
      env
    );
    expect(res.status).toBe('answered');
    expect(res.citations.some((c) => c.pcode === 'N0060010')).toBe(true);
    expect(res.citations.every((c) => c.articleStatus === 'active')).toBe(true);
  });

  it('P4-04: 擴充後三部新法規之已刪除條文與附表獨立施行日皆受狀態保護', async () => {
    const repealed細則 = await store.getArticleById('N0060002-5');
    expect(repealed細則?.article_status).toBe('repealed');

    // Day 7: N0060010 第 3 條條文本身現行有效，所屬附表一獨立於 2027-01-01 施行
    const active訓練 = await store.getArticleById('N0060010-3');
    expect(active訓練?.article_status).toBe('active');
    const atts = (await store.listAttachments?.({ pcode: 'N0060010', articleNo: '3' })) ?? [];
    expect(atts.some((a) => a.effective_date === '2027-01-01')).toBe(true);
  });

  it('P5-01: 缺失巡檢相關法規查詢自動過濾敏感聯絡資訊並帶入安全情境關鍵詞', () => {
    const q = buildNonSensitiveDefectRegulationQuery({
      defectType: 'FALL_PROTECTION',
      description: 'B棟3樓開口護欄拆除未恢復，請聯絡 0912-345-678 test@corp.com',
      potentialHazard: '人員墜落危害',
    });
    expect(q).not.toContain('0912-345-678');
    expect(q).not.toContain('test@corp.com');
    expect(q).toContain('墜落防護');
    expect(q).toContain('護欄');
  });
});

import { describe, expect, it } from 'vitest';
import type {
  RegulationArticleRecord,
  RegulationRecord,
  RegulationUpdateDiffRecord,
  RegulationVersionRecord,
  SafetyRequirementRecord,
} from '../worker/src/types';
import type { RegulationDataStore } from '../worker/src/repositories/regulationRepository';
import { anonymizeQueryForLog, verifyAdminAuth } from '../worker/src/security';
import { buildVerifiedRequirementCards, verifyLlmOutput } from '../worker/src/services/answerVerifier';
import {
  activateUpdateDiff,
  computeArticleVersionDiff,
  rollbackToVersionSnapshot,
  stageRegulationUpdateDiff,
} from '../worker/src/services/versionGovernanceService';

describe('SafeSite Day 4 — Governance, Admin Auth, Version Diff & Verifier Suite', () => {
  it('GOV-01: 後端管理員驗證採 Fail-Closed 且不受前端偽造角色標頭影響', () => {
    const reqWithSpoofedRole = new Request('https://example.com/api/admin/requirements', {
      headers: { 'X-Demo-Role': 'ADMIN' },
    });

    // Fail-closed when ADMIN_API_TOKEN is not configured on Worker
    const unconfigured = verifyAdminAuth(reqWithSpoofedRole, undefined);
    expect(unconfigured.ok).toBe(false);
    if (!unconfigured.ok) expect(unconfigured.status).toBe(503);

    // Rejects missing / wrong token even with spoofed frontend role header
    const wrong = verifyAdminAuth(reqWithSpoofedRole, 'super-secret-admin-token');
    expect(wrong.ok).toBe(false);
    if (!wrong.ok) expect(wrong.status).toBe(401);

    const badBearer = new Request('https://example.com/api/admin/requirements', {
      headers: { Authorization: 'Bearer wrong-token' },
    });
    const wrong2 = verifyAdminAuth(badBearer, 'super-secret-admin-token');
    expect(wrong2.ok).toBe(false);
    if (!wrong2.ok) expect(wrong2.status).toBe(401);

    // Accepts exact matching Bearer token
    const validReq = new Request('https://example.com/api/admin/requirements', {
      headers: {
        Authorization: 'Bearer super-secret-admin-token',
        'X-Admin-Reviewer': 'EHS-Lead-Lin',
      },
    });
    const ok = verifyAdminAuth(validReq, 'super-secret-admin-token');
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.adminIdentity).toBe('EHS-Lead-Lin');
  });

  it('GOV-02: pending / rejected / outdated 規範絕不作為已驗證答案卡片輸出', () => {
    const baseReq: Omit<SafetyRequirementRecord, 'id' | 'review_status'> = {
      regulation_id: 'REG-N0060009',
      pcode: 'N0060009',
      regulation_name: '職業安全衛生設施規則',
      article_id: 'N0060009-37',
      article_no: '第 37 條',
      paragraph_ref: '第 1 項第 3 款',
      topic: '梯具與施工通道',
      work_type: '固定梯',
      equipment_type: '固定梯',
      requirement_item: '固定梯踏條淨距',
      operator: '>=',
      numeric_value: 16.5,
      numeric_value_max: null,
      unit: '公分',
      applicable_conditions: '固定梯踏條與牆壁間淨距',
      exceptions: '無',
      verbatim_excerpt: '踏條與牆壁間應保持十六點五公分以上之淨距。',
      keywords: '固定梯',
      verified_by: null,
      verified_at: null,
      source_type: 'NATIONAL_LAW',
      effective_status: 'EFFECTIVE',
    };

    const cards = buildVerifiedRequirementCards([
      { ...baseReq, id: 'R-PENDING', review_status: 'pending' },
      { ...baseReq, id: 'R-REJECTED', review_status: 'rejected' },
      { ...baseReq, id: 'R-OUTDATED', review_status: 'outdated' },
      { ...baseReq, id: 'R-APPROVED', review_status: 'approved', verified_by: 'ADMIN' },
    ]);

    expect(cards).toHaveLength(1);
    expect(cards[0].id).toBe('R-APPROVED');
  });

  it('GOV-03: 官方 XML 版本差異比對、審核啟用、受影響規範標記 outdated 與快照回復閉環', async () => {
    const regs: RegulationRecord[] = [
      {
        id: 'REG-N0060014',
        pcode: 'N0060014',
        name: '營造安全衛生設施標準',
        category: '命令',
        source_type: 'NATIONAL_LAW',
        official_url: 'https://law.moj.gov.tw/LawClass/LawAll.aspx?pcode=N0060014',
        modified_date: '2026-06-30',
        effective_date: '2026-07-01',
        effective_note: '',
        version_label: 'MOJ-2026-06-30',
        effective_status: 'EFFECTIVE',
        last_synced_at: '2026-12-24T00:00:00Z',
      },
    ];

    let currentArticles: RegulationArticleRecord[] = [
      {
        id: 'N0060014-48',
        regulation_id: 'REG-N0060014',
        pcode: 'N0060014',
        regulation_name: '營造安全衛生設施標準',
        chapter: '第四章 施工架',
        article_no: '第 48 條',
        article_no_normalized: '48',
        paragraphs_json: '[]',
        full_text: '工作臺寬度應在四十公分以上，踏板間縫隙不得大於三公分。',
        topic_tags: '["施工架／鷹架"]',
        official_url: 'https://law.moj.gov.tw/LawClass/LawSingle.aspx?pcode=N0060014&flno=48',
        effective_status: 'EFFECTIVE',
      },
      {
        id: 'N0060014-49',
        regulation_id: 'REG-N0060014',
        pcode: 'N0060014',
        regulation_name: '營造安全衛生設施標準',
        chapter: '第四章 施工架',
        article_no: '第 49 條',
        article_no_normalized: '49',
        paragraphs_json: '[]',
        full_text: '原有第49條條文內容。',
        topic_tags: '[]',
        official_url: 'https://law.moj.gov.tw/LawClass/LawSingle.aspx?pcode=N0060014&flno=49',
        effective_status: 'EFFECTIVE',
      },
    ];

    const requirements: SafetyRequirementRecord[] = [
      {
        id: 'REQ-SCAFFOLD-WIDTH',
        regulation_id: 'REG-N0060014',
        pcode: 'N0060014',
        article_id: 'N0060014-48',
        article_no: '第 48 條',
        paragraph_ref: '第 1 項第 2 款',
        topic: '施工架／鷹架',
        work_type: '高處作業',
        equipment_type: '施工架',
        requirement_item: '工作臺寬度',
        operator: '>=',
        numeric_value: 40,
        numeric_value_max: null,
        unit: '公分',
        applicable_conditions: '高度二公尺以上施工架',
        exceptions: '無',
        verbatim_excerpt: '工作臺寬度應在四十公分以上',
        keywords: '施工架',
        review_status: 'approved',
        verified_by: 'ADMIN',
        verified_at: '2026-12-24T00:00:00Z',
        source_type: 'NATIONAL_LAW',
      },
    ];

    const versions: RegulationVersionRecord[] = [];
    const diffs: RegulationUpdateDiffRecord[] = [];

    const mockStore: RegulationDataStore = {
      async getRegulations() { return regs; },
      async getAliases() { return []; },
      async getArticleById(id) { return currentArticles.find((a) => a.id === id) ?? null; },
      async findArticlesByNumber() { return []; },
      async getVerifiedRequirements() { return requirements.filter((r) => r.review_status === 'approved'); },
      async searchArticles() { return []; },
      async getTopicCounts() { return {}; },
      async insertQueryLog() {},
      async updateQueryFeedback() { return true; },
      async getAllArticlesForPcode(pcode) { return currentArticles.filter((a) => a.pcode === pcode); },
      async listRequirementsForAdmin() { return requirements; },
      async insertUpdateDiff(d) { diffs.push(d); },
      async getUpdateDiffById(id) { return diffs.find((d) => d.id === id) ?? null; },
      async updateDiffStatus(id, status, reviewedBy, reviewNote) {
        const d = diffs.find((x) => x.id === id);
        if (!d) return false;
        d.status = status;
        d.reviewed_by = reviewedBy;
        d.review_note = reviewNote;
        return true;
      },
      async saveVersionSnapshot(s) {
        versions.push({ ...s, created_at: new Date().toISOString() });
      },
      async setActiveVersion(pcode, versionId, by) {
        for (const v of versions) {
          if (v.pcode === pcode) {
            v.is_active = v.id === versionId ? 1 : 0;
            if (v.id === versionId) v.activated_by = by;
          }
        }
      },
      async getVersionById(id) { return versions.find((v) => v.id === id) ?? null; },
      async replaceArticlesForPcode(_pcode, meta, nextArts) {
        regs[0].version_label = meta.versionLabel;
        regs[0].modified_date = meta.modifiedDate;
        currentArticles = nextArts.map((a) => ({ ...a, regulation_name: '營造安全衛生設施標準' }));
      },
      async markRequirementsOutdatedByArticleIds(articleIds, reason) {
        let count = 0;
        for (const r of requirements) {
          if (articleIds.includes(r.article_id)) {
            r.review_status = 'outdated';
            r.review_note = reason;
            count += 1;
          }
        }
        return count;
      },
    };

    // Step 1: Compute diff (48 modified, 49 removed, 50 added)
    const candidateArticles = [
      {
        id: 'N0060014-48',
        articleNo: '第 48 條',
        articleNoNormalized: '48',
        chapter: '第四章 施工架',
        fullText: '工作臺寬度應在四十五公分以上（假設新版修正測試），踏板間縫隙不得大於三公分。',
        effectiveStatus: 'EFFECTIVE' as const,
      },
      {
        id: 'N0060014-50',
        articleNo: '第 50 條',
        articleNoNormalized: '50',
        chapter: '第四章 施工架',
        fullText: '新增第50條條文內容。',
        effectiveStatus: 'EFFECTIVE' as const,
      },
    ];

    const pureDiff = computeArticleVersionDiff(currentArticles, candidateArticles, requirements);
    expect(pureDiff.addedCount).toBe(1);
    expect(pureDiff.modifiedCount).toBe(1);
    expect(pureDiff.removedCount).toBe(1);
    expect(pureDiff.affectedRequirementIds).toEqual(['REQ-SCAFFOLD-WIDTH']);

    // Step 2: Stage diff (must remain PENDING_REVIEW and NOT modify active articles yet!)
    const staged = await stageRegulationUpdateDiff(mockStore, {
      pcode: 'N0060014',
      toVersion: 'MOJ-2027-01-15',
      newModifiedDate: '2027-01-15',
      newEffectiveDate: '2027-02-01',
      newEffectiveStatus: 'EFFECTIVE',
      articles: candidateArticles,
      checkedBy: 'ADMIN_TEST',
    });
    expect(staged.diff.status).toBe('PENDING_REVIEW');
    expect(currentArticles[0].full_text).toContain('四十公分'); // unchanged before approval!

    // Step 3: Admin activates diff -> backup snapshot created & affected requirement marked outdated!
    const act = await activateUpdateDiff(mockStore, staged.diff.id, 'ADMIN_LIN', '確認生效');
    expect(act.outdatedRequirementsCount).toBe(1);
    expect(requirements[0].review_status).toBe('outdated');
    expect(currentArticles[0].full_text).toContain('四十五公分');
    expect(staged.diff.status).toBe('APPLIED');

    // Step 4: Rollback to pre-update backup snapshot -> original text restored!
    const restored = await rollbackToVersionSnapshot(mockStore, act.backupVersionId, 'ADMIN_LIN');
    expect(restored.restoredArticleCount).toBe(2);
    expect(currentArticles.find((a) => a.id === 'N0060014-48')?.full_text).toContain('四十公分');
  });

  it('GOV-04: 後端驗證器攔截比較運算子反向錯誤與未收錄法規名稱幻覺', () => {
    const card = buildVerifiedRequirementCards([
      {
        id: 'REQ-GAP',
        regulation_id: 'REG-N0060014',
        pcode: 'N0060014',
        regulation_name: '營造安全衛生設施標準',
        article_id: 'N0060014-48',
        article_no: '第 48 條',
        paragraph_ref: '第 1 項第 2 款',
        topic: '施工架／鷹架',
        work_type: '高處作業',
        equipment_type: '施工架',
        requirement_item: '踏板間縫隙',
        operator: '<=',
        numeric_value: 3,
        numeric_value_max: null,
        unit: '公分',
        applicable_conditions: '高度二公尺以上施工架',
        exceptions: '無',
        verbatim_excerpt: '踏板間縫隙不得大於三公分',
        keywords: '踏板',
        review_status: 'approved',
        verified_by: 'ADMIN',
        verified_at: '2026-12-24T00:00:00Z',
        source_type: 'NATIONAL_LAW',
        effective_status: 'EFFECTIVE',
      },
    ]);

    const citations = [
      {
        articleId: 'N0060014-48',
        pcode: 'N0060014',
        regulationName: '營造安全衛生設施標準',
        chapter: '第四章',
        articleNo: '第 48 條',
        fullText: '踏板間縫隙不得大於三公分。',
        officialUrl: 'https://law.moj.gov.tw/',
        modifiedDate: '2026-06-30',
        effectiveDate: null,
        articleEffectiveDate: null,
        articleStatus: 'active' as const,
        effectiveStatus: 'EFFECTIVE' as const,
        sourceType: 'NATIONAL_LAW',
      },
    ];

    // Operator inversion: <= 3 公分 inverted to 3 公分以上 -> MUST be blocked!
    const badOp = verifyLlmOutput('依《營造安全衛生設施標準》第48條規定，踏板縫隙應在 3 公分以上。', card, citations);
    expect(badOp.passed).toBe(false);
    expect(badOp.verificationStatus).toBe('VERIFIED_STRUCTURED');

    // Fabricated law name outside retrieved citations -> MUST be blocked!
    const badLaw = verifyLlmOutput('依《建築技術規則》第48條規定，踏板縫隙不得大於 3 公分。', card, citations);
    expect(badLaw.passed).toBe(false);
  });

  it('GOV-05: 查詢紀錄寫入前自動去識別化（移除 Email、手機、身分證與 API Key）', () => {
    const raw = '我是 A123456789 聯絡 test@example.com 0912-345-678 sk-proj-abc1234567890 請問護欄高度？';
    const cleaned = anonymizeQueryForLog(raw);
    expect(cleaned).not.toContain('A123456789');
    expect(cleaned).not.toContain('test@example.com');
    expect(cleaned).not.toContain('0912-345-678');
    expect(cleaned).not.toContain('sk-proj-');
    expect(cleaned).toContain('護欄高度');
  });
});

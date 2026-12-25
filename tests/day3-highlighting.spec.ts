import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type {
  RegulationAliasRecord,
  RegulationArticleRecord,
  RegulationRecord,
  SafetyRequirementRecord,
  WorkerEnv,
} from '../worker/src/types';
import type { RegulationDataStore } from '../worker/src/repositories/regulationRepository';
import { executeRegulationQuery } from '../worker/src/services/regulationQueryPipeline';
import {
  buildVerifiedHighlights,
  extractFallbackClauseHighlights,
  extractNumericHighlights,
  locateVerbatimOffsets,
  resolveOverlapsForArticle,
  verifyLlmHighlightCandidates,
} from '../worker/src/services/semanticHighlighter';
import {
  buildSafeTextSegments,
  filterHighlightsByMode,
} from '../src/utils/highlightSegments';

interface ImportedJsonReg {
  id: string;
  pcode: string;
  name: string;
  category: string;
  official_url: string;
  modified_date: string | null;
  effective_date: string | null;
  effective_note: string;
  version_label: string;
  effective_status: RegulationRecord['effective_status'];
  last_synced_at: string;
  articles: Array<{
    id: string;
    pcode: string;
    chapter: string;
    article_no: string;
    article_no_normalized: string;
    paragraphs: string[];
    full_text: string;
    topic_tags: string[];
    official_url: string;
    effective_status: RegulationArticleRecord['effective_status'];
  }>;
}

function createMemoryRegulationStore(): {
  store: RegulationDataStore;
  articles: RegulationArticleRecord[];
} {
  const jsonPath = path.resolve(process.cwd(), 'worker/data/imported-regulations.json');
  const imported = JSON.parse(fs.readFileSync(jsonPath, 'utf-8')) as ImportedJsonReg[];
  const sqlPath = path.resolve(process.cwd(), 'worker/migrations/0003_seed_aliases_and_requirements.sql');
  const sql = fs.readFileSync(sqlPath, 'utf-8');

  const aliases: RegulationAliasRecord[] = [];
  const aliasSection = sql.split('INSERT OR REPLACE INTO safety_requirements')[0];
  for (const m of aliasSection.matchAll(
    /\('(ALS-\d+)',\s*'([^']*)',\s*'([^']*)',\s*'([^']*)',\s*'([^']*)'\)/g
  )) {
    aliases.push({
      id: m[1],
      colloquial_term: m[2],
      official_term: m[3],
      topic: m[4],
      notes: m[5],
    });
  }

  const reqSection = sql.split('INSERT OR REPLACE INTO safety_requirements')[1] || '';
  const requirements: SafetyRequirementRecord[] = [];
  const tupleRegex =
    /\(\s*'(REQ-[A-Z0-9-]+)',\s*'([^']*)',\s*'([^']*)',\s*'([^']*)',\s*'([^']*)',\s*'([^']*)',\s*'([^']*)',\s*'([^']*)',\s*'([^']*)',\s*'([^']*)',\s*'([^']*)',\s*(NULL|[0-9.]+),\s*(NULL|[0-9.]+),\s*'([^']*)',\s*'([^']*)',\s*'([^']*)',\s*'([^']*)',\s*'([^']*)',\s*'([^']*)',\s*'([^']*)',\s*'([^']*)',\s*'([^']*)'\s*\)/g;
  for (const m of reqSection.matchAll(tupleRegex)) {
    requirements.push({
      id: m[1],
      regulation_id: m[2],
      pcode: m[3],
      article_id: m[4],
      article_no: m[5],
      paragraph_ref: m[6],
      topic: m[7],
      work_type: m[8],
      equipment_type: m[9],
      requirement_item: m[10],
      operator: m[11] as SafetyRequirementRecord['operator'],
      numeric_value: m[12] === 'NULL' ? null : Number(m[12]),
      numeric_value_max: m[13] === 'NULL' ? null : Number(m[13]),
      unit: m[14],
      applicable_conditions: m[15],
      exceptions: m[16],
      verbatim_excerpt: m[17],
      keywords: m[18],
      review_status: m[19] as SafetyRequirementRecord['review_status'],
      verified_by: m[20],
      verified_at: m[21],
      source_type: m[22],
    });
  }

  const regMap = new Map<string, RegulationRecord>();
  const articles: RegulationArticleRecord[] = [];
  for (const r of imported) {
    regMap.set(r.id, {
      id: r.id,
      pcode: r.pcode,
      name: r.name,
      category: r.category,
      source_type: 'NATIONAL_LAW',
      official_url: r.official_url,
      modified_date: r.modified_date,
      effective_date: r.effective_date,
      effective_note: r.effective_note,
      version_label: r.version_label,
      effective_status: r.effective_status,
      last_synced_at: r.last_synced_at,
    });
    for (const a of r.articles) {
      articles.push({
        id: a.id,
        regulation_id: r.id,
        pcode: a.pcode,
        regulation_name: r.name,
        modified_date: r.modified_date,
        effective_date: r.effective_date,
        chapter: a.chapter,
        article_no: a.article_no,
        article_no_normalized: a.article_no_normalized,
        paragraphs_json: JSON.stringify(a.paragraphs),
        full_text: a.full_text,
        topic_tags: JSON.stringify(a.topic_tags),
        official_url: a.official_url,
        effective_status: a.effective_status,
      });
    }
  }

  const enrichedReqs = requirements.map((sr) => {
    const reg = regMap.get(sr.regulation_id);
    const art = articles.find((a) => a.id === sr.article_id);
    return {
      ...sr,
      regulation_name: reg?.name || sr.pcode,
      official_url: art?.official_url,
      effective_status: art?.effective_status ?? 'EFFECTIVE',
    };
  });

  const store: RegulationDataStore = {
    async getRegulations() {
      return Array.from(regMap.values());
    },
    async getAliases() {
      return aliases;
    },
    async getArticleById(id: string) {
      return articles.find((a) => a.id === id) ?? null;
    },
    async findArticlesByNumber(no: string, pcode?: string) {
      return articles.filter(
        (a) => a.article_no_normalized === no && (!pcode || a.pcode === pcode)
      );
    },
    async getVerifiedRequirements() {
      return enrichedReqs.filter(
        (r) => r.review_status === 'VERIFIED' && r.effective_status === 'EFFECTIVE'
      );
    },
    async searchArticles(keywords: string[], topic?: string, pcode?: string, limit = 20) {
      const cleanKws = keywords.filter((k) => k.trim().length >= 2);
      return articles
        .filter((a) => {
          if (pcode && a.pcode !== pcode) return false;
          if (topic && !a.topic_tags.includes(topic)) return false;
          if (cleanKws.length === 0) return true;
          return cleanKws.some(
            (kw) => a.full_text.includes(kw) || a.chapter.includes(kw) || a.article_no.includes(kw)
          );
        })
        .slice(0, limit);
    },
    async getTopicCounts() {
      return {};
    },
    async insertQueryLog() {},
    async updateQueryFeedback() {
      return true;
    },
  };

  return { store, articles };
}

const baseEnv = {
  DB: {} as WorkerEnv['DB'],
  ENVIRONMENT: 'test',
  MAX_QUERY_LENGTH: '300',
  LLM_TIMEOUT_MS: '500',
} as WorkerEnv;

describe('SafeSite Day 3.1 — Semantic Highlighting & Legal Reading Experience', () => {
  let store: RegulationDataStore;
  let articles: RegulationArticleRecord[];

  beforeAll(() => {
    const setup = createMemoryRegulationStore();
    store = setup.store;
    articles = setup.articles;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // 1. 鷹架與施工架的同義詞標記
  it('SH-01: 鷹架自然語言查詢自動展開同義詞並於原文標記「施工架」', async () => {
    const res = await executeRegulationQuery('我想知道關於鷹架的相關規定。', store, baseEnv);
    expect(res.status).toBe('answered');
    expect(res.citations.length).toBeGreaterThan(0);

    const keywordHls = res.highlights.filter((h) => h.type === 'keyword' && h.text === '施工架');
    expect(keywordHls.length).toBeGreaterThan(0);
    expect(keywordHls.some((h) => h.reason.includes('鷹架'))).toBe(true);

    // Every highlight must match exact verbatim slice of its citation fullText
    const citMap = new Map(res.citations.map((c) => [c.articleId, c]));
    for (const hl of res.highlights) {
      const cit = citMap.get(hl.articleId);
      expect(cit).toBeDefined();
      expect(cit!.fullText.slice(hl.startOffset, hl.endOffset)).toBe(hl.text);
    }

    // Ambiguous numeric query about scaffolding still asks clarification
    const vague = await executeRegulationQuery('鷹架規定幾公分？', store, baseEnv);
    expect(vague.status).toBe('clarification_required');
  });

  // 2 & 3. 中文數字與阿拉伯數字標記 + 數值、單位、上下限完整標記 + 排除條號／年份／CNS
  it('SH-02: 中文數字與阿拉伯數字皆能完整標記數值、單位與上下限，且排除條號與修正年份', () => {
    const sample = [
      '依第 48 條及第五十九條規定（中華民國一百十五年六月三十日修正，符合 CNS 4750 標準）：',
      '一、高度在二公尺以上之作業場所，寬度應在四十公分以上，踏板間隔不得大於三公分。',
      '二、坡度不得超過百分之二十，傾斜角度應在七十五度以內，至少二處固定。',
      '三、阿拉伯數字測試：安全網攔截高度 1.5公尺、寬度不得小於 40公分、承受每人 2,300公斤以上，開孔率 20%以上，間距 30公分至40公分。',
    ].join('\n');

    const hls = extractNumericHighlights('TEST-NUM', sample);
    const texts = hls.map((h) => h.text);

    // Full numeric + unit + operator spans
    expect(texts.some((t) => t.includes('二公尺以上'))).toBe(true);
    expect(texts.some((t) => t.includes('四十公分以上'))).toBe(true);
    expect(texts.some((t) => t.includes('不得大於三公分'))).toBe(true);
    expect(texts.some((t) => t.includes('百分之二十'))).toBe(true);
    expect(texts.some((t) => t.includes('七十五度以內'))).toBe(true);
    expect(texts.some((t) => t.includes('至少二處'))).toBe(true);
    expect(texts.some((t) => t.includes('1.5公尺'))).toBe(true);
    expect(texts.some((t) => t.includes('40公分'))).toBe(true);
    expect(texts.some((t) => t.includes('2,300公斤以上'))).toBe(true);
    expect(texts.some((t) => t.includes('20%以上'))).toBe(true);
    expect(texts.some((t) => t.includes('30公分至40公分'))).toBe(true);

    // Non-safety exclusions
    expect(texts.some((t) => t.includes('48'))).toBe(false);
    expect(texts.some((t) => t.includes('五十九'))).toBe(false);
    expect(texts.some((t) => t.includes('一百十五年'))).toBe(false);
    expect(texts.some((t) => t.includes('六月'))).toBe(false);
    expect(texts.some((t) => t.includes('三十日'))).toBe(false);
    expect(texts.some((t) => t.includes('4750'))).toBe(false);

    // Offset integrity
    for (const h of hls) {
      expect(sample.slice(h.startOffset, h.endOffset)).toBe(h.text);
    }
  });

  // 4. 相同關鍵詞在不同位置重複出現 + 上下文精準定位
  it('SH-03: 相同關鍵詞重複出現時可正確定位每一處，並支援上下文消歧', () => {
    const text = '第一段提及施工架應穩固。第二段提及施工架與結構體連接。第三段提及施工架踏板寬度。';
    const allLocs = locateVerbatimOffsets(text, '施工架');
    expect(allLocs).toHaveLength(3);
    for (const loc of allLocs) {
      expect(text.slice(loc.startOffset, loc.endOffset)).toBe('施工架');
    }

    // Context disambiguation targets the 2nd occurrence precisely
    const secondOnly = locateVerbatimOffsets(text, '施工架', '第二段提及施工架與結構體連接');
    expect(secondOnly).toHaveLength(1);
    expect(secondOnly[0].startOffset).toBe(allLocs[1].startOffset);
    expect(secondOnly[0].endOffset).toBe(allLocs[1].endOffset);
  });

  // 5. 多部法規及多個條文同時標記
  it('SH-04: 多部法規與多個條文同時檢索時皆能正確標記且無重疊', async () => {
    const res = await executeRegulationQuery('高處作業有哪些防護要求？', store, baseEnv);
    expect(res.status).toBe('answered');

    const distinctRegs = new Set(res.citations.map((c) => c.pcode));
    expect(distinctRegs.size).toBeGreaterThanOrEqual(2);

    const highlightedArticleIds = new Set(res.highlights.map((h) => h.articleId));
    expect(highlightedArticleIds.size).toBeGreaterThanOrEqual(2);

    // Check per-article strict ordering, zero overlaps, and exact verbatim match
    for (const cit of res.citations) {
      const artHls = res.highlights.filter((h) => h.articleId === cit.articleId);
      for (let i = 0; i < artHls.length; i++) {
        expect(cit.fullText.slice(artHls[i].startOffset, artHls[i].endOffset)).toBe(artHls[i].text);
        if (i > 0) {
          expect(artHls[i].startOffset).toBeGreaterThanOrEqual(artHls[i - 1].endOffset);
        }
      }
    }
  });

  // 6. 強制要求、禁止事項及例外條件的辨識 + LLM 候選後端驗證與幻覺排除
  it('SH-05: 辨識強制要求、禁止事項與例外規定，並嚴格排除 AI 幻覺或改寫文字', () => {
    const art48 = articles.find((a) => a.id === 'N0060014-48');
    expect(art48).toBeDefined();

    const fallbackHls = extractFallbackClauseHighlights(
      art48!.id,
      art48!.full_text,
      [],
      ['施工架', '工作臺', '踏板']
    );
    expect(fallbackHls.some((h) => h.type === 'exception')).toBe(true);
    expect(fallbackHls.some((h) => h.type === 'prohibition')).toBe(true);

    // Verify LLM candidates: valid verbatim text accepted, altered/hallucinated dropped
    const citMap = new Map([
      [
        art48!.id,
        {
          articleId: art48!.id,
          regulationName: art48!.regulation_name || '營造安全衛生設施標準',
          pcode: art48!.pcode,
          articleNo: art48!.article_no,
          chapter: art48!.chapter,
          fullText: art48!.full_text,
          officialUrl: art48!.official_url,
          effectiveStatus: art48!.effective_status,
          modifiedDate: art48!.modified_date ?? null,
          effectiveDate: art48!.effective_date ?? null,
          articleEffectiveDate: null,
          articleStatus: 'active' as const,
          sourceType: 'NATIONAL_LAW',
        },
      ],
    ]);

    const verified = verifyLlmHighlightCandidates(
      [
        {
          articleId: art48!.id,
          text: '工作臺寬度應在四十公分以上並舖滿密接之踏板',
          type: 'obligation',
          reason: '工作臺踏板核心強制要求',
        },
        {
          // Hallucinated / rewritten wording that does NOT exist verbatim
          articleId: art48!.id,
          text: '踏板寬度建議至少50公分以上',
          type: 'obligation',
          reason: '幻覺改寫',
        },
        {
          // Non-existent articleId
          articleId: 'N0060014-9999',
          text: '施工架',
          type: 'keyword',
          reason: '不存在的條文',
        },
      ],
      citMap
    );

    expect(verified).toHaveLength(1);
    expect(verified[0].text).toBe('工作臺寬度應在四十公分以上並舖滿密接之踏板');
    expect(art48!.full_text.slice(verified[0].startOffset, verified[0].endOffset)).toBe(verified[0].text);
  });

  // 7. 標記重疊解決（不發生錯誤或重複文字）
  it('SH-06: 多重標記重疊時依優先序解決且絕不產生錯位或重複字元', () => {
    const text = '工作臺之寬度應在四十公分以上，且不得大於三公分。';
    const raw = [
      {
        articleId: 'A1',
        text: '寬度應在四十公分以上',
        type: 'numeric' as const,
        reason: '數值',
        startOffset: text.indexOf('寬度應在四十公分以上'),
        endOffset: text.indexOf('寬度應在四十公分以上') + '寬度應在四十公分以上'.length,
      },
      {
        articleId: 'A1',
        text: '工作臺之寬度應在四十公分以上',
        type: 'obligation' as const,
        reason: '強制要求（與數值重疊）',
        startOffset: text.indexOf('工作臺之寬度應在四十公分以上'),
        endOffset: text.indexOf('工作臺之寬度應在四十公分以上') + '工作臺之寬度應在四十公分以上'.length,
      },
      {
        articleId: 'A1',
        text: '工作臺',
        type: 'keyword' as const,
        reason: '關鍵詞（未與數值重疊，應保留）',
        startOffset: text.indexOf('工作臺'),
        endOffset: text.indexOf('工作臺') + '工作臺'.length,
      },
    ];

    const resolved = resolveOverlapsForArticle(raw, text);
    // numeric beats overlapping obligation, and non-overlapping keyword '工作臺' is preserved!
    expect(resolved.map((h) => h.text)).toEqual(['工作臺', '寬度應在四十公分以上']);
    const segments = buildSafeTextSegments(text, resolved, true, 'all');
    expect(segments.map((s) => s.text).join('')).toBe(text);
  });

  // 8. 超長條文分段、顯示模式篩選與關閉智慧標記保持原文完整
  it('SH-07: 超長官方條文標記與關閉智慧標記皆 100% 保留完整原文，模式切換精準過濾', () => {
    const longArticle = articles.find((a) => a.id === 'N0060014-20');
    expect(longArticle).toBeDefined();
    expect(longArticle!.full_text.length).toBeGreaterThan(350);

    const highlights = buildVerifiedHighlights({
      citations: [
        {
          articleId: longArticle!.id,
          regulationName: longArticle!.regulation_name || '營造安全衛生設施標準',
          pcode: longArticle!.pcode,
          articleNo: longArticle!.article_no,
          chapter: longArticle!.chapter,
          fullText: longArticle!.full_text,
          officialUrl: longArticle!.official_url,
          effectiveStatus: longArticle!.effective_status,
          modifiedDate: longArticle!.modified_date ?? null,
          effectiveDate: longArticle!.effective_date ?? null,
          articleEffectiveDate: null,
          articleStatus: 'active' as const,
          sourceType: 'NATIONAL_LAW',
        },
      ],
      keyRequirements: [],
      semanticTerms: [
        { term: '護欄', reason: '查詢關鍵詞' },
        { term: '開口', reason: '查詢關鍵詞' },
      ],
    });

    expect(highlights.length).toBeGreaterThan(3);

    // Enabled: concatenating segments MUST equal full_text verbatim
    const segAll = buildSafeTextSegments(longArticle!.full_text, highlights, true, 'all');
    expect(segAll.map((s) => s.text).join('')).toBe(longArticle!.full_text);

    // Disabled: returns exact 1 plain segment equal to full_text
    const segOff = buildSafeTextSegments(longArticle!.full_text, highlights, false, 'all');
    expect(segOff).toHaveLength(1);
    expect(segOff[0].highlight).toBeNull();
    expect(segOff[0].text).toBe(longArticle!.full_text);

    // Plain mode: same verbatim guarantee
    const segPlain = buildSafeTextSegments(longArticle!.full_text, highlights, true, 'plain');
    expect(segPlain).toHaveLength(1);
    expect(segPlain[0].text).toBe(longArticle!.full_text);

    // Filter modes
    expect(filterHighlightsByMode(highlights, true, 'keyword').every((h) => h.type === 'keyword')).toBe(true);
    expect(filterHighlightsByMode(highlights, true, 'numeric').every((h) => h.type === 'numeric')).toBe(true);
    expect(
      filterHighlightsByMode(highlights, true, 'important').every((h) =>
        ['obligation', 'prohibition', 'condition', 'exception'].includes(h.type)
      )
    ).toBe(true);
  });

  // 9. AI 標記失敗／逾時／回傳無效 JSON 時仍可正常顯示原文
  it('SH-08: LLM API 異常或回傳錯誤標記 JSON 時，系統仍安全顯示完整法規原文與規則標記', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('Simulated OpenAI 500 timeout'));
    vi.stubGlobal('fetch', fetchMock);

    const envWithKey = {
      ...baseEnv,
      LLM_API_KEY: 'sk-test-simulated-only',
      LLM_API_BASE: 'https://api.openai.com/v1',
      LLM_MODEL: 'gpt-4o-mini',
    } as WorkerEnv;

    const res = await executeRegulationQuery('鷹架工作臺需要多寬？', store, envWithKey);
    expect(res.status).toBe('answered');
    expect(res.answerMode).toBe('RULE_BASED_VERIFIED');
    expect(res.citations.length).toBeGreaterThan(0);
    expect(res.citations[0].fullText.length).toBeGreaterThan(50);
    // Deterministic numeric & keyword highlights still present even when LLM failed!
    expect(res.highlights.some((h) => h.type === 'numeric')).toBe(true);
  });

  // 10. 安全渲染防 XSS 與手機／桌面排版防溢出檢查
  it('SH-09: 前端安全分段渲染禁止 v-html 且具備防水平溢出排版規則', () => {
    const maliciousText = '安全規定 <script>alert(1)</script> 高度二公尺以上';
    const segs = buildSafeTextSegments(
      maliciousText,
      [
        {
          articleId: 'XSS',
          text: '高度二公尺以上',
          type: 'numeric',
          reason: '數值',
          startOffset: maliciousText.indexOf('高度二公尺以上'),
          endOffset: maliciousText.length,
        },
      ],
      true,
      'all'
    );
    expect(segs.map((s) => s.text).join('')).toBe(maliciousText);

    const hlVue = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/regulations/HighlightedLegalText.vue'),
      'utf-8'
    );
    const pageVue = fs.readFileSync(
      path.resolve(process.cwd(), 'src/pages/regulations/RegulationSearchPage.vue'),
      'utf-8'
    );

    // Zero v-html usage
    expect(hlVue.includes('v-html')).toBe(false);
    expect(pageVue.includes('v-html')).toBe(false);

    // Overflow & mobile wrap protection present
    expect(hlVue.includes('overflow-wrap: anywhere')).toBe(true);
    expect(hlVue.includes('word-break: break-word')).toBe(true);
    expect(pageVue.includes('overflow-x: hidden')).toBe(true);
    expect(pageVue.includes('flex-wrap: wrap')).toBe(true);
  });
});

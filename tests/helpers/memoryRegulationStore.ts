import fs from 'node:fs';
import path from 'node:path';
import type {
  RegulationAliasRecord,
  RegulationArticleRecord,
  RegulationRecord,
  SafetyRequirementRecord,
} from '../../worker/src/types';
import type { RegulationDataStore } from '../../worker/src/repositories/regulationRepository';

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
    article_status?: RegulationArticleRecord['article_status'];
    article_effective_date?: string | null;
    article_effective_note?: string;
  }>;
}

export function createMemoryRegulationFixtures(): {
  store: RegulationDataStore;
  articles: RegulationArticleRecord[];
  regulations: RegulationRecord[];
  validArticleIds: Set<string>;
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
        article_status: a.article_status,
        article_effective_date: a.article_effective_date ?? null,
        article_effective_note: a.article_effective_note ?? '',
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
        (r) =>
          (r.review_status === 'VERIFIED' || (r.review_status as string) === 'approved') &&
          r.effective_status === 'EFFECTIVE'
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

  return {
    store,
    articles,
    regulations: Array.from(regMap.values()),
    validArticleIds: new Set(articles.map((a) => a.id)),
  };
}

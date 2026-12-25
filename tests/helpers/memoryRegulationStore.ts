import fs from 'node:fs';
import path from 'node:path';
import type {
  ArticlePriorVersionRecord,
  RegulationAliasRecord,
  RegulationArticleRecord,
  RegulationAttachmentRecord,
  RegulationRecord,
  RegulationReformRecord,
  SafetyRequirementRecord,
  ScheduleEntryRecord,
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

export function createMemoryRegulationFixtures(options?: {
  priorVersions?: ArticlePriorVersionRecord[];
}): {
  store: RegulationDataStore;
  articles: RegulationArticleRecord[];
  regulations: RegulationRecord[];
  validArticleIds: Set<string>;
} {
  const jsonPath = path.resolve(process.cwd(), 'worker/data/imported-regulations.json');
  const imported = JSON.parse(fs.readFileSync(jsonPath, 'utf-8')) as ImportedJsonReg[];
  const n33Path = path.resolve(process.cwd(), 'worker/data/imported-n0060033-2027.json');
  const n33Data = fs.existsSync(n33Path)
    ? (JSON.parse(fs.readFileSync(n33Path, 'utf-8')) as {
        regulation?: ImportedJsonReg;
        articles?: ImportedJsonReg['articles'];
      })
    : null;
  const attPath = path.resolve(process.cwd(), 'worker/data/imported-attachments.json');
  const rawAttachments = fs.existsSync(attPath)
    ? (JSON.parse(fs.readFileSync(attPath, 'utf-8')) as Array<{
        id: string;
        pcode: string;
        regulationName: string;
        articleNoNormalized: string;
        articleId: string | null;
        title: string;
        fileName: string;
        officialUrl: string;
        effectiveDate: string | null;
        parseStatus: RegulationAttachmentRecord['parse_status'];
        parseNote: string;
      }>)
    : [];
  const attachments: RegulationAttachmentRecord[] = rawAttachments.map((a) => ({
    id: a.id,
    pcode: a.pcode,
    regulation_name: a.regulationName,
    article_no_normalized: a.articleNoNormalized,
    article_id: a.articleId,
    title: a.title,
    file_name: a.fileName,
    official_url: a.officialUrl,
    effective_date: a.effectiveDate,
    parse_status: a.parseStatus,
    parse_note: a.parseNote,
  }));

  const reformsPath = path.resolve(process.cwd(), 'worker/data/seeded-reforms-2027.json');
  const rawReforms = fs.existsSync(reformsPath)
    ? (JSON.parse(fs.readFileSync(reformsPath, 'utf-8')) as Array<Record<string, unknown>>)
    : [];
  const reforms: RegulationReformRecord[] = rawReforms.map((r) => ({
    id: String(r.id),
    reform_year: Number(r.reform_year),
    pcode: String(r.pcode),
    regulation_name: String(r.regulation_name),
    title: String(r.title),
    topic: String(r.topic),
    target_articles_json: JSON.stringify(r.target_articles ?? []),
    target_article_ids_json: JSON.stringify(r.target_article_ids ?? []),
    target_attachments_json: JSON.stringify(r.target_attachments ?? []),
    modified_date: (r.modified_date as string | null) ?? null,
    effective_date: (r.effective_date as string | null) ?? null,
    is_phased: Number(r.is_phased ?? 0),
    scope_note: String(r.scope_note ?? ''),
    change_type: r.change_type as RegulationReformRecord['change_type'],
    impacted_groups_json: JSON.stringify(r.impacted_groups ?? []),
    summary_json: JSON.stringify(r.summary ?? {}),
    checklist_json: JSON.stringify(r.checklist ?? []),
    official_sources_json: JSON.stringify(r.official_sources ?? []),
    prior_version_status: r.prior_version_status as RegulationReformRecord['prior_version_status'],
    prior_version_label: String(r.prior_version_label ?? ''),
    prior_text: String(r.prior_text ?? ''),
  }));
  const priorVersions = options?.priorVersions ?? [];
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

  if (n33Data?.regulation && Array.isArray(n33Data.articles)) {
    const nr = n33Data.regulation;
    regMap.set(nr.id, {
      id: nr.id,
      pcode: nr.pcode,
      name: nr.name,
      category: nr.category,
      source_type: 'SUPPLEMENTAL_2027_ONLY',
      official_url: nr.official_url || 'https://law.moj.gov.tw/LawClass/LawAll.aspx?pcode=N0060033',
      modified_date: nr.modified_date ?? '2026-06-12',
      effective_date: null,
      effective_note: nr.effective_note ?? '',
      version_label: nr.version_label ?? 'MOJ-2026-06-12',
      effective_status: 'EFFECTIVE',
      last_synced_at: nr.last_synced_at ?? new Date().toISOString(),
    });
    for (const a of n33Data.articles) {
      articles.push({
        id: a.id,
        regulation_id: nr.id,
        pcode: a.pcode,
        regulation_name: nr.name,
        modified_date: nr.modified_date ?? '2026-06-12',
        effective_date: null,
        chapter: a.chapter,
        article_no: a.article_no,
        article_no_normalized: a.article_no_normalized,
        paragraphs_json: JSON.stringify(a.paragraphs),
        full_text: a.full_text,
        topic_tags: JSON.stringify(a.topic_tags),
        official_url: a.official_url,
        effective_status: a.effective_status,
        article_status: a.article_status,
        article_effective_date: a.article_effective_date ?? '2027-01-01',
        article_effective_note: a.article_effective_note ?? '',
      });
    }
  }

  const histPath = path.resolve(process.cwd(), 'worker/data/imported-historical-versions.json');
  const loadedHistorical: ArticlePriorVersionRecord[] = fs.existsSync(histPath)
    ? (
        JSON.parse(fs.readFileSync(histPath, 'utf-8')) as Array<{
          id: string;
          articleId: string;
          pcode: string;
          articleNo: string;
          versionId: string;
          versionLabel: string;
          publishedDate: string | null;
          effectiveFrom: string | null;
          effectiveUntil: string | null;
          fullText: string;
          officialSourceUrl: string;
          contentHash: string;
          reviewStatus: string;
          lifecycleStatus: string;
          importedAt: string;
        }>
      ).map((h) => ({
        id: h.id,
        article_id: h.articleId,
        pcode: h.pcode,
        article_no: h.articleNo,
        version_id: h.versionId,
        version_label: h.versionLabel,
        published_date: h.publishedDate,
        effective_from: h.effectiveFrom,
        effective_until: h.effectiveUntil,
        full_text: h.fullText,
        official_source_url: h.officialSourceUrl,
        content_hash: h.contentHash,
        review_status: h.reviewStatus,
        lifecycle_status: h.lifecycleStatus,
        imported_at: h.importedAt,
      }))
    : [];

  const mergedPriorVersions: ArticlePriorVersionRecord[] = [
    ...priorVersions,
    ...loadedHistorical,
  ];

  const schedPath = path.resolve(process.cwd(), 'worker/data/imported-schedule-entries.json');
  const scheduleEntries: ScheduleEntryRecord[] = fs.existsSync(schedPath)
    ? (
        JSON.parse(fs.readFileSync(schedPath, 'utf-8')) as Array<{
          id: string;
          attachmentId: string;
          pcode: string;
          regulationName: string;
          articleNo: string;
          articleId: string;
          scheduleNo: string;
          scheduleTitle: string;
          targetRole: string;
          category: string;
          metricItem: string;
          operator: string;
          valueText: string;
          unit: string;
          numericValue: number | null;
          applicableConditions: string;
          exceptionsNotes: string;
          effectiveVersion: string;
          effectiveDate: string | null;
          officialPdfUrl: string;
          sourcePage: number;
          reviewStatus: ScheduleEntryRecord['review_status'];
        }>
      ).map((s) => ({
        id: s.id,
        attachment_id: s.attachmentId,
        pcode: s.pcode,
        regulation_name: s.regulationName,
        article_no: s.articleNo,
        article_id: s.articleId,
        schedule_no: s.scheduleNo,
        schedule_title: s.scheduleTitle,
        target_role: s.targetRole,
        category: s.category,
        metric_item: s.metricItem,
        operator: s.operator,
        value_text: s.valueText,
        unit: s.unit,
        numeric_value: s.numericValue,
        applicable_conditions: s.applicableConditions,
        exceptions_notes: s.exceptionsNotes,
        effective_version: s.effectiveVersion,
        effective_date: s.effectiveDate,
        official_pdf_url: s.officialPdfUrl,
        source_page: s.sourcePage,
        review_status: s.reviewStatus,
      }))
    : [];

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
    async listAttachments(params) {
      return attachments.filter((a) => {
        if (params?.pcode && a.pcode !== params.pcode) return false;
        if (params?.articleNo && a.article_no_normalized !== params.articleNo.replace(/[^0-9-]/g, '')) return false;
        return true;
      });
    },
    async listReforms(params) {
      return reforms.filter((r) => {
        if (params?.year && r.reform_year !== params.year) return false;
        if (params?.topic && r.topic !== params.topic) return false;
        if (params?.q && !`${r.title} ${r.regulation_name} ${r.summary_json}`.includes(params.q)) return false;
        return true;
      });
    },
    async getPriorVersionForArticle(articleId, asOfDate) {
      return (
        mergedPriorVersions.find(
          (p) =>
            p.article_id === articleId &&
            (!p.effective_from || p.effective_from <= asOfDate) &&
            (!p.effective_until || p.effective_until >= asOfDate)
        ) ?? null
      );
    },
    async getLatestPriorVersionForArticle(articleId) {
      return mergedPriorVersions.find((p) => p.article_id === articleId) ?? null;
    },
    async listScheduleEntries(params) {
      return scheduleEntries.filter((s) => {
        if (params?.pcode && s.pcode !== params.pcode) return false;
        if (params?.articleId && s.article_id !== params.articleId) return false;
        if (
          params?.q &&
          !`${s.schedule_no} ${s.schedule_title} ${s.target_role} ${s.metric_item} ${s.applicable_conditions}`.includes(
            params.q
          )
        ) {
          return false;
        }
        return true;
      });
    },
  };

  return {
    store,
    articles,
    regulations: Array.from(regMap.values()),
    validArticleIds: new Set(articles.map((a) => a.id)),
  };
}

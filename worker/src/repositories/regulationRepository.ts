import type {
  ArticlePriorVersionRecord,
  D1DatabaseLike,
  NormalizedReviewStatus,
  QueryFeedbackType,
  QueryLogRecord,
  RegulationAliasRecord,
  RegulationArticleRecord,
  RegulationAttachmentRecord,
  RegulationRecord,
  RegulationReformRecord,
  RegulationUpdateDiffRecord,
  RegulationVersionRecord,
  SafetyRequirementRecord,
  ScheduleEntryRecord,
} from '../types';

export interface KbOverviewRegulationItem {
  id: string;
  pcode: string;
  name: string;
  category: string;
  sourceType: string;
  officialUrl: string;
  modifiedDate: string | null;
  effectiveDate: string | null;
  effectiveNote: string;
  versionLabel: string;
  effectiveStatus: RegulationRecord['effective_status'];
  lastSyncedAt: string;
  totalArticles: number;
  effectiveArticles: number;
  activeArticles: number;
  futureArticles: number;
  pendingArticles: number;
  repealedArticles: number;
  unknownArticles: number;
  approvedRequirements: number;
  pendingRequirements: number;
  outdatedRequirements: number;
}

export interface KbChapterSummary {
  pcode: string;
  chapter: string;
  articleCount: number;
}

export interface RequirementUpdateInput {
  requirementItem?: string;
  operator?: SafetyRequirementRecord['operator'];
  numericValue?: number | null;
  numericValueMax?: number | null;
  unit?: string;
  applicableConditions?: string;
  exceptions?: string;
  reviewStatus: NormalizedReviewStatus;
  reviewNote?: string;
  verifiedBy: string;
}

export interface RegulationDataStore {
  getRegulations(): Promise<RegulationRecord[]>;
  getAliases(): Promise<RegulationAliasRecord[]>;
  getArticleById(id: string): Promise<RegulationArticleRecord | null>;
  findArticlesByNumber(articleNoNormalized: string, pcode?: string): Promise<RegulationArticleRecord[]>;
  getVerifiedRequirements(): Promise<SafetyRequirementRecord[]>;
  searchArticles(
    keywords: string[],
    topic?: string,
    pcode?: string,
    limit?: number
  ): Promise<RegulationArticleRecord[]>;
  getTopicCounts(): Promise<Record<string, number>>;
  insertQueryLog(log: {
    id: string;
    queriedAt: string;
    topicCategory: string;
    anonymizedQuery?: string;
    retrievedArticles?: string[];
    retrievalSuccess: boolean;
    clarificationNeeded: boolean;
    evidenceFound: boolean;
    responseStatus: string;
    responseTimeMs: number;
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
    expiresAt?: string;
  }): Promise<void>;
  updateQueryFeedback(
    logId: string,
    feedback: QueryFeedbackType,
    feedbackNote?: string
  ): Promise<boolean>;

  // Day 4 Knowledge Base Browse & Governance methods (optional for lightweight mocks, full in D1)
  getKbOverview?(): Promise<{
    regulations: KbOverviewRegulationItem[];
    requirementCounts: Record<NormalizedReviewStatus, number>;
    verificationTierCounts: Record<'MOJ_TEXT_MATCHED' | 'AI_EXTRACTED_PENDING' | 'EHS_HUMAN_VERIFIED', number>;
    totalArticles: number;
    effectiveArticles: number;
    activeArticles: number;
    futureArticles: number;
    pendingArticles: number;
    repealedArticles: number;
    unknownArticles: number;
    aliasCount: number;
  }>;
  getChapters?(pcode: string): Promise<KbChapterSummary[]>;
  browseArticles?(params: {
    pcode?: string;
    chapter?: string;
    q?: string;
    articleNo?: string;
    limit?: number;
    offset?: number;
  }): Promise<{ articles: RegulationArticleRecord[]; total: number }>;
  getAllArticlesForPcode?(pcode: string): Promise<RegulationArticleRecord[]>;
  listRequirementsForAdmin?(params?: {
    status?: string;
    pcode?: string;
  }): Promise<SafetyRequirementRecord[]>;
  updateRequirementReview?(
    id: string,
    input: RequirementUpdateInput
  ): Promise<SafetyRequirementRecord | null>;
  markRequirementsOutdatedByArticleIds?(
    articleIds: string[],
    reason: string
  ): Promise<number>;
  listVersions?(pcode?: string): Promise<RegulationVersionRecord[]>;
  getVersionById?(id: string): Promise<RegulationVersionRecord | null>;
  saveVersionSnapshot?(snapshot: Omit<RegulationVersionRecord, 'created_at'>): Promise<void>;
  setActiveVersion?(pcode: string, versionId: string, activatedBy: string): Promise<void>;
  replaceArticlesForPcode?(
    pcode: string,
    regulationMeta: {
      versionLabel: string;
      modifiedDate: string | null;
      effectiveDate: string | null;
      effectiveStatus: RegulationRecord['effective_status'];
      lastSyncedAt: string;
    },
    articles: Array<{
      id: string;
      regulation_id: string;
      pcode: string;
      chapter: string;
      article_no: string;
      article_no_normalized: string;
      paragraphs_json: string;
      full_text: string;
      topic_tags: string;
      official_url: string;
      effective_status: RegulationArticleRecord['effective_status'];
    }>
  ): Promise<void>;
  listUpdateDiffs?(): Promise<RegulationUpdateDiffRecord[]>;
  getUpdateDiffById?(id: string): Promise<RegulationUpdateDiffRecord | null>;
  insertUpdateDiff?(diff: RegulationUpdateDiffRecord): Promise<void>;
  updateDiffStatus?(
    id: string,
    status: RegulationUpdateDiffRecord['status'],
    reviewedBy: string,
    reviewNote: string
  ): Promise<boolean>;
  listRecentQueryLogs?(limit?: number): Promise<QueryLogRecord[]>;
  purgeExpiredQueryLogs?(): Promise<number>;
  // Day 6 & Day 7 Attachments, Prior Versions, Structured Schedules & Reform Hub
  listAttachments?(params?: { pcode?: string; articleNo?: string }): Promise<RegulationAttachmentRecord[]>;
  listReforms?(params?: { year?: number; topic?: string; q?: string }): Promise<RegulationReformRecord[]>;
  getPriorVersionForArticle?(articleId: string, asOfDate: string): Promise<ArticlePriorVersionRecord | null>;
  getLatestPriorVersionForArticle?(articleId: string): Promise<ArticlePriorVersionRecord | null>;
  listScheduleEntries?(params?: { pcode?: string; articleId?: string; q?: string }): Promise<ScheduleEntryRecord[]>;
}

export class D1RegulationRepository implements RegulationDataStore {
  constructor(private readonly db: D1DatabaseLike) {}

  async getRegulations(): Promise<RegulationRecord[]> {
    const res = await this.db
      .prepare('SELECT * FROM regulations ORDER BY pcode ASC')
      .all<RegulationRecord>();
    return res.results ?? [];
  }

  async getAliases(): Promise<RegulationAliasRecord[]> {
    const res = await this.db
      .prepare('SELECT * FROM regulation_aliases ORDER BY length(colloquial_term) DESC')
      .all<RegulationAliasRecord>();
    return res.results ?? [];
  }

  async getArticleById(id: string): Promise<RegulationArticleRecord | null> {
    const row = await this.db
      .prepare(
        `SELECT a.*, r.name AS regulation_name, r.modified_date, r.effective_date
         FROM regulation_articles a
         JOIN regulations r ON r.id = a.regulation_id
         WHERE a.id = ?1`
      )
      .bind(id)
      .first<RegulationArticleRecord>();
    return row ?? null;
  }

  async findArticlesByNumber(
    articleNoNormalized: string,
    pcode?: string
  ): Promise<RegulationArticleRecord[]> {
    if (pcode) {
      const res = await this.db
        .prepare(
          `SELECT a.*, r.name AS regulation_name, r.modified_date, r.effective_date
           FROM regulation_articles a
           JOIN regulations r ON r.id = a.regulation_id
           WHERE a.article_no_normalized = ?1 AND a.pcode = ?2`
        )
        .bind(articleNoNormalized, pcode)
        .all<RegulationArticleRecord>();
      return res.results ?? [];
    }
    const res = await this.db
      .prepare(
        `SELECT a.*, r.name AS regulation_name, r.modified_date, r.effective_date
         FROM regulation_articles a
         JOIN regulations r ON r.id = a.regulation_id
         WHERE a.article_no_normalized = ?1
         ORDER BY a.pcode DESC`
      )
      .bind(articleNoNormalized)
      .all<RegulationArticleRecord>();
    return res.results ?? [];
  }

  async getVerifiedRequirements(): Promise<SafetyRequirementRecord[]> {
    const today = new Date().toISOString().slice(0, 10);
    const res = await this.db
      .prepare(
        `SELECT sr.*, r.name AS regulation_name, a.official_url, a.effective_status, a.article_status, a.article_effective_date
         FROM safety_requirements sr
         JOIN regulations r ON r.id = sr.regulation_id
         JOIN regulation_articles a ON a.id = sr.article_id
         WHERE sr.review_status IN ('approved', 'VERIFIED')
           AND COALESCE(a.article_status, CASE a.effective_status WHEN 'EFFECTIVE' THEN 'active' ELSE 'pending' END) = 'active'
           AND (a.article_effective_date IS NULL OR a.article_effective_date <= ?1)
           AND r.effective_status = 'EFFECTIVE'`
      )
      .bind(today)
      .all<SafetyRequirementRecord>();
    return res.results ?? [];
  }

  async searchArticles(
    keywords: string[],
    topic?: string,
    pcode?: string,
    limit = 30
  ): Promise<RegulationArticleRecord[]> {
    const conditions: string[] = [];
    const bindings: (string | number)[] = [];
    let paramIdx = 1;

    if (pcode) {
      conditions.push(`a.pcode = ?${paramIdx++}`);
      bindings.push(pcode);
    }

    if (topic) {
      conditions.push(`a.topic_tags LIKE ?${paramIdx++}`);
      bindings.push(`%${topic}%`);
    }

    const cleanKws = keywords.filter((k) => k.trim().length >= 2).slice(0, 8);
    if (cleanKws.length > 0) {
      const kwClauses = cleanKws.map(() => {
        const idx = paramIdx++;
        return `(a.full_text LIKE ?${idx} OR a.chapter LIKE ?${idx} OR a.article_no LIKE ?${idx})`;
      });
      conditions.push(`(${kwClauses.join(' OR ')})`);
      for (const kw of cleanKws) {
        bindings.push(`%${kw}%`);
      }
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const limitParam = paramIdx++;
    bindings.push(limit);

    const sql = `
      SELECT a.*, r.name AS regulation_name, r.modified_date, r.effective_date
      FROM regulation_articles a
      JOIN regulations r ON r.id = a.regulation_id
      ${where}
      ORDER BY CASE COALESCE(a.article_status, CASE a.effective_status WHEN 'EFFECTIVE' THEN 'active' ELSE 'pending' END)
                 WHEN 'active' THEN 0
                 WHEN 'pending' THEN 1
                 ELSE 2
               END,
               a.pcode DESC, a.id ASC
      LIMIT ?${limitParam}
    `;

    const res = await this.db.prepare(sql).bind(...bindings).all<RegulationArticleRecord>();
    return res.results ?? [];
  }

  async getTopicCounts(): Promise<Record<string, number>> {
    const res = await this.db
      .prepare(
        `SELECT topic_tags FROM regulation_articles
         WHERE COALESCE(article_status, CASE effective_status WHEN 'EFFECTIVE' THEN 'active' ELSE 'pending' END) = 'active'`
      )
      .all<{ topic_tags: string }>();
    const counts: Record<string, number> = {};
    for (const row of res.results ?? []) {
      try {
        const tags = JSON.parse(row.topic_tags) as string[];
        for (const tag of tags) {
          counts[tag] = (counts[tag] || 0) + 1;
        }
      } catch {
        // skip malformed tag json
      }
    }
    return counts;
  }

  async insertQueryLog(log: {
    id: string;
    queriedAt: string;
    topicCategory: string;
    anonymizedQuery?: string;
    retrievedArticles?: string[];
    retrievalSuccess: boolean;
    clarificationNeeded: boolean;
    evidenceFound: boolean;
    responseStatus: string;
    responseTimeMs: number;
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
    expiresAt?: string;
  }): Promise<void> {
    const expiresAt =
      log.expiresAt ||
      new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString();
    await this.db
      .prepare(
        `INSERT INTO query_logs (
          id, queried_at, topic_category, anonymized_query, retrieved_articles_json,
          retrieval_success, clarification_needed, evidence_found, response_status,
          response_time_ms, prompt_tokens, completion_tokens, total_tokens, expires_at
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)`
      )
      .bind(
        log.id,
        log.queriedAt,
        log.topicCategory,
        log.anonymizedQuery ?? '',
        JSON.stringify(log.retrievedArticles ?? []),
        log.retrievalSuccess ? 1 : 0,
        log.clarificationNeeded ? 1 : 0,
        log.evidenceFound ? 1 : 0,
        log.responseStatus,
        log.responseTimeMs,
        log.promptTokens ?? 0,
        log.completionTokens ?? 0,
        log.totalTokens ?? 0,
        expiresAt
      )
      .run();
  }

  async updateQueryFeedback(
    logId: string,
    feedback: QueryFeedbackType,
    feedbackNote = ''
  ): Promise<boolean> {
    const res = await this.db
      .prepare('UPDATE query_logs SET user_feedback = ?1, feedback_note = ?2 WHERE id = ?3')
      .bind(feedback, feedbackNote.slice(0, 300), logId)
      .run();
    return (res.meta?.changes ?? 0) > 0;
  }

  async getKbOverview() {
    const [regRes, artStatsRes, reqStatsRes, aliasRes] = await Promise.all([
      this.db.prepare('SELECT * FROM regulations ORDER BY pcode ASC').all<RegulationRecord>(),
      this.db
        .prepare(
          `SELECT regulation_id,
                  COUNT(*) AS total_articles,
                  SUM(CASE WHEN COALESCE(article_status, CASE effective_status WHEN 'EFFECTIVE' THEN 'active' ELSE 'pending' END) = 'active' THEN 1 ELSE 0 END) AS active_articles,
                  SUM(CASE WHEN COALESCE(article_status, CASE effective_status WHEN 'NOT_YET_EFFECTIVE' THEN 'pending' ELSE 'active' END) = 'pending' THEN 1 ELSE 0 END) AS pending_articles,
                  SUM(CASE WHEN COALESCE(article_status, CASE effective_status WHEN 'ABOLISHED' THEN 'repealed' ELSE 'active' END) = 'repealed' THEN 1 ELSE 0 END) AS repealed_articles,
                  SUM(CASE WHEN COALESCE(article_status, 'active') = 'unknown' THEN 1 ELSE 0 END) AS unknown_articles
           FROM regulation_articles
           GROUP BY regulation_id`
        )
        .all<{
          regulation_id: string;
          total_articles: number;
          active_articles: number;
          pending_articles: number;
          repealed_articles: number;
          unknown_articles: number;
        }>(),
      this.db
        .prepare(
          `SELECT regulation_id, review_status, COALESCE(verification_tier, 'MOJ_TEXT_MATCHED') AS verification_tier, COUNT(*) AS cnt
           FROM safety_requirements
           GROUP BY regulation_id, review_status, verification_tier`
        )
        .all<{ regulation_id: string; review_status: string; verification_tier: string; cnt: number }>(),
      this.db.prepare('SELECT COUNT(*) AS cnt FROM regulation_aliases').first<{ cnt: number }>(),
    ]);

    const artMap = new Map(
      (artStatsRes.results ?? []).map((r) => [r.regulation_id, r])
    );

    const requirementCounts: Record<NormalizedReviewStatus, number> = {
      approved: 0,
      pending: 0,
      rejected: 0,
      outdated: 0,
    };
    const verificationTierCounts = {
      MOJ_TEXT_MATCHED: 0,
      AI_EXTRACTED_PENDING: 0,
      EHS_HUMAN_VERIFIED: 0,
    };
    const perRegReq = new Map<string, Record<NormalizedReviewStatus, number>>();

    for (const row of reqStatsRes.results ?? []) {
      const norm: NormalizedReviewStatus =
        row.review_status === 'VERIFIED' || row.review_status === 'approved'
          ? 'approved'
          : row.review_status === 'REJECTED' || row.review_status === 'rejected'
            ? 'rejected'
            : row.review_status === 'OUTDATED' || row.review_status === 'outdated'
              ? 'outdated'
              : 'pending';
      const cnt = Number(row.cnt || 0);
      requirementCounts[norm] += cnt;
      if (row.verification_tier === 'EHS_HUMAN_VERIFIED') {
        verificationTierCounts.EHS_HUMAN_VERIFIED += cnt;
      } else if (row.verification_tier === 'AI_EXTRACTED_PENDING') {
        verificationTierCounts.AI_EXTRACTED_PENDING += cnt;
      } else {
        verificationTierCounts.MOJ_TEXT_MATCHED += cnt;
      }
      const bucket = perRegReq.get(row.regulation_id) ?? {
        approved: 0,
        pending: 0,
        rejected: 0,
        outdated: 0,
      };
      bucket[norm] += cnt;
      perRegReq.set(row.regulation_id, bucket);
    }

    let totalArticles = 0;
    let activeArticles = 0;
    let pendingArticles = 0;
    let repealedArticles = 0;
    let unknownArticles = 0;

    const regulations: KbOverviewRegulationItem[] = (regRes.results ?? []).map((r) => {
      const st = artMap.get(r.id);
      const tot = Number(st?.total_articles ?? 0);
      const act = Number(st?.active_articles ?? 0);
      const pend = Number(st?.pending_articles ?? 0);
      const rep = Number(st?.repealed_articles ?? 0);
      const unk = Number(st?.unknown_articles ?? 0);
      totalArticles += tot;
      activeArticles += act;
      pendingArticles += pend;
      repealedArticles += rep;
      unknownArticles += unk;
      const reqB = perRegReq.get(r.id) ?? {
        approved: 0,
        pending: 0,
        rejected: 0,
        outdated: 0,
      };
      return {
        id: r.id,
        pcode: r.pcode,
        name: r.name,
        category: r.category,
        sourceType: r.source_type,
        officialUrl: r.official_url,
        modifiedDate: r.modified_date,
        effectiveDate: r.effective_date,
        effectiveNote: r.effective_note,
        versionLabel: r.version_label,
        effectiveStatus: r.effective_status,
        lastSyncedAt: r.last_synced_at,
        totalArticles: tot,
        effectiveArticles: act,
        activeArticles: act,
        futureArticles: pend,
        pendingArticles: pend,
        repealedArticles: rep,
        unknownArticles: unk,
        approvedRequirements: reqB.approved,
        pendingRequirements: reqB.pending,
        outdatedRequirements: reqB.outdated,
      };
    });

    return {
      regulations,
      requirementCounts,
      verificationTierCounts,
      totalArticles,
      effectiveArticles: activeArticles,
      activeArticles,
      futureArticles: pendingArticles,
      pendingArticles,
      repealedArticles,
      unknownArticles,
      aliasCount: Number(aliasRes?.cnt ?? 0),
    };
  }

  async getChapters(pcode: string): Promise<KbChapterSummary[]> {
    const res = await this.db
      .prepare(
        `SELECT pcode, chapter, COUNT(*) AS article_count
         FROM regulation_articles
         WHERE pcode = ?1
         GROUP BY pcode, chapter
         ORDER BY MIN(rowid) ASC`
      )
      .bind(pcode)
      .all<{ pcode: string; chapter: string; article_count: number }>();
    return (res.results ?? []).map((r) => ({
      pcode: r.pcode,
      chapter: r.chapter || '（未分章節）',
      articleCount: Number(r.article_count || 0),
    }));
  }

  async browseArticles(params: {
    pcode?: string;
    chapter?: string;
    q?: string;
    articleNo?: string;
    limit?: number;
    offset?: number;
  }): Promise<{ articles: RegulationArticleRecord[]; total: number }> {
    const conditions: string[] = [];
    const bindings: (string | number)[] = [];
    let idx = 1;

    if (params.pcode) {
      conditions.push(`a.pcode = ?${idx++}`);
      bindings.push(params.pcode);
    }
    if (params.chapter) {
      conditions.push(`a.chapter = ?${idx++}`);
      bindings.push(params.chapter);
    }
    if (params.articleNo) {
      const norm = params.articleNo.replace(/[^0-9-]/g, '');
      conditions.push(`(a.article_no_normalized = ?${idx} OR a.article_no LIKE ?${idx + 1})`);
      bindings.push(norm, `%${params.articleNo}%`);
      idx += 2;
    }
    if (params.q) {
      conditions.push(
        `(a.full_text LIKE ?${idx} OR a.chapter LIKE ?${idx} OR a.article_no LIKE ?${idx} OR r.name LIKE ?${idx})`
      );
      bindings.push(`%${params.q}%`);
      idx += 1;
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const countRow = await this.db
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM regulation_articles a
         JOIN regulations r ON r.id = a.regulation_id
         ${where}`
      )
      .bind(...bindings)
      .first<{ cnt: number }>();

    const limit = Math.min(50, Math.max(1, params.limit ?? 20));
    const offset = Math.max(0, params.offset ?? 0);

    const listRes = await this.db
      .prepare(
        `SELECT a.*, r.name AS regulation_name, r.modified_date, r.effective_date
         FROM regulation_articles a
         JOIN regulations r ON r.id = a.regulation_id
         ${where}
         ORDER BY a.pcode ASC, a.rowid ASC
         LIMIT ?${idx} OFFSET ?${idx + 1}`
      )
      .bind(...bindings, limit, offset)
      .all<RegulationArticleRecord>();

    return {
      articles: listRes.results ?? [],
      total: Number(countRow?.cnt ?? 0),
    };
  }

  async getAllArticlesForPcode(pcode: string): Promise<RegulationArticleRecord[]> {
    const res = await this.db
      .prepare(
        `SELECT a.*, r.name AS regulation_name, r.modified_date, r.effective_date
         FROM regulation_articles a
         JOIN regulations r ON r.id = a.regulation_id
         WHERE a.pcode = ?1
         ORDER BY a.rowid ASC`
      )
      .bind(pcode)
      .all<RegulationArticleRecord>();
    return res.results ?? [];
  }

  async listRequirementsForAdmin(params?: {
    status?: string;
    pcode?: string;
  }): Promise<SafetyRequirementRecord[]> {
    const conditions: string[] = [];
    const bindings: string[] = [];
    let idx = 1;

    if (params?.pcode) {
      conditions.push(`sr.pcode = ?${idx++}`);
      bindings.push(params.pcode);
    }
    if (params?.status && params.status !== 'all') {
      if (params.status === 'approved') {
        conditions.push(`sr.review_status IN ('approved', 'VERIFIED')`);
      } else if (params.status === 'pending') {
        conditions.push(`sr.review_status IN ('pending', 'PENDING_REVIEW')`);
      } else if (params.status === 'rejected') {
        conditions.push(`sr.review_status IN ('rejected', 'REJECTED')`);
      } else if (params.status === 'outdated') {
        conditions.push(`sr.review_status IN ('outdated', 'OUTDATED')`);
      }
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const res = await this.db
      .prepare(
        `SELECT sr.*,
                r.name AS regulation_name,
                a.official_url,
                a.effective_status,
                a.full_text AS article_full_text
         FROM safety_requirements sr
         JOIN regulations r ON r.id = sr.regulation_id
         JOIN regulation_articles a ON a.id = sr.article_id
         ${where}
         ORDER BY
           CASE sr.review_status
             WHEN 'outdated' THEN 0
             WHEN 'pending' THEN 1
             WHEN 'PENDING_REVIEW' THEN 1
             WHEN 'approved' THEN 2
             WHEN 'VERIFIED' THEN 2
             ELSE 3
           END,
           sr.pcode ASC,
           sr.article_no ASC`
      )
      .bind(...bindings)
      .all<SafetyRequirementRecord>();
    return res.results ?? [];
  }

  async updateRequirementReview(
    id: string,
    input: RequirementUpdateInput
  ): Promise<SafetyRequirementRecord | null> {
    const existing = await this.db
      .prepare('SELECT * FROM safety_requirements WHERE id = ?1')
      .bind(id)
      .first<SafetyRequirementRecord>();
    if (!existing) return null;

    const now = new Date().toISOString();
    const verifiedBy = input.reviewStatus === 'pending' ? null : input.verifiedBy;
    const verifiedAt = input.reviewStatus === 'pending' ? null : now;
    const nextTier =
      input.reviewStatus === 'approved'
        ? 'EHS_HUMAN_VERIFIED'
        : input.reviewStatus === 'pending'
          ? 'AI_EXTRACTED_PENDING'
          : existing.verification_tier || 'MOJ_TEXT_MATCHED';

    await this.db
      .prepare(
        `UPDATE safety_requirements
         SET requirement_item = ?1,
             operator = ?2,
             numeric_value = ?3,
             numeric_value_max = ?4,
             unit = ?5,
             applicable_conditions = ?6,
             exceptions = ?7,
             review_status = ?8,
             review_note = ?9,
             verified_by = ?10,
             verified_at = ?11,
             updated_at = ?12,
             verification_tier = ?13
         WHERE id = ?14`
      )
      .bind(
        input.requirementItem ?? existing.requirement_item,
        input.operator ?? existing.operator,
        input.numericValue !== undefined ? input.numericValue : existing.numeric_value,
        input.numericValueMax !== undefined ? input.numericValueMax : existing.numeric_value_max,
        input.unit ?? existing.unit,
        input.applicableConditions ?? existing.applicable_conditions,
        input.exceptions ?? existing.exceptions,
        input.reviewStatus,
        input.reviewNote ?? existing.review_note ?? '',
        verifiedBy,
        verifiedAt,
        now,
        nextTier,
        id
      )
      .run();

    const updated = await this.db
      .prepare(
        `SELECT sr.*, r.name AS regulation_name, a.official_url, a.effective_status, a.full_text AS article_full_text
         FROM safety_requirements sr
         JOIN regulations r ON r.id = sr.regulation_id
         JOIN regulation_articles a ON a.id = sr.article_id
         WHERE sr.id = ?1`
      )
      .bind(id)
      .first<SafetyRequirementRecord>();
    return updated ?? null;
  }

  async markRequirementsOutdatedByArticleIds(
    articleIds: string[],
    reason: string
  ): Promise<number> {
    if (articleIds.length === 0) return 0;
    const now = new Date().toISOString();
    let changed = 0;
    for (const artId of articleIds) {
      const res = await this.db
        .prepare(
          `UPDATE safety_requirements
           SET review_status = 'outdated',
               review_note = ?1,
               updated_at = ?2
           WHERE article_id = ?3`
        )
        .bind(reason, now, artId)
        .run();
      changed += res.meta?.changes ?? 0;
    }
    return changed;
  }

  async listVersions(pcode?: string): Promise<RegulationVersionRecord[]> {
    if (pcode) {
      const res = await this.db
        .prepare(
          `SELECT * FROM regulation_versions WHERE pcode = ?1 ORDER BY created_at DESC`
        )
        .bind(pcode)
        .all<RegulationVersionRecord>();
      return res.results ?? [];
    }
    const res = await this.db
      .prepare(`SELECT * FROM regulation_versions ORDER BY pcode ASC, is_active DESC, created_at DESC`)
      .all<RegulationVersionRecord>();
    return res.results ?? [];
  }

  async getVersionById(id: string): Promise<RegulationVersionRecord | null> {
    const row = await this.db
      .prepare('SELECT * FROM regulation_versions WHERE id = ?1')
      .bind(id)
      .first<RegulationVersionRecord>();
    return row ?? null;
  }

  async saveVersionSnapshot(
    snapshot: Omit<RegulationVersionRecord, 'created_at'>
  ): Promise<void> {
    await this.db
      .prepare(
        `INSERT OR REPLACE INTO regulation_versions (
          id, regulation_id, pcode, regulation_name, version_label,
          modified_date, effective_date, effective_status, article_count,
          source_url, articles_snapshot_json, is_active, created_at, activated_at, activated_by
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)`
      )
      .bind(
        snapshot.id,
        snapshot.regulation_id,
        snapshot.pcode,
        snapshot.regulation_name,
        snapshot.version_label,
        snapshot.modified_date,
        snapshot.effective_date,
        snapshot.effective_status,
        snapshot.article_count,
        snapshot.source_url,
        snapshot.articles_snapshot_json,
        snapshot.is_active,
        new Date().toISOString(),
        snapshot.activated_at,
        snapshot.activated_by
      )
      .run();
  }

  async setActiveVersion(pcode: string, versionId: string, activatedBy: string): Promise<void> {
    const now = new Date().toISOString();
    await this.db
      .prepare('UPDATE regulation_versions SET is_active = 0 WHERE pcode = ?1')
      .bind(pcode)
      .run();
    await this.db
      .prepare(
        `UPDATE regulation_versions
         SET is_active = 1, activated_at = ?1, activated_by = ?2
         WHERE id = ?3`
      )
      .bind(now, activatedBy, versionId)
      .run();
  }

  async replaceArticlesForPcode(
    pcode: string,
    regulationMeta: {
      versionLabel: string;
      modifiedDate: string | null;
      effectiveDate: string | null;
      effectiveStatus: RegulationRecord['effective_status'];
      lastSyncedAt: string;
    },
    articles: Array<{
      id: string;
      regulation_id: string;
      pcode: string;
      chapter: string;
      article_no: string;
      article_no_normalized: string;
      paragraphs_json: string;
      full_text: string;
      topic_tags: string;
      official_url: string;
      effective_status: RegulationArticleRecord['effective_status'];
    }>
  ): Promise<void> {
    await this.db
      .prepare(
        `UPDATE regulations
         SET version_label = ?1,
             modified_date = ?2,
             effective_date = ?3,
             effective_status = ?4,
             last_synced_at = ?5
         WHERE pcode = ?6`
      )
      .bind(
        regulationMeta.versionLabel,
        regulationMeta.modifiedDate,
        regulationMeta.effectiveDate,
        regulationMeta.effectiveStatus,
        regulationMeta.lastSyncedAt,
        pcode
      )
      .run();

    // Upsert changed/added articles without cascading deletes of existing safety_requirements
    const incomingIds = new Set(articles.map((a) => a.id));
    for (const art of articles) {
      await this.db
        .prepare(
          `INSERT OR REPLACE INTO regulation_articles (
            id, regulation_id, pcode, chapter, article_no, article_no_normalized,
            paragraphs_json, full_text, topic_tags, official_url, effective_status
          ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)`
        )
        .bind(
          art.id,
          art.regulation_id,
          art.pcode,
          art.chapter,
          art.article_no,
          art.article_no_normalized,
          art.paragraphs_json,
          art.full_text,
          art.topic_tags,
          art.official_url,
          art.effective_status
        )
        .run();
    }

    // Mark removed articles as ABOLISHED rather than destructive cascade delete so audit trails stay intact
    const existing = await this.getAllArticlesForPcode(pcode);
    for (const ex of existing) {
      if (!incomingIds.has(ex.id) && ex.effective_status !== 'ABOLISHED') {
        await this.db
          .prepare(`UPDATE regulation_articles SET effective_status = 'ABOLISHED' WHERE id = ?1`)
          .bind(ex.id)
          .run();
      }
    }
  }

  async listUpdateDiffs(): Promise<RegulationUpdateDiffRecord[]> {
    const res = await this.db
      .prepare('SELECT * FROM regulation_update_diffs ORDER BY checked_at DESC LIMIT 30')
      .all<RegulationUpdateDiffRecord>();
    return res.results ?? [];
  }

  async getUpdateDiffById(id: string): Promise<RegulationUpdateDiffRecord | null> {
    const row = await this.db
      .prepare('SELECT * FROM regulation_update_diffs WHERE id = ?1')
      .bind(id)
      .first<RegulationUpdateDiffRecord>();
    return row ?? null;
  }

  async insertUpdateDiff(diff: RegulationUpdateDiffRecord): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO regulation_update_diffs (
          id, pcode, regulation_name, from_version, to_version,
          new_modified_date, new_effective_date, new_effective_status, source_url,
          added_count, modified_count, removed_count, diff_summary_json,
          affected_requirement_ids_json, candidate_articles_json, status,
          checked_at, checked_by, reviewed_by, reviewed_at, review_note
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21)`
      )
      .bind(
        diff.id,
        diff.pcode,
        diff.regulation_name,
        diff.from_version,
        diff.to_version,
        diff.new_modified_date,
        diff.new_effective_date,
        diff.new_effective_status,
        diff.source_url,
        diff.added_count,
        diff.modified_count,
        diff.removed_count,
        diff.diff_summary_json,
        diff.affected_requirement_ids_json,
        diff.candidate_articles_json,
        diff.status,
        diff.checked_at,
        diff.checked_by,
        diff.reviewed_by,
        diff.reviewed_at,
        diff.review_note
      )
      .run();
  }

  async updateDiffStatus(
    id: string,
    status: RegulationUpdateDiffRecord['status'],
    reviewedBy: string,
    reviewNote: string
  ): Promise<boolean> {
    const res = await this.db
      .prepare(
        `UPDATE regulation_update_diffs
         SET status = ?1, reviewed_by = ?2, reviewed_at = ?3, review_note = ?4
         WHERE id = ?5`
      )
      .bind(status, reviewedBy, new Date().toISOString(), reviewNote, id)
      .run();
    return (res.meta?.changes ?? 0) > 0;
  }

  async listRecentQueryLogs(limit = 50): Promise<QueryLogRecord[]> {
    const res = await this.db
      .prepare('SELECT * FROM query_logs ORDER BY queried_at DESC LIMIT ?1')
      .bind(limit)
      .all<QueryLogRecord>();
    return res.results ?? [];
  }

  async purgeExpiredQueryLogs(): Promise<number> {
    const now = new Date().toISOString();
    const res = await this.db
      .prepare(`DELETE FROM query_logs WHERE expires_at != '' AND expires_at < ?1`)
      .bind(now)
      .run();
    return res.meta?.changes ?? 0;
  }

  async listAttachments(params?: {
    pcode?: string;
    articleNo?: string;
  }): Promise<RegulationAttachmentRecord[]> {
    const conditions: string[] = [];
    const bindings: string[] = [];
    let idx = 1;
    if (params?.pcode) {
      conditions.push(`pcode = ?${idx++}`);
      bindings.push(params.pcode);
    }
    if (params?.articleNo) {
      conditions.push(`article_no_normalized = ?${idx++}`);
      bindings.push(params.articleNo.replace(/[^0-9-]/g, ''));
    }
    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const res = await this.db
      .prepare(`SELECT * FROM regulation_attachments ${where} ORDER BY pcode ASC, id ASC`)
      .bind(...bindings)
      .all<RegulationAttachmentRecord>();
    return res.results ?? [];
  }

  async listReforms(params?: {
    year?: number;
    topic?: string;
    q?: string;
  }): Promise<RegulationReformRecord[]> {
    const conditions: string[] = [];
    const bindings: (string | number)[] = [];
    let idx = 1;
    if (params?.year) {
      conditions.push(`reform_year = ?${idx++}`);
      bindings.push(params.year);
    }
    if (params?.topic) {
      conditions.push(`topic = ?${idx++}`);
      bindings.push(params.topic);
    }
    if (params?.q) {
      conditions.push(
        `(title LIKE ?${idx} OR regulation_name LIKE ?${idx} OR topic LIKE ?${idx} OR summary_json LIKE ?${idx} OR target_articles_json LIKE ?${idx})`
      );
      bindings.push(`%${params.q}%`);
      idx += 1;
    }
    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const res = await this.db
      .prepare(`SELECT * FROM regulation_reforms ${where} ORDER BY effective_date ASC, id ASC`)
      .bind(...bindings)
      .all<RegulationReformRecord>();
    return res.results ?? [];
  }

  async getPriorVersionForArticle(
    articleId: string,
    asOfDate: string
  ): Promise<ArticlePriorVersionRecord | null> {
    const row = await this.db
      .prepare(
        `SELECT * FROM regulation_article_prior_versions
         WHERE article_id = ?1
           AND (effective_from IS NULL OR effective_from <= ?2)
           AND (effective_until IS NULL OR effective_until >= ?2)
         ORDER BY created_at DESC LIMIT 1`
      )
      .bind(articleId, asOfDate)
      .first<ArticlePriorVersionRecord>();
    return row ?? null;
  }

  async getLatestPriorVersionForArticle(articleId: string): Promise<ArticlePriorVersionRecord | null> {
    const row = await this.db
      .prepare(
        `SELECT * FROM regulation_article_prior_versions
         WHERE article_id = ?1
         ORDER BY effective_from DESC, created_at DESC LIMIT 1`
      )
      .bind(articleId)
      .first<ArticlePriorVersionRecord>();
    return row ?? null;
  }

  async listScheduleEntries(params?: {
    pcode?: string;
    articleId?: string;
    q?: string;
  }): Promise<ScheduleEntryRecord[]> {
    const conditions: string[] = [];
    const bindings: string[] = [];
    let idx = 1;
    if (params?.pcode) {
      conditions.push(`pcode = ?${idx++}`);
      bindings.push(params.pcode);
    }
    if (params?.articleId) {
      conditions.push(`article_id = ?${idx++}`);
      bindings.push(params.articleId);
    }
    if (params?.q) {
      conditions.push(
        `(schedule_no LIKE ?${idx} OR schedule_title LIKE ?${idx} OR target_role LIKE ?${idx} OR metric_item LIKE ?${idx} OR applicable_conditions LIKE ?${idx})`
      );
      bindings.push(`%${params.q}%`);
      idx += 1;
    }
    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const res = await this.db
      .prepare(`SELECT * FROM regulation_schedule_entries ${where} ORDER BY pcode ASC, id ASC`)
      .bind(...bindings)
      .all<ScheduleEntryRecord>();
    return res.results ?? [];
  }
}

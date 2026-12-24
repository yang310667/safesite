import type {
  D1DatabaseLike,
  RegulationAliasRecord,
  RegulationArticleRecord,
  RegulationRecord,
  SafetyRequirementRecord,
} from '../types';

export interface RegulationDataStore {
  getRegulations(): Promise<RegulationRecord[]>;
  getAliases(): Promise<RegulationAliasRecord[]>;
  getArticleById(id: string): Promise<RegulationArticleRecord | null>;
  findArticlesByNumber(articleNoNormalized: string, pcode?: string): Promise<RegulationArticleRecord[]>;
  getVerifiedRequirements(): Promise<SafetyRequirementRecord[]>;
  searchArticles(keywords: string[], topic?: string, pcode?: string, limit?: number): Promise<RegulationArticleRecord[]>;
  getTopicCounts(): Promise<Record<string, number>>;
  insertQueryLog(log: {
    id: string;
    queriedAt: string;
    topicCategory: string;
    retrievalSuccess: boolean;
    clarificationNeeded: boolean;
    evidenceFound: boolean;
    responseStatus: string;
    responseTimeMs: number;
  }): Promise<void>;
  updateQueryFeedback(logId: string, feedback: 'HELPFUL' | 'NOT_HELPFUL'): Promise<boolean>;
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
    const res = await this.db
      .prepare(
        `SELECT sr.*, r.name AS regulation_name, a.official_url, a.effective_status
         FROM safety_requirements sr
         JOIN regulations r ON r.id = sr.regulation_id
         JOIN regulation_articles a ON a.id = sr.article_id
         WHERE sr.review_status = 'VERIFIED' AND a.effective_status = 'EFFECTIVE' AND r.effective_status = 'EFFECTIVE'`
      )
      .all<SafetyRequirementRecord>();
    return res.results ?? [];
  }

  async searchArticles(
    keywords: string[],
    topic?: string,
    pcode?: string,
    limit = 20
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

    const cleanKws = keywords.filter((k) => k.trim().length >= 2).slice(0, 6);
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
      ORDER BY CASE WHEN a.effective_status = 'EFFECTIVE' THEN 0 ELSE 1 END, a.pcode DESC, a.id ASC
      LIMIT ?${limitParam}
    `;

    const res = await this.db.prepare(sql).bind(...bindings).all<RegulationArticleRecord>();
    return res.results ?? [];
  }

  async getTopicCounts(): Promise<Record<string, number>> {
    const res = await this.db
      .prepare(`SELECT topic_tags FROM regulation_articles WHERE effective_status = 'EFFECTIVE'`)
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
    retrievalSuccess: boolean;
    clarificationNeeded: boolean;
    evidenceFound: boolean;
    responseStatus: string;
    responseTimeMs: number;
  }): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO query_logs (
          id, queried_at, topic_category, retrieval_success,
          clarification_needed, evidence_found, response_status, response_time_ms
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`
      )
      .bind(
        log.id,
        log.queriedAt,
        log.topicCategory,
        log.retrievalSuccess ? 1 : 0,
        log.clarificationNeeded ? 1 : 0,
        log.evidenceFound ? 1 : 0,
        log.responseStatus,
        log.responseTimeMs
      )
      .run();
  }

  async updateQueryFeedback(logId: string, feedback: 'HELPFUL' | 'NOT_HELPFUL'): Promise<boolean> {
    const res = await this.db
      .prepare('UPDATE query_logs SET user_feedback = ?1 WHERE id = ?2')
      .bind(feedback, logId)
      .run();
    return (res.meta?.changes ?? 0) > 0;
  }
}

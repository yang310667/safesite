import type { WorkerEnv } from './types';
import { PRIORITY_TOPICS } from './constants';
import { buildCorsHeaders, checkRateLimit } from './security';
import { D1RegulationRepository } from './repositories/regulationRepository';
import { executeRegulationQuery } from './services/regulationQueryPipeline';

function jsonResponse(
  body: unknown,
  status: number,
  corsHeaders: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      ...corsHeaders,
    },
  });
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');
    const corsHeaders = buildCorsHeaders(origin, env.ALLOWED_ORIGINS);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    const repo = new D1RegulationRepository(env.DB);
    const pathname = url.pathname.replace(/\/+$/, '') || '/';

    try {
      // 1. GET /api/health
      if (request.method === 'GET' && pathname === '/api/health') {
        const regulations = await repo.getRegulations();
        const verifiedReqs = await repo.getVerifiedRequirements();
        return jsonResponse(
          {
            status: 'ok',
            service: 'safesite-regulation-worker',
            environment: env.ENVIRONMENT || 'development',
            llmConfigured: Boolean(env.LLM_API_KEY?.trim()),
            llmProvider: env.LLM_PROVIDER || 'gemini',
            regulationsCount: regulations.length,
            verifiedRequirementsCount: verifiedReqs.length,
            regulations: regulations.map((r) => ({
              pcode: r.pcode,
              name: r.name,
              modifiedDate: r.modified_date,
              effectiveDate: r.effective_date,
              effectiveStatus: r.effective_status,
              lastSyncedAt: r.last_synced_at,
            })),
            timestamp: new Date().toISOString(),
          },
          200,
          corsHeaders
        );
      }

      // 2. GET /api/regulations/categories
      if (request.method === 'GET' && pathname === '/api/regulations/categories') {
        const [regulations, counts, verifiedReqs] = await Promise.all([
          repo.getRegulations(),
          repo.getTopicCounts(),
          repo.getVerifiedRequirements(),
        ]);
        const categories = PRIORITY_TOPICS.map((t) => ({
          ...t,
          articleCount: counts[t.id] || 0,
          verifiedRequirementCount: verifiedReqs.filter((r) => r.topic === t.id).length,
        }));
        return jsonResponse(
          {
            categories,
            regulations: regulations.map((r) => ({
              pcode: r.pcode,
              name: r.name,
              modifiedDate: r.modified_date,
              effectiveDate: r.effective_date,
              effectiveStatus: r.effective_status,
              officialUrl: r.official_url,
              lastSyncedAt: r.last_synced_at,
            })),
          },
          200,
          corsHeaders
        );
      }

      // 3. GET /api/regulations/search?q=...&topic=...&pcode=...
      if (request.method === 'GET' && pathname === '/api/regulations/search') {
        const q = (url.searchParams.get('q') || '').trim();
        const topic = (url.searchParams.get('topic') || '').trim() || undefined;
        const pcode = (url.searchParams.get('pcode') || '').trim() || undefined;
        const limit = Math.min(50, Math.max(1, Number(url.searchParams.get('limit') || '20')));

        const aliases = await repo.getAliases();
        const rawTokens = q ? q.split(/\s+/).filter(Boolean) : [];
        const expandedTokens = [...rawTokens];
        for (const a of aliases) {
          if (q.includes(a.colloquial_term) && !expandedTokens.includes(a.official_term)) {
            expandedTokens.push(a.official_term);
          }
        }

        const articles = await repo.searchArticles(expandedTokens, topic, pcode, limit);
        return jsonResponse(
          {
            query: q,
            total: articles.length,
            articles: articles.map((a) => ({
              id: a.id,
              pcode: a.pcode,
              regulationName: a.regulation_name || a.pcode,
              chapter: a.chapter,
              articleNo: a.article_no,
              articleNoNormalized: a.article_no_normalized,
              fullText: a.full_text,
              topicTags: JSON.parse(a.topic_tags || '[]'),
              officialUrl: a.official_url,
              modifiedDate: a.modified_date ?? null,
              effectiveDate: a.effective_date ?? null,
              effectiveStatus: a.effective_status,
            })),
          },
          200,
          corsHeaders
        );
      }

      // 4. GET /api/regulations/articles/:id
      if (request.method === 'GET' && pathname.startsWith('/api/regulations/articles/')) {
        const id = decodeURIComponent(pathname.replace('/api/regulations/articles/', ''));
        if (!id) {
          return jsonResponse({ error: '缺少條文 ID' }, 400, corsHeaders);
        }
        const article = await repo.getArticleById(id);
        if (!article) {
          return jsonResponse({ error: '找不到指定的法規條文' }, 404, corsHeaders);
        }
        const allReqs = await repo.getVerifiedRequirements();
        const relatedRequirements = allReqs.filter((r) => r.article_id === article.id);
        return jsonResponse(
          {
            article: {
              id: article.id,
              pcode: article.pcode,
              regulationName: article.regulation_name || article.pcode,
              chapter: article.chapter,
              articleNo: article.article_no,
              paragraphs: JSON.parse(article.paragraphs_json || '[]'),
              fullText: article.full_text,
              topicTags: JSON.parse(article.topic_tags || '[]'),
              officialUrl: article.official_url,
              modifiedDate: article.modified_date ?? null,
              effectiveDate: article.effective_date ?? null,
              effectiveStatus: article.effective_status,
            },
            relatedRequirements,
          },
          200,
          corsHeaders
        );
      }

      // 5. POST /api/regulations/query (Rate-limited)
      if (request.method === 'POST' && pathname === '/api/regulations/query') {
        const clientIp =
          request.headers.get('CF-Connecting-IP') ||
          request.headers.get('X-Forwarded-For') ||
          'local-client';
        const maxReq = Number(env.RATE_LIMIT_MAX_REQUESTS || '30');
        const winSec = Number(env.RATE_LIMIT_WINDOW_SEC || '60');
        const rate = checkRateLimit(clientIp, maxReq, winSec);
        if (!rate.allowed) {
          return jsonResponse(
            {
              status: 'error',
              answer: `查詢頻率超過限制，請於 ${rate.retryAfterSec} 秒後再試。`,
              retryAfterSec: rate.retryAfterSec,
            },
            429,
            corsHeaders
          );
        }

        let body: { query?: unknown };
        try {
          body = (await request.json()) as { query?: unknown };
        } catch {
          return jsonResponse({ status: 'error', answer: '請提供有效之 JSON 查詢格式。' }, 400, corsHeaders);
        }

        const queryStr = typeof body.query === 'string' ? body.query : '';
        const result = await executeRegulationQuery(queryStr, repo, env);
        return jsonResponse(result, result.status === 'error' ? 400 : 200, corsHeaders);
      }

      // 6. POST /api/regulations/feedback (Anonymous helpfulness rating)
      if (request.method === 'POST' && pathname === '/api/regulations/feedback') {
        let body: { queryLogId?: unknown; feedback?: unknown };
        try {
          body = (await request.json()) as { queryLogId?: unknown; feedback?: unknown };
        } catch {
          return jsonResponse({ ok: false, error: '無效的 JSON 內容' }, 400, corsHeaders);
        }
        const logId = typeof body.queryLogId === 'string' ? body.queryLogId : '';
        const feedback =
          body.feedback === 'HELPFUL' || body.feedback === 'NOT_HELPFUL' ? body.feedback : null;
        if (!logId || !feedback) {
          return jsonResponse({ ok: false, error: '缺少 queryLogId 或 feedback 欄位' }, 400, corsHeaders);
        }
        const updated = await repo.updateQueryFeedback(logId, feedback);
        return jsonResponse({ ok: updated }, updated ? 200 : 404, corsHeaders);
      }

      return jsonResponse({ error: 'Not Found' }, 404, corsHeaders);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Internal Server Error';
      return jsonResponse(
        {
          status: 'error',
          answer: '後端法規查詢服務暫時發生異常，請稍後再試。',
          detail: env.ENVIRONMENT === 'development' ? msg : undefined,
        },
        500,
        corsHeaders
      );
    }
  },
};

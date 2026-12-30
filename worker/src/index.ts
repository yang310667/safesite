import {
  deriveVerificationTier,
  normalizeArticleStatus,
  normalizeReviewStatus,
  type NormalizedReviewStatus,
  type QueryFeedbackType,
  type SafetyRequirementRecord,
  type WorkerEnv,
} from './types';
import { PRIORITY_TOPICS, VERIFICATION_TIER_LABELS } from './constants';
import { buildCorsHeaders, checkRateLimit, verifyAdminAuth } from './security';
import { D1RegulationRepository } from './repositories/regulationRepository';
import { D1RiskAssessmentRepository } from './repositories/riskAssessmentRepository';
import { D1AiEvalRepository } from './repositories/aiEvalRepository';
import { D1AuthRepository, type RegionCode, type SystemRoleCode } from './repositories/authRepository';
import { D1EsgRepository } from './repositories/esgRepository';
import { buildEsgOverview } from './services/esgService';
import {
  authenticateSessionToken,
  changeOwnPassword,
  completePasswordResetWithToken,
  createUserByAdmin,
  enforceBusinessDataScope,
  extractBearerToken,
  getRbacMatrixForAdmin,
  hasPermission,
  listAuditLogsForAdmin,
  listLoginLogsForAdmin,
  listUsersForAdmin,
  loginUser,
  logoutSessionToken,
  recordSecurityAuditEvent,
  resetPasswordByAdmin,
  switchSessionRegion,
  updateUserByAdmin,
} from './services/authService';
import { executeEvalBatch, type SingleEvalResult } from './services/aiEvalEngine';
import { executeRegulationQuery } from './services/regulationQueryPipeline';
import { buildVerifiedHighlights } from './services/semanticHighlighter';
import {
  computeDynamicReformStatus,
  computeOfficialTextDiff,
  resolveAsOfDate,
} from './services/reformService';
import {
  activateUpdateDiff,
  rollbackToVersionSnapshot,
  stageRegulationUpdateDiff,
  type RegulationUpdateCandidateInput,
} from './services/versionGovernanceService';
import { cleanupOrphanR2Photos, handlePhotoRoutes } from './services/photoRoutes';
import { handleContractorWorkerRoutes } from './services/contractorWorkerRoutes';

const VALID_FEEDBACK = new Set<QueryFeedbackType>([
  'HELPFUL',
  'NOT_HELPFUL',
  'SUSPECTED_ERROR',
  'MISSING_CONDITION',
]);

const VALID_REVIEW_STATUS = new Set<NormalizedReviewStatus>([
  'pending',
  'approved',
  'rejected',
  'outdated',
]);

const VALID_OPERATORS = new Set<SafetyRequirementRecord['operator']>([
  '>=',
  '<=',
  '>',
  '<',
  '=',
  'RANGE',
  'REQUIREMENT',
]);

function buildCategoryStats(results: SingleEvalResult[]) {
  const byCat = new Map<string, SingleEvalResult[]>();
  for (const r of results) {
    const arr = byCat.get(r.category) ?? [];
    arr.push(r);
    byCat.set(r.category, arr);
  }
  return Array.from(byCat.entries()).map(([category, list]) => {
    const total = list.length;
    const passed = list.filter((x) => x.outcome === 'PASS').length;
    const failed = list.filter((x) => x.outcome === 'FAIL').length;
    const needsReview = list.filter((x) => x.outcome === 'NEEDS_HUMAN_REVIEW').length;
    const citPassed = list.filter((x) => x.citationPassed).length;
    const numApp = list.filter((x) => x.numericApplicable);
    const numPassed = numApp.filter((x) => x.numericPassed).length;
    return {
      category,
      total,
      passed,
      failed,
      needsReview,
      passRate: total > 0 ? Number(((passed / total) * 100).toFixed(1)) : 0,
      avgScore: total > 0 ? Number((list.reduce((s, x) => s + x.totalScore, 0) / total).toFixed(1)) : 0,
      citationAccuracyRate: total > 0 ? Number(((citPassed / total) * 100).toFixed(1)) : 0,
      numericAccuracyRate:
        numApp.length > 0 ? Number(((numPassed / numApp.length) * 100).toFixed(1)) : null,
      criticalFailures: list.reduce((s, x) => s + x.criticalFailures.length, 0),
    };
  });
}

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
      // 0. Day 2 Site Photo Records, R2 Assets & Before/After Comparisons
      const photoResponse = await handlePhotoRoutes(request, env, url, pathname, corsHeaders);
      if (photoResponse) {
        return photoResponse;
      }

      // 0b. Day 3 Contractors, Workers, Qualifications & Attendance API
      const cwResponse = await handleContractorWorkerRoutes(
        request,
        env,
        url,
        pathname,
        corsHeaders
      );
      if (cwResponse) {
        return cwResponse;
      }

      // =====================================================================
      // PUBLIC READ-ONLY ENDPOINTS
      // =====================================================================

      // 1. GET /api/health
      if (request.method === 'GET' && pathname === '/api/health') {
        const [regulations, verifiedReqs] = await Promise.all([
          repo.getRegulations(),
          repo.getVerifiedRequirements(),
        ]);
        return jsonResponse(
          {
            status: 'ok',
            service: 'safesite-regulation-worker',
            environment: env.ENVIRONMENT || 'development',
            llmConfigured: Boolean(env.LLM_API_KEY?.trim()),
            adminAuthConfigured: Boolean(env.ADMIN_API_TOKEN?.trim()),
            photoAuthConfigured: Boolean(
              env.DEMO_PHOTO_API_TOKEN?.trim() || env.ADMIN_API_TOKEN?.trim()
            ),
            r2BucketConfigured: Boolean(env.PHOTOS_BUCKET),
            llmProvider: env.LLM_PROVIDER || 'openai',
            regulationsCount: regulations.length,
            verifiedRequirementsCount: verifiedReqs.length,
            regulations: regulations.map((r) => ({
              pcode: r.pcode,
              name: r.name,
              modifiedDate: r.modified_date,
              effectiveDate: r.effective_date,
              versionLabel: r.version_label,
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
              versionLabel: r.version_label,
              effectiveStatus: r.effective_status,
              officialUrl: r.official_url,
              lastSyncedAt: r.last_synced_at,
            })),
          },
          200,
          corsHeaders
        );
      }

      // 3. GET /api/kb/overview (Live D1 Knowledge Base Inventory — zero hardcoded stats)
      if (request.method === 'GET' && pathname === '/api/kb/overview') {
        const overview = await repo.getKbOverview();
        const latestSync = overview.regulations
          .map((r) => r.lastSyncedAt)
          .sort()
          .reverse()[0] ?? null;
        return jsonResponse(
          {
            ...overview,
            lastUpdatedAt: latestSync,
            officialSources: [
              { name: '全國法規資料庫（法務部）', url: 'https://law.moj.gov.tw/' },
              { name: '政府資料開放平臺 18289（法律 XML）', url: 'https://data.gov.tw/dataset/18289' },
              { name: '政府資料開放平臺 18290（命令 XML）', url: 'https://data.gov.tw/dataset/18290' },
            ],
          },
          200,
          corsHeaders
        );
      }

      // 3b. GET /api/kb/governance-preview (Public READ-ONLY view of review queue & version snapshots;
      //     zero PII/query_logs, and ALL write mutations remain strictly gated by /api/admin/* + ADMIN_API_TOKEN)
      if (request.method === 'GET' && pathname === '/api/kb/governance-preview') {
        const status = (url.searchParams.get('status') || 'all').trim();
        const pcode = (url.searchParams.get('pcode') || '').trim() || undefined;
        const [rows, versions, diffs] = await Promise.all([
          repo.listRequirementsForAdmin({ status, pcode }),
          repo.listVersions(),
          repo.listUpdateDiffs(),
        ]);
        return jsonResponse(
          {
            readOnly: true,
            adminAuthConfigured: Boolean(env.ADMIN_API_TOKEN?.trim()),
            requirements: rows.map((r) => ({
              id: r.id,
              regulationId: r.regulation_id,
              pcode: r.pcode,
              regulationName: r.regulation_name || r.pcode,
              regulationVersion: r.regulation_version || '',
              articleId: r.article_id,
              articleNo: r.article_no,
              paragraphRef: r.paragraph_ref,
              topic: r.topic,
              workType: r.work_type,
              equipmentType: r.equipment_type,
              requirementItem: r.requirement_item,
              operator: r.operator,
              numericValue: r.numeric_value,
              numericValueMax: r.numeric_value_max,
              unit: r.unit,
              applicableConditions: r.applicable_conditions,
              exceptions: r.exceptions,
              verbatimExcerpt: r.verbatim_excerpt,
              articleFullText: r.article_full_text || '',
              reviewStatus: normalizeReviewStatus(r.review_status),
              verificationTier: deriveVerificationTier(r),
              verificationTierLabel: VERIFICATION_TIER_LABELS[deriveVerificationTier(r)] || '官方法規原文比對通過',
              extractedBy: r.extracted_by || 'HUMAN_CURATED',
              verifiedBy: r.verified_by,
              verifiedAt: r.verified_at,
              reviewNote: r.review_note || '',
              officialUrl: r.official_url || '',
              effectiveStatus: r.effective_status || 'EFFECTIVE',
            })),
            versions: versions.map((v) => ({
              id: v.id,
              pcode: v.pcode,
              regulationName: v.regulation_name,
              versionLabel: v.version_label,
              modifiedDate: v.modified_date,
              effectiveDate: v.effective_date,
              effectiveStatus: v.effective_status,
              articleCount: v.article_count,
              hasRollbackSnapshot: (v.articles_snapshot_json || '[]').length > 10,
              isActive: v.is_active === 1,
              createdAt: v.created_at,
              activatedAt: v.activated_at,
              activatedBy: v.activated_by,
            })),
            diffs: diffs.map((d) => ({
              id: d.id,
              pcode: d.pcode,
              regulationName: d.regulation_name,
              fromVersion: d.from_version,
              toVersion: d.to_version,
              newModifiedDate: d.new_modified_date,
              newEffectiveDate: d.new_effective_date,
              newEffectiveStatus: d.new_effective_status,
              addedCount: d.added_count,
              modifiedCount: d.modified_count,
              removedCount: d.removed_count,
              diffItems: (JSON.parse(d.diff_summary_json || '{}') as { items?: unknown[] }).items ?? [],
              affectedRequirementIds: JSON.parse(d.affected_requirement_ids_json || '[]'),
              status: d.status,
              checkedAt: d.checked_at,
              checkedBy: d.checked_by,
              reviewedBy: d.reviewed_by,
              reviewedAt: d.reviewed_at,
              reviewNote: d.review_note,
            })),
          },
          200,
          corsHeaders
        );
      }

      // 4. GET /api/kb/chapters?pcode=N0060014
      if (request.method === 'GET' && pathname === '/api/kb/chapters') {
        const pcode = (url.searchParams.get('pcode') || '').trim();
        if (!pcode) {
          return jsonResponse({ error: '請提供法規代碼 pcode' }, 400, corsHeaders);
        }
        const chapters = await repo.getChapters(pcode);
        return jsonResponse({ pcode, chapters }, 200, corsHeaders);
      }

      // 4b. GET /api/kb/attachments?pcode=...&articleNo=...
      if (request.method === 'GET' && pathname === '/api/kb/attachments') {
        const pcode = (url.searchParams.get('pcode') || '').trim() || undefined;
        const articleNo = (url.searchParams.get('articleNo') || '').trim() || undefined;
        const list = await repo.listAttachments({ pcode, articleNo });
        return jsonResponse(
          {
            total: list.length,
            attachments: list.map((a) => ({
              id: a.id,
              pcode: a.pcode,
              regulationName: a.regulation_name,
              articleNo: a.article_no_normalized ? `第 ${a.article_no_normalized} 條` : '',
              articleId: a.article_id,
              title: a.title,
              fileName: a.file_name,
              officialUrl: a.official_url,
              effectiveDate: a.effective_date,
              parseStatus: a.parse_status,
              parseNote: a.parse_note,
            })),
          },
          200,
          corsHeaders
        );
      }

      // 4b-2. GET /api/kb/schedules?pcode=...&articleId=...
      if (request.method === 'GET' && pathname === '/api/kb/schedules') {
        const pcode = (url.searchParams.get('pcode') || '').trim() || undefined;
        const articleId = (url.searchParams.get('articleId') || '').trim() || undefined;
        const q = (url.searchParams.get('q') || '').trim() || undefined;
        const list = await repo.listScheduleEntries({ pcode, articleId, q });
        return jsonResponse(
          {
            total: list.length,
            parsedVerifiedCount: list.filter((s) => s.review_status === 'MOJ_PDF_TEXT_PARSED').length,
            pendingReviewCount: list.filter((s) => s.review_status === 'PENDING_HUMAN_REVIEW').length,
            humanVerifiedCount: list.filter((s) => s.review_status === 'EHS_HUMAN_VERIFIED').length,
            schedules: list.map((s) => ({
              id: s.id,
              attachmentId: s.attachment_id,
              pcode: s.pcode,
              regulationName: s.regulation_name,
              articleNo: s.article_no,
              articleId: s.article_id,
              scheduleNo: s.schedule_no,
              scheduleTitle: s.schedule_title,
              targetRole: s.target_role,
              category: s.category,
              metricItem: s.metric_item,
              operator: s.operator,
              valueText: s.value_text,
              unit: s.unit,
              applicableConditions: s.applicable_conditions,
              exceptionsNotes: s.exceptions_notes,
              effectiveVersion: s.effective_version,
              effectiveDate: s.effective_date,
              officialPdfUrl: s.official_pdf_url,
              sourcePage: s.source_page,
              reviewStatus: s.review_status,
            })),
          },
          200,
          corsHeaders
        );
      }

      // 4c. GET /api/reforms?year=2027&asOfDate=...&topic=...&q=...
      //     Extensible Reform Hub directly backed by D1 regulations, articles & attachments (zero duplication!)
      if (request.method === 'GET' && pathname === '/api/reforms') {
        const yearParam = Number(url.searchParams.get('year') || '2027');
        const asOfDate = resolveAsOfDate(url.searchParams.get('asOfDate'));
        const topic = (url.searchParams.get('topic') || '').trim() || undefined;
        const q = (url.searchParams.get('q') || '').trim() || undefined;

        const [reforms, allAttachments] = await Promise.all([
          repo.listReforms({ year: Number.isFinite(yearParam) ? yearParam : 2027, topic, q }),
          repo.listAttachments(),
        ]);

        const enriched = await Promise.all(
          reforms.map(async (r) => {
            const dyn = computeDynamicReformStatus(r.effective_date, r.is_phased === 1, asOfDate);
            const targetArtIds = JSON.parse(r.target_article_ids_json || '[]') as string[];
            const artList = [];
            for (const aid of targetArtIds) {
              const art = await repo.getArticleById(aid);
              if (art) {
                const citObj = {
                  articleId: art.id,
                  pcode: art.pcode,
                  regulationName: art.regulation_name || r.regulation_name,
                  chapter: art.chapter,
                  articleNo: art.article_no,
                  fullText: art.full_text,
                  officialUrl: art.official_url,
                  modifiedDate: art.modified_date ?? null,
                  effectiveDate: art.article_effective_date ?? r.effective_date,
                  articleEffectiveDate: art.article_effective_date ?? r.effective_date,
                  articleStatus:
                    art.article_effective_date && art.article_effective_date <= asOfDate
                      ? ('active' as const)
                      : normalizeArticleStatus(art.article_status, art.effective_status),
                  effectiveStatus: art.effective_status,
                  sourceType: 'NATIONAL_LAW',
                };
                const hl = buildVerifiedHighlights({
                  citations: [citObj],
                  keyRequirements: [],
                  semanticTerms: [
                    { term: '風險評估', reason: '2027 新制核心義務' },
                    { term: '通報', reason: '2027 新制通報義務' },
                    { term: '安全帶', reason: '2027 設施規則重點' },
                    { term: '三年', reason: '法定紀錄保存年限' },
                  ],
                });
                artList.push({ ...citObj, highlights: hl });
              }
            }

            const combinedNewText =
              artList.length === 1
                ? artList[0].fullText
                : r.id === 'REF-2027-HIGH-HAZARD-CHEM' && artList.length > 0
                  ? artList[0].fullText
                  : artList.map((a) => `【${a.articleNo}】\n${a.fullText}`).join('\n\n');
            const diff = computeOfficialTextDiff({
              priorVersionStatus: r.prior_version_status,
              priorText: r.prior_text,
              newText: combinedNewText,
            });

            const relatedAttachments = allAttachments
              .filter(
                (att) =>
                  att.pcode === r.pcode &&
                  (att.effective_date === r.effective_date ||
                    (att.article_id && targetArtIds.includes(att.article_id)))
              )
              .map((a) => ({
                id: a.id,
                title: a.title,
                officialUrl: a.official_url,
                effectiveDate: a.effective_date,
                parseStatus: a.parse_status,
                parseNote: a.parse_note,
              }));

            return {
              id: r.id,
              reformYear: r.reform_year,
              pcode: r.pcode,
              regulationName: r.regulation_name,
              title: r.title,
              topic: r.topic,
              targetArticles: JSON.parse(r.target_articles_json || '[]'),
              targetAttachments: JSON.parse(r.target_attachments_json || '[]'),
              modifiedDate: r.modified_date,
              effectiveDate: r.effective_date,
              isPhased: r.is_phased === 1,
              dynamicStatus: dyn.status,
              dynamicStatusLabel: dyn.label,
              daysRemaining: dyn.daysRemaining,
              scopeNote: r.scope_note,
              changeType: r.change_type,
              impactedGroups: JSON.parse(r.impacted_groups_json || '[]'),
              summary: JSON.parse(r.summary_json || '{}'),
              checklist: JSON.parse(r.checklist_json || '[]'),
              officialSources: JSON.parse(r.official_sources_json || '[]'),
              priorVersionStatus: r.prior_version_status,
              priorVersionLabel: r.prior_version_label,
              diff,
              articles: artList,
              attachments: relatedAttachments,
            };
          })
        );

        return jsonResponse(
          {
            year: Number.isFinite(yearParam) ? yearParam : 2027,
            timezone: 'Asia/Taipei',
            asOfDate,
            total: enriched.length,
            reforms: enriched,
          },
          200,
          corsHeaders
        );
      }

      // 5. GET /api/kb/articles?pcode=...&chapter=...&q=...&articleNo=...&limit=...&offset=...
      //    Supports browsing & deterministic numeric/keyword highlighting WITHOUT calling AI!
      if (request.method === 'GET' && pathname === '/api/kb/articles') {
        const pcode = (url.searchParams.get('pcode') || '').trim() || undefined;
        const chapter = (url.searchParams.get('chapter') || '').trim() || undefined;
        const q = (url.searchParams.get('q') || '').trim() || undefined;
        const articleNo = (url.searchParams.get('articleNo') || '').trim() || undefined;
        const limit = Math.min(50, Math.max(1, Number(url.searchParams.get('limit') || '20')));
        const offset = Math.max(0, Number(url.searchParams.get('offset') || '0'));

        const [browseRes, aliases] = await Promise.all([
          repo.browseArticles({ pcode, chapter, q, articleNo, limit, offset }),
          q ? repo.getAliases() : Promise.resolve([]),
        ]);

        const semanticTerms: Array<{ term: string; reason: string }> = [];
        if (q) {
          for (const tok of q.split(/\s+/).filter((t) => t.length >= 2)) {
            semanticTerms.push({ term: tok, reason: `知識庫檢索關鍵詞「${tok}」` });
          }
          for (const al of aliases) {
            if (q.includes(al.colloquial_term)) {
              semanticTerms.push({
                term: al.official_term,
                reason: `「${al.colloquial_term}」對應正式法規用語「${al.official_term}」`,
              });
            }
          }
        }

        const articles = browseRes.articles.map((a) => {
          const highlights = buildVerifiedHighlights({
            citations: [
              {
                articleId: a.id,
                pcode: a.pcode,
                regulationName: a.regulation_name || a.pcode,
                chapter: a.chapter,
                articleNo: a.article_no,
                fullText: a.full_text,
                officialUrl: a.official_url,
                modifiedDate: a.modified_date ?? null,
                effectiveDate: a.article_effective_date ?? null,
                articleEffectiveDate: a.article_effective_date ?? null,
                articleEffectiveNote: a.article_effective_note ?? '',
                articleStatus: normalizeArticleStatus(a.article_status, a.effective_status),
                effectiveStatus: a.effective_status,
                sourceType: 'NATIONAL_LAW',
              },
            ],
            keyRequirements: [],
            semanticTerms,
          });
          return {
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
            effectiveDate: a.article_effective_date ?? null,
            articleEffectiveDate: a.article_effective_date ?? null,
            articleEffectiveNote: a.article_effective_note ?? '',
            articleStatus: normalizeArticleStatus(a.article_status, a.effective_status),
            effectiveStatus: a.effective_status,
            highlights,
          };
        });

        return jsonResponse(
          {
            total: browseRes.total,
            limit,
            offset,
            articles,
          },
          200,
          corsHeaders
        );
      }

      // 6. GET /api/regulations/search?q=...&topic=...&pcode=...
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
              effectiveDate: a.article_effective_date ?? null,
              articleEffectiveDate: a.article_effective_date ?? null,
              articleEffectiveNote: a.article_effective_note ?? '',
              articleStatus: normalizeArticleStatus(a.article_status, a.effective_status),
              effectiveStatus: a.effective_status,
            })),
          },
          200,
          corsHeaders
        );
      }

      // 7. GET /api/regulations/articles/:id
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
        const highlights = buildVerifiedHighlights({
          citations: [
            {
              articleId: article.id,
              pcode: article.pcode,
              regulationName: article.regulation_name || article.pcode,
              chapter: article.chapter,
              articleNo: article.article_no,
              fullText: article.full_text,
              officialUrl: article.official_url,
              modifiedDate: article.modified_date ?? null,
              effectiveDate: article.article_effective_date ?? null,
              articleEffectiveDate: article.article_effective_date ?? null,
              articleEffectiveNote: article.article_effective_note ?? '',
              articleStatus: normalizeArticleStatus(article.article_status, article.effective_status),
              effectiveStatus: article.effective_status,
              sourceType: 'NATIONAL_LAW',
            },
          ],
          keyRequirements: [],
          semanticTerms: [],
        });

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
              effectiveDate: article.article_effective_date ?? null,
              articleEffectiveDate: article.article_effective_date ?? null,
              articleEffectiveNote: article.article_effective_note ?? '',
              articleStatus: normalizeArticleStatus(article.article_status, article.effective_status),
              effectiveStatus: article.effective_status,
            },
            highlights,
            relatedRequirements,
          },
          200,
          corsHeaders
        );
      }

      // 8. POST /api/regulations/query (Rate-limited 4-layer RAG)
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

        let body: { query?: unknown; asOfDate?: unknown; queryMode?: unknown };
        try {
          body = (await request.json()) as { query?: unknown; asOfDate?: unknown; queryMode?: unknown };
        } catch {
          return jsonResponse({ status: 'error', answer: '請提供有效之 JSON 查詢格式。' }, 400, corsHeaders);
        }

        const queryStr = typeof body.query === 'string' ? body.query : '';
        const asOfDate = typeof body.asOfDate === 'string' ? body.asOfDate : undefined;
        const queryMode =
          body.queryMode === 'upcoming' ||
          body.queryMode === 'compare' ||
          body.queryMode === 'current' ||
          body.queryMode === 'as_of_date'
            ? body.queryMode
            : undefined;
        const result = await executeRegulationQuery(queryStr, repo, env, fetch, {
          asOfDate,
          queryMode,
        });
        return jsonResponse(result, result.status === 'error' ? 400 : 200, corsHeaders);
      }

      // =====================================================================
      // AUTHENTICATION, RBAC & ACCOUNT MANAGEMENT ENDPOINTS
      // =====================================================================

      // GET /api/regions (Public region list for Login screen; preserves Flutter compatibility)
      if (request.method === 'GET' && pathname === '/api/regions') {
        const authRepo = new D1AuthRepository(env.DB);
        const regions = await authRepo.listRegions();
        return jsonResponse({ regions }, 200, corsHeaders);
      }

      // POST /api/auth/login
      if (request.method === 'POST' && pathname === '/api/auth/login') {
        const clientIp =
          request.headers.get('CF-Connecting-IP') ||
          request.headers.get('X-Forwarded-For') ||
          'local-client';
        const rate = checkRateLimit(`login:${clientIp}`, 25, 60);
        if (!rate.allowed) {
          return jsonResponse(
            { ok: false, error: `登入嘗試次數過多，請於 ${rate.retryAfterSec} 秒後再試。` },
            429,
            corsHeaders
          );
        }

        let body: { username?: unknown; password?: unknown; regionId?: unknown };
        try {
          body = (await request.json()) as typeof body;
        } catch {
          return jsonResponse({ ok: false, error: '請提供有效之 JSON 登入格式。' }, 400, corsHeaders);
        }

        const authRepo = new D1AuthRepository(env.DB);
        const res = await loginUser(authRepo, {
          username: typeof body.username === 'string' ? body.username : '',
          password: typeof body.password === 'string' ? body.password : '',
          regionId: typeof body.regionId === 'string' ? body.regionId : undefined,
          userAgent: request.headers.get('User-Agent') || '',
          ipAddress: clientIp,
        });
        if (!res.ok) {
          return jsonResponse({ ok: false, error: res.error }, res.status, corsHeaders);
        }
        return jsonResponse({ ok: true, ...res.data }, 200, corsHeaders);
      }

      // POST /api/auth/complete-password-reset (Redeem admin-issued one-time reset token)
      if (request.method === 'POST' && pathname === '/api/auth/complete-password-reset') {
        const clientIp =
          request.headers.get('CF-Connecting-IP') ||
          request.headers.get('X-Forwarded-For') ||
          'local-client';
        const rate = checkRateLimit(`pwd-reset:${clientIp}`, 10, 60);
        if (!rate.allowed) {
          return jsonResponse(
            { ok: false, error: `操作過於頻繁，請於 ${rate.retryAfterSec} 秒後再試。` },
            429,
            corsHeaders
          );
        }
        let body: { resetToken?: unknown; newPassword?: unknown };
        try {
          body = (await request.json()) as typeof body;
        } catch {
          return jsonResponse({ ok: false, error: '請提供有效之 JSON 格式。' }, 400, corsHeaders);
        }
        const authRepo = new D1AuthRepository(env.DB);
        const res = await completePasswordResetWithToken(authRepo, {
          resetToken: typeof body.resetToken === 'string' ? body.resetToken : '',
          newPassword: typeof body.newPassword === 'string' ? body.newPassword : '',
          ipAddress: clientIp,
        });
        if (!res.ok) {
          return jsonResponse({ ok: false, error: res.error }, res.status, corsHeaders);
        }
        return jsonResponse({ ok: true, ...res.data }, 200, corsHeaders);
      }

      // POST /api/auth/logout
      if (request.method === 'POST' && pathname === '/api/auth/logout') {
        const authRepo = new D1AuthRepository(env.DB);
        const token = extractBearerToken(request);
        const clientIp =
          request.headers.get('CF-Connecting-IP') ||
          request.headers.get('X-Forwarded-For') ||
          'local-client';
        await logoutSessionToken(authRepo, token, clientIp);
        return jsonResponse({ ok: true, loggedOut: true }, 200, corsHeaders);
      }

      // GET /api/auth/me
      if (request.method === 'GET' && pathname === '/api/auth/me') {
        const authRepo = new D1AuthRepository(env.DB);
        const authRes = await authenticateSessionToken(authRepo, extractBearerToken(request));
        if (!authRes.ok) {
          return jsonResponse({ ok: false, error: authRes.error }, authRes.status, corsHeaders);
        }
        return jsonResponse(
          {
            ok: true,
            user: authRes.data.user,
            authorizedRegions: authRes.data.authorizedRegions,
            activeRegion: authRes.data.activeRegion,
            permissions: authRes.data.permissions,
            expiresAt: authRes.data.session.expiresAt,
          },
          200,
          corsHeaders
        );
      }

      // POST /api/auth/switch-region (Server-verified region switch for multi-region formal accounts)
      if (request.method === 'POST' && pathname === '/api/auth/switch-region') {
        const authRepo = new D1AuthRepository(env.DB);
        const authRes = await authenticateSessionToken(authRepo, extractBearerToken(request));
        if (!authRes.ok) {
          return jsonResponse({ ok: false, error: authRes.error }, authRes.status, corsHeaders);
        }
        let body: { regionId?: unknown };
        try {
          body = (await request.json()) as typeof body;
        } catch {
          return jsonResponse({ ok: false, error: '無效的 JSON 格式。' }, 400, corsHeaders);
        }
        const swRes = await switchSessionRegion(
          authRepo,
          authRes.data,
          typeof body.regionId === 'string' ? body.regionId : ''
        );
        if (!swRes.ok) {
          return jsonResponse({ ok: false, error: swRes.error }, swRes.status, corsHeaders);
        }
        return jsonResponse({ ok: true, ...swRes.data }, 200, corsHeaders);
      }

      // POST /api/auth/change-password
      if (request.method === 'POST' && pathname === '/api/auth/change-password') {
        const authRepo = new D1AuthRepository(env.DB);
        const authRes = await authenticateSessionToken(authRepo, extractBearerToken(request));
        if (!authRes.ok) {
          return jsonResponse({ ok: false, error: authRes.error }, authRes.status, corsHeaders);
        }
        let body: { currentPassword?: unknown; newPassword?: unknown };
        try {
          body = (await request.json()) as typeof body;
        } catch {
          return jsonResponse({ ok: false, error: '無效的 JSON 格式。' }, 400, corsHeaders);
        }
        const res = await changeOwnPassword(authRepo, authRes.data, {
          currentPassword: typeof body.currentPassword === 'string' ? body.currentPassword : '',
          newPassword: typeof body.newPassword === 'string' ? body.newPassword : '',
          ipAddress:
            request.headers.get('CF-Connecting-IP') ||
            request.headers.get('X-Forwarded-For') ||
            'local-client',
        });
        if (!res.ok) {
          return jsonResponse({ ok: false, error: res.error }, res.status, corsHeaders);
        }
        return jsonResponse({ ok: true, ...res.data }, 200, corsHeaders);
      }

      // IAM RBAC MATRIX, PROJECTS, LOGIN LOGS & AUDIT LOGS ENDPOINTS (Day 8 P0 & P1)
      if (
        pathname === '/api/iam/rbac-matrix' ||
        pathname === '/api/iam/projects' ||
        pathname === '/api/audit-logs' ||
        pathname === '/api/iam/audit-logs' ||
        pathname === '/api/audit-logs/export' ||
        pathname === '/api/login-logs' ||
        pathname === '/api/iam/login-logs'
      ) {
        const authRepo = new D1AuthRepository(env.DB);
        const authRes = await authenticateSessionToken(authRepo, extractBearerToken(request));
        if (!authRes.ok) {
          return jsonResponse({ ok: false, error: authRes.error }, authRes.status, corsHeaders);
        }
        const clientIp =
          request.headers.get('CF-Connecting-IP') ||
          request.headers.get('X-Forwarded-For') ||
          'local-client';

        if (request.method === 'GET' && pathname === '/api/iam/rbac-matrix') {
          const res = await getRbacMatrixForAdmin(authRepo, authRes.data);
          if (!res.ok) {
            return jsonResponse({ ok: false, error: res.error }, res.status, corsHeaders);
          }
          return jsonResponse({ ok: true, ...res.data }, 200, corsHeaders);
        }

        if (request.method === 'GET' && pathname === '/api/iam/projects') {
          const regionParam = (url.searchParams.get('regionId') || '').trim().toUpperCase() || undefined;
          const allProjects = await authRepo.listProjects(regionParam);
          const isSuper =
            authRes.data.user.roleCode === 'SUPER_ADMIN' && !authRes.data.user.isDemo;
          const allowedSet = new Set(authRes.data.user.assignedRegionIds);
          const projects = isSuper
            ? allProjects
            : allProjects.filter((p) => allowedSet.has(p.regionId));
          return jsonResponse({ ok: true, projects }, 200, corsHeaders);
        }

        if (
          request.method === 'GET' &&
          (pathname === '/api/audit-logs' || pathname === '/api/iam/audit-logs')
        ) {
          const res = await listAuditLogsForAdmin(authRepo, authRes.data, {
            regionId: (url.searchParams.get('regionId') || '').trim() || undefined,
            action: (url.searchParams.get('action') || '').trim() || undefined,
            result: (url.searchParams.get('result') || '').trim() || undefined,
            q: (url.searchParams.get('q') || '').trim() || undefined,
            limit: Number(url.searchParams.get('limit') || '100') || 100,
          });
          if (!res.ok) {
            return jsonResponse({ ok: false, error: res.error }, res.status, corsHeaders);
          }
          return jsonResponse({ ok: true, ...res.data }, 200, corsHeaders);
        }

        if (request.method === 'POST' && pathname === '/api/audit-logs/export') {
          if (!hasPermission(authRes.data, 'REPORT_EXPORT') || authRes.data.user.isDemo) {
            await recordSecurityAuditEvent(authRepo, {
              actorUserId: authRes.data.user.id,
              actorUsername: authRes.data.user.username,
              actorRole: authRes.data.user.roleCode,
              regionId: authRes.data.activeRegion.id,
              module: 'REPORT',
              action: 'UNAUTHORIZED_ACCESS',
              targetType: 'REPORT_EXPORT',
              targetId: null,
              result: 'DENIED',
              ipAddress: clientIp,
              detail: '無匯出報表權限之帳號嘗試匯出報表遭拒',
            });
            return jsonResponse(
              { ok: false, error: '權限不足：此帳號無報表匯出權限。' },
              403,
              corsHeaders
            );
          }
          let body: { reportType?: unknown; regionId?: unknown } = {};
          try {
            body = (await request.json()) as typeof body;
          } catch {
            // optional body
          }
          await recordSecurityAuditEvent(authRepo, {
            actorUserId: authRes.data.user.id,
            actorUsername: authRes.data.user.username,
            actorRole: authRes.data.user.roleCode,
            regionId: authRes.data.activeRegion.id,
            module: 'REPORT',
            action: 'REPORT_EXPORTED',
            targetType: 'REPORT',
            targetId: String(body.reportType || 'AUDIT_REPORT').slice(0, 60),
            result: 'SUCCESS',
            ipAddress: clientIp,
            detail: `匯出授權區域（${authRes.data.activeRegion.name}）報表：${String(body.reportType || 'AUDIT_REPORT').slice(0, 60)}`,
          });
          return jsonResponse({ ok: true, recorded: true }, 200, corsHeaders);
        }

        if (
          request.method === 'GET' &&
          (pathname === '/api/login-logs' || pathname === '/api/iam/login-logs')
        ) {
          const res = await listLoginLogsForAdmin(authRepo, authRes.data, {
            userId: (url.searchParams.get('userId') || '').trim() || undefined,
            username: (url.searchParams.get('username') || '').trim() || undefined,
            result: (url.searchParams.get('result') || '').trim() || undefined,
            regionId: (url.searchParams.get('regionId') || '').trim() || undefined,
            limit: Number(url.searchParams.get('limit') || '80') || 80,
          });
          if (!res.ok) {
            return jsonResponse({ ok: false, error: res.error }, res.status, corsHeaders);
          }
          return jsonResponse({ ok: true, ...res.data }, 200, corsHeaders);
        }
      }

      // USER MANAGEMENT ENDPOINTS (/api/users, /api/users/:id, /api/users/:id/reset-password)
      if (pathname === '/api/users' || pathname.startsWith('/api/users/')) {
        const authRepo = new D1AuthRepository(env.DB);
        const authRes = await authenticateSessionToken(authRepo, extractBearerToken(request));
        if (!authRes.ok) {
          return jsonResponse({ ok: false, error: authRes.error }, authRes.status, corsHeaders);
        }

        const clientIp =
          request.headers.get('CF-Connecting-IP') ||
          request.headers.get('X-Forwarded-For') ||
          'local-client';

        // GET /api/users
        if (request.method === 'GET' && pathname === '/api/users') {
          const res = await listUsersForAdmin(
            authRepo,
            authRes.data,
            {
              regionId: (url.searchParams.get('regionId') || '').trim() || undefined,
              roleCode: (url.searchParams.get('roleCode') || '').trim() || undefined,
              status: (url.searchParams.get('status') || '').trim() || undefined,
              q: (url.searchParams.get('q') || '').trim() || undefined,
            },
            clientIp
          );
          if (!res.ok) {
            return jsonResponse({ ok: false, error: res.error }, res.status, corsHeaders);
          }
          return jsonResponse({ ok: true, ...res.data }, 200, corsHeaders);
        }

        // POST /api/users
        if (request.method === 'POST' && pathname === '/api/users') {
          let body: Record<string, unknown>;
          try {
            body = (await request.json()) as Record<string, unknown>;
          } catch {
            return jsonResponse({ ok: false, error: '無效的 JSON 格式。' }, 400, corsHeaders);
          }
          const res = await createUserByAdmin(
            authRepo,
            authRes.data,
            {
              username: typeof body.username === 'string' ? body.username : '',
              password: typeof body.password === 'string' ? body.password : '',
              displayName: typeof body.displayName === 'string' ? body.displayName : '',
              companyName: typeof body.companyName === 'string' ? body.companyName : '',
              contractorId: typeof body.contractorId === 'string' ? body.contractorId : null,
              roleCode: String(body.roleCode || '') as SystemRoleCode,
              primaryRegionId: String(body.primaryRegionId || '') as RegionCode,
              assignedRegionIds: Array.isArray(body.assignedRegionIds)
                ? (body.assignedRegionIds.map(String) as RegionCode[])
                : undefined,
              assignedProjectIds: Array.isArray(body.assignedProjectIds)
                ? body.assignedProjectIds.map(String)
                : undefined,
              primarySiteId:
                typeof body.primarySiteId === 'string' ? body.primarySiteId : undefined,
              primarySiteName:
                typeof body.primarySiteName === 'string' ? body.primarySiteName : undefined,
            },
            clientIp
          );
          if (!res.ok) {
            return jsonResponse({ ok: false, error: res.error }, res.status, corsHeaders);
          }
          return jsonResponse({ ok: true, ...res.data }, 201, corsHeaders);
        }

        // GET /api/users/:id/login-logs
        const userLoginLogsMatch = pathname.match(/^\/api\/users\/([^/]+)\/login-logs$/);
        if (request.method === 'GET' && userLoginLogsMatch) {
          const targetId = decodeURIComponent(userLoginLogsMatch[1]);
          const res = await listLoginLogsForAdmin(authRepo, authRes.data, {
            userId: targetId,
            limit: Number(url.searchParams.get('limit') || '50') || 50,
          });
          if (!res.ok) {
            return jsonResponse({ ok: false, error: res.error }, res.status, corsHeaders);
          }
          return jsonResponse({ ok: true, ...res.data }, 200, corsHeaders);
        }

        // POST /api/users/:id/reset-password
        const resetMatch = pathname.match(/^\/api\/users\/([^/]+)\/reset-password$/);
        if (request.method === 'POST' && resetMatch) {
          const targetId = decodeURIComponent(resetMatch[1]);
          let body: { newPassword?: unknown; mode?: unknown } = {};
          try {
            body = (await request.json()) as typeof body;
          } catch {
            // Allow empty JSON body -> defaults to secure ONE_TIME_TOKEN mode
          }
          const rawNewPassword =
            body.mode === 'ONE_TIME_TOKEN'
              ? undefined
              : typeof body.newPassword === 'string' && body.newPassword.trim()
                ? body.newPassword
                : undefined;
          const res = await resetPasswordByAdmin(
            authRepo,
            authRes.data,
            targetId,
            rawNewPassword,
            clientIp
          );
          if (!res.ok) {
            return jsonResponse({ ok: false, error: res.error }, res.status, corsHeaders);
          }
          return jsonResponse({ ok: true, ...res.data }, 200, corsHeaders);
        }

        // PATCH /api/users/:id
        const patchMatch = pathname.match(/^\/api\/users\/([^/]+)$/);
        if (request.method === 'PATCH' && patchMatch) {
          const targetId = decodeURIComponent(patchMatch[1]);
          let body: Record<string, unknown>;
          try {
            body = (await request.json()) as Record<string, unknown>;
          } catch {
            return jsonResponse({ ok: false, error: '無效的 JSON 格式。' }, 400, corsHeaders);
          }
          const res = await updateUserByAdmin(
            authRepo,
            authRes.data,
            targetId,
            {
              displayName: typeof body.displayName === 'string' ? body.displayName : undefined,
              companyName: typeof body.companyName === 'string' ? body.companyName : undefined,
              contractorId:
                body.contractorId === null
                  ? null
                  : typeof body.contractorId === 'string'
                    ? body.contractorId
                    : undefined,
              roleCode: typeof body.roleCode === 'string' ? (body.roleCode as SystemRoleCode) : undefined,
              primaryRegionId:
                typeof body.primaryRegionId === 'string'
                  ? (body.primaryRegionId as RegionCode)
                  : undefined,
              assignedRegionIds: Array.isArray(body.assignedRegionIds)
                ? (body.assignedRegionIds.map(String) as RegionCode[])
                : undefined,
              assignedProjectIds: Array.isArray(body.assignedProjectIds)
                ? body.assignedProjectIds.map(String)
                : undefined,
              primarySiteId:
                typeof body.primarySiteId === 'string' ? body.primarySiteId : undefined,
              primarySiteName:
                typeof body.primarySiteName === 'string' ? body.primarySiteName : undefined,
              status:
                body.status === 'ACTIVE' || body.status === 'DISABLED' ? body.status : undefined,
            },
            clientIp
          );
          if (!res.ok) {
            return jsonResponse({ ok: false, error: res.error }, res.status, corsHeaders);
          }
          return jsonResponse({ ok: true, ...res.data }, 200, corsHeaders);
        }
      }

      // =====================================================================
      // ESG CONSTRUCTION SAFETY PERFORMANCE ENDPOINTS (Read-only + Server RBAC)
      // =====================================================================
      if (pathname.startsWith('/api/esg/')) {
        if (request.method !== 'GET') {
          return jsonResponse(
            {
              ok: false,
              error: 'ESG 工安績效資料採唯讀彙總呈現，示範帳號或匿名使用者不可修改正式統計資料。',
            },
            403,
            corsHeaders
          );
        }

        const rawBearer = extractBearerToken(request);
        let authCtx = null;
        if (rawBearer) {
          const authRepo = new D1AuthRepository(env.DB);
          const authRes = await authenticateSessionToken(authRepo, rawBearer);
          if (!authRes.ok) {
            return jsonResponse({ ok: false, error: authRes.error }, authRes.status, corsHeaders);
          }
          authCtx = authRes.data;
        }

        const esgRepo = new D1EsgRepository(env.DB);
        const yearParam = Number(url.searchParams.get('year') || '2026');
        const periodParam = (url.searchParams.get('period') || 'YTD').trim();
        const regionParam = (url.searchParams.get('regionId') || '').trim() || undefined;
        const siteParam = (url.searchParams.get('siteId') || '').trim() || undefined;
        const contractorParam = (url.searchParams.get('contractorId') || '').trim() || undefined;

        if (pathname === '/api/esg/overview') {
          const result = await buildEsgOverview(esgRepo, {
            authCtx,
            year: yearParam,
            period: periodParam,
            regionId: regionParam,
            siteId: siteParam,
            contractorId: contractorParam,
          });
          if (!result.ok) {
            return jsonResponse({ ok: false, error: result.error }, result.status, corsHeaders);
          }
          return jsonResponse({ ok: true, ...result.data }, 200, corsHeaders);
        }

        const metricMatch = pathname.match(/^\/api\/esg\/metrics\/([A-Z0-9_]+)$/);
        if (metricMatch) {
          const metricCode = metricMatch[1];
          const result = await buildEsgOverview(esgRepo, {
            authCtx,
            year: yearParam,
            period: periodParam,
            regionId: regionParam,
            siteId: siteParam,
            contractorId: contractorParam,
          });
          if (!result.ok) {
            return jsonResponse({ ok: false, error: result.error }, result.status, corsHeaders);
          }
          const kpi = result.data.kpis.find((k) => k.code === metricCode);
          if (!kpi) {
            return jsonResponse({ ok: false, error: '找不到指定之 ESG 績效指標代碼。' }, 404, corsHeaders);
          }
          return jsonResponse(
            {
              ok: true,
              kpi,
              year: result.data.year,
              period: result.data.period,
              periodLabel: result.data.periodLabel,
              totals: result.data.totals,
              monthlyTrends: result.data.monthlyTrends,
              regionComparison: result.data.regionComparison,
              targets: result.data.targets,
              disclaimer: result.data.disclaimer,
              warningThresholdDisclaimer: result.data.warningThresholdDisclaimer,
              sourceReference: result.data.sourceReference,
              lastUpdatedAt: result.data.lastUpdatedAt,
            },
            200,
            corsHeaders
          );
        }
      }

      // 9b. Day 7.5 Risk Matrix Assessment & Case Records (Read-only D1 Demo API; server-enforced region & contractor isolation when authenticated!)
      if (pathname.startsWith('/api/risk/')) {
        if (request.method !== 'GET') {
          return jsonResponse(
            {
              ok: false,
              error: '正式 D1 風險評估資料庫僅供公開唯讀查閱（Demo 資料）；禁止匿名寫入。前端新增、編輯與複評操作將安全隔離於瀏覽器本機 Demo 沙盒。',
            },
            403,
            corsHeaders
          );
        }

        const riskRepo = new D1RiskAssessmentRepository(env.DB);
        const rawBearer = extractBearerToken(request);
        let scopedRegionId: string | undefined = (url.searchParams.get('regionId') || '').trim().toUpperCase() || undefined;
        let scopedContractorId: string | undefined = (url.searchParams.get('contractorId') || '').trim() || undefined;

        // When authenticated, server strictly enforces user's authorized region & contractor scope!
        if (rawBearer) {
          const authRepo = new D1AuthRepository(env.DB);
          const authRes = await authenticateSessionToken(authRepo, rawBearer);
          if (!authRes.ok) {
            return jsonResponse({ ok: false, error: authRes.error }, authRes.status, corsHeaders);
          }
          if (authRes.data.user.roleCode === 'GENERAL_USER') {
            return jsonResponse(
              { ok: false, error: '存取遭拒：一般人員角色僅可使用 AI 法規快查與個人進場資訊。' },
              403,
              corsHeaders
            );
          }
          const scopeCheck = enforceBusinessDataScope(
            authRes.data,
            scopedRegionId,
            scopedContractorId
          );
          if (!scopeCheck.ok) {
            return jsonResponse({ ok: false, error: scopeCheck.error }, scopeCheck.status, corsHeaders);
          }
          scopedRegionId = scopeCheck.effectiveRegionId;
          scopedContractorId = scopeCheck.effectiveContractorId;
        } else {
          // Preserve legacy unauthenticated compatibility (e.g. Flutter APP default Demo view -> NORTH)
          scopedRegionId = scopedRegionId || 'NORTH';
        }

        if (pathname === '/api/risk/overview') {
          const [config, cases, allHazards, allControls, allAssessments] = await Promise.all([
            riskRepo.getDefaultMatrixConfig(),
            riskRepo.listCases({ regionId: scopedRegionId, contractorId: scopedContractorId }),
            riskRepo.listHazards(),
            riskRepo.listControls(),
            riskRepo.listAssessments(),
          ]);
          const caseIdSet = new Set(cases.map((c) => c.id));
          const hazards = allHazards.filter((h) => caseIdSet.has(h.case_id));
          const controls = allControls.filter((ctl) => caseIdSet.has(ctl.case_id));
          const assessments = allAssessments.filter((a) => caseIdSet.has(a.case_id));

          return jsonResponse(
            {
              isDemoData: true,
              readOnlyD1: true,
              regionId: scopedRegionId,
              disclaimer:
                '本風險評估模組採用可調整之 5×5 示範評估方法（RM-DEMO-v1.0），非國家法規強制標準；目前預載資料皆為虛構 Demo／模擬資料，公開網站對 D1 僅供唯讀查閱。',
              matrixConfig: config
                ? {
                    id: config.id,
                    version: config.version,
                    name: config.name,
                    description: config.description,
                    isDemoMethod: config.is_demo_method === 1,
                    thresholds: JSON.parse(config.thresholds_json),
                    likelihoodScale: JSON.parse(config.likelihood_scale_json),
                    severityScale: JSON.parse(config.severity_scale_json),
                  }
                : null,
              cases,
              hazards,
              controls,
              assessments,
            },
            200,
            corsHeaders
          );
        }

        if (pathname === '/api/risk/cases') {
          const zoneId = (url.searchParams.get('zoneId') || '').trim() || undefined;
          const status = (url.searchParams.get('status') || '').trim() || undefined;
          const q = (url.searchParams.get('q') || '').trim() || undefined;
          const cases = await riskRepo.listCases({
            regionId: scopedRegionId,
            zoneId,
            contractorId: scopedContractorId,
            status,
            q,
          });
          return jsonResponse(
            { isDemoData: true, regionId: scopedRegionId, total: cases.length, cases },
            200,
            corsHeaders
          );
        }

        const caseMatch = pathname.match(/^\/api\/risk\/cases\/([A-Za-z0-9-]+)$/);
        if (caseMatch) {
          const c = await riskRepo.getCaseById(caseMatch[1]);
          if (!c) {
            return jsonResponse({ error: '查無此風險評估案件' }, 404, corsHeaders);
          }
          if (scopedRegionId && (c.region_id || 'NORTH') !== scopedRegionId) {
            return jsonResponse({ ok: false, error: '存取遭拒：您無權檢視跨區域之風險案件。' }, 403, corsHeaders);
          }
          if (scopedContractorId && c.contractor_id !== scopedContractorId) {
            return jsonResponse({ ok: false, error: '存取遭拒：承攬商僅可檢視所屬公司風險案件。' }, 403, corsHeaders);
          }
          const [hazards, controls, assessments] = await Promise.all([
            riskRepo.listHazards(c.id),
            riskRepo.listControls(c.id),
            riskRepo.listAssessments(c.id),
          ]);
          return jsonResponse(
            { isDemoData: true, case: c, hazards, controls, assessments },
            200,
            corsHeaders
          );
        }

        if (pathname === '/api/risk/assessments') {
          const caseId = (url.searchParams.get('caseId') || '').trim() || undefined;
          const [cases, allAssessments] = await Promise.all([
            riskRepo.listCases({ regionId: scopedRegionId, contractorId: scopedContractorId }),
            riskRepo.listAssessments(caseId),
          ]);
          const caseIdSet = new Set(cases.map((c) => c.id));
          const assessments = allAssessments.filter((a) => caseIdSet.has(a.case_id));
          return jsonResponse(
            { isDemoData: true, regionId: scopedRegionId, total: assessments.length, assessments },
            200,
            corsHeaders
          );
        }
      }

      // 9c. Day 9 AI OSH QA Evaluation & Quality Monitoring Endpoints
      //     Read endpoints are public; batch LLM execution strictly requires verifyAdminAuth!
      if (pathname.startsWith('/api/eval/')) {
        const evalRepo = new D1AiEvalRepository(env.DB);

        if (request.method === 'GET' && pathname === '/api/eval/overview') {
          const [allCases, allRuns] = await Promise.all([
            evalRepo.listCases(),
            evalRepo.listRuns(true),
          ]);
          const realRuns = allRuns.filter((r) => !r.isSimulated);
          const simulatedRuns = allRuns.filter((r) => r.isSimulated);
          const latestRealRun = realRuns[0] ?? null;
          const latestSimulatedRun = simulatedRuns[0] ?? null;

          const [latestRealResults, latestSimulatedResults] = await Promise.all([
            latestRealRun ? evalRepo.listResultsByRun(latestRealRun.id) : Promise.resolve([]),
            latestSimulatedRun ? evalRepo.listResultsByRun(latestSimulatedRun.id) : Promise.resolve([]),
          ]);

          const catMap = new Map<string, { category: string; totalCases: number; quickCases: number }>();
          const reviewCounts: Record<string, number> = {
            MOJ_OFFICIAL_VERIFIED: 0,
            PENDING_HUMAN_REVIEW: 0,
            EHS_HUMAN_VERIFIED: 0,
          };
          for (const c of allCases) {
            const cur = catMap.get(c.category) ?? { category: c.category, totalCases: 0, quickCases: 0 };
            cur.totalCases += 1;
            if (c.isQuickRegression) cur.quickCases += 1;
            catMap.set(c.category, cur);
            reviewCounts[c.reviewStatus] = (reviewCounts[c.reviewStatus] ?? 0) + 1;
          }

          return jsonResponse(
            {
              adminAuthConfigured: Boolean(env.ADMIN_API_TOKEN?.trim()),
              llmConfigured: Boolean(env.LLM_API_KEY?.trim()),
              llmModel: env.LLM_MODEL || 'gpt-4o-mini',
              bankSummary: {
                bankVersion: allCases[0]?.bankVersion || 'EVAL-BANK-2026.12-v1.0',
                totalCases: allCases.length,
                quickRegressionCases: allCases.filter((c) => c.isQuickRegression).length,
                categories: Array.from(catMap.values()),
                reviewStatusCounts: reviewCounts,
              },
              costEstimates: {
                model: env.LLM_MODEL || 'gpt-4o-mini',
                quickRegression15Usd: 0.008,
                fullBank60Usd: 0.032,
                note: '依 OpenAI gpt-4o-mini 公開牌價（輸入 $0.15 / 1M tokens、輸出 $0.60 / 1M tokens）估算；公開訪客不可觸發付費批次評測。',
              },
              realRuns,
              simulatedRuns,
              latestRealRun,
              latestRealCategoryStats: buildCategoryStats(latestRealResults),
              latestSimulatedRun,
              latestSimulatedCategoryStats: buildCategoryStats(latestSimulatedResults),
            },
            200,
            corsHeaders
          );
        }

        if (request.method === 'GET' && pathname === '/api/eval/cases') {
          const category = (url.searchParams.get('category') || '').trim() || undefined;
          const difficulty = (url.searchParams.get('difficulty') || '').trim() || undefined;
          const quickOnly = url.searchParams.get('quickOnly') === 'true';
          const cases = await evalRepo.listCases({ category, difficulty, quickOnly });
          return jsonResponse({ total: cases.length, cases }, 200, corsHeaders);
        }

        if (request.method === 'GET' && pathname === '/api/eval/runs') {
          const includeSimulated = url.searchParams.get('includeSimulated') !== 'false';
          const runs = await evalRepo.listRuns(includeSimulated);
          return jsonResponse({ total: runs.length, runs }, 200, corsHeaders);
        }

        const runMatch = pathname.match(/^\/api\/eval\/runs\/([A-Za-z0-9._-]+)$/);
        if (request.method === 'GET' && runMatch && runMatch[1] !== 'execute') {
          const runId = decodeURIComponent(runMatch[1]);
          const run = await evalRepo.getRunById(runId);
          if (!run) {
            return jsonResponse({ error: '查無此評測執行紀錄' }, 404, corsHeaders);
          }
          const [results, allCases] = await Promise.all([
            evalRepo.listResultsByRun(run.id),
            evalRepo.listCases(),
          ]);
          const caseMap = new Map(allCases.map((c) => [c.id, c]));
          const enrichedResults = results.map((r) => {
            const c = caseMap.get(r.caseId);
            return {
              ...r,
              officialAnswer: c?.officialAnswer ?? '',
              officialSourceUrl: c?.officialSourceUrl ?? '',
              requiredCitations: c?.requiredCitations ?? [],
              requiredNumbers: c?.requiredNumbers ?? [],
              requiredConditions: c?.requiredConditions ?? [],
              requiredExceptions: c?.requiredExceptions ?? [],
              difficulty: c?.difficulty ?? 'MEDIUM',
              questionType: c?.questionType ?? '',
              caseReviewStatus: c?.reviewStatus ?? 'MOJ_OFFICIAL_VERIFIED',
              queryMode: c?.queryMode ?? 'current',
            };
          });
          return jsonResponse(
            {
              run,
              categoryStats: buildCategoryStats(results),
              results: enrichedResults,
            },
            200,
            corsHeaders
          );
        }

        if (request.method === 'POST' && pathname === '/api/eval/runs/execute') {
          const auth = verifyAdminAuth(request, env.ADMIN_API_TOKEN);
          if (!auth.ok) {
            return jsonResponse(
              {
                ok: false,
                error: `${auth.error}（禁止公開匿名使用者觸發批次付費 LLM 評測）`,
              },
              auth.status,
              corsHeaders
            );
          }

          let body: {
            scope?: 'SINGLE' | 'CATEGORY' | 'QUICK_REGRESSION' | 'FULL_BANK';
            caseId?: string;
            category?: string;
            runLabel?: string;
            batchOffset?: number;
            batchLimit?: number;
          };
          try {
            body = (await request.json()) as typeof body;
          } catch {
            return jsonResponse({ ok: false, error: '請提供有效之 JSON 參數' }, 400, corsHeaders);
          }

          const scope = body.scope || 'QUICK_REGRESSION';
          let targetCases = await evalRepo.listCases({
            caseId: scope === 'SINGLE' ? body.caseId : undefined,
            category: scope === 'CATEGORY' ? body.category : undefined,
            quickOnly: scope === 'QUICK_REGRESSION',
          });

          if (targetCases.length === 0) {
            return jsonResponse({ ok: false, error: '找不到符合條件之測試題目' }, 404, corsHeaders);
          }

          // Respect Cloudflare Worker subrequest/time bounds on FULL_BANK by allowing optional slice (max 20 per call)
          const maxBatch = Math.min(20, Math.max(1, Number(body.batchLimit || 15)));
          const offset = Math.max(0, Number(body.batchOffset || 0));
          if (scope === 'FULL_BANK' && targetCases.length > maxBatch) {
            targetCases = targetCases.slice(offset, offset + maxBatch);
          }

          const artRows = await env.DB.prepare('SELECT id FROM regulation_articles').all<{ id: string }>();
          const validArticleIds = new Set((artRows.results ?? []).map((a) => a.id));
          const tsTag = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
          const runId = `RUN-REAL-${scope}-${tsTag}`;
          const runLabel =
            body.runLabel?.trim() ||
            `管理員實測（${scope} · ${targetCases.length} 題 · ${auth.adminIdentity}）`;

          const { run, results } = await executeEvalBatch({
            runId,
            runLabel,
            scope,
            cases: targetCases,
            store: repo,
            env,
            validArticleIds,
            concurrency: 2,
            maxRetries: 1,
            notes: `由 ${auth.adminIdentity} 透過 /api/eval/runs/execute 觸發之真實評測。`,
          });

          await evalRepo.saveRunAndResults(run, results);
          return jsonResponse({ ok: true, run, results }, 201, corsHeaders);
        }
      }

      // 9. POST /api/regulations/feedback (4-category anonymous feedback)
      if (request.method === 'POST' && pathname === '/api/regulations/feedback') {
        let body: { queryLogId?: unknown; feedback?: unknown; note?: unknown };
        try {
          body = (await request.json()) as { queryLogId?: unknown; feedback?: unknown; note?: unknown };
        } catch {
          return jsonResponse({ ok: false, error: '無效的 JSON 內容' }, 400, corsHeaders);
        }
        const logId = typeof body.queryLogId === 'string' ? body.queryLogId : '';
        const feedback =
          typeof body.feedback === 'string' && VALID_FEEDBACK.has(body.feedback as QueryFeedbackType)
            ? (body.feedback as QueryFeedbackType)
            : null;
        const note = typeof body.note === 'string' ? body.note.trim().slice(0, 300) : '';
        if (!logId || !feedback) {
          return jsonResponse(
            { ok: false, error: '缺少有效之 queryLogId 或 feedback 欄位（HELPFUL | NOT_HELPFUL | SUSPECTED_ERROR | MISSING_CONDITION）' },
            400,
            corsHeaders
          );
        }
        const updated = await repo.updateQueryFeedback(logId, feedback, note);
        return jsonResponse({ ok: updated }, updated ? 200 : 404, corsHeaders);
      }

      // =====================================================================
      // ADMIN-AUTHENTICATED GOVERNANCE ENDPOINTS
      // Strictly verified via Cloudflare Secret `ADMIN_API_TOKEN` (NEVER frontend role!)
      // =====================================================================
      if (pathname.startsWith('/api/admin/')) {
        const auth = verifyAdminAuth(request, env.ADMIN_API_TOKEN);
        if (!auth.ok) {
          return jsonResponse({ ok: false, error: auth.error }, auth.status, corsHeaders);
        }

        // 10. GET /api/admin/auth/verify
        if (request.method === 'GET' && pathname === '/api/admin/auth/verify') {
          return jsonResponse(
            { ok: true, adminIdentity: auth.adminIdentity, verifiedAt: new Date().toISOString() },
            200,
            corsHeaders
          );
        }

        // 11. GET /api/admin/requirements?status=...&pcode=...
        if (request.method === 'GET' && pathname === '/api/admin/requirements') {
          const status = (url.searchParams.get('status') || 'all').trim();
          const pcode = (url.searchParams.get('pcode') || '').trim() || undefined;
          const rows = await repo.listRequirementsForAdmin({ status, pcode });
          return jsonResponse(
            {
              total: rows.length,
              requirements: rows.map((r) => ({
                id: r.id,
                regulationId: r.regulation_id,
                pcode: r.pcode,
                regulationName: r.regulation_name || r.pcode,
                regulationVersion: r.regulation_version || '',
                articleId: r.article_id,
                articleNo: r.article_no,
                paragraphRef: r.paragraph_ref,
                topic: r.topic,
                workType: r.work_type,
                equipmentType: r.equipment_type,
                requirementItem: r.requirement_item,
                operator: r.operator,
                numericValue: r.numeric_value,
                numericValueMax: r.numeric_value_max,
                unit: r.unit,
                applicableConditions: r.applicable_conditions,
                exceptions: r.exceptions,
                verbatimExcerpt: r.verbatim_excerpt,
                articleFullText: r.article_full_text || '',
                reviewStatus: normalizeReviewStatus(r.review_status),
                verificationTier: deriveVerificationTier(r),
                verificationTierLabel: VERIFICATION_TIER_LABELS[deriveVerificationTier(r)] || '官方法規原文比對通過',
                extractedBy: r.extracted_by || 'HUMAN_CURATED',
                verifiedBy: r.verified_by,
                verifiedAt: r.verified_at,
                reviewNote: r.review_note || '',
                officialUrl: r.official_url || '',
                effectiveStatus: r.effective_status || 'EFFECTIVE',
              })),
            },
            200,
            corsHeaders
          );
        }

        // 12. PATCH /api/admin/requirements/:id
        if (request.method === 'PATCH' && pathname.startsWith('/api/admin/requirements/')) {
          const id = decodeURIComponent(pathname.replace('/api/admin/requirements/', ''));
          let body: Record<string, unknown>;
          try {
            body = (await request.json()) as Record<string, unknown>;
          } catch {
            return jsonResponse({ ok: false, error: '無效的 JSON 內容' }, 400, corsHeaders);
          }

          const rawStatus = typeof body.reviewStatus === 'string' ? body.reviewStatus : '';
          if (!VALID_REVIEW_STATUS.has(rawStatus as NormalizedReviewStatus)) {
            return jsonResponse(
              { ok: false, error: 'reviewStatus 必須為 pending、approved、rejected 或 outdated' },
              400,
              corsHeaders
            );
          }
          if (
            body.operator !== undefined &&
            !VALID_OPERATORS.has(body.operator as SafetyRequirementRecord['operator'])
          ) {
            return jsonResponse({ ok: false, error: '無效的比較運算子 operator' }, 400, corsHeaders);
          }

          const updated = await repo.updateRequirementReview(id, {
            requirementItem:
              typeof body.requirementItem === 'string' ? body.requirementItem.trim() : undefined,
            operator: body.operator as SafetyRequirementRecord['operator'] | undefined,
            numericValue:
              body.numericValue === null
                ? null
                : typeof body.numericValue === 'number'
                  ? body.numericValue
                  : undefined,
            numericValueMax:
              body.numericValueMax === null
                ? null
                : typeof body.numericValueMax === 'number'
                  ? body.numericValueMax
                  : undefined,
            unit: typeof body.unit === 'string' ? body.unit.trim() : undefined,
            applicableConditions:
              typeof body.applicableConditions === 'string'
                ? body.applicableConditions.trim()
                : undefined,
            exceptions:
              typeof body.exceptions === 'string' ? body.exceptions.trim() : undefined,
            reviewStatus: rawStatus as NormalizedReviewStatus,
            reviewNote:
              typeof body.reviewNote === 'string' ? body.reviewNote.trim().slice(0, 400) : undefined,
            verifiedBy:
              typeof body.reviewerName === 'string' && body.reviewerName.trim()
                ? body.reviewerName.trim().slice(0, 40)
                : auth.adminIdentity,
          });

          if (!updated) {
            return jsonResponse({ ok: false, error: '找不到指定的安全規範項目' }, 404, corsHeaders);
          }
          return jsonResponse(
            {
              ok: true,
              requirement: {
                id: updated.id,
                reviewStatus: normalizeReviewStatus(updated.review_status),
                verifiedBy: updated.verified_by,
                verifiedAt: updated.verified_at,
                reviewNote: updated.review_note || '',
              },
            },
            200,
            corsHeaders
          );
        }

        // 13. GET /api/admin/versions (Version snapshots + pending/applied update diffs)
        if (request.method === 'GET' && pathname === '/api/admin/versions') {
          const [versions, diffs] = await Promise.all([
            repo.listVersions(),
            repo.listUpdateDiffs(),
          ]);
          return jsonResponse(
            {
              versions: versions.map((v) => ({
                id: v.id,
                pcode: v.pcode,
                regulationName: v.regulation_name,
                versionLabel: v.version_label,
                modifiedDate: v.modified_date,
                effectiveDate: v.effective_date,
                effectiveStatus: v.effective_status,
                articleCount: v.article_count,
                hasRollbackSnapshot: (v.articles_snapshot_json || '[]').length > 10,
                isActive: v.is_active === 1,
                createdAt: v.created_at,
                activatedAt: v.activated_at,
                activatedBy: v.activated_by,
              })),
              diffs: diffs.map((d) => ({
                id: d.id,
                pcode: d.pcode,
                regulationName: d.regulation_name,
                fromVersion: d.from_version,
                toVersion: d.to_version,
                newModifiedDate: d.new_modified_date,
                newEffectiveDate: d.new_effective_date,
                newEffectiveStatus: d.new_effective_status,
                addedCount: d.added_count,
                modifiedCount: d.modified_count,
                removedCount: d.removed_count,
                diffItems: (JSON.parse(d.diff_summary_json || '{}') as { items?: unknown[] }).items ?? [],
                affectedRequirementIds: JSON.parse(d.affected_requirement_ids_json || '[]'),
                status: d.status,
                checkedAt: d.checked_at,
                checkedBy: d.checked_by,
                reviewedBy: d.reviewed_by,
                reviewedAt: d.reviewed_at,
                reviewNote: d.review_note,
              })),
            },
            200,
            corsHeaders
          );
        }

        // 14. POST /api/admin/updates/check (Stage official XML diff — NEVER auto-activates!)
        if (request.method === 'POST' && pathname === '/api/admin/updates/check') {
          let body: Partial<RegulationUpdateCandidateInput>;
          try {
            body = (await request.json()) as Partial<RegulationUpdateCandidateInput>;
          } catch {
            return jsonResponse({ ok: false, error: '無效的 JSON 內容' }, 400, corsHeaders);
          }

          if (!body.pcode || !body.toVersion || !Array.isArray(body.articles)) {
            return jsonResponse(
              { ok: false, error: '請提供 pcode、toVersion 與 official XML 解析後之 articles 陣列' },
              400,
              corsHeaders
            );
          }

          const staged = await stageRegulationUpdateDiff(repo, {
            pcode: body.pcode,
            toVersion: body.toVersion,
            newModifiedDate: body.newModifiedDate ?? null,
            newEffectiveDate: body.newEffectiveDate ?? null,
            newEffectiveStatus: body.newEffectiveStatus ?? 'PENDING_CONFIRMATION',
            sourceUrl: body.sourceUrl,
            articles: body.articles,
            checkedBy: body.checkedBy || auth.adminIdentity,
          });
          return jsonResponse({ ok: true, ...staged }, 201, corsHeaders);
        }

        // 15. POST /api/admin/updates/:diffId/activate (Human-approved activation + snapshot + outdated marking)
        if (
          request.method === 'POST' &&
          pathname.startsWith('/api/admin/updates/') &&
          pathname.endsWith('/activate')
        ) {
          const diffId = decodeURIComponent(
            pathname.replace('/api/admin/updates/', '').replace('/activate', '')
          );
          let reviewNote = '';
          try {
            const b = (await request.json()) as { reviewNote?: string };
            reviewNote = typeof b.reviewNote === 'string' ? b.reviewNote : '';
          } catch {
            // optional body
          }
          const result = await activateUpdateDiff(repo, diffId, auth.adminIdentity, reviewNote);
          return jsonResponse({ ok: true, ...result }, 200, corsHeaders);
        }

        // 16. POST /api/admin/updates/:diffId/reject
        if (
          request.method === 'POST' &&
          pathname.startsWith('/api/admin/updates/') &&
          pathname.endsWith('/reject')
        ) {
          const diffId = decodeURIComponent(
            pathname.replace('/api/admin/updates/', '').replace('/reject', '')
          );
          let reviewNote = '管理員退回本次版本更新差異';
          try {
            const b = (await request.json()) as { reviewNote?: string };
            if (typeof b.reviewNote === 'string' && b.reviewNote.trim()) {
              reviewNote = b.reviewNote.trim();
            }
          } catch {
            // optional
          }
          const ok = await repo.updateDiffStatus(diffId, 'REJECTED', auth.adminIdentity, reviewNote);
          return jsonResponse({ ok }, ok ? 200 : 404, corsHeaders);
        }

        // 17. POST /api/admin/versions/:versionId/rollback
        if (
          request.method === 'POST' &&
          pathname.startsWith('/api/admin/versions/') &&
          pathname.endsWith('/rollback')
        ) {
          const versionId = decodeURIComponent(
            pathname.replace('/api/admin/versions/', '').replace('/rollback', '')
          );
          const restored = await rollbackToVersionSnapshot(repo, versionId, auth.adminIdentity);
          return jsonResponse({ ok: true, ...restored }, 200, corsHeaders);
        }

        // 18. GET /api/admin/query-logs (Anonymized query & feedback collection inspection)
        if (request.method === 'GET' && pathname === '/api/admin/query-logs') {
          const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') || '40')));
          const logs = await repo.listRecentQueryLogs(limit);
          return jsonResponse({ total: logs.length, logs }, 200, corsHeaders);
        }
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

  /**
   * Cloudflare Cron Trigger (Weekly Maintenance — Governance Safe):
   * 1. Purges expired anonymous query_logs past retention window (default 90 days).
   * 2. NEVER auto-activates unverified regulation updates!
   */
  async scheduled(_event: unknown, env: WorkerEnv): Promise<void> {
    const repo = new D1RegulationRepository(env.DB);
    try {
      await repo.purgeExpiredQueryLogs();
    } catch {
      // Non-fatal scheduled cleanup
    }
    try {
      await cleanupOrphanR2Photos(env);
    } catch {
      // Non-fatal R2 orphan cleanup
    }
  },
};

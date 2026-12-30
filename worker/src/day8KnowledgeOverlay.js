import day7 from './day7.js';

const STATUTORY_NOTICE =
  '本回覆依據全國法規資料庫收錄之國家法定條文，屬於法定強制義務（最低法定基準）；若專案或業主規範訂有更嚴格規定，現場應從嚴辦理。';
const PROFESSIONAL_NOTICE =
  '本回覆出自「工安專業知識庫」，屬於營建與半導體建廠通行之專業術語與安全管理方法參考，不等同國家法律強制規定；涉及法定數值、罰則或強制申報義務時，請改查「國家法規知識庫」。';
const OWNER_STANDARD_NOTICE =
  '特定業主／專案內部規範須透過已授權帳號與對應區域權限存取，與國家法規及一般專業管理方法分開管控；未經授權或未匯入正式文件前，系統嚴禁推估或編造業主規定。';

const DATA_TYPE_LABELS = {
  PROFESSIONAL_TERMINOLOGY: '專業術語',
  MANAGEMENT_METHOD: '管理方法',
  SEMICONDUCTOR_FAB_PRACTICE: '半導體建廠安全實務',
};

const REVIEW_STATUS_LABELS = {
  DRAFT: '草稿（未核對）',
  PENDING_HUMAN_REVIEW: '來源已核對・待人工審核',
  HUMAN_VERIFIED: '已人工審核通過',
  ARCHIVED: '已停用',
};

function buildCorsHeaders(origin, allowedRaw) {
  const allowed = String(allowedRaw || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const allowOrigin = !origin
    ? '*'
    : allowed.includes(origin) || allowed.includes('*')
      ? origin
      : allowed[0] || '*';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers':
      'Content-Type, Authorization, X-Demo-Token, X-Idempotency-Key, X-Region-Id',
    Vary: 'Origin',
  };
}

function jsonResp(payload, status, corsHeaders) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      ...corsHeaders,
    },
  });
}

function safeParseArray(raw) {
  try {
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function formatKnowledgeRow(row) {
  const abbreviations = safeParseArray(row.abbreviations_json);
  const synonyms = safeParseArray(row.synonyms_json);
  const managementKeyPoints = safeParseArray(row.management_key_points_json);
  return {
    id: row.id,
    category: row.category,
    zhName: row.zh_name,
    enName: row.en_name,
    abbreviations,
    synonyms,
    definition: row.definition,
    siteApplication: row.site_application,
    managementKeyPoints,
    referenceSource: row.reference_source,
    referenceVersion: row.reference_version,
    referenceUrl: row.reference_url || '',
    dataType: row.data_type,
    dataTypeLabel: DATA_TYPE_LABELS[row.data_type] || row.data_type,
    reviewStatus: row.review_status,
    reviewStatusLabel: REVIEW_STATUS_LABELS[row.review_status] || row.review_status,
    sourceCheckStatus: row.source_check_status || 'SOURCE_CHECKED',
    sourceCheckNote: row.source_check_note || '',
    relatedLawNote: row.related_law_note || '',
    isActive: row.is_active === 1,
    reviewedBy: row.reviewed_by || null,
    reviewedAt: row.reviewed_at || null,
    updatedAt: row.updated_at || null,
  };
}

function extractAuthToken(request) {
  const auth = request.headers.get('Authorization') || '';
  if (auth.toLowerCase().startsWith('bearer ')) return auth.slice(7).trim();
  return (request.headers.get('X-Demo-Token') || '').trim();
}

function hasGovernanceAuth(request, env) {
  const token = extractAuthToken(request);
  if (!token) return false;
  const adminToken = (env.ADMIN_API_TOKEN || '').trim();
  const demoToken = (env.DEMO_PHOTO_API_TOKEN || '').trim();
  return (adminToken && token === adminToken) || (demoToken && token === demoToken);
}

async function resolveSessionRegion(request, env) {
  const token = extractAuthToken(request);
  if (!token) return null;
  if (hasGovernanceAuth(request, env)) {
    return {
      authorized: true,
      regionId: (request.headers.get('X-Region-Id') || 'NORTH').toUpperCase(),
      actor: 'admin-or-demo-token',
    };
  }
  // Check user_sessions table from Day 6 auth if present
  try {
    const sess = await env.DB.prepare(
      "SELECT s.user_id, s.active_region_id, u.username, u.role_code FROM user_sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?1 AND s.revoked_at IS NULL AND s.expires_at > datetime('now') LIMIT 1"
    )
      .bind(token)
      .first();
    if (sess) {
      return {
        authorized: true,
        regionId: (sess.active_region_id || 'NORTH').toUpperCase(),
        actor: sess.username || sess.user_id,
      };
    }
  } catch {
    // ignore if session lookup unavailable
  }
  return null;
}

function detectOwnerStandardQuery(query) {
  return /台積電|tsmc|聯電|umc|美光|micron|日月光|ase|業主規範|業主規定|業主標準|業主內部|廠區內部規範|客戶內部標準|客戶規範|發包規範|專案內部規定|業主違規記點|業主要求|廠商記點標準/i.test(
    query
  );
}

function isStrongStatutoryLawQuery(query, queryMode, asOfDate) {
  if (queryMode !== 'current' || Boolean(asOfDate)) return true;
  if (/2027|新制|舊制|修正對照|尚未生效|已刪除|第\s*[0-9０-９一二三四五六七八九十百]+\s*(?:條之[0-9]+|[-－][0-9]+)?\s*條/.test(query)) {
    return true;
  }
  // Explicit legal threshold / Taiwan statutory rule question patterns
  if (/法規規定|法定|依法|條文|職安法|營造標準|設施規則|教育訓練規則|管理辦法|幾公尺|幾公分|幾公釐|幾公斤|幾年|幾小時|幾伏特|幾毫安培|百分之幾|幾度以內|幾條安全帶|間隔多少|間距規定|報廢|斷絲|防滑舌片|過捲預防|安全係數|進入許可應由誰/.test(query)) {
    return true;
  }
  return false;
}

function matchProfessionalEntries(query, rows) {
  const q = String(query || '').trim();
  const ql = q.toLowerCase();
  const scored = [];

  for (const row of rows) {
    const abbrs = safeParseArray(row.abbreviations_json);
    const syns = safeParseArray(row.synonyms_json);
    let score = 0;
    const matchedTerms = [];

    // Exact abbreviation match (word-boundary aware for short ASCII abbreviations like KY, NM, FR, SR)
    for (const ab of abbrs) {
      const abl = String(ab || '').toLowerCase().trim();
      if (!abl) continue;
      if (/^[a-z0-9\s/%-]+$/i.test(abl)) {
        const escaped = abl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const re = new RegExp('(?:^|[^a-z0-9])' + escaped + '(?:$|[^a-z0-9])', 'i');
        if (re.test(q)) {
          score += abl.length >= 3 ? 110 : 95;
          matchedTerms.push(ab);
        }
      } else if (q.includes(ab)) {
        score += 105;
        matchedTerms.push(ab);
      }
    }

    // Exact Chinese name or English name match
    if (row.zh_name && q.includes(row.zh_name)) {
      score += 100;
      matchedTerms.push(row.zh_name);
    }
    if (row.en_name && ql.includes(row.en_name.toLowerCase())) {
      score += 100;
      matchedTerms.push(row.en_name);
    }

    // Synonym match
    for (const syn of syns) {
      const sl = String(syn || '').toLowerCase().trim();
      if (!sl || sl.length < 2) continue;
      if (/^[a-z0-9\s/%-]+$/i.test(sl)) {
        const escaped = sl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const re = new RegExp('(?:^|[^a-z0-9])' + escaped + '(?:$|[^a-z0-9])', 'i');
        if (re.test(q)) {
          score += 85;
          matchedTerms.push(syn);
        }
      } else if (q.includes(syn)) {
        score += 85;
        matchedTerms.push(syn);
      }
    }

    // Partial topic keywords for multi-word professional queries
    const extraSignals = [
      ['PKB-001', /工作安全分析|安全分析步驟/],
      ['PKB-003', /工作許可證|作業許可制度/],
      ['PKB-004', /上鎖掛牌|能量隔離|一人一鎖/],
      ['PKB-007', /變更管理|工程變更審查/],
      ['PKB-008', /啟動前安全審查|送電前安全|通氣前安全/],
      ['PKB-009', /工具箱會議/],
      ['PKB-010', /tbm-ky|工具箱.*危險預知/i],
      ['PKB-011', /危險預知訓練|指差確認|四回合/],
      ['PKB-012', /整理整頓|housekeeping/i],
      ['PKB-013', /行為安全觀察/],
      ['PKB-014', /停工權|安全拒絕權/],
      ['PKB-017', /並行作業|同步作業|立體交叉作業/],
      ['PKB-018', /防墜控制層級|墜落防護優先順序/],
      ['PKB-019', /雙鉤|繫掛原則|tie-off/i],
      ['PKB-020', /防落物|工具防墜繩|drops/i],
      ['PKB-021', /關鍵吊掛|重大吊掛計畫|critical lift/i],
      ['PKB-022', /地下管線探測|人工試挖|開挖支撐管理/],
      ['PKB-023', /防火監視|看火人|收火後監視|fire watch/i],
      ['PKB-024', /非進入式救援|局限空間救援|入槽守望員/],
      ['PKB-025', /二次配|hook-?up|機台配接/i],
      ['PKB-026', /無塵室.*施工|潔淨施工|高架地板掀板/],
      ['PKB-027', /sub-?fab|次無塵室/i],
      ['PKB-028', /特殊氣體|特氣|氣瓶櫃|vmb/i],
      ['PKB-029', /爆炸下限|氮氣吹驅|purging|lel/i],
      ['PKB-030', /化學品供應|研磨液|slurry|化學品相容/i],
      ['PKB-031', /活電作業許可|電弧閃光|arc flash|nfpa\s*70e/i],
      ['PKB-032', /機台搬入|精密機台吊裝|move-?in/i],
      ['PKB-033', /防火填塞|防火區劃|貫穿部|firestop/i],
      ['PKB-034', /承攬商.*資格審查|pre-?qual/i],
      ['PKB-035', /虛驚事件|虛驚事故|near miss/i],
      ['PKB-036', /領先指標|落後指標/],
      ['PKB-037', /總可記錄傷害率|失能傷害頻率|失能傷害嚴重率|trir/i],
      ['PKB-038', /根本原因分析|根因分析|5\s*why/i],
      ['PKB-039', /危害控制層級|控制五層級/],
      ['PKB-040', /iso\s*45001|toshms|職安衛管理系統/i],
    ];
    for (const [id, re] of extraSignals) {
      if (row.id === id && re.test(q)) {
        score += 75;
      }
    }

    if (score >= 70) {
      scored.push({ row, score, matchedTerms: [...new Set(matchedTerms)] });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const pathname = url.pathname.replace(/\/+$/, '') || '/';
    const corsHeaders = buildCorsHeaders(request.headers.get('Origin'), env.ALLOWED_ORIGINS);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    // 1) Health endpoint enrichment (shows separate Professional KB count)
    if (request.method === 'GET' && pathname === '/api/health') {
      const resp = await day7.fetch(request, env, ctx);
      try {
        const data = await resp.clone().json();
        const cntRow = await env.DB.prepare(
          'SELECT COUNT(*) AS total, SUM(CASE WHEN review_status = \'HUMAN_VERIFIED\' THEN 1 ELSE 0 END) AS verified FROM safety_professional_knowledge WHERE is_active = 1'
        ).first();
        data.professionalKnowledgeCount = Number(cntRow?.total || 0);
        data.professionalKnowledgeVerifiedCount = Number(cntRow?.verified || 0);
        data.knowledgeBaseSeparated = true;
        return jsonResp(data, resp.status, corsHeaders);
      } catch {
        return resp;
      }
    }

    // 2) Dedicated Professional Safety Knowledge Base REST APIs (strictly separated from Statutory Regulation KB)
    if (request.method === 'GET' && pathname === '/api/knowledge/professional') {
      try {
        const q = (url.searchParams.get('q') || '').trim();
        const category = (url.searchParams.get('category') || '').trim();
        const dataType = (url.searchParams.get('dataType') || '').trim();
        const reviewStatus = (url.searchParams.get('reviewStatus') || '').trim();
        const page = Math.max(1, Number(url.searchParams.get('page') || '1'));
        const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get('pageSize') || '50')));
        const offset = (page - 1) * pageSize;

        const conds = ['is_active = 1'];
        const bindings = [];
        let idx = 1;
        if (category && category !== 'ALL') {
          conds.push('category = ?' + idx++);
          bindings.push(category);
        }
        if (dataType && dataType !== 'ALL') {
          conds.push('data_type = ?' + idx++);
          bindings.push(dataType);
        }
        if (reviewStatus && reviewStatus !== 'ALL') {
          conds.push('review_status = ?' + idx++);
          bindings.push(reviewStatus);
        }
        if (q) {
          const p = idx++;
          conds.push(
            '(zh_name LIKE ?' +
              p +
              ' OR en_name LIKE ?' +
              p +
              ' OR abbreviations_json LIKE ?' +
              p +
              ' OR synonyms_json LIKE ?' +
              p +
              ' OR definition LIKE ?' +
              p +
              ' OR site_application LIKE ?' +
              p +
              ')'
          );
          bindings.push('%' + q + '%');
        }
        const whereSql = 'WHERE ' + conds.join(' AND ');
        const countRes = await env.DB.prepare(
          'SELECT COUNT(*) AS total FROM safety_professional_knowledge ' + whereSql
        )
          .bind(...bindings)
          .first();
        const rowsRes = await env.DB.prepare(
          'SELECT * FROM safety_professional_knowledge ' +
            whereSql +
            ' ORDER BY id ASC LIMIT ?' +
            idx++ +
            ' OFFSET ?' +
            idx++
        )
          .bind(...bindings, pageSize, offset)
          .all();
        const summaryRes = await env.DB.prepare(
          "SELECT review_status, COUNT(*) AS cnt FROM safety_professional_knowledge WHERE is_active = 1 GROUP BY review_status"
        ).all();
        const catRes = await env.DB.prepare(
          'SELECT DISTINCT category FROM safety_professional_knowledge WHERE is_active = 1 ORDER BY category ASC'
        ).all();

        const reviewSummary = { PENDING_HUMAN_REVIEW: 0, HUMAN_VERIFIED: 0, DRAFT: 0, ARCHIVED: 0 };
        for (const r of summaryRes.results || []) {
          reviewSummary[r.review_status] = Number(r.cnt || 0);
        }

        return jsonResp(
          {
            ok: true,
            knowledgeBaseType: 'PROFESSIONAL_KB',
            knowledgeBaseLabel: '工安專業知識庫（營建與半導體建廠術語及管理方法・與國家法規庫分開管理）',
            governanceNotice:
              '本知識庫與國家法規知識庫獨立管理，內容屬工安專業術語與管理方法參考，非國家強制法條；未經工安專家人工審核簽認項目一律標示「來源已核對・待人工審核」。',
            total: Number(countRes?.total || 0),
            page,
            pageSize,
            categories: (catRes.results || []).map((c) => c.category),
            reviewSummary,
            items: (rowsRes.results || []).map(formatKnowledgeRow),
          },
          200,
          corsHeaders
        );
      } catch (err) {
        return jsonResp({ ok: false, error: String(err?.message || err) }, 500, corsHeaders);
      }
    }

    const detailMatch = pathname.match(/^\/api\/knowledge\/professional\/([^/]+)$/);
    if (request.method === 'GET' && detailMatch) {
      const id = decodeURIComponent(detailMatch[1]);
      const row = await env.DB.prepare('SELECT * FROM safety_professional_knowledge WHERE id = ?1 LIMIT 1')
        .bind(id)
        .first();
      if (!row) return jsonResp({ ok: false, error: '找不到對應之工安專業知識條目' }, 404, corsHeaders);
      return jsonResp(
        {
          ok: true,
          knowledgeBaseType: 'PROFESSIONAL_KB',
          knowledgeBaseLabel: '工安專業知識庫（專業術語與管理方法・非國家法規）',
          item: formatKnowledgeRow(row),
        },
        200,
        corsHeaders
      );
    }

    const reviewMatch = pathname.match(/^\/api\/knowledge\/professional\/([^/]+)\/review$/);
    if (request.method === 'PATCH' && reviewMatch) {
      if (!hasGovernanceAuth(request, env)) {
        return jsonResp(
          { ok: false, error: '審核狀態變更須具備管理員或受控審核授權，禁止匿名修改知識庫審核狀態。' },
          401,
          corsHeaders
        );
      }
      const id = decodeURIComponent(reviewMatch[1]);
      let body;
      try {
        body = await request.json();
      } catch {
        return jsonResp({ ok: false, error: '無效的 JSON 格式' }, 400, corsHeaders);
      }
      const nextStatus = String(body?.reviewStatus || '').trim();
      const reviewedBy = String(body?.reviewedBy || '').trim();
      const note = String(body?.reviewNote || '').trim();
      const allowedStatuses = ['DRAFT', 'PENDING_HUMAN_REVIEW', 'HUMAN_VERIFIED', 'ARCHIVED'];
      if (!allowedStatuses.includes(nextStatus)) {
        return jsonResp({ ok: false, error: '無效的 reviewStatus' }, 400, corsHeaders);
      }
      if (nextStatus === 'HUMAN_VERIFIED' && !reviewedBy) {
        return jsonResp({ ok: false, error: '標記為 HUMAN_VERIFIED 時必須填寫人工審核人員（reviewedBy）' }, 400, corsHeaders);
      }
      const isActive = nextStatus === 'ARCHIVED' || nextStatus === 'DRAFT' ? 0 : 1;
      await env.DB.prepare(
        "UPDATE safety_professional_knowledge SET review_status = ?1, reviewed_by = ?2, reviewed_at = datetime('now'), source_check_note = CASE WHEN ?3 != '' THEN ?3 ELSE source_check_note END, is_active = ?4, updated_at = datetime('now') WHERE id = ?5"
      )
        .bind(nextStatus, reviewedBy || null, note, isActive, id)
        .run();
      const updated = await env.DB.prepare('SELECT * FROM safety_professional_knowledge WHERE id = ?1 LIMIT 1')
        .bind(id)
        .first();
      if (!updated) return jsonResp({ ok: false, error: '查無此知識條目' }, 404, corsHeaders);
      return jsonResp({ ok: true, item: formatKnowledgeRow(updated) }, 200, corsHeaders);
    }

    // 3) Protected Authorized Owner Standard Knowledge Base API
    if (request.method === 'GET' && pathname === '/api/knowledge/owner-standards') {
      const sess = await resolveSessionRegion(request, env);
      if (!sess) {
        return jsonResp(
          {
            ok: false,
            knowledgeBaseType: 'OWNER_STANDARD',
            ownerStandardStatus: 'AUTH_REQUIRED',
            error: '業主規範庫屬受控授權資料，請先登入授權帳號後再查詢所屬區域之業主規範。',
          },
          401,
          corsHeaders
        );
      }
      const res = await env.DB.prepare(
        "SELECT * FROM owner_standard_knowledge WHERE is_active = 1 AND (region_id = 'ALL' OR region_id = ?1) ORDER BY id ASC"
      )
        .bind(sess.regionId)
        .all();
      return jsonResp(
        {
          ok: true,
          knowledgeBaseType: 'OWNER_STANDARD',
          regionId: sess.regionId,
          total: (res.results || []).length,
          items: res.results || [],
          notice: OWNER_STANDARD_NOTICE,
        },
        200,
        corsHeaders
      );
    }

    // 4) 3-Way Intelligent Knowledge Router on POST /api/regulations/query
    if (request.method === 'POST' && pathname === '/api/regulations/query') {
      const t0 = Date.now();
      let body;
      try {
        body = await request.clone().json();
      } catch {
        return day7.fetch(request, env, ctx);
      }
      const query = typeof body?.query === 'string' ? body.query.trim() : '';
      const queryMode = typeof body?.queryMode === 'string' ? body.queryMode : 'current';
      const asOfDate = typeof body?.asOfDate === 'string' ? body.asOfDate.trim() : '';

      if (!query) return day7.fetch(request, env, ctx);

      // Route A: Specific Owner / Client Standard Query -> Authorized Owner Standard Library
      if (detectOwnerStandardQuery(query) && queryMode === 'current' && !asOfDate) {
        const sess = await resolveSessionRegion(request, env);
        if (!sess) {
          return jsonResp(
            {
              status: 'answered',
              answer:
                '【業主規範庫查詢（須經授權）】您的問題涉及特定業主或專案內部安全規範。本系統將「國家法規知識庫」、「工安專業知識庫」與「業主規範庫」嚴格分離管控；在未登入已授權帳號並確認所屬區域權限前，無法讀取業主內部規範，且系統嚴禁推估或編造業主規定。\n\n建議做法：\n1. 請先使用授權帳號登入所屬工地區域後再查詢已匯入之業主規範。\n2. 若您需確認國家法律最低強制標準（例如法規對護欄、母索或漏電斷路器之最低要求），請改以一般法規問題查詢「國家法規知識庫」。',
              answerMode: 'owner_standard_auth_required',
              llmStatus: 'bypassed_authorization_gate',
              directMatchStatus: 'NO_DIRECT_RULE',
              knowledgeSourceType: 'OWNER_STANDARD',
              knowledgeSourceLabel: '已授權業主規範庫（須經授權存取）',
              ownerStandardStatus: 'AUTH_REQUIRED',
              legalVsAdvisoryNotice: OWNER_STANDARD_NOTICE,
              intentAnalysis: {
                workType: '業主專案內部規範查詢',
                topic: '特定業主安全規範',
                targetObject: '業主／專案內部條款',
                queryPurpose: '確認已授權業主標準要求',
                numericRequired: false,
                numericDimension: null,
                expectedUnits: [],
                applicableConditions: ['須具備授權工作階段與區域權限'],
              },
              noDirectRuleGuidance: {
                missingDetail: '本問題屬於特定業主／專案內部規範，目前請求尚未具備業主規範庫授權工作階段。',
                relatedRegulationNote: '國家法規僅規定最低法定基準，不得將國家法條直接等同於特定業主內部加嚴標準。',
                ownerSpecNote: '請以已授權帳號登入所屬區域，或查閱貴專案正式核定版之業主安全衛生管理規範文件。',
                generalSafetyAdvice: '現場施作若同時受國家法規與業主規範約束，實務上應採「兩者從嚴」原則辦理。',
                clarificationPrompt: '您是想查詢「國家法定最低標準」，還是需要登入授權帳號查詢特定專案的業主規範？',
              },
              professionalKnowledgeEntries: [],
              keyRequirements: [],
              applicableConditions: [OWNER_STANDARD_NOTICE],
              exceptions: [],
              safetyNotes: ['未取得正式業主規範授權文件前，嚴禁以 AI 臆測特定廠區之記點、尺寸或門禁數值。'],
              citations: [],
              highlights: [],
              attachments: [],
              clarificationOptions: [],
              verificationStatus: 'PASSED',
              verificationNotes: ['知識庫三向路由：已識別為「特定業主要求」，觸發授權隔離閘門，未洩漏或臆測業主規範。'],
              queryMode,
              asOfDate: new Date().toISOString().slice(0, 10),
              responseTime: Date.now() - t0,
              disclaimer: OWNER_STANDARD_NOTICE,
            },
            200,
            corsHeaders
          );
        }

        // Caller IS authenticated -> check authorized owner_standard_knowledge for their region
        const ownerRes = await env.DB.prepare(
          "SELECT * FROM owner_standard_knowledge WHERE is_active = 1 AND (region_id = 'ALL' OR region_id = ?1) LIMIT 20"
        )
          .bind(sess.regionId)
          .all();
        const ownerRows = ownerRes.results || [];
        return jsonResp(
          {
            status: 'answered',
            answer:
              ownerRows.length === 0
                ? `【已授權業主規範庫（${sess.regionId} 區）】您的帳號已通過授權驗證，但目前系統於 ${sess.regionId} 區尚未匯入經人工核對之正式業主規範條款。為避免誤導現場作業，系統嚴禁由 AI 自行推測或編造業主內部規定。\n\n建議做法：\n1. 請洽專案 EHS 管理員透過正式程序匯入並人工覆核業主規範文件。\n2. 如需先查核台灣國家法律最低強制標準，可直接輸入具體法規項目（系統將自動路由至「國家法規知識庫」）。`
                : `【已授權業主規範庫（${sess.regionId} 區）】共檢索到 ${ownerRows.length} 筆已授權業主規範條款：\n` +
                  ownerRows.map((r) => `- 《${r.doc_title}》${r.clause_ref}（${r.doc_version}）：${r.requirement_summary}`).join('\n'),
            answerMode: ownerRows.length === 0 ? 'owner_standard_not_configured' : 'owner_standard_authorized_match',
            llmStatus: 'bypassed_authorization_gate',
            directMatchStatus: ownerRows.length === 0 ? 'NO_DIRECT_RULE' : 'DIRECT_MATCH',
            knowledgeSourceType: 'OWNER_STANDARD',
            knowledgeSourceLabel: `已授權業主規範庫（${sess.regionId} 區・非國家法規）`,
            ownerStandardStatus: ownerRows.length === 0 ? 'NOT_CONFIGURED' : 'AUTHORIZED_MATCH',
            legalVsAdvisoryNotice: OWNER_STANDARD_NOTICE,
            intentAnalysis: {
              workType: '業主專案內部規範查詢',
              topic: '特定業主安全規範',
              targetObject: `${sess.regionId} 區業主規範`,
              queryPurpose: '查詢已授權業主內部規定',
              numericRequired: false,
              numericDimension: null,
              expectedUnits: [],
              applicableConditions: [`已驗證授權區域：${sess.regionId}`],
            },
            noDirectRuleGuidance:
              ownerRows.length === 0
                ? {
                    missingDetail: `目前 ${sess.regionId} 區之已授權業主規範庫尚未匯入經人工審核之正式業主文件。`,
                    relatedRegulationNote: '如需查詢國家法律最低標準，可改問法定條文要求（將自動檢索國家法規知識庫）。',
                    ownerSpecNote: '業主內部規範須由專案管理員匯入授權文件並經人工覆核後方可啟用查詢。',
                    generalSafetyAdvice: '在尚未確認最新業主加嚴標準前，應直接向專案監造或業主 EHS 窗口確認書面規定。',
                    clarificationPrompt: '是否改為查詢相同主題的「國家法規最低標準」或「工安專業管理方法」？',
                  }
                : null,
            professionalKnowledgeEntries: [],
            keyRequirements: [],
            applicableConditions: [OWNER_STANDARD_NOTICE],
            exceptions: [],
            safetyNotes: ['業主內部規範與國家法規分開管理，不得混為一談。'],
            citations: [],
            highlights: [],
            attachments: [],
            clarificationOptions: [],
            verificationStatus: 'PASSED',
            verificationNotes: [`知識庫三向路由：已路由至「業主規範庫」（區域 ${sess.regionId}），未編造未匯入條款。`],
            queryMode,
            asOfDate: new Date().toISOString().slice(0, 10),
            responseTime: Date.now() - t0,
            disclaimer: OWNER_STANDARD_NOTICE,
          },
          200,
          corsHeaders
        );
      }

      // Route B: Professional Terminology & Management Methods -> Separate Professional Knowledge Base
      if (!isStrongStatutoryLawQuery(query, queryMode, asOfDate)) {
        try {
          const kbRes = await env.DB.prepare(
            'SELECT * FROM safety_professional_knowledge WHERE is_active = 1 ORDER BY id ASC'
          ).all();
          const allKbRows = kbRes.results || [];
          const matches = matchProfessionalEntries(query, allKbRows);

          if (matches.length > 0 && matches[0].score >= 75) {
            const topEntries = matches.slice(0, 2).map((m) => formatKnowledgeRow(m.row));
            const primary = topEntries[0];
            const abbrText = primary.abbreviations.length > 0 ? `（常用縮寫：${primary.abbreviations.join('、')}）` : '';
            const synText = primary.synonyms.length > 0 ? primary.synonyms.join('、') : '無';

            const answerParts = [
              `【工安專業知識庫｜${primary.dataTypeLabel}・非國家法條】${primary.zhName}（${primary.enName}）${abbrText}`,
              `定義：${primary.definition}`,
              `工地／建廠應用情境：${primary.siteApplication}`,
              `管理重點：\n${primary.managementKeyPoints.map((p, i) => `${i + 1}. ${p}`).join('\n')}`,
              `參考來源：${primary.referenceSource}（版本：${primary.referenceVersion}）｜審核狀態：${primary.reviewStatusLabel}`,
            ];
            if (primary.relatedLawNote) {
              answerParts.push(`法律義務區分提醒：${primary.relatedLawNote}`);
            }

            return jsonResp(
              {
                status: 'answered',
                answer: answerParts.join('\n\n'),
                answerMode: 'professional_kb_grounded',
                llmStatus: 'bypassed_curated_kb',
                directMatchStatus: 'DIRECT_MATCH',
                knowledgeSourceType: 'PROFESSIONAL_KB',
                knowledgeSourceLabel: '工安專業知識庫（專業術語與管理方法・非國家法規）',
                legalVsAdvisoryNotice: PROFESSIONAL_NOTICE,
                intentAnalysis: {
                  workType: primary.category,
                  topic: `${primary.zhName}（${primary.abbreviations.join('/')}）`,
                  targetObject: primary.enName,
                  queryPurpose: '專業術語定義與現場管理方法',
                  numericRequired: false,
                  numericDimension: null,
                  expectedUnits: [],
                  applicableConditions: [
                    `資料類型：${primary.dataTypeLabel}`,
                    `人工審核狀態：${primary.reviewStatusLabel}`,
                    `同義詞：${synText}`,
                  ],
                },
                noDirectRuleGuidance: null,
                professionalKnowledgeEntries: topEntries,
                keyRequirements: [],
                applicableConditions: [
                  `應用情境：${primary.siteApplication}`,
                  ...(primary.relatedLawNote ? [`與國家法規區分：${primary.relatedLawNote}`] : []),
                ],
                exceptions: [],
                safetyNotes: primary.managementKeyPoints,
                citations: [],
                highlights: [],
                attachments: [],
                clarificationOptions: [],
                verificationStatus: 'PASSED',
                verificationNotes: [
                  `知識庫三向路由：已識別為「專業術語／管理方法」，由獨立工安專業知識庫回傳（命中 ${primary.id}，審核狀態：${primary.reviewStatusLabel}），已與國家法規義務明確區分。`,
                ],
                queryMode,
                asOfDate: new Date().toISOString().slice(0, 10),
                responseTime: Date.now() - t0,
                disclaimer: PROFESSIONAL_NOTICE,
              },
              200,
              corsHeaders
            );
          }
        } catch {
          // If D1 professional KB lookup fails unexpectedly, fall through safely to statutory Day 7 pipeline
        }
      }

      // Route C: Statutory Law & Numeric Requirements -> Existing Day 7 Statutory Regulation Knowledge Base
      const statutoryResp = await day7.fetch(request, env, ctx);
      try {
        const data = await statutoryResp.clone().json();
        data.knowledgeSourceType = 'STATUTORY_LAW';
        data.knowledgeSourceLabel = '國家法規知識庫（法定強制義務）';
        data.legalVsAdvisoryNotice = STATUTORY_NOTICE;
        data.professionalKnowledgeEntries = [];
        return jsonResp(data, statutoryResp.status, corsHeaders);
      } catch {
        return statutoryResp;
      }
    }

    return day7.fetch(request, env, ctx);
  },

  async scheduled(event, env, ctx) {
    if (typeof day7.scheduled === 'function') {
      return day7.scheduled(event, env, ctx);
    }
  },
};

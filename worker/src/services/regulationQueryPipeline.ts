import type {
  ClarificationOption,
  RegulationAliasRecord,
  RegulationArticleRecord,
  RegulationCitation,
  RegulationQueryResponse,
  SafetyRequirementRecord,
  WorkerEnv,
} from '../types';
import type { RegulationDataStore } from '../repositories/regulationRepository';
import { STANDARD_DISCLAIMER } from '../constants';
import { detectPromptInjection, sanitizeUserQuery } from '../security';
import { buildVerifiedRequirementCards, verifyLlmOutput } from './answerVerifier';
import { synthesizeWithLlm } from './llmClient';
import { buildVerifiedHighlights } from './semanticHighlighter';

interface QueryUnderstanding {
  originalQuery: string;
  expandedQuery: string;
  appliedAliases: Array<{ from: string; to: string }>;
  explicitPcode?: string;
  explicitArticleNo?: string;
  detectedTopic: string;
  keywords: string[];
  hasNumericIntent: boolean;
  ambiguousCategory: 'SCAFFOLD_GENERIC' | 'LADDER_GENERIC' | 'HEIGHT_GENERIC' | null;
}

const REGULATION_NAME_HINTS: Array<{ pcode: string; patterns: string[] }> = [
  { pcode: 'N0060014', patterns: ['營造安全衛生設施標準', '營造標準', '營造安全標準', 'N0060014'] },
  { pcode: 'N0060009', patterns: ['職業安全衛生設施規則', '職安設施規則', '設施規則', 'N0060009'] },
  { pcode: 'N0060001', patterns: ['職業安全衛生法', '職安法', 'N0060001'] },
];

const SPECIFIC_SCAFFOLD_TERMS = [
  '寬', '工作臺', '工作台', '踏板', '縫隙', '間隙', '間距', '護欄', '壁連座', '連接', '繫牆',
  '拉牆', '技師', '設計', '簽章', '7公尺', '七公尺', '組配', '拆除', '懸吊', '立柱', '單管', '框式',
];

const SPECIFIC_LADDER_TERMS = ['移動梯', '直梯', '合梯', 'A字梯', '馬椅梯', '寬度', '角度', '75度', '頂板', '上下設備', '高差', '1.5'];

const OUT_OF_SCOPE_PATTERNS: RegExp[] = [
  /勞動基準法|勞基法|加班費|特休假|育嬰留停|資遣費/,
  /建築技術規則|停車位|容積率|建蔽率/,
  /道路交通管理處罰條例|民法|刑法|所得稅法/,
];

const SPECIFIC_SAFETY_TERMS = [
  '施工架', '鷹架', '工作臺', '工作台', '踏板', '縫隙', '間隙', '壁連座', '繫牆', '單管', '框式', '組配', '簽章',
  '護欄', '上欄杆', '中欄杆', '腳趾板', '踢腳板', '荷重', '開口', '護蓋', '柵條', '黃色', '堆放', '物料',
  '高處作業', '高處', '墜落', '安全帶', '全身背負式', '安全網', '攔截高度', '安全母索', '錨錠', '屋頂', '易踏穿', '防墜',
  '上下設備', '高差', '移動梯', '合梯', '梯腳', '夾角', '頂板', '梯子', '梯具',
  '承攬', '承攬人', '再承攬', '原事業單位', '共同作業', '協議組織', '工作場所負責人', '進場管制', '連帶責任',
  '危害告知', '事前告知', '風險評估', '工作環境', '危害因素', '防災措施', '營造', '職業安全衛生', '職安',
];

const MEASURE_TERMS = ['寬度', '高度', '間距', '連接', '設計', '強度', '角度', '前方'];

const DOMAIN_TERMS = [...SPECIFIC_SAFETY_TERMS, ...MEASURE_TERMS];

function understandQuery(rawQuery: string, aliases: RegulationAliasRecord[]): QueryUnderstanding {
  let expandedQuery = rawQuery;
  const appliedAliases: Array<{ from: string; to: string }> = [];

  for (const alias of aliases) {
    if (rawQuery.includes(alias.colloquial_term)) {
      appliedAliases.push({ from: alias.colloquial_term, to: alias.official_term });
      if (!expandedQuery.includes(alias.official_term)) {
        expandedQuery += ` ${alias.official_term}`;
      }
    }
  }

  let explicitPcode: string | undefined;
  for (const hint of REGULATION_NAME_HINTS) {
    if (hint.patterns.some((p) => rawQuery.includes(p))) {
      explicitPcode = hint.pcode;
      break;
    }
  }

  // Extract explicit article number e.g. 第48條, 第 11-2 條, 第19條之1
  let explicitArticleNo: string | undefined;
  const m1 = rawQuery.replace(/\s+/g, '').match(/第(\d+)(?:-(\d+))?條(?:之(\d+))?/);
  if (m1) {
    if (m1[2]) explicitArticleNo = `${m1[1]}-${m1[2]}`;
    else if (m1[3]) explicitArticleNo = `${m1[1]}-${m1[3]}`;
    else explicitArticleNo = m1[1];
  }

  const hasDomainTerm = SPECIFIC_SAFETY_TERMS.some((t) => expandedQuery.includes(t));
  const isOutOfScopeLaw =
    !explicitPcode && OUT_OF_SCOPE_PATTERNS.some((re) => re.test(rawQuery));
  const keywords =
    isOutOfScopeLaw || (!hasDomainTerm && !explicitArticleNo && !explicitPcode)
      ? []
      : DOMAIN_TERMS.filter((term) => expandedQuery.includes(term));
  const hasNumericIntent = /(?:幾公分|幾公尺|多寬|多高|多少|幾度|幾公斤|寬度|高度|間距|縫隙|強度|距離|尺寸|規格|限制)/.test(
    rawQuery
  );

  // Detect topic
  let detectedTopic = 'GENERAL';
  if (/危害告知|事前告知|風險評估/.test(expandedQuery)) detectedTopic = '危害告知';
  else if (/承攬|協議組織|共同作業|原事業單位/.test(expandedQuery)) detectedTopic = '承攬管理';
  else if (/施工架|壁連座|踏板/.test(expandedQuery)) detectedTopic = '施工架／鷹架';
  else if (/護欄|腳趾板|護蓋|開口/.test(expandedQuery)) detectedTopic = '護欄與開口防護';
  else if (/移動梯|合梯|上下設備|梯具|梯子/.test(expandedQuery)) detectedTopic = '梯具與工作臺';
  else if (/高處|墜落|安全帶|安全網|安全母索|屋頂/.test(expandedQuery)) detectedTopic = '高處作業與墜落防護';

  // Step 3 Ambiguity detection (only when truly underspecified and NOT citing a specific article)
  let ambiguousCategory: QueryUnderstanding['ambiguousCategory'] = null;
  if (!explicitArticleNo) {
    const mentionsScaffold = /施工架|鷹架|腳手架/.test(rawQuery);
    const hasSpecificScaffold = SPECIFIC_SCAFFOLD_TERMS.some((t) => rawQuery.includes(t));
    const asksVagueScaffoldNumber = /(?:幾公分|幾公尺|多少|多寬|多高|尺寸)/.test(rawQuery);
    if (mentionsScaffold && !hasSpecificScaffold && asksVagueScaffoldNumber) {
      ambiguousCategory = 'SCAFFOLD_GENERIC';
    }

    const mentionsLadder = /梯子|梯具/.test(rawQuery);
    const hasSpecificLadder = SPECIFIC_LADDER_TERMS.some((t) => rawQuery.includes(t));
    if (!ambiguousCategory && mentionsLadder && !hasSpecificLadder && !/護欄|堆放|物料|前方/.test(rawQuery)) {
      ambiguousCategory = 'LADDER_GENERIC';
    }

    const bareHeight = /^(?:高度|幾公分|幾公尺|安全規格)(?:規定|標準|要求)?[？?]?$/.test(rawQuery.trim());
    if (!ambiguousCategory && bareHeight) {
      ambiguousCategory = 'HEIGHT_GENERIC';
    }
  }

  return {
    originalQuery: rawQuery,
    expandedQuery,
    appliedAliases,
    explicitPcode,
    explicitArticleNo,
    detectedTopic,
    keywords,
    hasNumericIntent,
    ambiguousCategory,
  };
}

function buildClarificationOptions(
  kind: NonNullable<QueryUnderstanding['ambiguousCategory']>
): { prompt: string; options: ClarificationOption[] } {
  if (kind === 'SCAFFOLD_GENERIC') {
    return {
      prompt: '「施工架／鷹架」有多項不同部位的法定尺寸規格，請選擇您想查詢的項目，以避免套錯數值：',
      options: [
        { label: '工作臺寬度（≥ 40 公分）', suggestedQuery: '鷹架工作臺需要多寬？', topic: '施工架／鷹架' },
        { label: '踏板間縫隙上限（≤ 3 公分）', suggestedQuery: '施工架踏板間距有什麼規定？', topic: '施工架／鷹架' },
        { label: '護欄高度規格（≥ 90 公分）', suggestedQuery: '護欄上欄杆高度有什麼規定？', topic: '護欄與開口防護' },
        { label: '施工架與構造物連接間距（壁連座）', suggestedQuery: '施工架與構造物壁連座連接間距是多少？', topic: '施工架／鷹架' },
        { label: '需技師簽章設計之高度門檻', suggestedQuery: '高度幾公尺以上的施工架需要技師簽章設計？', topic: '施工架／鷹架' },
      ],
    };
  }
  if (kind === 'LADDER_GENERIC') {
    return {
      prompt: '梯具依「合梯」、「移動梯」與「安全上下設備」有不同法規要求，請選擇您要查詢的類型：',
      options: [
        { label: '合梯（A字梯）夾角與禁令', suggestedQuery: '合梯使用有什麼角度與安全規定？', topic: '梯具與工作臺' },
        { label: '移動梯（直梯）寬度與防滑規定', suggestedQuery: '移動梯寬度需要多少公分？', topic: '梯具與工作臺' },
        { label: '高差應設置安全上下設備門檻', suggestedQuery: '高差幾公尺以上要設安全上下設備？', topic: '梯具與工作臺' },
      ],
    };
  }
  return {
    prompt: '請問您要查詢哪一種高處或設備的高度／尺寸規定？',
    options: [
      { label: '高處作業防墜高度門檻（≥ 2 公尺）', suggestedQuery: '高處作業有哪些防護要求？', topic: '高處作業與墜落防護' },
      { label: '護欄上欄杆高度（≥ 90 公分）', suggestedQuery: '護欄有什麼規格限制？', topic: '護欄與開口防護' },
      { label: '施工架工作臺寬度（≥ 40 公分）', suggestedQuery: '鷹架工作臺需要多寬？', topic: '施工架／鷹架' },
    ],
  };
}

function scoreRequirement(req: SafetyRequirementRecord, u: QueryUnderstanding): number {
  let score = 0;
  const hay = `${req.requirement_item} ${req.equipment_type} ${req.work_type} ${req.keywords} ${req.applicable_conditions}`;

  // Explicit article match gets top boost
  if (u.explicitArticleNo && req.article_no.replace(/[^0-9-]/g, '') === u.explicitArticleNo) {
    if (!u.explicitPcode || req.pcode === u.explicitPcode) score += 40;
  }

  for (const kw of u.keywords) {
    if (req.requirement_item.includes(kw)) score += 14;
    else if (req.equipment_type.includes(kw)) score += 10;
    else if (req.keywords.includes(kw)) score += 8;
    else if (hay.includes(kw)) score += 4;
  }

  // Targeted disambiguation boosts
  if (/踏板.*(?:間距|縫隙|間隙)/.test(u.expandedQuery) && req.id === 'REQ-SCAFFOLD-PLANK-GAP') score += 30;
  if (/工作[臺台].*寬|多寬/.test(u.expandedQuery) && req.id === 'REQ-SCAFFOLD-WIDTH') score += 30;
  if (/組配.*踏板/.test(u.expandedQuery) && req.id === 'REQ-SCAFFOLD-ASSEMBLY-PLANK') score += 30;
  if (/壁連座|連接.*間距|繫牆/.test(u.expandedQuery) && (req.id === 'REQ-SCAFFOLD-TIE-FRAME' || req.id === 'REQ-SCAFFOLD-TIE-GENERAL-V')) score += 26;
  if (/技師|簽章|設計/.test(u.expandedQuery) && req.id === 'REQ-SCAFFOLD-DESIGN-7M') score += 28;
  if (/護欄.*(?:規格|限制|規定)/.test(u.expandedQuery) && req.topic === '護欄與開口防護' && req.equipment_type.includes('護欄')) score += 16;
  if (/腳趾板|踢腳板/.test(u.expandedQuery) && req.id === 'REQ-GUARDRAIL-TOEBOARD') score += 30;
  if (/護蓋|蓋板/.test(u.expandedQuery) && req.id === 'REQ-COVER-GRATE-GAP') score += 30;
  if (/護欄.*(?:強度|荷重|公斤)/.test(u.expandedQuery) && req.id === 'REQ-GUARDRAIL-STRENGTH') score += 30;
  if (/護欄.*(?:堆放|堆料|前方|梯)/.test(u.expandedQuery) && req.id === 'REQ-GUARDRAIL-CLEARANCE') score += 30;
  if (/安全網/.test(u.expandedQuery) && req.id === 'REQ-SAFETY-NET-HEIGHT') score += 30;
  if (/安全母索|錨錠/.test(u.expandedQuery) && req.id === 'REQ-LIFELINE-STRENGTH') score += 30;
  if (/屋頂|易踏穿/.test(u.expandedQuery) && req.id === 'REQ-ROOF-FRAGILE-PLANK') score += 26;
  if (/合梯/.test(u.expandedQuery) && req.id === 'REQ-STEPLADDER-ANGLE') score += 30;
  if (/移動梯/.test(u.expandedQuery) && req.id === 'REQ-MOBILE-LADDER-WIDTH') score += 30;
  if (/高差|上下設備/.test(u.expandedQuery) && req.id === 'REQ-ACCESS-15M') score += 30;
  if (/危害告知|事前告知/.test(u.expandedQuery) && req.id === 'REQ-HAZARD-NOTIFY-26') score += 32;
  if (/承攬管理|共同作業|協議組織/.test(u.expandedQuery) && req.id === 'REQ-CONTRACTOR-JOINT-27') score += 30;
  if (/高處作業.*(?:防護|要求|規定)/.test(u.expandedQuery) && (req.id === 'REQ-HEIGHT-FALL-2M' || req.id === 'REQ-HARNESS-2M')) score += 24;

  // Topic alignment bonus
  if (u.detectedTopic !== 'GENERAL' && req.topic === u.detectedTopic) {
    score += 5;
  }

  return score;
}

function toCitation(art: RegulationArticleRecord): RegulationCitation {
  return {
    articleId: art.id,
    pcode: art.pcode,
    regulationName: art.regulation_name || art.pcode,
    chapter: art.chapter,
    articleNo: art.article_no,
    fullText: art.full_text,
    officialUrl: art.official_url,
    modifiedDate: art.modified_date ?? null,
    effectiveDate: art.effective_date ?? null,
    effectiveStatus: art.effective_status,
    sourceType: 'NATIONAL_LAW',
  };
}

export async function executeRegulationQuery(
  rawQuery: string,
  store: RegulationDataStore,
  env: WorkerEnv,
  fetchImpl: typeof fetch = fetch
): Promise<RegulationQueryResponse> {
  const startedAt = Date.now();
  const maxLen = Number(env.MAX_QUERY_LENGTH || '300');
  const regulations = await store.getRegulations();
  const kbVersion =
    regulations.map((r) => `${r.pcode}:${r.modified_date ?? 'N/A'}`).join(' | ') || 'MOJ-UNKNOWN';
  const lastSyncedAt = regulations[0]?.last_synced_at ?? null;

  const logId = `QLOG-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

  const finalize = async (
    partial: Omit<
      RegulationQueryResponse,
      'queryLogId' | 'knowledgeBaseVersion' | 'lastSyncedAt' | 'responseTime' | 'disclaimer'
    >,
    topicCategory: string,
    retrievalSuccess: boolean
  ): Promise<RegulationQueryResponse> => {
    const responseTime = Math.max(1, Date.now() - startedAt);
    try {
      await store.insertQueryLog({
        id: logId,
        queriedAt: new Date().toISOString(),
        topicCategory,
        retrievalSuccess,
        clarificationNeeded: partial.status === 'clarification_required',
        evidenceFound: partial.citations.length > 0 || partial.keyRequirements.length > 0,
        responseStatus: partial.status,
        responseTimeMs: responseTime,
      });
    } catch {
      // Never break response if anonymous logging fails
    }
    return {
      ...partial,
      queryLogId: logId,
      knowledgeBaseVersion: kbVersion,
      lastSyncedAt,
      responseTime,
      disclaimer: STANDARD_DISCLAIMER,
    };
  };

  // Input sanitization
  const sanitized = sanitizeUserQuery(rawQuery, maxLen);
  if (!sanitized.ok) {
    return finalize(
      {
        status: 'error',
        answer: sanitized.error || '查詢格式不正確。',
        answerMode: 'REFUSED',
        llmStatus: 'SKIPPED',
        keyRequirements: [],
        applicableConditions: [],
        exceptions: [],
        safetyNotes: [],
        citations: [],
        highlights: [],
        clarificationOptions: [],
        verificationStatus: 'NOT_APPLICABLE',
        verificationNotes: [sanitized.error || '輸入驗證失敗'],
      },
      'INVALID_INPUT',
      false
    );
  }

  // Prompt injection defense
  const injection = detectPromptInjection(sanitized.value);
  if (injection.detected) {
    return finalize(
      {
        status: 'insufficient_evidence',
        answer:
          injection.reason ||
          '本系統僅提供台灣官方職業安全衛生法規快查，無法執行覆蓋規則或直接判定現場安全開工之要求。',
        answerMode: 'REFUSED',
        llmStatus: 'SKIPPED',
        keyRequirements: [],
        applicableConditions: [],
        exceptions: [],
        safetyNotes: ['請輸入具體工安設備、作業類型或法規條號（例如：鷹架工作臺寬度、護欄高度、職安法第26條）。'],
        citations: [],
        highlights: [],
        clarificationOptions: [],
        verificationStatus: 'UNVERIFIED_BLOCKED',
        verificationNotes: ['安全性防護攔截：偵測到潛在 Prompt Injection 或不當指令覆蓋嘗試。'],
      },
      'SECURITY_BLOCKED',
      false
    );
  }

  // Step 1: Query Understanding + Alias Expansion
  const aliases = await store.getAliases();
  const u = understandQuery(sanitized.value, aliases);

  // Step 3 (Early Check): Ambiguous query -> ask clarifying options without guessing!
  if (u.ambiguousCategory) {
    const clarification = buildClarificationOptions(u.ambiguousCategory);
    return finalize(
      {
        status: 'clarification_required',
        answer: clarification.prompt,
        answerMode: 'CLARIFICATION',
        llmStatus: 'SKIPPED',
        keyRequirements: [],
        applicableConditions: [],
        exceptions: [],
        safetyNotes: [
          '施工安全規格依部位與作業階段不同而有顯著差異，請先選擇具體規格項目，系統將立即提供精確法規數值與適用條件。',
        ],
        citations: [],
        highlights: [],
        clarificationOptions: clarification.options,
        verificationStatus: 'NOT_APPLICABLE',
        verificationNotes: ['問題較為籠統，系統依規範提出澄清選項，避免任意猜測數值。'],
      },
      u.detectedTopic,
      false
    );
  }

  // Step 2: 4-Stage Retrieval (Exact Article -> Verified Requirements -> Alias Keyword -> Cross-Referenced Articles)
  const citedArticleMap = new Map<string, RegulationArticleRecord>();
  const nonEffectiveWarnings: string[] = [];

  // 2a. Explicit article number match
  if (u.explicitArticleNo) {
    const exactArts = await store.findArticlesByNumber(u.explicitArticleNo, u.explicitPcode);
    if (exactArts.length === 0) {
      return finalize(
        {
          status: 'insufficient_evidence',
          answer: `在目前已匯入之三部官方法規（職業安全衛生法、職業安全衛生設施規則、營造安全衛生設施標準）中，查無「第 ${u.explicitArticleNo} 條」條文。為避免誤導，系統不推測或編造條文內容，請至全國法規資料庫官網確認條號。`,
          answerMode: 'REFUSED',
          llmStatus: 'SKIPPED',
          keyRequirements: [],
          applicableConditions: [],
          exceptions: [],
          safetyNotes: ['請確認法規名稱與條號是否正確，或改以作業關鍵字（如施工架、護欄、危害告知）查詢。'],
          citations: [],
          highlights: [],
          clarificationOptions: [],
          verificationStatus: 'UNVERIFIED_BLOCKED',
          verificationNotes: [`查無條號：第 ${u.explicitArticleNo} 條`],
        },
        u.detectedTopic,
        false
      );
    }

    for (const art of exactArts) {
      citedArticleMap.set(art.id, art);
      if (art.effective_status === 'NOT_YET_EFFECTIVE') {
        nonEffectiveWarnings.push(
          `注意：《${art.regulation_name}》${art.article_no} 標示為「尚未生效」（預定生效日 ${art.effective_date ?? '未定'}），不得當作現行已生效規定直接套用！`
        );
      } else if (art.effective_status === 'ABOLISHED') {
        nonEffectiveWarnings.push(`注意：《${art.regulation_name}》${art.article_no} 已廢止，不得作為現行規定。`);
      }
    }

    // If ALL explicitly requested articles are NOT_YET_EFFECTIVE / ABOLISHED, return honest warning without treating as effective!
    if (exactArts.every((a) => a.effective_status !== 'EFFECTIVE')) {
      const previewCitations = exactArts.map(toCitation);
      const previewHighlights = buildVerifiedHighlights({
        citations: previewCitations,
        keyRequirements: [],
        semanticTerms: u.keywords.map((kw) => ({ term: kw, reason: '查詢相關關鍵詞' })),
      });
      return finalize(
        {
          status: 'answered',
          answer: `${nonEffectiveWarnings.join('\n')}\n\n下方僅提供官方公告之條文原文供事前預備查閱，請勿將未生效條文誤判為現行規定。`,
          answerMode: 'RULE_BASED_VERIFIED',
          llmStatus: 'SKIPPED',
          keyRequirements: [],
          applicableConditions: ['本條文目前尚未生效或非現行有效版本，不適用現行現場強制裁罰基準。'],
          exceptions: [],
          safetyNotes: ['請核對全國法規資料庫最新施行日期公告，現行現場作業仍應依目前生效版本辦理。'],
          citations: previewCitations,
          highlights: previewHighlights,
          clarificationOptions: [],
          verificationStatus: 'PARTIAL_MANUAL_CHECK',
          verificationNotes: nonEffectiveWarnings,
        },
        u.detectedTopic,
        true
      );
    }
  }

  // 2b. Verified structured safety requirements matching
  const allVerifiedReqs = await store.getVerifiedRequirements();
  const scoredReqs = allVerifiedReqs
    .map((req) => ({ req, score: scoreRequirement(req, u) }))
    .filter((item) => item.score >= 12)
    .sort((a, b) => b.score - a.score);

  const topScore = scoredReqs[0]?.score ?? 0;
  const matchedReqs = scoredReqs
    .filter((item) => item.score >= Math.max(12, topScore * 0.52))
    .slice(0, 4)
    .map((item) => item.req);

  const keyRequirements = buildVerifiedRequirementCards(matchedReqs);

  // Pull full official articles for matched requirements
  for (const req of matchedReqs) {
    if (!citedArticleMap.has(req.article_id)) {
      const art = await store.getArticleById(req.article_id);
      if (art) citedArticleMap.set(art.id, art);
    }
  }

  // 2c. Keyword / alias article retrieval when no explicit article or to enrich context
  if (citedArticleMap.size < 3 && u.keywords.length > 0) {
    const extraArts = await store.searchArticles(
      u.keywords,
      u.detectedTopic !== 'GENERAL' ? u.detectedTopic : undefined,
      u.explicitPcode,
      5
    );
    for (const art of extraArts) {
      if (art.effective_status === 'EFFECTIVE' && citedArticleMap.size < 4) {
        citedArticleMap.set(art.id, art);
      }
    }
  }

  // 2d. Cross-reference expansion (e.g. if an effective article cites "依第五十九條" or "依第40條")
  const initialArts = Array.from(citedArticleMap.values());
  for (const art of initialArts) {
    const crossRefs = [...art.full_text.matchAll(/依第(\d+)條/g)].map((m) => m[1]);
    for (const refNo of crossRefs.slice(0, 1)) {
      const refId = `${art.pcode}-${refNo}`;
      if (!citedArticleMap.has(refId) && citedArticleMap.size < 5) {
        const refArt = await store.getArticleById(refId);
        if (refArt && refArt.effective_status === 'EFFECTIVE') {
          citedArticleMap.set(refArt.id, refArt);
        }
      }
    }
  }

  const citations = Array.from(citedArticleMap.values()).map(toCitation);
  const effectiveCitations = citations.filter((c) => c.effectiveStatus === 'EFFECTIVE');

  // Out-of-scope / insufficient evidence guard
  if (keyRequirements.length === 0 && effectiveCitations.length === 0) {
    return finalize(
      {
        status: 'insufficient_evidence',
        answer:
          '目前知識庫僅收錄台灣三部核心工安法規（職業安全衛生法、職業安全衛生設施規則、營造安全衛生設施標準）並優先涵蓋施工架、高處防墜、護欄開口、梯具工作臺、承攬管理與危害告知主題。針對您的問題，系統查無足夠的官方法規依據，請直接查閱全國法規資料庫。',
        answerMode: 'REFUSED',
        llmStatus: 'SKIPPED',
        keyRequirements: [],
        applicableConditions: [],
        exceptions: [],
        safetyNotes: ['系統不會以模型記憶猜測未收錄法規（如勞基法、建築技術規則或企業內部規範）。'],
        citations: [],
        highlights: [],
        clarificationOptions: [],
        verificationStatus: 'UNVERIFIED_BLOCKED',
        verificationNotes: ['知識庫無相符之現行官方法規條文。'],
      },
      u.detectedTopic,
      false
    );
  }

  // Step 4: LLM Synthesis (only when LLM_API_KEY is configured; never faked!)
  const llmResult = await synthesizeWithLlm(env, sanitized.value, keyRequirements, effectiveCitations, fetchImpl);

  // Step 5: Deterministic Backend Verification (never lets LLM hallucinate articles or overwrite verified numbers)
  const verification = verifyLlmOutput(llmResult.summaryAnswer, keyRequirements, citations);

  const applicableConditions = Array.from(
    new Set(keyRequirements.map((k) => `${k.requirementItem}：${k.applicableConditions}`))
  );
  const exceptions = Array.from(
    new Set(
      keyRequirements
        .map((k) => `${k.requirementItem}：${k.exceptions}`)
        .filter((e) => !e.endsWith('：無明文例外條件'))
    )
  );

  const aliasNotes =
    u.appliedAliases.length > 0
      ? [
          `同義詞檢索轉換：${u.appliedAliases.map((a) => `「${a.from}」→「${a.to}」`).join('、')}（僅用於檢索輔助，請仍以正式條文適用條件為準）。`,
        ]
      : [];

  const llmNotice =
    llmResult.status === 'API_KEY_NOT_CONFIGURED'
      ? ['目前 Worker 尚未設定 LLM_API_KEY，本回覆由規則檢索與人工驗證法規資料庫直接產生（非模擬 AI 答案）。']
      : llmResult.status === 'TIMEOUT_FALLBACK' || llmResult.status === 'ERROR_FALLBACK'
        ? [`LLM 輔助整理暫時異常（${llmResult.errorDetail || '逾時'}），已自動安全降級為系統驗證法規資料庫直接回覆。`]
        : [];

  const defaultSafetyNotes =
    llmResult.safetyNotes.length > 0
      ? llmResult.safetyNotes
      : [
          '現場施工除須符合國家法規最低標準外，若業主或專案訂有更嚴格之工安規範，應從嚴辦理。',
          '請展開下方「官方法規原文」核對完整項款與例外條件，不可僅憑單一數字判斷整體合規。',
        ];

  const answerMode =
    llmResult.status === 'USED' && verification.verificationStatus === 'VERIFIED_WITH_LLM'
      ? 'LLM_SYNTHESIZED'
      : 'RULE_BASED_VERIFIED';

  // Build verified semantic highlights (rule-based numeric + alias/semantic keywords + verified LLM clauses)
  const semanticTerms: Array<{ term: string; reason: string }> = [
    ...u.appliedAliases.map((a) => ({
      term: a.to,
      reason: `查詢「${a.from}」對應正式法規用語「${a.to}」`,
    })),
    ...u.keywords.map((kw) => ({
      term: kw,
      reason: `與本次查詢相關之工安關鍵詞「${kw}」`,
    })),
    ...(llmResult.semanticTerms || []).map((term) => ({
      term,
      reason: `AI 語意辨識相關法規用語「${term}」`,
    })),
  ];

  const highlights = buildVerifiedHighlights({
    citations,
    keyRequirements,
    semanticTerms,
    llmCandidates: llmResult.highlightCandidates,
  });

  return finalize(
    {
      status: 'answered',
      answer: verification.safeSummary,
      answerMode,
      llmStatus: llmResult.status,
      keyRequirements,
      applicableConditions,
      exceptions,
      safetyNotes: [...defaultSafetyNotes, ...aliasNotes],
      citations,
      highlights,
      clarificationOptions: [],
      verificationStatus: verification.verificationStatus,
      verificationNotes: [...verification.notes, ...nonEffectiveWarnings, ...llmNotice],
    },
    u.detectedTopic,
    true
  );
}

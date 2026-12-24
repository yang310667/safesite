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
import { anonymizeQueryForLog, detectPromptInjection, sanitizeUserQuery } from '../security';
import { buildVerifiedRequirementCards, verifyLlmOutput } from './answerVerifier';
import { synthesizeWithLlm } from './llmClient';
import { buildVerifiedHighlights } from './semanticHighlighter';

/**
 * Layer 1: Structured Query Intent Understanding
 */
export interface QueryIntent {
  originalQuery: string;
  expandedQuery: string;
  appliedAliases: Array<{ from: string; to: string }>;
  explicitPcodes: string[];
  explicitArticleNo?: string;
  detectedTopic: string;
  workType: string | null;
  equipmentName: string | null;
  queryItem: string | null;
  applicableContext: string[];
  keywords: string[];
  hasNumericIntent: boolean;
  isMultiLawQuery: boolean;
  ambiguousCategory: 'SCAFFOLD_GENERIC' | 'GUARDRAIL_GENERIC' | 'LADDER_GENERIC' | 'HEIGHT_GENERIC' | null;
}

/**
 * Layer 2: Regulation Source Prioritization (never excludes other applicable laws)
 */
interface SourcePrioritization {
  prioritizedPcodes: string[];
  preferredChapterHints: string[];
}

const REGULATION_NAME_HINTS: Array<{ pcode: string; patterns: string[] }> = [
  { pcode: 'N0060014', patterns: ['營造安全衛生設施標準', '營造標準', '營造安全標準', 'N0060014'] },
  { pcode: 'N0060009', patterns: ['職業安全衛生設施規則', '職安設施規則', '設施規則', 'N0060009'] },
  { pcode: 'N0060001', patterns: ['職業安全衛生法', '職安法', 'N0060001'] },
];

const SPECIFIC_SCAFFOLD_TERMS = [
  '寬', '工作臺', '工作台', '踏板', '縫隙', '間隙', '間距', '護欄', '壁連座', '連接', '繫牆',
  '拉牆', '技師', '設計', '簽章', '7公尺', '七公尺', '組配', '拆除', '拆卸', '懸吊', '立柱',
  '單管', '框式', '施工構臺', '構臺', '板料',
];

const SPECIFIC_GUARDRAIL_TERMS = [
  '上欄杆', '中欄杆', '腳趾板', '踢腳板', '強度', '荷重', '公斤', '前方', '堆放', '物料',
  '鋼管', '直徑', '間距', '開口距離', '金屬網', '網目', '規格', '限制', '護蓋',
];

const SPECIFIC_LADDER_TERMS = [
  '移動梯', '直梯', '合梯', 'A字梯', '馬椅梯', '固定梯', '踏條', '護籠',
  '寬度', '角度', '75度', '頂板', '上下設備', '高差', '1.5',
];

const OUT_OF_SCOPE_PATTERNS: RegExp[] = [
  /勞動基準法|勞基法|加班費|特休假|育嬰留停|資遣費/,
  /建築技術規則|停車位|容積率|建蔽率/,
  /道路交通管理處罰條例|民法|刑法|所得稅法|消防法/,
];

const SPECIFIC_SAFETY_TERMS = [
  '施工架', '施工構臺', '構臺', '鷹架', '工作臺', '工作台', '踏板', '板料', '縫隙', '間隙',
  '壁連座', '繫牆', '單管', '框式', '組配', '拆卸', '簽章', '立柱', '懸吊式施工架',
  '護欄', '上欄杆', '中欄杆', '腳趾板', '踢腳板', '荷重', '開口', '護蓋', '柵條', '黃色',
  '堆放', '物料', '鋼管', '金屬網',
  '高處作業', '高處', '墜落', '安全帶', '全身背負式', '安全網', '攔截高度', '安全母索',
  '錨錠', '屋頂', '易踏穿', '防墜', '樓板', '邊緣',
  '上下設備', '高差', '移動梯', '合梯', '固定梯', '踏條', '護籠', '梯腳', '夾角', '頂板',
  '梯子', '梯具', '通道', '施工通道', '跨橋', '工作用階梯', '階梯', '樓梯', '扶手', '傾斜',
  '承攬', '承攬人', '再承攬', '原事業單位', '共同作業', '協議組織', '工作場所負責人',
  '進場管制', '連帶責任',
  '危害告知', '事前告知', '風險評估', '工作環境', '危害因素', '防災措施',
  '安全衛生工作守則', '工作守則', '勞工代表', '勞動檢查機構', '教育訓練', '安全衛生管理',
  '職業安全衛生', '職安', '營造',
];

const MEASURE_TERMS = ['寬度', '高度', '間距', '連接', '設計', '強度', '角度', '斜度', '淨距', '直徑', '前方', '板長'];

const DOMAIN_TERMS = [...SPECIFIC_SAFETY_TERMS, ...MEASURE_TERMS];

// Helper to parse Chinese numerals in cross-references like "依第五十九條" -> "59"
function chineseNumberToArabic(cn: string): string | null {
  const digits: Record<string, number> = {
    零: 0, 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9,
  };
  let total = 0;
  let current = 0;
  for (const ch of cn) {
    if (ch in digits) {
      current = digits[ch];
    } else if (ch === '百') {
      total += (current || 1) * 100;
      current = 0;
    } else if (ch === '十') {
      total += (current || 1) * 10;
      current = 0;
    } else {
      return null;
    }
  }
  total += current;
  return total > 0 ? String(total) : null;
}

/**
 * Layer 1: Query Intent Understanding & Semantic Alias Expansion
 */
export function analyzeQueryIntent(rawQuery: string, aliases: RegulationAliasRecord[]): QueryIntent {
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

  // Detect ALL explicitly mentioned regulations (supports cross-regulation queries!)
  const explicitPcodes: string[] = [];
  for (const hint of REGULATION_NAME_HINTS) {
    if (hint.patterns.some((p) => rawQuery.includes(p))) {
      explicitPcodes.push(hint.pcode);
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
    explicitPcodes.length === 0 && OUT_OF_SCOPE_PATTERNS.some((re) => re.test(rawQuery));
  const keywords =
    isOutOfScopeLaw || (!hasDomainTerm && !explicitArticleNo && explicitPcodes.length === 0)
      ? []
      : Array.from(new Set(DOMAIN_TERMS.filter((term) => expandedQuery.includes(term))));

  const hasNumericIntent =
    /(?:幾公分|幾公尺|多寬|多高|多少|幾度|幾公斤|寬度|高度|間距|縫隙|強度|距離|淨距|斜度|直徑|尺寸|規格|限制)/.test(
      rawQuery
    );

  // Detect 7-category Topic
  let detectedTopic = 'GENERAL';
  if (/危害告知|事前告知/.test(expandedQuery)) detectedTopic = '危害告知';
  else if (/承攬|協議組織|共同作業|原事業單位|連帶責任/.test(expandedQuery)) detectedTopic = '承攬管理';
  else if (/安全衛生工作守則|工作守則|勞工代表|安全衛生管理/.test(expandedQuery)) detectedTopic = '一般職安管理';
  else if (/施工架|施工構臺|構臺|壁連座/.test(expandedQuery)) detectedTopic = '施工架／鷹架';
  else if (/護欄|腳趾板|護蓋|開口/.test(expandedQuery)) detectedTopic = '護欄與開口防護';
  else if (/固定梯|移動梯|合梯|上下設備|梯具|梯子|通道|階梯|樓梯|扶手|跨橋/.test(expandedQuery)) {
    detectedTopic = '梯具與工作臺';
  } else if (/高處|墜落|安全帶|安全網|安全母索|屋頂|踏板/.test(expandedQuery)) {
    detectedTopic = '高處作業與墜落防護';
  }

  // Extract structured workType, equipmentName, queryItem & context
  let workType: string | null = null;
  if (/組配|拆卸|拆除/.test(expandedQuery)) workType = '施工架組配與拆除作業';
  else if (/屋頂|易踏穿/.test(expandedQuery)) workType = '屋頂作業';
  else if (/高處|墜落/.test(expandedQuery)) workType = '高處作業';
  else if (/共同作業|承攬/.test(expandedQuery)) workType = '承攬與共同作業';
  else if (/通行|通道|上下|階梯|固定梯|合梯|移動梯/.test(expandedQuery)) workType = '人員通行與上下作業';

  let equipmentName: string | null = null;
  const equipMatches = [
    '施工構臺', '懸吊式施工架', '施工架', '工作臺', '護欄', '腳趾板', '護蓋',
    '安全網', '安全母索', '安全帶', '固定梯', '移動梯', '合梯', '工作用階梯', '通道',
  ];
  for (const eq of equipMatches) {
    if (expandedQuery.includes(eq)) {
      equipmentName = eq;
      break;
    }
  }

  let queryItem: string | null = null;
  const itemMatches = ['寬度', '高度', '縫隙', '間距', '淨距', '夾角', '傾斜', '斜度', '強度', '荷重', '直徑', '例外', '程序', '責任'];
  for (const it of itemMatches) {
    if (expandedQuery.includes(it)) {
      queryItem = it;
      break;
    }
  }

  const applicableContext: string[] = [];
  if (/狹小空間/.test(expandedQuery)) applicableContext.push('狹小空間');
  if (/易踏穿/.test(expandedQuery)) applicableContext.push('易踏穿屋頂');
  if (/單管/.test(expandedQuery)) applicableContext.push('單管施工架');
  if (/框式/.test(expandedQuery)) applicableContext.push('框式施工架');
  if (/鋼管/.test(expandedQuery)) applicableContext.push('鋼管構造');
  if (/再承攬/.test(expandedQuery)) applicableContext.push('再承攬');
  if (/二公尺|2公尺/.test(expandedQuery)) applicableContext.push('高度二公尺以上');

  const isMultiLawQuery =
    explicitPcodes.length >= 2 ||
    /跨法規/.test(rawQuery) ||
    (/高處作業/.test(expandedQuery) && /防護|要求|規定/.test(expandedQuery)) ||
    (/屋頂/.test(expandedQuery) && /踏穿|防墜/.test(expandedQuery)) ||
    (/開口/.test(expandedQuery) && /樓板|邊緣/.test(expandedQuery) && /二公尺|2公尺/.test(expandedQuery));

  // Ambiguity detection (only when underspecified & no explicit article number)
  let ambiguousCategory: QueryIntent['ambiguousCategory'] = null;
  if (!explicitArticleNo) {
    const mentionsScaffold = /施工架|鷹架|腳手架/.test(rawQuery);
    const hasSpecificScaffold = SPECIFIC_SCAFFOLD_TERMS.some((t) => rawQuery.includes(t));
    const asksVagueNumber = /(?:幾公分|幾公尺|多少|多寬|多高|尺寸)/.test(rawQuery);
    if (mentionsScaffold && !hasSpecificScaffold && asksVagueNumber) {
      ambiguousCategory = 'SCAFFOLD_GENERIC';
    }

    const mentionsGuardrail = /護欄|安全欄杆/.test(rawQuery);
    const hasSpecificGuardrail = SPECIFIC_GUARDRAIL_TERMS.some((t) => rawQuery.includes(t));
    if (!ambiguousCategory && mentionsGuardrail && !hasSpecificGuardrail && /(?:幾公分|幾公尺|多高|尺寸)/.test(rawQuery)) {
      ambiguousCategory = 'GUARDRAIL_GENERIC';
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
    explicitPcodes,
    explicitArticleNo,
    detectedTopic,
    workType,
    equipmentName,
    queryItem,
    applicableContext,
    keywords,
    hasNumericIntent,
    isMultiLawQuery,
    ambiguousCategory,
  };
}

/**
 * Layer 2: Regulation Source Prioritization (prioritizes, never excludes)
 */
function selectPrioritizedSources(intent: QueryIntent): SourcePrioritization {
  if (intent.explicitPcodes.length > 0) {
    const remaining = ['N0060014', 'N0060009', 'N0060001'].filter(
      (p) => !intent.explicitPcodes.includes(p)
    );
    return {
      prioritizedPcodes: [...intent.explicitPcodes, ...remaining],
      preferredChapterHints: [],
    };
  }

  switch (intent.detectedTopic) {
    case '施工架／鷹架':
      return {
        prioritizedPcodes: ['N0060014', 'N0060009', 'N0060001'],
        preferredChapterHints: ['施工架', '施工構臺', '工作臺'],
      };
    case '護欄與開口防護':
      return {
        prioritizedPcodes: ['N0060014', 'N0060009', 'N0060001'],
        preferredChapterHints: ['工作場所', '防止墜落'],
      };
    case '高處作業與墜落防護':
      return {
        prioritizedPcodes: ['N0060014', 'N0060009', 'N0060001'],
        preferredChapterHints: ['工作場所', '防護具', '防止墜落'],
      };
    case '梯具與工作臺':
      return {
        prioritizedPcodes: ['N0060009', 'N0060014', 'N0060001'],
        preferredChapterHints: ['通路', '工作場所', '防止墜落'],
      };
    case '承攬管理':
    case '危害告知':
    case '一般職安管理':
      return {
        prioritizedPcodes: ['N0060001', 'N0060014', 'N0060009'],
        preferredChapterHints: ['安全衛生管理', '總則'],
      };
    default:
      return {
        prioritizedPcodes: ['N0060014', 'N0060009', 'N0060001'],
        preferredChapterHints: [],
      };
  }
}

function buildClarificationOptions(
  kind: NonNullable<QueryIntent['ambiguousCategory']>
): { prompt: string; options: ClarificationOption[] } {
  if (kind === 'SCAFFOLD_GENERIC') {
    return {
      prompt: '「施工架／鷹架」有多項不同部位的法定尺寸規格，請選擇您想查詢的項目，以避免套錯數值：',
      options: [
        { label: '工作臺寬度（≥ 40 公分）', suggestedQuery: '鷹架工作臺需要多寬？', topic: '施工架／鷹架' },
        { label: '踏板間縫隙上限（≤ 3 公分）', suggestedQuery: '施工架踏板間距有什麼規定？', topic: '施工架／鷹架' },
        { label: '護欄高度規格（≥ 90 公分）', suggestedQuery: '護欄上欄杆高度有什麼規定？', topic: '護欄與開口防護' },
        { label: '施工架與構造物連接間距（壁連座）', suggestedQuery: '框式施工架與構造物連接的壁連座間距是多少？', topic: '施工架／鷹架' },
        { label: '需技師簽章設計之高度門檻（≥ 7 公尺）', suggestedQuery: '高度幾公尺以上的施工架需要專任工程人員或技師簽章設計？', topic: '施工架／鷹架' },
      ],
    };
  }
  if (kind === 'GUARDRAIL_GENERIC') {
    return {
      prompt: '「護欄」同時包含上欄杆高度、中欄杆開口距離、腳趾板高度與前方淨空等不同尺寸，請選擇要查詢的規格：',
      options: [
        { label: '上欄杆高度（≥ 90 公分）', suggestedQuery: '護欄上欄杆高度應在幾公分以上？', topic: '護欄與開口防護' },
        { label: '上下欄杆及樓板開口距離（≤ 55 公分）', suggestedQuery: '護欄上欄杆、中欄杆與樓板面間上下開口距離應不大於幾公分？', topic: '護欄與開口防護' },
        { label: '腳趾板（踢腳板）高度（≥ 10 公分）', suggestedQuery: '護欄的腳趾板高度規定多少公分以上？', topic: '護欄與開口防護' },
        { label: '護欄前方禁止堆料距離（2 公尺內）', suggestedQuery: '護欄前方幾公尺內不得堆放物料或使用梯子？', topic: '護欄與開口防護' },
      ],
    };
  }
  if (kind === 'LADDER_GENERIC') {
    return {
      prompt: '梯具依「合梯」、「移動梯」與「固定梯／安全上下設備」有不同法規要求，請選擇您要查詢的類型：',
      options: [
        { label: '合梯（A字梯）夾角與禁令', suggestedQuery: '合梯使用有什麼角度與安全規定？', topic: '梯具與工作臺' },
        { label: '移動梯（直梯）寬度與防滑規定', suggestedQuery: '移動梯寬度應在多少公分以上？', topic: '梯具與工作臺' },
        { label: '固定梯與高差安全上下設備門檻', suggestedQuery: '作業場所高差超過幾公尺以上應設置安全上下設備？', topic: '梯具與工作臺' },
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

function scoreRequirement(req: SafetyRequirementRecord, u: QueryIntent): number {
  let score = 0;
  const hay = `${req.requirement_item} ${req.equipment_type} ${req.work_type} ${req.keywords} ${req.applicable_conditions}`;

  if (u.explicitArticleNo && req.article_no.replace(/[^0-9-]/g, '') === u.explicitArticleNo) {
    if (u.explicitPcodes.length === 0 || u.explicitPcodes.includes(req.pcode)) score += 45;
  }

  // Require at least one specific safety term (not just generic 寬度/高度) to prevent wrong-equipment false positives
  const specificMatched = u.keywords.some(
    (kw) => SPECIFIC_SAFETY_TERMS.includes(kw) && hay.includes(kw)
  );
  if (!specificMatched && score === 0) {
    return 0;
  }

  for (const kw of u.keywords) {
    if (req.requirement_item.includes(kw)) score += 14;
    else if (req.equipment_type.includes(kw)) score += 10;
    else if (req.keywords.includes(kw)) score += 8;
    else if (hay.includes(kw)) score += 4;
  }

  // Targeted disambiguation boosts
  if (/踏板.*(?:間距|縫隙|間隙)/.test(u.expandedQuery) && req.id === 'REQ-SCAFFOLD-PLANK-GAP') score += 32;
  if (/工作[臺台].*寬|多寬/.test(u.expandedQuery) && req.id === 'REQ-SCAFFOLD-WIDTH') score += 32;
  if (/立柱頂點|低於.*立柱/.test(u.expandedQuery) && req.id === 'REQ-SCAFFOLD-POST-TOP') score += 35;
  if (/組配|拆卸/.test(u.expandedQuery) && req.id === 'REQ-SCAFFOLD-ASSEMBLY-PLANK') score += 34;
  if (/框式|單管/.test(u.expandedQuery) && /壁連座|間距|連接/.test(u.expandedQuery) && req.id === 'REQ-SCAFFOLD-TIE-FRAME') {
    score += 36;
  } else if (/壁連座|連接.*間距|繫牆/.test(u.expandedQuery) && (req.id === 'REQ-SCAFFOLD-TIE-FRAME' || req.id === 'REQ-SCAFFOLD-TIE-GENERAL-V')) {
    score += 26;
  }
  if (/技師|簽章|設計|施工構臺/.test(u.expandedQuery) && req.id === 'REQ-SCAFFOLD-DESIGN-7M') score += 28;
  if (/護欄.*(?:規格|限制|規定)/.test(u.expandedQuery) && req.topic === '護欄與開口防護' && req.equipment_type.includes('護欄')) score += 16;
  if (/中欄杆|開口距離/.test(u.expandedQuery) && req.id === 'REQ-GUARDRAIL-OPENING-GAP') score += 34;
  if (/腳趾板|踢腳板/.test(u.expandedQuery) && req.id === 'REQ-GUARDRAIL-TOEBOARD') score += 32;
  if (/護蓋|蓋板|柵條/.test(u.expandedQuery) && req.id === 'REQ-COVER-GRATE-GAP') score += 32;
  if (/護欄.*(?:強度|荷重|公斤)/.test(u.expandedQuery) && req.id === 'REQ-GUARDRAIL-STRENGTH') score += 32;
  if (/護欄.*(?:堆放|堆料|前方|梯)/.test(u.expandedQuery) && req.id === 'REQ-GUARDRAIL-CLEARANCE') score += 34;
  if (/安全網/.test(u.expandedQuery) && req.id === 'REQ-SAFETY-NET-HEIGHT') score += 32;
  if (/安全母索|錨錠/.test(u.expandedQuery) && req.id === 'REQ-LIFELINE-STRENGTH') score += 32;
  if (/屋頂|易踏穿/.test(u.expandedQuery) && req.id === 'REQ-ROOF-FRAGILE-PLANK') score += 28;
  if (/合梯/.test(u.expandedQuery) && req.id === 'REQ-STEPLADDER-ANGLE') score += 32;
  if (/移動梯/.test(u.expandedQuery) && req.id === 'REQ-MOBILE-LADDER-WIDTH') score += 32;
  if (/高差|上下設備/.test(u.expandedQuery) && req.id === 'REQ-ACCESS-15M') score += 32;
  if (/危害告知|事前告知/.test(u.expandedQuery) && req.id === 'REQ-HAZARD-NOTIFY-26') score += 34;
  if (/承攬管理|共同作業|協議組織/.test(u.expandedQuery) && req.id === 'REQ-CONTRACTOR-JOINT-27') score += 32;
  if (/高處作業.*(?:防護|要求|規定)/.test(u.expandedQuery) && (req.id === 'REQ-HEIGHT-FALL-2M' || req.id === 'REQ-HARNESS-2M')) score += 26;

  if (u.detectedTopic !== 'GENERAL' && req.topic === u.detectedTopic) {
    score += 5;
  }

  return score;
}

/**
 * Layer 3: Lightweight Relevance Ranking for Retrieved Articles
 * Considers: keyword density, alias terms, topic alignment, source priority,
 * applicable context, linked verified requirements, and effective status.
 */
function scoreArticleRelevance(
  art: RegulationArticleRecord,
  intent: QueryIntent,
  sources: SourcePrioritization,
  matchedReqArticleIds: Set<string>
): number {
  let score = 0;

  // 1. Effective status priority
  if (art.effective_status === 'EFFECTIVE') score += 15;
  else score -= 30;

  // 2. Linked to an approved structured requirement
  if (matchedReqArticleIds.has(art.id)) score += 35;

  // 3. Keyword & alias density (rare/longer terms get higher weight)
  const text = art.full_text;
  const chapter = art.chapter || '';
  for (const kw of intent.keywords) {
    if (kw.length < 2) continue;
    const weight = kw.length >= 4 ? 14 : kw.length === 3 ? 10 : 6;
    if (text.includes(kw)) score += weight;
    if (chapter.includes(kw)) score += Math.ceil(weight * 0.5);
  }
  for (const al of intent.appliedAliases) {
    if (text.includes(al.to)) score += 8;
  }

  // 4. Applicable context alignment
  for (const ctx of intent.applicableContext) {
    if (text.includes(ctx)) score += 10;
  }

  // 5. Layer 2 source & chapter priority (soft bonus — never excludes other laws)
  const pcodeRank = sources.prioritizedPcodes.indexOf(art.pcode);
  if (pcodeRank === 0) score += 8;
  else if (pcodeRank === 1) score += 4;

  if (sources.preferredChapterHints.some((h) => chapter.includes(h))) {
    score += 6;
  }

  // 6. Topic tag match
  if (intent.detectedTopic !== 'GENERAL' && art.topic_tags.includes(intent.detectedTopic)) {
    score += 6;
  }

  // 7. Targeted domain precision anchors for high-frequency field articles
  if (/固定梯/.test(intent.expandedQuery) && art.id === 'N0060009-37') score += 45;
  if (/通道.*傾斜|架設.*通道/.test(intent.expandedQuery) && art.id === 'N0060009-36') score += 45;
  if (/工作用階梯|階梯.*寬度/.test(intent.expandedQuery) && art.id === 'N0060009-29') score += 45;
  if (/安全衛生工作守則|工作守則/.test(intent.expandedQuery) && art.id === 'N0060001-34') score += 45;
  if (/連帶責任|職業災害補償/.test(intent.expandedQuery) && art.id === 'N0060001-25') score += 45;
  if (/屋頂/.test(intent.expandedQuery) && /斜度|專人督導|跨法規/.test(intent.expandedQuery) && art.id === 'N0060014-18') score += 35;
  if (/屋頂/.test(intent.expandedQuery) && /易踏穿|踏板/.test(intent.expandedQuery) && art.id === 'N0060009-227') score += 35;
  if (/開口|邊緣/.test(intent.expandedQuery) && /樓板|二公尺|2公尺/.test(intent.expandedQuery) && art.id === 'N0060009-224') score += 32;
  if (/施工構臺/.test(intent.expandedQuery) && (art.id === 'N0060014-40' || art.id === 'N0060014-45')) score += 30;
  if (/鋼管/.test(intent.expandedQuery) && /護欄/.test(intent.expandedQuery) && art.id === 'N0060014-20') score += 30;
  if (/狹小空間/.test(intent.expandedQuery) && /踏板|木板|板長/.test(intent.expandedQuery) && art.id === 'N0060014-48') score += 30;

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
  const retentionDays = Math.max(7, Number(env.QUERY_LOG_RETENTION_DAYS || '90'));
  const regulations = await store.getRegulations();
  const kbVersion =
    regulations.map((r) => `${r.pcode}:${r.modified_date ?? 'N/A'}`).join(' | ') || 'MOJ-UNKNOWN';
  const lastSyncedAt = regulations[0]?.last_synced_at ?? null;

  const logId = `QLOG-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const anonymizedQuery = anonymizeQueryForLog(rawQuery);

  const finalize = async (
    partial: Omit<
      RegulationQueryResponse,
      'queryLogId' | 'knowledgeBaseVersion' | 'lastSyncedAt' | 'responseTime' | 'disclaimer'
    >,
    topicCategory: string,
    retrievalSuccess: boolean
  ): Promise<RegulationQueryResponse> => {
    const responseTime = Math.max(1, Date.now() - startedAt);
    const expiresAt = new Date(Date.now() + retentionDays * 24 * 60 * 60 * 1000).toISOString();
    try {
      await store.insertQueryLog({
        id: logId,
        queriedAt: new Date().toISOString(),
        topicCategory,
        anonymizedQuery,
        retrievedArticles: partial.citations.map((c) => c.articleId),
        retrievalSuccess,
        clarificationNeeded: partial.status === 'clarification_required',
        evidenceFound: partial.citations.length > 0 || partial.keyRequirements.length > 0,
        responseStatus: partial.status,
        responseTimeMs: responseTime,
        promptTokens: partial.tokenUsage?.promptTokens ?? 0,
        completionTokens: partial.tokenUsage?.completionTokens ?? 0,
        totalTokens: partial.tokenUsage?.totalTokens ?? 0,
        expiresAt,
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

  // =========================================================================
  // LAYER 1: Query Intent Understanding + Synonym / Alias Resolution
  // =========================================================================
  const aliases = await store.getAliases();
  const intent = analyzeQueryIntent(sanitized.value, aliases);

  // =========================================================================
  // LAYER 2: Regulation Source Prioritization (soft priority, never excludes)
  // =========================================================================
  const sources = selectPrioritizedSources(intent);

  const ragLayersMeta = {
    detectedTopic: intent.detectedTopic,
    workType: intent.workType,
    equipmentName: intent.equipmentName,
    prioritizedPcodes: sources.prioritizedPcodes,
    expandedRetrieval: false,
  };

  // Early ambiguity guard: ask clarifying options instead of guessing
  if (intent.ambiguousCategory) {
    const clarification = buildClarificationOptions(intent.ambiguousCategory);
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
        verificationNotes: ['第一層意圖辨識判定問題過於籠統，提出澄清選項以避免套錯法規數值。'],
        ragLayers: ragLayersMeta,
      },
      intent.detectedTopic,
      false
    );
  }

  // =========================================================================
  // LAYER 3: Multi-Stage Article Retrieval, Relevance Ranking & Expansion
  // =========================================================================
  const candidateArticleMap = new Map<string, RegulationArticleRecord>();
  const pinnedArticleIds = new Set<string>();
  const nonEffectiveWarnings: string[] = [];

  // 3a. Explicit article number match
  if (intent.explicitArticleNo) {
    const targetPcode = intent.explicitPcodes.length === 1 ? intent.explicitPcodes[0] : undefined;
    const exactArts = await store.findArticlesByNumber(intent.explicitArticleNo, targetPcode);
    if (exactArts.length === 0) {
      return finalize(
        {
          status: 'insufficient_evidence',
          answer: `在目前已匯入之三部官方法規（職業安全衛生法、職業安全衛生設施規則、營造安全衛生設施標準）中，查無「第 ${intent.explicitArticleNo} 條」條文。為避免誤導，系統不推測或編造條文內容，請至全國法規資料庫官網確認條號。`,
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
          verificationNotes: [`查無條號：第 ${intent.explicitArticleNo} 條`],
          ragLayers: ragLayersMeta,
        },
        intent.detectedTopic,
        false
      );
    }

    for (const art of exactArts) {
      candidateArticleMap.set(art.id, art);
      pinnedArticleIds.add(art.id);
      if (art.effective_status === 'NOT_YET_EFFECTIVE') {
        nonEffectiveWarnings.push(
          `注意：《${art.regulation_name}》${art.article_no} 標示為「尚未生效」（預定生效日 ${art.effective_date ?? '未定'}），不得當作現行已生效規定直接套用！`
        );
      } else if (art.effective_status === 'ABOLISHED') {
        nonEffectiveWarnings.push(`注意：《${art.regulation_name}》${art.article_no} 已廢止，不得作為現行規定。`);
      }
    }

    if (exactArts.every((a) => a.effective_status !== 'EFFECTIVE')) {
      const previewCitations = exactArts.map(toCitation);
      const previewHighlights = buildVerifiedHighlights({
        citations: previewCitations,
        keyRequirements: [],
        semanticTerms: intent.keywords.map((kw) => ({ term: kw, reason: '查詢相關關鍵詞' })),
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
          ragLayers: ragLayersMeta,
        },
        intent.detectedTopic,
        true
      );
    }
  }

  // 3b. Approved structured safety requirements matching (NEVER includes pending/rejected/outdated!)
  const allVerifiedReqs = await store.getVerifiedRequirements();
  const scoredReqs = allVerifiedReqs
    .map((req) => ({ req, score: scoreRequirement(req, intent) }))
    .filter((item) => item.score >= 12)
    .sort((a, b) => b.score - a.score);

  const topScore = scoredReqs[0]?.score ?? 0;
  const matchedReqs = scoredReqs
    .filter((item) => item.score >= Math.max(12, topScore * 0.52))
    .slice(0, 4)
    .map((item) => item.req);

  const keyRequirements = buildVerifiedRequirementCards(matchedReqs);
  const matchedReqArticleIds = new Set(matchedReqs.map((r) => r.article_id));

  for (const req of matchedReqs) {
    if (!candidateArticleMap.has(req.article_id)) {
      const art = await store.getArticleById(req.article_id);
      if (art) {
        candidateArticleMap.set(art.id, art);
        pinnedArticleIds.add(art.id);
      }
    }
  }

  // 3c. Narrowed candidate retrieval -> prioritized source search -> automatic broad expansion if insufficient
  if (intent.keywords.length > 0) {
    // Prefer specific safety domain nouns over generic measure words (寬度/高度) so SQL LIMIT doesn't drop exact hits
    const specificSearchKws = intent.keywords.filter((kw) => SPECIFIC_SAFETY_TERMS.includes(kw));
    const searchKws = specificSearchKws.length > 0 ? specificSearchKws : intent.keywords;

    const primaryPcode =
      intent.explicitPcodes.length === 1
        ? intent.explicitPcodes[0]
        : !intent.isMultiLawQuery
          ? sources.prioritizedPcodes[0]
          : undefined;
    const topicFilter =
      intent.detectedTopic !== 'GENERAL' &&
      intent.detectedTopic !== '一般職安管理' &&
      !intent.isMultiLawQuery
        ? intent.detectedTopic
        : undefined;

    const firstPass = await store.searchArticles(searchKws, topicFilter, primaryPcode, 25);
    for (const art of firstPass) {
      if (art.effective_status === 'EFFECTIVE' && !candidateArticleMap.has(art.id)) {
        candidateArticleMap.set(art.id, art);
      }
    }

    // Broaden without topic filter (still honoring prioritized source first) when results are thin
    if (candidateArticleMap.size < 4 && primaryPcode) {
      const pcodePass = await store.searchArticles(searchKws, undefined, primaryPcode, 25);
      for (const art of pcodePass) {
        if (art.effective_status === 'EFFECTIVE' && !candidateArticleMap.has(art.id)) {
          candidateArticleMap.set(art.id, art);
        }
      }
    }

    // Broaden search across ALL 3 laws without topic restriction if initial results are thin or multi-law!
    if (candidateArticleMap.size < 3 || intent.isMultiLawQuery) {
      ragLayersMeta.expandedRetrieval = true;
      const expandedPass = await store.searchArticles(searchKws, undefined, undefined, 30);
      for (const art of expandedPass) {
        if (art.effective_status === 'EFFECTIVE' && !candidateArticleMap.has(art.id)) {
          candidateArticleMap.set(art.id, art);
        }
      }
    }
  }

  // 3d. Score & rank all candidates with multi-law diversity preservation
  const rankedCandidates = Array.from(candidateArticleMap.values())
    .map((art) => ({
      art,
      score:
        scoreArticleRelevance(art, intent, sources, matchedReqArticleIds) +
        (pinnedArticleIds.has(art.id) ? 50 : 0),
    }))
    .sort((a, b) => b.score - a.score);

  const selectedArticles: RegulationArticleRecord[] = [];
  const selectedIds = new Set<string>();
  const maxSelected = intent.isMultiLawQuery ? 5 : 4;

  // Pick top-ranked articles; if multi-law query, guarantee at least 1 top effective article per relevant pcode
  if (intent.isMultiLawQuery) {
    const targetPcodes =
      intent.explicitPcodes.length >= 2 ? intent.explicitPcodes : sources.prioritizedPcodes.slice(0, 2);
    for (const pc of targetPcodes) {
      const bestForLaw = rankedCandidates.find(
        (c) => c.art.pcode === pc && c.art.effective_status === 'EFFECTIVE' && !selectedIds.has(c.art.id)
      );
      if (bestForLaw && selectedArticles.length < maxSelected) {
        selectedArticles.push(bestForLaw.art);
        selectedIds.add(bestForLaw.art.id);
      }
    }
  }

  for (const item of rankedCandidates) {
    if (selectedArticles.length >= maxSelected) break;
    if (!selectedIds.has(item.art.id)) {
      selectedArticles.push(item.art);
      selectedIds.add(item.art.id);
    }
  }

  // 3e. Cross-reference expansion (both Arabic "依第59條" and Chinese "依第五十九條")
  for (const art of [...selectedArticles]) {
    if (selectedArticles.length >= 5) break;
    const arabicRefs = [...art.full_text.matchAll(/依第(\d+)條/g)].map((m) => m[1]);
    const cnRefs = [...art.full_text.matchAll(/依第([一二三四五六七八九十百]+)條/g)]
      .map((m) => chineseNumberToArabic(m[1]))
      .filter((n): n is string => Boolean(n));
    for (const refNo of [...arabicRefs, ...cnRefs].slice(0, 1)) {
      const refId = `${art.pcode}-${refNo}`;
      if (!selectedIds.has(refId) && selectedArticles.length < 5) {
        const refArt = await store.getArticleById(refId);
        if (refArt && refArt.effective_status === 'EFFECTIVE') {
          selectedArticles.push(refArt);
          selectedIds.add(refArt.id);
        }
      }
    }
  }

  const citations = selectedArticles.map(toCitation);
  const effectiveCitations = citations.filter((c) => c.effectiveStatus === 'EFFECTIVE');

  // Out-of-scope / insufficient evidence guard
  if (keyRequirements.length === 0 && effectiveCitations.length === 0) {
    return finalize(
      {
        status: 'insufficient_evidence',
        answer:
          '目前知識庫僅收錄台灣三部核心工安法規（職業安全衛生法、職業安全衛生設施規則、營造安全衛生設施標準）。針對您的問題，系統查無足夠的官方法規依據，為確保正確性不進行推測，請直接查閱全國法規資料庫。',
        answerMode: 'REFUSED',
        llmStatus: 'SKIPPED',
        keyRequirements: [],
        applicableConditions: [],
        exceptions: [],
        safetyNotes: ['系統不會以模型記憶猜測未收錄法規（如勞基法、建築技術規則、消防法或企業內部規範）。'],
        citations: [],
        highlights: [],
        clarificationOptions: [],
        verificationStatus: 'UNVERIFIED_BLOCKED',
        verificationNotes: ['知識庫無相符之現行官方法規條文。'],
        ragLayers: ragLayersMeta,
      },
      intent.detectedTopic,
      false
    );
  }

  // =========================================================================
  // LAYER 4: LLM Answer Generation + Strict Backend Verification + Highlights
  // =========================================================================
  const llmResult = await synthesizeWithLlm(
    env,
    sanitized.value,
    keyRequirements,
    effectiveCitations,
    fetchImpl
  );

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
    intent.appliedAliases.length > 0
      ? [
          `同義詞檢索轉換：${intent.appliedAliases.map((a) => `「${a.from}」→「${a.to}」`).join('、')}（僅用於檢索輔助，請仍以正式條文適用條件為準）。`,
        ]
      : [];

  const llmNotice =
    llmResult.status === 'API_KEY_NOT_CONFIGURED'
      ? ['目前 Worker 尚未設定 LLM_API_KEY，本回覆由分層規則檢索與人工驗證法規資料庫直接產生（非模擬 AI 答案）。']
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

  const semanticTerms: Array<{ term: string; reason: string }> = [
    ...intent.appliedAliases.map((a) => ({
      term: a.to,
      reason: `查詢「${a.from}」對應正式法規用語「${a.to}」`,
    })),
    ...intent.keywords.map((kw) => ({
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
      tokenUsage: llmResult.tokenUsage,
      ragLayers: ragLayersMeta,
    },
    intent.detectedTopic,
    true
  );
}

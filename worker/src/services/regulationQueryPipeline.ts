import {
  isArticleCurrentlyActive,
  normalizeArticleStatus,
  type ArticleComparisonDiff,
  type ClarificationOption,
  type KeyRequirementCard,
  type QueryIntentType,
  type QueryMode,
  type RegulationAliasRecord,
  type RegulationArticleRecord,
  type RegulationCitation,
  type RegulationQueryResponse,
  type SafetyRequirementRecord,
  type WorkerEnv,
} from '../types';
import type { RegulationDataStore } from '../repositories/regulationRepository';
import { STANDARD_DISCLAIMER } from '../constants';
import { anonymizeQueryForLog, detectPromptInjection, sanitizeUserQuery } from '../security';
import { buildVerifiedRequirementCards, verifyLlmOutput } from './answerVerifier';
import { analyzeDay7Intent, type Day7IntentAnalysis } from './intentAnalyzer';
import { synthesizeWithLlm } from './llmClient';
import {
  buildNoDirectRuleAnswer,
  computeArticleIntentAdjustment,
  computeRequirementIntentAdjustment,
  evaluateDirectMatchCoverage,
  needsSecondPassRetrieval,
  pruneIrrelevantRankedArticles,
} from './ragPrecisionEngine';
import { buildVerifiedHighlights } from './semanticHighlighter';
import {
  computeDynamicReformStatus,
  computeOfficialTextDiff,
  resolveAsOfDate,
} from './reformService';
import {
  buildArticleComparisonDiff,
  filterScheduleEntriesByTime,
  scheduleEntryToKeyRequirementCard,
  scoreScheduleEntryForQuery,
  verifyCrossLawReferences,
} from './scheduleAndCrossLawService';

export interface RegulationQueryOptions {
  asOfDate?: string;
  queryMode?: QueryMode;
}

/**
 * Layer 1: Structured Query Intent Understanding (Day 5 Phase 2 — 6 Intent Types)
 */
export interface QueryIntent {
  originalQuery: string;
  expandedQuery: string;
  appliedAliases: Array<{ from: string; to: string }>;
  explicitPcodes: string[];
  explicitArticleNo?: string;
  intentType: QueryIntentType;
  subClauses: string[];
  detectedTopic: string;
  workType: string | null;
  equipmentName: string | null;
  queryItem: string | null;
  applicableContext: string[];
  keywords: string[];
  hasNumericIntent: boolean;
  isMultiLawQuery: boolean;
  isFallProtectionSubstitutionScenario: boolean;
  ambiguousCategory: 'SCAFFOLD_GENERIC' | 'GUARDRAIL_GENERIC' | 'LADDER_GENERIC' | 'HEIGHT_GENERIC' | null;
  day7Intent: Day7IntentAnalysis;
}

interface SourcePrioritization {
  prioritizedPcodes: string[];
  preferredChapterHints: string[];
}

const REGULATION_NAME_HINTS: Array<{ pcode: string; patterns: string[] }> = [
  { pcode: 'N0060014', patterns: ['營造安全衛生設施標準', '營造標準', '營造安全標準', 'N0060014'] },
  { pcode: 'N0060009', patterns: ['職業安全衛生設施規則', '職安設施規則', '設施規則', 'N0060009'] },
  { pcode: 'N0060001', patterns: ['職業安全衛生法', '職安法', 'N0060001'] },
  { pcode: 'N0060002', patterns: ['職業安全衛生法施行細則', '職安法施行細則', '施行細則', 'N0060002'] },
  { pcode: 'N0060027', patterns: ['職業安全衛生管理辦法', '職安管理辦法', '管理辦法', 'N0060027'] },
  { pcode: 'N0060010', patterns: ['職業安全衛生教育訓練規則', '教育訓練規則', '職安訓練規則', 'N0060010'] },
  { pcode: 'N0060033', patterns: ['勞工作業環境監測實施辦法', '作業環境監測實施辦法', 'N0060033'] },
];

const SPECIFIC_SCAFFOLD_TERMS = [
  '寬', '工作臺', '工作台', '踏板', '縫隙', '間隙', '間距', '間隔', '護欄', '壁連座', '連接', '繫牆',
  '拉牆', '技師', '設計', '簽章', '7公尺', '七公尺', '組配', '拆除', '拆卸', '懸吊', '立柱',
  '單管', '框式', '施工構臺', '構臺', '板料', '上下設備', '步行', '距離',
];

const SPECIFIC_GUARDRAIL_TERMS = [
  '上欄杆', '中欄杆', '腳趾板', '踢腳板', '強度', '荷重', '公斤', '前方', '堆放', '物料',
  '鋼管', '直徑', '間距', '開口距離', '金屬網', '網目', '規格', '限制', '護蓋',
  '沒有護欄', '未設護欄', '無護欄', '安全帶', '平台',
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
  '堆放', '物料', '鋼管', '金屬網', '杆柱', '洞口', '柵狀',
  '高處作業', '高處', '墜落', '安全帶', '全身背負式', '安全網', '攔截高度', '安全母索',
  '水平安全母索', '垂直安全母索', '母索', '生命線', '錨錠', '錨錠點', '支柱', '屋頂', '易踏穿', '防墜', '樓板', '邊緣', '平台',
  '吊掛', '吊運', '起重機', '起重機具', '吊車', '天車', '塔吊', '吊鉤', '吊具', '鉤環', '防滑舌片',
  '過捲', '過捲預防裝置', '吊鏈', '鋼索', '纖維索', '吊帶', '吊耳', '捲揚機', '安全係數', '素線截斷',
  '局限空間', '密閉空間', '缺氧', '氧氣', '通風換氣', '進入許可', '入槽', '槽桶', '測定儀器', '連續確認', '緊急救援',
  '臨時用電', '臨時電', '漏電斷路器', 'ELCB', '感電', '交流電焊機', '電焊機', '電焊', '自動電擊防止裝置',
  '高壓電路', '特高壓', '活線', '接近界限', '配電盤', '分電箱', '檢電', '停電', '攜帶型電燈', '絕緣用防護裝備',
  '上下設備', '高差', '移動梯', '合梯', '固定梯', '踏條', '護籠', '梯腳', '夾角', '頂板',
  '梯子', '梯具', '通道', '施工通道', '跨橋', '工作用階梯', '階梯', '樓梯', '扶手', '傾斜',
  '承攬', '承攬人', '承攬商', '再承攬', '原事業單位', '共同作業', '協議組織', '工作場所負責人',
  '進場管制', '連帶責任', '同一區域', '不同工項',
  '危害告知', '事前告知', '風險評估', '工作環境', '危害因素', '防災措施',
  '安全衛生工作守則', '工作守則', '勞工代表', '勞動檢查機構', '安全衛生管理',
  '職業安全衛生管理人員', '業務主管', '管理師', '管理員', '自動檢查', '管理計畫',
  '安全衛生委員會', '教育訓練', '在職教育訓練', '一般安全衛生教育訓練', '回訓', '時數',
  '職業安全衛生', '職安', '營造', '2027', '新制', '新規定', '明年元旦', '元旦', '事前通報',
  '危險作業', '作業前通報', '作業環境監測', '矽甲烷', '四氫化矽', '熱媒油', 'LOTO', '附表',
];

const MEASURE_TERMS = ['寬度', '高度', '間距', '間隔', '連接', '設計', '強度', '角度', '斜度', '淨距', '直徑', '前方', '板長', '時數', '厚度', '壁厚', '距離', '伏特', '毫安培', '濃度', '保存', '年限', '安全係數'];

const DOMAIN_TERMS = [...SPECIFIC_SAFETY_TERMS, ...MEASURE_TERMS];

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
 * Layer 1: Query Intent Classification (6 intent types) + Semantic Alias Expansion
 */
export function analyzeQueryIntent(rawQuery: string, aliases: RegulationAliasRecord[]): QueryIntent {
  const day7Intent = analyzeDay7Intent(rawQuery);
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
  for (const syn of day7Intent.expandedSynonyms) {
    if (!appliedAliases.some((a) => a.from === syn.from && a.to === syn.to)) {
      appliedAliases.push(syn);
    }
    if (!expandedQuery.includes(syn.to)) {
      expandedQuery += ` ${syn.to}`;
    }
  }

  // Recognize implicit field concepts generically (without hardcoding answers)
  if (/(?:兩家|二家|多家|兩個以上|二個以上).*承攬|(?:同一區域|同區|同時).*不同工項/.test(rawQuery)) {
    if (!expandedQuery.includes('共同作業')) expandedQuery += ' 共同作業 協議組織 危害告知';
  }
  if (/(?:三公尺|3公尺|兩公尺|2公尺|高處|平台).*(?:沒有|未設|無).*護欄/.test(rawQuery)) {
    if (!expandedQuery.includes('高處作業')) expandedQuery += ' 高處作業 墜落 防墜 安全帶';
  }

  const explicitPcodes: string[] = [];
  // Match longest regulation names first so "職業安全衛生法施行細則" does not falsely trigger "職業安全衛生法" (N0060001)
  const sortedHintEntries = REGULATION_NAME_HINTS.flatMap((hint) =>
    hint.patterns.map((pattern) => ({ pcode: hint.pcode, pattern }))
  ).sort((a, b) => b.pattern.length - a.pattern.length);

  let remainingQueryForHints = rawQuery;
  for (const entry of sortedHintEntries) {
    if (remainingQueryForHints.includes(entry.pattern)) {
      if (!explicitPcodes.includes(entry.pcode)) {
        explicitPcodes.push(entry.pcode);
      }
      remainingQueryForHints = remainingQueryForHints.split(entry.pattern).join(' ');
    }
  }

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
    /(?:幾公分|幾公尺|多寬|多高|多少|幾度|幾公斤|幾小時|寬度|高度|間距|縫隙|強度|距離|淨距|斜度|直徑|尺寸|規格|限制|最小|最大|時數)/.test(
      rawQuery
    );

  const isFallProtectionSubstitutionScenario =
    /(?:沒有|未設|無).*護欄/.test(rawQuery) && /安全帶/.test(rawQuery);

  // Split multi-item conjunction clauses generically
  const subClauses = rawQuery
    .split(/[與及和、，,]|以及/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);

  // Classify into 6 canonical Day 5 intent types
  let intentType: QueryIntentType = 'SINGLE_NUMERIC';
  if (explicitArticleNo) {
    intentType = 'RAW_ARTICLE';
  } else if (
    /(?:承攬|再承攬|原事業單位|共同作業|協議組織)/.test(expandedQuery) &&
    /(?:責任|義務|危害告知|管理|同一區域|兩家|二家|不同工項)/.test(rawQuery)
  ) {
    intentType = 'CONTRACTOR_LIABILITY';
  } else if (
    isFallProtectionSubstitutionScenario ||
    (/(?:可以嗎|合法嗎|合規嗎|可以開工|一定要|免設|不用設|需要嗎|算不算)/.test(rawQuery) &&
      /(?:沒有|未設|但|只有|已經|已穿|已戴|堆放)/.test(rawQuery))
  ) {
    intentType = /(?:可以嗎|合法嗎|合規嗎|可以開工)/.test(rawQuery)
      ? 'COMPLIANCE_DOUBT'
      : 'FIELD_SCENARIO';
  } else if (
    /(?:沒有|未設|已穿|已戴|現場|平台).*(?:但|卻|已)/.test(rawQuery)
  ) {
    intentType = 'FIELD_SCENARIO';
  } else if (
    subClauses.length >= 2 &&
    subClauses.filter((sc) =>
      /(?:寬|高|間距|縫隙|角度|斜度|強度|荷重|直徑|淨距|護欄|踏板|危害告知|協議組織|管理責任|時數)/.test(sc)
    ).length >= 2
  ) {
    intentType = 'MULTI_REQUIREMENT';
  } else if (/(?:可以嗎|合法嗎|合規嗎|違規嗎|絕對不能)/.test(rawQuery)) {
    intentType = 'COMPLIANCE_DOUBT';
  } else if (hasNumericIntent) {
    intentType = 'SINGLE_NUMERIC';
  } else {
    intentType = 'FIELD_SCENARIO';
  }

  // Detect Topic
  let detectedTopic = 'GENERAL';
  if (isFallProtectionSubstitutionScenario) detectedTopic = '高處作業與墜落防護';
  else if (/安全母索|母索|生命線|錨錠點/.test(expandedQuery)) detectedTopic = '高處作業與墜落防護';
  else if (/吊掛|吊運|起重機|吊鉤|防滑舌片|過捲|吊鏈|鋼索.*截斷|纖維索|捲揚機/.test(expandedQuery)) detectedTopic = '吊掛作業';
  else if (/局限空間|缺氧|氧氣.*濃度|通風換氣|進入許可|槽桶/.test(expandedQuery)) detectedTopic = '局限空間';
  else if (/臨時用電|漏電斷路器|感電|交流電焊機|自動電擊防止|高壓電路|特高壓|活線|檢電/.test(expandedQuery)) detectedTopic = '臨時用電';
  else if (/教育訓練|回訓|在職訓練|一般安全衛生教育/.test(expandedQuery)) detectedTopic = '一般職安管理';
  else if (/安全衛生管理人員|管理辦法|自動檢查|管理計畫|安全衛生委員會/.test(expandedQuery)) detectedTopic = '一般職安管理';
  else if (/危害告知|事前告知/.test(expandedQuery) && !/共同作業|協議組織|管理責任/.test(expandedQuery)) detectedTopic = '危害告知';
  else if (/承攬|協議組織|共同作業|原事業單位|連帶責任/.test(expandedQuery)) detectedTopic = '承攬管理';
  else if (/安全衛生工作守則|工作守則|勞工代表|安全衛生管理/.test(expandedQuery)) detectedTopic = '一般職安管理';
  else if (/施工架|施工構臺|構臺|壁連座/.test(expandedQuery)) detectedTopic = '施工架／鷹架';
  else if (/護欄|腳趾板|護蓋|開口/.test(expandedQuery)) detectedTopic = '護欄與開口防護';
  else if (/固定梯|移動梯|合梯|上下設備|梯具|梯子|通道|階梯|樓梯|扶手|跨橋/.test(expandedQuery)) {
    detectedTopic = '梯具與工作臺';
  } else if (/高處|墜落|安全帶|安全網|安全母索|屋頂|踏板/.test(expandedQuery)) {
    detectedTopic = '高處作業與墜落防護';
  }

  let workType: string | null = null;
  if (/組配|拆卸|拆除/.test(expandedQuery)) workType = '施工架組配與拆除作業';
  else if (/屋頂|易踏穿/.test(expandedQuery)) workType = '屋頂作業';
  else if (isFallProtectionSubstitutionScenario || /高處|墜落/.test(expandedQuery)) workType = '高處作業';
  else if (/共同作業|承攬/.test(expandedQuery)) workType = '承攬與共同作業';
  else if (/通行|通道|上下|階梯|固定梯|合梯|移動梯/.test(expandedQuery)) workType = '人員通行與上下作業';

  let equipmentName: string | null = null;
  const equipMatches = [
    '施工構臺', '懸吊式施工架', '施工架', '工作臺', '安全帶', '護欄', '腳趾板', '護蓋',
    '安全網', '安全母索', '固定梯', '移動梯', '合梯', '工作用階梯', '通道',
  ];
  for (const eq of equipMatches) {
    if (expandedQuery.includes(eq)) {
      equipmentName = eq;
      break;
    }
  }

  let queryItem: string | null = null;
  const itemMatches = ['寬度', '高度', '縫隙', '間距', '淨距', '夾角', '傾斜', '斜度', '強度', '荷重', '直徑', '時數', '例外', '程序', '責任'];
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
  if (/二公尺|2公尺|三公尺|3公尺/.test(expandedQuery)) applicableContext.push('高度二公尺以上');
  if (isFallProtectionSubstitutionScenario) applicableContext.push('未設護欄但佩掛安全帶');

  const isMultiLawQuery =
    explicitPcodes.length >= 2 ||
    isFallProtectionSubstitutionScenario ||
    /跨法規/.test(rawQuery) ||
    (/高處作業/.test(expandedQuery) && /防護|要求|規定/.test(expandedQuery)) ||
    (/屋頂/.test(expandedQuery) && /踏穿|防墜/.test(expandedQuery)) ||
    (/開口/.test(expandedQuery) && /樓板|邊緣/.test(expandedQuery) && /二公尺|2公尺/.test(expandedQuery));

  // Ambiguity detection (only when underspecified & no explicit article number)
  let ambiguousCategory: QueryIntent['ambiguousCategory'] = null;
  if (!explicitArticleNo && !isFallProtectionSubstitutionScenario) {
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
    intentType,
    subClauses,
    detectedTopic,
    workType,
    equipmentName,
    queryItem,
    applicableContext,
    keywords,
    hasNumericIntent,
    isMultiLawQuery,
    isFallProtectionSubstitutionScenario,
    ambiguousCategory,
    day7Intent,
  };
}

/**
 * Layer 2: Regulation Source Prioritization (prioritizes, never excludes)
 */
function selectPrioritizedSources(intent: QueryIntent): SourcePrioritization {
  const allPcodes = ['N0060014', 'N0060009', 'N0060001', 'N0060002', 'N0060027', 'N0060010'];
  if (intent.explicitPcodes.length > 0) {
    return {
      prioritizedPcodes: [...intent.explicitPcodes, ...allPcodes.filter((p) => !intent.explicitPcodes.includes(p))],
      preferredChapterHints: [],
    };
  }

  if (/教育訓練|回訓|在職訓練|時數/.test(intent.expandedQuery)) {
    return {
      prioritizedPcodes: ['N0060010', 'N0060001', 'N0060002', 'N0060027', 'N0060014', 'N0060009'],
      preferredChapterHints: ['教育訓練', '在職'],
    };
  }
  if (/管理人員|管理辦法|業務主管|管理師|自動檢查|管理計畫|安全衛生委員會/.test(intent.expandedQuery)) {
    return {
      prioritizedPcodes: ['N0060027', 'N0060001', 'N0060002', 'N0060014', 'N0060009', 'N0060010'],
      preferredChapterHints: ['安全衛生組織', '管理人員', '自動檢查'],
    };
  }
  if (/施行細則|共同作業.*定義|協議組織.*事項|立即發生危險之虞/.test(intent.expandedQuery)) {
    return {
      prioritizedPcodes: ['N0060002', 'N0060001', 'N0060027', 'N0060014', 'N0060009', 'N0060010'],
      preferredChapterHints: ['安全衛生管理'],
    };
  }

  switch (intent.detectedTopic) {
    case '施工架／鷹架':
      return {
        prioritizedPcodes: ['N0060014', 'N0060009', 'N0060001', 'N0060002', 'N0060027', 'N0060010'],
        preferredChapterHints: ['施工架', '施工構臺', '工作臺'],
      };
    case '護欄與開口防護':
      return {
        prioritizedPcodes: ['N0060014', 'N0060009', 'N0060001', 'N0060002', 'N0060027', 'N0060010'],
        preferredChapterHints: ['工作場所', '防止墜落'],
      };
    case '高處作業與墜落防護':
      return {
        prioritizedPcodes: ['N0060014', 'N0060009', 'N0060001', 'N0060002', 'N0060027', 'N0060010'],
        preferredChapterHints: ['工作場所', '防護具', '防止墜落'],
      };
    case '梯具與工作臺':
      return {
        prioritizedPcodes: ['N0060009', 'N0060014', 'N0060001', 'N0060002', 'N0060027', 'N0060010'],
        preferredChapterHints: ['通路', '工作場所', '防止墜落'],
      };
    case '吊掛作業':
      return {
        prioritizedPcodes: ['N0060009', 'N0060014', 'N0060027', 'N0060001', 'N0060002', 'N0060010'],
        preferredChapterHints: ['起重升降機具', '物料搬運', '鋼構'],
      };
    case '局限空間':
      return {
        prioritizedPcodes: ['N0060009', 'N0060001', 'N0060014', 'N0060027', 'N0060002', 'N0060010'],
        preferredChapterHints: ['工作場所', '局限空間', '缺氧'],
      };
    case '臨時用電':
      return {
        prioritizedPcodes: ['N0060009', 'N0060014', 'N0060001', 'N0060027', 'N0060002', 'N0060010'],
        preferredChapterHints: ['電氣', '感電'],
      };
    case '承攬管理':
    case '危害告知':
    case '一般職安管理':
      return {
        prioritizedPcodes: ['N0060001', 'N0060002', 'N0060027', 'N0060010', 'N0060014', 'N0060009'],
        preferredChapterHints: ['安全衛生管理', '總則'],
      };
    default:
      return {
        prioritizedPcodes: allPcodes,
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

function scoreRequirementForQueryText(req: SafetyRequirementRecord, queryText: string, u: QueryIntent): number {
  let score = 0;
  const hay = `${req.requirement_item} ${req.equipment_type} ${req.work_type} ${req.keywords} ${req.applicable_conditions}`;

  if (u.explicitArticleNo && req.article_no.replace(/[^0-9-]/g, '') === u.explicitArticleNo) {
    if (u.explicitPcodes.length === 0 || u.explicitPcodes.includes(req.pcode)) score += 45;
  }

  // Scenario filter: when analyzing "no guardrail but wearing harness", suppress pure guardrail-dimension cards!
  if (
    u.isFallProtectionSubstitutionScenario &&
    req.pcode === 'N0060014' &&
    req.article_no.replace(/[^0-9-]/g, '') === '20'
  ) {
    return 0;
  }

  const clauseKeywords = u.keywords.filter((kw) => queryText.includes(kw));
  const effectiveKws = clauseKeywords.length > 0 ? clauseKeywords : u.keywords;

  const specificMatched = effectiveKws.some(
    (kw) => SPECIFIC_SAFETY_TERMS.includes(kw) && hay.includes(kw)
  );
  if (!specificMatched && score === 0) {
    return 0;
  }

  for (const kw of effectiveKws) {
    if (req.requirement_item.includes(kw)) score += 14;
    else if (req.equipment_type.includes(kw)) score += 10;
    else if (req.keywords.includes(kw)) score += 8;
    else if (hay.includes(kw)) score += 4;
  }

  // Targeted scenario & specification boosts
  if (u.isFallProtectionSubstitutionScenario && (req.id === 'REQ-HEIGHT-FALL-2M' || req.id === 'REQ-HARNESS-2M' || req.id === 'REQ-LIFELINE-STRENGTH')) {
    score += 36;
  }
  if (/踏板.*(?:間距|縫隙|間隙)|最大間距/.test(queryText) && req.id === 'REQ-SCAFFOLD-PLANK-GAP') score += 34;
  if (/工作[臺台].*(?:寬|最小)|多寬/.test(queryText) && req.id === 'REQ-SCAFFOLD-WIDTH') score += 34;
  if (/立柱頂點|低於.*立柱/.test(queryText) && req.id === 'REQ-SCAFFOLD-POST-TOP') score += 35;
  if (/組配|拆卸/.test(queryText) && req.id === 'REQ-SCAFFOLD-ASSEMBLY-PLANK') score += 34;
  if (/框式|單管/.test(queryText) && /壁連座|繫牆|連接|構造物/.test(queryText) && req.id === 'REQ-SCAFFOLD-TIE-FRAME') {
    score += 36;
  } else if (/壁連座|連接.*間距|繫牆/.test(queryText) && (req.id === 'REQ-SCAFFOLD-TIE-FRAME' || req.id === 'REQ-SCAFFOLD-TIE-GENERAL-V')) {
    score += 26;
  }
  if (/單管/.test(queryText) && /立柱/.test(queryText) && req.id === 'REQ-SCAFFOLD-SINGLE-POST-SPACING') {
    score += 48;
  }
  if (/上下設備|步行.*距離/.test(queryText) && /施工架/.test(queryText) && req.id === 'REQ-SCAFFOLD-ACCESS-WALK') {
    score += 48;
  }
  if (/技師|簽章|設計|施工構臺/.test(queryText) && req.id === 'REQ-SCAFFOLD-DESIGN-7M') score += 28;
  if (/護欄.*(?:規格|限制|規定)/.test(queryText) && req.topic === '護欄與開口防護' && req.equipment_type.includes('護欄')) score += 16;
  if (/中欄杆|開口距離/.test(queryText) && req.id === 'REQ-GUARDRAIL-OPENING-GAP') score += 34;
  if (/腳趾板|踢腳板/.test(queryText) && req.id === 'REQ-GUARDRAIL-TOEBOARD') score += 32;
  if (/護蓋|蓋板|柵條/.test(queryText) && req.id === 'REQ-COVER-GRATE-GAP') score += 32;
  if (/護欄.*(?:強度|荷重|公斤)/.test(queryText) && req.id === 'REQ-GUARDRAIL-STRENGTH') score += 32;
  if (/護欄.*(?:堆放|堆料|前方|梯)/.test(queryText) && req.id === 'REQ-GUARDRAIL-CLEARANCE') score += 34;
  if (/安全網/.test(queryText) && req.id === 'REQ-SAFETY-NET-HEIGHT') score += 32;
  if (/安全母索|錨錠/.test(queryText)) {
    const dim = u.day7Intent.numericRequirement.dimension;
    if (dim === 'spacing' && req.id === 'REQ-LIFELINE-ANCHOR-SPACING') {
      score += 56;
    } else if (dim === 'count') {
      if (u.day7Intent.applicableConditions.includes('垂直設置') && req.id === 'REQ-LIFELINE-VERTICAL-USERS') {
        score += 56;
      } else if (req.id === 'REQ-LIFELINE-PER-SPAN-HARNESS') {
        score += 56;
      }
    } else if (dim === 'strength' && req.id === 'REQ-LIFELINE-STRENGTH') {
      score += 42;
    } else if (dim === null && req.id === 'REQ-LIFELINE-STRENGTH') {
      score += 20;
    }
  }
  if (/屋頂|易踏穿/.test(queryText) && req.id === 'REQ-ROOF-FRAGILE-PLANK') score += 28;
  if (/合梯/.test(queryText) && req.id === 'REQ-STEPLADDER-ANGLE') score += 32;
  if (/移動梯/.test(queryText) && req.id === 'REQ-MOBILE-LADDER-WIDTH') score += 32;
  if (/高差|上下設備/.test(queryText) && req.id === 'REQ-ACCESS-15M') score += 32;
  if (/危害告知|事前告知/.test(queryText) && req.id === 'REQ-HAZARD-NOTIFY-26') score += 36;
  if (/承攬管理|管理責任|共同作業|協議組織|同一區域|不同工項/.test(queryText) && req.id === 'REQ-CONTRACTOR-JOINT-27') score += 36;
  if (/高處作業.*(?:防護|要求|規定)/.test(queryText) && (req.id === 'REQ-HEIGHT-FALL-2M' || req.id === 'REQ-HARNESS-2M')) score += 26;

  if (u.detectedTopic !== 'GENERAL' && req.topic === u.detectedTopic) {
    score += 5;
  }

  // Day 7 Intent-Aware Co-occurrence & Dimension Reranking
  score += computeRequirementIntentAdjustment(req, u.day7Intent);

  return score;
}

/**
 * Layer 3: Scenario-First Multi-Factor Relevance Ranking
 * Prioritizes: scenario-governing obligations & exceptions > equipment specs > keyword density
 * Strictly penalizes/excludes non-active (repealed / pending / unknown) articles.
 */
function scoreArticleRelevance(
  art: RegulationArticleRecord,
  intent: QueryIntent,
  sources: SourcePrioritization,
  matchedReqArticleIds: Set<string>,
  todayIso: string
): number {
  const isActive = isArticleCurrentlyActive(art, todayIso);
  if (!isActive) return -999;

  let score = 20;

  if (matchedReqArticleIds.has(art.id)) score += 38;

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
  for (const ctx of intent.applicableContext) {
    if (text.includes(ctx)) score += 10;
  }

  // Layer 2 soft source priority
  const pcodeRank = sources.prioritizedPcodes.indexOf(art.pcode);
  if (pcodeRank === 0) score += 8;
  else if (pcodeRank === 1) score += 4;

  if (sources.preferredChapterHints.some((h) => chapter.includes(h))) {
    score += 6;
  }
  if (intent.detectedTopic !== 'GENERAL' && art.topic_tags.includes(intent.detectedTopic)) {
    score += 6;
  }

  // Scenario-governing obligation & exception boost (Phase 2.2)
  if (intent.isFallProtectionSubstitutionScenario) {
    if (art.id === 'N0060014-19' || art.id === 'N0060009-224' || art.id === 'N0060009-281') {
      score += 65;
    }
    if (art.id === 'N0060014-23') score += 35;
    // Deprioritize pure guardrail-dimension specification article when user didn't ask for guardrail sizes
    if (art.id === 'N0060014-20') score -= 45;
  }

  if (intent.intentType === 'CONTRACTOR_LIABILITY') {
    if (art.id === 'N0060001-26' || art.id === 'N0060001-27') score += 60;
    if (art.id === 'N0060001-25') score += 35;
    if (art.pcode === 'N0060002' && /協議組織|共同作業|承攬/.test(text)) score += 25;
  }

  // Targeted precision anchors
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

  // Day 7 Intent-Aware Co-occurrence, Numeric-Unit Boost & Cross-Topic Noise Suppression
  score += computeArticleIntentAdjustment(art, intent.day7Intent);

  return score;
}

function toCitation(art: RegulationArticleRecord, asOfDate?: string): RegulationCitation {
  let artStatus = normalizeArticleStatus(art.article_status, art.effective_status);
  // Time-aware status projection against asOfDate (e.g. 2027-01-01 flips 2027-01-01 articles to active!)
  if (
    asOfDate &&
    artStatus !== 'repealed' &&
    artStatus !== 'historical' &&
    art.article_effective_date
  ) {
    artStatus = art.article_effective_date <= asOfDate ? 'active' : 'pending';
  }
  const effectiveStatus =
    artStatus === 'active'
      ? 'EFFECTIVE'
      : artStatus === 'pending'
        ? 'NOT_YET_EFFECTIVE'
        : artStatus === 'repealed'
          ? 'ABOLISHED'
          : 'PENDING_CONFIRMATION';
  return {
    articleId: art.id,
    pcode: art.pcode,
    regulationName: art.regulation_name || art.pcode,
    chapter: art.chapter,
    articleNo: art.article_no,
    fullText: art.full_text,
    officialUrl: art.official_url,
    modifiedDate: art.modified_date ?? null,
    // Never falsely stamp another article's future effective date onto an already active article!
    effectiveDate: art.article_effective_date ?? null,
    articleEffectiveDate: art.article_effective_date ?? null,
    articleEffectiveNote: art.article_effective_note ?? '',
    articleStatus: artStatus,
    effectiveStatus,
    sourceType: 'NATIONAL_LAW',
  };
}

export async function executeRegulationQuery(
  rawQuery: string,
  store: RegulationDataStore,
  env: WorkerEnv,
  fetchImpl: typeof fetch = fetch,
  options: RegulationQueryOptions = {}
): Promise<RegulationQueryResponse> {
  const startedAt = Date.now();
  const todayIso = resolveAsOfDate(options.asOfDate);
  const requestedMode: QueryMode =
    options.queryMode === 'upcoming' ||
    options.queryMode === 'compare' ||
    options.queryMode === 'as_of_date'
      ? options.queryMode
      : 'current';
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
      // Non-blocking logging
    }
    return {
      ...partial,
      queryLogId: logId,
      knowledgeBaseVersion: kbVersion,
      lastSyncedAt,
      asOfDate: todayIso,
      queryMode: requestedMode,
      responseTime,
      disclaimer: STANDARD_DISCLAIMER,
    };
  };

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

  // LAYER 1: Intent Classification & Alias Expansion
  const aliases = await store.getAliases();
  const intent = analyzeQueryIntent(sanitized.value, aliases);

  // =========================================================================
  // DAY 6 TIME-AWARE REFORM HANDLER (queryMode = upcoming | compare, OR explicit 2027/新制/事前通報 query)
  // Uses the SAME governed D1 articles & reforms — NEVER an ungoverned separate chatbot!
  // =========================================================================
  const asksAbout2027Reform =
    requestedMode === 'upcoming' ||
    requestedMode === 'compare' ||
    /(?:2027|116年|明年元旦|元旦.*新|新制|即將施行|事前通報|作業前通報|新舊.*差異|新舊.*比較)/.test(
      sanitized.value
    );

  if (asksAbout2027Reform && store.listReforms && !intent.explicitArticleNo) {
    const allReforms = await store.listReforms({ year: 2027 });
    if (allReforms.length > 0) {
      const asksJan1Only = /元旦|1月1日|一月一日/.test(sanitized.value);
      const asksCompare = requestedMode === 'compare' || /新舊|差異|比較|改變|不同/.test(sanitized.value);

      let matchedReforms = allReforms.filter((r) => {
        if (asksJan1Only && r.effective_date !== '2027-01-01') return false;
        return true;
      });

      // Score reforms by relevance to the user's question if specific topic mentioned
      const specificReformScores = matchedReforms.map((r) => {
        const hay = `${r.title} ${r.topic} ${r.regulation_name} ${r.summary_json} ${r.target_articles_json} ${r.target_attachments_json}`;
        let sc = 0;
        if (/危險作業|事前通報|通報|風險評估|承攬|易踏穿|屋頂/.test(sanitized.value) && r.id === 'REF-2027-HAZARD-NOTIFY') sc += 45;
        if (/教育訓練|附表|業務主管|管理人員|時數/.test(sanitized.value) && r.id === 'REF-2027-TRAINING-TABLES') sc += 40;
        if (/作業環境監測|化學物質|二氧化矽|暴露評估/.test(sanitized.value) && r.id === 'REF-2027-ENV-MONITORING') sc += 40;
        if (/LOTO|上鎖|機械.*修|危害防止計畫|殘壓/.test(sanitized.value) && r.id === 'REF-2027-LOTO-PLAN') sc += 40;
        if (/堆高機|車輛機械|駕駛座安全帶|引導人員/.test(sanitized.value) && r.id === 'REF-2027-VEHICLE-FORKLIFT') sc += 40;
        if (/矽甲烷|四氫化矽|硝酸銨|有機過氧化物|熱媒油/.test(sanitized.value) && r.id === 'REF-2027-HIGH-HAZARD-CHEM') sc += 40;
        if (/11-2|七月|7月|下半年/.test(sanitized.value) && r.id === 'REF-2027-CONSTRUCTION-11-2') sc += 40;
        for (const kw of intent.keywords) {
          if (kw.length >= 2 && hay.includes(kw)) sc += 6;
        }
        return { r, sc };
      });

      const topRefScore = Math.max(...specificReformScores.map((x) => x.sc), 0);
      if (topRefScore >= 30) {
        matchedReforms = specificReformScores
          .filter((x) => x.sc >= topRefScore * 0.5)
          .sort((a, b) => b.sc - a.sc)
          .slice(0, 3)
          .map((x) => x.r);
      } else {
        matchedReforms = matchedReforms.slice(0, 6);
      }

      // Fetch real verbatim D1 articles & attachments linked to these reforms
      const reformCitations: RegulationCitation[] = [];
      const seenArtIds = new Set<string>();
      for (const rf of matchedReforms) {
        const ids = JSON.parse(rf.target_article_ids_json || '[]') as string[];
        for (const aid of ids.slice(0, 2)) {
          if (seenArtIds.has(aid) || reformCitations.length >= 6) continue;
          const art = await store.getArticleById(aid);
          if (art) {
            reformCitations.push(toCitation(art, todayIso));
            seenArtIds.add(aid);
          }
        }
      }

      const linkedAttachments = store.listAttachments
        ? (await store.listAttachments()).filter(
            (att) =>
              matchedReforms.some(
                (rf) =>
                  rf.pcode === att.pcode &&
                  (att.effective_date === rf.effective_date ||
                    (att.article_id && seenArtIds.has(att.article_id)))
              )
          )
        : [];

      const summaryLines: string[] = [];
      summaryLines.push(
        `【2027 職安新制查核（基準日 ${todayIso}，時區 Asia/Taipei；模式：${asksCompare ? '新舊比較' : '新制預告／查詢'}）】`
      );
      if (asksJan1Only) {
        summaryLines.push('以下僅列出 2027-01-01 元旦施行項目（已排除 2027-07-01 分階段施行之《營造標準》第 11-2 條）：');
      }

      const conditions: string[] = [];
      const safetyNotes: string[] = [];
      for (const [idx, rf] of matchedReforms.entries()) {
        const dyn = computeDynamicReformStatus(rf.effective_date, rf.is_phased === 1, todayIso);
        const sum = JSON.parse(rf.summary_json || '{}') as {
          whatChanged?: string;
          differenceFromPast?: string;
          whoIsImpacted?: string;
          sitePreparation?: string[];
        };
        const artLabel = (JSON.parse(rf.target_articles_json || '[]') as string[]).join('、');
        summaryLines.push(
          `${idx + 1}. 《${rf.regulation_name}》${artLabel}【${dyn.label}｜施行日 ${rf.effective_date ?? '待確認'}】：${sum.whatChanged || rf.title}`
        );
        if (asksCompare) {
          const diffInfo = computeOfficialTextDiff({
            priorVersionStatus: rf.prior_version_status,
            priorText: rf.prior_text,
            newText: reformCitations.find((c) => c.pcode === rf.pcode)?.fullText || '',
          });
          summaryLines.push(`   ↳ 新舊差異說明：${sum.differenceFromPast || ''}（${diffInfo.notice}）`);
        }
        if (rf.scope_note) conditions.push(`${rf.regulation_name}：${rf.scope_note}`);
        if (Array.isArray(sum.sitePreparation)) {
          for (const item of sum.sitePreparation.slice(0, 2)) safetyNotes.push(item);
        }
      }

      const reformKeyReqs: KeyRequirementCard[] = [];
      if (matchedReforms.some((r) => r.id === 'REF-2027-HAZARD-NOTIFY')) {
        reformKeyReqs.push({
          id: 'REQ-2027-21-3-RETENTION',
          requirementItem: '高風險作業事前風險評估及通報紀錄保存年限（2027-01-01 施行）',
          workType: '高風險作業（2027 職安新制）',
          equipmentType: '易踏穿屋頂／繩索／塔吊等列舉作業',
          operator: '>=',
          operatorLabel: '至少保存',
          numericValue: 3,
          numericValueMax: null,
          unit: '年',
          formattedValue: '留存紀錄或文件 3 年',
          applicableConditions:
            '自 2027-01-01 起，從事《職業安全衛生設施規則》第 21-3 條列舉之危險作業（含石綿板、鐵皮板、瓦、木板、茅草、塑膠等易踏穿材料構築屋頂作業、繩索作業、塔吊升降拆等）前，應依中央主管機關公告方式實施風險評估、採取預防措施及依公告辦理通報，並留存紀錄或文件 3 年。',
          exceptions: '預定自 2027-01-01 正式施行（職安署公告前 3 個月提供宣導輔導期）；2026-12-31 前尚未具強制裁罰效力。',
          regulationName: '職業安全衛生設施規則',
          pcode: 'N0060009',
          articleNo: '第 21-3 條',
          paragraphRef: '第 1 項',
          verbatimExcerpt: '雇主使勞工於工作場所從事下列作業前，應依中央主管機關公告之內容及方式，實施風險評估及採取預防措施，並留存紀錄或文件三年',
          officialUrl: 'https://law.moj.gov.tw/LawClass/LawSingle.aspx?pcode=N0060009&flno=21-3',
          reviewStatus: 'approved',
          verificationTier: 'MOJ_TEXT_MATCHED',
          verificationTierLabel: '官方法規原文比對通過（系統核對，非人工專業簽核）',
          sourceType: 'NATIONAL_LAW',
        });
      }

      const highlights = buildVerifiedHighlights({
        citations: reformCitations,
        keyRequirements: reformKeyReqs,
        semanticTerms: [
          ...intent.keywords.map((kw) => ({ term: kw, reason: `新制查詢關鍵詞「${kw}」` })),
          ...(matchedReforms.some((r) => r.id === 'REF-2027-HAZARD-NOTIFY')
            ? [
                { term: '易踏穿', reason: '2027 屋頂作業風險評估重點對象' },
                { term: '風險評估', reason: '2027 新制事前評估法定義務' },
              ]
            : []),
        ],
      });

      let reformComparisonDiff: ArticleComparisonDiff | null = null;
      if (asksCompare && matchedReforms.length === 1 && reformCitations.length >= 1) {
        const rf = matchedReforms[0];
        const diffInfo = computeOfficialTextDiff({
          priorVersionStatus: rf.prior_version_status,
          priorText: rf.prior_text,
          newText: reformCitations[0].fullText,
        });
        reformComparisonDiff = {
          articleId: reformCitations[0].articleId,
          pcode: rf.pcode,
          regulationName: rf.regulation_name,
          articleNo: reformCitations[0].articleNo,
          effectiveDate: rf.effective_date,
          priorVersionStatus: rf.prior_version_status,
          priorVersionLabel: rf.prior_version_label || '官方歷史舊版',
          newVersionLabel: `修正新版（預定 ${rf.effective_date ?? '待確認'} 施行）`,
          comparable: diffInfo.comparable,
          notice: diffInfo.notice,
          lines: diffInfo.lines,
          counts: {
            added: diffInfo.lines.filter((l) => l.type === 'added').length,
            removed: diffInfo.lines.filter((l) => l.type === 'removed').length,
            modified: diffInfo.lines.filter((l) => l.type === 'modified').length,
            unchanged: diffInfo.lines.filter((l) => l.type === 'unchanged').length,
          },
          officialNewUrl: reformCitations[0].officialUrl,
        };
      }

      return finalize(
        {
          status: 'answered',
          answer: summaryLines.join('\n'),
          answerMode: 'RULE_BASED_VERIFIED',
          llmStatus: 'SKIPPED',
          keyRequirements: reformKeyReqs,
          applicableConditions: conditions,
          exceptions: reformKeyReqs.map((k) => `${k.requirementItem}：${k.exceptions}`),
          safetyNotes: [
            ...Array.from(new Set(safetyNotes)).slice(0, 4),
            '尚未達施行日之新制條文不得提前當作現行裁罰義務；附表未逐格解析者請直接點擊官方 PDF 連結核對。',
          ],
          citations: reformCitations,
          attachments: linkedAttachments.slice(0, 8).map((a) => ({
            id: a.id,
            pcode: a.pcode,
            articleNo: a.article_no_normalized ? `第 ${a.article_no_normalized} 條` : '',
            title: a.title,
            officialUrl: a.official_url,
            effectiveDate: a.effective_date,
            parseStatus: a.parse_status,
            parseNote: a.parse_note,
          })),
          comparisonDiff: reformComparisonDiff,
          highlights,
          clarificationOptions: [],
          verificationStatus: 'VERIFIED_STRUCTURED',
          verificationNotes: [
            `已依 Asia/Taipei 基準日 ${todayIso} 動態判定施行狀態，所有條文均來自 D1 官方原文且絕不以 AI 捏造舊版差異或未解析附表數值。`,
          ],
          ragLayers: {
            intentType: asksCompare ? 'FIELD_SCENARIO' : intent.intentType,
            detectedTopic: '2027 職安新制',
            workType: intent.workType,
            equipmentName: intent.equipmentName,
            prioritizedPcodes: Array.from(new Set(matchedReforms.map((r) => r.pcode))),
            expandedRetrieval: false,
          },
        },
        '2027 職安新制',
        true
      );
    }
  }

  // LAYER 2: Source Prioritization
  const sources = selectPrioritizedSources(intent);
  const ragLayersMeta = {
    intentType: intent.intentType,
    detectedTopic: intent.detectedTopic,
    workType: intent.workType,
    equipmentName: intent.equipmentName,
    prioritizedPcodes: sources.prioritizedPcodes,
    expandedRetrieval: false,
    secondPassReformulated: false,
  };
  const intentAnalysisDto = {
    workType: intent.day7Intent.workType,
    topic: intent.day7Intent.topic,
    targetObject: intent.day7Intent.targetObject,
    queryPurpose: intent.day7Intent.queryPurpose,
    numericRequired: intent.day7Intent.numericRequirement.required,
    numericDimension: intent.day7Intent.numericRequirement.dimensionLabel,
    expectedUnits: intent.day7Intent.numericRequirement.expectedUnits,
    applicableConditions: intent.day7Intent.applicableConditions,
    expandedSynonyms: intent.day7Intent.expandedSynonyms.slice(0, 8),
  };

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

  // LAYER 3: Retrieval, Active-Status Filtering, Sub-Clause Multi-Req & Scenario Ranking
  const candidateArticleMap = new Map<string, RegulationArticleRecord>();
  const pinnedArticleIds = new Set<string>();
  const nonActiveWarnings: string[] = [];

  // 3a. Explicit article number match (handles compare mode, historical prior fallback, pending & repealed honestly!)
  if (intent.explicitArticleNo) {
    const targetPcode = intent.explicitPcodes.length === 1 ? intent.explicitPcodes[0] : undefined;
    const exactArts = await store.findArticlesByNumber(intent.explicitArticleNo, targetPcode);
    if (exactArts.length === 0) {
      return finalize(
        {
          status: 'insufficient_evidence',
          answer: `在目前已匯入之官方法規知識庫中，查無「第 ${intent.explicitArticleNo} 條」條文。為避免誤導，系統不推測或編造條文內容，請至全國法規資料庫官網確認條號。`,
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

    // Day 7 P0: Explicit Article New-vs-Prior Comparison Mode (e.g. 第 57 條 / 第 116 條現行與未來版本比較)
    const asksExplicitArticleCompare =
      requestedMode === 'compare' ||
      /現行與未來|新舊|版本比較|修法前後|比較.*版本|未來版本/.test(sanitized.value);

    if (asksExplicitArticleCompare) {
      const compareTarget =
        exactArts.find((a) => Boolean(a.article_effective_date)) ||
        exactArts.find((a) => a.pcode === 'N0060009') ||
        exactArts[0];
      const priorVer = store.getLatestPriorVersionForArticle
        ? await store.getLatestPriorVersionForArticle(compareTarget.id)
        : store.getPriorVersionForArticle
          ? await store.getPriorVersionForArticle(compareTarget.id, '2026-12-31')
          : null;

      const diffObj = buildArticleComparisonDiff({
        article: compareTarget,
        prior: priorVer,
        asOfDate: todayIso,
      });

      const compareCitations: RegulationCitation[] = [];
      if (priorVer) {
        const priorStatus =
          compareTarget.article_effective_date && compareTarget.article_effective_date > todayIso
            ? ('active' as const)
            : ('historical' as const);
        compareCitations.push({
          articleId: `${compareTarget.id}-PRIOR`,
          pcode: compareTarget.pcode,
          regulationName: `${compareTarget.regulation_name || compareTarget.pcode}（${priorVer.version_label}）`,
          chapter: compareTarget.chapter,
          articleNo: compareTarget.article_no,
          fullText: priorVer.full_text,
          officialUrl: priorVer.official_source_url || compareTarget.official_url,
          modifiedDate: priorVer.published_date ?? priorVer.effective_from,
          effectiveDate: priorVer.effective_from,
          articleEffectiveDate: priorVer.effective_from,
          articleEffectiveNote: `官方歷史版本（生效期間 ${priorVer.effective_from ?? '待確認'} ～ ${priorVer.effective_until ?? '現行'}）`,
          articleStatus: priorStatus,
          effectiveStatus: priorStatus === 'active' ? 'EFFECTIVE' : 'ABOLISHED',
          sourceType: 'NATIONAL_LAW',
        });
      }
      compareCitations.push(toCitation(compareTarget, todayIso));

      const crossChecks = await verifyCrossLawReferences(compareCitations, store, todayIso);
      const compareHighlights = buildVerifiedHighlights({
        citations: compareCitations,
        keyRequirements: [],
        semanticTerms: [
          ...intent.keywords.map((kw) => ({ term: kw, reason: `比較查詢關鍵詞「${kw}」` })),
          { term: '危害防止計畫', reason: '2027 修正新增核心要求' },
          { term: '上鎖及設置標示', reason: '2027 修正強化義務' },
          { term: '安全帶', reason: '車輛機械與堆高機防護重點' },
        ],
      });

      const effLabel = compareTarget.article_effective_date
        ? compareTarget.article_effective_date <= todayIso
          ? `已自 ${compareTarget.article_effective_date} 正式施行`
          : `預定自 ${compareTarget.article_effective_date} 施行（查詢基準日 ${todayIso} 尚由現行舊版適用）`
        : '目前現行有效';

      const compareSummary = diffObj.comparable
        ? `《${diffObj.regulationName}》${diffObj.articleNo} 新舊版本官方比對完成（${effLabel}）：共檢出新增 ${diffObj.counts.added} 項、修正 ${diffObj.counts.modified} 項、刪除 ${diffObj.counts.removed} 項（不變 ${diffObj.counts.unchanged} 項）。下方呈現完整逐段官方差異對照，未經 AI 捏造。`
        : `《${diffObj.regulationName}》${diffObj.articleNo}（${effLabel}）：${diffObj.notice}`;

      return finalize(
        {
          status: 'answered',
          answer: compareSummary,
          answerMode: 'RULE_BASED_VERIFIED',
          llmStatus: 'SKIPPED',
          keyRequirements: [],
          applicableConditions: [
            `查詢基準日（Asia/Taipei）：${todayIso}；新版預定施行日：${compareTarget.article_effective_date ?? '已施行'}。`,
            ...(priorVer
              ? [`現行有效舊版來源：${priorVer.version_label}（SHA-256 前 12 碼：${(priorVer.content_hash || '').slice(0, 12) || '已驗證'}）。`]
              : []),
            ...crossChecks.map((c) => c.warning),
          ],
          exceptions: [],
          safetyNotes: [
            '【法定義務】未達新版施行日前，現場作業與法規檢查仍以現行有效舊版為準。',
            '【實務建議】建議提早依新版修正內容盤點標準作業程序（SOP）、危害防止計畫與現場設備防護。',
          ],
          citations: compareCitations,
          crossLawChecks: crossChecks,
          comparisonDiff: diffObj,
          highlights: compareHighlights,
          clarificationOptions: [],
          verificationStatus: diffObj.comparable ? 'VERIFIED_STRUCTURED' : 'PARTIAL_MANUAL_CHECK',
          verificationNotes: [
            diffObj.notice,
            ...crossChecks.map((c) => c.warning),
          ],
          ragLayers: ragLayersMeta,
        },
        intent.detectedTopic,
        true
      );
    }

    for (const art of exactArts) {
      const artActiveAsOf = isArticleCurrentlyActive(art, todayIso);
      const artStatus = normalizeArticleStatus(art.article_status, art.effective_status);

      // Day 6 & Day 7 P0: If future amendment is pending as of todayIso in current/as_of_date mode,
      // preserve and serve authentic official PRIOR active version!
      if (
        !artActiveAsOf &&
        (requestedMode === 'current' || requestedMode === 'as_of_date') &&
        store.getPriorVersionForArticle
      ) {
        const prior = await store.getPriorVersionForArticle(art.id, todayIso);
        if (prior) {
          const priorArtRecord: RegulationArticleRecord = {
            ...art,
            full_text: prior.full_text,
            official_url: prior.official_source_url || art.official_url,
            article_status: 'active',
            effective_status: 'EFFECTIVE',
            article_effective_date: prior.effective_from,
            article_effective_note: `現行有效版本（${prior.version_label}，適用至 ${prior.effective_until ?? '新法施行前'}）；新修正版本預定於 ${art.article_effective_date ?? '待確認'} 施行。`,
          };
          candidateArticleMap.set(art.id, priorArtRecord);
          pinnedArticleIds.add(art.id);
          nonActiveWarnings.push(
            `版本提示：《${art.regulation_name}》${art.article_no} 已有新修正條文預定自 ${art.article_effective_date ?? '待確認'} 施行；依查詢基準日 ${todayIso}，系統保留並呈現現行有效之官方原版本（${prior.version_label}）。`
          );
          continue;
        }
      }

      candidateArticleMap.set(art.id, art);
      pinnedArticleIds.add(art.id);
      if (!artActiveAsOf && (artStatus === 'pending' || (art.article_effective_date && art.article_effective_date > todayIso))) {
        nonActiveWarnings.push(
          `注意：《${art.regulation_name}》${art.article_no} 標示為「尚未生效」（預定施行日 ${art.article_effective_date ?? '待確認'}，查詢基準日 ${todayIso}），且目前無對應已施行舊版本，不得當作現行已生效規定直接套用！`
        );
      } else if (artStatus === 'repealed') {
        nonActiveWarnings.push(
          `注意：《${art.regulation_name}》${art.article_no} 已刪除或廢止（repealed），僅保留歷史條號紀錄，不得作為現行規定！`
        );
      } else if (artStatus === 'unknown') {
        nonActiveWarnings.push(
          `注意：《${art.regulation_name}》${art.article_no} 生效狀態為「待確認」，請至全國法規資料庫核對最新施行狀態。`
        );
      }
    }

    const resolvedExactArts = Array.from(candidateArticleMap.values());
    if (resolvedExactArts.every((a) => !isArticleCurrentlyActive(a, todayIso))) {
      const previewCitations = resolvedExactArts.map((a) => toCitation(a, todayIso));
      const previewHighlights = buildVerifiedHighlights({
        citations: previewCitations,
        keyRequirements: [],
        semanticTerms: intent.keywords.map((kw) => ({ term: kw, reason: '查詢相關關鍵詞' })),
      });
      return finalize(
        {
          status: 'answered',
          answer: `${nonActiveWarnings.join('\n')}\n\n下方僅提供官方紀錄之條文原文供事前預備或歷史查閱，不得將未生效或已刪除條文誤判為現行有效規定。`,
          answerMode: 'RULE_BASED_VERIFIED',
          llmStatus: 'SKIPPED',
          keyRequirements: [],
          applicableConditions: ['本條文於查詢基準日非現行有效狀態（尚未生效、已刪除或待確認），不得作為現行法規裁罰基準。'],
          exceptions: [],
          safetyNotes: ['請核對全國法規資料庫最新公告，現行現場作業應以目前生效版本為準。'],
          citations: previewCitations,
          highlights: previewHighlights,
          clarificationOptions: [],
          verificationStatus: 'PARTIAL_MANUAL_CHECK',
          verificationNotes: nonActiveWarnings,
          ragLayers: ragLayersMeta,
        },
        intent.detectedTopic,
        true
      );
    }
  }

  // 3b. Structured safety requirements matching (with sub-clause preservation for MULTI_REQUIREMENT & CONTRACTOR_LIABILITY)
  const allVerifiedReqs = await store.getVerifiedRequirements();
  const selectedReqMap = new Map<string, { req: SafetyRequirementRecord; score: number }>();

  const fullScored = allVerifiedReqs
    .map((req) => ({ req, score: scoreRequirementForQueryText(req, intent.expandedQuery, intent) }))
    .filter((item) => item.score >= 12)
    .sort((a, b) => b.score - a.score);

  const topScore = fullScored[0]?.score ?? 0;
  for (const item of fullScored) {
    if (item.score >= Math.max(12, topScore * 0.5) && selectedReqMap.size < 4) {
      selectedReqMap.set(item.req.id, item);
    }
  }

  // For multi-item or contractor-liability queries, also pick the top match of EACH sub-clause so no sub-question is dropped!
  if (
    (intent.intentType === 'MULTI_REQUIREMENT' || intent.intentType === 'CONTRACTOR_LIABILITY') &&
    intent.subClauses.length >= 2
  ) {
    for (const clause of intent.subClauses) {
      const clauseBest = allVerifiedReqs
        .map((req) => ({ req, score: scoreRequirementForQueryText(req, `${clause} ${intent.equipmentName || ''}`, intent) }))
        .filter((item) => item.score >= 16)
        .sort((a, b) => b.score - a.score)[0];
      if (clauseBest && !selectedReqMap.has(clauseBest.req.id) && selectedReqMap.size < 4) {
        selectedReqMap.set(clauseBest.req.id, clauseBest);
      }
    }
  }

  const matchedReqs = Array.from(selectedReqMap.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map((x) => x.req);

  const keyRequirements: KeyRequirementCard[] = buildVerifiedRequirementCards(matchedReqs);
  const matchedReqArticleIds = new Set(matchedReqs.map((r) => r.article_id));

  // Day 7 P1: Structured Official PDF Schedule Retrieval (filtered strictly by asOfDate & queryMode)
  const rawSchedules = store.listScheduleEntries ? await store.listScheduleEntries() : [];
  const timeValidSchedules = filterScheduleEntriesByTime(rawSchedules, todayIso, requestedMode);
  const matchedSchedules = timeValidSchedules
    .map((entry) => ({
      entry,
      score: scoreScheduleEntryForQuery(entry, sanitized.value, intent.expandedQuery),
    }))
    .filter((item) => item.score >= 30)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((x) => x.entry);

  for (const sch of matchedSchedules) {
    if (keyRequirements.length < 4 && !keyRequirements.some((k) => k.id === sch.id)) {
      keyRequirements.push(scheduleEntryToKeyRequirementCard(sch));
    }
    matchedReqArticleIds.add(sch.article_id);
    if (!candidateArticleMap.has(sch.article_id)) {
      const parentArt = await store.getArticleById(sch.article_id);
      if (parentArt && isArticleCurrentlyActive(parentArt, todayIso)) {
        candidateArticleMap.set(parentArt.id, parentArt);
        pinnedArticleIds.add(parentArt.id);
      }
    }
  }

  for (const req of matchedReqs) {
    if (!candidateArticleMap.has(req.article_id)) {
      const art = await store.getArticleById(req.article_id);
      if (art && isArticleCurrentlyActive(art, todayIso)) {
        candidateArticleMap.set(art.id, art);
        pinnedArticleIds.add(art.id);
      }
    }
  }

  // Ensure scenario-governing articles are present in candidate pool for fall-protection & contractor scenarios
  if (intent.isFallProtectionSubstitutionScenario) {
    for (const id of ['N0060014-19', 'N0060009-224', 'N0060009-281', 'N0060014-23']) {
      if (!candidateArticleMap.has(id)) {
        const art = await store.getArticleById(id);
        if (art && isArticleCurrentlyActive(art, todayIso)) {
          candidateArticleMap.set(art.id, art);
          pinnedArticleIds.add(art.id);
        }
      }
    }
  }
  if (intent.intentType === 'CONTRACTOR_LIABILITY') {
    for (const id of ['N0060001-26', 'N0060001-27', 'N0060001-25']) {
      if (!candidateArticleMap.has(id)) {
        const art = await store.getArticleById(id);
        if (art && isArticleCurrentlyActive(art, todayIso)) {
          candidateArticleMap.set(art.id, art);
          pinnedArticleIds.add(art.id);
        }
      }
    }
  }

  // 3c. Narrowed candidate retrieval -> prioritized source -> broad expansion (STRICTLY active articles only!)
  if (intent.keywords.length > 0) {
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
      if (isArticleCurrentlyActive(art, todayIso) && !candidateArticleMap.has(art.id)) {
        candidateArticleMap.set(art.id, art);
      }
    }

    if (candidateArticleMap.size < 4 && primaryPcode) {
      const pcodePass = await store.searchArticles(searchKws, undefined, primaryPcode, 25);
      for (const art of pcodePass) {
        if (isArticleCurrentlyActive(art, todayIso) && !candidateArticleMap.has(art.id)) {
          candidateArticleMap.set(art.id, art);
        }
      }
    }

    if (candidateArticleMap.size < 3 || intent.isMultiLawQuery) {
      ragLayersMeta.expandedRetrieval = true;
      const expandedPass = await store.searchArticles(searchKws, undefined, undefined, 30);
      for (const art of expandedPass) {
        if (isArticleCurrentlyActive(art, todayIso) && !candidateArticleMap.has(art.id)) {
          candidateArticleMap.set(art.id, art);
        }
      }
    }

    // Day 7 Pass-2 Reformulated Retrieval: when Pass 1 fails to cover targetObject + queryPurpose,
    // reformulate search terms using official legal synonyms & component terms.
    if (
      intent.day7Intent.reformulatedTerms.length > 0 &&
      needsSecondPassRetrieval(Array.from(candidateArticleMap.values()), intent.day7Intent)
    ) {
      ragLayersMeta.secondPassReformulated = true;
      const pass2 = await store.searchArticles(
        intent.day7Intent.reformulatedTerms,
        undefined,
        undefined,
        25
      );
      for (const art of pass2) {
        if (isArticleCurrentlyActive(art, todayIso) && !candidateArticleMap.has(art.id)) {
          candidateArticleMap.set(art.id, art);
        }
      }
    }
  }

  // Ensure governing articles for known statutory gap / multi-clause references are present when topic matches
  if (intent.day7Intent.topic === '局限空間' && intent.day7Intent.numericRequirement.dimension === 'concentration') {
    for (const id of ['N0060009-29-4', 'N0060009-29-7']) {
      if (!candidateArticleMap.has(id)) {
        const art = await store.getArticleById(id);
        if (art && isArticleCurrentlyActive(art, todayIso)) {
          candidateArticleMap.set(art.id, art);
          pinnedArticleIds.add(art.id);
        }
      }
    }
  }
  if (intent.day7Intent.topic === '局限空間' && intent.day7Intent.numericRequirement.dimension === 'retention') {
    for (const id of ['N0060009-29-5', 'N0060009-29-6']) {
      if (!candidateArticleMap.has(id)) {
        const art = await store.getArticleById(id);
        if (art && isArticleCurrentlyActive(art, todayIso)) {
          candidateArticleMap.set(art.id, art);
          pinnedArticleIds.add(art.id);
        }
      }
    }
  }
  if (intent.day7Intent.topic === '安全母索及墜落防護') {
    const art23 = await store.getArticleById('N0060014-23');
    if (art23 && isArticleCurrentlyActive(art23, todayIso)) {
      candidateArticleMap.set(art23.id, art23);
      pinnedArticleIds.add(art23.id);
    }
  }

  // 3d. Rank ONLY active articles & prune irrelevant cross-topic tail citations
  const rankedCandidates = Array.from(candidateArticleMap.values())
    .filter((art) => isArticleCurrentlyActive(art, todayIso))
    .map((art) => ({
      art,
      score:
        scoreArticleRelevance(art, intent, sources, matchedReqArticleIds, todayIso) +
        (pinnedArticleIds.has(art.id) ? 50 : 0),
    }))
    .sort((a, b) => b.score - a.score);

  const selectedArticles: RegulationArticleRecord[] = [];
  const selectedIds = new Set<string>();
  const maxSelected = intent.isMultiLawQuery ? 5 : 4;

  // Always preserve explicitly pinned articles (e.g., explicit article-number lookup) first
  for (const c of rankedCandidates) {
    if (selectedArticles.length >= maxSelected) break;
    if (pinnedArticleIds.has(c.art.id) && !selectedIds.has(c.art.id)) {
      selectedArticles.push(c.art);
      selectedIds.add(c.art.id);
    }
  }

  if (intent.isMultiLawQuery) {
    const targetPcodes =
      intent.explicitPcodes.length >= 2 ? intent.explicitPcodes : sources.prioritizedPcodes.slice(0, 2);
    for (const pc of targetPcodes) {
      const bestForLaw = rankedCandidates.find(
        (c) => c.art.pcode === pc && !selectedIds.has(c.art.id) && c.score > 20
      );
      if (bestForLaw && selectedArticles.length < maxSelected) {
        selectedArticles.push(bestForLaw.art);
        selectedIds.add(bestForLaw.art.id);
      }
    }
  }

  const pruned = pruneIrrelevantRankedArticles(
    rankedCandidates,
    intent.day7Intent,
    pinnedArticleIds,
    maxSelected
  );
  for (const art of pruned) {
    if (selectedArticles.length >= maxSelected) break;
    if (!selectedIds.has(art.id)) {
      selectedArticles.push(art);
      selectedIds.add(art.id);
    }
  }

  // 3e. Cross-reference expansion (active articles only)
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
        if (refArt && isArticleCurrentlyActive(refArt, todayIso)) {
          selectedArticles.push(refArt);
          selectedIds.add(refArt.id);
        }
      }
    }
  }

  const citations = selectedArticles.map((a) => toCitation(a, todayIso));
  const activeCitations = citations.filter((c) => c.articleStatus === 'active');

  // Attach any official MOJ PDF attachments linked to cited articles (never letting AI invent table cells!)
  const citedAttachmentList = store.listAttachments
    ? (await store.listAttachments()).filter((att) =>
        activeCitations.some(
          (c) =>
            c.pcode === att.pcode &&
            (att.article_id === c.articleId ||
              (att.article_no_normalized === '' && c.fullText.includes('附表')))
        )
      )
    : [];
  const unparsedAttachmentCount = citedAttachmentList.filter(
    (a) => a.parse_status !== 'TEXT_PARSED'
  ).length;
  const parsedAttachmentCount = citedAttachmentList.length - unparsedAttachmentCount;
  const attachmentNotice: string[] = [];
  if (parsedAttachmentCount > 0) {
    attachmentNotice.push(
      `本查詢已整合 ${parsedAttachmentCount} 份官方 PDF 附表之結構化欄位（附原始頁碼與審核狀態），仍建議展開官方 PDF 核對完整表格細節。`
    );
  }
  if (unparsedAttachmentCount > 0) {
    attachmentNotice.push(
      `另有 ${unparsedAttachmentCount} 份官方附表尚未逐格結構化解析，系統已提供全國法規資料庫官方 PDF 連結，絕不以 AI 自行推估未解析附表數值。`
    );
  }

  // Day 7 P0: Cross-Law Temporal Reference Verification (e.g., N0060010-17 citing N0060014-11-2 before 2027-07-01!)
  const crossLawChecks = await verifyCrossLawReferences(citations, store, todayIso);

  if (keyRequirements.length === 0 && activeCitations.length === 0) {
    return finalize(
      {
        status: 'insufficient_evidence',
        answer:
          '針對您的問題，系統在目前收錄之現行有效官方法規中查無足夠依據。為確保法規精確性不進行推測，請直接查閱全國法規資料庫官網確認。',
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
        verificationNotes: ['知識庫無相符之現行有效官方法規條文。'],
        ragLayers: ragLayersMeta,
      },
      intent.detectedTopic,
      false
    );
  }

  // LAYER 4: Direct-Match Coverage Guard (Anti-Hallucination for Missing Statutory Values)
  const directMatch = evaluateDirectMatchCoverage(intent.day7Intent, keyRequirements, activeCitations);
  if (directMatch.status === 'NO_DIRECT_RULE' && directMatch.guidance) {
    const honestAnswer = buildNoDirectRuleAnswer(directMatch.guidance, activeCitations);
    const honestHighlights = buildVerifiedHighlights({
      citations,
      keyRequirements: [],
      semanticTerms: [
        ...intent.appliedAliases.map((a) => ({
          term: a.to,
          reason: `查詢「${a.from}」對應正式法規用語「${a.to}」`,
        })),
        ...intent.keywords.map((kw) => ({
          term: kw,
          reason: `與本次查詢相關之工安關鍵詞「${kw}」`,
        })),
      ],
    });

    return finalize(
      {
        status: 'answered',
        answer: honestAnswer,
        answerMode: 'RULE_BASED_VERIFIED',
        llmStatus: 'SKIPPED',
        keyRequirements: [],
        applicableConditions: [
          directMatch.guidance.relatedRegulationNote,
          directMatch.guidance.ownerSpecNote,
        ],
        exceptions: [],
        safetyNotes: [
          directMatch.guidance.generalSafetyAdvice,
          directMatch.guidance.clarificationPrompt,
        ],
        citations,
        crossLawChecks,
        comparisonDiff: null,
        highlights: honestHighlights,
        clarificationOptions: [],
        verificationStatus: 'PARTIAL_MANUAL_CHECK',
        verificationNotes: [
          `【無直接明文規範保護】${directMatch.reason}`,
          '為防止 AI 憑記憶推測法規數值，本題由防幻覺檢核引擎直接回覆並區分相關法規、業主規範與一般安全建議。',
        ],
        ragLayers: ragLayersMeta,
        intentAnalysis: intentAnalysisDto,
        directMatchStatus: 'NO_DIRECT_RULE',
        noDirectRuleGuidance: directMatch.guidance,
      },
      intent.detectedTopic,
      true
    );
  }

  // LAYER 4b: LLM Synthesis + Strengthened Completeness Verification + Semantic Highlights
  const llmResult = await synthesizeWithLlm(
    env,
    sanitized.value,
    keyRequirements,
    activeCitations,
    fetchImpl,
    intent.day7Intent
  );

  const verification = verifyLlmOutput(llmResult.summaryAnswer, keyRequirements, citations, {
    intentType: intent.intentType,
    userQuery: sanitized.value,
    day7Intent: intent.day7Intent,
  });

  const applicableConditions = Array.from(
    new Set([
      ...crossLawChecks.map((c) => c.warning),
      ...nonActiveWarnings,
      ...keyRequirements.map((k) => `${k.requirementItem}：${k.applicableConditions}`),
    ])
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
      ? ['目前 Worker 尚未設定 LLM_API_KEY，本回覆由分層規則檢索與官方原文比對資料庫直接產生（非模擬 AI 答案）。']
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
      safetyNotes: [...defaultSafetyNotes, ...aliasNotes, ...attachmentNotice],
      citations,
      attachments: citedAttachmentList.slice(0, 6).map((a) => ({
        id: a.id,
        pcode: a.pcode,
        articleNo: a.article_no_normalized ? `第 ${a.article_no_normalized} 條` : '',
        title: a.title,
        officialUrl: a.official_url,
        effectiveDate: a.effective_date,
        parseStatus: a.parse_status,
        parseNote: a.parse_note,
      })),
      scheduleEntries: matchedSchedules.map((s) => ({
        id: s.id,
        pcode: s.pcode,
        regulationName: s.regulation_name,
        articleNo: s.article_no,
        scheduleNo: s.schedule_no,
        scheduleTitle: s.schedule_title,
        targetRole: s.target_role,
        metricItem: s.metric_item,
        valueText: s.value_text,
        applicableConditions: s.applicable_conditions,
        exceptionsNotes: s.exceptions_notes,
        effectiveVersion: s.effective_version,
        effectiveDate: s.effective_date,
        officialPdfUrl: s.official_pdf_url,
        sourcePage: s.source_page,
        reviewStatus: s.review_status,
      })),
      crossLawChecks,
      comparisonDiff: null,
      highlights,
      clarificationOptions: [],
      verificationStatus: verification.verificationStatus,
      verificationNotes: [
        ...verification.notes,
        ...crossLawChecks.map((c) => c.warning),
        ...nonActiveWarnings,
        ...llmNotice,
      ],
      tokenUsage: llmResult.tokenUsage,
      ragLayers: ragLayersMeta,
      intentAnalysis: intentAnalysisDto,
      directMatchStatus: directMatch.status,
      noDirectRuleGuidance: null,
    },
    intent.detectedTopic,
    true
  );
}

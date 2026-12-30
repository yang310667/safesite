/**
 * SafeSite Day 7 — Precision RAG Reranker, Direct-Match Coverage Guard & Anti-Hallucination Formatter
 *
 * Responsibilities:
 * 1. Co-occurrence reranking: prioritize provisions matching BOTH `targetObject` AND `queryPurpose`.
 * 2. Numeric & unit boost: prioritize clauses containing numbers/units matching the requested dimension.
 * 3. Cross-topic noise suppression: prevent unrelated articles (e.g. wood scaffold posts when asking
 *    about safety lifeline posts) from polluting citations.
 * 4. Honest `NO_DIRECT_RULE` detection: when the knowledge base lacks a direct statutory number or rule
 *    for the specific component/dimension asked (e.g., lifeline post wall thickness mm, O2 18% from
 *    unimported Hypoxia Prevention Rules, ELCB mA sensitivity), refuse to let LLM speculate and clearly
 *    separate: Related Regulation / Owner Spec / General Safety Advice / Clarification Prompt.
 */

import type {
  KeyRequirementCard,
  RegulationArticleRecord,
  RegulationCitation,
  SafetyRequirementRecord,
} from '../types';
import type { Day7IntentAnalysis, NumericDimension } from './intentAnalyzer';

export type DirectMatchStatus = 'DIRECT_MATCH' | 'PARTIAL_TOPIC_ONLY' | 'NO_DIRECT_RULE';

export interface NoDirectRuleGuidance {
  missingDetail: string;
  relatedRegulationNote: string;
  ownerSpecNote: string;
  generalSafetyAdvice: string;
  clarificationPrompt: string;
}

export interface DirectMatchAssessment {
  status: DirectMatchStatus;
  guidance: NoDirectRuleGuidance | null;
  reason: string;
}

const NUMERIC_VALUE_REGEX =
  /(?:\d+(?:\.\d+)?|[一二兩三四五六七八九十百千○．]+)\s*(?:公尺|公分|公釐|mm|毫米|度|公斤|伏特|千伏特|毫安培|mA|小時|年|個月|平方公分|平方公尺|%|倍|條|名|人|處)/;

function textMatchesDimensionUnits(text: string, dimension: NumericDimension | null): boolean {
  if (!dimension) return true;
  switch (dimension) {
    case 'spacing':
      return /(?:間距|間隔|每隔|相鄰).*(?:\d|[一二三四五六七八九十]).*(?:公尺|公分)|L=4/.test(text);
    case 'thickness':
      return /(?:厚度|壁厚|管厚|直徑|斷面).*(?:\d|[一二三四五六七八九十]).*(?:公分|公釐|mm|平方公分)/.test(text);
    case 'concentration':
      return /(?:氧氣|濃度).*(?:\d|[一二三四五六七八九十]).*(?:%|百分比|ppm)|百分之十八|18%/.test(text);
    case 'current':
      return /(?:毫安培|mA|感度電流|動作電流|0\.1\s*秒|零點一秒)/.test(text);
    case 'width':
      return /寬度.*(?:\d|[一二三四五六七八九十]).*(?:公分|公尺)/.test(text);
    case 'height':
      return /(?:高度|高差|攔截高度|低於.*頂點).*(?:\d|[一二三四五六七八九十]).*(?:公尺|公分)/.test(text);
    case 'gap':
      return /(?:縫隙|間隙|開口距離|柵條間隔|網目).*(?:\d|[一二三四五六七八九十]).*(?:公分|平方公分)/.test(text);
    case 'angle':
      return /(?:角度|夾角|傾斜|斜度).*(?:\d|[一二三四五六七八九十]).*度/.test(text);
    case 'strength':
      return /(?:強度|拉力|荷重|載重|安全係數).*(?:\d|[一二三四五六七八九十])/.test(text);
    case 'voltage':
      return /(?:伏特|千伏特|電壓).*(?:\d|[一二三四五六七八九十])|(?:一百五十|150)伏特/.test(text);
    case 'retention':
      return /(?:保存|留存).*(?:\d|[一二三四五六七八九十]).*年/.test(text);
    case 'distance':
      return /(?:距離|淨距|前方|步行).*(?:\d|[一二三四五六七八九十]).*(?:公尺|公分)/.test(text);
    case 'ratio':
      return /(?:百分之|%).*(?:截斷|減少|延伸)|(?:延伸|減少).*(?:百分之|%)/.test(text);
    case 'count':
      return /(?:一條安全帶|一名勞工|二人共用|條數)/.test(text);
    case 'hours':
      return /(?:小時|時數)/.test(text);
    default:
      return NUMERIC_VALUE_REGEX.test(text);
  }
}

/**
 * Day 7 Requirement Rerank Delta:
 * Rewards exact `targetObject` + `queryPurpose` co-occurrence and demotes mismatched specs
 * (e.g., prevents 2300kg strength card from outranking 10m anchor spacing when asking about spacing!).
 */
export function computeRequirementIntentAdjustment(
  req: SafetyRequirementRecord,
  day7: Day7IntentAnalysis
): number {
  let delta = 0;
  const hay = `${req.requirement_item} ${req.equipment_type} ${req.keywords} ${req.applicable_conditions} ${req.verbatim_excerpt}`;

  const objectMatched =
    day7.targetObjectSynonyms.length > 0 &&
    day7.targetObjectSynonyms.some((syn) => syn.length >= 2 && hay.includes(syn));

  const purposeMatched =
    day7.purposeSynonyms.length > 0 &&
    day7.purposeSynonyms.some((syn) => syn.length >= 2 && hay.includes(syn));

  if (objectMatched && purposeMatched) {
    delta += 42;
  } else if (objectMatched) {
    delta += 14;
  }

  // Exact numeric dimension match boost
  if (day7.numericRequirement.required && day7.numericRequirement.dimension) {
    if (textMatchesDimensionUnits(hay, day7.numericRequirement.dimension)) {
      delta += 24;
    }
  }

  // High-precision disambiguation rules for common site confusions
  if (day7.topic === '安全母索及墜落防護') {
    if (day7.numericRequirement.dimension === 'spacing') {
      if (req.id === 'REQ-LIFELINE-ANCHOR-SPACING') delta += 75;
      if (req.id === 'REQ-LIFELINE-STRENGTH') delta -= 35;
      if (req.article_id !== 'N0060014-23') delta -= 60;
    } else if (day7.numericRequirement.dimension === 'count') {
      if (day7.applicableConditions.includes('垂直設置') && req.id === 'REQ-LIFELINE-VERTICAL-USERS') {
        delta += 70;
      } else if (req.id === 'REQ-LIFELINE-PER-SPAN-HARNESS') {
        delta += 65;
      }
      if (req.id === 'REQ-LIFELINE-STRENGTH') delta -= 30;
    } else if (day7.numericRequirement.dimension === 'strength') {
      if (req.id === 'REQ-LIFELINE-STRENGTH') delta += 60;
    } else if (day7.numericRequirement.dimension === 'thickness') {
      // Wall thickness of lifeline posts is NOT in REQ-LIFELINE-ANCHOR-SPACING or scaffolding reqs
      if (req.article_id !== 'N0060014-23') delta -= 80;
    }
  }

  if (day7.topic === '施工架及工作臺') {
    if (day7.targetObject === '施工架立柱' && day7.numericRequirement.dimension === 'spacing') {
      if (req.id === 'REQ-SCAFFOLD-SINGLE-POST-SPACING') delta += 65;
      if (req.id === 'REQ-LIFELINE-ANCHOR-SPACING') delta -= 70;
    }
    if (day7.numericRequirement.dimension === 'distance' && req.id === 'REQ-SCAFFOLD-ACCESS-WALK') {
      delta += 65;
    }
  }

  if (day7.topic === '開口防護') {
    if (day7.targetObject === '護欄杆柱' && req.id === 'REQ-GUARDRAIL-STEEL-POST-SPACING') {
      delta += 65;
    }
    if (day7.targetObject === '開口護蓋／柵條' && req.id === 'REQ-COVER-GRATE-GAP') {
      delta += 55;
    }
  }

  if (day7.topic === '吊掛作業') {
    if (day7.targetObject === '起重機吊鉤／防滑舌片' && day7.numericRequirement.dimension === 'strength') {
      if (req.id === 'REQ-CRANE-HOOK-SAFETY-FACTOR') delta += 70;
      if (req.id === 'REQ-CRANE-HOOK-ANTI-DROP') delta -= 15;
    } else if (day7.targetObject === '起重機吊鉤／防滑舌片' && req.id === 'REQ-CRANE-HOOK-ANTI-DROP') {
      delta += 65;
    }
    if (day7.targetObject === '過捲預防裝置' && req.id === 'REQ-CRANE-OVERWIND-DIST') delta += 70;
    if (day7.targetObject === '吊掛用鋼索' && req.id === 'REQ-CRANE-WIRE-ROPE-DISCARD') delta += 70;
    if (day7.targetObject === '吊掛用吊鏈' && req.id === 'REQ-CRANE-CHAIN-DISCARD') delta += 70;
  }

  if (day7.topic === '局限空間') {
    if (day7.numericRequirement.dimension === 'retention' && req.id === 'REQ-CONFINED-RECORD-3Y') {
      delta += 70;
    }
    if (day7.targetObject === '局限空間進入許可' && day7.numericRequirement.dimension !== 'retention' && req.id === 'REQ-CONFINED-PERMIT-SIGN') {
      delta += 65;
    }
    if (day7.targetObject === '氧氣及危害物質濃度測定' && req.id === 'REQ-CONFINED-OXYGEN-MONITOR') {
      delta += 55;
    }
  }

  if (day7.topic === '臨時用電') {
    if (day7.targetObject === '漏電斷路器' && req.id === 'REQ-ELCB-TEMP-POWER-150V') delta += 70;
    if (day7.targetObject === '交流電焊機／自動電擊防止裝置' && req.id === 'REQ-WELDER-SHOCK-PREVENT') delta += 70;
    if (day7.targetObject === '高壓／特高壓帶電電路' && req.id === 'REQ-HV-INSULATION-60CM') delta += 70;
  }

  return delta;
}

/**
 * Day 7 Article Rerank Delta:
 * Boosts articles containing BOTH the specific component AND the query purpose + numeric/unit matches;
 * suppresses cross-topic noise (e.g., scaffolding posts when asking about safety lifelines).
 */
export function computeArticleIntentAdjustment(
  art: RegulationArticleRecord,
  day7: Day7IntentAnalysis
): number {
  let delta = 0;
  const text = `${art.chapter || ''} ${art.full_text}`;

  const objectHits = day7.targetObjectSynonyms.filter(
    (syn) => syn.length >= 2 && text.includes(syn)
  ).length;
  const purposeHits = day7.purposeSynonyms.filter(
    (syn) => syn.length >= 2 && text.includes(syn)
  ).length;

  // Co-occurrence boost: BOTH target object AND query purpose present in same article!
  if (objectHits > 0 && purposeHits > 0) {
    delta += 48 + Math.min(20, (objectHits + purposeHits) * 4);
  } else if (objectHits > 0) {
    delta += 16;
  } else if (day7.targetObject !== null) {
    // Penalize articles that don't mention the requested object or any of its official synonyms
    delta -= 18;
  }

  // Numeric & unit constraint boost when user asks a quantitative question
  if (day7.numericRequirement.required) {
    if (textMatchesDimensionUnits(text, day7.numericRequirement.dimension)) {
      delta += 26;
    } else if (NUMERIC_VALUE_REGEX.test(text)) {
      delta += 5;
    }
  }

  // Strict cross-topic noise suppression
  if (day7.topic === '安全母索及墜落防護') {
    if (art.id === 'N0060014-23') delta += 70;
    // Suppress scaffolding post articles (e.g. wood/bamboo/single-pipe scaffold posts) on lifeline queries!
    if (
      art.id === 'N0060014-54' ||
      art.id === 'N0060014-55' ||
      art.id === 'N0060014-60' ||
      art.id === 'N0060014-48' ||
      art.id === 'N0060014-51'
    ) {
      delta -= 95;
    }
  }

  if (day7.topic === '吊掛作業') {
    if (day7.targetObject === '起重機吊鉤／防滑舌片') {
      if (day7.numericRequirement.dimension === 'strength' && art.id === 'N0060009-97') delta += 75;
      else if (art.id === 'N0060009-90' || art.id === 'N0060009-155-1') delta += 70;
    }
    if (day7.targetObject === '過捲預防裝置' && art.id === 'N0060009-91') delta += 75;
    if (day7.targetObject === '吊掛用鋼索' && art.id === 'N0060009-99') delta += 75;
    if (day7.targetObject === '吊掛用吊鏈' && art.id === 'N0060009-98') delta += 75;
  }

  if (day7.topic === '局限空間') {
    if (art.id.startsWith('N0060009-29-')) delta += 35;
    if (day7.numericRequirement.dimension === 'retention' && (art.id === 'N0060009-29-5' || art.id === 'N0060009-29-6')) {
      delta += 60;
    }
    if (day7.targetObject === '氧氣及危害物質濃度測定' && (art.id === 'N0060009-29-4' || art.id === 'N0060009-29-7')) {
      delta += 60;
    }
    // Suppress gas cylinder storage / welding oxygen articles on confined space queries
    if (['N0060009-16', 'N0060009-16-1', 'N0060009-108', 'N0060009-189', 'N0060009-190'].includes(art.id)) {
      delta -= 90;
    }
  }

  if (day7.topic === '臨時用電') {
    if (day7.targetObject === '漏電斷路器' && art.id === 'N0060009-243') delta += 75;
    if (day7.targetObject === '交流電焊機／自動電擊防止裝置' && art.id === 'N0060009-250') delta += 75;
    if (day7.targetObject === '高壓／特高壓帶電電路' && art.id === 'N0060009-259') delta += 75;
  }

  return delta;
}

/**
 * Checks whether Pass 1 retrieval lacks strong object+purpose coverage and warrants a Pass 2 reformulated query.
 */
export function needsSecondPassRetrieval(
  candidates: RegulationArticleRecord[],
  day7: Day7IntentAnalysis
): boolean {
  if (candidates.length === 0) return true;
  if (!day7.targetObject && day7.reformulatedTerms.length === 0) return false;
  const hasStrongMatch = candidates.some((art) => {
    const text = `${art.chapter || ''} ${art.full_text}`;
    const objOk =
      day7.targetObjectSynonyms.length === 0 ||
      day7.targetObjectSynonyms.some((s) => s.length >= 2 && text.includes(s));
    const purpOk =
      day7.purposeSynonyms.length === 0 ||
      day7.purposeSynonyms.some((s) => s.length >= 2 && text.includes(s));
    return objOk && purpOk;
  });
  return !hasStrongMatch;
}

/**
 * Anti-irrelevant citation pruning:
 * Keeps only articles genuinely relevant to the user's intent (never cites scaffolding articles
 * just to fill up 4 citation slots on a safety-lifeline question!).
 */
export function pruneIrrelevantRankedArticles(
  ranked: Array<{ art: RegulationArticleRecord; score: number }>,
  day7: Day7IntentAnalysis,
  pinnedIds: Set<string>,
  maxSelected: number
): RegulationArticleRecord[] {
  if (ranked.length === 0) return [];
  const topScore = ranked[0].score;
  const isStrictPrecisionDomain =
    day7.topic === '安全母索及墜落防護' ||
    day7.topic === '吊掛作業' ||
    day7.topic === '局限空間' ||
    day7.topic === '臨時用電';
  const minThreshold = isStrictPrecisionDomain ? Math.max(25, topScore * 0.45) : 15;

  const kept: RegulationArticleRecord[] = [];
  for (const item of ranked) {
    if (kept.length >= maxSelected) break;
    // Always keep the top result if positive; drop negatively-adjusted cross-topic noise!
    if (kept.length === 0 && item.score > 0) {
      kept.push(item.art);
      continue;
    }
    if (item.score < minThreshold && !pinnedIds.has(item.art.id)) {
      continue;
    }
    // Extra guard: on lifeline queries, never include scaffolding post/plank articles
    if (
      day7.topic === '安全母索及墜落防護' &&
      ['N0060014-48', 'N0060014-51', 'N0060014-54', 'N0060014-55', 'N0060014-60'].includes(item.art.id)
    ) {
      continue;
    }
    kept.push(item.art);
  }
  return kept;
}

/**
 * Evaluates whether the retrieved active regulations actually contain a DIRECT statutory answer
 * to the specific component & numeric dimension the user asked for.
 *
 * Prevents LLM hallucination on known statutory gaps in the 7 imported laws:
 * - e.g. 安全母索立柱鋼管壁厚 (mm) -> NOT specified in N0060014-23
 * - e.g. 局限空間氧氣濃度百分比下限 -> in 《缺氧症預防規則》, NOT imported in current 7 laws
 * - e.g. 漏電斷路器額定感度電流 (mA) -> N0060009-243 specifies 「高敏感度、高速型」 without mA figure
 */
export function evaluateDirectMatchCoverage(
  day7: Day7IntentAnalysis,
  cards: KeyRequirementCard[],
  activeCitations: RegulationCitation[]
): DirectMatchAssessment {
  const dim = day7.numericRequirement.dimension;
  const allOfficialText = activeCitations.map((c) => c.fullText).join('\n');

  // Case 1: Safety lifeline post steel pipe wall thickness (mm) — not directly specified in MOJ N0060014-23
  if (day7.topic === '安全母索及墜落防護' && dim === 'thickness') {
    const hasThicknessInArt23 = /(?:壁厚|管厚|厚度|mm|公釐)/.test(
      activeCitations.filter((c) => c.articleId === 'N0060014-23').map((c) => c.fullText).join('\n')
    );
    if (!hasThicknessInArt23) {
      return {
        status: 'NO_DIRECT_RULE',
        reason: '《營造安全衛生設施標準》第 23 條僅規範強度與錨錠拉力（每人 2,300 公斤以上），未明定安全母索立柱鋼管壁厚公釐數。',
        guidance: {
          missingDetail:
            '目前法規知識庫未找到針對「安全母索立柱鋼管壁厚（公釐／mm）」之直接明文數值規定。為避免錯誤引導，系統不自行推測壁厚數值。',
          relatedRegulationNote:
            '相關法規依據：《營造安全衛生設施標準》第 23 條第 3 款係以「效能與強度」規範——安全帶或安全母索繫固之錨錠（含立柱結構），至少應能承受每人 2,300 公斤之拉力；另第 8 款第 1 目規範水平安全母索相鄰二錨錠點最大間距為 L=4(H-3)（H≧3.8 公尺，上限 10 公尺）。',
          ownerSpecNote:
            '業主／專案內部規範提醒：實務上立柱管徑、壁厚與材質多由結構技師強度計算、施工計畫或業主工地標準圖說訂定，請查閱本案核定之施工圖說與業主安全規範。',
          generalSafetyAdvice:
            '一般安全建議：立柱設置前應確認結構強度計算書能承受每人 2,300 公斤以上拉力，並於使用前及承受衝擊後檢點有無變形、鏽蝕或鬆脫。',
          clarificationPrompt:
            '若您其實想查詢「護欄鋼管直徑（≥ 3.8 公分）」或「安全母索錨錠點間距（≤ 10 公尺）」，可點擊重新查詢進一步確認。',
        },
      };
    }
  }

  // Case 2: Confined space oxygen percentage threshold (缺氧症預防規則 not yet imported in D1)
  if (day7.topic === '局限空間' && dim === 'concentration') {
    const hasExactPctInD1 = /(?:百分之十八|18\s*%|氧氣濃度.*(?:\d|[一二三四五六七八九十]).*%)/.test(
      allOfficialText
    );
    if (!hasExactPctInD1) {
      return {
        status: 'NO_DIRECT_RULE',
        reason: '目前知識庫已收錄《職業安全衛生設施規則》第 29-4 條與第 29-7 條，尚未收錄《缺氧症預防規則》全文，故不含氧氣濃度百分比直接條文。',
        guidance: {
          missingDetail:
            '目前法規知識庫未找到「局限空間氧氣濃度百分比下限」之直接明文數值（該數值規定於《缺氧症預防規則》，目前尚未匯入本系統 7 部核心法規庫；系統嚴禁憑 AI 記憶推測百分比數值）。',
          relatedRegulationNote:
            '相關法規依據：依已收錄之《職業安全衛生設施規則》第 29-4 條，局限空間作業前應置備測定儀器確認氧氣及危害物質濃度，並於作業期間採取連續確認措施（紀錄保存 3 年）；另依第 29-7 條第 3 款，屬缺氧危險作業者應指定缺氧作業主管並依《缺氧症預防規則》辦理。',
          ownerSpecNote:
            '業主／廠務內部規範提醒：科技廠區及營建業主之入槽許可標準（含氧氣、可燃性氣體 LEL、硫化氫及一氧化碳警戒值）常訂有較法定更嚴格之管制值，請同步核對廠區局限空間進入許可表單。',
          generalSafetyAdvice:
            '一般安全建議：入槽前務必先實施強制通風換氣、以校正合格氣體偵測器於不同深度量測確認並由作業主管簽署進入許可，切勿未測定即進入。',
          clarificationPrompt:
            '請直接至全國法規資料庫查閱《缺氧症預防規則》最新條文；或可改查詢本庫已收錄之「局限空間進入許可應載事項」或「紀錄保存年限（3 年）」。',
        },
      };
    }
  }

  // Case 3: ELCB rated sensitivity current (mA) / tripping time (sec) — N0060009-243 says 「高敏感度、高速型」 without mA
  if (day7.topic === '臨時用電' && dim === 'current') {
    const hasMaInD1 = /(?:毫安培|mA|30\s*mA|0\.1\s*秒)/.test(allOfficialText);
    if (!hasMaInD1) {
      return {
        status: 'NO_DIRECT_RULE',
        reason: '《職業安全衛生設施規則》第 243 條僅明定「高敏感度、高速型」漏電斷路器，未於條文記載毫安培（mA）數值。',
        guidance: {
          missingDetail:
            '目前法規知識庫未找到漏電斷路器「額定感度電流（毫安培／mA）或動作秒數」之直接明文數值；已收錄條文僅規範其等級特性，系統嚴禁由 AI 自行推測補填法規數值。',
          relatedRegulationNote:
            '相關法規依據：依《職業安全衛生設施規則》第 243 條，使用對地電壓 150 伏特以上移動式／攜帶式電動機具、潮濕或鋼架等良導體場所電動機具，以及建築或工程作業臨時用電設備，均應設置適合其規格、具有「高敏感度、高速型」能確實動作之防止感電用漏電斷路器（並依第 239 條符合國家標準規格）。',
          ownerSpecNote:
            '業主／專案內部規範提醒：具體額定感度電流（mA）與動作時間（秒）應查對 CNS 國家標準、用戶用電設備裝置規則及業主臨時用電管理辦法。',
          generalSafetyAdvice:
            '一般安全建議：臨時配電盤之漏電斷路器應每月及使用前按壓測試鈕確認動作正常，並張貼點檢紀錄與單線圖。',
          clarificationPrompt:
            '若您想確認「哪些電壓（150 伏特以上）與場所必須裝設漏電斷路器」，下方已列出《職業安全衛生設施規則》第 243 條完整原文供核對。',
        },
      };
    }
  }

  // Generic check: if numeric question asked with a specific dimension and NEITHER cards NOR active citations contain matching dimension units
  if (
    day7.numericRequirement.required &&
    dim !== null &&
    dim !== 'general' &&
    cards.length === 0 &&
    !textMatchesDimensionUnits(allOfficialText, dim)
  ) {
    return {
      status: 'PARTIAL_TOPIC_ONLY',
      reason: `檢索到相關主題條文，但未於條文中發現針對「${day7.numericRequirement.dimensionLabel ?? day7.queryPurpose}」之直接明文數值。`,
      guidance: null,
    };
  }

  return { status: 'DIRECT_MATCH', guidance: null, reason: '檢索條文與查詢對象及目的直接相符。' };
}

/**
 * Formats a concise, field-ready 4-part direct answer for `NO_DIRECT_RULE` cases
 * WITHOUT invoking LLM speculation on missing statutory values.
 */
export function buildNoDirectRuleAnswer(
  guidance: NoDirectRuleGuidance,
  activeCitations: RegulationCitation[]
): string {
  const lawList = activeCitations
    .slice(0, 3)
    .map((c) => `《${c.regulationName}》${c.articleNo}`)
    .join('、');

  return [
    `【直接結論】${guidance.missingDetail}`,
    `【相關法規依據】${guidance.relatedRegulationNote}${lawList ? `（參考條文：${lawList}）` : ''}`,
    `【業主內部規範】${guidance.ownerSpecNote}`,
    `【一般安全建議】${guidance.generalSafetyAdvice}`,
    `【建議釐清】${guidance.clarificationPrompt}`,
  ].join('\n');
}

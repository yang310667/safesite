import type {
  HighlightType,
  KeyRequirementCard,
  LlmHighlightCandidate,
  RegulationCitation,
  RegulationHighlight,
} from '../types';

const VALID_HIGHLIGHT_TYPES = new Set<HighlightType>([
  'keyword',
  'numeric',
  'obligation',
  'prohibition',
  'condition',
  'exception',
]);

const TYPE_PRIORITY: Record<HighlightType, number> = {
  numeric: 6,
  prohibition: 5,
  exception: 4,
  obligation: 3,
  condition: 2,
  keyword: 1,
};

const MAX_HIGHLIGHTS_PER_ARTICLE = 24;

// Arabic or Chinese numeric expression (e.g. 40, 1.5, 2,300, 四十, 二點五, 一．五, 二千三百, 百分之二十, 三分之一)
const CN_NUM = '[零一二兩三四五六七八九十百千萬點．]+';
const AR_NUM = '\\d+(?:,\\d{3})*(?:[.．]\\d+)?';

const UNIT_EXPR =
  '(?:平方公分|平方公尺|公分|公尺|公釐|毫米|公斤|公噸|公升|度|分鐘|小時|伏特|kV|V|ppm|dBA|處|根|名|人|倍|層|架|次|日|週|月|年)';

const RATIO_EXPR = `(?:百分之${CN_NUM}|${CN_NUM}分之${CN_NUM}|${AR_NUM}\\s*%)`;
const QUANTITY_EXPR = `(?:${CN_NUM}|${AR_NUM})\\s*${UNIT_EXPR}`;
const CORE_NUM_UNIT_EXPR = `(?:${RATIO_EXPR}|${QUANTITY_EXPR})`;
const RANGE_TAIL_EXPR = `(?:(?:至|到|～|~)${CORE_NUM_UNIT_EXPR})?`;

const PREFIX_EXPR =
  '(?:留存紀錄或文件|留存紀錄|應留存紀錄或文件|應留存紀錄|應保存|至少保存|保存期間|保存|不得少於|不少於|不得大於|不得小於|不得超過|不超過|至多採認|應各增列|應增列|增列|應在|應大於|應小於|應有|應保持在|至少應延伸|至少應能承受每人|至少應有|至少|高差超過|高度超過|高度未滿|高度應在|高度在|高度|寬度大於|寬度應在|寬度不得小於|寬度在|厚度應在|長度應在|深度達|深度超過|深度在|距離不得超過|距離不得小於|距離應在|距離在|角度應在|傾角應在|坡度不得超過|攔截高度在|攔截高度超過|間隔不得大於|間隔在|間距不得超過|間距應小於|間距應在|間距在|直徑均不得小於|直徑|載重應以|安全係數應在|每週|每隔|每|達|超過|未滿|未達|大於|小於|低於|距地面上)?';

const SUFFIX_EXPR = '(?:以上|以下|以內|為限|以下之位置|之荷重|之拉力|左右)?';

const NUMERIC_LIMIT_REGEX = new RegExp(
  `${PREFIX_EXPR}${CORE_NUM_UNIT_EXPR}${RANGE_TAIL_EXPR}${SUFFIX_EXPR}`,
  'g'
);

const NON_SAFETY_NUMERIC_EXCLUSIONS: RegExp[] = [
  /^[零一二三四五六七八九十百\d]+年$/, // Standalone amendment years e.g. 一百十五年 (keeps 留存紀錄三年 / 保存三年 / 應保存十年!)
  /^\d{4}年?$/, // Calendar years
  /^第?\s*[零一二三四五六七八九十百\d-]+\s*[條項款目]/, // Article / paragraph numbers
  /^(?:CNS|ISO)\s*[\d-]+/i, // Standard document numbers
];

function isExcludedNumericContext(fullText: string, start: number, end: number, matchText: string): boolean {
  if (NON_SAFETY_NUMERIC_EXCLUSIONS.some((re) => re.test(matchText))) {
    return true;
  }
  const before = fullText.slice(Math.max(0, start - 8), start);
  const after = fullText.slice(end, Math.min(fullText.length, end + 6));

  // Exclude ROC date patterns like 中華民國一百十五年六月三十日
  if (/民國\s*$/.test(before)) return true;
  if (/[零一二三四五六七八九十百\d]+年$/.test(before) && /^(?:[零一二三四五六七八九十\d]+[月日]|[月日])/.test(after)) {
    return true;
  }
  if (/年$/.test(matchText) && /^[零一二三四五六七八九十\d]+月/.test(after)) return true;
  if (/月$/.test(matchText) && /^[零一二三四五六七八九十\d]+日/.test(after)) return true;
  if (/日$/.test(matchText) && /[零一二三四五六七八九十\d]+月$/.test(before)) return true;
  if (/月$/.test(matchText) && /[零一二三四五六七八九十百\d]+年$/.test(before)) return true;

  // Exclude standard code prefixes like CNS 4750, ISO 22846
  if (/(?:CNS|ISO)\s*$/i.test(before)) return true;

  // Exclude article references like "第五十九條" or "第19條"
  if (/第\s*$/.test(before) && /^(?:條|項|款|目)/.test(after)) return true;

  // Exclude standalone "一人" / "二人" only when part of general legal pronoun like "他人" or "互推一人"
  if (/^(?:一人|他人)$/.test(matchText) && /互推$/.test(before)) return true;

  // Exclude legal wording like "一度" / "一般" / "一時" if ever matched
  if (/^(?:一度|一時|一日)$/.test(matchText) && !/(?:每|至少|超過|未滿|以上|以下|以內)/.test(matchText)) {
    return true;
  }

  return false;
}

/**
 * Deterministic rule-based extraction of safety numeric limits (Arabic & Chinese numbers + units + comparison operators).
 */
export function extractNumericHighlights(articleId: string, fullText: string): RegulationHighlight[] {
  const results: RegulationHighlight[] = [];
  const regex = new RegExp(NUMERIC_LIMIT_REGEX.source, 'g');
  let m: RegExpExecArray | null;

  while ((m = regex.exec(fullText)) !== null) {
    const text = m[0].trim();
    if (!text) continue;
    const startOffset = m.index + m[0].indexOf(text);
    const endOffset = startOffset + text.length;

    if (isExcludedNumericContext(fullText, startOffset, endOffset, text)) {
      continue;
    }

    // Require either a unit or a ratio/percentage expression
    const hasUnit =
      new RegExp(UNIT_EXPR).test(text) ||
      text.includes('百分之') ||
      text.includes('分之') ||
      text.includes('%');
    if (!hasUnit) continue;

    results.push({
      articleId,
      text,
      type: 'numeric',
      reason: '法規安全數值與限制條件',
      startOffset,
      endOffset,
    });
  }

  return results;
}

/**
 * Locate exact verbatim occurrences of a phrase in fullText.
 * If context is supplied, prefers the occurrence whose surrounding window matches context best.
 */
export function locateVerbatimOffsets(
  fullText: string,
  targetText: string,
  context?: string,
  maxOccurrences = 6
): Array<{ startOffset: number; endOffset: number }> {
  const cleanTarget = targetText.trim();
  if (!cleanTarget || cleanTarget.length < 2) return [];

  const allMatches: Array<{ startOffset: number; endOffset: number }> = [];
  let cursor = 0;
  while (cursor < fullText.length) {
    const idx = fullText.indexOf(cleanTarget, cursor);
    if (idx === -1) break;
    allMatches.push({ startOffset: idx, endOffset: idx + cleanTarget.length });
    cursor = idx + cleanTarget.length;
  }

  if (allMatches.length === 0) return [];

  if (context && context.trim().length > cleanTarget.length && allMatches.length > 1) {
    const cleanCtx = context.trim();
    const ctxIdx = fullText.indexOf(cleanCtx);
    if (ctxIdx !== -1) {
      const innerIdx = cleanCtx.indexOf(cleanTarget);
      if (innerIdx !== -1) {
        const exactStart = ctxIdx + innerIdx;
        return [{ startOffset: exactStart, endOffset: exactStart + cleanTarget.length }];
      }
    }
    // Fallback: pick match with greatest overlap of context characters in nearby window
    let best = allMatches[0];
    let bestScore = -1;
    for (const m of allMatches) {
      const window = fullText.slice(Math.max(0, m.startOffset - 25), Math.min(fullText.length, m.endOffset + 25));
      let score = 0;
      for (const ch of cleanCtx) {
        if (window.includes(ch)) score += 1;
      }
      if (score > bestScore) {
        bestScore = score;
        best = m;
      }
    }
    return [best];
  }

  return allMatches.slice(0, maxOccurrences);
}

/**
 * Extract query-relevant semantic keywords (including alias-expanded official terms like 鷹架 -> 施工架).
 */
export function extractKeywordHighlights(
  articleId: string,
  fullText: string,
  semanticTerms: Array<{ term: string; reason: string }>
): RegulationHighlight[] {
  const results: RegulationHighlight[] = [];
  const dedupTerms = new Map<string, string>();
  for (const item of semanticTerms) {
    const t = item.term.trim();
    if (t.length >= 2 && !dedupTerms.has(t)) {
      dedupTerms.set(t, item.reason);
    }
  }

  for (const [term, reason] of dedupTerms.entries()) {
    const locs = locateVerbatimOffsets(fullText, term, undefined, 5);
    for (const loc of locs) {
      results.push({
        articleId,
        text: term,
        type: 'keyword',
        reason,
        startOffset: loc.startOffset,
        endOffset: loc.endOffset,
      });
    }
  }

  return results;
}

/**
 * Deterministic extraction of high-signal prohibition & exception clauses ONLY on matched articles
 * when relevant to the user's query (e.g., "不得...", "但...不在此限").
 */
export function extractFallbackClauseHighlights(
  articleId: string,
  fullText: string,
  relatedCards: KeyRequirementCard[],
  queryTerms: string[]
): RegulationHighlight[] {
  const results: RegulationHighlight[] = [];

  // 1. Highlight key exception clauses ("但...不在此限" / "...得不受限制" / "（...除外）")
  const exceptionRegex =
    /(?:但[^。\n]{4,95}(?:不在此限|得不受[^。\n]{0,15}限制|得免[^。\n]{2,30})|[^。\n]{4,45}得不受(?:[^。\n]{0,10})?限制|（[^）\n]{3,24}除外）)/g;
  let m: RegExpExecArray | null;
  while ((m = exceptionRegex.exec(fullText)) !== null) {
    const text = m[0];
    // Exception clauses on retrieved articles must remain clearly visible
    const relevant =
      relatedCards.length > 0 ||
      queryTerms.some((t) => t.length >= 2 && text.includes(t)) ||
      text.includes('不在此限') ||
      text.includes('得不受');
    if (!relevant) continue;
    results.push({
      articleId,
      text,
      type: 'exception',
      reason: '法規例外規定與排除條件',
      startOffset: m.index,
      endOffset: m.index + text.length,
    });
  }

  // 2. Highlight targeted prohibitions ("不得..." / "禁止...") that relate to query terms or directly constrain work
  const prohibitionRegex = /(?:不得[^，。\n；]{3,38}|禁止[^，。\n；]{3,32})/g;
  while ((m = prohibitionRegex.exec(fullText)) !== null) {
    const text = m[0];
    const nearby = fullText.slice(Math.max(0, m.index - 18), Math.min(fullText.length, m.index + text.length + 12));
    const relevant = queryTerms.some((t) => t.length >= 2 && nearby.includes(t));
    if (!relevant) continue;
    results.push({
      articleId,
      text,
      type: 'prohibition',
      reason: '法規明確禁止事項',
      startOffset: m.index,
      endOffset: m.index + text.length,
    });
  }

  // 3. Highlight core obligation/condition snippets from verified requirement cards on this article
  for (const card of relatedCards) {
    const excerpt = card.verbatimExcerpt.split('...')[0].trim();
    if (excerpt.length >= 8 && excerpt.length <= 90) {
      const locs = locateVerbatimOffsets(fullText, excerpt, undefined, 1);
      if (locs.length > 0) {
        results.push({
          articleId,
          text: excerpt,
          type: 'obligation',
          reason: `核心安全要求：${card.requirementItem}`,
          startOffset: locs[0].startOffset,
          endOffset: locs[0].endOffset,
        });
      }
    }
  }

  return results;
}

/**
 * Verify LLM highlight candidates strictly against D1 verbatim article fullText.
 * Drops any candidate whose text does not exist verbatim in the referenced article!
 */
export function verifyLlmHighlightCandidates(
  candidates: LlmHighlightCandidate[],
  citationMap: Map<string, RegulationCitation>
): RegulationHighlight[] {
  const verified: RegulationHighlight[] = [];
  for (const cand of candidates) {
    if (!cand || typeof cand.articleId !== 'string' || typeof cand.text !== 'string') continue;
    const cit = citationMap.get(cand.articleId);
    if (!cit) continue;
    const type: HighlightType = VALID_HIGHLIGHT_TYPES.has(cand.type) ? cand.type : 'obligation';
    const text = cand.text.trim();
    if (text.length < 2 || text.length > 160) continue;

    const locs = locateVerbatimOffsets(cit.fullText, text, cand.context, 2);
    for (const loc of locs) {
      // Final verbatim integrity assertion
      if (cit.fullText.slice(loc.startOffset, loc.endOffset) !== text) continue;
      verified.push({
        articleId: cit.articleId,
        text,
        type,
        reason: (cand.reason || 'AI 語意辨識重點條文').slice(0, 80),
        startOffset: loc.startOffset,
        endOffset: loc.endOffset,
      });
    }
  }
  return verified;
}

/**
 * Resolves overlapping spans deterministically per article:
 * - Higher priority type wins (numeric > prohibition > exception > obligation > condition > keyword)
 * - Within same priority, longer/more specific span wins
 * - Final output is strictly sorted by startOffset and guaranteed non-overlapping
 */
export function resolveOverlapsForArticle(
  highlights: RegulationHighlight[],
  fullText: string
): RegulationHighlight[] {
  // Filter invalid bounds & assert exact verbatim match
  const valid = highlights.filter(
    (h) =>
      h.startOffset >= 0 &&
      h.endOffset > h.startOffset &&
      h.endOffset <= fullText.length &&
      fullText.slice(h.startOffset, h.endOffset) === h.text
  );

  // Sort by priority desc, then span length desc (except for numeric vs super-long obligation)
  const prioritized = [...valid].sort((a, b) => {
    const pDiff = TYPE_PRIORITY[b.type] - TYPE_PRIORITY[a.type];
    if (pDiff !== 0) return pDiff;
    const lenDiff = b.endOffset - b.startOffset - (a.endOffset - a.startOffset);
    if (lenDiff !== 0) return lenDiff;
    return a.startOffset - b.startOffset;
  });

  const accepted: RegulationHighlight[] = [];
  for (const item of prioritized) {
    if (accepted.length >= MAX_HIGHLIGHTS_PER_ARTICLE) break;
    const overlaps = accepted.some(
      (ex) => item.startOffset < ex.endOffset && item.endOffset > ex.startOffset
    );
    if (!overlaps) {
      accepted.push(item);
    }
  }

  return accepted.sort((a, b) => a.startOffset - b.startOffset);
}

/**
 * Main entry point: combines deterministic numeric + semantic keyword + verified LLM candidates
 * + clause fallbacks across all retrieved citations, guaranteed safe and non-throwing.
 */
export function buildVerifiedHighlights(params: {
  citations: RegulationCitation[];
  keyRequirements: KeyRequirementCard[];
  semanticTerms: Array<{ term: string; reason: string }>;
  llmCandidates?: LlmHighlightCandidate[];
}): RegulationHighlight[] {
  try {
    const { citations, keyRequirements, semanticTerms, llmCandidates = [] } = params;
    const citationMap = new Map(citations.map((c) => [c.articleId, c]));
    const verifiedFromLlm = verifyLlmHighlightCandidates(llmCandidates, citationMap);
    const queryTermStrings = semanticTerms.map((s) => s.term);

    const allResolved: RegulationHighlight[] = [];

    for (const cit of citations) {
      const articleCards = keyRequirements.filter(
        (k) => `${k.pcode}-${k.articleNo.replace(/[^0-9-]/g, '')}` === cit.articleId
      );

      const numericHl = extractNumericHighlights(cit.articleId, cit.fullText);
      const keywordHl = extractKeywordHighlights(cit.articleId, cit.fullText, semanticTerms);
      const llmHl = verifiedFromLlm.filter((h) => h.articleId === cit.articleId);
      const fallbackClauseHl = extractFallbackClauseHighlights(
        cit.articleId,
        cit.fullText,
        articleCards,
        queryTermStrings
      );

      const merged = resolveOverlapsForArticle(
        [...numericHl, ...llmHl, ...fallbackClauseHl, ...keywordHl],
        cit.fullText
      );
      allResolved.push(...merged);
    }

    return allResolved;
  } catch {
    // Highlighting failure must NEVER prevent verbatim legal text from rendering!
    return [];
  }
}

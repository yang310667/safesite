import {
  isArticleCurrentlyActive,
  normalizeArticleStatus,
  type ArticleComparisonDiff,
  type ArticlePriorVersionRecord,
  type CrossLawReferenceCheck,
  type KeyRequirementCard,
  type QueryMode,
  type RegulationArticleRecord,
  type RegulationCitation,
  type ScheduleEntryRecord,
} from '../types';
import type { RegulationDataStore } from '../repositories/regulationRepository';
import { computeOfficialTextDiff } from './reformService';

const CROSS_LAW_NAME_MAP: Array<{ name: string; pcode: string }> = [
  { name: '營造安全衛生設施標準', pcode: 'N0060014' },
  { name: '職業安全衛生教育訓練規則', pcode: 'N0060010' },
  { name: '職業安全衛生設施規則', pcode: 'N0060009' },
  { name: '職業安全衛生管理辦法', pcode: 'N0060027' },
  { name: '職業安全衛生法施行細則', pcode: 'N0060002' },
  { name: '職業安全衛生法', pcode: 'N0060001' },
  { name: '勞工作業環境監測實施辦法', pcode: 'N0060033' },
];

function cnToArabicArticle(cn: string): string | null {
  const digits: Record<string, number> = {
    零: 0,
    一: 1,
    二: 2,
    兩: 2,
    三: 3,
    四: 4,
    五: 5,
    六: 6,
    七: 7,
    八: 8,
    九: 9,
  };
  let total = 0;
  let current = 0;
  for (const ch of cn) {
    if (ch in digits) {
      current = digits[ch];
    } else if (ch === '十') {
      total += (current || 1) * 10;
      current = 0;
    } else if (ch === '百') {
      total += (current || 1) * 100;
      current = 0;
    } else {
      return null;
    }
  }
  total += current;
  return total > 0 ? String(total) : null;
}

/**
 * Day 7 P0: Cross-Law Temporal Reference Validator
 * Checks every cross-law citation embedded inside retrieved articles (e.g. N0060010-17 citing N0060014-11-2)
 * so future exemptions or repealed provisions are NEVER mistakenly applied before their effective date!
 */
export async function verifyCrossLawReferences(
  citations: RegulationCitation[],
  store: RegulationDataStore,
  asOfDate: string
): Promise<CrossLawReferenceCheck[]> {
  const checks: CrossLawReferenceCheck[] = [];
  const seenKey = new Set<string>();

  for (const cit of citations) {
    const text = cit.fullText || '';
    for (const law of CROSS_LAW_NAME_MAP) {
      if (!text.includes(law.name)) continue;

      const pattern = new RegExp(
        `${law.name}第([零一二兩三四五六七八九十百\\d]+)(?:-(\\d+))?條(?:之([零一二兩三四五六七八九十\\d]+))?`,
        'g'
      );
      for (const m of text.matchAll(pattern)) {
        const mainNum = /^\d+$/.test(m[1]) ? m[1] : cnToArabicArticle(m[1]);
        if (!mainNum) continue;
        let subNum: string | null = null;
        if (m[2]) subNum = m[2];
        else if (m[3]) subNum = /^\d+$/.test(m[3]) ? m[3] : cnToArabicArticle(m[3]);
        const normNo = subNum ? `${mainNum}-${subNum}` : mainNum;
        const refArticleId = `${law.pcode}-${normNo}`;
        const key = `${cit.articleId}->${refArticleId}`;
        if (seenKey.has(key) || refArticleId === cit.articleId) continue;
        seenKey.add(key);

        const refArt = await store.getArticleById(refArticleId);
        if (!refArt) continue;

        const baseStatus = normalizeArticleStatus(refArt.article_status, refArt.effective_status);
        const activeNow = isArticleCurrentlyActive(refArt, asOfDate);

        if (!activeNow) {
          const statusAtAsOfDate: CrossLawReferenceCheck['statusAtAsOfDate'] =
            baseStatus === 'repealed'
              ? 'repealed'
              : refArt.article_effective_date && refArt.article_effective_date > asOfDate
                ? 'pending'
                : 'unknown';

          const warning =
            statusAtAsOfDate === 'pending'
              ? `【跨法規時效檢核】《${cit.regulationName}》${cit.articleNo}所引用之《${law.name}》第 ${normNo} 條預定自 ${refArt.article_effective_date} 起施行，於查詢基準日 ${asOfDate} 尚未生效，該項替代或免除條件目前尚未適用。`
              : statusAtAsOfDate === 'repealed'
                ? `【跨法規時效檢核】《${cit.regulationName}》${cit.articleNo}所引用之《${law.name}》第 ${normNo} 條已刪除或廢止，請依最新現行法規核對。`
                : `【跨法規時效檢核】《${cit.regulationName}》${cit.articleNo}所引用之《${law.name}》第 ${normNo} 條生效狀態待確認，請查閱全國法規資料庫官網。`;

          checks.push({
            sourceArticleId: cit.articleId,
            referencedArticleId: refArticleId,
            referencedLabel: `《${law.name}》第 ${normNo} 條`,
            effectiveDate: refArt.article_effective_date ?? null,
            statusAtAsOfDate,
            warning,
            officialUrl: refArt.official_url,
          });
        }
      }
    }
  }

  return checks;
}

/**
 * Day 7 P1: Filter structured schedule entries strictly by effective date & queryMode.
 */
export function filterScheduleEntriesByTime(
  entries: ScheduleEntryRecord[],
  asOfDate: string,
  queryMode: QueryMode
): ScheduleEntryRecord[] {
  if (queryMode === 'upcoming' || queryMode === 'compare') {
    return entries;
  }
  return entries.filter((e) => !e.effective_date || e.effective_date <= asOfDate);
}

/**
 * Day 7 P1: Relevance scoring for structured official PDF schedule entries.
 */
export function scoreScheduleEntryForQuery(
  entry: ScheduleEntryRecord,
  rawQuery: string,
  expandedQuery: string
): number {
  const q = `${rawQuery} ${expandedQuery}`;
  let score = 0;

  // Strong explicit schedule number match
  if (rawQuery.includes(entry.schedule_no)) score += 35;

  // Priority 1A: 附表十四 一般安全衛生教育訓練 & 營造作業增列時數
  if (entry.id === 'SCH-N0060010-14-01') {
    if (/新進|新僱|一般安全衛生教育訓練|一般教育訓練|變更工作/.test(q)) score += 42;
    if (/時數|幾小時|幾鐘頭|多久/.test(q)) score += 16;
    if (/營造作業.*(?:增加|增列)|(?:增加|增列).*營造/.test(q)) score -= 8;
  }
  if (entry.id === 'SCH-N0060010-14-02') {
    if (/營造作業|營造.*教育訓練|電焊|局限空間|缺氧|起重機具/.test(q) && /教育訓練|訓練|時數|增列|增加/.test(q)) {
      score += 46;
    }
    if (/增加|增列/.test(q) && /營造/.test(q)) score += 20;
  }
  if (entry.id === 'SCH-N0060010-14-03') {
    if (/危害性化學品|化學品/.test(q) && /教育訓練|訓練|時數|增列|增加/.test(q)) score += 44;
  }
  if (entry.id === 'SCH-N0060010-14-04') {
    if (/各級主管|工作場所負責人|職安會|職業安全衛生委員會/.test(q) && /教育訓練|訓練|時數|增列/.test(q)) {
      score += 44;
    }
  }

  // Priority 1B/1C/1D: 附表一／二／三 業務主管與管理人員時數
  if (entry.schedule_no === '附表一' && entry.pcode === 'N0060010') {
    if (/業務主管/.test(q) && !/營造業/.test(q)) score += 32;
    if (entry.id.endsWith('-01') && /甲種/.test(q)) score += 28;
    if (entry.id.endsWith('-02') && /乙種/.test(q)) score += 28;
    if (entry.id.endsWith('-03') && /丙種/.test(q)) score += 28;
    if (entry.id.endsWith('-04') && /丁種|五人以下|5人以下/.test(q)) score += 32;
  }
  if (entry.schedule_no === '附表二' && entry.pcode === 'N0060010') {
    if (/營造業.*業務主管|營造.*甲種|營造.*乙種|營造.*丙種/.test(q)) score += 38;
    if (entry.id.endsWith('-01') && /甲種/.test(q)) score += 24;
    if (entry.id.endsWith('-02') && /乙種/.test(q)) score += 24;
    if (entry.id.endsWith('-03') && /丙種/.test(q)) score += 24;
  }
  if (entry.schedule_no === '附表三' && entry.pcode === 'N0060010') {
    if (/管理師|管理員|管理人員/.test(q) && /訓練|課程|時數|附表三/.test(q)) score += 36;
    if (entry.id.endsWith('-01') && /安全管理師/.test(q)) score += 24;
    if (entry.id.endsWith('-02') && /衛生管理師/.test(q)) score += 24;
    if (entry.id.endsWith('-03') && /管理員/.test(q)) score += 24;
  }

  // Priority 1E: 附表八 營造作業主管
  if (entry.id === 'SCH-N0060010-08-01') {
    if (
      /營造作業主管|施工架組配作業主管|屋頂作業主管|模板支撐作業主管|擋土支撐作業主管|露天開挖作業主管|鋼構組配作業主管|隧道.*作業主管/.test(
        q
      )
    ) {
      score += 48;
    }
    if (/作業主管/.test(q) && /時數|課程|訓練/.test(q)) score += 22;
  }

  // Priority 2: 職業安全衛生管理辦法 附表一／二／二之一
  if (entry.id === 'SCH-N0060027-01-01') {
    if (/事業.*分類|第一類事業|第二類事業|第三類事業|顯著風險/.test(q)) score += 44;
  }
  if (entry.pcode === 'N0060027' && entry.schedule_no === '附表二') {
    if (/應置.*(?:人員|主管|管理員|管理師)|管理人員配置|人員配置|職安人員配置|附表二/.test(q)) {
      score += 34;
    }
    if (entry.id === 'SCH-N0060027-02-01' && /營造/.test(q)) score += 22;
    if (entry.id === 'SCH-N0060027-02-02' && /製造|電子|半導體|非營造|工廠/.test(q)) score += 22;
    if (entry.id === 'SCH-N0060027-02-03' && /第二類|第三類|5人以下|五人以下/.test(q)) score += 22;
  }
  if (entry.id === 'SCH-N0060027-03-01') {
    if (/總機構|綜理全事業|附表二之一/.test(q)) score += 46;
  }

  return score;
}

/**
 * Convert a structured official PDF schedule row into a crisp KeyRequirementCard
 * with honest verification tier labeling!
 */
export function scheduleEntryToKeyRequirementCard(entry: ScheduleEntryRecord): KeyRequirementCard {
  const isPendingHuman = entry.review_status === 'PENDING_HUMAN_REVIEW';
  return {
    id: entry.id,
    requirementItem: `${entry.schedule_no}｜${entry.metric_item}`,
    workType: entry.category,
    equipmentType: entry.target_role,
    operator: (entry.operator as KeyRequirementCard['operator']) || 'REQUIREMENT',
    operatorLabel: entry.operator === '>=' ? '不得少於／至少' : entry.operator === '=' ? '規定數值' : '法定要求',
    numericValue: entry.numeric_value,
    numericValueMax: null,
    unit: entry.unit,
    formattedValue: entry.value_text,
    applicableConditions: `${entry.applicable_conditions}（來源：官方 PDF 第 ${entry.source_page} 頁｜${entry.effective_version}）`,
    exceptions: entry.exceptions_notes || '無明文例外條件',
    regulationName: entry.regulation_name,
    pcode: entry.pcode,
    articleNo: `${entry.article_no}${entry.schedule_no}`,
    paragraphRef: `${entry.schedule_no}（第 ${entry.source_page} 頁）`,
    verbatimExcerpt: `${entry.target_role}：${entry.value_text}`,
    officialUrl: entry.official_pdf_url,
    reviewStatus: isPendingHuman ? 'pending' : 'approved',
    verificationTier: isPendingHuman ? 'AI_EXTRACTED_PENDING' : 'MOJ_TEXT_MATCHED',
    verificationTierLabel: isPendingHuman
      ? '官方 PDF 圖表轉錄（待工安專家人工複核）'
      : '官方 PDF 文字層解析通過（非人工專業簽核）',
    sourceType: 'OFFICIAL_SCHEDULE_PDF',
  };
}

/**
 * Day 7 P0/P1: Build deterministic Official Article Comparison Diff (Prior vs New)
 */
export function buildArticleComparisonDiff(params: {
  article: RegulationArticleRecord;
  prior: ArticlePriorVersionRecord | null;
  asOfDate: string;
}): ArticleComparisonDiff {
  const { article, prior } = params;
  const isNewArticle = !prior && Boolean(article.article_effective_date);
  const priorVersionStatus = prior
    ? 'OFFICIAL_PRIOR_AVAILABLE'
    : isNewArticle
      ? 'NEW_ARTICLE_NO_PRIOR'
      : 'PRIOR_UNAVAILABLE_PENDING_ARCHIVE';

  const diff = computeOfficialTextDiff({
    priorVersionStatus,
    priorText: prior?.full_text ?? '',
    newText: article.full_text,
  });

  const counts = {
    added: diff.lines.filter((l) => l.type === 'added').length,
    removed: diff.lines.filter((l) => l.type === 'removed').length,
    modified: diff.lines.filter((l) => l.type === 'modified').length,
    unchanged: diff.lines.filter((l) => l.type === 'unchanged').length,
  };

  return {
    articleId: article.id,
    pcode: article.pcode,
    regulationName: article.regulation_name || article.pcode,
    articleNo: article.article_no,
    effectiveDate: article.article_effective_date ?? null,
    priorVersionStatus,
    priorVersionLabel: prior?.version_label || (isNewArticle ? '無舊版（增訂新條文）' : '尚無官方歷史舊版'),
    newVersionLabel: article.article_effective_date
      ? `修正新版（預定 ${article.article_effective_date} 施行）`
      : `最新版本（修正日 ${article.modified_date ?? '待確認'}）`,
    comparable: diff.comparable,
    notice: diff.notice,
    lines: diff.lines,
    counts,
    officialPriorUrl: prior?.official_source_url,
    officialNewUrl: article.official_url,
  };
}

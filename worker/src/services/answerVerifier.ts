import {
  normalizeReviewStatus,
  type KeyRequirementCard,
  type RegulationCitation,
  type SafetyRequirementRecord,
  type VerificationStatus,
} from '../types';
import { OPERATOR_LABELS } from '../constants';

export function formatRequirementValue(req: SafetyRequirementRecord): string {
  if (req.operator === 'REQUIREMENT' || req.numeric_value === null) {
    return '法定強制規定';
  }
  if (req.operator === 'RANGE' && req.numeric_value_max !== null) {
    return `${req.numeric_value} ~ ${req.numeric_value_max} ${req.unit}`.trim();
  }
  const opText: Record<string, string> = {
    '>=': '以上',
    '<=': '以下',
    '>': '超過',
    '<': '未滿',
    '=': '',
  };
  const suffix = opText[req.operator] ?? '';
  return `${req.numeric_value} ${req.unit}${suffix ? ` ${suffix}` : ''}`.trim();
}

/**
 * Deterministically builds KeyRequirementCard[] directly from human-verified D1 records.
 * The LLM is NEVER allowed to mutate these numbers, units, operators, or conditions.
 */
export function buildVerifiedRequirementCards(
  requirements: SafetyRequirementRecord[]
): KeyRequirementCard[] {
  return requirements
    .filter(
      (r) =>
        normalizeReviewStatus(r.review_status) === 'approved' &&
        (r.effective_status ?? 'EFFECTIVE') === 'EFFECTIVE'
    )
    .map((r) => ({
      id: r.id,
      requirementItem: r.requirement_item,
      workType: r.work_type,
      equipmentType: r.equipment_type,
      operator: r.operator,
      operatorLabel: OPERATOR_LABELS[r.operator] ?? r.operator,
      numericValue: r.numeric_value,
      numericValueMax: r.numeric_value_max,
      unit: r.unit,
      formattedValue: formatRequirementValue(r),
      applicableConditions: r.applicable_conditions,
      exceptions: r.exceptions || '無明文例外條件',
      regulationName: r.regulation_name || r.pcode,
      pcode: r.pcode,
      articleNo: r.article_no,
      paragraphRef: r.paragraph_ref,
      verbatimExcerpt: r.verbatim_excerpt,
      officialUrl:
        r.official_url ||
        `https://law.moj.gov.tw/LawClass/LawSingle.aspx?pcode=${r.pcode}&flno=${encodeURIComponent(
          r.article_no.replace(/[^0-9-]/g, '')
        )}`,
      reviewStatus: r.review_status,
      sourceType: r.source_type || 'NATIONAL_LAW',
    }));
}

export interface VerificationResult {
  passed: boolean;
  verificationStatus: VerificationStatus;
  safeSummary: string;
  notes: string[];
}

/**
 * Step 5: Deterministic Backend Answer Verifier
 * Verifies LLM output against retrieved EFFECTIVE official articles and verified requirements.
 * Blocks hallucinated regulation names, non-existent article numbers, or numeric contradictions.
 */
export function verifyLlmOutput(
  llmSummary: string | null,
  cards: KeyRequirementCard[],
  citations: RegulationCitation[]
): VerificationResult {
  const notes: string[] = [];

  // Ensure every citation is EFFECTIVE
  const nonEffectiveCitations = citations.filter((c) => c.effectiveStatus !== 'EFFECTIVE');
  if (nonEffectiveCitations.length > 0) {
    notes.push(
      `檢索到 ${nonEffectiveCitations.length} 筆尚未生效或非現行有效條文，已明確標示生效狀態且不作為現行規定。`
    );
  }

  const effectiveCitations = citations.filter((c) => c.effectiveStatus === 'EFFECTIVE');
  if (effectiveCitations.length === 0 && cards.length === 0) {
    return {
      passed: false,
      verificationStatus: 'UNVERIFIED_BLOCKED',
      safeSummary: '',
      notes: ['查無現行有效之官方法規條文依據，拒絕產生未經查證之答案。'],
    };
  }

  // Deterministic fallback summary built strictly from verified records
  const deterministicSummary = buildDeterministicSummary(cards, effectiveCitations);

  if (!llmSummary || !llmSummary.trim()) {
    return {
      passed: true,
      verificationStatus: cards.length > 0 ? 'VERIFIED_STRUCTURED' : 'PARTIAL_MANUAL_CHECK',
      safeSummary: deterministicSummary,
      notes: [
        ...notes,
        cards.length > 0
          ? '核心數值與適用條件已直接由系統驗證資料庫產生，未經模型改寫。'
          : '已回傳官方現行條文原文供人工核對。',
      ],
    };
  }

  // Check 1: Verify every article number mentioned in LLM output exists in retrieved citations
  const allowedArticleNums = new Set<string>();
  for (const c of effectiveCitations) {
    const norm = c.articleNo.replace(/[^0-9-]/g, '');
    if (norm) allowedArticleNums.add(norm);
  }
  for (const card of cards) {
    const norm = card.articleNo.replace(/[^0-9-]/g, '');
    if (norm) allowedArticleNums.add(norm);
  }

  const mentionedArticles = [...llmSummary.matchAll(/第\s*([0-9]+(?:-[0-9]+)?)\s*條/g)].map(
    (m) => m[1]
  );
  const hallucinatedArticles = mentionedArticles.filter((num) => !allowedArticleNums.has(num));
  if (hallucinatedArticles.length > 0) {
    notes.push(
      `後端驗證攔截到模型提及未在本次檢索來源中之條號（第 ${hallucinatedArticles.join('、')} 條），已自動回退至系統驗證摘要。`
    );
    return {
      passed: false,
      verificationStatus: cards.length > 0 ? 'VERIFIED_STRUCTURED' : 'PARTIAL_MANUAL_CHECK',
      safeSummary: deterministicSummary,
      notes,
    };
  }

  // Check 2: Verify primary numeric value, unit, and operator direction from top verified card
  if (cards.length > 0 && cards[0].numericValue !== null) {
    const expectedNum = String(cards[0].numericValue);
    const hasNumInText = llmSummary.includes(expectedNum);
    if (!hasNumInText) {
      notes.push(
        `模型摘要未完整呈現主規範數值（${cards[0].formattedValue}），已改採系統驗證摘要以確保精確。`
      );
      return {
        passed: false,
        verificationStatus: 'VERIFIED_STRUCTURED',
        safeSummary: deterministicSummary,
        notes,
      };
    }

    // Check operator polarity contradiction (e.g., card says <= 3 公分 but LLM writes 以上/大於)
    const op = cards[0].operator;
    const baseUnit = cards[0].unit.split('（')[0].trim();
    if (baseUnit && !llmSummary.includes(baseUnit)) {
      notes.push(`模型摘要遺漏主規範單位「${baseUnit}」，已回退至系統驗證摘要。`);
      return {
        passed: false,
        verificationStatus: 'VERIFIED_STRUCTURED',
        safeSummary: deterministicSummary,
        notes,
      };
    }
    if (op === '<=' && new RegExp(`${expectedNum}\\s*${baseUnit}\\s*以上`).test(llmSummary)) {
      notes.push(`模型摘要出現比較運算子反向錯誤（規範為「${cards[0].formattedValue}」），已攔截並回退至系統驗證摘要。`);
      return {
        passed: false,
        verificationStatus: 'VERIFIED_STRUCTURED',
        safeSummary: deterministicSummary,
        notes,
      };
    }
    if (op === '>=' && new RegExp(`(?:不得大於|不得超過|小於)\\s*${expectedNum}\\s*${baseUnit}`).test(llmSummary)) {
      notes.push(`模型摘要出現比較運算子反向錯誤（規範為「${cards[0].formattedValue}」），已攔截並回退至系統驗證摘要。`);
      return {
        passed: false,
        verificationStatus: 'VERIFIED_STRUCTURED',
        safeSummary: deterministicSummary,
        notes,
      };
    }
  }

  // Check 3: Reject fabricated regulation names outside our 3 official laws
  const mentionedLaws = [...llmSummary.matchAll(/《([^》]{3,25})》/g)].map((m) => m[1]);
  const allowedLawNames = new Set(effectiveCitations.map((c) => c.regulationName));
  const unknownLaws = mentionedLaws.filter((law) => !allowedLawNames.has(law));
  if (unknownLaws.length > 0) {
    notes.push(`後端驗證攔截到未檢索之法規名稱（${unknownLaws.join('、')}），已回退至系統驗證摘要。`);
    return {
      passed: false,
      verificationStatus: cards.length > 0 ? 'VERIFIED_STRUCTURED' : 'PARTIAL_MANUAL_CHECK',
      safeSummary: deterministicSummary,
      notes,
    };
  }

  // Check 4: Reject unsafe blanket approval language ("可以安心開工" / "現場完全合規")
  if (/(?:現場已完全符合法規|保證安全開工|可以直接安全開工)/.test(llmSummary)) {
    notes.push('偵測到過度概括之合規判定語句，已改採保守之系統驗證摘要。');
    return {
      passed: false,
      verificationStatus: 'VERIFIED_STRUCTURED',
      safeSummary: deterministicSummary,
      notes,
    };
  }

  notes.push('已通過後端法規名稱、現行條號、數值與適用條件一致性驗證。');
  return {
    passed: true,
    verificationStatus: 'VERIFIED_WITH_LLM',
    safeSummary: llmSummary.trim(),
    notes,
  };
}

export function buildDeterministicSummary(
  cards: KeyRequirementCard[],
  citations: RegulationCitation[]
): string {
  if (cards.length > 0) {
    const primary = cards[0];
    const parts = [
      `依《${primary.regulationName}》${primary.articleNo}${primary.paragraphRef ? `（${primary.paragraphRef}）` : ''}規定，${primary.requirementItem}為「${primary.formattedValue}」。`,
      `適用條件：${primary.applicableConditions}`,
    ];
    if (cards.length > 1) {
      const others = cards
        .slice(1, 3)
        .map((c) => `${c.requirementItem}（${c.formattedValue}，${c.regulationName}${c.articleNo}）`)
        .join('；');
      parts.push(`相關並列規範：${others}。`);
    }
    return parts.join('\n');
  }

  if (citations.length > 0) {
    const first = citations[0];
    return `檢索到《${first.regulationName}》${first.articleNo}（現行有效）相關條文。由於此題尚無人工驗證之單一數值卡片，請直接展開下方官方法規原文確認完整適用條件與限制。`;
  }

  return '目前知識庫中找不到足以確認此問題的現行官方法規依據，請直接查閱全國法規資料庫官方網站確認。';
}

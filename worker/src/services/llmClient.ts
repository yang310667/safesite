import type {
  KeyRequirementCard,
  LlmHighlightCandidate,
  RegulationCitation,
  TokenUsageInfo,
  WorkerEnv,
} from '../types';
import type { Day7IntentAnalysis } from './intentAnalyzer';
import { REGULATION_SYSTEM_PROMPT } from '../constants';

export interface LlmSynthesisResult {
  status: 'USED' | 'API_KEY_NOT_CONFIGURED' | 'TIMEOUT_FALLBACK' | 'ERROR_FALLBACK';
  summaryAnswer: string | null;
  safetyNotes: string[];
  citedArticles: string[];
  semanticTerms: string[];
  highlightCandidates: LlmHighlightCandidate[];
  tokenUsage: TokenUsageInfo;
  errorDetail?: string;
}

const ZERO_TOKENS: TokenUsageInfo = {
  promptTokens: 0,
  completionTokens: 0,
  totalTokens: 0,
};

export function buildUserContextPayload(
  userQuery: string,
  cards: KeyRequirementCard[],
  citations: RegulationCitation[],
  intentAnalysis?: Day7IntentAnalysis
): string {
  const intentBlock = intentAnalysis
    ? [
        '<INTENT_ANALYSIS>',
        `- 作業類型：${intentAnalysis.workType}`,
        `- 查詢主題：${intentAnalysis.topic}`,
        `- 查詢對象／部件：${intentAnalysis.targetObject ?? '一般主題'}`,
        `- 查詢目的：${intentAnalysis.queryPurpose}`,
        `- 數值需求：${intentAnalysis.numericRequirement.required ? `需要數值（維度：${intentAnalysis.numericRequirement.dimensionLabel ?? '一般'}，預期單位：${intentAnalysis.numericRequirement.expectedUnits.join('／') || '視條文'}）` : '否'}`,
        `- 適用條件線索：${intentAnalysis.applicableConditions.join('、') || '無特定限定'}`,
        '</INTENT_ANALYSIS>',
        '',
      ].join('\n')
    : '';

  const reqText = cards
    .map(
      (c, i) =>
        `[已驗證規範 ${i + 1}] ${c.regulationName} ${c.articleNo} ${c.paragraphRef}\n` +
        `- 項目：${c.requirementItem}\n` +
        `- 規定值：${c.formattedValue}（運算子 ${c.operator}）\n` +
        `- 適用條件：${c.applicableConditions}\n` +
        `- 例外條件：${c.exceptions}\n` +
        `- 原文摘錄：${c.verbatimExcerpt}`
    )
    .join('\n\n');

  const artText = citations
    .slice(0, 4)
    .map(
      (a, i) =>
        `[官方現行條文 ${i + 1}] articleId=${a.articleId} | ${a.regulationName} (${a.pcode}) ${a.articleNo} [${a.effectiveStatus}]\n` +
        `章節：${a.chapter}\n原文：${a.fullText.slice(0, 1400)}`
    )
    .join('\n\n');

  return [
    '<USER_QUESTION>',
    userQuery,
    '</USER_QUESTION>',
    '',
    intentBlock,
    '<OFFICIAL_DATA>',
    reqText || '（無已驗證結構化數值卡片）',
    '',
    artText || '（無檢索條文）',
    '</OFFICIAL_DATA>',
    '',
    '請嚴格依據 <INTENT_ANALYSIS> 與 <OFFICIAL_DATA> 直接回答 <USER_QUESTION>。第一句優先直接回答使用者詢問的部件與數值（勿先大篇幅背景介紹）；若 <OFFICIAL_DATA> 無該部件或數值之直接規定，必須明確說明未找到直接規定並禁止推測數值。',
  ].join('\n');
}

function parseJsonResponse(rawText: string): {
  summaryAnswer: string | null;
  safetyNotes: string[];
  citedArticles: string[];
  semanticTerms: string[];
  highlightCandidates: LlmHighlightCandidate[];
} {
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  try {
    const parsed = JSON.parse(cleaned) as {
      summaryAnswer?: string;
      safetyNotes?: string[];
      citedArticles?: string[];
      semanticTerms?: string[];
      highlightCandidates?: LlmHighlightCandidate[];
    };
    return {
      summaryAnswer: typeof parsed.summaryAnswer === 'string' ? parsed.summaryAnswer : null,
      safetyNotes: Array.isArray(parsed.safetyNotes)
        ? parsed.safetyNotes.filter((s): s is string => typeof s === 'string').slice(0, 5)
        : [],
      citedArticles: Array.isArray(parsed.citedArticles)
        ? parsed.citedArticles.filter((s): s is string => typeof s === 'string')
        : [],
      semanticTerms: Array.isArray(parsed.semanticTerms)
        ? parsed.semanticTerms.filter((s): s is string => typeof s === 'string').slice(0, 5)
        : [],
      highlightCandidates: Array.isArray(parsed.highlightCandidates)
        ? parsed.highlightCandidates.slice(0, 10)
        : [],
    };
  } catch {
    return {
      summaryAnswer: cleaned.length > 0 ? cleaned.slice(0, 800) : null,
      safetyNotes: [],
      citedArticles: [],
      semanticTerms: [],
      highlightCandidates: [],
    };
  }
}

export async function synthesizeWithLlm(
  env: WorkerEnv,
  userQuery: string,
  cards: KeyRequirementCard[],
  citations: RegulationCitation[],
  fetchImpl: typeof fetch = fetch,
  intentAnalysis?: Day7IntentAnalysis
): Promise<LlmSynthesisResult> {
  const apiKey = env.LLM_API_KEY?.trim();
  if (!apiKey) {
    return {
      status: 'API_KEY_NOT_CONFIGURED',
      summaryAnswer: null,
      safetyNotes: [],
      citedArticles: [],
      semanticTerms: [],
      highlightCandidates: [],
      tokenUsage: ZERO_TOKENS,
    };
  }

  const provider = (env.LLM_PROVIDER || 'openai').toLowerCase();
  const model = env.LLM_MODEL || (provider === 'openai' ? 'gpt-4o-mini' : 'gemini-2.5-flash');
  const timeoutMs = Number(env.LLM_TIMEOUT_MS || '15000');
  const maxTokens = Number(env.LLM_MAX_TOKENS || '1050');
  const userContent = buildUserContextPayload(userQuery, cards, citations, intentAnalysis);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let text = '';
    let tokenUsage: TokenUsageInfo = { ...ZERO_TOKENS };

    if (provider === 'gemini') {
      const base =
        env.LLM_API_BASE_URL?.trim() ||
        'https://generativelanguage.googleapis.com/v1beta/models';
      const url = `${base}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const resp = await fetchImpl(url, {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: REGULATION_SYSTEM_PROMPT }] },
          contents: [{ role: 'user', parts: [{ text: userContent }] }],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: maxTokens,
            responseMimeType: 'application/json',
          },
        }),
      });
      if (!resp.ok) {
        return {
          status: 'ERROR_FALLBACK',
          summaryAnswer: null,
          safetyNotes: [],
          citedArticles: [],
          semanticTerms: [],
          highlightCandidates: [],
          tokenUsage: ZERO_TOKENS,
          errorDetail: `LLM upstream HTTP ${resp.status}`,
        };
      }
      const data = (await resp.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        usageMetadata?: {
          promptTokenCount?: number;
          candidatesTokenCount?: number;
          totalTokenCount?: number;
        };
      };
      text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
      tokenUsage = {
        promptTokens: Number(data.usageMetadata?.promptTokenCount ?? 0),
        completionTokens: Number(data.usageMetadata?.candidatesTokenCount ?? 0),
        totalTokens: Number(data.usageMetadata?.totalTokenCount ?? 0),
      };
    } else {
      // OpenAI / OpenAI-compatible endpoint
      const base = env.LLM_API_BASE_URL?.trim() || 'https://api.openai.com/v1';
      const resp = await fetchImpl(`${base}/chat/completions`, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.1,
          max_tokens: maxTokens,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: REGULATION_SYSTEM_PROMPT },
            { role: 'user', content: userContent },
          ],
        }),
      });
      if (!resp.ok) {
        return {
          status: 'ERROR_FALLBACK',
          summaryAnswer: null,
          safetyNotes: [],
          citedArticles: [],
          semanticTerms: [],
          highlightCandidates: [],
          tokenUsage: ZERO_TOKENS,
          errorDetail: `LLM upstream HTTP ${resp.status}`,
        };
      }
      const data = (await resp.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
        usage?: {
          prompt_tokens?: number;
          completion_tokens?: number;
          total_tokens?: number;
        };
      };
      text = data.choices?.[0]?.message?.content ?? '';
      tokenUsage = {
        promptTokens: Number(data.usage?.prompt_tokens ?? 0),
        completionTokens: Number(data.usage?.completion_tokens ?? 0),
        totalTokens: Number(data.usage?.total_tokens ?? 0),
      };
    }

    const parsed = parseJsonResponse(text);
    return {
      status: 'USED',
      summaryAnswer: parsed.summaryAnswer,
      safetyNotes: parsed.safetyNotes,
      citedArticles: parsed.citedArticles,
      semanticTerms: parsed.semanticTerms,
      highlightCandidates: parsed.highlightCandidates,
      tokenUsage,
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      status: isAbort ? 'TIMEOUT_FALLBACK' : 'ERROR_FALLBACK',
      summaryAnswer: null,
      safetyNotes: [],
      citedArticles: [],
      semanticTerms: [],
      highlightCandidates: [],
      tokenUsage: ZERO_TOKENS,
      errorDetail: isAbort ? 'LLM API 呼叫逾時' : 'LLM 上游服務暫時異常',
    };
  } finally {
    clearTimeout(timer);
  }
}

import type { HighlightType, RegulationHighlight } from '@/services/regulationApiService';

export type HighlightDisplayMode = 'all' | 'keyword' | 'numeric' | 'important' | 'plain';

export interface TextSegment {
  text: string;
  highlight: RegulationHighlight | null;
}

const IMPORTANT_TYPES = new Set<HighlightType>([
  'obligation',
  'prohibition',
  'condition',
  'exception',
]);

export function filterHighlightsByMode(
  highlights: RegulationHighlight[],
  enabled: boolean,
  mode: HighlightDisplayMode
): RegulationHighlight[] {
  if (!enabled || mode === 'plain' || highlights.length === 0) {
    return [];
  }
  if (mode === 'all') return highlights;
  if (mode === 'keyword') return highlights.filter((h) => h.type === 'keyword');
  if (mode === 'numeric') return highlights.filter((h) => h.type === 'numeric');
  if (mode === 'important') return highlights.filter((h) => IMPORTANT_TYPES.has(h.type));
  return highlights;
}

/**
 * Pure XSS-safe text segmenter.
 * Guarantees:
 * 1. Never returns HTML strings — only plain text chunks + optional highlight metadata.
 * 2. Ignores any invalid, out-of-bounds, mismatched, or overlapping offsets.
 * 3. Concatenating all segment.text values ALWAYS equals fullText character-for-character!
 */
export function buildSafeTextSegments(
  fullText: string,
  highlights: RegulationHighlight[],
  enabled = true,
  mode: HighlightDisplayMode = 'all'
): TextSegment[] {
  if (!fullText) return [];
  const filtered = filterHighlightsByMode(highlights, enabled, mode);
  if (filtered.length === 0) {
    return [{ text: fullText, highlight: null }];
  }

  const sorted = [...filtered]
    .filter(
      (h) =>
        h.startOffset >= 0 &&
        h.endOffset > h.startOffset &&
        h.endOffset <= fullText.length &&
        fullText.slice(h.startOffset, h.endOffset) === h.text
    )
    .sort((a, b) => a.startOffset - b.startOffset);

  const segments: TextSegment[] = [];
  let cursor = 0;

  for (const h of sorted) {
    // Skip any overlap defensively
    if (h.startOffset < cursor) continue;
    if (h.startOffset > cursor) {
      segments.push({ text: fullText.slice(cursor, h.startOffset), highlight: null });
    }
    segments.push({ text: fullText.slice(h.startOffset, h.endOffset), highlight: h });
    cursor = h.endOffset;
  }

  if (cursor < fullText.length) {
    segments.push({ text: fullText.slice(cursor), highlight: null });
  }

  return segments;
}

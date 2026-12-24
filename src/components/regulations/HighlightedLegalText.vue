<template>
  <div class="ss-legal-text">
    <template v-for="(seg, idx) in segments" :key="idx">
      <mark
        v-if="seg.highlight"
        :class="tierClass(seg.highlight.type)"
      >
        {{ seg.text }}
        <q-tooltip anchor="top middle" self="bottom middle" :offset="[0, 6]" max-width="280px">
          <div class="text-weight-bold">{{ typeLabel(seg.highlight.type) }}</div>
          <div>{{ seg.highlight.reason }}</div>
        </q-tooltip>
      </mark>
      <span v-else>{{ seg.text }}</span>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { HighlightType, RegulationHighlight } from '@/services/regulationApiService';
import {
  buildSafeTextSegments,
  type HighlightDisplayMode,
} from '@/utils/highlightSegments';

const props = withDefaults(
  defineProps<{
    fullText: string;
    highlights?: RegulationHighlight[];
    enabled?: boolean;
    mode?: HighlightDisplayMode;
  }>(),
  {
    highlights: () => [],
    enabled: true,
    mode: 'all',
  }
);

const segments = computed(() =>
  buildSafeTextSegments(props.fullText, props.highlights, props.enabled, props.mode)
);

function tierClass(type: HighlightType): string {
  if (type === 'keyword') return 'ss-hl ss-hl-keyword';
  if (type === 'numeric') return 'ss-hl ss-hl-numeric';
  if (type === 'prohibition') return 'ss-hl ss-hl-prohibition';
  if (type === 'exception') return 'ss-hl ss-hl-exception';
  return 'ss-hl ss-hl-important';
}

function typeLabel(type: HighlightType): string {
  const labels: Record<HighlightType, string> = {
    keyword: '查詢關鍵詞／同義詞',
    numeric: '法規數值與限制',
    obligation: '強制安全要求',
    prohibition: '法規禁止事項',
    condition: '適用條件',
    exception: '例外規定',
  };
  return labels[type] || '重點標記';
}
</script>

<style scoped>
.ss-legal-text {
  white-space: pre-line;
  line-height: 1.78;
  font-size: 14px;
  color: #1e293b;
  word-break: break-word;
  overflow-wrap: anywhere;
}

.ss-hl {
  border-radius: 3px;
  padding: 0 3px;
  cursor: help;
}

/* Tier 1: Query-related keywords & synonyms (soft pale blue) */
.ss-hl-keyword {
  background-color: #dbeafe;
  color: #1e3a8a;
  font-weight: 500;
}

/* Tier 2: Numeric limits, units & operators (soft amber/orange) */
.ss-hl-numeric {
  background-color: #fef3c7;
  color: #9a3412;
  font-weight: 700;
  box-shadow: inset 0 0 0 1px #fcd34d;
}

/* Tier 3: Important safety obligations, prohibitions & exceptions (bold + restrained underline) */
.ss-hl-important {
  background-color: transparent;
  color: #0f172a;
  font-weight: 700;
  text-decoration: underline;
  text-decoration-color: #0f766e;
  text-decoration-thickness: 1.5px;
  text-underline-offset: 3px;
}

.ss-hl-prohibition {
  background-color: transparent;
  color: #991b1b;
  font-weight: 700;
  text-decoration: underline;
  text-decoration-color: #dc2626;
  text-decoration-thickness: 1.5px;
  text-underline-offset: 3px;
}

.ss-hl-exception {
  background-color: transparent;
  color: #334155;
  font-weight: 600;
  text-decoration: underline dotted #64748b 1.5px;
  text-underline-offset: 3px;
}
</style>

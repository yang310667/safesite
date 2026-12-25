<template>
  <div class="ss-diff-wrap">
    <!-- Honest provenance notice (never fabricates old text!) -->
    <div
      class="q-pa-sm q-px-md rounded-borders q-mb-sm text-caption"
      :class="diff.comparable ? 'bg-teal-1 text-teal-10' : 'bg-amber-1 text-grey-9'"
    >
      <q-icon :name="diff.comparable ? 'compare' : 'info'" size="16px" class="q-mr-xs" />
      <span>{{ diff.notice }}</span>
    </div>

    <!-- Side-by-side on desktop (md+), stacked on narrow screens -->
    <div class="row q-col-gutter-sm">
      <div class="col-12 col-md-6">
        <div class="ss-diff-pane rounded-borders q-pa-sm">
          <div class="text-caption text-weight-bold text-grey-7 q-mb-xs">
            舊版條文{{ priorVersionLabel ? `（${priorVersionLabel}）` : '' }}
          </div>
          <div
            v-if="priorVersionStatus === 'NEW_ARTICLE_NO_PRIOR'"
            class="text-caption text-grey-6 q-pa-sm bg-grey-1 rounded-borders"
          >
            （本次為增訂新條文，無對應舊版條文）
          </div>
          <div
            v-else-if="!diff.comparable"
            class="text-caption text-grey-7 q-pa-sm bg-grey-1 rounded-borders"
          >
            （尚無匯入之官方歷史舊版本；系統不以 AI 捏造舊條文，請透過下方官方連結查閱全國法規資料庫修法沿革。）
          </div>
          <div v-else class="q-gutter-xs">
            <div
              v-for="(line, idx) in diff.lines"
              :key="`old-${idx}`"
              class="ss-diff-line text-body2"
              :class="oldLineClass(line.type)"
            >
              {{ line.oldLine || '—' }}
            </div>
          </div>
        </div>
      </div>

      <div class="col-12 col-md-6">
        <div class="ss-diff-pane rounded-borders q-pa-sm">
          <div class="text-caption text-weight-bold text-primary q-mb-xs">
            新版官方條文
          </div>
          <div class="q-gutter-xs">
            <div
              v-for="(line, idx) in diff.lines"
              :key="`new-${idx}`"
              class="ss-diff-line text-body2"
              :class="newLineClass(line.type)"
            >
              {{ line.newLine || '—' }}
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Legend -->
    <div v-if="diff.comparable" class="row items-center q-gutter-md q-mt-xs text-caption text-grey-7">
      <span class="row items-center q-gutter-xs"><span class="ss-sw ss-sw-add" /> 新增內容</span>
      <span class="row items-center q-gutter-xs"><span class="ss-sw ss-sw-del" /> 刪除內容</span>
      <span class="row items-center q-gutter-xs"><span class="ss-sw ss-sw-mod" /> 修正內容</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { ReformDiffLine } from '@/services/regulationApiService';

defineProps<{
  priorVersionStatus: 'NEW_ARTICLE_NO_PRIOR' | 'OFFICIAL_PRIOR_AVAILABLE' | 'PRIOR_UNAVAILABLE_PENDING_ARCHIVE';
  priorVersionLabel?: string;
  diff: {
    comparable: boolean;
    notice: string;
    lines: ReformDiffLine[];
  };
}>();

function oldLineClass(t: ReformDiffLine['type']): string {
  if (t === 'removed') return 'ss-line-removed';
  if (t === 'modified') return 'ss-line-modified';
  return 'ss-line-unchanged';
}

function newLineClass(t: ReformDiffLine['type']): string {
  if (t === 'added') return 'ss-line-added';
  if (t === 'modified') return 'ss-line-modified';
  return 'ss-line-unchanged';
}
</script>

<style scoped>
.ss-diff-pane {
  border: 1px solid #e2e8f0;
  background-color: #ffffff;
  height: 100%;
}
.ss-diff-line {
  padding: 4px 8px;
  border-radius: 4px;
  line-height: 1.65;
  word-break: break-word;
  overflow-wrap: anywhere;
}
.ss-line-added {
  background-color: #dcfce7;
  color: #14532d;
}
.ss-line-removed {
  background-color: #fee2e2;
  color: #991b1b;
  text-decoration: line-through;
}
.ss-line-modified {
  background-color: #ffedd5;
  color: #9a3412;
}
.ss-line-unchanged {
  color: #334155;
}
.ss-sw {
  display: inline-block;
  width: 12px;
  height: 12px;
  border-radius: 3px;
}
.ss-sw-add {
  background-color: #dcfce7;
  border: 1px solid #86efac;
}
.ss-sw-del {
  background-color: #fee2e2;
  border: 1px solid #fca5a5;
}
.ss-sw-mod {
  background-color: #ffedd5;
  border: 1px solid #fdba74;
}
</style>

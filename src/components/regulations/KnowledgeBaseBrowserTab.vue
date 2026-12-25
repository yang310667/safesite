<template>
  <div class="q-gutter-md">
    <!-- Live D1 Knowledge Base Inventory Table (Zero hardcoded stats!) -->
    <div class="ss-card q-pa-md">
      <div class="row items-center justify-between q-mb-sm q-col-gutter-xs">
        <div class="col-auto">
          <div class="ss-section-title">官方法規知識庫收錄總覽</div>
          <div class="text-caption text-grey-7">
            所有統計數字均即時來自 Cloudflare D1 資料庫，不呼叫 AI 亦可獨立查閱完整官方條文。
          </div>
        </div>
        <div class="col-auto row items-center q-gutter-xs">
          <q-chip v-if="overview" dense outline color="primary" icon="menu_book">
            共 {{ overview.totalArticles }} 條（現行 {{ overview.activeArticles ?? overview.effectiveArticles }} · 未生效 {{ overview.pendingArticles ?? overview.futureArticles }} · 已刪除 {{ overview.repealedArticles ?? 0 }}）
          </q-chip>
          <q-chip v-if="overview" dense outline color="teal-8" icon="verified">
            原文比對通過 {{ overview.verificationTierCounts?.MOJ_TEXT_MATCHED ?? overview.requirementCounts.approved }}
            <span v-if="(overview.verificationTierCounts?.EHS_HUMAN_VERIFIED ?? 0) > 0">
              · 工安人工審核 {{ overview.verificationTierCounts?.EHS_HUMAN_VERIFIED }}
            </span>
          </q-chip>
          <q-chip v-if="overview && overview.requirementCounts.pending > 0" dense outline color="warning" icon="pending_actions">
            AI 待確認 {{ overview.requirementCounts.pending }} 項
          </q-chip>
        </div>
      </div>

      <div v-if="loadingOverview" class="q-pa-md text-center">
        <q-spinner color="primary" size="28px" />
      </div>

      <div v-else-if="overviewError" class="text-negative text-body2 q-pa-sm">
        {{ overviewError }}
      </div>

      <div v-else-if="overview">
        <q-markup-table flat bordered dense separator="horizontal" class="ss-kb-table">
          <thead>
            <tr class="bg-grey-1 text-grey-8">
              <th class="text-left">法規名稱（代碼）</th>
              <th class="text-center">條文總數</th>
              <th class="text-center">最新修正日</th>
              <th class="text-center">生效狀態</th>
              <th class="text-center">已驗證／待審核規範</th>
              <th class="text-center">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="reg in overview.regulations"
              :key="reg.pcode"
              :class="{ 'bg-teal-1': selectedPcode === reg.pcode }"
            >
              <td>
                <div class="row items-center q-gutter-xs">
                  <span class="text-weight-bold text-grey-9">{{ reg.name }}</span>
                  <q-badge
                    outline
                    :color="reg.sourceType === 'SUPPLEMENTAL_2027_ONLY' ? 'amber-9' : 'teal-8'"
                    :label="reg.sourceType === 'SUPPLEMENTAL_2027_ONLY' ? '部分補充收錄（2027 專區）' : '全文收錄'"
                  />
                </div>
                <div class="text-caption text-grey-6 ss-mono">
                  {{ reg.pcode }} · {{ reg.versionLabel }}
                </div>
              </td>
              <td class="text-center ss-mono">
                {{ reg.totalArticles }}
                <div class="text-caption text-grey-7">
                  現行 {{ reg.activeArticles ?? reg.effectiveArticles }}
                  <span v-if="(reg.pendingArticles ?? reg.futureArticles) > 0" class="text-warning">
                    · 未生效 {{ reg.pendingArticles ?? reg.futureArticles }}
                  </span>
                  <span v-if="(reg.repealedArticles ?? 0) > 0" class="text-grey-6">
                    · 已刪除 {{ reg.repealedArticles }}
                  </span>
                </div>
              </td>
              <td class="text-center ss-mono">
                {{ reg.modifiedDate || '—' }}
              </td>
              <td class="text-center">
                <q-badge
                  :color="reg.effectiveStatus === 'EFFECTIVE' ? 'positive' : 'warning'"
                  :label="reg.effectiveStatus === 'EFFECTIVE' ? '現行有效' : reg.effectiveStatus"
                />
              </td>
              <td class="text-center ss-mono">
                {{ reg.approvedRequirements }} / {{ reg.pendingRequirements }}
              </td>
              <td class="text-center">
                <q-btn
                  flat
                  dense
                  size="sm"
                  color="primary"
                  label="瀏覽條文"
                  @click="selectRegulation(reg.pcode)"
                />
                <q-btn
                  flat
                  dense
                  size="sm"
                  color="grey-7"
                  icon="open_in_new"
                  :href="reg.officialUrl"
                  target="_blank"
                />
              </td>
            </tr>
          </tbody>
        </q-markup-table>

        <div class="row items-center justify-between q-mt-sm text-caption text-grey-7 q-col-gutter-xs">
          <div class="col-12 col-md-auto">
            <b>最後資料同步時間：</b>
            <span class="ss-mono">{{ overview.lastUpdatedAt ? formatDateTime(overview.lastUpdatedAt) : '—' }}</span>
          </div>
          <div class="col-12 col-md-auto row items-center q-gutter-sm">
            <span><b>官方資料來源：</b></span>
            <a
              v-for="src in overview.officialSources"
              :key="src.url"
              :href="src.url"
              target="_blank"
              rel="noopener noreferrer"
              class="text-primary"
            >
              {{ src.name }}
            </a>
          </div>
        </div>
      </div>
    </div>

    <!-- Article Search & Chapter Browser (Works completely without AI!) -->
    <div class="ss-card q-pa-md">
      <div class="row q-col-gutter-sm items-center q-mb-md">
        <div class="col-12 col-md-3">
          <q-select
            v-model="selectedPcode"
            :options="pcodeOptions"
            emit-value
            map-options
            outlined
            dense
            label="選擇法規"
            @update:model-value="onPcodeChange"
          />
        </div>
        <div class="col-12 col-md-3">
          <q-select
            v-model="selectedChapter"
            :options="chapterOptions"
            emit-value
            map-options
            outlined
            dense
            clearable
            :disable="!selectedPcode"
            label="依章節瀏覽"
            @update:model-value="loadArticles(0)"
          />
        </div>
        <div class="col-6 col-md-2">
          <q-input
            v-model="articleNoFilter"
            outlined
            dense
            clearable
            label="條號（如 48、11-2）"
            @keyup.enter="loadArticles(0)"
          />
        </div>
        <div class="col-6 col-md-3">
          <q-input
            v-model="keywordFilter"
            outlined
            dense
            clearable
            label="法規關鍵字（如 護欄、施工架）"
            @keyup.enter="loadArticles(0)"
          />
        </div>
        <div class="col-12 col-md-auto">
          <q-btn
            unelevated
            color="primary"
            icon="search"
            label="查詢"
            :loading="loadingArticles"
            @click="loadArticles(0)"
          />
        </div>
      </div>

      <div class="row items-center justify-between q-mb-sm">
        <div class="text-caption text-grey-7">
          共符合 {{ totalArticles }} 條官方條文（本頁顯示 {{ articles.length }} 條）
        </div>
        <q-toggle
          v-model="kbHighlightEnabled"
          dense
          size="sm"
          color="primary"
          label="開啟數值與關鍵詞標記"
        />
      </div>

      <div v-if="loadingArticles" class="q-pa-lg text-center">
        <q-spinner color="primary" size="28px" />
      </div>

      <div v-else-if="articles.length === 0" class="q-pa-lg text-center text-grey-6">
        查無符合條件之條文，請調整篩選條件或條號。
      </div>

      <q-list v-else bordered separator class="rounded-borders">
        <q-expansion-item
          v-for="art in articles"
          :id="`kb-article-${art.id}`"
          :key="art.id"
          v-model="expandedMap[art.id]"
          dense-toggle
          :header-class="focusedId === art.id ? 'bg-teal-1' : 'bg-grey-1'"
        >
          <template #header>
            <q-item-section>
              <div class="row items-center q-gutter-xs">
                <span class="text-weight-bold text-grey-9">
                  《{{ art.regulationName }}》{{ art.articleNo }}
                </span>
                <q-badge
                  :color="art.articleStatus === 'active' || (!art.articleStatus && art.effectiveStatus === 'EFFECTIVE') ? 'positive' : art.articleStatus === 'repealed' || art.effectiveStatus === 'ABOLISHED' ? 'grey-7' : 'warning'"
                  :label="art.articleStatus === 'active' || (!art.articleStatus && art.effectiveStatus === 'EFFECTIVE') ? '現行有效' : art.articleStatus === 'repealed' || art.effectiveStatus === 'ABOLISHED' ? '已刪除／廢止' : art.articleStatus === 'pending' || art.effectiveStatus === 'NOT_YET_EFFECTIVE' ? '尚未生效' : '待確認'"
                />
                <span class="text-caption text-grey-6">{{ art.chapter }}</span>
              </div>
              <div class="text-caption text-grey-7 ellipsis" style="max-width: 92%">
                {{ art.fullText.slice(0, 100) }}...
              </div>
            </q-item-section>
          </template>

          <div class="q-pa-md bg-white">
            <HighlightedLegalText
              :full-text="art.fullText"
              :highlights="art.highlights || []"
              :enabled="kbHighlightEnabled"
              mode="all"
            />
            <div class="row items-center justify-between q-mt-sm q-pt-sm" style="border-top: 1px solid #e2e8f0">
              <span class="text-caption text-grey-6 ss-mono">
                {{ art.id }} · 法規修正日 {{ art.modifiedDate || '待確認' }}
                <span v-if="art.articleEffectiveDate"> · 本條施行日 {{ art.articleEffectiveDate }}</span>
                <span v-else-if="art.articleStatus === 'active'"> · 現行有效</span>
                <span v-else-if="art.articleStatus === 'repealed'"> · 已刪除（僅歷史留存）</span>
              </span>
              <q-btn
                flat
                dense
                size="sm"
                color="primary"
                icon-right="open_in_new"
                label="於全國法規資料庫開啟"
                :href="art.officialUrl"
                target="_blank"
              />
            </div>
          </div>
        </q-expansion-item>
      </q-list>

      <!-- Simple Pagination -->
      <div v-if="totalArticles > pageSize" class="row items-center justify-end q-gutter-sm q-mt-md">
        <q-btn
          flat
          dense
          :disable="offset === 0"
          icon="chevron_left"
          label="上一頁"
          @click="loadArticles(Math.max(0, offset - pageSize))"
        />
        <span class="text-caption text-grey-7 ss-mono">
          第 {{ Math.floor(offset / pageSize) + 1 }} / {{ Math.ceil(totalArticles / pageSize) }} 頁
        </span>
        <q-btn
          flat
          dense
          :disable="offset + pageSize >= totalArticles"
          icon-right="chevron_right"
          label="下一頁"
          @click="loadArticles(offset + pageSize)"
        />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue';
import {
  regulationApiService,
  type KbChapterItem,
  type KbOverviewResponse,
  type RawArticleSearchItem,
} from '@/services/regulationApiService';
import { formatDateTime } from '@/utils/date';
import HighlightedLegalText from './HighlightedLegalText.vue';

const props = defineProps<{
  targetArticleId?: string | null;
}>();

const overview = ref<KbOverviewResponse | null>(null);
const loadingOverview = ref(false);
const overviewError = ref<string | null>(null);

const selectedPcode = ref('N0060014');
const selectedChapter = ref<string | null>(null);
const articleNoFilter = ref('');
const keywordFilter = ref('');
const chapters = ref<KbChapterItem[]>([]);

const articles = ref<RawArticleSearchItem[]>([]);
const totalArticles = ref(0);
const offset = ref(0);
const pageSize = 15;
const loadingArticles = ref(false);

const kbHighlightEnabled = ref(true);
const expandedMap = reactive<Record<string, boolean>>({});
const focusedId = ref<string | null>(null);

const pcodeOptions = computed(() => {
  const base = [{ label: '全部收錄法規', value: '' }];
  if (!overview.value) {
    return [
      ...base,
      { label: '營造安全衛生設施標準 (N0060014)', value: 'N0060014' },
      { label: '職業安全衛生設施規則 (N0060009)', value: 'N0060009' },
      { label: '職業安全衛生法 (N0060001)', value: 'N0060001' },
    ];
  }
  return [
    ...base,
    ...overview.value.regulations.map((r) => ({
      label: `${r.name} (${r.pcode})`,
      value: r.pcode,
    })),
  ];
});

const chapterOptions = computed(() =>
  chapters.value.map((c) => ({
    label: `${c.chapter}（${c.articleCount} 條）`,
    value: c.chapter,
  }))
);

async function loadOverview() {
  loadingOverview.value = true;
  overviewError.value = null;
  try {
    overview.value = await regulationApiService.getKbOverview();
  } catch (err) {
    overviewError.value = err instanceof Error ? err.message : '無法讀取知識庫總覽資料';
  } finally {
    loadingOverview.value = false;
  }
}

async function loadChapters(pcode: string) {
  if (!pcode) {
    chapters.value = [];
    return;
  }
  try {
    const res = await regulationApiService.getKbChapters(pcode);
    chapters.value = res.chapters;
  } catch {
    chapters.value = [];
  }
}

async function loadArticles(newOffset = 0) {
  loadingArticles.value = true;
  offset.value = newOffset;
  try {
    const res = await regulationApiService.browseKbArticles({
      pcode: selectedPcode.value || undefined,
      chapter: selectedChapter.value || undefined,
      articleNo: articleNoFilter.value.trim() || undefined,
      q: keywordFilter.value.trim() || undefined,
      limit: pageSize,
      offset: newOffset,
    });
    articles.value = res.articles;
    totalArticles.value = res.total;
  } catch {
    articles.value = [];
    totalArticles.value = 0;
  } finally {
    loadingArticles.value = false;
  }
}

function selectRegulation(pcode: string) {
  selectedPcode.value = pcode;
  selectedChapter.value = null;
  articleNoFilter.value = '';
  void onPcodeChange(pcode);
}

async function onPcodeChange(pcode: string) {
  selectedChapter.value = null;
  await loadChapters(pcode);
  await loadArticles(0);
}

async function focusArticleById(articleId: string) {
  if (!articleId) return;
  try {
    const res = await regulationApiService.getArticleById(articleId);
    selectedPcode.value = res.article.pcode;
    selectedChapter.value = null;
    articleNoFilter.value = res.article.articleNo.replace(/[^0-9-]/g, '');
    keywordFilter.value = '';
    await loadChapters(res.article.pcode);
    articles.value = [{ ...res.article, highlights: res.highlights }];
    totalArticles.value = 1;
    offset.value = 0;
    expandedMap[res.article.id] = true;
    focusedId.value = res.article.id;
    await nextTick();
    document.getElementById(`kb-article-${res.article.id}`)?.scrollIntoView({
      behavior: 'smooth',
      block: 'center',
    });
  } catch {
    // fallback silently
  }
}

watch(
  () => props.targetArticleId,
  (id) => {
    if (id) void focusArticleById(id);
  },
  { immediate: true }
);

onMounted(async () => {
  await loadOverview();
  if (!props.targetArticleId) {
    await loadChapters(selectedPcode.value);
    await loadArticles(0);
  }
});
</script>

<style scoped>
.ss-kb-table {
  overflow-x: auto;
}
</style>

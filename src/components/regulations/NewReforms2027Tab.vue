<template>
  <div class="q-gutter-md">
    <!-- Reform Hub Header & Filter Controls -->
    <div class="ss-card q-pa-md" style="border-top: 3px solid #d97706">
      <div class="row items-start justify-between q-col-gutter-sm q-mb-sm">
        <div class="col-12 col-md">
          <div class="row items-center q-gutter-xs">
            <span class="ss-section-title">2027 台灣職業安全衛生新制專區</span>
            <q-badge color="amber-9" :label="`基準日 ${effectiveAsOfDate} (Asia/Taipei)`" />
          </div>
          <div class="text-caption text-grey-7 q-mt-xs">
            與現行 D1 官方法規庫共用同一份條文與版本來源（不重複建庫），依台灣時區即時計算施行狀態，協助工地與承攬商提前盤點影響與準備工作。
          </div>
        </div>
        <div class="col-12 col-md-auto row items-center q-gutter-xs">
          <q-select
            v-model="simulatedDate"
            :options="datePresets"
            emit-value
            map-options
            outlined
            dense
            label="時間模擬基準日"
            style="min-width: 190px"
            @update:model-value="loadReforms"
          />
        </div>
      </div>

      <!-- Search, Topic Filter & Quick Ask New Reforms -->
      <div class="row q-col-gutter-sm items-center">
        <div class="col-12 col-sm-5">
          <q-input
            v-model="searchQuery"
            outlined
            dense
            clearable
            placeholder="搜尋 2027 新制關鍵字（如 風險評估、通報、矽甲烷、堆高機、附表...）"
            @keyup.enter="loadReforms"
          >
            <template #prepend>
              <q-icon name="search" color="primary" />
            </template>
          </q-input>
        </div>
        <div class="col-6 col-sm-3">
          <q-select
            v-model="topicFilter"
            :options="topicOptions"
            emit-value
            map-options
            outlined
            dense
            label="主題篩選"
          />
        </div>
        <div class="col-6 col-sm-2">
          <q-select
            v-model="sortOrder"
            :options="[
              { label: '依施行日（早→晚）', value: 'asc' },
              { label: '依施行日（晚→早）', value: 'desc' },
            ]"
            emit-value
            map-options
            outlined
            dense
            label="排序"
          />
        </div>
        <div class="col-12 col-sm-auto">
          <q-btn unelevated color="primary" icon="search" label="篩選" :loading="loading" @click="loadReforms" />
        </div>
      </div>

      <!-- Ask New Reforms Quick Chips (Routes through governed RAG!) -->
      <div class="row items-center q-gutter-xs q-mt-sm">
        <span class="text-caption text-grey-7">詢問新制（經現有 RAG 驗證）：</span>
        <q-chip
          v-for="q in reformQuickQuestions"
          :key="q.label"
          clickable
          dense
          outline
          size="sm"
          color="amber-10"
          icon="help_outline"
          :label="q.label"
          @click="emit('ask-reform', { query: q.query, mode: q.mode, asOfDate: simulatedDate || undefined })"
        />
      </div>
    </div>

    <div v-if="loading" class="ss-card q-pa-xl text-center">
      <q-spinner color="primary" size="32px" />
    </div>

    <div v-else-if="loadError" class="ss-card q-pa-md text-negative text-body2">
      {{ loadError }}
    </div>

    <div v-else-if="displayedReforms.length === 0" class="ss-card q-pa-lg text-center text-grey-6">
      查無符合條件之 2027 職安新制項目。
    </div>

    <!-- Reform Cards -->
    <div v-else class="q-gutter-md">
      <div
        v-for="rf in displayedReforms"
        :key="rf.id"
        class="ss-card q-pa-md"
        :class="rf.dynamicStatus === 'EFFECTIVE' ? 'ss-reform-effective' : 'ss-reform-upcoming'"
      >
        <!-- Header Row -->
        <div class="row items-start justify-between q-col-gutter-sm q-mb-sm">
          <div class="col">
            <div class="row items-center q-gutter-xs q-mb-xs">
              <q-badge
                :color="statusColor(rf.dynamicStatus)"
                :label="rf.dynamicStatusLabel"
              />
              <q-badge
                v-if="rf.daysRemaining !== null && rf.daysRemaining > 0"
                outline
                color="amber-10"
                :label="`距施行尚餘 ${rf.daysRemaining} 天`"
              />
              <q-badge outline color="blue-grey-7" :label="rf.topic" />
              <q-badge
                v-if="rf.pcode === 'N0060033'"
                outline
                color="deep-orange"
                label="補充收錄（非全文庫）"
              />
            </div>
            <div class="text-subtitle1 text-weight-bold text-grey-9">
              {{ rf.title }}
            </div>
            <div class="text-caption text-grey-7 q-mt-xs ss-mono">
              《{{ rf.regulationName }}》（{{ rf.pcode }}）
              {{ rf.targetArticles.join('、') }}
              <span v-if="rf.targetAttachments.length"> · {{ rf.targetAttachments.join('、') }}</span>
              · 修正日 {{ rf.modifiedDate || '待確認' }} · 施行日 {{ rf.effectiveDate || '待確認' }}
            </div>
          </div>
          <div class="col-auto">
            <q-btn
              outline
              dense
              size="sm"
              color="primary"
              icon="gavel"
              label="詢問此項新制"
              @click="
                emit('ask-reform', {
                  query: `請問 2027 新制《${rf.regulationName}》${rf.targetArticles.join('、')} 的修法重點與現場準備事項？`,
                  mode: 'upcoming',
                  asOfDate: simulatedDate || undefined,
                })
              "
            />
          </div>
        </div>

        <!-- Priority Summary & Impact (Always visible upfront) -->
        <div class="q-pa-sm q-px-md rounded-borders bg-grey-1 q-mb-sm">
          <div class="text-body2 text-grey-9" style="line-height: 1.65">
            <b>修法重點：</b>{{ rf.summary.whatChanged }}
          </div>
          <div class="text-body2 text-grey-8 q-mt-xs">
            <b>主要影響對象：</b>{{ rf.impactedGroups.join('、') }}
          </div>
          <div v-if="rf.scopeNote" class="text-caption text-grey-7 q-mt-xs">
            ※ {{ rf.scopeNote }}
          </div>
        </div>

        <!-- Expandable Details (Full text, Diff & Checklist collapsed by default to reduce clutter) -->
        <q-list bordered separator class="rounded-borders">
          <!-- 1. 6-Point AI Analysis Summary -->
          <q-expansion-item dense-toggle icon="analytics" label="修法重點 6 大解析（法定義務／主管機關指引／現場準備）" header-class="bg-white text-grey-9">
            <div class="q-pa-md bg-white q-gutter-sm text-body2">
              <div><b>1. 這次改了什麼：</b>{{ rf.summary.whatChanged }}</div>
              <div><b>2. 主要影響人員與作業：</b>{{ rf.summary.whoIsImpacted }}</div>
              <div><b>3. 與過去規定有何不同：</b>{{ rf.summary.differenceFromPast }}</div>
              <div>
                <b>4. 工地現場需確認或準備事項：</b>
                <ul class="q-my-xs q-pl-md">
                  <li v-for="item in rf.summary.sitePreparation || []" :key="item" class="q-mb-xs">
                    {{ item }}
                  </li>
                </ul>
              </div>
              <div><b>5. 適用日期：</b>{{ rf.summary.effectiveFrom }}</div>
              <div><b>6. 相關法規與官方公告：</b>{{ (rf.summary.relatedSources || []).join('；') }}</div>
            </div>
          </q-expansion-item>

          <!-- 2. New vs Old Article Comparison -->
          <q-expansion-item dense-toggle icon="compare_arrows" label="新舊條文比較（官方原文比對，絕不以 AI 捏造舊版）" header-class="bg-white text-grey-9">
            <div class="q-pa-md bg-white">
              <ReformDiffViewer
                :prior-version-status="rf.priorVersionStatus"
                :prior-version-label="rf.priorVersionLabel"
                :diff="rf.diff"
              />
            </div>
          </q-expansion-item>

          <!-- 3. Verbatim Official Text + Smart Highlights + PDF Attachments -->
          <q-expansion-item
            dense-toggle
            icon="menu_book"
            :label="`官方條文原文與附表 PDF（${rf.articles.length} 條 · ${rf.attachments.length} 份官方附表）`"
            header-class="bg-white text-grey-9"
          >
            <div class="q-pa-md bg-white q-gutter-md">
              <div v-for="art in rf.articles" :key="art.articleId" class="q-pb-sm" style="border-bottom: 1px solid #e2e8f0">
                <div class="row items-center justify-between q-mb-xs">
                  <span class="text-weight-bold text-grey-9">
                    《{{ art.regulationName }}》{{ art.articleNo }}
                  </span>
                  <q-btn
                    flat
                    dense
                    size="xs"
                    color="primary"
                    icon-right="open_in_new"
                    label="全國法規資料庫"
                    :href="art.officialUrl"
                    target="_blank"
                  />
                </div>
                <HighlightedLegalText
                  :full-text="art.fullText"
                  :highlights="art.highlights || []"
                  :enabled="true"
                  mode="all"
                />
              </div>

              <div v-if="rf.attachments.length > 0">
                <div class="text-caption text-weight-bold text-grey-9 q-mb-xs">
                  官方附表 PDF（未逐格解析，請直接點擊官方原檔核對）
                </div>
                <div class="row q-gutter-xs">
                  <q-btn
                    v-for="att in rf.attachments"
                    :key="att.id"
                    outline
                    dense
                    size="sm"
                    color="primary"
                    icon="picture_as_pdf"
                    :label="att.title"
                    :href="att.officialUrl"
                    target="_blank"
                  />
                </div>
              </div>
            </div>
          </q-expansion-item>

          <!-- 4. Self-Preparation Checklist -->
          <q-expansion-item
            dense-toggle
            icon="checklist"
            :label="`新制現場準備清單（已勾選 ${checkedCount(rf.id)} / ${rf.checklist.length}）`"
            header-class="bg-white text-grey-9"
          >
            <div class="q-pa-md bg-white">
              <div class="q-gutter-xs">
                <div v-for="(item, idx) in rf.checklist" :key="`${rf.id}-chk-${idx}`">
                  <q-checkbox
                    v-model="checklistState[`${rf.id}-${idx}`]"
                    dense
                    color="primary"
                    :label="item"
                  />
                </div>
              </div>
              <div class="text-caption text-grey-6 q-mt-sm">
                ※ 本準備清單僅作為工地自主管理與事前盤點輔助，勾選完成不等同於符合法規或核准開工。
              </div>
            </div>
          </q-expansion-item>
        </q-list>

        <!-- Official Source Links Footer -->
        <div class="row items-center q-gutter-xs q-mt-sm">
          <span class="text-caption text-grey-7">官方來源：</span>
          <q-btn
            v-for="src in rf.officialSources"
            :key="src.url"
            flat
            dense
            size="xs"
            color="primary"
            icon-right="open_in_new"
            :label="src.label"
            :href="src.url"
            target="_blank"
          />
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import {
  regulationApiService,
  type QueryMode,
  type ReformHubItem,
} from '@/services/regulationApiService';
import HighlightedLegalText from './HighlightedLegalText.vue';
import ReformDiffViewer from './ReformDiffViewer.vue';

const emit = defineEmits<{
  (e: 'ask-reform', payload: { query: string; mode: QueryMode; asOfDate?: string }): void;
}>();

const loading = ref(false);
const loadError = ref<string | null>(null);
const reforms = ref<ReformHubItem[]>([]);
const effectiveAsOfDate = ref('');
const simulatedDate = ref('');
const searchQuery = ref('');
const topicFilter = ref('');
const sortOrder = ref<'asc' | 'desc'>('asc');
const checklistState = reactive<Record<string, boolean>>({});

const datePresets = [
  { label: '依系統今日 (Asia/Taipei)', value: '' },
  { label: '模擬 2026-12-31（施行前夕）', value: '2026-12-31' },
  { label: '模擬 2027-01-01（元旦新制施行）', value: '2027-01-01' },
  { label: '模擬 2027-07-01（下半年分階段施行）', value: '2027-07-01' },
];

const reformQuickQuestions: Array<{ label: string; query: string; mode: QueryMode }> = [
  { label: '明年元旦有哪些工安新規定？', query: '明年元旦開始有哪些工安新規定？', mode: 'upcoming' },
  { label: '哪些危險作業須事前通報？', query: '哪些危險作業需要事前通報？', mode: 'upcoming' },
  { label: '新舊風險評估規定有何差異？', query: '新舊風險評估規定有何差異？', mode: 'compare' },
  { label: '承攬商需要額外準備什麼？', query: '2027 危險作業新制下承攬商需要額外準備什麼？', mode: 'upcoming' },
  { label: '2027 教育訓練規定有何改變？', query: '2027年的教育訓練規定有何改變？', mode: 'compare' },
];

const topicOptions = computed(() => {
  const topics = Array.from(new Set(reforms.value.map((r) => r.topic)));
  return [{ label: '全部新制主題', value: '' }, ...topics.map((t) => ({ label: t, value: t }))];
});

const displayedReforms = computed(() => {
  let list = [...reforms.value];
  if (topicFilter.value) {
    list = list.filter((r) => r.topic === topicFilter.value);
  }
  list.sort((a, b) => {
    const da = a.effectiveDate || '9999-12-31';
    const db = b.effectiveDate || '9999-12-31';
    return sortOrder.value === 'asc' ? da.localeCompare(db) : db.localeCompare(da);
  });
  return list;
});

function statusColor(status: ReformHubItem['dynamicStatus']): string {
  if (status === 'EFFECTIVE') return 'positive';
  if (status === 'PHASED') return 'deep-orange';
  if (status === 'UPCOMING') return 'amber-9';
  return 'grey-7';
}

function checkedCount(reformId: string): number {
  return Object.entries(checklistState).filter(([k, v]) => k.startsWith(`${reformId}-`) && v).length;
}

async function loadReforms() {
  loading.value = true;
  loadError.value = null;
  try {
    const res = await regulationApiService.getReforms({
      year: 2027,
      asOfDate: simulatedDate.value || undefined,
      q: searchQuery.value.trim() || undefined,
    });
    reforms.value = res.reforms;
    effectiveAsOfDate.value = res.asOfDate;
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : '無法載入 2027 職安新制資料';
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  void loadReforms();
});
</script>

<style scoped>
.ss-reform-upcoming {
  border-left: 3px solid #d97706;
}
.ss-reform-effective {
  border-left: 3px solid #15803d;
}
</style>

<template>
  <div class="q-gutter-md">
    <!-- Separation & Governance Banner -->
    <div class="ss-card q-pa-md" style="border-left: 4px solid #4338ca; background: #f8faff">
      <div class="row items-center justify-between q-col-gutter-sm">
        <div class="col">
          <div class="row items-center q-gutter-sm">
            <q-icon name="auto_stories" color="indigo-8" size="22px" />
            <div class="text-subtitle1 text-weight-bold text-indigo-10">
              工安專業知識庫（營建與半導體建廠術語及管理方法）
            </div>
            <q-badge color="indigo-8" label="與國家法規知識庫分開管理" />
          </div>
          <div class="text-caption text-grey-8 q-mt-xs">
            {{
              governanceNotice ||
                '本知識庫收錄營建工地與半導體建廠通行之專業術語與安全管理方法，非國家強制法條；未經工安專家覆核簽認之條目皆明確標示「來源已核對・待人工審核」。'
            }}
          </div>
        </div>
        <div class="col-auto row q-gutter-xs">
          <q-chip dense outline color="indigo-8" icon="library_books">
            共 {{ total }} 筆條目
          </q-chip>
          <q-chip dense outline color="amber-9" icon="pending_actions">
            待人工審核 {{ reviewSummary.PENDING_HUMAN_REVIEW ?? 0 }} 筆
          </q-chip>
          <q-chip dense outline color="positive" icon="verified">
            已人工審核 {{ reviewSummary.HUMAN_VERIFIED ?? 0 }} 筆
          </q-chip>
        </div>
      </div>
    </div>

    <!-- Search & Category Filter -->
    <div class="ss-card q-pa-md">
      <div class="row q-col-gutter-sm items-center">
        <div class="col-12 col-md-5">
          <q-input
            v-model="searchQuery"
            outlined
            dense
            clearable
            bg-color="white"
            placeholder="搜尋中文名稱、英文全名、縮寫或同義詞（如 JSA、LOTO、Hook-up、SIMOPS、TRIR）"
            @keyup.enter="loadKnowledge"
            @clear="loadKnowledge"
          >
            <template #prepend>
              <q-icon name="search" color="indigo-8" />
            </template>
          </q-input>
        </div>
        <div class="col-12 col-md-auto">
          <q-btn unelevated color="indigo-8" icon="search" label="搜尋知識庫" :loading="loading" @click="loadKnowledge" />
        </div>
        <div class="col-12 col-md row items-center q-gutter-xs justify-end">
          <q-chip
            v-for="cat in categoryOptions"
            :key="cat"
            clickable
            dense
            :outline="selectedCategory !== cat"
            :color="selectedCategory === cat ? 'indigo-8' : 'grey-7'"
            :text-color="selectedCategory === cat ? 'white' : undefined"
            :label="cat === 'ALL' ? '全部類別' : cat"
            @click="selectCategory(cat)"
          />
        </div>
      </div>
    </div>

    <!-- Error / Loading / List -->
    <div v-if="loading" class="ss-card q-pa-xl text-center">
      <q-spinner color="indigo-8" size="36px" />
      <div class="text-body2 text-grey-7 q-mt-sm">載入工安專業知識庫中...</div>
    </div>

    <div v-else-if="errorMsg" class="ss-card q-pa-md">
      <div class="text-negative text-weight-bold q-mb-sm">{{ errorMsg }}</div>
      <q-btn outline color="indigo-8" icon="refresh" label="重新載入" @click="loadKnowledge" />
    </div>

    <div v-else-if="items.length === 0" class="ss-card q-pa-xl text-center text-grey-7">
      查無符合條件之工安專業知識條目。
    </div>

    <div v-else class="row q-col-gutter-md">
      <div v-for="item in items" :key="item.id" class="col-12 col-lg-6">
        <div class="ss-card q-pa-md full-height column justify-between">
          <div>
            <div class="row items-start justify-between q-col-gutter-xs q-mb-xs">
              <div class="col">
                <div class="text-subtitle1 text-weight-bold text-grey-10">
                  {{ item.zhName }}
                  <span class="text-caption text-grey-6 q-ml-xs">({{ item.id }})</span>
                </div>
                <div class="text-caption text-indigo-8 text-weight-medium">{{ item.enName }}</div>
              </div>
              <div class="col-auto">
                <q-badge
                  :color="item.reviewStatus === 'HUMAN_VERIFIED' ? 'positive' : 'amber-9'"
                  :label="item.reviewStatusLabel"
                />
              </div>
            </div>

            <div class="row q-gutter-xs q-my-sm">
              <q-badge outline color="indigo-8" :label="`資料類型：${item.dataTypeLabel}`" />
              <q-badge outline color="grey-8" :label="item.category" />
              <q-badge
                v-for="ab in item.abbreviations"
                :key="ab"
                color="primary"
                outline
                :label="ab"
              />
            </div>

            <div v-if="item.synonyms.length" class="text-caption text-grey-7 q-mb-sm">
              同義詞：{{ item.synonyms.join('、') }}
            </div>

            <div class="text-body2 text-grey-10 q-mb-sm" style="line-height: 1.6">
              <strong>簡明定義：</strong>{{ item.definition }}
            </div>

            <div class="text-body2 text-grey-8 q-mb-sm" style="line-height: 1.6">
              <strong>工地應用情境：</strong>{{ item.siteApplication }}
            </div>

            <div class="q-mb-sm">
              <div class="text-caption text-weight-bold text-grey-9 q-mb-xs">管理重點：</div>
              <ul class="q-pl-md q-my-none text-caption text-grey-9" style="line-height: 1.55">
                <li v-for="(pt, idx) in item.managementKeyPoints" :key="idx">{{ pt }}</li>
              </ul>
            </div>

            <div
              v-if="item.relatedLawNote"
              class="q-pa-xs q-px-sm rounded-borders q-mt-sm text-caption text-amber-10"
              style="background: #fffbeb; border: 1px solid #fde68a"
            >
              <strong>法律義務區分：</strong>{{ item.relatedLawNote }}
            </div>
          </div>

          <div class="row items-center justify-between q-mt-md q-pt-sm" style="border-top: 1px solid #eef2f6">
            <div class="col text-caption text-grey-6">
              來源：{{ item.referenceSource }}（{{ item.referenceVersion }}）
            </div>
            <div class="col-auto">
              <q-btn
                flat
                dense
                size="sm"
                color="indigo-8"
                icon="search"
                label="帶入 AI 快查"
                @click="$emit('ask-term', `什麼是 ${item.abbreviations[0] || item.zhName}（${item.zhName}）？工地管理重點為何？`)"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import {
  regulationApiService,
  type ProfessionalKnowledgeEntry,
} from '@/services/regulationApiService';

defineEmits<{ (e: 'ask-term', query: string): void }>();

const loading = ref(false);
const errorMsg = ref<string | null>(null);
const searchQuery = ref('');
const selectedCategory = ref('ALL');
const total = ref(0);
const categories = ref<string[]>([]);
const governanceNotice = ref('');
const reviewSummary = ref<Record<string, number>>({});
const items = ref<ProfessionalKnowledgeEntry[]>([]);

const categoryOptions = computed(() => ['ALL', ...categories.value]);

async function loadKnowledge() {
  loading.value = true;
  errorMsg.value = null;
  try {
    const res = await regulationApiService.fetchProfessionalKnowledge({
      q: searchQuery.value,
      category: selectedCategory.value,
    });
    total.value = res.total;
    categories.value = res.categories || [];
    governanceNotice.value = res.governanceNotice || '';
    reviewSummary.value = res.reviewSummary || {};
    items.value = res.items || [];
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : '無法載入工安專業知識庫。';
  } finally {
    loading.value = false;
  }
}

function selectCategory(cat: string) {
  selectedCategory.value = cat;
  void loadKnowledge();
}

onMounted(() => {
  void loadKnowledge();
});
</script>

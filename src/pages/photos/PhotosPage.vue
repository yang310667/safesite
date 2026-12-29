<template>
  <q-page class="ss-page">
    <PageHeader
      title="工地照片紀錄與改善對照 (Site Photos)"
      subtitle="與 SafeSite Mobile 共用同一套 Cloudflare Worker / D1 / R2 照片資料模型"
    >
      <template #actions>
        <q-chip
          dense
          outline
          :color="authorizedView ? 'positive' : 'primary'"
          :icon="authorizedView ? 'verified_user' : 'public'"
        >
          {{ authorizedView ? '已授權檢視（含測試同步照片）' : '公開 Demo 檢視（僅顯示模擬資料）' }}
        </q-chip>
        <q-btn
          dense
          unelevated
          color="primary"
          icon="key"
          :label="authToken ? '更換授權憑證' : '輸入測試授權憑證'"
          @click="authDialogOpen = true"
        />
        <q-btn
          dense
          outline
          color="primary"
          icon="refresh"
          label="重新整理"
          :loading="loading"
          @click="loadAll"
        />
      </template>
    </PageHeader>

    <q-banner rounded class="bg-blue-1 text-blue-10 q-mb-md" dense>
      <template #avatar>
        <q-icon name="info" color="primary" />
      </template>
      公開網站僅展示標示 Demo 的模擬照片資料；APP 上傳之非公開測試照片須輸入有效測試授權憑證後方可檢視，且照片上傳不代表改善已正式通過複查或完成結案。
    </q-banner>

    <q-tabs
      v-model="activeTab"
      dense
      align="left"
      active-color="primary"
      indicator-color="primary"
      class="text-grey-7 q-mb-md"
    >
      <q-tab name="gallery" icon="photo_library" :label="`照片縮圖列表 (${records.length})`" />
      <q-tab name="comparisons" icon="compare" :label="`改善前後比較 (${comparisons.length})`" />
    </q-tabs>

    <!-- Error Banner -->
    <q-banner v-if="errorMsg" rounded class="bg-red-1 text-negative q-mb-md" dense>
      <template #avatar>
        <q-icon name="error_outline" color="negative" />
      </template>
      {{ errorMsg }}
    </q-banner>

    <!-- TAB 1: Photo Gallery -->
    <template v-if="activeTab === 'gallery'">
      <div class="ss-card q-pa-md q-mb-md">
        <div class="row q-col-gutter-sm items-center">
          <div class="col-12 col-sm-6 col-md-3">
            <q-input
              v-model="filters.q"
              outlined
              dense
              clearable
              placeholder="搜尋標題、作業項目或案件編號..."
              @keyup.enter="loadPhotos"
            >
              <template #prepend><q-icon name="search" /></template>
            </q-input>
          </div>
          <div class="col-6 col-sm-3 col-md-2">
            <q-input v-model="filters.dateFrom" outlined dense type="date" label="起始日期" />
          </div>
          <div class="col-6 col-sm-3 col-md-2">
            <q-input v-model="filters.dateTo" outlined dense type="date" label="結束日期" />
          </div>
          <div class="col-6 col-sm-4 col-md-2">
            <q-select
              v-model="filters.zoneId"
              :options="zoneOptions"
              emit-value
              map-options
              outlined
              dense
              clearable
              label="工區"
            />
          </div>
          <div class="col-6 col-sm-4 col-md-2">
            <q-select
              v-model="filters.contractorId"
              :options="contractorOptions"
              emit-value
              map-options
              outlined
              dense
              clearable
              label="承攬商"
            />
          </div>
          <div class="col-12 col-sm-4 col-md-1">
            <q-btn
              unelevated
              color="primary"
              label="查詢"
              class="full-width"
              :loading="loading"
              @click="loadPhotos"
            />
          </div>
        </div>

        <div class="row q-gutter-xs q-mt-sm">
          <q-chip
            v-for="cat in categoryOptions"
            :key="cat.value || 'all'"
            clickable
            dense
            :outline="filters.category !== cat.value"
            :color="filters.category === cat.value ? 'primary' : 'grey-7'"
            :text-color="filters.category === cat.value ? 'white' : undefined"
            @click="
              filters.category = cat.value;
              loadPhotos();
            "
          >
            {{ cat.label }}
          </q-chip>
        </div>
      </div>

      <div v-if="loading && records.length === 0" class="row justify-center q-py-xl">
        <q-spinner-dots color="primary" size="40px" />
      </div>

      <div v-else-if="records.length === 0" class="ss-card q-pa-xl text-center text-grey-6">
        <q-icon name="photo_camera" size="42px" class="q-mb-sm" />
        <div class="text-subtitle1">無符合條件的照片紀錄</div>
        <div class="text-caption q-mt-xs">請調整日期、工區、承攬商或分類篩選條件。</div>
      </div>

      <div v-else class="row q-col-gutter-md">
        <div
          v-for="rec in records"
          :key="rec.id"
          class="col-12 col-sm-6 col-md-4 col-lg-3"
        >
          <q-card flat bordered class="ss-card cursor-pointer full-height column" @click="openDetail(rec)">
            <div class="relative-position bg-grey-2" style="height: 170px; overflow: hidden">
              <img
                :src="getThumbSrc(rec)"
                :alt="rec.title"
                loading="lazy"
                style="width: 100%; height: 100%; object-fit: cover"
              />
              <div class="absolute-top-left q-pa-xs row q-gutter-xs">
                <q-badge
                  :color="categoryColor(rec.category)"
                  :label="rec.category"
                />
                <q-badge
                  v-if="rec.isDemo"
                  color="blue-grey-9"
                  label="DEMO"
                />
                <q-badge
                  v-else
                  color="teal-8"
                  label="已同步"
                />
              </div>
              <q-badge
                v-if="rec.assets.length > 1"
                class="absolute-bottom-right q-ma-xs"
                color="dark"
                :label="`${rec.assets.length} 張影像`"
              />
            </div>

            <q-card-section class="q-pa-sm col">
              <div class="text-subtitle2 text-weight-bold ellipsis-2-lines">
                {{ rec.title }}
              </div>
              <div class="text-caption text-grey-7 q-mt-xs ellipsis">
                {{ rec.zoneName || rec.zoneId }} · {{ rec.contractorName || '未指定承攬商' }}
              </div>
              <div class="row items-center justify-between q-mt-xs">
                <span class="text-caption text-grey-6 ss-mono">
                  {{ formatDateTime(rec.capturedAt) }}
                </span>
                <q-badge
                  v-if="rec.relatedCaseId"
                  outline
                  color="primary"
                  :label="rec.relatedCaseId"
                />
              </div>
            </q-card-section>
          </q-card>
        </div>
      </div>
    </template>

    <!-- TAB 2: Before / After Comparisons -->
    <template v-else>
      <q-banner rounded class="bg-amber-1 text-amber-10 q-mb-md" dense>
        <template #avatar>
          <q-icon name="warning_amber" color="amber-9" />
        </template>
        改善前後照片對照僅供現場追蹤比對，不代表缺失已正式通過複查或完成結案，系統不會自動判定合規。
      </q-banner>

      <div v-if="comparisons.length === 0" class="ss-card q-pa-xl text-center text-grey-6">
        尚無改善前後對照組資料。
      </div>

      <div v-else class="q-gutter-md">
        <div v-for="cmp in comparisons" :key="cmp.id" class="ss-card q-pa-md">
          <div class="row items-center justify-between q-mb-sm">
            <div class="row items-center q-gutter-sm">
              <q-badge
                v-if="cmp.relatedCaseId"
                color="primary"
                :label="`關聯案件：${cmp.relatedCaseId}`"
              />
              <q-badge
                v-if="cmp.isDemo"
                color="blue-grey-8"
                label="DEMO 對照組"
              />
              <span class="text-subtitle2 text-weight-bold">
                {{ cmp.beforeRecord?.zoneName || '' }} · {{ cmp.beforeRecord?.contractorName || '' }}
              </span>
            </div>
            <q-btn
              v-if="cmp.relatedCaseId?.startsWith('RA-')"
              flat
              dense
              size="sm"
              color="primary"
              icon="open_in_new"
              label="前往風險評估"
              @click="router.push('/risk-assessment')"
            />
            <q-btn
              v-else-if="cmp.relatedCaseId"
              flat
              dense
              size="sm"
              color="primary"
              icon="open_in_new"
              label="前往缺失管理"
              @click="router.push('/defects')"
            />
          </div>

          <div class="text-body2 text-grey-8 q-mb-md">{{ cmp.description }}</div>

          <div class="row q-col-gutter-md">
            <div class="col-12 col-md-6">
              <div class="text-caption text-weight-bold text-amber-9 q-mb-xs">
                改善前（{{ formatDateTime(cmp.beforeRecord?.capturedAt) }}）
              </div>
              <div class="bg-grey-2 rounded-borders overflow-hidden" style="height: 240px">
                <img
                  v-if="cmp.beforeRecord"
                  :src="getThumbSrc(cmp.beforeRecord)"
                  :alt="cmp.beforeRecord.title"
                  style="width: 100%; height: 100%; object-fit: cover"
                />
              </div>
              <div class="text-caption text-weight-medium q-mt-xs">
                {{ cmp.beforeRecord?.title }}
              </div>
            </div>

            <div class="col-12 col-md-6">
              <div class="text-caption text-weight-bold text-positive q-mb-xs">
                改善後（{{ formatDateTime(cmp.afterRecord?.capturedAt) }}）
              </div>
              <div class="bg-grey-2 rounded-borders overflow-hidden" style="height: 240px">
                <img
                  v-if="cmp.afterRecord"
                  :src="getThumbSrc(cmp.afterRecord)"
                  :alt="cmp.afterRecord.title"
                  style="width: 100%; height: 100%; object-fit: cover"
                />
              </div>
              <div class="text-caption text-weight-medium q-mt-xs">
                {{ cmp.afterRecord?.title }}
              </div>
            </div>
          </div>
        </div>
      </div>
    </template>

    <!-- Detail Dialog -->
    <q-dialog v-model="detailOpen">
      <q-card style="width: 720px; max-width: 95vw">
        <q-card-section class="row items-center justify-between bg-grey-1">
          <div class="text-subtitle1 text-weight-bold">
            {{ selectedRecord?.title }}
          </div>
          <q-btn flat round dense icon="close" v-close-popup />
        </q-card-section>
        <q-separator />
        <q-card-section v-if="selectedRecord" class="q-gutter-md scroll" style="max-height: 75vh">
          <div class="row q-gutter-xs">
            <q-badge :color="categoryColor(selectedRecord.category)" :label="selectedRecord.category" />
            <q-badge v-if="selectedRecord.isDemo" color="blue-grey-8" label="DEMO 模擬資料" />
            <q-badge v-else color="teal-8" label="R2 / D1 同步紀錄" />
            <q-badge v-if="selectedRecord.relatedCaseId" outline color="primary" :label="`案件：${selectedRecord.relatedCaseId}`" />
          </div>

          <div class="bg-grey-2 rounded-borders overflow-hidden text-center" style="max-height: 360px">
            <img
              :src="getThumbSrc(selectedRecord)"
              :alt="selectedRecord.title"
              style="max-width: 100%; max-height: 360px; object-fit: contain"
            />
          </div>

          <div class="row q-col-gutter-sm text-body2">
            <div class="col-6"><strong>紀錄編號：</strong>{{ selectedRecord.photoCode }}</div>
            <div class="col-6"><strong>所屬工區：</strong>{{ selectedRecord.zoneName || selectedRecord.zoneId }}</div>
            <div class="col-6"><strong>承攬商：</strong>{{ selectedRecord.contractorName || '—' }}</div>
            <div class="col-6"><strong>作業項目：</strong>{{ selectedRecord.workType || '—' }}</div>
            <div class="col-6">
              <strong>拍攝/匯入時間：</strong>{{ formatDateTime(selectedRecord.capturedAt) }}
              <span class="text-caption text-grey-6">({{ selectedRecord.capturedTimeSource }})</span>
            </div>
            <div class="col-6">
              <strong>伺服器接收時間：</strong>{{ formatDateTime(selectedRecord.createdAt) }}
            </div>
          </div>

          <div class="text-body2">
            <strong>備註說明：</strong>
            <div class="q-mt-xs text-grey-8">{{ selectedRecord.description || '（無備註）' }}</div>
          </div>

          <div v-if="selectedRecord.assets.length > 0">
            <div class="text-caption text-weight-bold q-mb-xs">
              R2 影像資產（共 {{ selectedRecord.assets.length }} 筆，原圖與標註圖分開保存）
            </div>
            <q-list bordered separator dense>
              <q-item v-for="asset in selectedRecord.assets" :key="asset.id">
                <q-item-section>
                  <q-item-label class="text-caption text-weight-bold">
                    {{ asset.assetRole === 'annotated' ? '標註衍生圖' : '原始影像' }} · {{ asset.mimeType }}
                  </q-item-label>
                  <q-item-label caption class="ss-mono">
                    {{ (asset.fileSize / 1024).toFixed(1) }} KB · SHA-256 {{ asset.contentHash.slice(0, 12) }}...
                  </q-item-label>
                </q-item-section>
                <q-item-section side>
                  <q-badge color="positive" :label="asset.uploadStatus" />
                </q-item-section>
              </q-item>
            </q-list>
          </div>
        </q-card-section>
      </q-card>
    </q-dialog>

    <!-- Test Authorization Token Dialog -->
    <q-dialog v-model="authDialogOpen">
      <q-card style="width: 460px; max-width: 92vw">
        <q-card-section class="text-subtitle1 text-weight-bold">
          輸入測試授權憑證（僅存於本次瀏覽器記憶體）
        </q-card-section>
        <q-card-section class="q-gutter-sm">
          <div class="text-caption text-grey-7">
            公開 Web 僅顯示 Demo 模擬照片；若需檢視 SafeSite Mobile 上傳至隔離 Demo R2 Bucket 的非公開測試照片，請輸入後端設定之測試 Token。憑證不會寫入程式碼或公開儲藏庫。
          </div>
          <q-input
            v-model="tokenDraft"
            outlined
            dense
            type="password"
            label="Authorization Token (DEMO_PHOTO_API_TOKEN)"
          />
          <q-input
            v-model="userIdDraft"
            outlined
            dense
            label="檢視者識別名稱（選填，預設 demo-inspector）"
          />
        </q-card-section>
        <q-card-actions align="right">
          <q-btn
            v-if="authToken"
            flat
            color="negative"
            label="清除憑證"
            @click="clearAuthToken"
          />
          <q-btn flat label="取消" v-close-popup />
          <q-btn unelevated color="primary" label="套用並重新載入" @click="applyAuthToken" />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </q-page>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import PageHeader from '@/components/common/PageHeader.vue';
import {
  photoApiService,
  resolveDemoFallbackUrl,
  type WebPhotoComparison,
  type WebPhotoRecord,
} from '@/services/photoApiService';

const router = useRouter();

const activeTab = ref<'gallery' | 'comparisons'>('gallery');
const loading = ref(false);
const errorMsg = ref('');
const authorizedView = ref(false);
const records = ref<WebPhotoRecord[]>([]);
const comparisons = ref<WebPhotoComparison[]>([]);

const detailOpen = ref(false);
const selectedRecord = ref<WebPhotoRecord | null>(null);

const authDialogOpen = ref(false);
const authToken = ref('');
const userId = ref('demo-inspector');
const tokenDraft = ref('');
const userIdDraft = ref('demo-inspector');

const resolvedObjectUrls = reactive<Record<string, string>>({});

const filters = reactive({
  q: '',
  dateFrom: '',
  dateTo: '',
  zoneId: '' as string | null,
  contractorId: '' as string | null,
  category: '',
});

const categoryOptions = [
  { label: '全部分類', value: '' },
  { label: '日常巡檢', value: '日常巡檢' },
  { label: '工安缺失', value: '工安缺失' },
  { label: '改善前', value: '改善前' },
  { label: '改善後', value: '改善後' },
  { label: '高風險作業', value: '高風險作業' },
  { label: '其他', value: '其他' },
];

const zoneOptions = [
  { label: 'A區 鋼構主體', value: 'ZONE-A' },
  { label: 'B區 地下室開挖', value: 'ZONE-B' },
  { label: 'C區 機電管道間', value: 'ZONE-C' },
  { label: 'D區 屋頂高架作業', value: 'ZONE-D' },
  { label: 'E區 材料吊運區', value: 'ZONE-E' },
];

const contractorOptions = [
  { label: '泰安鋼構工程股份有限公司', value: 'CTR-DEMO-01' },
  { label: '宏宇營造工程股份有限公司', value: 'CTR-DEMO-02' },
  { label: '永築模板工程有限公司', value: 'CTR-DEMO-03' },
  { label: '岳昇機電工程有限公司', value: 'CTR-DEMO-04' },
  { label: '盛達空調配管股份有限公司', value: 'CTR-DEMO-05' },
  { label: '鼎鑫弱電系統工程有限公司', value: 'CTR-DEMO-06' },
];

function categoryColor(cat: string): string {
  switch (cat) {
    case '工安缺失':
    case '高風險作業':
      return 'negative';
    case '改善前':
      return 'amber-9';
    case '改善後':
      return 'positive';
    case '日常巡檢':
      return 'primary';
    default:
      return 'grey-7';
  }
}

function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  return iso.replace('T', ' ').slice(0, 16);
}

function getThumbSrc(rec: WebPhotoRecord): string {
  const preferred =
    rec.assets.find((a) => a.assetRole === 'annotated') || rec.assets[0];
  if (preferred && resolvedObjectUrls[preferred.id]) {
    return resolvedObjectUrls[preferred.id];
  }
  return resolveDemoFallbackUrl(rec.id);
}

async function hydrateAssetThumbnails(recs: WebPhotoRecord[]) {
  for (const rec of recs) {
    const preferred =
      rec.assets.find((a) => a.assetRole === 'annotated') || rec.assets[0];
    if (!preferred || resolvedObjectUrls[preferred.id]) continue;
    try {
      resolvedObjectUrls[preferred.id] =
        await photoApiService.fetchAuthorizedAssetObjectUrl(
          preferred.assetUrl,
          authToken.value || undefined,
          userId.value || undefined
        );
    } catch {
      // Fallback to schematic placeholder if asset cannot be fetched
    }
  }
}

async function loadPhotos() {
  loading.value = true;
  errorMsg.value = '';
  try {
    const res = await photoApiService.listPhotos({
      page: 1,
      pageSize: 40,
      dateFrom: filters.dateFrom || undefined,
      dateTo: filters.dateTo || undefined,
      zoneId: filters.zoneId || undefined,
      contractorId: filters.contractorId || undefined,
      category: filters.category || undefined,
      q: filters.q || undefined,
      authToken: authToken.value || undefined,
      userId: userId.value || undefined,
    });
    authorizedView.value = res.authorizedView;
    records.value = res.records;
    void hydrateAssetThumbnails(res.records);
  } catch (err) {
    errorMsg.value =
      err instanceof Error
        ? `無法載入照片紀錄：${err.message}`
        : '無法連線至照片後端服務。';
  } finally {
    loading.value = false;
  }
}

async function loadComparisons() {
  try {
    const res = await photoApiService.listComparisons({
      authToken: authToken.value || undefined,
      userId: userId.value || undefined,
    });
    comparisons.value = res.comparisons;
    const allRecs = res.comparisons
      .flatMap((c) => [c.beforeRecord, c.afterRecord])
      .filter((r): r is WebPhotoRecord => Boolean(r));
    void hydrateAssetThumbnails(allRecs);
  } catch {
    // Non-blocking if comparisons fail
  }
}

async function loadAll() {
  await Promise.all([loadPhotos(), loadComparisons()]);
}

function openDetail(rec: WebPhotoRecord) {
  selectedRecord.value = rec;
  detailOpen.value = true;
}

function applyAuthToken() {
  authToken.value = tokenDraft.value.trim();
  userId.value = userIdDraft.value.trim() || 'demo-inspector';
  authDialogOpen.value = false;
  void loadAll();
}

function clearAuthToken() {
  authToken.value = '';
  tokenDraft.value = '';
  authDialogOpen.value = false;
  void loadAll();
}

onMounted(() => {
  void loadAll();
});

onBeforeUnmount(() => {
  for (const url of Object.values(resolvedObjectUrls)) {
    URL.revokeObjectURL(url);
  }
});
</script>

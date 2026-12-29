<template>
  <div class="ss-page">
    <PageHeader
      title="承攬商管理 (Contractors)"
      subtitle="管理進場承攬商與再承攬層級關係、合約工區、危害告知與缺失改善績效"
    >
      <template #actions>
        <q-btn-toggle
          v-model="dataSourceMode"
          no-caps
          unelevated
          toggle-color="teal-8"
          color="white"
          text-color="grey-8"
          class="ss-card"
          :options="[
            { label: '雲端同步（與 APP 共享 D1）', value: 'live', icon: 'cloud_sync' },
            { label: '本機管理沙盒', value: 'sandbox', icon: 'science' },
          ]"
        />
        <q-btn
          v-if="dataSourceMode === 'live'"
          outline
          color="primary"
          icon="refresh"
          label="重新整理"
          :loading="liveLoading"
          @click="loadLiveContractors"
        />
        <q-btn-toggle
          v-if="dataSourceMode === 'sandbox'"
          v-model="viewMode"
          no-caps
          unelevated
          toggle-color="primary"
          color="white"
          text-color="grey-8"
          class="ss-card"
          :options="[
            { label: '承攬商列表', value: 'list', icon: 'table_rows' },
            { label: '承攬層級樹狀圖', value: 'tree', icon: 'account_tree' },
          ]"
        />
        <q-btn
          v-if="dataSourceMode === 'sandbox' && auth.canManageContractors"
          unelevated
          color="primary"
          icon="add"
          label="新增承攬商"
          @click="openCreateDialog"
        />
      </template>
    </PageHeader>

    <!-- Live Shared D1 Mode (Synced 1:1 with SafeSite Mobile APP) -->
    <template v-if="dataSourceMode === 'live'">
      <div class="ss-card q-pa-sm q-px-md q-mb-md bg-teal-1" style="border-color: #99f6e4">
        <div class="row items-center justify-between q-gutter-sm">
          <div class="row items-center q-gutter-sm text-teal-10 text-body2">
            <q-icon name="sync" color="teal-8" size="20px" />
            <span>
              <b>APP 與 Web 共享雲端 D1 示範資料庫</b>（統計日 {{ liveDateTaipei || 'Asia/Taipei' }}）— APP 辦理進場／離場後，點選「重新整理」即可檢視一致的今日進場與目前在場人數。
            </span>
          </div>
          <q-badge color="teal-8" label="Demo 公開唯讀" />
        </div>
      </div>

      <div class="ss-card q-pa-md q-mb-md">
        <div class="row q-col-gutter-sm items-center">
          <div class="col-12 col-sm-5 col-md-4">
            <q-input
              v-model="liveSearchText"
              outlined
              dense
              clearable
              placeholder="搜尋公司名稱、工程類別或聯絡窗口..."
              @keyup.enter="loadLiveContractors"
            >
              <template #prepend><q-icon name="search" /></template>
            </q-input>
          </div>
          <div class="col-6 col-sm-4 col-md-3">
            <q-select
              v-model="liveZoneFilter"
              :options="liveZoneOptions"
              emit-value
              map-options
              outlined
              dense
              label="負責工區"
              @update:model-value="loadLiveContractors"
            />
          </div>
          <div class="col-auto">
            <q-btn unelevated color="primary" dense class="q-px-md" label="查詢" :loading="liveLoading" @click="loadLiveContractors" />
          </div>
          <q-space />
          <div class="col-auto text-caption text-grey-7">
            共 {{ liveContractors.length }} 家承攬商（雲端 D1）
          </div>
        </div>
      </div>

      <div v-if="liveError" class="ss-card q-pa-md q-mb-md bg-red-1 text-negative">
        無法連線至雲端 Worker API：{{ liveError }}
        <q-btn flat dense color="negative" label="重試" class="q-ml-sm" @click="loadLiveContractors" />
      </div>

      <div class="ss-card">
        <q-table
          flat
          class="ss-table-clean"
          :rows="liveContractors"
          :columns="liveColumns"
          row-key="id"
          :loading="liveLoading"
          :pagination="{ rowsPerPage: 10 }"
        >
          <template #body-cell-companyName="props">
            <q-td :props="props">
              <div class="text-weight-bold text-primary cursor-pointer" @click="openLiveDetail(props.row.id)">
                {{ props.row.companyName }}
              </div>
              <div class="text-caption text-grey-6 ss-mono">
                {{ props.row.code }} · {{ props.row.engineeringCategory }}
              </div>
            </q-td>
          </template>
          <template #body-cell-attendance="props">
            <q-td :props="props" class="text-center">
              <span class="text-weight-bold text-positive">{{ props.row.currentlyOnSiteCount }}</span>
              <span class="text-grey-6"> 在場 / 今日 {{ props.row.todayAttendanceCount }} 人</span>
              <div class="text-caption text-grey-6">登錄 {{ props.row.totalWorkersCount }} 人</div>
            </q-td>
          </template>
          <template #body-cell-defects="props">
            <q-td :props="props" class="text-center">
              <q-badge
                :color="props.row.pendingDefectCount > 0 ? 'amber-8' : 'positive'"
                :label="`待改善 ${props.row.pendingDefectCount}`"
              />
            </q-td>
          </template>
          <template #body-cell-safetyStatus="props">
            <q-td :props="props">
              <q-badge
                :color="props.row.safetyStatus === 'ALERT' ? 'negative' : props.row.safetyStatus === 'CAUTION' ? 'warning' : 'positive'"
                :label="props.row.safetyStatus === 'ALERT' ? '高風險警示' : props.row.safetyStatus === 'CAUTION' ? '需加強注意' : '管理正常'"
              />
            </q-td>
          </template>
          <template #body-cell-actions="props">
            <q-td :props="props" class="text-right">
              <q-btn flat dense size="sm" color="primary" icon="visibility" label="詳細" @click="openLiveDetail(props.row.id)" />
              <q-btn
                flat
                dense
                size="sm"
                color="teal-8"
                icon="photo_library"
                label="照片"
                :to="{ path: '/photos', query: { contractorId: props.row.id } }"
              />
            </q-td>
          </template>
        </q-table>
      </div>

      <!-- Live Contractor Detail Dialog -->
      <q-dialog v-model="liveDetailOpen">
        <q-card style="width: 780px; max-width: 95vw">
          <q-card-section class="row items-center justify-between bg-grey-1 q-py-sm">
            <div>
              <div class="text-subtitle1 text-weight-bold">{{ liveDetail?.companyName || '承攬商詳細資料' }}</div>
              <div v-if="liveDetail" class="text-caption text-grey-7">
                {{ liveDetail.code }} · {{ liveDetail.engineeringCategory }} · {{ liveDetail.primaryZoneName }}
              </div>
            </div>
            <q-btn flat round dense icon="close" v-close-popup />
          </q-card-section>
          <q-separator />
          <q-card-section v-if="liveDetailLoading" class="text-center q-pa-lg">
            <q-spinner color="primary" size="32px" />
          </q-card-section>
          <q-card-section v-else-if="liveDetail" class="q-gutter-md" style="max-height: 72vh; overflow-y: auto">
            <div class="row q-col-gutter-sm text-body2">
              <div class="col-12 col-sm-6"><b>聯絡窗口：</b>{{ liveDetail.contactPerson }}（{{ liveDetail.contactOfficeExt }}）</div>
              <div class="col-12 col-sm-6"><b>職安業務主管：</b>{{ liveDetail.safetyOfficerName }}</div>
              <div class="col-12 col-sm-6"><b>合約期間：</b>{{ liveDetail.contractPeriod }}</div>
              <div class="col-12 col-sm-6"><b>今日進場／目前在場：</b>{{ liveDetail.todayAttendanceCount }} 人 ／ {{ liveDetail.currentlyOnSiteCount }} 人</div>
              <div class="col-12"><b>承攬工程：</b>{{ liveDetail.scopeOfWork }}</div>
            </div>
            <q-separator />
            <div>
              <div class="text-subtitle2 text-weight-bold q-mb-xs">教育訓練及證照摘要（{{ liveDetail.qualificationSummary.ruleVersion }}）</div>
              <div class="row q-gutter-sm">
                <q-badge color="positive" :label="`符合示範條件 ${liveDetail.qualificationSummary.meetsDemoCriteria}`" />
                <q-badge color="warning" :label="`待確認／資料不足 ${liveDetail.qualificationSummary.pendingOrInsufficient}`" />
                <q-badge color="negative" :label="`證照過期 ${liveDetail.qualificationSummary.certExpired}`" />
                <q-badge color="red-10" :label="`停止進場 ${liveDetail.qualificationSummary.entryBanned}`" />
              </div>
            </div>
            <div>
              <div class="text-subtitle2 text-weight-bold q-mb-xs">所屬人員及進場狀態（共 {{ liveDetail.workers.length }} 人）</div>
              <q-list dense bordered separator class="rounded-borders">
                <q-item v-for="w in liveDetail.workers.slice(0, 12)" :key="w.id">
                  <q-item-section>
                    <q-item-label class="text-weight-medium">{{ w.name }} <span class="text-caption text-grey-6 ss-mono">{{ w.workerCode }}</span></q-item-label>
                    <q-item-label caption>{{ w.trade }} · {{ w.assignedZoneName }}</q-item-label>
                  </q-item-section>
                  <q-item-section side>
                    <div class="row items-center q-gutter-xs">
                      <q-badge
                        :color="w.attendanceStatus === 'ON_SITE' ? (w.isCrossMidnightOnSite ? 'deep-orange' : 'positive') : 'grey-6'"
                        :label="w.attendanceStatus === 'ON_SITE' ? (w.isCrossMidnightOnSite ? '跨夜在場' : '在場中') : w.attendanceStatus === 'CHECKED_OUT' ? '已離場' : '未進場'"
                      />
                      <q-badge
                        :color="QUALIFICATION_STATUS_META[w.qualification.status].color"
                        :label="w.qualification.label"
                      />
                    </div>
                  </q-item-section>
                </q-item>
              </q-list>
            </div>
          </q-card-section>
        </q-card>
      </q-dialog>
    </template>

    <!-- Original Sandbox Management Mode -->
    <template v-else>

    <!-- Search & Filter Bar -->
    <div class="ss-card q-pa-md q-mb-md">
      <div class="row q-col-gutter-sm items-center">
        <div class="col-12 col-sm-5 col-md-4">
          <q-input
            v-model="searchText"
            outlined
            dense
            clearable
            placeholder="搜尋公司名稱、編號、統編或負責人..."
          >
            <template #prepend><q-icon name="search" /></template>
          </q-input>
        </div>
        <div class="col-6 col-sm-4 col-md-3">
          <q-select
            v-model="zoneFilter"
            :options="zoneFilterOptions"
            emit-value
            map-options
            outlined
            dense
            label="施工工區"
          />
        </div>
        <div class="col-6 col-sm-3 col-md-2">
          <q-select
            v-model="statusFilter"
            :options="statusFilterOptions"
            emit-value
            map-options
            outlined
            dense
            label="管理狀態"
          />
        </div>
        <q-space />
        <div class="col-auto text-caption text-grey-7">
          共 {{ filteredContractors.length }} 家承攬商
        </div>
      </div>
    </div>

    <!-- List View -->
    <div v-if="viewMode === 'list'" class="ss-card">
      <q-table
        flat
        class="ss-table-clean"
        :rows="filteredContractors"
        :columns="columns"
        row-key="id"
        :pagination="{ rowsPerPage: 10 }"
      >
        <template #body-cell-companyName="props">
          <q-td :props="props">
            <div class="text-weight-bold text-primary cursor-pointer" @click="openDetail(props.row)">
              {{ props.row.companyName }}
            </div>
            <div class="text-caption text-grey-6 ss-mono">
              {{ props.row.code }} · 統編 {{ props.row.taxId }}
            </div>
          </q-td>
        </template>

        <template #body-cell-tier="props">
          <q-td :props="props">
            <div>{{ CONTRACTOR_TIER_LABELS[props.row.tier as ContractorTier] }}</div>
            <div v-if="props.row.parentContractorId" class="text-caption text-grey-6">
              上層：{{ store.getContractorName(props.row.parentContractorId) }}
            </div>
          </q-td>
        </template>

        <template #body-cell-zones="props">
          <q-td :props="props">
            <div class="row q-gutter-xs">
              <q-badge
                v-for="zid in props.row.zoneIds"
                :key="zid"
                outline
                color="primary"
                :label="store.getZoneCode(zid)"
              />
            </div>
          </q-td>
        </template>

        <template #body-cell-headcount="props">
          <q-td :props="props" class="text-center">
            <span class="text-weight-bold text-primary">{{ getOnSiteCount(props.row.id) }}</span>
            <span class="text-grey-6"> / {{ getTotalWorkersCount(props.row.id) }} 人</span>
          </q-td>
        </template>

        <template #body-cell-defects="props">
          <q-td :props="props" class="text-center">
            <q-badge color="amber-8" :label="`待改善 ${getOpenDefectsCount(props.row.id)}`" class="q-mr-xs" />
            <q-badge
              v-if="getOverdueDefectsCount(props.row.id) > 0"
              color="negative"
              :label="`逾期 ${getOverdueDefectsCount(props.row.id)}`"
            />
          </q-td>
        </template>

        <template #body-cell-hazard="props">
          <q-td :props="props">
            <q-badge
              :color="props.row.hazardNotificationStatus === 'COMPLETED' ? 'positive' : 'warning'"
              :label="props.row.hazardNotificationStatus === 'COMPLETED' ? '已完成' : '待補簽'"
            />
          </q-td>
        </template>

        <template #body-cell-status="props">
          <q-td :props="props">
            <StatusBadge
              :label="CONTRACTOR_STATUS_META[props.row.status as ContractorStatus].label"
              :bg-hex="CONTRACTOR_STATUS_META[props.row.status as ContractorStatus].bgHex"
              :text-hex="CONTRACTOR_STATUS_META[props.row.status as ContractorStatus].textHex"
            />
          </q-td>
        </template>

        <template #body-cell-actions="props">
          <q-td :props="props" class="text-right">
            <q-btn flat dense size="sm" color="primary" icon="visibility" label="詳細" @click="openDetail(props.row)" />
            <q-btn
              v-if="auth.canManageContractors"
              flat
              dense
              size="sm"
              color="grey-8"
              icon="edit"
              label="編輯"
              @click="openEditDialog(props.row)"
            />
          </q-td>
        </template>
      </q-table>
    </div>

    <!-- Hierarchy Tree View -->
    <div v-else class="ss-card q-pa-lg">
      <div class="ss-section-title q-mb-md">承攬與再承攬層級關係樹狀圖</div>
      <q-tree
        v-if="hierarchyNodes.length > 0"
        :nodes="hierarchyNodes"
        node-key="id"
        default-expand-all
      >
        <template #default-header="prop">
          <div
            class="row items-center q-gutter-sm q-py-xs cursor-pointer"
            @click="openDetail(prop.node.raw)"
          >
            <q-icon name="apartment" color="primary" size="18px" />
            <span class="text-weight-bold text-grey-9">{{ prop.node.raw.companyName }}</span>
            <q-badge outline color="blue-grey-7" :label="CONTRACTOR_TIER_LABELS[prop.node.raw.tier as ContractorTier]" />
            <span class="text-caption text-grey-7">
              在場 {{ getOnSiteCount(prop.node.raw.id) }} / {{ getTotalWorkersCount(prop.node.raw.id) }} 人
            </span>
            <q-badge
              v-if="getOverdueDefectsCount(prop.node.raw.id) > 0"
              color="negative"
              :label="`逾期缺失 ${getOverdueDefectsCount(prop.node.raw.id)}`"
            />
          </div>
        </template>
      </q-tree>
      <EmptyState v-else title="無符合條件的承攬商資料" />
    </div>

    <!-- Create / Edit Contractor Dialog -->
    <q-dialog v-model="formOpen" persistent>
      <q-card style="width: 680px; max-width: 95vw">
        <q-card-section class="row items-center justify-between bg-grey-1 q-py-sm">
          <div class="text-subtitle1 text-weight-bold">
            {{ editingId ? '編輯承攬商資料' : '新增承攬商' }}
          </div>
          <q-btn flat round dense icon="close" v-close-popup />
        </q-card-section>
        <q-separator />

        <q-form @submit.prevent="submitForm">
          <q-card-section class="row q-col-gutter-md">
            <div class="col-12 col-sm-8">
              <q-input
                v-model="form.companyName"
                outlined
                dense
                label="公司名稱 *"
                :rules="[(v) => !!v?.trim() || '請輸入公司名稱']"
              />
            </div>
            <div class="col-12 col-sm-4">
              <q-input
                v-model="form.taxId"
                outlined
                dense
                label="統一編號 *"
                :rules="[(v) => !!v?.trim() || '請輸入統編']"
              />
            </div>
            <div class="col-12 col-sm-6">
              <q-select
                v-model="form.tier"
                :options="tierOptions"
                emit-value
                map-options
                outlined
                dense
                label="承攬層級"
              />
            </div>
            <div class="col-12 col-sm-6">
              <q-select
                v-model="form.parentContractorId"
                :options="parentContractorOptions"
                emit-value
                map-options
                outlined
                dense
                clearable
                label="上層承攬商（再承攬商選填）"
              />
            </div>
            <div class="col-12 col-sm-4">
              <q-input
                v-model="form.representative"
                outlined
                dense
                label="負責人 *"
                :rules="[(v) => !!v?.trim() || '必填']"
              />
            </div>
            <div class="col-12 col-sm-4">
              <q-input
                v-model="form.safetyContact"
                outlined
                dense
                label="工安聯絡人 *"
                :rules="[(v) => !!v?.trim() || '必填']"
              />
            </div>
            <div class="col-12 col-sm-4">
              <q-input v-model="form.phone" outlined dense label="聯絡電話 *" :rules="[(v) => !!v?.trim() || '必填']" />
            </div>
            <div class="col-12 col-sm-6">
              <q-input v-model="form.email" outlined dense label="電子郵件" />
            </div>
            <div class="col-12 col-sm-6">
              <q-select
                v-model="form.zoneIds"
                :options="store.zones.map((z) => ({ label: z.name, value: z.id }))"
                emit-value
                map-options
                multiple
                use-chips
                outlined
                dense
                label="施工工區 *"
              />
            </div>
            <div class="col-12 col-sm-6">
              <q-input v-model="form.contractStartDate" type="date" outlined dense label="合約起日" />
            </div>
            <div class="col-12 col-sm-6">
              <q-input v-model="form.contractEndDate" type="date" outlined dense label="合約訖日" />
            </div>
            <div class="col-12 col-sm-6">
              <q-select
                v-model="form.hazardNotificationStatus"
                :options="[
                  { label: '已完成危害告知', value: 'COMPLETED' },
                  { label: '待補簽危害告知', value: 'PENDING' },
                  { label: '已逾期需重告知', value: 'EXPIRED' },
                ]"
                emit-value
                map-options
                outlined
                dense
                label="危害告知狀態"
              />
            </div>
            <div class="col-12 col-sm-6">
              <q-select
                v-model="form.status"
                :options="[
                  { label: '正常進場', value: 'ACTIVE' },
                  { label: '加強督導', value: 'WARNING' },
                  { label: '停工改善', value: 'SUSPENDED' },
                  { label: '已完工退場', value: 'COMPLETED' },
                ]"
                emit-value
                map-options
                outlined
                dense
                label="管理狀態"
              />
            </div>
            <div class="col-12">
              <q-input v-model="form.workScope" outlined dense type="textarea" rows="2" label="承攬工程項目" />
            </div>
          </q-card-section>

          <q-separator />
          <q-card-actions align="right" class="q-pa-md">
            <q-btn flat label="取消" v-close-popup />
            <q-btn unelevated color="primary" type="submit" :loading="saving" label="儲存承攬商資料" />
          </q-card-actions>
        </q-form>
      </q-card>
    </q-dialog>

    <!-- 6-Tab Contractor Detail Dialog -->
    <ContractorDetailDialog v-model="detailOpen" :contractor="selectedContractor" />
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useQuasar, type QTableColumn } from 'quasar';
import type { Contractor, ContractorStatus, ContractorTier } from '@/types';
import { useAuthStore } from '@/stores/authStore';
import { usePlatformStore } from '@/stores/platformStore';
import { CONTRACTOR_STATUS_META, CONTRACTOR_TIER_LABELS } from '@/constants/safety';
import { isDefectOverdue } from '@/utils/defectStateMachine';
import { offsetDateOnly } from '@/utils/date';
import {
  contractorWorkerApiService,
  QUALIFICATION_STATUS_META,
  type LiveContractorDetail,
  type LiveContractorItem,
  type LiveZoneOption,
} from '@/services/contractorWorkerApiService';
import PageHeader from '@/components/common/PageHeader.vue';
import StatusBadge from '@/components/common/StatusBadge.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import ContractorDetailDialog from './ContractorDetailDialog.vue';

const $q = useQuasar();
const auth = useAuthStore();
const store = usePlatformStore();

const dataSourceMode = ref<'live' | 'sandbox'>('live');
const liveLoading = ref(false);
const liveError = ref('');
const liveDateTaipei = ref('');
const liveSearchText = ref('');
const liveZoneFilter = ref('ALL');
const liveZones = ref<LiveZoneOption[]>([]);
const liveContractors = ref<LiveContractorItem[]>([]);
const liveDetailOpen = ref(false);
const liveDetailLoading = ref(false);
const liveDetail = ref<LiveContractorDetail | null>(null);

const liveZoneOptions = computed(() => [
  { label: '全部工區', value: 'ALL' },
  ...liveZones.value.map((z) => ({ label: z.name, value: z.id })),
]);

const liveColumns: QTableColumn[] = [
  { name: 'companyName', label: '承攬商名稱 / 工程類別', field: 'companyName', align: 'left', sortable: true },
  { name: 'zone', label: '主要工區', field: 'primaryZoneName', align: 'left' },
  { name: 'contact', label: '聯絡窗口 / 職安主管', field: (r: LiveContractorItem) => `${r.contactPerson} / ${r.safetyOfficerName}`, align: 'left' },
  { name: 'attendance', label: '在場 / 今日進場', field: 'currentlyOnSiteCount', align: 'center' },
  { name: 'defects', label: '待改善缺失', field: 'pendingDefectCount', align: 'center' },
  { name: 'safetyStatus', label: '安全管理狀態', field: 'safetyStatus', align: 'left' },
  { name: 'actions', label: '操作', field: 'id', align: 'right' },
];

async function loadLiveContractors() {
  liveLoading.value = true;
  liveError.value = '';
  try {
    const res = await contractorWorkerApiService.listContractors({
      page: 1,
      pageSize: 50,
      zoneId: liveZoneFilter.value,
      q: liveSearchText.value,
    });
    liveContractors.value = res.contractors;
    liveZones.value = res.zones;
    liveDateTaipei.value = res.dateTaipei;
  } catch (err) {
    liveError.value = err instanceof Error ? err.message : '載入雲端承攬商資料失敗';
  } finally {
    liveLoading.value = false;
  }
}

async function openLiveDetail(id: string) {
  liveDetailOpen.value = true;
  liveDetailLoading.value = true;
  liveDetail.value = null;
  try {
    const res = await contractorWorkerApiService.getContractorDetail(id);
    liveDetail.value = res.contractor;
  } catch (err) {
    $q.notify({ type: 'negative', message: err instanceof Error ? err.message : '無法讀取承攬商詳情' });
  } finally {
    liveDetailLoading.value = false;
  }
}

onMounted(() => {
  void loadLiveContractors();
});

const viewMode = ref<'list' | 'tree'>('list');
const searchText = ref('');
const zoneFilter = ref('ALL');
const statusFilter = ref('ALL');

const detailOpen = ref(false);
const selectedContractor = ref<Contractor | null>(null);

const formOpen = ref(false);
const editingId = ref<string | null>(null);
const saving = ref(false);

const form = reactive({
  code: '',
  companyName: '',
  taxId: '',
  tier: 'PRIMARY' as ContractorTier,
  parentContractorId: null as string | null,
  representative: '',
  safetyContact: '',
  phone: '',
  email: '',
  workScope: '',
  zoneIds: ['ZONE-A'] as string[],
  contractStartDate: offsetDateOnly(0),
  contractEndDate: offsetDateOnly(180),
  hazardNotificationStatus: 'COMPLETED' as Contractor['hazardNotificationStatus'],
  status: 'ACTIVE' as ContractorStatus,
});

const columns: QTableColumn[] = [
  { name: 'companyName', label: '公司名稱 / 編號', field: 'companyName', align: 'left', sortable: true },
  { name: 'tier', label: '承攬層級', field: 'tier', align: 'left' },
  { name: 'contact', label: '負責人 / 工安聯絡人', field: (row: Contractor) => `${row.representative} / ${row.safetyContact}`, align: 'left' },
  { name: 'zones', label: '施工工區', field: 'zoneIds', align: 'left' },
  { name: 'headcount', label: '今日在場 / 總人數', field: 'id', align: 'center' },
  { name: 'defects', label: '待改善 / 逾期缺失', field: 'id', align: 'center' },
  { name: 'hazard', label: '危害告知', field: 'hazardNotificationStatus', align: 'left' },
  { name: 'status', label: '狀態', field: 'status', align: 'left' },
  { name: 'actions', label: '操作', field: 'id', align: 'right' },
];

const zoneFilterOptions = computed(() => [
  { label: '全部工區', value: 'ALL' },
  ...store.zones.map((z) => ({ label: z.name, value: z.id })),
]);

const statusFilterOptions = [
  { label: '全部狀態', value: 'ALL' },
  { label: '正常進場', value: 'ACTIVE' },
  { label: '加強督導', value: 'WARNING' },
  { label: '停工改善', value: 'SUSPENDED' },
  { label: '已完工退場', value: 'COMPLETED' },
];

const tierOptions = (Object.keys(CONTRACTOR_TIER_LABELS) as ContractorTier[]).map((t) => ({
  label: CONTRACTOR_TIER_LABELS[t],
  value: t,
}));

const parentContractorOptions = computed(() =>
  store.contractors
    .filter((c) => c.id !== editingId.value)
    .map((c) => ({ label: `${c.companyName} (${c.code})`, value: c.id }))
);

const filteredContractors = computed(() => {
  const kw = searchText.value.trim().toLowerCase();
  return store.scopedContractors.filter((c) => {
    if (zoneFilter.value !== 'ALL' && !c.zoneIds.includes(zoneFilter.value)) return false;
    if (statusFilter.value !== 'ALL' && c.status !== statusFilter.value) return false;
    if (!kw) return true;
    return (
      c.companyName.toLowerCase().includes(kw) ||
      c.code.toLowerCase().includes(kw) ||
      c.taxId.includes(kw) ||
      c.representative.toLowerCase().includes(kw)
    );
  });
});

interface TreeNode {
  id: string;
  label: string;
  raw: Contractor;
  children: TreeNode[];
}

const hierarchyNodes = computed<TreeNode[]>(() => {
  const map = new Map<string, TreeNode>();
  filteredContractors.value.forEach((c) => {
    map.set(c.id, { id: c.id, label: c.companyName, raw: c, children: [] });
  });
  const roots: TreeNode[] = [];
  map.forEach((node) => {
    const pid = node.raw.parentContractorId;
    if (pid && map.has(pid)) {
      map.get(pid)!.children.push(node);
    } else {
      roots.push(node);
    }
  });
  return roots;
});

function getTotalWorkersCount(contractorId: string): number {
  return store.workers.filter((w) => w.contractorId === contractorId).length;
}
function getOnSiteCount(contractorId: string): number {
  return store.workers.filter((w) => w.contractorId === contractorId && w.isOnSite).length;
}
function getOpenDefectsCount(contractorId: string): number {
  return store.defects.filter((d) => d.contractorId === contractorId && d.status !== 'CLOSED').length;
}
function getOverdueDefectsCount(contractorId: string): number {
  return store.defects.filter((d) => d.contractorId === contractorId && isDefectOverdue(d)).length;
}

function openDetail(contractor: Contractor) {
  selectedContractor.value = contractor;
  detailOpen.value = true;
}

function openCreateDialog() {
  editingId.value = null;
  Object.assign(form, {
    code: '',
    companyName: '',
    taxId: '',
    tier: 'PRIMARY',
    parentContractorId: null,
    representative: '',
    safetyContact: '',
    phone: '',
    email: '',
    workScope: '',
    zoneIds: ['ZONE-A'],
    contractStartDate: offsetDateOnly(0),
    contractEndDate: offsetDateOnly(180),
    hazardNotificationStatus: 'COMPLETED',
    status: 'ACTIVE',
  });
  formOpen.value = true;
}

function openEditDialog(c: Contractor) {
  editingId.value = c.id;
  Object.assign(form, {
    code: c.code,
    companyName: c.companyName,
    taxId: c.taxId,
    tier: c.tier,
    parentContractorId: c.parentContractorId,
    representative: c.representative,
    safetyContact: c.safetyContact,
    phone: c.phone,
    email: c.email,
    workScope: c.workScope,
    zoneIds: [...c.zoneIds],
    contractStartDate: c.contractStartDate,
    contractEndDate: c.contractEndDate,
    hazardNotificationStatus: c.hazardNotificationStatus,
    status: c.status,
  });
  formOpen.value = true;
}

async function submitForm() {
  saving.value = true;
  try {
    const payload = {
      siteId: auth.activeSiteId,
      code: form.code,
      companyName: form.companyName,
      taxId: form.taxId,
      tier: form.tier,
      parentContractorId: form.parentContractorId || null,
      representative: form.representative,
      safetyContact: form.safetyContact,
      phone: form.phone,
      email: form.email,
      workScope: form.workScope,
      zoneIds: form.zoneIds,
      contractStartDate: form.contractStartDate,
      contractEndDate: form.contractEndDate,
      hazardNotificationStatus: form.hazardNotificationStatus,
      status: form.status,
    };
    if (editingId.value) {
      await store.updateContractor(editingId.value, payload);
      $q.notify({ type: 'positive', message: '已更新承攬商資料' });
    } else {
      await store.createContractor(payload);
      $q.notify({ type: 'positive', message: '已新增承攬商資料' });
    }
    formOpen.value = false;
  } catch (err) {
    $q.notify({ type: 'negative', message: err instanceof Error ? err.message : '儲存失敗' });
  } finally {
    saving.value = false;
  }
}
</script>

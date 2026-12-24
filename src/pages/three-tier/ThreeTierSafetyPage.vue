<template>
  <div class="ss-page">
    <PageHeader
      title="三級安全管理與監工比配置 (Three-Tier Safety Management)"
      subtitle="管理第一級（主承攬商）、第二級（安全管理中心）與第三級（業主及外部專家）安全人力配置，依可設定規則即時試算缺口"
      badge="Demo 簡化試算規則"
    >
      <template #actions>
        <q-select
          v-model="shiftFilter"
          :options="shiftOptions"
          emit-value
          map-options
          outlined
          dense
          bg-color="white"
          style="min-width: 140px"
        />
        <q-btn
          v-if="auth.canAssignSafetyStaff"
          unelevated
          color="primary"
          icon="person_add"
          label="新增值勤管理人員"
          @click="openAddStaffDialog"
        />
      </template>
    </PageHeader>

    <!-- 3 Tier Overview Cards -->
    <div class="row q-col-gutter-md q-mb-md">
      <div v-for="summary in staffing.tiers" :key="summary.tier" class="col-12 col-lg-4">
        <div
          class="ss-card q-pa-md full-height column justify-between"
          :style="summary.staffShortage > 0 ? 'border-color: #FCA5A5; background: #FFFBFB' : ''"
        >
          <div>
            <div class="row items-center justify-between q-mb-xs">
              <div class="text-subtitle1 text-weight-bold text-grey-9">
                {{ SAFETY_MANAGEMENT_TIERS[summary.tier].title }}
              </div>
              <q-badge
                :color="summary.staffShortage > 0 ? 'negative' : 'positive'"
                :label="summary.staffShortage > 0 ? `人力缺口 ${summary.staffShortage} 人` : '人力充足'"
              />
            </div>
            <div class="text-caption text-grey-7 q-mb-md">
              {{ SAFETY_MANAGEMENT_TIERS[summary.tier].roleTitle }}
            </div>

            <div class="row q-col-gutter-sm q-mb-md">
              <div class="col-4">
                <div class="q-pa-sm rounded-borders bg-grey-1 text-center">
                  <div class="text-caption text-grey-6">目前在班</div>
                  <div class="text-h6 text-weight-bold text-primary">{{ summary.actualStaff }}</div>
                </div>
              </div>
              <div class="col-4">
                <div class="q-pa-sm rounded-borders bg-grey-1 text-center">
                  <div class="text-caption text-grey-6">試算所需</div>
                  <div class="text-h6 text-weight-bold text-grey-9">{{ summary.requiredStaff }}</div>
                </div>
              </div>
              <div class="col-4">
                <div class="q-pa-sm rounded-borders bg-grey-1 text-center">
                  <div class="text-caption text-grey-6">人力缺口</div>
                  <div
                    class="text-h6 text-weight-bold"
                    :class="summary.staffShortage > 0 ? 'text-negative' : 'text-positive'"
                  >
                    {{ summary.staffShortage }}
                  </div>
                </div>
              </div>
            </div>

            <div class="text-caption text-grey-8 q-mb-xs">
              <b>規則比例：</b>1 : {{ summary.workersPerManager }}（在場 {{ summary.workerCount }} 人 · 版本 {{ summary.ruleVersion }}）
            </div>
            <div class="text-caption text-grey-6">
              <b>核心職責：</b>{{ SAFETY_MANAGEMENT_TIERS[summary.tier].responsibilities.slice(0, 3).join('、') }}
            </div>
          </div>

          <div v-if="auth.canManageStaffingRules" class="row justify-end q-mt-md">
            <q-btn
              flat
              dense
              size="sm"
              color="primary"
              icon="tune"
              label="調整監工比規則"
              @click="openEditRule(summary.tier, summary.workersPerManager)"
            />
          </div>
        </div>
      </div>
    </div>

    <!-- Formula Disclosure & Zone Breakdown -->
    <div class="ss-card q-pa-md q-mb-md">
      <div class="row items-center justify-between q-mb-sm">
        <div class="ss-section-title">各工區監工人力試算明細</div>
        <span class="text-caption text-grey-6">
          公式：<code>requiredStaff = ceil(在場人數 / workersPerManager)</code>（Demo 簡化試算，依唯一人員 ID 去重計數）
        </span>
      </div>
      <q-table
        flat
        dense
        class="ss-table-clean"
        :rows="staffing.zoneBreakdown"
        :columns="zoneColumns"
        row-key="zoneId"
        hide-pagination
      >
        <template #body-cell-tier1="props">
          <q-td :props="props" class="text-center">
            <span class="ss-mono">{{ props.row.tier1Actual }} / {{ props.row.tier1Required }}</span>
            <q-badge v-if="props.row.tier1Shortage > 0" color="negative" :label="`缺 ${props.row.tier1Shortage}`" class="q-ml-xs" />
          </q-td>
        </template>
        <template #body-cell-tier2="props">
          <q-td :props="props" class="text-center">
            <span class="ss-mono">{{ props.row.tier2Actual }} / {{ props.row.tier2Required }}</span>
            <q-badge v-if="props.row.tier2Shortage > 0" color="negative" :label="`缺 ${props.row.tier2Shortage}`" class="q-ml-xs" />
          </q-td>
        </template>
      </q-table>
    </div>

    <!-- Assigned Safety Managers Table -->
    <div class="ss-card q-pa-md">
      <div class="row items-center justify-between q-mb-sm">
        <div>
          <div class="ss-section-title">三級當班安全管理人員配置名冊</div>
          <div class="text-caption text-grey-6">
            系統僅採計以下明確指派且「值勤中」之管理人員，並依 personId 去重，不會將具證照之一般施工人員自動計入。
          </div>
        </div>
      </div>

      <q-table
        flat
        class="ss-table-clean"
        :rows="visibleAssignments"
        :columns="staffColumns"
        row-key="id"
        :pagination="{ rowsPerPage: 10 }"
      >
        <template #body-cell-tier="props">
          <q-td :props="props">
            <q-badge
              :color="props.row.tier === 'TIER_1' ? 'amber-9' : props.row.tier === 'TIER_2' ? 'teal-8' : 'blue-grey-8'"
              :label="props.row.tier === 'TIER_1' ? '第一級' : props.row.tier === 'TIER_2' ? '第二級' : '第三級'"
            />
          </q-td>
        </template>
        <template #body-cell-zone="props">
          <q-td :props="props">
            {{ props.row.zoneId === 'ALL' ? '全工地' : store.getZoneName(props.row.zoneId) }}
          </q-td>
        </template>
        <template #body-cell-duty="props">
          <q-td :props="props">
            <q-badge
              :color="props.row.isOnDuty ? 'positive' : 'grey-6'"
              :label="props.row.isOnDuty ? '當班值勤中' : '離班'"
            />
          </q-td>
        </template>
        <template #body-cell-actions="props">
          <q-td :props="props" class="text-right">
            <q-btn
              v-if="auth.canAssignSafetyStaff && (!auth.isContractor || props.row.tier === 'TIER_1')"
              flat
              dense
              size="sm"
              :color="props.row.isOnDuty ? 'amber-9' : 'positive'"
              :label="props.row.isOnDuty ? '設為離班' : '改為值勤'"
              @click="toggleDuty(props.row)"
            />
          </q-td>
        </template>
      </q-table>
    </div>

    <!-- Add Safety Manager Dialog -->
    <q-dialog v-model="addStaffOpen" persistent>
      <q-card style="width: 520px; max-width: 94vw">
        <q-card-section class="text-subtitle1 text-weight-bold bg-grey-1 q-py-sm">
          新增三級值勤安全管理人員
        </q-card-section>
        <q-separator />
        <q-form @submit.prevent="submitAddStaff">
          <q-card-section class="q-gutter-sm">
            <q-select
              v-model="staffForm.tier"
              :options="tierOptions"
              emit-value
              map-options
              outlined
              dense
              :disable="auth.isContractor"
              label="安全管理層級 *"
            />
            <q-input
              v-model="staffForm.personName"
              outlined
              dense
              label="管理人員姓名 *"
              :rules="[(v) => !!v?.trim() || '必填']"
            />
            <q-input v-model="staffForm.title" outlined dense label="職務名稱" />
            <q-select
              v-if="staffForm.tier === 'TIER_1'"
              v-model="staffForm.contractorId"
              :options="store.scopedContractors.map((c) => ({ label: c.companyName, value: c.id }))"
              emit-value
              map-options
              outlined
              dense
              label="所屬承攬商"
            />
            <q-select
              v-model="staffForm.zoneId"
              :options="[{ label: '全工地', value: 'ALL' }, ...store.zones.map((z) => ({ label: z.name, value: z.id }))]"
              emit-value
              map-options
              outlined
              dense
              label="負責工區 *"
            />
            <q-select
              v-model="staffForm.shift"
              :options="[
                { label: '日班 (DAY)', value: 'DAY' },
                { label: '中班 (SWING)', value: 'SWING' },
                { label: '夜班 (NIGHT)', value: 'NIGHT' },
              ]"
              emit-value
              map-options
              outlined
              dense
              label="班別 *"
            />
          </q-card-section>
          <q-card-actions align="right" class="q-pa-md">
            <q-btn flat label="取消" v-close-popup />
            <q-btn unelevated color="primary" type="submit" label="確認新增配置" />
          </q-card-actions>
        </q-form>
      </q-card>
    </q-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { useQuasar, type QTableColumn } from 'quasar';
import type { SafetyManagementTierLevel, SafetyStaffAssignment, WorkShift } from '@/types';
import { useAuthStore } from '@/stores/authStore';
import { usePlatformStore } from '@/stores/platformStore';
import { SAFETY_MANAGEMENT_TIERS } from '@/constants/safety';
import { evaluateThreeTierStaffing } from '@/services/threeTierSafetyService';
import PageHeader from '@/components/common/PageHeader.vue';

const $q = useQuasar();
const auth = useAuthStore();
const store = usePlatformStore();

const shiftFilter = ref<WorkShift | 'ALL'>('ALL');
const shiftOptions = [
  { label: '全部班別', value: 'ALL' },
  { label: '日班 (DAY)', value: 'DAY' },
  { label: '中班 (SWING)', value: 'SWING' },
  { label: '夜班 (NIGHT)', value: 'NIGHT' },
];

const staffing = computed(() => {
  if (!store.snapshotRef) return { tiers: [], zoneBreakdown: [], totalShortage: 0 };
  return evaluateThreeTierStaffing(store.snapshotRef, {
    zoneId: auth.activeZoneId,
    shift: shiftFilter.value,
    contractorId: auth.isContractor ? auth.activeContractorId : undefined,
  });
});

const visibleAssignments = computed(() => {
  return store.safetyStaffAssignments.filter((a) => {
    if (shiftFilter.value !== 'ALL' && a.shift !== shiftFilter.value) return false;
    if (auth.activeZoneId !== 'ALL' && a.zoneId !== 'ALL' && a.zoneId !== auth.activeZoneId) return false;
    if (auth.isContractor && a.tier === 'TIER_1' && a.contractorId !== auth.activeContractorId) return false;
    return true;
  });
});

const zoneColumns: QTableColumn[] = [
  { name: 'zoneName', label: '施工工區', field: 'zoneName', align: 'left' },
  { name: 'workerCount', label: '目前在場人數', field: 'workerCount', align: 'center' },
  { name: 'tier1', label: '第一級在班 / 試算所需', field: 'tier1Actual', align: 'center' },
  { name: 'tier2', label: '第二級在班 / 試算所需', field: 'tier2Actual', align: 'center' },
];

const staffColumns: QTableColumn[] = [
  { name: 'tier', label: '管理層級', field: 'tier', align: 'left' },
  { name: 'personName', label: '管理人員姓名', field: 'personName', align: 'left' },
  { name: 'title', label: '職稱', field: 'title', align: 'left' },
  { name: 'organization', label: '所屬單位', field: 'organization', align: 'left' },
  { name: 'zone', label: '負責工區', field: 'zoneId', align: 'left' },
  { name: 'shift', label: '班別', field: 'shift', align: 'center' },
  { name: 'duty', label: '值勤狀態', field: 'isOnDuty', align: 'left' },
  { name: 'actions', label: '操作', field: 'id', align: 'right' },
];

const tierOptions = [
  { label: '第一級：主承攬商監工／工安', value: 'TIER_1' },
  { label: '第二級：安全管理中心／委員會', value: 'TIER_2' },
  { label: '第三級：業主及外部專家', value: 'TIER_3' },
];

const addStaffOpen = ref(false);
const staffForm = reactive({
  tier: 'TIER_1' as SafetyManagementTierLevel,
  personName: '',
  title: '主承攬商現場工安監工',
  contractorId: 'CTR-001' as string | null,
  zoneId: 'ZONE-A',
  shift: 'DAY' as WorkShift,
});

function openAddStaffDialog() {
  staffForm.tier = auth.isContractor ? 'TIER_1' : 'TIER_1';
  staffForm.personName = '';
  staffForm.contractorId = auth.isContractor ? auth.activeContractorId : store.contractors[0]?.id ?? null;
  staffForm.zoneId = auth.activeZoneId !== 'ALL' ? auth.activeZoneId : 'ZONE-A';
  addStaffOpen.value = true;
}

async function submitAddStaff() {
  const org =
    staffForm.tier === 'TIER_1' && staffForm.contractorId
      ? store.getContractorName(staffForm.contractorId)
      : staffForm.tier === 'TIER_2'
        ? 'Fab-X1 安全管理中心'
        : '業主建廠專案處';
  try {
    await store.addSafetyStaffAssignment({
      siteId: auth.activeSiteId,
      tier: staffForm.tier,
      personName: staffForm.personName,
      title: staffForm.title,
      organization: org,
      contractorId: staffForm.tier === 'TIER_1' ? staffForm.contractorId : null,
      zoneId: staffForm.zoneId,
      shift: staffForm.shift,
    });
    $q.notify({ type: 'positive', message: '已新增管理人員配置，三級人力試算與戰情中心已同步更新！' });
    addStaffOpen.value = false;
  } catch (err) {
    $q.notify({ type: 'negative', message: err instanceof Error ? err.message : '新增失敗' });
  }
}

async function toggleDuty(assignment: SafetyStaffAssignment) {
  try {
    await store.toggleSafetyStaffDuty(assignment.id, !assignment.isOnDuty);
    $q.notify({ type: 'info', message: `${assignment.personName} 已更新為${!assignment.isOnDuty ? '值勤中' : '離班'}` });
  } catch (err) {
    $q.notify({ type: 'negative', message: err instanceof Error ? err.message : '更新失敗' });
  }
}

function openEditRule(tier: SafetyManagementTierLevel, currentRatio: number) {
  const rule = store.staffingRatioRules.find((r) => r.tier === tier);
  if (!rule) return;
  $q.dialog({
    title: `調整 ${SAFETY_MANAGEMENT_TIERS[tier].title} 監工比`,
    message: '設定每位管理人員對應的施工人數（1 : N，例如輸入 10 代表 1:10）：',
    prompt: { model: String(currentRatio), type: 'number' },
    cancel: { flat: true, label: '取消' },
    ok: { unelevated: true, color: 'primary', label: '套用規則' },
  }).onOk(async (val: string) => {
    try {
      await store.updateStaffingRatioRule(rule.id, {
        workersPerManager: Number(val),
        ruleVersion: 'v2.1',
      });
      $q.notify({ type: 'positive', message: `監工比已調整為 1:${val}，人力缺口已即時重算！` });
    } catch (err) {
      $q.notify({ type: 'negative', message: err instanceof Error ? err.message : '調整失敗' });
    }
  });
}
</script>

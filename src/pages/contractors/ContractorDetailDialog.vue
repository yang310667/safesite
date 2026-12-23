<template>
  <q-dialog :model-value="modelValue" @update:model-value="emit('update:modelValue', $event)">
    <q-card v-if="contractor" style="width: 960px; max-width: 95vw">
      <q-card-section class="row items-center justify-between bg-grey-1 q-py-sm">
        <div>
          <div class="row items-center q-gutter-sm">
            <span class="text-subtitle1 text-weight-bold">{{ contractor.companyName }}</span>
            <StatusBadge
              :label="CONTRACTOR_STATUS_META[contractor.status].label"
              :bg-hex="CONTRACTOR_STATUS_META[contractor.status].bgHex"
              :text-hex="CONTRACTOR_STATUS_META[contractor.status].textHex"
            />
          </div>
          <div class="text-caption text-grey-7 ss-mono">
            {{ contractor.code }} · 統編 {{ contractor.taxId }} · {{ CONTRACTOR_TIER_LABELS[contractor.tier] }}
          </div>
        </div>
        <q-btn flat round dense icon="close" v-close-popup />
      </q-card-section>

      <q-separator />

      <q-tabs v-model="activeTab" dense align="left" active-color="primary" indicator-color="primary" class="q-px-md">
        <q-tab name="basic" label="基本資料" />
        <q-tab name="workers" :label="`所屬人員 (${relatedWorkers.length})`" />
        <q-tab name="permits" :label="`作業許可 (${relatedPermits.length})`" />
        <q-tab name="hazards" :label="`危害告知 (${relatedHazards.length})`" />
        <q-tab name="defects" :label="`缺失改善 (${relatedDefects.length})`" />
        <q-tab name="meetings" :label="`會議紀錄 (${relatedMeetings.length})`" />
      </q-tabs>
      <q-separator />

      <q-tab-panels v-model="activeTab" animated style="min-height: 380px; max-height: 68vh; overflow-y: auto">
        <q-tab-panel name="basic" class="q-pa-md">
          <div class="row q-col-gutter-md">
            <div class="col-12 col-sm-6">
              <div class="text-caption text-grey-6">上層承攬商</div>
              <div class="text-body2 text-weight-medium">
                {{ contractor.parentContractorId ? store.getContractorName(contractor.parentContractorId) : '無（主承攬商）' }}
              </div>
            </div>
            <div class="col-12 col-sm-6">
              <div class="text-caption text-grey-6">合約起訖日期</div>
              <div class="text-body2 ss-mono">{{ contractor.contractStartDate }} ~ {{ contractor.contractEndDate }}</div>
            </div>
            <div class="col-12 col-sm-4">
              <div class="text-caption text-grey-6">公司負責人</div>
              <div class="text-body2">{{ contractor.representative }}</div>
            </div>
            <div class="col-12 col-sm-4">
              <div class="text-caption text-grey-6">工安聯絡人</div>
              <div class="text-body2">{{ contractor.safetyContact }}</div>
            </div>
            <div class="col-12 col-sm-4">
              <div class="text-caption text-grey-6">聯絡電話 / Email</div>
              <div class="text-body2">{{ contractor.phone }} · {{ contractor.email }}</div>
            </div>
            <div class="col-12">
              <div class="text-caption text-grey-6">承攬工程項目</div>
              <div class="text-body2">{{ contractor.workScope }}</div>
            </div>
            <div class="col-12">
              <div class="text-caption text-grey-6 q-mb-xs">核准施工工區</div>
              <div class="row q-gutter-xs">
                <q-chip
                  v-for="zid in contractor.zoneIds"
                  :key="zid"
                  dense
                  outline
                  color="primary"
                  :label="store.getZoneName(zid)"
                />
              </div>
            </div>
          </div>
        </q-tab-panel>

        <q-tab-panel name="workers" class="q-pa-md">
          <q-list separator bordered class="rounded-borders" v-if="relatedWorkers.length">
            <q-item v-for="w in relatedWorkers" :key="w.id" dense>
              <q-item-section>
                <q-item-label class="text-weight-medium">{{ w.name }} <span class="ss-mono text-caption text-grey-6">({{ w.employeeCode }})</span></q-item-label>
                <q-item-label caption>{{ w.trade }} · {{ store.getZoneCode(w.zoneId) }} · {{ w.phone }}</q-item-label>
              </q-item-section>
              <q-item-section side>
                <div class="row items-center q-gutter-xs">
                  <q-badge v-if="w.isOnSite" color="positive" label="在場中" />
                  <StatusBadge
                    :label="WORKER_ENTRY_STATUS_META[w.entryStatus].label"
                    :bg-hex="WORKER_ENTRY_STATUS_META[w.entryStatus].bgHex"
                    :text-hex="WORKER_ENTRY_STATUS_META[w.entryStatus].textHex"
                  />
                </div>
              </q-item-section>
            </q-item>
          </q-list>
          <EmptyState v-else title="尚無登錄施工人員" />
        </q-tab-panel>

        <q-tab-panel name="permits" class="q-pa-md">
          <q-list separator bordered class="rounded-borders" v-if="relatedPermits.length">
            <q-item v-for="p in relatedPermits" :key="p.id">
              <q-item-section>
                <q-item-label class="text-weight-medium">
                  <span class="ss-mono text-primary q-mr-xs">{{ p.permitNo }}</span>{{ p.title }}
                </q-item-label>
                <q-item-label caption>
                  {{ store.getZoneName(p.zoneId) }} · {{ formatDateTime(p.startTime) }} ~ {{ formatDateTime(p.endTime) }}
                </q-item-label>
              </q-item-section>
              <q-item-section side>
                <StatusBadge
                  :label="PERMIT_STATUS_META[p.status].label"
                  :bg-hex="PERMIT_STATUS_META[p.status].bgHex"
                  :text-hex="PERMIT_STATUS_META[p.status].textHex"
                />
              </q-item-section>
            </q-item>
          </q-list>
          <EmptyState v-else title="尚無高風險作業許可紀錄" />
        </q-tab-panel>

        <q-tab-panel name="hazards" class="q-pa-md">
          <q-list separator bordered class="rounded-borders" v-if="relatedHazards.length">
            <q-item v-for="h in relatedHazards" :key="h.id">
              <q-item-section>
                <q-item-label class="text-weight-medium">{{ h.code }} · {{ h.workLocation }}</q-item-label>
                <q-item-label caption>告知日：{{ h.notifiedDate }} · 危害：{{ h.hazards.join('、') }}</q-item-label>
              </q-item-section>
              <q-item-section side>
                <q-badge :color="h.status === 'SIGNED' ? 'positive' : 'warning'" :label="h.status === 'SIGNED' ? '已簽署' : '待簽署'" />
              </q-item-section>
            </q-item>
          </q-list>
          <EmptyState v-else title="尚無危害告知紀錄" />
        </q-tab-panel>

        <q-tab-panel name="defects" class="q-pa-md">
          <q-list separator bordered class="rounded-borders" v-if="relatedDefects.length">
            <q-item v-for="d in relatedDefects" :key="d.id">
              <q-item-section>
                <div class="row items-center q-gutter-xs">
                  <span class="ss-mono text-caption text-weight-bold">{{ d.defectNo }}</span>
                  <RiskBadge :level="d.riskLevel" />
                  <q-badge v-if="isDefectOverdue(d)" color="negative" label="已逾期" />
                </div>
                <q-item-label class="text-body2 q-mt-xs">{{ d.description }}</q-item-label>
                <q-item-label caption>位置：{{ d.locationDetail }} · 期限：{{ d.dueDate }}</q-item-label>
              </q-item-section>
              <q-item-section side>
                <StatusBadge
                  :label="DEFECT_STATUS_META[d.status].label"
                  :bg-hex="DEFECT_STATUS_META[d.status].bgHex"
                  :text-hex="DEFECT_STATUS_META[d.status].textHex"
                />
              </q-item-section>
            </q-item>
          </q-list>
          <EmptyState v-else title="尚無缺失改善案件" />
        </q-tab-panel>

        <q-tab-panel name="meetings" class="q-pa-md">
          <div class="text-subtitle2 text-weight-bold q-mb-xs">協議組織會議</div>
          <q-list separator bordered class="rounded-borders q-mb-md" v-if="relatedMeetings.length">
            <q-item v-for="m in relatedMeetings" :key="m.id">
              <q-item-section>
                <q-item-label class="text-weight-medium">{{ m.code }} ({{ m.meetingDate }}) · 主持人：{{ m.chairperson }}</q-item-label>
                <q-item-label caption>{{ m.coordinationItems }}</q-item-label>
              </q-item-section>
            </q-item>
          </q-list>
          <div class="text-subtitle2 text-weight-bold q-mb-xs">工具箱會議 (TBM)</div>
          <q-list separator bordered class="rounded-borders" v-if="relatedTbm.length">
            <q-item v-for="t in relatedTbm" :key="t.id">
              <q-item-section>
                <q-item-label class="text-weight-medium">{{ t.code }} ({{ t.meetingDate }}) · {{ t.dailyWorkItems }}</q-item-label>
                <q-item-label caption>簽到人數：{{ t.attendeeWorkerIds.length }} 人 · 帶領人：{{ t.leaderName }}</q-item-label>
              </q-item-section>
            </q-item>
          </q-list>
          <EmptyState v-if="!relatedMeetings.length && !relatedTbm.length" title="尚無會議紀錄" />
        </q-tab-panel>
      </q-tab-panels>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { Contractor } from '@/types';
import { usePlatformStore } from '@/stores/platformStore';
import {
  CONTRACTOR_STATUS_META,
  CONTRACTOR_TIER_LABELS,
  DEFECT_STATUS_META,
  PERMIT_STATUS_META,
  WORKER_ENTRY_STATUS_META,
} from '@/constants/safety';
import { formatDateTime } from '@/utils/date';
import { isDefectOverdue } from '@/utils/defectStateMachine';
import StatusBadge from '@/components/common/StatusBadge.vue';
import RiskBadge from '@/components/common/RiskBadge.vue';
import EmptyState from '@/components/common/EmptyState.vue';

const props = defineProps<{
  modelValue: boolean;
  contractor: Contractor | null;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', v: boolean): void;
}>();

const store = usePlatformStore();
const activeTab = ref('basic');

watch(
  () => props.contractor?.id,
  () => {
    activeTab.value = 'basic';
  }
);

const relatedWorkers = computed(() =>
  props.contractor ? store.workers.filter((w) => w.contractorId === props.contractor!.id) : []
);
const relatedPermits = computed(() =>
  props.contractor ? store.permits.filter((p) => p.contractorId === props.contractor!.id) : []
);
const relatedHazards = computed(() =>
  props.contractor
    ? store.hazardNotifications.filter((h) => h.contractorId === props.contractor!.id)
    : []
);
const relatedDefects = computed(() =>
  props.contractor ? store.defects.filter((d) => d.contractorId === props.contractor!.id) : []
);
const relatedMeetings = computed(() =>
  props.contractor
    ? store.coordinationMeetings.filter((m) =>
        m.participatingContractorIds.includes(props.contractor!.id)
      )
    : []
);
const relatedTbm = computed(() =>
  props.contractor
    ? store.toolboxMeetings.filter((t) => t.contractorId === props.contractor!.id)
    : []
);
</script>

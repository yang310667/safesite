<template>
  <q-dialog :model-value="modelValue" @update:model-value="emit('update:modelValue', $event)">
    <q-card v-if="worker" style="width: 360px; max-width: 92vw">
      <q-card-section class="bg-secondary text-white row items-center justify-between q-py-sm">
        <div class="text-subtitle2 text-weight-bold">人員電子識別證（模擬 QR）</div>
        <q-btn flat round dense icon="close" color="white" v-close-popup />
      </q-card-section>

      <q-card-section class="text-center q-pa-lg">
        <div class="text-h6 text-weight-bold">{{ worker.name }}</div>
        <div class="text-caption text-grey-7 q-mb-sm">
          {{ store.getContractorName(worker.contractorId) }} · {{ worker.trade }}
        </div>
        <StatusBadge
          :label="WORKER_ENTRY_STATUS_META[worker.entryStatus].label"
          :bg-hex="WORKER_ENTRY_STATUS_META[worker.entryStatus].bgHex"
          :text-hex="WORKER_ENTRY_STATUS_META[worker.entryStatus].textHex"
        />

        <!-- Deterministic SVG QR-like Pattern for Demo Identification -->
        <div class="q-my-md flex flex-center">
          <svg
            width="168"
            height="168"
            viewBox="0 0 21 21"
            class="ss-qr-svg"
            role="img"
            :aria-label="worker.qrToken"
          >
            <rect width="21" height="21" fill="#ffffff" />
            <g fill="#0f1f38">
              <rect
                v-for="cell in qrCells"
                :key="`${cell.x}-${cell.y}`"
                :x="cell.x"
                :y="cell.y"
                width="1"
                height="1"
              />
            </g>
          </svg>
        </div>

        <div class="ss-mono text-caption text-weight-bold text-grey-8">{{ worker.qrToken }}</div>
        <div class="text-caption text-grey-6 q-mt-xs">
          工號 {{ worker.employeeCode }} · 工區 {{ store.getZoneCode(worker.zoneId) }}
        </div>
      </q-card-section>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { Worker } from '@/types';
import { usePlatformStore } from '@/stores/platformStore';
import { WORKER_ENTRY_STATUS_META } from '@/constants/safety';
import StatusBadge from '@/components/common/StatusBadge.vue';

const props = defineProps<{
  modelValue: boolean;
  worker: Worker | null;
}>();

const emit = defineEmits<{ (e: 'update:modelValue', v: boolean): void }>();
const store = usePlatformStore();

const qrCells = computed(() => {
  const token = props.worker?.qrToken || 'SAFESITE';
  let seed = 0;
  for (let i = 0; i < token.length; i++) {
    seed = (seed * 31 + token.charCodeAt(i)) >>> 0;
  }
  const cells: Array<{ x: number; y: number }> = [];
  const isFinder = (x: number, y: number) =>
    (x < 7 && y < 7) || (x >= 14 && y < 7) || (x < 7 && y >= 14);

  for (let y = 0; y < 21; y++) {
    for (let x = 0; x < 21; x++) {
      if (isFinder(x, y)) {
        const lx = x >= 14 ? x - 14 : x;
        const ly = y >= 14 ? y - 14 : y;
        const border = lx === 0 || lx === 6 || ly === 0 || ly === 6;
        const center = lx >= 2 && lx <= 4 && ly >= 2 && ly <= 4;
        if (border || center) cells.push({ x, y });
      } else {
        const hash = ((x * 73 + y * 139 + seed) ^ (seed >> (x % 7))) & 7;
        if (hash < 4) cells.push({ x, y });
      }
    }
  }
  return cells;
});
</script>

<style scoped>
.ss-qr-svg {
  border: 6px solid #ffffff;
  box-shadow: 0 0 0 1px #cbd5e1;
  border-radius: 6px;
}
</style>

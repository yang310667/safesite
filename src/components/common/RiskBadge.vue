<template>
  <span
    class="ss-risk-badge"
    :style="{
      backgroundColor: meta.bgHex,
      color: meta.textHex,
      borderColor: meta.hex + '44',
    }"
  >
    {{ meta.label }}
  </span>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { RiskLevel } from '@/types';
import { RISK_LEVEL_META } from '@/constants/safety';

const props = defineProps<{ level: RiskLevel }>();
const meta = computed(() => RISK_LEVEL_META[props.level]);
</script>

<style scoped>
.ss-risk-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 4px;
  border: 1px solid transparent;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
}
</style>

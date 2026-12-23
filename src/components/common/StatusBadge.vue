<template>
  <span
    class="ss-status-badge"
    :style="{ backgroundColor: bgHex, color: textHex }"
  >
    <span class="ss-dot" :style="{ backgroundColor: textHex }" />
    {{ label }}
  </span>
</template>

<script setup lang="ts">
defineProps<{
  label: string;
  bgHex: string;
  textHex: string;
}>();
</script>

<style scoped>
.ss-status-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 9px;
  border-radius: 4px;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  line-height: 1.5;
}
.ss-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
}
</style>

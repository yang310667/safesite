<template>
  <div class="row items-center justify-between q-mb-md q-col-gutter-sm">
    <div class="col-12 col-md-auto">
      <div class="row items-center q-gutter-sm">
        <div class="text-h6 text-weight-bold text-slate-900" style="line-height: 1.25">
          {{ title }}
        </div>
        <span v-if="badge" class="ss-demo-badge">{{ badge }}</span>
      </div>
      <div v-if="subtitle" class="text-caption text-grey-7 q-mt-xs">
        {{ subtitle }}
      </div>
    </div>
    <div class="col-12 col-md-auto row items-center q-gutter-sm justify-end">
      <slot name="actions" />
    </div>
  </div>
</template>

<script setup lang="ts">
defineProps<{
  title: string;
  subtitle?: string;
  badge?: string;
}>();
</script>

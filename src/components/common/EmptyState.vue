<template>
  <div class="column items-center justify-center q-pa-xl text-center">
    <q-icon :name="icon || 'inbox'" size="44px" color="grey-5" />
    <div class="text-subtitle1 text-weight-medium text-grey-8 q-mt-sm">
      {{ title }}
    </div>
    <div v-if="description" class="text-caption text-grey-6 q-mt-xs" style="max-width: 420px">
      {{ description }}
    </div>
    <div v-if="$slots.action" class="q-mt-md">
      <slot name="action" />
    </div>
  </div>
</template>

<script setup lang="ts">
defineProps<{
  icon?: string;
  title: string;
  description?: string;
}>();
</script>

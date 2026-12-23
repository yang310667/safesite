<template>
  <q-timeline color="primary" layout="dense" class="q-my-none">
    <q-timeline-entry
      v-for="item in entries"
      :key="item.id"
      :subtitle="`${formatDateTime(item.timestamp)} · ${item.actorName} (${ROLE_LABELS[item.actorRole]?.shortLabel || item.actorRole})`"
      :color="item.color || 'primary'"
    >
      <template #title>
        <div class="text-body2 text-weight-bold text-slate-900">
          {{ item.title }}
        </div>
      </template>
      <div class="text-body2 text-grey-8">{{ item.comment }}</div>
    </q-timeline-entry>
  </q-timeline>
</template>

<script setup lang="ts">
import type { Role } from '@/types';
import { ROLE_LABELS } from '@/constants/safety';
import { formatDateTime } from '@/utils/date';

export interface TimelineEntryItem {
  id: string;
  timestamp: string;
  actorName: string;
  actorRole: Role;
  title: string;
  comment: string;
  color?: string;
}

defineProps<{ entries: TimelineEntryItem[] }>();
</script>

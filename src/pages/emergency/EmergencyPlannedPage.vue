<template>
  <PlannedModulePage
    title="緊急應變與事件通報"
    subtitle="緊急事件通報、虛驚事件 (Near Miss) 調查、SOS 告警與緊急撤離集合點名"
    phase="Phase 1B"
    description="此模組將於 Phase 1B 完整實作，串接人員管理之即時在場名單，支援緊急事件與虛驚事件通報、緊急聯絡人管理、SOS 告警模擬與撤離集合點名作業。"
    :planned-features="[
      '人員受傷、火警、感電、墜落、化學品洩漏、Near Miss 事件通報與追蹤',
      '緊急聯絡人清單與模擬 SOS 緊急告警廣播',
      '依即時在場人員產生緊急撤離點名清單（已確認安全／尚未確認／需協助）',
    ]"
  />
</template>

<script setup lang="ts">
import PlannedModulePage from '@/components/common/PlannedModulePage.vue';
</script>

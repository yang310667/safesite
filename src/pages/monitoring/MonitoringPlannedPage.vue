<template>
  <PlannedModulePage
    title="智慧監控中心（模擬）"
    subtitle="AI 影像安全告警模擬與 IoT 環境感測監測看板"
    phase="Phase 1C"
    description="此模組將於 Phase 1C 開發，提供全模擬 AI 影像辨識告警（未戴安全帽、危險區域入侵等）、IoT 環境感測即時卡片與時序圖表、門檻設定以及一鍵轉缺失案件流程。"
    :planned-features="[
      '模擬 AI 影像告警事件觸發、風險分級與一鍵轉立缺失案件',
      '模擬 IoT 環境監測（溫度、PM2.5、噪音、O2、LEL、H2S、CO、熱危害）',
      '可調整告警門檻設定與異常即時提醒（全程明確標示模擬數據）',
    ]"
  />
</template>

<script setup lang="ts">
import PlannedModulePage from '@/components/common/PlannedModulePage.vue';
</script>

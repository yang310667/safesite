<template>
  <PlannedModulePage
    title="AI 風險評估助手 (Safety Risk Agent)"
    subtitle="規則引擎施工危害解析、可操作 5×5 風險矩陣與作業許可草稿轉換"
    phase="Phase 1C"
    description="此模組將於 Phase 1C 開發，採結構化 Rule-Based 規則引擎解析自然語言施工描述，提供可調整之 5×5 初始／殘餘風險矩陣，並支援人工確認後直接轉為高風險作業許可草稿。"
    :planned-features="[
      '自然語言施工描述關鍵字規則解析：自動辨識作業類型與潛在危害',
      '互動式 5×5 風險矩陣（區分初始風險、防護措施與殘餘風險）',
      '一鍵將確認後之風險評估轉換為高風險作業許可 (PTW) 草稿',
    ]"
  />
</template>

<script setup lang="ts">
import PlannedModulePage from '@/components/common/PlannedModulePage.vue';
</script>

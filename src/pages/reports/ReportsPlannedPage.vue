<template>
  <PlannedModulePage
    title="統計與稽核報表"
    subtitle="跨模組工安數據彙整、多維度篩選、CSV 匯出與列印友善報表"
    phase="Phase 1B"
    description="此模組將於 Phase 1B 開發，依據系統實際持久化資料動態產出承攬商、人員進出、PTW、危害告知、TBM、缺失改善與事件統計報表，支援 CSV 匯出與列印。"
    :planned-features="[
      '日期區間、施工工區與承攬商多維度交叉篩選',
      '承攬商缺失分布、逾期追蹤、高風險作業與人員進出統計報表',
      'CSV 格式一鍵匯出與企業列印友善版面',
    ]"
  />
</template>

<script setup lang="ts">
import PlannedModulePage from '@/components/common/PlannedModulePage.vue';
</script>

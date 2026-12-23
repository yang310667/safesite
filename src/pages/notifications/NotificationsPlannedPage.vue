<template>
  <PlannedModulePage
    title="危害告知與工具箱會議 (TBM)"
    subtitle="獨立管理承攬商事前危害告知、每日開工前工具箱會議及協議組織會議"
    phase="Phase 1B"
    description="此模組將於 Phase 1B 完整開發，獨立區分「危害告知」、「每日工具箱會議 (TBM)」與「協議組織會議」之管理與簽署紀錄。現階段可先於「承攬商管理」詳細頁檢視示範資料。"
    :planned-features="[
      '建立與管理承攬商事前危害告知及承攬商電子簽署確認',
      '每日工具箱會議 (TBM) 紀錄、人員簽到與現場照片上傳',
      '協議組織會議紀錄、交叉作業風險協調與待辦改善追蹤',
    ]"
  />
</template>

<script setup lang="ts">
import PlannedModulePage from '@/components/common/PlannedModulePage.vue';
</script>

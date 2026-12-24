<template>
  <PlannedModulePage
    title="PIP 專屬資訊保護 (Proprietary Information Protection)"
    subtitle="工區資訊管制等級、授權攝影與附件來源控管、敏感遮蔽示意與違規事件調查追蹤"
    phase="Day 2 P1"
    description="此模組將於 P0 驗收通過後於 P1 階段完整實作（僅為通用企業資訊保護概念 Demo 示意，不含實體門禁裝置與真實企業內部規範），已預先建立 InformationProtectionRule、AttachmentAuthorization 與 ViolationRecord 資料模型。"
    :planned-features="[
      '各工區資訊管制等級（一般／管制／高度機密）規則設定',
      '缺失通報支援無照片文字通報與授權影像來源登錄、存取權限與下載稽核',
      'PIP 違規事件調查、人工審核與改善歷程紀錄（禁止自動刪卡或永久停權）',
    ]"
  />
</template>

<script setup lang="ts">
import PlannedModulePage from '@/components/common/PlannedModulePage.vue';
</script>

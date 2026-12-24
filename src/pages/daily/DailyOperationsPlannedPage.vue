<template>
  <PlannedModulePage
    title="每日施工管理 (Daily Construction Operations)"
    subtitle="整合今日施工總覽、工具箱會議 (TBM)、危害告知、協議組織會議與夜間施工離場確認"
    phase="Day 2 P1"
    description="此模組將於 P0 驗收通過後於 P1 階段完整實作，已預先建立 DailyWorkPlan、NightWorkApplication、ExitConfirmation 與 TBM 進場關聯資料模型，並於首頁 Action Center 顯示夜間施工離場待確認提醒。"
    :planned-features="[
      '每日施工總覽：當日施工工區、承攬商、人員、高風險作業與 TBM 完成率',
      '每日工具箱會議 (TBM) 簽到與人員當日進場資格連動（不沿用昨日紀錄）',
      '危害告知、協議組織會議獨立管理與簽署紀錄',
      '夜間施工申請、個別人員離場確認與管理人員最終結案管制',
    ]"
  />
</template>

<script setup lang="ts">
import PlannedModulePage from '@/components/common/PlannedModulePage.vue';
</script>

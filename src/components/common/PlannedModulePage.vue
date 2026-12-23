<template>
  <div class="ss-page">
    <PageHeader :title="title" :subtitle="subtitle" :badge="`規劃中 · ${phase}`" />

    <div class="ss-card q-pa-xl">
      <div class="row items-start q-col-gutter-lg">
        <div class="col-12 col-md-7">
          <q-badge color="amber-9" text-color="white" class="q-mb-sm">
            {{ phase }} 預定實作模組
          </q-badge>
          <div class="text-h6 text-weight-bold q-mb-sm">
            此模組目前為規劃中，未列入 Phase 1A 核心範圍
          </div>
          <p class="text-body2 text-grey-8 q-mb-md">
            {{ description }}
          </p>
          <div class="text-subtitle2 text-weight-bold q-mb-xs">規劃功能項目：</div>
          <q-list dense bordered separator class="rounded-borders">
            <q-item v-for="feat in plannedFeatures" :key="feat">
              <q-item-section avatar>
                <q-icon name="schedule" color="amber-8" size="18px" />
              </q-item-section>
              <q-item-section class="text-body2">{{ feat }}</q-item-section>
            </q-item>
          </q-list>
        </div>

        <div class="col-12 col-md-5">
          <div class="q-pa-md rounded-borders bg-grey-2">
            <div class="text-subtitle2 text-weight-bold q-mb-sm">
              資料模型預備狀態
            </div>
            <div class="text-caption text-grey-8 q-mb-md">
              本模組對應之 TypeScript 資料模型與 Seed Data 已完成建立並納入統一資料倉儲，
              可於「承攬商詳細頁」與「安全戰情中心」同步關聯查閱。
            </div>
            <q-btn
              unelevated
              color="primary"
              icon="dashboard"
              label="返回安全戰情中心"
              to="/dashboard"
            />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import PageHeader from '@/components/common/PageHeader.vue';

defineProps<{
  title: string;
  subtitle: string;
  phase: string;
  description: string;
  plannedFeatures: string[];
}>();
</script>

<template>
  <q-dialog :model-value="modelValue" maximized-sm @update:model-value="emit('update:modelValue', $event)">
    <q-card v-if="caseItem" style="width: 920px; max-width: 96vw">
      <!-- Header -->
      <q-card-section class="row items-start justify-between q-pb-sm" style="border-bottom: 1px solid #e2e8f0">
        <div class="col">
          <div class="row items-center q-gutter-xs q-mb-xs">
            <span class="text-subtitle1 text-weight-bold text-primary ss-mono">{{ caseItem.caseNo }}</span>
            <q-badge
              :color="RISK_CASE_STATUS_LABELS[caseItem.caseStatus].color"
              :label="RISK_CASE_STATUS_LABELS[caseItem.caseStatus].label"
            />
            <q-badge v-if="caseItem.isDemoData" outline color="grey-7" label="Demo／模擬資料" />
          </div>
          <div class="text-h6 text-weight-bold text-grey-10">{{ caseItem.workItem }}</div>
          <div class="text-caption text-grey-7 q-mt-xs">
            {{ caseItem.projectName }} · {{ caseItem.zoneName }} · {{ caseItem.contractorName }}
          </div>
        </div>
        <div class="col-auto row items-center q-gutter-xs">
          <q-btn
            unelevated
            dense
            color="teal-8"
            icon="gavel"
            label="查詢相關工安法規"
            @click="emit('lookup-law', caseItem.id)"
          />
          <q-btn flat round dense icon="close" @click="emit('update:modelValue', false)" />
        </div>
      </q-card-section>

      <q-card-section class="q-gutter-md scroll" style="max-height: 76vh">
        <!-- AI Legal Lookup Non-Approval Notice (Day 7.5 Section 8) -->
        <div class="q-pa-xs q-px-sm rounded-borders bg-grey-1 text-caption text-grey-7">
          <q-icon name="info" size="14px" class="q-mr-xs text-teal-8" />
          點擊「查詢相關工安法規」將把本案作業項目與危害類型帶入既有 AI 工安法規快查頁。AI 僅提供法規查詢與改善建議，<b>不得自行完成風險簽核、降低分數或判定現場可以安全開工</b>。
        </div>

        <!-- Before vs After Risk Comparison Strip -->
        <div class="row q-col-gutter-md">
          <div class="col-12 col-sm-6">
            <div class="q-pa-md rounded-borders bg-grey-1" style="border: 1px solid #cbd5e1">
              <div class="text-caption text-weight-bold text-grey-7">改善前風險（V1 初始評估）</div>
              <div v-if="caseItem.initialAssessment" class="row items-baseline q-gutter-sm q-mt-xs">
                <span
                  class="text-h4 text-weight-bold ss-mono"
                  :style="{ color: RISK_LEVEL_META[caseItem.initialAssessment.riskLevel].color }"
                >
                  R={{ caseItem.initialAssessment.riskScore }}
                </span>
                <q-badge
                  :style="{ backgroundColor: RISK_LEVEL_META[caseItem.initialAssessment.riskLevel].color }"
                  :label="RISK_LEVEL_META[caseItem.initialAssessment.riskLevel].label"
                />
                <span class="text-caption text-grey-7 ss-mono">
                  L{{ caseItem.initialAssessment.likelihood }} × S{{ caseItem.initialAssessment.severity }}
                </span>
              </div>
              <div v-if="caseItem.initialAssessment" class="text-caption text-grey-8 q-mt-xs">
                {{ caseItem.initialAssessment.rationale }}
              </div>
            </div>
          </div>

          <div class="col-12 col-sm-6">
            <div
              class="q-pa-md rounded-borders"
              :style="{
                backgroundColor: caseItem.verifiedPostAssessment ? '#f0fdf4' : '#fffbeb',
                border: caseItem.verifiedPostAssessment ? '1px solid #86efac' : '1px solid #fde68a',
              }"
            >
              <div class="text-caption text-weight-bold text-grey-8">
                已驗證改善後風險（複評確認）
              </div>
              <div v-if="caseItem.verifiedPostAssessment" class="row items-baseline q-gutter-sm q-mt-xs">
                <span
                  class="text-h4 text-weight-bold ss-mono"
                  :style="{ color: RISK_LEVEL_META[caseItem.verifiedPostAssessment.riskLevel].color }"
                >
                  R={{ caseItem.verifiedPostAssessment.riskScore }}
                </span>
                <q-badge
                  :style="{ backgroundColor: RISK_LEVEL_META[caseItem.verifiedPostAssessment.riskLevel].color }"
                  :label="RISK_LEVEL_META[caseItem.verifiedPostAssessment.riskLevel].label"
                />
                <span class="text-caption text-grey-7 ss-mono">
                  V{{ caseItem.verifiedPostAssessment.versionNo }} · L{{
                    caseItem.verifiedPostAssessment.likelihood
                  }} × S{{ caseItem.verifiedPostAssessment.severity }}
                </span>
              </div>
              <div v-if="caseItem.verifiedPostAssessment" class="text-caption text-grey-8 q-mt-xs">
                {{ caseItem.verifiedPostAssessment.rationale }}
              </div>
              <div v-else-if="caseItem.pendingAssessment" class="q-mt-xs">
                <q-badge outline color="amber-9" :label="`尚未完成複評（V${caseItem.pendingAssessment.versionNo} 暫評 R=${caseItem.pendingAssessment.riskScore}）`" />
                <div class="text-caption text-amber-10 q-mt-xs">
                  尚未經工安複評確認，系統維持以原始風險計入統計，不得視為已降低風險。
                </div>
              </div>
              <div v-else class="text-caption text-amber-10 q-mt-sm">
                尚未提出改善後複評，維持初始風險等級列管中。
              </div>
            </div>
          </div>
        </div>

        <!-- Summary Metadata -->
        <div class="q-pa-sm q-px-md rounded-borders bg-grey-1">
          <div class="text-caption text-weight-bold text-grey-8 q-mb-xs">危害摘要與基本資訊</div>
          <div class="text-body2 text-grey-9 q-mb-xs">{{ caseItem.hazardSummary }}</div>
          <div class="row q-col-gutter-md text-caption text-grey-7">
            <div class="col-auto">評估人員：<b>{{ caseItem.assessorName }}</b></div>
            <div class="col-auto">初始評估日：<b class="ss-mono">{{ caseItem.assessedDate }}</b></div>
            <div class="col-auto">改善期限：<b class="ss-mono">{{ caseItem.dueDate }}</b></div>
            <div class="col-auto">危害類型：<b>{{ caseItem.hazardType }}</b></div>
          </div>
        </div>

        <!-- Multi-Hazard List -->
        <div>
          <div class="text-subtitle2 text-weight-bold text-grey-9 q-mb-xs">
            作業步驟與危害辨識（{{ hazards.length }} 項）
          </div>
          <q-markup-table flat bordered dense separator="horizontal">
            <thead>
              <tr class="bg-grey-1 text-grey-8">
                <th class="text-center" style="width: 56px">步驟</th>
                <th class="text-left">作業步驟</th>
                <th class="text-left">危害類型</th>
                <th class="text-left">危害描述與潛在後果</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="h in hazards" :key="h.id">
                <td class="text-center ss-mono">{{ h.stepNo }}</td>
                <td class="text-weight-medium">{{ h.workStep }}</td>
                <td><q-badge outline color="negative" :label="h.hazardType" /></td>
                <td>
                  <div class="text-body2 text-grey-9">{{ h.hazardDescription }}</div>
                  <div v-if="h.potentialConsequence" class="text-caption text-grey-6">
                    潛在後果：{{ h.potentialConsequence }}
                  </div>
                </td>
              </tr>
            </tbody>
          </q-markup-table>
        </div>

        <!-- Hierarchy of Controls (Existing vs New Improvements) -->
        <div>
          <div class="text-subtitle2 text-weight-bold text-grey-9 q-mb-xs">
            防護與改善措施（依 5 大控制層級分類，共 {{ controls.length }} 項）
          </div>
          <q-markup-table flat bordered dense separator="horizontal">
            <thead>
              <tr class="bg-grey-1 text-grey-8">
                <th class="text-center">階段</th>
                <th class="text-center">控制層級</th>
                <th class="text-left">具體措施內容</th>
                <th class="text-center">負責人</th>
                <th class="text-center">執行狀態</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="ctl in controls" :key="ctl.id">
                <td class="text-center">
                  <q-badge
                    outline
                    :color="ctl.controlPhase === 'EXISTING' ? 'grey-7' : 'primary'"
                    :label="ctl.controlPhase === 'EXISTING' ? '現行防護' : '新增改善'"
                  />
                </td>
                <td class="text-center">
                  <q-badge color="teal-8" :label="CONTROL_HIERARCHY_LABELS[ctl.hierarchyLevel]" />
                </td>
                <td>{{ ctl.description }}</td>
                <td class="text-center">{{ ctl.ownerName || '—' }}</td>
                <td class="text-center">
                  <q-badge
                    :color="
                      ctl.implementationStatus === 'IMPLEMENTED'
                        ? 'positive'
                        : ctl.implementationStatus === 'IN_PROGRESS'
                          ? 'amber-9'
                          : 'grey-6'
                    "
                    :label="
                      ctl.implementationStatus === 'IMPLEMENTED'
                        ? '已落實'
                        : ctl.implementationStatus === 'IN_PROGRESS'
                          ? '執行中'
                          : '規劃中'
                    "
                  />
                </td>
              </tr>
            </tbody>
          </q-markup-table>
        </div>

        <!-- Collapsible Immutable Historical Assessment Versions -->
        <q-expansion-item
          dense-toggle
          bordered
          class="rounded-borders"
          icon="history"
          :label="`歷次矩陣評估紀錄（不可覆蓋，共 ${versions.length} 版）`"
          header-class="bg-grey-1 text-weight-bold text-grey-9"
        >
          <div class="q-pa-md q-gutter-sm">
            <div
              v-for="ver in versions"
              :key="ver.id"
              class="q-pa-sm q-px-md rounded-borders"
              style="border: 1px solid #e2e8f0"
            >
              <div class="row items-center justify-between q-col-gutter-xs">
                <div class="col-auto row items-center q-gutter-xs">
                  <span class="text-weight-bold ss-mono text-primary">{{ caseItem.caseNo }} / V{{ ver.versionNo }}</span>
                  <q-badge outline color="grey-8" :label="ASSESSMENT_STAGE_LABELS[ver.assessmentStage]" />
                  <q-badge
                    :style="{ backgroundColor: RISK_LEVEL_META[ver.riskLevel].color }"
                    :label="`R=${ver.riskScore} (L${ver.likelihood}×S${ver.severity} · ${RISK_LEVEL_META[ver.riskLevel].label})`"
                  />
                  <q-badge
                    outline
                    :color="VERIFICATION_STATUS_LABELS[ver.verificationStatus].color"
                    :label="VERIFICATION_STATUS_LABELS[ver.verificationStatus].label"
                  />
                </div>
                <div class="col-auto text-caption text-grey-6 ss-mono">
                  {{ ver.assessedDate }} · {{ ver.assessorName }} · {{ ver.methodVersion }}
                </div>
              </div>
              <div class="text-body2 text-grey-9 q-mt-xs">{{ ver.rationale }}</div>
              <div v-if="ver.controlsSummary" class="text-caption text-grey-7 q-mt-xs">
                措施摘要：{{ ver.controlsSummary }}
              </div>
            </div>
          </div>
        </q-expansion-item>
      </q-card-section>

      <q-card-actions align="between" class="q-px-md q-py-sm" style="border-top: 1px solid #e2e8f0">
        <div class="row q-gutter-xs">
          <q-btn
            outline
            color="primary"
            icon="edit"
            label="編輯案件資料"
            @click="emit('edit-case', caseItem.id)"
          />
          <q-btn
            unelevated
            color="teal-8"
            icon="add_chart"
            label="新增複評版本 (V+1)"
            @click="emit('open-reassess', caseItem.id)"
          />
        </div>
        <q-btn flat color="grey-8" label="關閉" @click="emit('update:modelValue', false)" />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import {
  ASSESSMENT_STAGE_LABELS,
  CONTROL_HIERARCHY_LABELS,
  RISK_CASE_STATUS_LABELS,
  RISK_LEVEL_META,
  VERIFICATION_STATUS_LABELS,
} from '@/types/riskAssessment';
import { useRiskAssessmentStore } from '@/stores/riskAssessmentStore';

const props = defineProps<{
  modelValue: boolean;
  caseId: string | null;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', v: boolean): void;
  (e: 'edit-case', caseId: string): void;
  (e: 'open-reassess', caseId: string): void;
  (e: 'lookup-law', caseId: string): void;
}>();

const store = useRiskAssessmentStore();

const caseItem = computed(() =>
  props.caseId ? store.enrichedCases.find((c) => c.id === props.caseId) ?? null : null
);
const hazards = computed(() => (props.caseId ? store.getHazardsForCase(props.caseId) : []));
const controls = computed(() => (props.caseId ? store.getControlsForCase(props.caseId) : []));
const versions = computed(() => (props.caseId ? store.getAssessmentsForCase(props.caseId) : []));
</script>

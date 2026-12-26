<template>
  <div class="q-gutter-md">
    <!-- Top Filter & Append Version Controls -->
    <div class="ss-card q-pa-md">
      <div class="row items-center justify-between q-col-gutter-sm">
        <div class="col-12 col-md-5">
          <q-select
            v-model="selectedCaseId"
            dense
            outlined
            emit-value
            map-options
            bg-color="white"
            label="篩選評估案件"
            :options="caseFilterOptions"
          />
        </div>
        <div class="col-12 col-md-auto row items-center q-gutter-sm">
          <q-chip dense outline color="primary" icon="history">
            歷史版本總數：{{ filteredAssessments.length }} 筆（嚴格不可覆蓋）
          </q-chip>
          <q-btn
            unelevated
            color="teal-8"
            icon="add_chart"
            label="新增複評版本 (V+1)"
            @click="openAppendDialog(selectedCaseId !== 'ALL' ? selectedCaseId : store.cases[0]?.id)"
          />
        </div>
      </div>
    </div>

    <!-- Analytics Row: 4-Week Risk Trend + Before/After Comparison -->
    <div class="row q-col-gutter-md">
      <div class="col-12 col-lg-7">
        <div class="ss-card q-pa-md full-height">
          <div class="ss-section-title q-mb-xs">近 4 週風險變化趨勢圖（依實際歷史評估版本即時計算）</div>
          <div class="text-caption text-grey-6 q-mb-sm">
            對比每週全部評估紀錄平均風險值 vs 已驗證改善後複評平均風險值
          </div>
          <EChartBox :option="trendChartOption" height="250px" />
        </div>
      </div>

      <div class="col-12 col-lg-5">
        <div class="ss-card q-pa-md full-height">
          <div class="ss-section-title q-mb-xs">歷次矩陣評估風險分布統計</div>
          <div class="text-caption text-grey-6 q-mb-sm">
            呈現所有歷史評估版本（V1～Vn）之風險等級分布與件數
          </div>
          <EChartBox :option="historyDistOption" height="250px" />
        </div>
      </div>
    </div>

    <!-- Before vs After Verified Score Comparison Table -->
    <div class="ss-card q-pa-md">
      <div class="ss-section-title q-mb-sm">各案件改善前後風險分數比較</div>
      <q-markup-table flat bordered dense separator="horizontal">
        <thead>
          <tr class="bg-grey-1 text-grey-8">
            <th class="text-left">案件</th>
            <th class="text-center">V1 初始評估</th>
            <th class="text-center">最新已驗證複評</th>
            <th class="text-center">風險分數變化</th>
            <th class="text-center">版本數</th>
            <th class="text-center">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="c in comparisonRows" :key="c.id">
            <td>
              <span class="text-weight-bold text-primary ss-mono cursor-pointer" @click="emit('view-case', c.id)">
                {{ c.caseNo }}
              </span>
              <span class="q-ml-xs text-grey-9">{{ c.workItem }}</span>
            </td>
            <td class="text-center">
              <q-badge
                v-if="c.initialAssessment"
                :style="{ backgroundColor: RISK_LEVEL_META[c.initialAssessment.riskLevel].color }"
                :label="`R=${c.initialAssessment.riskScore} (L${c.initialAssessment.likelihood}×S${c.initialAssessment.severity})`"
              />
            </td>
            <td class="text-center">
              <q-badge
                v-if="c.verifiedPostAssessment"
                :style="{ backgroundColor: RISK_LEVEL_META[c.verifiedPostAssessment.riskLevel].color }"
                :label="`V${c.verifiedPostAssessment.versionNo} · R=${c.verifiedPostAssessment.riskScore} (L${c.verifiedPostAssessment.likelihood}×S${c.verifiedPostAssessment.severity})`"
              />
              <q-badge
                v-else-if="c.pendingAssessment"
                outline
                color="amber-9"
                :label="`V${c.pendingAssessment.versionNo} 待複評（未確認降險）`"
              />
              <span v-else class="text-caption text-grey-6">尚未複評</span>
            </td>
            <td class="text-center ss-mono">
              <span
                v-if="c.initialAssessment && c.verifiedPostAssessment"
                :class="
                  c.verifiedPostAssessment.riskScore < c.initialAssessment.riskScore
                    ? 'text-positive text-weight-bold'
                    : 'text-negative text-weight-bold'
                "
              >
                {{ c.verifiedPostAssessment.riskScore - c.initialAssessment.riskScore > 0 ? '+' : '' }}{{
                  c.verifiedPostAssessment.riskScore - c.initialAssessment.riskScore
                }}
              </span>
              <span v-else class="text-caption text-grey-6">尚未驗證</span>
            </td>
            <td class="text-center ss-mono">V1 – V{{ c.versionCount }}</td>
            <td class="text-center">
              <q-btn flat dense size="sm" color="teal-8" icon="add_chart" label="新增複評" @click="openAppendDialog(c.id)" />
            </td>
          </tr>
        </tbody>
      </q-markup-table>
    </div>

    <!-- Immutable Historical Assessment Timeline -->
    <div class="ss-card q-pa-md">
      <div class="ss-section-title q-mb-sm">歷史評估時間軸（不可覆蓋版本紀錄）</div>
      <q-timeline color="primary" layout="dense">
        <q-timeline-entry
          v-for="ver in timelineRows"
          :key="ver.id"
          :subtitle="`${ver.assessedDate} · 評估人員：${ver.assessorName} · 方法版本：${ver.methodVersion}`"
          :color="ver.isVerifiedPostImprovement ? 'positive' : ver.verificationStatus === 'PENDING_REVIEW' ? 'warning' : 'primary'"
        >
          <template #title>
            <div class="row items-center q-gutter-xs">
              <span class="ss-mono text-weight-bold text-primary">{{ ver.caseId }} / V{{ ver.versionNo }}</span>
              <span class="text-body2 text-weight-medium text-grey-9">{{ caseNameMap[ver.caseId] || '' }}</span>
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
          </template>
          <div class="text-body2 text-grey-9">{{ ver.rationale }}</div>
          <div v-if="ver.controlsSummary" class="text-caption text-grey-7 q-mt-xs">
            <b>對應措施：</b>{{ ver.controlsSummary }}
          </div>
        </q-timeline-entry>
      </q-timeline>
    </div>

    <!-- Append New Reassessment Version Dialog -->
    <q-dialog v-model="appendDialogOpen" persistent>
      <q-card style="width: 620px; max-width: 95vw">
        <q-card-section class="row items-center justify-between q-pb-sm" style="border-bottom: 1px solid #e2e8f0">
          <div>
            <div class="text-subtitle1 text-weight-bold text-grey-10">新增獨立風險複評版本 (V+1)</div>
            <div class="text-caption text-grey-6">
              新版本將附加於歷史時間軸，舊版本（V1～Vn）完整保留不覆蓋；分數須人工重評，絕不自動調降。
            </div>
          </div>
          <q-btn flat round dense icon="close" @click="appendDialogOpen = false" />
        </q-card-section>

        <q-form @submit.prevent="submitAppend">
          <q-card-section class="q-gutter-sm">
            <q-select
              v-model="appendForm.caseId"
              dense
              outlined
              emit-value
              map-options
              label="選擇風險案件 *"
              :options="caseSelectOptions"
            />
            <div class="row q-col-gutter-sm">
              <div class="col-6 col-sm-4">
                <q-select
                  v-model="appendForm.assessmentStage"
                  dense
                  outlined
                  emit-value
                  map-options
                  label="評估階段 *"
                  :options="[
                    { label: '改善後複評', value: 'REASSESSMENT' },
                    { label: '階段追蹤評估', value: 'INTERIM' },
                  ]"
                />
              </div>
              <div class="col-6 col-sm-4">
                <q-select
                  v-model="appendForm.likelihood"
                  dense
                  outlined
                  emit-value
                  map-options
                  label="重新評估可能性 L *"
                  :options="[1, 2, 3, 4, 5].map((n) => ({ label: `L${n}`, value: n }))"
                />
              </div>
              <div class="col-6 col-sm-4">
                <q-select
                  v-model="appendForm.severity"
                  dense
                  outlined
                  emit-value
                  map-options
                  label="重新評估嚴重度 S *"
                  :options="[1, 2, 3, 4, 5].map((n) => ({ label: `S${n}`, value: n }))"
                />
              </div>
            </div>

            <div class="q-pa-sm rounded-borders bg-grey-1 row items-center justify-between">
              <span class="text-caption text-grey-8">重新評估計算風險值（R = L × S）：</span>
              <q-badge
                :style="{ backgroundColor: RISK_LEVEL_META[appendLevel].color }"
                :label="`R = ${appendScore} (${RISK_LEVEL_META[appendLevel].label})`"
              />
            </div>

            <div class="row q-col-gutter-sm">
              <div class="col-12 col-sm-6">
                <q-select
                  v-model="appendForm.verificationStatus"
                  dense
                  outlined
                  emit-value
                  map-options
                  label="複評驗證狀態 *"
                  :options="[
                    { label: '已驗證通過（計入已驗證降險）', value: 'VERIFIED' },
                    { label: '待複評確認（不計入降險）', value: 'PENDING_REVIEW' },
                    { label: '未驗證追蹤中（不計入降險）', value: 'UNVERIFIED' },
                  ]"
                />
              </div>
              <div class="col-6 col-sm-3">
                <q-input v-model="appendForm.assessedDate" type="date" dense outlined label="評估日期 *" />
              </div>
              <div class="col-6 col-sm-3">
                <q-input v-model="appendForm.assessorName" dense outlined label="評估人員 *" :rules="[(v) => Boolean(v && v.trim()) || '必填']" />
              </div>
            </div>

            <q-input
              v-model="appendForm.rationale"
              type="textarea"
              autogrow
              dense
              outlined
              label="評估依據及理由 *"
              :rules="[(v) => Boolean(v && v.trim()) || '重新評估必須填寫明確依據及理由']"
            />
            <q-input
              v-model="appendForm.controlsSummary"
              dense
              outlined
              label="本次改善措施摘要"
            />
          </q-card-section>

          <q-card-actions align="right" class="q-px-md q-py-sm" style="border-top: 1px solid #e2e8f0">
            <q-btn flat color="grey-8" label="取消" @click="appendDialogOpen = false" />
            <q-btn unelevated color="teal-8" type="submit" icon="save" label="保存新版本（不覆蓋舊版）" />
          </q-card-actions>
        </q-form>
      </q-card>
    </q-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import type { EChartsOption } from 'echarts';
import {
  ASSESSMENT_STAGE_LABELS,
  calculateRiskScore,
  classifyRiskLevel,
  RISK_LEVEL_META,
  VERIFICATION_STATUS_LABELS,
  type AssessmentStage,
  type AssessmentVerificationStatus,
} from '@/types/riskAssessment';
import { useRiskAssessmentStore } from '@/stores/riskAssessmentStore';
import type { AppendAssessmentInput } from '@/services/riskAssessmentService';
import EChartBox from '@/components/charts/EChartBox.vue';

const emit = defineEmits<{
  (e: 'view-case', caseId: string): void;
  (e: 'append-version', payload: AppendAssessmentInput): void;
}>();

const store = useRiskAssessmentStore();
const selectedCaseId = ref<string>('ALL');
const appendDialogOpen = ref(false);
const todayStr = new Date().toISOString().slice(0, 10);

const appendForm = reactive({
  caseId: '',
  assessmentStage: 'REASSESSMENT' as AssessmentStage,
  likelihood: 2,
  severity: 3,
  verificationStatus: 'VERIFIED' as AssessmentVerificationStatus,
  assessedDate: todayStr,
  assessorName: '林雅婷',
  rationale: '',
  controlsSummary: '',
});

const caseNameMap = computed(() => {
  const m: Record<string, string> = {};
  for (const c of store.cases) m[c.id] = c.workItem;
  return m;
});

const caseFilterOptions = computed(() => [
  { label: `全部案件 (${store.cases.length} 件)`, value: 'ALL' },
  ...store.cases.map((c) => ({ label: `${c.caseNo} · ${c.workItem}`, value: c.id })),
]);

const caseSelectOptions = computed(() =>
  store.cases.map((c) => ({ label: `${c.caseNo} · ${c.workItem}`, value: c.id }))
);

const filteredAssessments = computed(() =>
  selectedCaseId.value === 'ALL'
    ? store.assessments
    : store.assessments.filter((a) => a.caseId === selectedCaseId.value)
);

const timelineRows = computed(() =>
  [...filteredAssessments.value].sort((a, b) => {
    const dCmp = b.assessedDate.localeCompare(a.assessedDate);
    if (dCmp !== 0) return dCmp;
    return b.versionNo - a.versionNo;
  })
);

const comparisonRows = computed(() =>
  selectedCaseId.value === 'ALL'
    ? store.enrichedCases
    : store.enrichedCases.filter((c) => c.id === selectedCaseId.value)
);

const appendScore = computed(() =>
  calculateRiskScore(appendForm.likelihood, appendForm.severity)
);
const appendLevel = computed(() =>
  classifyRiskLevel(appendScore.value, store.matrixConfig?.thresholds)
);

function openAppendDialog(caseId?: string) {
  appendForm.caseId = caseId || store.cases[0]?.id || '';
  appendForm.assessmentStage = 'REASSESSMENT';
  appendForm.likelihood = 2;
  appendForm.severity = 3;
  appendForm.verificationStatus = 'VERIFIED';
  appendForm.assessedDate = todayStr;
  appendForm.assessorName = '林雅婷';
  appendForm.rationale = '';
  appendForm.controlsSummary = '';
  appendDialogOpen.value = true;
}

defineExpose({ openAppendDialog });

function submitAppend() {
  if (!appendForm.caseId || !appendForm.rationale.trim()) return;
  emit('append-version', {
    caseId: appendForm.caseId,
    assessmentStage: appendForm.assessmentStage,
    likelihood: appendForm.likelihood,
    severity: appendForm.severity,
    rationale: appendForm.rationale,
    controlsSummary: appendForm.controlsSummary,
    assessedDate: appendForm.assessedDate,
    assessorName: appendForm.assessorName,
    verificationStatus: appendForm.verificationStatus,
    isVerifiedPostImprovement:
      appendForm.assessmentStage === 'REASSESSMENT' &&
      appendForm.verificationStatus === 'VERIFIED',
  });
  appendDialogOpen.value = false;
}

const trendChartOption = computed<EChartsOption>(() => {
  const s = store.trendSeries;
  return {
    tooltip: { trigger: 'axis' },
    legend: { top: 0, textStyle: { color: '#334155', fontSize: 12 } },
    grid: { left: 40, right: 20, top: 34, bottom: 32 },
    xAxis: {
      type: 'category',
      data: s.map((x) => x.label),
      axisLabel: { color: '#334155' },
    },
    yAxis: {
      type: 'value',
      min: 0,
      max: 25,
      name: '平均 R',
      axisLabel: { color: '#64748b' },
    },
    series: [
      {
        name: '各週全部評估平均風險值',
        type: 'line',
        smooth: true,
        data: s.map((x) => x.avgAllScore),
        itemStyle: { color: '#D97706' },
      },
      {
        name: '已驗證改善後平均風險值',
        type: 'line',
        smooth: true,
        connectNulls: true,
        data: s.map((x) => x.avgVerifiedPostScore),
        itemStyle: { color: '#0F766E' },
      },
    ],
  };
});

const historyDistOption = computed<EChartsOption>(() => {
  const counts = { LOW: 0, MEDIUM: 0, HIGH: 0, CRITICAL: 0 };
  for (const a of filteredAssessments.value) {
    counts[a.riskLevel] += 1;
  }
  return {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    grid: { left: 36, right: 16, top: 20, bottom: 32 },
    xAxis: {
      type: 'category',
      data: ['低風險', '中風險', '高風險', '極高風險'],
      axisLabel: { color: '#334155' },
    },
    yAxis: { type: 'value', minInterval: 1 },
    series: [
      {
        name: '評估版本數',
        type: 'bar',
        barWidth: '46%',
        data: [
          { value: counts.LOW, itemStyle: { color: '#15803D', borderRadius: [4, 4, 0, 0] } },
          { value: counts.MEDIUM, itemStyle: { color: '#CA8A04', borderRadius: [4, 4, 0, 0] } },
          { value: counts.HIGH, itemStyle: { color: '#EA580C', borderRadius: [4, 4, 0, 0] } },
          { value: counts.CRITICAL, itemStyle: { color: '#DC2626', borderRadius: [4, 4, 0, 0] } },
        ],
        label: { show: true, position: 'top', fontWeight: 'bold' },
      },
    ],
  };
});
</script>

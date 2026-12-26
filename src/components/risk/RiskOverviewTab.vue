<template>
  <div class="q-gutter-md">
    <!-- 4 Core KPI Cards (Restrained, dynamically computed from Store) -->
    <div class="row q-col-gutter-md">
      <div class="col-6 col-md-3">
        <div class="ss-card q-pa-md full-height">
          <div class="text-caption text-grey-7">評估案件總數</div>
          <div class="text-h4 text-weight-bold text-grey-10 q-mt-xs ss-mono">
            {{ store.kpis.totalCases }}
          </div>
          <div class="text-caption text-grey-6 q-mt-xs">
            含 {{ store.assessments.length }} 筆歷史矩陣版本
          </div>
        </div>
      </div>

      <div class="col-6 col-md-3">
        <div class="ss-card q-pa-md full-height ss-kpi-critical">
          <div class="text-caption text-grey-7">極高及高風險案件數</div>
          <div class="text-h4 text-weight-bold text-negative q-mt-xs ss-mono">
            {{ store.kpis.highAndCriticalCount }}
          </div>
          <div class="text-caption text-grey-6 q-mt-xs">
            含未複評案件（以原始風險計）
          </div>
        </div>
      </div>

      <div class="col-6 col-md-3">
        <div class="ss-card q-pa-md full-height ss-kpi-warn">
          <div class="text-caption text-grey-7">待改善／追蹤案件數</div>
          <div class="text-h4 text-weight-bold text-amber-9 q-mt-xs ss-mono">
            {{ store.kpis.pendingImprovementCount }}
          </div>
          <div class="text-caption text-grey-6 q-mt-xs">
            待改善、改善中及待複評案件
          </div>
        </div>
      </div>

      <div class="col-6 col-md-3">
        <div class="ss-card q-pa-md full-height ss-kpi-ok">
          <div class="text-caption text-grey-7">已完成複評案件數</div>
          <div class="text-h4 text-weight-bold text-positive q-mt-xs ss-mono">
            {{ store.kpis.verifiedReassessedCount }}
          </div>
          <div class="text-caption text-grey-6 q-mt-xs">
            尚有 {{ store.kpis.unverifiedNotReducedCount }} 件未完成複評
          </div>
        </div>
      </div>
    </div>

    <!-- Primary Visual Focus: Interactive 5x5 Risk Matrix Heatmap -->
    <div class="ss-card q-pa-md">
      <div class="row items-center justify-between q-col-gutter-sm q-mb-md">
        <div class="col-12 col-md">
          <div class="row items-center q-gutter-xs">
            <span class="ss-section-title">5×5 風險矩陣熱圖 (Risk Matrix Heatmap)</span>
            <q-badge outline color="teal-8" :label="store.matrixConfig?.version || 'RM-DEMO-v1.0'" />
            <q-badge outline color="grey-7" label="示範評估方法（非法規強制標準）" />
          </div>
          <div class="text-caption text-grey-7 q-mt-xs">
            X 軸：發生可能性 Likelihood (1–5) · Y 軸：嚴重度 Severity (1–5) · 風險值 R = L × S。點擊任一矩陣格即可篩選對應案件。
          </div>
        </div>

        <div class="col-12 col-md-auto">
          <q-btn-toggle
            :model-value="store.matrixMode"
            dense
            no-caps
            unelevated
            toggle-color="primary"
            color="grey-2"
            text-color="grey-8"
            :options="[
              { label: '改善前風險（初始評估）', value: 'before' },
              { label: '已驗證改善後風險', value: 'verified_after' },
            ]"
            @update:model-value="store.setMatrixMode($event)"
          />
        </div>
      </div>

      <!-- Honest Unverified Cases Callout when viewing Verified Post-Improvement Matrix -->
      <div
        v-if="store.matrixMode === 'verified_after' && store.unverifiedCases.length > 0"
        class="q-pa-sm q-px-md rounded-borders bg-amber-1 text-amber-10 q-mb-md row items-center justify-between q-col-gutter-sm"
        style="border: 1px solid #fde68a"
      >
        <div class="col text-caption">
          <q-icon name="info" size="16px" class="q-mr-xs" />
          <b>尚未完成複評之案件（{{ store.unverifiedCases.length }} 件）未列入已驗證降險統計：</b>
          {{ store.unverifiedCases.map((c) => `${c.caseNo} ${c.workItem}`).join('、') }}。
          須經人工重新評估並驗證通過後，始納入已驗證改善後矩陣。
        </div>
      </div>

      <!-- Responsive Matrix Wrapper -->
      <div class="ss-matrix-scroll">
        <div class="ss-matrix-layout">
          <div class="ss-y-axis-label">嚴重度 Severity (S)</div>

          <div class="ss-matrix-table-wrap">
            <div class="ss-matrix-grid">
              <!-- 5 Rows: Severity 5 down to 1 -->
              <template v-for="(row, rIdx) in store.matrixGrid" :key="`s-row-${5 - rIdx}`">
                <div class="ss-y-tick">
                  <div class="text-weight-bold text-grey-9">S{{ 5 - rIdx }}</div>
                  <div class="text-caption text-grey-6 gt-xs">{{ severityShortLabel(5 - rIdx) }}</div>
                </div>

                <button
                  v-for="cell in row"
                  :key="`cell-${cell.severity}-${cell.likelihood}`"
                  type="button"
                  class="ss-matrix-cell"
                  :class="{
                    'ss-cell-selected':
                      store.selectedCell?.likelihood === cell.likelihood &&
                      store.selectedCell?.severity === cell.severity,
                    'ss-cell-has-cases': cell.count > 0,
                  }"
                  :style="{
                    backgroundColor: cell.bg,
                    borderColor: cell.color,
                    color: cell.textColor,
                  }"
                  @click="onCellClick(cell)"
                >
                  <div class="row items-center justify-between no-wrap full-width">
                    <span class="ss-cell-score ss-mono">R={{ cell.score }}</span>
                    <span class="ss-cell-coord ss-mono">L{{ cell.likelihood }}×S{{ cell.severity }}</span>
                  </div>
                  <div class="ss-cell-count q-mt-xs">
                    <span v-if="cell.count > 0" class="ss-count-pill" :style="{ backgroundColor: cell.color }">
                      {{ cell.count }} 件
                    </span>
                    <span v-else class="text-caption" style="opacity: 0.55">0 件</span>
                  </div>
                </button>
              </template>

              <!-- Bottom X-axis ticks -->
              <div />
              <div v-for="l in 5" :key="`x-tick-${l}`" class="ss-x-tick">
                <div class="text-weight-bold text-grey-9">L{{ l }}</div>
                <div class="text-caption text-grey-6 gt-xs">{{ likelihoodShortLabel(l) }}</div>
              </div>
            </div>

            <div class="text-center text-caption text-weight-bold text-grey-7 q-mt-xs">
              發生可能性 Likelihood (L) →
            </div>
          </div>
        </div>
      </div>

      <!-- Legend Bar -->
      <div class="row items-center justify-between q-col-gutter-sm q-mt-md q-pt-sm" style="border-top: 1px solid #e2e8f0">
        <div class="col-auto row items-center q-gutter-md text-caption text-grey-8">
          <span
            v-for="th in store.matrixConfig?.thresholds || []"
            :key="th.level"
            class="row items-center q-gutter-xs"
          >
            <span class="ss-legend-box" :style="{ backgroundColor: th.color }" />
            <b>{{ th.label }}</b> ({{ th.min }}–{{ th.max }})
          </span>
        </div>
        <div v-if="store.selectedCell" class="col-auto row items-center q-gutter-xs">
          <q-chip dense color="primary" text-color="white" icon="filter_alt">
            已篩選 L{{ store.selectedCell.likelihood }} × S{{ store.selectedCell.severity }}（R={{
              store.selectedCell.likelihood * store.selectedCell.severity
            }}）· {{ store.casesInSelectedCell.length }} 件
          </q-chip>
          <q-btn
            flat
            dense
            size="sm"
            color="primary"
            icon-right="arrow_forward"
            label="前往案件紀錄檢視"
            @click="emit('go-to-cases')"
          />
          <q-btn flat dense size="sm" color="grey-7" label="清除篩選" @click="store.clearSelectedCell()" />
        </div>
      </div>

      <!-- Inline Preview of Cases in Selected Cell -->
      <div
        v-if="store.selectedCell"
        class="q-mt-md q-pa-sm rounded-borders bg-grey-1"
        style="border: 1px solid #cbd5e1"
      >
        <div class="text-caption text-weight-bold text-grey-9 q-mb-xs">
          矩陣格 L{{ store.selectedCell.likelihood }} × S{{ store.selectedCell.severity }} 對應案件（{{
            store.matrixMode === 'before' ? '改善前' : '已驗證改善後'
          }}）：
        </div>
        <div v-if="store.casesInSelectedCell.length === 0" class="text-caption text-grey-6">
          此風險格目前無對應案件。
        </div>
        <div v-else class="row q-col-gutter-sm">
          <div v-for="c in store.casesInSelectedCell" :key="c.id" class="col-12 col-md-6">
            <div
              class="bg-white q-pa-sm rounded-borders cursor-pointer row items-center justify-between"
              style="border: 1px solid #e2e8f0"
              @click="emit('view-case', c.id)"
            >
              <div class="col overflow-hidden q-pr-sm">
                <div class="text-body2 text-weight-bold text-grey-9 ellipsis">
                  {{ c.caseNo }} · {{ c.workItem }}
                </div>
                <div class="text-caption text-grey-7 ellipsis">
                  {{ c.zoneName }} · {{ c.contractorName }}
                </div>
              </div>
              <div class="col-auto row items-center q-gutter-xs">
                <q-badge
                  :color="RISK_CASE_STATUS_LABELS[c.caseStatus].color"
                  :label="RISK_CASE_STATUS_LABELS[c.caseStatus].label"
                />
                <q-icon name="chevron_right" color="grey-6" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Bottom Analytics Row: 2 Dynamic ECharts Visualizations -->
    <div class="row q-col-gutter-md">
      <div class="col-12 col-lg-6">
        <div class="ss-card q-pa-md full-height">
          <div class="ss-section-title q-mb-xs">風險等級分布長條圖（目前有效風險）</div>
          <div class="text-caption text-grey-6 q-mb-sm">
            未複評案件維持計入初始風險等級，確保工地風險不低估
          </div>
          <EChartBox :option="currentLevelBarOption" height="250px" />
        </div>
      </div>

      <div class="col-12 col-lg-6">
        <div class="ss-card q-pa-md full-height">
          <div class="ss-section-title q-mb-xs">改善前後風險分布比較圖</div>
          <div class="text-caption text-grey-6 q-mb-sm">
            比較全部案件初始評估 vs 已完成複評驗證後之整體風險分布
          </div>
          <EChartBox :option="beforeAfterCompareOption" height="250px" />
        </div>
      </div>
    </div>

    <!-- High & Critical Risk Priority Cases Table -->
    <div class="ss-card q-pa-md">
      <div class="row items-center justify-between q-mb-sm q-col-gutter-xs">
        <div class="col-auto">
          <div class="ss-section-title">極高與高風險優先追蹤案件（{{ store.highRiskCases.length }} 件）</div>
          <div class="text-caption text-grey-6">
            包含尚未改善、改善中、待複評以及複評後仍具高殘餘風險之案件
          </div>
        </div>
        <div class="col-auto">
          <q-btn flat dense color="primary" icon-right="arrow_forward" label="查看全部案件紀錄" @click="emit('go-to-cases')" />
        </div>
      </div>

      <q-markup-table flat bordered dense separator="horizontal">
        <thead>
          <tr class="bg-grey-1 text-grey-8">
            <th class="text-left">案件編號／作業項目</th>
            <th class="text-left">工區與承攬商</th>
            <th class="text-center">改善前 R</th>
            <th class="text-center">已驗證改善後 R</th>
            <th class="text-center">狀態</th>
            <th class="text-center">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="c in store.highRiskCases" :key="c.id">
            <td>
              <div class="text-weight-bold text-grey-9">{{ c.caseNo }} · {{ c.workItem }}</div>
              <div class="text-caption text-grey-7">{{ c.hazardType }}</div>
            </td>
            <td>
              <div class="text-body2 text-grey-9">{{ c.zoneName }}</div>
              <div class="text-caption text-grey-6">{{ c.contractorName }}</div>
            </td>
            <td class="text-center">
              <q-badge
                v-if="c.initialAssessment"
                :style="{ backgroundColor: RISK_LEVEL_META[c.initialAssessment.riskLevel].color }"
                :label="`R=${c.initialAssessment.riskScore} (${RISK_LEVEL_META[c.initialAssessment.riskLevel].label})`"
              />
            </td>
            <td class="text-center">
              <q-badge
                v-if="c.verifiedPostAssessment"
                :style="{ backgroundColor: RISK_LEVEL_META[c.verifiedPostAssessment.riskLevel].color }"
                :label="`R=${c.verifiedPostAssessment.riskScore} (${RISK_LEVEL_META[c.verifiedPostAssessment.riskLevel].label})`"
              />
              <q-badge
                v-else-if="c.pendingAssessment"
                outline
                color="amber-9"
                :label="`待複評（自評 R=${c.pendingAssessment.riskScore}）`"
              />
              <span v-else class="text-caption text-grey-6">尚未複評</span>
            </td>
            <td class="text-center">
              <q-badge
                :color="RISK_CASE_STATUS_LABELS[c.caseStatus].color"
                :label="RISK_CASE_STATUS_LABELS[c.caseStatus].label"
              />
            </td>
            <td class="text-center">
              <q-btn flat dense size="sm" color="primary" label="詳情" @click="emit('view-case', c.id)" />
              <q-btn
                flat
                dense
                size="sm"
                color="teal-8"
                icon="gavel"
                label="查法規"
                @click="emit('lookup-law', c.id)"
              />
            </td>
          </tr>
        </tbody>
      </q-markup-table>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { EChartsOption } from 'echarts';
import {
  RISK_CASE_STATUS_LABELS,
  RISK_LEVEL_META,
} from '@/types/riskAssessment';
import { useRiskAssessmentStore, type MatrixCellData } from '@/stores/riskAssessmentStore';
import EChartBox from '@/components/charts/EChartBox.vue';

const emit = defineEmits<{
  (e: 'view-case', caseId: string): void;
  (e: 'lookup-law', caseId: string): void;
  (e: 'go-to-cases'): void;
}>();

const store = useRiskAssessmentStore();

function onCellClick(cell: MatrixCellData) {
  store.selectMatrixCell(cell.likelihood, cell.severity);
}

function likelihoodShortLabel(score: number): string {
  const labels = ['', '極低', '低', '中', '高', '極高'];
  return labels[score] || '';
}

function severityShortLabel(score: number): string {
  const labels = ['', '輕微', '次要', '中度', '嚴重', '災難'];
  return labels[score] || '';
}

const currentLevelBarOption = computed<EChartsOption>(() => {
  const dist = store.riskDistribution.effectiveCurrentCounts;
  return {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    grid: { left: 36, right: 20, top: 20, bottom: 32 },
    xAxis: {
      type: 'category',
      data: ['低風險 (1-4)', '中風險 (5-9)', '高風險 (10-16)', '極高風險 (17-25)'],
      axisLabel: { color: '#334155', fontSize: 11 },
    },
    yAxis: {
      type: 'value',
      minInterval: 1,
      axisLabel: { color: '#64748b' },
    },
    series: [
      {
        name: '案件數',
        type: 'bar',
        barWidth: '46%',
        data: [
          { value: dist.LOW, itemStyle: { color: '#15803D', borderRadius: [4, 4, 0, 0] } },
          { value: dist.MEDIUM, itemStyle: { color: '#CA8A04', borderRadius: [4, 4, 0, 0] } },
          { value: dist.HIGH, itemStyle: { color: '#EA580C', borderRadius: [4, 4, 0, 0] } },
          { value: dist.CRITICAL, itemStyle: { color: '#DC2626', borderRadius: [4, 4, 0, 0] } },
        ],
        label: { show: true, position: 'top', color: '#0f172a', fontWeight: 'bold' },
      },
    ],
  };
});

const beforeAfterCompareOption = computed<EChartsOption>(() => {
  const before = store.riskDistribution.beforeCounts;
  const effAfter = store.riskDistribution.effectiveCurrentCounts;
  return {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    legend: { top: 0, textStyle: { color: '#334155', fontSize: 12 } },
    grid: { left: 36, right: 20, top: 34, bottom: 32 },
    xAxis: {
      type: 'category',
      data: ['低風險', '中風險', '高風險', '極高風險'],
      axisLabel: { color: '#334155', fontSize: 12 },
    },
    yAxis: {
      type: 'value',
      minInterval: 1,
      axisLabel: { color: '#64748b' },
    },
    series: [
      {
        name: '改善前（初始評估）',
        type: 'bar',
        data: [before.LOW, before.MEDIUM, before.HIGH, before.CRITICAL],
        itemStyle: { color: '#64748B', borderRadius: [4, 4, 0, 0] },
      },
      {
        name: '目前有效（含未複評維持原風險）',
        type: 'bar',
        data: [effAfter.LOW, effAfter.MEDIUM, effAfter.HIGH, effAfter.CRITICAL],
        itemStyle: { color: '#0F766E', borderRadius: [4, 4, 0, 0] },
      },
    ],
  };
});
</script>

<style scoped>
.ss-kpi-critical {
  border-top: 3px solid #dc2626;
}
.ss-kpi-warn {
  border-top: 3px solid #d97706;
}
.ss-kpi-ok {
  border-top: 3px solid #15803d;
}
.ss-matrix-scroll {
  overflow-x: auto;
  padding-bottom: 4px;
}
.ss-matrix-layout {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 540px;
}
.ss-y-axis-label {
  writing-mode: vertical-rl;
  transform: rotate(180deg);
  font-size: 12px;
  font-weight: 700;
  color: #475569;
  letter-spacing: 0.06em;
  flex-shrink: 0;
}
.ss-matrix-table-wrap {
  flex: 1;
}
.ss-matrix-grid {
  display: grid;
  grid-template-columns: 62px repeat(5, minmax(84px, 1fr));
  gap: 6px;
  align-items: stretch;
}
.ss-y-tick {
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: flex-end;
  padding-right: 6px;
  font-size: 12px;
}
.ss-x-tick {
  text-align: center;
  padding-top: 4px;
  font-size: 12px;
}
.ss-matrix-cell {
  border: 1.5px solid;
  border-radius: 8px;
  padding: 8px 10px;
  min-height: 68px;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  align-items: flex-start;
  transition: transform 0.14s ease, box-shadow 0.14s ease;
  text-align: left;
}
.ss-matrix-cell:hover {
  transform: translateY(-1px);
  box-shadow: 0 4px 10px rgba(15, 31, 56, 0.12);
}
.ss-cell-selected {
  outline: 3px solid #0f1f38;
  outline-offset: 1px;
  box-shadow: 0 0 0 4px rgba(15, 118, 110, 0.2);
}
.ss-cell-score {
  font-size: 13px;
  font-weight: 800;
}
.ss-cell-coord {
  font-size: 10px;
  opacity: 0.72;
}
.ss-cell-count {
  width: 100%;
  display: flex;
  justify-content: flex-end;
}
.ss-count-pill {
  color: #ffffff;
  font-size: 11px;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 999px;
}
.ss-legend-box {
  width: 12px;
  height: 12px;
  border-radius: 3px;
  display: inline-block;
}
</style>

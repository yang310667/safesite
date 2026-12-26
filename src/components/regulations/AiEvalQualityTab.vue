<template>
  <div class="ss-eval-tab q-gutter-md">
    <!-- Top Data Integrity & Mode Bar -->
    <div class="ss-card q-pa-md">
      <div class="row items-center justify-between q-col-gutter-sm">
        <div class="col-12 col-md">
          <div class="row items-center q-gutter-xs">
            <div class="text-subtitle1 text-weight-bold text-grey-9">
              AI 工安法規問答品質評測（量化驗證與回歸監控）
            </div>
            <q-badge
              outline
              color="primary"
              :label="`題庫 ${overview?.bankSummary.totalCases ?? 60} 題（核心回歸 ${overview?.bankSummary.quickRegressionCases ?? 15} 題）`"
            />
            <q-badge
              v-if="activeRun?.isSimulated"
              color="amber-9"
              label="模擬基線展示（已與正式實測隔離）"
            />
            <q-badge
              v-else-if="activeRun"
              color="positive"
              label="真實系統實測紀錄"
            />
          </div>
          <div class="text-caption text-grey-7 q-mt-xs">
            採五維度動態權重正規化（法規引用 25 / 數值單位 25 / 適用條件與例外 20 / 施行版本 20 / 清晰度 10）與 7 項重大錯誤一票否決制；模擬基線資料嚴格隔離，絕不混入正式通過率。
          </div>
        </div>
        <div class="col-12 col-md-auto row items-center q-gutter-xs">
          <q-btn-toggle
            v-model="dataTrack"
            dense
            no-caps
            unelevated
            size="sm"
            toggle-color="primary"
            color="grey-2"
            text-color="grey-8"
            :options="[
              { label: `真實實測 (${overview?.realRuns.length ?? 0})`, value: 'real' },
              { label: `模擬歷史基線 (${overview?.simulatedRuns.length ?? 0})`, value: 'simulated' },
              { label: `題庫檢視 (${overview?.bankSummary.totalCases ?? 60})`, value: 'bank' },
            ]"
          />
          <q-btn
            flat
            dense
            size="sm"
            color="primary"
            icon="refresh"
            label="重新整理"
            :loading="loading"
            @click="loadOverview"
          />
        </div>
      </div>
    </div>

    <div v-if="loading && !overview" class="ss-card q-pa-xl text-center">
      <q-spinner color="primary" size="36px" />
      <div class="text-body2 text-grey-7 q-mt-sm">載入評測題庫與歷史實測資料...</div>
    </div>

    <div v-else-if="loadError" class="ss-card q-pa-md ss-error-border">
      <div class="text-subtitle2 text-negative text-weight-bold">無法取得 AI 評測資料</div>
      <div class="text-body2 text-grey-8 q-mt-xs">{{ loadError }}</div>
    </div>

    <!-- =============================================================== -->
    <!-- TRACK: TEST BANK DIRECTORY (60 OFFICIAL CASES)                  -->
    <!-- =============================================================== -->
    <template v-else-if="dataTrack === 'bank'">
      <div class="ss-card q-pa-md">
        <div class="row items-center justify-between q-col-gutter-sm q-mb-md">
          <div class="col-12 col-md-4">
            <q-select
              v-model="bankCategoryFilter"
              :options="bankCategoryOptions"
              emit-value
              map-options
              outlined
              dense
              label="篩選工安主題分類"
            />
          </div>
          <div class="col-12 col-md-auto row items-center q-gutter-sm">
            <q-toggle v-model="bankQuickOnly" dense color="primary" label="僅顯示 15 題核心回歸" />
            <span class="text-caption text-grey-7">
              共 {{ filteredBankCases.length }} 題 · 官方核對
              {{ overview?.bankSummary.reviewStatusCounts?.MOJ_OFFICIAL_VERIFIED ?? 0 }} 題 · 待人工審核
              {{ overview?.bankSummary.reviewStatusCounts?.PENDING_HUMAN_REVIEW ?? 0 }} 題
            </span>
          </div>
        </div>

        <q-table
          flat
          bordered
          dense
          row-key="id"
          :rows="filteredBankCases"
          :columns="bankColumns"
          :pagination="{ rowsPerPage: 15 }"
          wrap-cells
        >
          <template #body-cell-id="props">
            <q-td :props="props">
              <span class="ss-mono text-weight-bold">{{ props.row.id }}</span>
              <q-badge
                v-if="props.row.isQuickRegression"
                outline
                color="primary"
                class="q-ml-xs"
                label="核心回歸"
              />
            </q-td>
          </template>
          <template #body-cell-reviewStatus="props">
            <q-td :props="props">
              <q-badge
                :color="reviewStatusColor(props.row.reviewStatus)"
                :label="reviewStatusLabel(props.row.reviewStatus)"
              />
            </q-td>
          </template>
          <template #body-cell-officialSourceUrl="props">
            <q-td :props="props">
              <q-btn
                flat
                dense
                size="xs"
                color="primary"
                icon="open_in_new"
                label="官方條文"
                :href="props.row.officialSourceUrl"
                target="_blank"
              />
            </q-td>
          </template>
        </q-table>
      </div>
    </template>

    <!-- =============================================================== -->
    <!-- TRACK: REAL EVALUATION OR ISOLATED SIMULATED BASELINE           -->
    <!-- =============================================================== -->
    <template v-else>
      <div
        v-if="dataTrack === 'simulated'"
        class="ss-card q-pa-sm q-px-md ss-warn-banner text-caption text-amber-10"
      >
        <b>模擬歷史基線模式：</b>以下為預載之演進示範資料（<code>is_simulated = 1</code>），僅供檢視版本趨勢圖表與介面操作，已與真實實測統計完全隔離。
      </div>

      <div
        v-if="!activeRun"
        class="ss-card q-pa-lg text-center text-grey-7"
      >
        <q-icon name="science" size="36px" color="grey-5" />
        <div class="text-subtitle2 q-mt-sm">目前尚無此類別的評測執行紀錄</div>
        <div class="text-caption q-mt-xs">請切換至另一個分類，或由授權管理員透過下方控制台執行評測。</div>
      </div>

      <template v-else>
        <!-- A. Compact Structured Quality Summary (Focused metrics, zero decorative clutter) -->
        <div class="ss-card q-pa-md">
          <div class="row items-center justify-between q-col-gutter-sm q-mb-sm">
            <div class="col-12 col-md">
              <div class="text-subtitle2 text-weight-bold text-grey-9">
                A. 品質總覽 — {{ activeRun.runLabel }}
              </div>
              <div class="text-caption text-grey-6 ss-mono">
                ID: {{ activeRun.id }} · 模型: {{ activeRun.llmModel }} · Prompt: {{ activeRun.promptVersion }} · 檢索: {{ activeRun.retrievalStrategyVersion }} · 執行時間: {{ formatDateTime(activeRun.startedAt) }}
              </div>
            </div>
            <div class="col-12 col-md-auto">
              <q-select
                v-model="selectedRunId"
                :options="selectableRunOptions"
                emit-value
                map-options
                outlined
                dense
                style="min-width: 260px"
                label="切換歷史評測批次（唯讀保留）"
                @update:model-value="loadRunDetail"
              />
            </div>
          </div>

          <div class="row q-col-gutter-sm ss-metric-strip q-mt-xs">
            <div class="col-6 col-sm-4 col-md-2">
              <div class="ss-metric-cell">
                <div class="text-caption text-grey-7">測試題數</div>
                <div class="text-h6 text-weight-bold text-grey-9">{{ activeRun.totalCases }} 題</div>
                <div class="text-caption text-grey-6">
                  通過 {{ activeRun.passedCases }} / 失敗 {{ activeRun.failedCases }} / 待核 {{ activeRun.needsReviewCases }}
                </div>
              </div>
            </div>
            <div class="col-6 col-sm-4 col-md-2">
              <div class="ss-metric-cell">
                <div class="text-caption text-grey-7">整體通過率</div>
                <div
                  class="text-h6 text-weight-bold"
                  :class="activeRun.passRate >= 80 ? 'text-positive' : activeRun.passRate >= 60 ? 'text-warning' : 'text-negative'"
                >
                  {{ activeRun.passRate.toFixed(1) }}%
                </div>
                <div class="text-caption text-grey-6">平均分數 {{ activeRun.avgScore.toFixed(1) }} / 100</div>
              </div>
            </div>
            <div class="col-6 col-sm-4 col-md-2">
              <div class="ss-metric-cell">
                <div class="text-caption text-grey-7">法規引用正確率</div>
                <div class="text-h6 text-weight-bold text-primary">
                  {{ activeRun.citationAccuracyRate.toFixed(1) }}%
                </div>
                <div class="text-caption text-grey-6">嚴格核對代碼與條號</div>
              </div>
            </div>
            <div class="col-6 col-sm-4 col-md-2">
              <div class="ss-metric-cell">
                <div class="text-caption text-grey-7">數值正確率</div>
                <div class="text-h6 text-weight-bold text-teal-9">
                  {{ activeRun.numericAccuracyRate.toFixed(1) }}%
                </div>
                <div class="text-caption text-grey-6">僅計含數值題目</div>
              </div>
            </div>
            <div class="col-6 col-sm-4 col-md-2">
              <div class="ss-metric-cell">
                <div class="text-caption text-grey-7">重大錯誤數</div>
                <div
                  class="text-h6 text-weight-bold"
                  :class="activeRun.criticalFailureCount === 0 ? 'text-positive' : 'text-negative'"
                >
                  {{ activeRun.criticalFailureCount }} 件
                </div>
                <div class="text-caption text-grey-6">命中任一項即判不通過</div>
              </div>
            </div>
            <div class="col-6 col-sm-4 col-md-2">
              <div class="ss-metric-cell">
                <div class="text-caption text-grey-7">平均 / P95 回應</div>
                <div class="text-h6 text-weight-bold text-grey-9">
                  {{ (activeRun.avgResponseMs / 1000).toFixed(2) }}s
                </div>
                <div class="text-caption text-grey-6">
                  P95 {{ (activeRun.p95ResponseMs / 1000).toFixed(2) }}s · ${{ activeRun.estimatedCostUsd.toFixed(4) }}
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- B. Category Accuracy Horizontal Bar & C. Historical Trend -->
        <div class="row q-col-gutter-md">
          <div class="col-12 col-lg-6">
            <div class="ss-card q-pa-md full-height">
              <div class="text-subtitle2 text-weight-bold text-grey-9 q-mb-xs">
                B. 分類正確率比較（橫向長條圖）
              </div>
              <div class="text-caption text-grey-6 q-mb-sm">
                依工安主題比較本次評測之通過率與法規引用正確率
              </div>
              <EChartBox v-if="activeCategoryStats.length > 0" :option="categoryBarOption" height="270px" />
              <div v-else class="text-caption text-grey-6 q-pa-md">尚無分類明細資料</div>
            </div>
          </div>

          <div class="col-12 col-lg-6">
            <div class="ss-card q-pa-md full-height">
              <div class="text-subtitle2 text-weight-bold text-grey-9 q-mb-xs">
                C. 歷史測試趨勢（通過率與重大錯誤數）
              </div>
              <div class="text-caption text-grey-6 q-mb-sm">
                僅統計目前所選軌道（{{ dataTrack === 'real' ? '真實實測紀錄' : '模擬歷史基線' }}），兩者絕不混算
              </div>
              <EChartBox v-if="currentTrackRuns.length > 0" :option="trendChartOption" height="270px" />
              <div v-else class="text-caption text-grey-6 q-pa-md">尚無歷史趨勢資料</div>
            </div>
          </div>
        </div>

        <!-- D. Case-by-Case Test Results & Error Analysis -->
        <div class="ss-card q-pa-md">
          <div class="row items-center justify-between q-col-gutter-sm q-mb-sm">
            <div class="col-12 col-md-auto">
              <div class="text-subtitle2 text-weight-bold text-grey-9">
                D. 測試案件明細與錯誤分析（共 {{ filteredResults.length }} 題）
              </div>
            </div>
            <div class="col-12 col-md-auto row items-center q-gutter-xs">
              <q-btn-toggle
                v-model="outcomeFilter"
                dense
                no-caps
                unelevated
                size="xs"
                toggle-color="primary"
                color="grey-2"
                text-color="grey-8"
                :options="[
                  { label: '全部', value: 'ALL' },
                  { label: '未通過', value: 'FAIL' },
                  { label: '待人工審核', value: 'NEEDS_HUMAN_REVIEW' },
                  { label: '通過', value: 'PASS' },
                ]"
              />
              <q-select
                v-model="resultCategoryFilter"
                :options="resultCategoryOptions"
                emit-value
                map-options
                outlined
                dense
                style="min-width: 180px"
                label="篩選主題"
              />
            </div>
          </div>

          <q-table
            flat
            bordered
            dense
            row-key="id"
            :rows="filteredResults"
            :columns="resultColumns"
            :loading="detailLoading"
            :pagination="{ rowsPerPage: 15 }"
            wrap-cells
          >
            <template #body-cell-caseId="props">
              <q-td :props="props">
                <div class="ss-mono text-weight-bold">{{ props.row.caseId }}</div>
                <div class="text-caption text-grey-6">{{ props.row.asOfDate }}</div>
              </q-td>
            </template>

            <template #body-cell-outcome="props">
              <q-td :props="props">
                <q-badge
                  :color="outcomeColor(props.row.outcome)"
                  :label="outcomeLabel(props.row.outcome)"
                />
                <div v-if="props.row.criticalFailures.length > 0" class="q-mt-xs">
                  <q-badge
                    v-for="cf in props.row.criticalFailures"
                    :key="cf.code"
                    outline
                    color="negative"
                    class="q-mr-xs q-mb-xs"
                    :label="cf.label"
                  />
                </div>
              </q-td>
            </template>

            <template #body-cell-totalScore="props">
              <q-td :props="props">
                <span class="text-weight-bold ss-mono">{{ props.row.totalScore.toFixed(1) }}</span>
                <div class="text-caption text-grey-6 ss-mono">
                  {{ props.row.responseTimeMs }} ms
                </div>
              </q-td>
            </template>

            <template #body-cell-actualCitations="props">
              <q-td :props="props">
                <div class="text-caption ss-mono">
                  {{ props.row.actualCitations.length ? props.row.actualCitations.join(', ') : '（無引用／拒答）' }}
                </div>
              </q-td>
            </template>

            <template #body-cell-failureReasons="props">
              <q-td :props="props">
                <div v-if="props.row.failureReasons.length" class="text-caption text-negative">
                  {{ props.row.failureReasons.join('；') }}
                </div>
                <div v-else class="text-caption text-grey-6">無異常</div>
                <div class="text-caption text-grey-8 q-mt-xs">
                  建議：{{ props.row.improvementSuggestion }}
                </div>
              </q-td>
            </template>

            <template #body-cell-actions="props">
              <q-td :props="props">
                <q-btn
                  flat
                  dense
                  size="sm"
                  color="primary"
                  icon="visibility"
                  label="詳情"
                  @click="inspectResult(props.row)"
                />
              </q-td>
            </template>
          </q-table>
        </div>

        <!-- E. Immutable Run History + Admin-Protected Execution Control -->
        <div class="row q-col-gutter-md">
          <div class="col-12 col-lg-7">
            <div class="ss-card q-pa-md full-height">
              <div class="text-subtitle2 text-weight-bold text-grey-9 q-mb-xs">
                E. 歷史批次測試紀錄（唯讀保存，不覆蓋歷史）
              </div>
              <q-list bordered separator class="rounded-borders">
                <q-item
                  v-for="r in currentTrackRuns"
                  :key="r.id"
                  clickable
                  :active="r.id === selectedRunId"
                  active-class="bg-teal-1"
                  @click="selectRun(r.id)"
                >
                  <q-item-section>
                    <q-item-label class="text-weight-bold text-grey-9">
                      {{ r.runLabel }}
                      <q-badge
                        v-if="r.isSimulated"
                        outline
                        color="amber-9"
                        class="q-ml-xs"
                        label="模擬基線"
                      />
                      <q-badge
                        v-else
                        outline
                        color="positive"
                        class="q-ml-xs"
                        label="真實實測"
                      />
                    </q-item-label>
                    <q-item-label caption class="ss-mono">
                      {{ r.id }} · {{ r.llmModel }} · {{ r.totalCases }} 題 · {{ formatDateTime(r.startedAt) }}
                    </q-item-label>
                  </q-item-section>
                  <q-item-section side>
                    <div class="text-right">
                      <div class="text-body2 text-weight-bold text-primary">
                        通過率 {{ r.passRate.toFixed(1) }}%
                      </div>
                      <div class="text-caption text-grey-7">
                        均分 {{ r.avgScore.toFixed(1) }} · 重大錯誤 {{ r.criticalFailureCount }}
                      </div>
                    </div>
                  </q-item-section>
                </q-item>
              </q-list>
            </div>
          </div>

          <div class="col-12 col-lg-5">
            <div class="ss-card q-pa-md full-height">
              <div class="row items-center justify-between q-mb-xs">
                <div class="text-subtitle2 text-weight-bold text-grey-9">
                  受保護之批次評測觸發（管理員專用）
                </div>
                <q-badge
                  :color="overview?.adminAuthConfigured ? 'positive' : 'blue-grey-7'"
                  :label="overview?.adminAuthConfigured ? '已啟用金鑰驗證' : '公開展示唯讀保護中'"
                />
              </div>
              <div class="text-caption text-grey-7 q-mb-sm">
                為防止公開匿名訪客觸發大量付費 LLM 呼叫，批次執行端點 <code>POST /api/eval/runs/execute</code> 強制驗證 Cloudflare Secret <code>ADMIN_API_TOKEN</code>（併發上限 2、重試上限 1）。
              </div>
              <div class="text-caption text-grey-7 q-mb-sm bg-grey-1 q-pa-sm rounded-borders">
                成本估算（{{ overview?.costEstimates.model ?? 'gpt-4o-mini' }}）：15 題核心回歸約
                <b>${{ overview?.costEstimates.quickRegression15Usd ?? 0.008 }} USD</b>；完整 60 題約
                <b>${{ overview?.costEstimates.fullBank60Usd ?? 0.032 }} USD</b>。
              </div>

              <div class="q-gutter-sm">
                <q-select
                  v-model="execScope"
                  :options="[
                    { label: '核心快速回歸（15 題）', value: 'QUICK_REGRESSION' },
                    { label: '依主題分類測試', value: 'CATEGORY' },
                    { label: '單題即時驗證', value: 'SINGLE' },
                    { label: '完整題庫批次（首 15 題切片）', value: 'FULL_BANK' },
                  ]"
                  emit-value
                  map-options
                  outlined
                  dense
                  label="測試範圍"
                />
                <q-select
                  v-if="execScope === 'CATEGORY'"
                  v-model="execCategory"
                  :options="bankCategoryOptions.filter((o) => o.value)"
                  emit-value
                  map-options
                  outlined
                  dense
                  label="選擇測試分類"
                />
                <q-input
                  v-if="execScope === 'SINGLE'"
                  v-model="execCaseId"
                  outlined
                  dense
                  label="題目 ID（例如 EQ-01）"
                />
                <q-input
                  v-model="adminTokenInput"
                  type="password"
                  outlined
                  dense
                  label="管理員治理金鑰（Bearer Token）"
                  hint="未設定線上 ADMIN_API_TOKEN 時將依安全原則拒絕執行（HTTP 503）"
                />
                <q-btn
                  unelevated
                  color="primary"
                  icon="play_arrow"
                  label="執行真實評測批次"
                  class="full-width"
                  :loading="executing"
                  :disable="!adminTokenInput.trim()"
                  @click="triggerAdminRun"
                />
              </div>
            </div>
          </div>
        </div>
      </template>
    </template>

    <!-- Case Detail Inspector Dialog -->
    <q-dialog v-model="inspectorOpen">
      <q-card style="width: 820px; max-width: 95vw">
        <q-card-section class="row items-center justify-between bg-grey-1">
          <div>
            <div class="text-subtitle1 text-weight-bold text-grey-9">
              {{ inspectedResult?.caseId }} — {{ inspectedResult?.category }}
            </div>
            <div class="text-caption text-grey-7 ss-mono">
              查詢基準日 {{ inspectedResult?.asOfDate }} · 模式 {{ inspectedResult?.queryMode || 'current' }} · 回應 {{ inspectedResult?.responseTimeMs }} ms
            </div>
          </div>
          <q-btn flat round dense icon="close" v-close-popup />
        </q-card-section>

        <q-card-section v-if="inspectedResult" class="q-gutter-md scroll" style="max-height: 74vh">
          <div>
            <div class="text-caption text-weight-bold text-grey-7">測試問題</div>
            <div class="text-body1 text-weight-medium text-grey-10">{{ inspectedResult.question }}</div>
          </div>

          <div class="row q-col-gutter-sm">
            <div class="col-12 col-md-6">
              <div class="q-pa-sm rounded-borders bg-teal-1">
                <div class="text-caption text-weight-bold text-teal-10">官方參考答案</div>
                <div class="text-body2 text-grey-9 q-mt-xs" style="white-space: pre-line">
                  {{ inspectedResult.officialAnswer || '（請見題庫說明）' }}
                </div>
              </div>
            </div>
            <div class="col-12 col-md-6">
              <div class="q-pa-sm rounded-borders bg-grey-1">
                <div class="text-caption text-weight-bold text-grey-9">
                  AI 實際回答（{{ inspectedResult.actualStatus }} / {{ inspectedResult.actualAnswerMode }}）
                </div>
                <div class="text-body2 text-grey-9 q-mt-xs" style="white-space: pre-line">
                  {{ inspectedResult.actualAnswer }}
                </div>
              </div>
            </div>
          </div>

          <!-- 5-Dimension Score & Dynamic Normalized Weights -->
          <div class="q-pa-sm rounded-borders" style="border: 1px solid #e2e8f0">
            <div class="text-caption text-weight-bold text-grey-8 q-mb-xs">
              五維度評分與動態權重正規化（總分：{{ inspectedResult.totalScore.toFixed(1) }} / 100）
            </div>
            <div class="row q-col-gutter-sm text-caption">
              <div class="col-6 col-sm">
                A. 法規引用：<b>{{ formatDim(inspectedResult.dimensionScores.citation, inspectedResult.normalizedWeights.citation) }}</b>
              </div>
              <div class="col-6 col-sm">
                B. 數值單位：<b>{{ formatDim(inspectedResult.dimensionScores.numeric, inspectedResult.normalizedWeights.numeric) }}</b>
              </div>
              <div class="col-6 col-sm">
                C. 條件例外：<b>{{ formatDim(inspectedResult.dimensionScores.conditions, inspectedResult.normalizedWeights.conditions) }}</b>
              </div>
              <div class="col-6 col-sm">
                D. 施行版本：<b>{{ formatDim(inspectedResult.dimensionScores.version, inspectedResult.normalizedWeights.version) }}</b>
              </div>
              <div class="col-6 col-sm">
                E. 清晰實用：<b>{{ formatDim(inspectedResult.dimensionScores.clarity, inspectedResult.normalizedWeights.clarity) }}</b>
              </div>
            </div>
          </div>

          <div v-if="inspectedResult.criticalFailures.length > 0" class="q-pa-sm rounded-borders bg-red-1">
            <div class="text-caption text-weight-bold text-negative">重大錯誤（強制不通過）</div>
            <ul class="q-my-xs q-pl-md text-body2 text-negative">
              <li v-for="cf in inspectedResult.criticalFailures" :key="cf.code">
                <b>{{ cf.label }}</b>：{{ cf.detail }}
              </li>
            </ul>
          </div>

          <div v-if="inspectedResult.failureReasons.length > 0">
            <div class="text-caption text-weight-bold text-grey-8">扣分／失敗原因</div>
            <ul class="q-my-xs q-pl-md text-body2 text-grey-9">
              <li v-for="r in inspectedResult.failureReasons" :key="r">{{ r }}</li>
            </ul>
          </div>

          <div class="q-pa-sm rounded-borders bg-amber-1">
            <div class="text-caption text-weight-bold text-amber-10">改善建議</div>
            <div class="text-body2 text-grey-9">{{ inspectedResult.improvementSuggestion }}</div>
          </div>
        </q-card-section>

        <q-card-actions align="between">
          <q-btn
            v-if="inspectedResult?.officialSourceUrl"
            flat
            color="primary"
            icon="open_in_new"
            label="前往全國法規資料庫"
            :href="inspectedResult.officialSourceUrl"
            target="_blank"
          />
          <q-btn flat color="grey-8" label="關閉" v-close-popup />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useQuasar, type QTableColumn } from 'quasar';
import type { EChartsOption } from 'echarts';
import EChartBox from '@/components/charts/EChartBox.vue';
import {
  regulationApiService,
  type EvalCaseItem,
  type EvalCategoryStat,
  type EvalOverviewResponse,
  type EvalResultDetailItem,
  type EvalRunItem,
} from '@/services/regulationApiService';
import { formatDateTime } from '@/utils/date';

const $q = useQuasar();

const loading = ref(false);
const detailLoading = ref(false);
const executing = ref(false);
const loadError = ref<string | null>(null);
const overview = ref<EvalOverviewResponse | null>(null);
const bankCases = ref<EvalCaseItem[]>([]);

const dataTrack = ref<'real' | 'simulated' | 'bank'>('real');
const selectedRunId = ref<string>('');
const activeRun = ref<EvalRunItem | null>(null);
const activeCategoryStats = ref<EvalCategoryStat[]>([]);
const activeResults = ref<EvalResultDetailItem[]>([]);

const outcomeFilter = ref<'ALL' | 'FAIL' | 'NEEDS_HUMAN_REVIEW' | 'PASS'>('ALL');
const resultCategoryFilter = ref<string>('');
const bankCategoryFilter = ref<string>('');
const bankQuickOnly = ref(false);

const inspectorOpen = ref(false);
const inspectedResult = ref<EvalResultDetailItem | null>(null);

// Admin execution controls
const execScope = ref<'SINGLE' | 'CATEGORY' | 'QUICK_REGRESSION' | 'FULL_BANK'>('QUICK_REGRESSION');
const execCategory = ref<string>('施工架與工作臺');
const execCaseId = ref<string>('EQ-01');
const adminTokenInput = ref<string>('');

const currentTrackRuns = computed<EvalRunItem[]>(() => {
  if (!overview.value) return [];
  return dataTrack.value === 'simulated' ? overview.value.simulatedRuns : overview.value.realRuns;
});

const selectableRunOptions = computed(() =>
  currentTrackRuns.value.map((r) => ({
    label: `${r.runLabel} (${r.passRate.toFixed(1)}%)`,
    value: r.id,
  }))
);

const bankCategoryOptions = computed(() => [
  { label: '全部分類', value: '' },
  ...(overview.value?.bankSummary.categories ?? []).map((c) => ({
    label: `${c.category} (${c.totalCases} 題)`,
    value: c.category,
  })),
]);

const resultCategoryOptions = computed(() => {
  const cats = Array.from(new Set(activeResults.value.map((r) => r.category)));
  return [{ label: '全部主題', value: '' }, ...cats.map((c) => ({ label: c, value: c }))];
});

const filteredResults = computed(() =>
  activeResults.value.filter((r) => {
    if (outcomeFilter.value !== 'ALL' && r.outcome !== outcomeFilter.value) return false;
    if (resultCategoryFilter.value && r.category !== resultCategoryFilter.value) return false;
    return true;
  })
);

const filteredBankCases = computed(() =>
  bankCases.value.filter((c) => {
    if (bankCategoryFilter.value && c.category !== bankCategoryFilter.value) return false;
    if (bankQuickOnly.value && !c.isQuickRegression) return false;
    return true;
  })
);

const categoryBarOption = computed<EChartsOption>(() => {
  const stats = activeCategoryStats.value;
  return {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    legend: { bottom: 0, textStyle: { fontSize: 11 } },
    grid: { left: 130, right: 24, top: 12, bottom: 32 },
    xAxis: { type: 'value', max: 100, axisLabel: { formatter: '{value}%' } },
    yAxis: {
      type: 'category',
      data: stats.map((s) => s.category),
      axisLabel: { fontSize: 11 },
    },
    series: [
      {
        name: '通過率',
        type: 'bar',
        data: stats.map((s) => s.passRate),
        itemStyle: { color: '#0F766E', borderRadius: [0, 4, 4, 0] },
      },
      {
        name: '引用正確率',
        type: 'bar',
        data: stats.map((s) => s.citationAccuracyRate),
        itemStyle: { color: '#2563EB', borderRadius: [0, 4, 4, 0] },
      },
    ],
  };
});

const trendChartOption = computed<EChartsOption>(() => {
  const ordered = [...currentTrackRuns.value].reverse();
  return {
    tooltip: { trigger: 'axis' },
    legend: { bottom: 0, textStyle: { fontSize: 11 } },
    grid: { left: 48, right: 48, top: 20, bottom: 44 },
    xAxis: {
      type: 'category',
      data: ordered.map((r) => r.runLabel.slice(0, 14)),
      axisLabel: { fontSize: 10, rotate: 12 },
    },
    yAxis: [
      { type: 'value', name: '通過率 %', max: 100, min: 0 },
      { type: 'value', name: '重大錯誤', minInterval: 1 },
    ],
    series: [
      {
        name: '通過率 (%)',
        type: 'line',
        yAxisIndex: 0,
        smooth: true,
        data: ordered.map((r) => r.passRate),
        itemStyle: { color: '#0F766E' },
      },
      {
        name: '重大錯誤數',
        type: 'bar',
        yAxisIndex: 1,
        barMaxWidth: 26,
        data: ordered.map((r) => r.criticalFailureCount),
        itemStyle: { color: '#DC2626', borderRadius: [3, 3, 0, 0] },
      },
    ],
  };
});

const resultColumns: QTableColumn<EvalResultDetailItem>[] = [
  { name: 'caseId', label: '題號／日期', field: 'caseId', align: 'left', style: 'width: 110px' },
  { name: 'category', label: '主題分類', field: 'category', align: 'left', style: 'width: 140px' },
  { name: 'question', label: '測試問題', field: 'question', align: 'left' },
  { name: 'outcome', label: '判定與重大錯誤', field: 'outcome', align: 'left', style: 'width: 150px' },
  { name: 'totalScore', label: '總分／延遲', field: 'totalScore', align: 'right', style: 'width: 100px' },
  { name: 'actualCitations', label: '實際引用', field: 'actualCitations', align: 'left', style: 'width: 160px' },
  { name: 'failureReasons', label: '錯誤原因與改善建議', field: 'failureReasons', align: 'left' },
  { name: 'actions', label: '操作', field: 'id', align: 'center', style: 'width: 76px' },
];

const bankColumns: QTableColumn<EvalCaseItem>[] = [
  { name: 'id', label: '題號', field: 'id', align: 'left', style: 'width: 120px' },
  { name: 'category', label: '主題分類', field: 'category', align: 'left', style: 'width: 150px' },
  { name: 'question', label: '測試問題', field: 'question', align: 'left' },
  { name: 'asOfDate', label: '基準日期', field: 'asOfDate', align: 'left', style: 'width: 105px' },
  { name: 'difficulty', label: '難度', field: 'difficulty', align: 'center', style: 'width: 80px' },
  { name: 'reviewStatus', label: '答案審核狀態', field: 'reviewStatus', align: 'left', style: 'width: 140px' },
  { name: 'officialSourceUrl', label: '官方來源', field: 'officialSourceUrl', align: 'center', style: 'width: 95px' },
];

function outcomeColor(outcome: string): string {
  if (outcome === 'PASS') return 'positive';
  if (outcome === 'NEEDS_HUMAN_REVIEW') return 'warning';
  return 'negative';
}

function outcomeLabel(outcome: string): string {
  if (outcome === 'PASS') return '通過';
  if (outcome === 'NEEDS_HUMAN_REVIEW') return '待人工審核';
  return '不通過';
}

function reviewStatusColor(st: string): string {
  if (st === 'EHS_HUMAN_VERIFIED') return 'positive';
  if (st === 'PENDING_HUMAN_REVIEW') return 'warning';
  return 'teal-8';
}

function reviewStatusLabel(st: string): string {
  if (st === 'EHS_HUMAN_VERIFIED') return '工安專家已審核';
  if (st === 'PENDING_HUMAN_REVIEW') return '待人工審核';
  return '官方條文核對';
}

function formatDim(score: number | null, weight: number): string {
  if (score === null || weight === 0) return 'N/A（已重配權重）';
  return `${score.toFixed(1)} / ${weight.toFixed(1)}`;
}

function inspectResult(row: EvalResultDetailItem) {
  inspectedResult.value = row;
  inspectorOpen.value = true;
}

async function loadRunDetail(runId: string) {
  if (!runId) return;
  detailLoading.value = true;
  try {
    const res = await regulationApiService.getEvalRunDetail(runId);
    activeRun.value = res.run;
    activeCategoryStats.value = res.categoryStats;
    activeResults.value = res.results;
  } catch (err) {
    $q.notify({
      type: 'negative',
      message: err instanceof Error ? err.message : '載入批次評測明細失敗',
    });
  } finally {
    detailLoading.value = false;
  }
}

function selectRun(runId: string) {
  selectedRunId.value = runId;
  void loadRunDetail(runId);
}

async function loadOverview() {
  loading.value = true;
  loadError.value = null;
  try {
    const [ov, caseRes] = await Promise.all([
      regulationApiService.getEvalOverview(),
      regulationApiService.getEvalCases(),
    ]);
    overview.value = ov;
    bankCases.value = caseRes.cases;

    // Default to REAL track if real runs exist; otherwise fall back clearly to simulated preview
    if (ov.realRuns.length > 0 && dataTrack.value === 'real') {
      selectedRunId.value = ov.realRuns[0].id;
      await loadRunDetail(ov.realRuns[0].id);
    } else if (ov.realRuns.length === 0 && ov.simulatedRuns.length > 0) {
      dataTrack.value = 'simulated';
      selectedRunId.value = ov.simulatedRuns[0].id;
      await loadRunDetail(ov.simulatedRuns[0].id);
    }
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : '載入 AI 評測資料失敗';
  } finally {
    loading.value = false;
  }
}

async function triggerAdminRun() {
  if (!adminTokenInput.value.trim()) return;
  executing.value = true;
  try {
    const res = await regulationApiService.executeEvalRun(adminTokenInput.value, {
      scope: execScope.value,
      category: execScope.value === 'CATEGORY' ? execCategory.value : undefined,
      caseId: execScope.value === 'SINGLE' ? execCaseId.value.trim() : undefined,
    });
    $q.notify({
      type: 'positive',
      message: `評測完成（${res.run.totalCases} 題 · 通過率 ${res.run.passRate}%）`,
    });
    dataTrack.value = 'real';
    await loadOverview();
    selectRun(res.run.id);
  } catch (err) {
    $q.notify({
      type: 'negative',
      message: err instanceof Error ? err.message : '觸發評測失敗',
    });
  } finally {
    executing.value = false;
  }
}

watch(dataTrack, (track) => {
  if (track === 'bank' || !overview.value) return;
  const list = track === 'simulated' ? overview.value.simulatedRuns : overview.value.realRuns;
  if (list.length > 0) {
    selectedRunId.value = list[0].id;
    void loadRunDetail(list[0].id);
  } else {
    selectedRunId.value = '';
    activeRun.value = null;
    activeCategoryStats.value = [];
    activeResults.value = [];
  }
});

onMounted(() => {
  void loadOverview();
});
</script>

<style scoped>
.ss-metric-cell {
  background-color: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  padding: 10px 12px;
  height: 100%;
}
.ss-warn-banner {
  background-color: #fffbeb;
  border-left: 3px solid #d97706;
}
.ss-error-border {
  border-left: 3px solid #dc2626;
}
</style>

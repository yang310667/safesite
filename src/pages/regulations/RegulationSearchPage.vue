<template>
  <div class="ss-page ss-reg-page">
    <PageHeader
      title="工安法規快查與知識庫 (AI Safety Regulation Lookup)"
      :subtitle="dynamicHeaderSubtitle"
    >
      <template #actions>
        <q-chip
          dense
          outline
          :color="backendOnline ? 'positive' : 'warning'"
          :icon="backendOnline ? 'cloud_done' : 'cloud_off'"
        >
          {{
            backendOnline
              ? `Worker + D1 已連線 (${healthInfo?.regulationsCount ?? 0} 部法規)`
              : '後端未連線'
          }}
        </q-chip>
        <q-chip
          v-if="backendOnline"
          dense
          outline
          :color="healthInfo?.llmConfigured ? 'primary' : 'blue-grey-7'"
          icon="verified"
        >
          {{ healthInfo?.llmConfigured ? 'RAG + LLM 輔助已啟用' : '規則驗證檢索模式（未設 LLM Key）' }}
        </q-chip>
      </template>
    </PageHeader>

    <!-- Focused 5-Tab Module Switch (No extra sidebar clutter!) -->
    <div class="ss-card q-px-md q-pt-xs q-mb-md">
      <q-tabs
        v-model="activeModuleTab"
        dense
        align="left"
        active-color="primary"
        indicator-color="primary"
        class="text-grey-7"
      >
        <q-tab name="lookup" icon="gavel" label="AI 法規與工安快查" />
        <q-tab name="kb" icon="menu_book" label="法規知識庫與條文" />
        <q-tab name="professional_kb" icon="auto_stories" label="工安專業知識庫" />
        <q-tab name="governance" icon="admin_panel_settings" label="審核與版本治理（管理員）" />
        <q-tab name="reforms" icon="new_releases" label="2027 職安新制" />
        <q-tab name="eval" icon="fact_check" label="AI 品質評測" />
      </q-tabs>
    </div>

    <KnowledgeBaseBrowserTab
      v-if="activeModuleTab === 'kb'"
      :target-article-id="kbTargetArticleId"
    />

    <ProfessionalKnowledgeTab
      v-else-if="activeModuleTab === 'professional_kb'"
      @ask-term="handleAskProfessionalTerm"
    />

    <RegulationGovernanceTab v-else-if="activeModuleTab === 'governance'" />

    <NewReforms2027Tab v-else-if="activeModuleTab === 'reforms'" @ask-reform="handleAskReform" />

    <AiEvalQualityTab v-else-if="activeModuleTab === 'eval'" />

    <template v-else>
      <!-- Main Professional Search Box -->
      <div class="ss-card q-pa-md q-mb-md">
        <div class="row q-col-gutter-sm items-end">
          <div class="col-12 col-sm">
            <q-input
              v-model="queryText"
              type="textarea"
              autogrow
              :rows="1"
              outlined
              dense
              clearable
              bg-color="white"
              maxlength="300"
              input-style="max-height: 120px; line-height: 1.5"
              placeholder="輸入工安規範、現場情境或條號（Enter 查詢、Shift+Enter 換行），例如：三公尺高的平台沒有護欄，但作業人員已穿安全帶..."
              @keydown.enter.exact.prevent="runSearch"
            >
              <template #prepend>
                <q-icon name="gavel" color="primary" />
              </template>
            </q-input>
          </div>
          <div class="col-auto">
            <q-btn
              unelevated
              color="primary"
              icon="search"
              label="查詢法規"
              :loading="searching"
              @click="runSearch"
            />
          </div>
          <div class="col-12 col-md-auto">
            <q-btn-toggle
              v-model="searchMode"
              dense
              no-caps
              unelevated
              toggle-color="secondary"
              color="grey-2"
              text-color="grey-8"
              :options="[
                { label: '結構化快查', value: 'ai' },
                { label: '原文全文檢索', value: 'raw' },
              ]"
            />
          </div>
        </div>

        <!-- Time-Aware Mode + Quick FAQ Chips -->
        <div class="row items-center justify-between q-col-gutter-xs q-mt-sm">
          <div class="col-12 col-lg row items-center q-gutter-xs">
            <span class="text-caption text-grey-7 q-mr-xs">常見查詢：</span>
            <q-chip
              v-for="faq in quickFaqs"
              :key="faq"
              clickable
              dense
              outline
              color="primary"
              size="sm"
              :label="faq"
              @click="triggerQuickQuery(faq)"
            />
          </div>
          <div class="col-12 col-lg-auto row items-center q-gutter-xs">
            <q-btn-toggle
              v-model="queryTimeMode"
              dense
              no-caps
              unelevated
              size="xs"
              toggle-color="amber-9"
              color="grey-2"
              text-color="grey-8"
              :options="[
                { label: '現行法規', value: 'current' },
                { label: '預告新制', value: 'upcoming' },
                { label: '新舊比較', value: 'compare' },
                { label: '指定日期', value: 'as_of_date' },
              ]"
            />
            <q-input
              v-if="queryTimeMode === 'as_of_date'"
              v-model="customAsOfDate"
              type="date"
              dense
              outlined
              bg-color="white"
              style="width: 148px"
              aria-label="指定查詢基準日期"
            />
          </div>
        </div>
      </div>

      <!-- Auto-collapsible Priority Topic Cards (Collapses automatically once a query returns!) -->
      <div class="q-mb-md">
        <div
          v-if="!topicsExpanded"
          class="ss-card q-px-md q-py-xs row items-center justify-between"
        >
          <div class="row items-center q-gutter-xs text-caption text-grey-7">
            <q-icon name="category" size="16px" color="primary" />
            <span>主題分類（已自動收合以聚焦回答）</span>
            <q-chip
              v-if="activeTopic"
              dense
              outline
              size="sm"
              color="primary"
              :label="activeTopic"
            />
          </div>
          <q-btn
            flat
            dense
            size="sm"
            color="primary"
            icon="expand_more"
            label="展開主題分類"
            @click="topicsExpanded = true"
          />
        </div>

        <div v-else>
          <div v-if="queryResult" class="row justify-end q-mb-xs">
            <q-btn
              flat
              dense
              size="sm"
              color="grey-7"
              icon="expand_less"
              label="收合主題分類"
              @click="topicsExpanded = false"
            />
          </div>
          <div class="row q-col-gutter-sm">
            <div v-for="topic in displayTopics" :key="topic.id" class="col-6 col-sm-4 col-lg-2">
              <div
                class="ss-card q-pa-sm full-height cursor-pointer ss-topic-card"
                :class="{ 'ss-topic-active': activeTopic === topic.id }"
                @click="selectTopic(topic)"
              >
                <div class="text-body2 text-weight-bold text-grey-9">{{ topic.label }}</div>
                <div class="text-caption text-grey-6 q-mt-xs ss-topic-desc">
                  {{ topic.articleCount ? `${topic.articleCount} 條相關 · ${topic.verifiedRequirementCount} 項規範` : topic.sampleQuery }}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- ======================================================= -->
      <!-- MODE A: STRUCTURED / AI VERIFIED REGULATION LOOKUP      -->
      <!-- ======================================================= -->
      <div v-if="searchMode === 'ai'">
        <div v-if="searching" class="ss-card q-pa-xl text-center">
          <q-spinner color="primary" size="36px" />
          <div class="text-body2 text-grey-7 q-mt-sm">正在檢索官方法規資料庫並進行數值與條號驗證...</div>
        </div>

        <!-- STATE: CLARIFICATION REQUIRED -->
        <div v-else-if="queryResult?.status === 'clarification_required'" class="ss-card q-pa-md q-mb-md">
          <div class="row items-center q-gutter-sm q-mb-sm">
            <q-icon name="help_outline" color="warning" size="22px" />
            <div class="text-subtitle1 text-weight-bold text-grey-9">請進一步確認您想查詢的規格項目</div>
          </div>
          <div class="text-body2 text-grey-8 q-mb-md">{{ queryResult.answer }}</div>
          <div class="row q-col-gutter-sm">
            <div v-for="opt in queryResult.clarificationOptions" :key="opt.label" class="col-12 col-sm-6 col-md-4">
              <q-btn
                outline
                no-caps
                color="primary"
                class="full-width text-left q-py-sm"
                align="between"
                icon-right="arrow_forward"
                :label="opt.label"
                @click="triggerQuickQuery(opt.suggestedQuery)"
              />
            </div>
          </div>
        </div>

        <!-- STATE: INSUFFICIENT EVIDENCE / REFUSED -->
        <div v-else-if="queryResult?.status === 'insufficient_evidence'" class="ss-card q-pa-md q-mb-md">
          <div class="row items-center q-gutter-sm q-mb-sm">
            <q-icon name="gpp_maybe" color="warning" size="22px" />
            <div class="text-subtitle1 text-weight-bold text-grey-9">查無足夠現行官方法規依據（已拒絕推測）</div>
          </div>
          <div class="text-body2 text-grey-8 q-mb-md" style="white-space: pre-line">
            {{ queryResult.answer }}
          </div>
          <ul v-if="queryResult.safetyNotes.length" class="q-pl-md q-my-sm text-caption text-grey-7">
            <li v-for="note in queryResult.safetyNotes" :key="note">{{ note }}</li>
          </ul>
          <div class="row q-gutter-sm q-mt-md">
            <q-btn
              outline
              color="primary"
              icon="open_in_new"
              label="前往全國法規資料庫官網查閱"
              href="https://law.moj.gov.tw/"
              target="_blank"
            />
          </div>
        </div>

        <!-- STATE: ERROR / BACKEND OFFLINE -->
        <div v-else-if="queryResult?.status === 'error' || apiError" class="ss-card q-pa-md q-mb-md ss-error-card">
          <div class="row items-center q-gutter-sm q-mb-sm">
            <q-icon name="error_outline" color="negative" size="22px" />
            <div class="text-subtitle1 text-weight-bold text-negative">法規查詢服務目前無法連線或回傳錯誤</div>
          </div>
          <div class="text-body2 text-grey-9 q-mb-sm">
            {{ queryResult?.answer || apiError }}
          </div>
          <div class="text-caption text-grey-7 q-mb-md">
            本機測試請於 <code>worker/</code> 目錄執行 <code>npm run dev</code>（Port 8787）；線上部署請設定前端環境變數
            <code>VITE_REGULATION_API_URL</code> 指向已部署之 Cloudflare Worker 網址。
          </div>
          <q-btn outline color="primary" icon="refresh" label="重新嘗試查詢" @click="runSearch" />
        </div>

        <!-- STATE: ANSWERED -->
        <div v-else-if="queryResult?.status === 'answered'" class="q-gutter-md">
          <!-- 0. Explicit Knowledge Source Type Banner (Statutory vs Professional KB vs Owner Standard) -->
          <div
            v-if="queryResult.knowledgeSourceType"
            class="ss-card q-pa-sm q-px-md"
            :style="{
              borderLeft:
                queryResult.knowledgeSourceType === 'PROFESSIONAL_KB'
                  ? '4px solid #4338ca'
                  : queryResult.knowledgeSourceType === 'OWNER_STANDARD'
                    ? '4px solid #d97706'
                    : '4px solid #0f766e',
              background:
                queryResult.knowledgeSourceType === 'PROFESSIONAL_KB'
                  ? '#eef2ff'
                  : queryResult.knowledgeSourceType === 'OWNER_STANDARD'
                    ? '#fffbeb'
                    : '#f0fdfa',
            }"
          >
            <div class="row items-center q-gutter-sm">
              <q-icon
                :name="
                  queryResult.knowledgeSourceType === 'PROFESSIONAL_KB'
                    ? 'auto_stories'
                    : queryResult.knowledgeSourceType === 'OWNER_STANDARD'
                      ? 'lock'
                      : 'gavel'
                "
                :color="
                  queryResult.knowledgeSourceType === 'PROFESSIONAL_KB'
                    ? 'indigo-8'
                    : queryResult.knowledgeSourceType === 'OWNER_STANDARD'
                      ? 'amber-9'
                      : 'teal-8'
                "
                size="20px"
              />
              <div class="text-subtitle2 text-weight-bold text-grey-10">
                資料來源類型：{{ queryResult.knowledgeSourceLabel }}
              </div>
            </div>
            <div v-if="queryResult.legalVsAdvisoryNotice" class="text-caption text-grey-8 q-mt-xs">
              {{ queryResult.legalVsAdvisoryNotice }}
            </div>
          </div>

          <!-- 1. Direct Answer Card (Always first for fast field comprehension!) -->
          <div class="ss-card q-pa-md">
            <div class="row items-center justify-between q-mb-sm q-col-gutter-xs">
              <div class="col-auto row items-center q-gutter-sm">
                <div class="ss-section-title">直接答案</div>
                <q-badge
                  outline
                  :color="queryResult.answerMode === 'LLM_SYNTHESIZED' ? 'primary' : 'teal-8'"
                  :label="
                    queryResult.answerMode === 'LLM_SYNTHESIZED'
                      ? 'LLM 整理＋後端驗證通過'
                      : '系統規則檢索＋官方資料庫直出'
                  "
                />
                <q-badge
                  v-if="queryResult.asOfDate"
                  outline
                  color="grey-7"
                  :label="`基準日 ${queryResult.asOfDate} (台北)`"
                />
              </div>
              <div class="col-auto text-caption text-grey-6 ss-mono">
                {{ queryResult.responseTime }} ms
              </div>
            </div>

            <div class="text-body1 text-grey-10 ss-wrap-text" style="white-space: pre-line; line-height: 1.7">
              {{ queryResult.answer }}
            </div>

            <!-- Cross-Law Temporal Reference Alerts (Day 7 P0) -->
            <div
              v-if="queryResult.crossLawChecks && queryResult.crossLawChecks.length > 0"
              class="q-mt-md q-pa-sm q-px-md rounded-borders ss-exception-box"
            >
              <div class="text-caption text-weight-bold text-amber-10 q-mb-xs">
                跨法規時效檢核警示（避免套用尚未生效之引用條件）
              </div>
              <div
                v-for="chk in queryResult.crossLawChecks"
                :key="`${chk.sourceArticleId}-${chk.referencedArticleId}`"
                class="text-body2 text-grey-9 q-mb-xs ss-wrap-text"
              >
                {{ chk.warning }}
              </div>
            </div>
          </div>

          <!-- 2. Official Article New-vs-Prior Comparison (When compare mode or explicit version diff is returned) -->
          <div v-if="queryResult.comparisonDiff" class="ss-card q-pa-md">
            <div class="row items-center justify-between q-mb-sm q-col-gutter-xs">
              <div class="col-auto row items-center q-gutter-xs">
                <div class="ss-section-title">
                  新舊條文官方比對（《{{ queryResult.comparisonDiff.regulationName }}》{{ queryResult.comparisonDiff.articleNo }}）
                </div>
              </div>
              <div class="col-auto row items-center q-gutter-xs">
                <q-badge v-if="queryResult.comparisonDiff.counts.added > 0" color="positive" :label="`新增 ${queryResult.comparisonDiff.counts.added}`" />
                <q-badge v-if="queryResult.comparisonDiff.counts.modified > 0" color="warning" :label="`修正 ${queryResult.comparisonDiff.counts.modified}`" />
                <q-badge v-if="queryResult.comparisonDiff.counts.removed > 0" color="negative" :label="`刪除 ${queryResult.comparisonDiff.counts.removed}`" />
              </div>
            </div>
            <ReformDiffViewer
              :prior-version-status="queryResult.comparisonDiff.priorVersionStatus"
              :prior-version-label="queryResult.comparisonDiff.priorVersionLabel"
              :diff="{
                comparable: queryResult.comparisonDiff.comparable,
                notice: queryResult.comparisonDiff.notice,
                lines: queryResult.comparisonDiff.lines,
              }"
            />
          </div>

          <!-- 3. Verified Key Numeric Requirement Cards (Single card for 1 value, side-by-side for multiple) -->
          <div v-if="queryResult.keyRequirements.length > 0" class="row q-col-gutter-md">
            <div
              v-for="req in queryResult.keyRequirements"
              :key="req.id"
              :class="queryResult.keyRequirements.length === 1 ? 'col-12' : 'col-12 col-md-6'"
            >
              <div class="ss-card q-pa-md full-height ss-req-card">
                <div class="row items-start justify-between q-col-gutter-sm q-mb-sm">
                  <div class="col">
                    <div class="text-caption text-grey-7">
                      {{ req.workType || req.regulationName }}
                      <span v-if="req.equipmentType"> · {{ req.equipmentType }}</span>
                    </div>
                    <div class="text-subtitle1 text-weight-bold text-grey-9">
                      {{ req.requirementItem }}
                    </div>
                  </div>
                  <div class="col-auto">
                    <q-badge
                      :color="tierBadgeColor(req.verificationTier)"
                      :label="req.verificationTierLabel || '官方法規原文比對通過'"
                    />
                  </div>
                </div>

                <!-- Big Prominent Core Numeric Value -->
                <div class="ss-value-hero q-pa-sm q-px-md q-mb-md rounded-borders">
                  <div class="ss-hero-number text-primary">
                    {{ req.formattedValue }}
                  </div>
                  <div class="text-caption text-grey-7 q-mt-xs">
                    來源：《{{ req.regulationName }}》{{ req.articleNo }}
                    <span v-if="req.paragraphRef">（{{ req.paragraphRef }}）</span>
                  </div>
                </div>

                <!-- Distinct High-Legibility Applicable Conditions & Exceptions -->
                <div class="ss-condition-box q-pa-sm q-mb-sm rounded-borders">
                  <div class="text-caption text-weight-bold text-teal-9">適用條件與情境</div>
                  <div class="text-body2 text-grey-9 q-mt-xs ss-wrap-text">
                    {{ req.applicableConditions }}
                  </div>
                </div>
                <div class="ss-exception-box q-pa-sm q-mb-sm rounded-borders">
                  <div class="text-caption text-weight-bold text-amber-10">例外與限制條件</div>
                  <div class="text-body2 text-grey-9 q-mt-xs ss-wrap-text">
                    {{ req.exceptions }}
                  </div>
                </div>

                <div class="row items-center justify-between q-pt-sm q-gutter-xs" style="border-top: 1px solid #e2e8f0">
                  <span class="text-caption text-grey-6 ss-mono">{{ req.pcode }} {{ req.articleNo }}</span>
                  <div class="row items-center q-gutter-xs">
                    <q-btn
                      flat
                      dense
                      size="sm"
                      color="secondary"
                      icon="my_location"
                      label="定位原文"
                      @click="locateArticle(`${req.pcode}-${req.articleNo.replace(/[^0-9-]/g, '')}`)"
                    />
                    <q-btn
                      flat
                      dense
                      size="sm"
                      color="primary"
                      icon-right="open_in_new"
                      label="官方連結"
                      :href="req.officialUrl"
                      target="_blank"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- 4. Site Safety Notes, Legal Citations, Official PDF Schedules & Collapsible Full Text -->
          <div class="ss-card q-pa-md">
            <!-- Quick Citation Jump Pills -->
            <div v-if="queryResult.citations.length > 0" class="row items-center q-gutter-xs q-mb-md">
              <span class="text-caption text-weight-bold text-grey-8">法規依據與快速定位：</span>
              <q-chip
                v-for="cit in queryResult.citations"
                :key="`jump-${cit.articleId}`"
                clickable
                dense
                outline
                size="sm"
                color="primary"
                icon="my_location"
                :label="`《${cit.regulationName}》${cit.articleNo}`"
                @click="locateArticle(cit.articleId)"
              />
            </div>

            <!-- Official MOJ PDF Attachments -->
            <div
              v-if="queryResult.attachments && queryResult.attachments.length > 0"
              class="q-pa-sm q-px-md rounded-borders bg-amber-1 q-mb-md"
            >
              <div class="text-caption text-weight-bold text-amber-10 q-mb-xs">
                相關官方附表 PDF（已解析項目同步呈現於上方數值卡片，未解析細項請開啟官方原檔核對）
              </div>
              <div class="row q-gutter-xs">
                <q-btn
                  v-for="att in queryResult.attachments"
                  :key="att.id"
                  outline
                  dense
                  size="sm"
                  color="primary"
                  icon="picture_as_pdf"
                  :label="`${att.title}${att.parseStatus === 'TEXT_PARSED' ? '（已結構化）' : '（僅官方 PDF）'}`"
                  :href="att.officialUrl"
                  target="_blank"
                />
              </div>
            </div>

            <div v-if="queryResult.safetyNotes.length > 0" class="q-pa-sm q-px-md rounded-borders bg-grey-1 q-mb-md">
              <div class="text-caption text-weight-bold text-grey-8 q-mb-xs">現場注意事項（區分法定義務與實務建議）</div>
              <ul class="q-my-none q-pl-md text-body2 text-grey-8">
                <li v-for="note in queryResult.safetyNotes" :key="note" class="q-mb-xs">{{ note }}</li>
              </ul>
            </div>

            <!-- 3. Official Regulation Full Text with Semantic Highlighting & Controls -->
            <div v-if="queryResult.citations.length > 0" class="q-mb-md">
              <div class="ss-highlight-toolbar q-pa-sm q-px-md q-mb-sm rounded-borders">
                <div class="row items-center justify-between q-col-gutter-sm">
                  <div class="col-12 col-md-auto row items-center q-gutter-sm">
                    <span class="text-caption text-weight-bold text-grey-9">
                      官方法規原文（{{ queryResult.citations.length }} 條 · {{ totalHighlightsCount }} 處標記）
                    </span>
                    <q-toggle
                      v-model="highlightEnabled"
                      dense
                      size="sm"
                      color="primary"
                      label="智慧標記"
                    />
                  </div>
                  <div class="col-12 col-md-auto ss-mode-toggle-wrap">
                    <q-btn-toggle
                      v-model="highlightMode"
                      class="ss-mode-toggle"
                      dense
                      no-caps
                      unelevated
                      size="sm"
                      toggle-color="primary"
                      color="white"
                      text-color="grey-8"
                      :disable="!highlightEnabled"
                      :options="[
                        { label: '全部標記', value: 'all' },
                        { label: '僅關鍵詞', value: 'keyword' },
                        { label: '僅重要數值', value: 'numeric' },
                        { label: '僅安全要求', value: 'important' },
                        { label: '完整原文', value: 'plain' },
                      ]"
                    />
                  </div>
                </div>

                <!-- 3-Tier Restrained Visual Legend -->
                <div v-if="highlightEnabled && highlightMode !== 'plain'" class="row items-center q-gutter-md q-mt-xs text-caption text-grey-7">
                  <span class="row items-center q-gutter-xs">
                    <span class="ss-legend-swatch ss-legend-kw" /> 查詢關鍵詞／同義詞
                  </span>
                  <span class="row items-center q-gutter-xs">
                    <span class="ss-legend-swatch ss-legend-num" /> 數值與限制條件
                  </span>
                  <span class="row items-center q-gutter-xs">
                    <span class="ss-legend-text-imp">粗體底線</span> 強制要求／禁止／例外
                  </span>
                </div>
              </div>

              <q-list bordered separator class="rounded-borders">
                <q-expansion-item
                  v-for="cit in queryResult.citations"
                  :id="`article-card-${cit.articleId}`"
                  :key="cit.articleId"
                  v-model="expandedArticles[cit.articleId]"
                  dense-toggle
                  :header-class="focusedArticleId === cit.articleId ? 'bg-teal-1' : 'bg-grey-1'"
                  :class="{ 'ss-article-focused': focusedArticleId === cit.articleId }"
                >
                  <template #header>
                    <q-item-section>
                      <div class="row items-center q-gutter-xs">
                        <span class="text-weight-bold text-grey-9">
                          《{{ cit.regulationName }}》{{ cit.articleNo }}
                        </span>
                        <q-badge
                          :color="articleStatusColor(cit.articleStatus, cit.effectiveStatus)"
                          :label="articleStatusLabel(cit.articleStatus, cit.effectiveStatus)"
                        />
                        <q-badge
                          v-if="highlightsForArticle(cit.articleId).length > 0 && highlightEnabled"
                          outline
                          color="primary"
                          :label="`${highlightsForArticle(cit.articleId).length} 處標記`"
                        />
                      </div>
                      <div class="text-caption text-grey-6">
                        {{ cit.chapter }} · 法規修正日 {{ cit.modifiedDate || '待確認' }}
                        <span v-if="cit.articleEffectiveDate">
                          · 本條文施行日 {{ cit.articleEffectiveDate }}
                        </span>
                        <span v-else-if="cit.articleStatus === 'active'">
                          · 本條文現行有效
                        </span>
                      </div>
                    </q-item-section>
                  </template>
                  <div class="q-pa-md bg-white">
                    <HighlightedLegalText
                      :full-text="cit.fullText"
                      :highlights="highlightsForArticle(cit.articleId)"
                      :enabled="highlightEnabled"
                      :mode="highlightMode"
                    />
                    <div class="row justify-end q-gutter-xs q-mt-sm">
                      <q-btn
                        flat
                        dense
                        size="sm"
                        color="secondary"
                        icon="menu_book"
                        label="於知識庫檢視"
                        @click="openInKnowledgeBase(cit.articleId)"
                      />
                      <q-btn
                        flat
                        dense
                        size="sm"
                        color="primary"
                        icon-right="open_in_new"
                        label="於全國法規資料庫開啟"
                        :href="cit.officialUrl"
                        target="_blank"
                      />
                    </div>
                  </div>
                </q-expansion-item>
              </q-list>
            </div>

            <!-- Verification Notes, Version Metadata & Feedback -->
            <div class="row items-center justify-between q-col-gutter-sm q-pt-sm" style="border-top: 1px solid #e2e8f0">
              <div class="col-12 col-md">
                <div class="text-caption text-grey-7">
                  <b>資料版本：</b><span class="ss-mono">{{ queryResult.knowledgeBaseVersion }}</span>
                  <span v-if="queryResult.lastSyncedAt"> · 同步時間 {{ formatDateTime(queryResult.lastSyncedAt) }}</span>
                </div>
                <div v-for="vn in queryResult.verificationNotes" :key="vn" class="text-caption text-grey-6">
                  • {{ vn }}
                </div>
                <div class="text-caption text-grey-6 q-mt-xs">{{ queryResult.disclaimer }}</div>
              </div>
              <div v-if="queryResult.queryLogId" class="col-12 col-md-auto row items-center q-gutter-xs">
                <span class="text-caption text-grey-7">答案回饋：</span>
                <q-btn
                  flat
                  dense
                  size="sm"
                  :color="feedbackGiven === 'HELPFUL' ? 'positive' : 'grey-7'"
                  icon="thumb_up_off_alt"
                  label="有幫助"
                  :disable="feedbackGiven !== null"
                  @click="sendFeedback('HELPFUL')"
                />
                <q-btn
                  flat
                  dense
                  size="sm"
                  :color="feedbackGiven === 'NOT_HELPFUL' ? 'warning' : 'grey-7'"
                  icon="thumb_down_off_alt"
                  label="沒有幫助"
                  :disable="feedbackGiven !== null"
                  @click="sendFeedback('NOT_HELPFUL')"
                />
                <q-btn
                  flat
                  dense
                  size="sm"
                  :color="feedbackGiven === 'SUSPECTED_ERROR' ? 'negative' : 'grey-7'"
                  icon="report_problem"
                  label="疑似法規錯誤"
                  :disable="feedbackGiven !== null"
                  @click="sendFeedback('SUSPECTED_ERROR')"
                />
                <q-btn
                  flat
                  dense
                  size="sm"
                  :color="feedbackGiven === 'MISSING_CONDITION' ? 'deep-orange' : 'grey-7'"
                  icon="rule"
                  label="缺少重要條件"
                  :disable="feedbackGiven !== null"
                  @click="sendFeedback('MISSING_CONDITION')"
                />
              </div>
            </div>
          </div>
        </div>

        <!-- Empty Welcome State before first search -->
        <div v-else class="ss-card q-pa-lg">
          <div class="text-subtitle1 text-weight-bold text-grey-9 q-mb-xs">
            快速查詢台灣官方施工安全規範
          </div>
          <div class="text-body2 text-grey-7 q-mb-md">
            請於上方輸入現場問題、口語俗稱（如「鷹架」、「踢腳板」、「A字梯」）或法規條號，或點選上方主題卡片開始查詢。
            所有數值均來自全國法規資料庫官方條文並保留適用條件與例外說明。
          </div>
          <div class="row q-col-gutter-sm text-caption text-grey-7">
            <div class="col-12 col-sm-4">• <b>《營造安全衛生設施標準》</b>（N0060014）</div>
            <div class="col-12 col-sm-4">• <b>《職業安全衛生設施規則》</b>（N0060009）</div>
            <div class="col-12 col-sm-4">• <b>《職業安全衛生法》</b>（N0060001）</div>
          </div>
        </div>
      </div>

      <!-- ======================================================= -->
      <!-- MODE B: RAW OFFICIAL FULL-TEXT SEARCH                   -->
      <!-- ======================================================= -->
      <div v-else>
        <div class="ss-card q-pa-md q-mb-md">
          <div class="row q-col-gutter-sm items-center">
            <div class="col-12 col-sm-4">
              <q-select
                v-model="rawPcodeFilter"
                :options="pcodeOptions"
                emit-value
                map-options
                outlined
                dense
                label="篩選法規"
                @update:model-value="runRawSearch"
              />
            </div>
            <div class="col-auto text-caption text-grey-7">
              共檢索到 {{ rawArticles.length }} 條官方條文
            </div>
          </div>
        </div>

        <div v-if="searching" class="ss-card q-pa-xl text-center">
          <q-spinner color="primary" size="32px" />
        </div>
        <div v-else-if="rawArticles.length > 0" class="ss-card">
          <q-list separator>
            <q-expansion-item v-for="art in rawArticles" :key="art.id" dense-toggle>
              <template #header>
                <q-item-section>
                  <div class="row items-center q-gutter-xs">
                    <span class="text-weight-bold text-grey-9">《{{ art.regulationName }}》{{ art.articleNo }}</span>
                    <q-badge
                      :color="art.effectiveStatus === 'EFFECTIVE' ? 'positive' : 'negative'"
                      :label="art.effectiveStatus === 'EFFECTIVE' ? '現行有效' : '尚未生效'"
                    />
                  </div>
                  <div class="text-caption text-grey-6 ellipsis" style="max-width: 90%">
                    {{ art.chapter }} — {{ art.fullText.slice(0, 90) }}...
                  </div>
                </q-item-section>
              </template>
              <div class="q-pa-md bg-grey-1">
                <div class="text-body2 text-grey-9 ss-wrap-text" style="white-space: pre-line; line-height: 1.7">
                  {{ art.fullText }}
                </div>
                <div class="row justify-end q-mt-sm">
                  <q-btn
                    flat
                    dense
                    size="sm"
                    color="primary"
                    icon-right="open_in_new"
                    label="官方條文來源"
                    :href="art.officialUrl"
                    target="_blank"
                  />
                </div>
              </div>
            </q-expansion-item>
          </q-list>
        </div>
        <EmptyState
          v-else
          icon="menu_book"
          title="請輸入關鍵字或選擇法規進行原文檢索"
          description="支援同義詞自動展開，例如輸入「鷹架」將同時檢索「施工架」官方條文。"
        />
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useQuasar } from 'quasar';
import {
  regulationApiService,
  type HealthCheckResponse,
  type QueryFeedbackType,
  type QueryMode,
  type RawArticleSearchItem,
  type RegulationCategoryItem,
  type RegulationHighlight,
  type RegulationQueryResponse,
} from '@/services/regulationApiService';
import type { HighlightDisplayMode } from '@/utils/highlightSegments';
import { formatDateTime } from '@/utils/date';
import PageHeader from '@/components/common/PageHeader.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import HighlightedLegalText from '@/components/regulations/HighlightedLegalText.vue';
import KnowledgeBaseBrowserTab from '@/components/regulations/KnowledgeBaseBrowserTab.vue';
import ProfessionalKnowledgeTab from '@/components/regulations/ProfessionalKnowledgeTab.vue';
import RegulationGovernanceTab from '@/components/regulations/RegulationGovernanceTab.vue';
import NewReforms2027Tab from '@/components/regulations/NewReforms2027Tab.vue';
import AiEvalQualityTab from '@/components/regulations/AiEvalQualityTab.vue';
import ReformDiffViewer from '@/components/regulations/ReformDiffViewer.vue';

const $q = useQuasar();
const route = useRoute();

const activeModuleTab = ref<'lookup' | 'kb' | 'professional_kb' | 'governance' | 'reforms' | 'eval'>('lookup');

function handleAskProfessionalTerm(q: string) {
  activeModuleTab.value = 'lookup';
  queryText.value = q;
  queryTimeMode.value = 'current';
  void nextTick(() => runSearch());
}
const kbTargetArticleId = ref<string | null>(null);
const topicsExpanded = ref(true);
const queryTimeMode = ref<QueryMode>('current');
const queryAsOfDate = ref<string | undefined>(undefined);
const customAsOfDate = ref<string>('2027-01-01');

function tierBadgeColor(tier?: string): string {
  if (tier === 'EHS_HUMAN_VERIFIED') return 'positive';
  if (tier === 'AI_EXTRACTED_PENDING') return 'warning';
  return 'teal-8';
}

function articleStatusLabel(status?: string, legacy?: string): string {
  if (status === 'active' || (!status && legacy === 'EFFECTIVE')) return '現行有效';
  if (status === 'pending' || (!status && legacy === 'NOT_YET_EFFECTIVE')) return '尚未生效';
  if (status === 'repealed' || (!status && legacy === 'ABOLISHED')) return '已刪除／廢止';
  if (status === 'historical') return '歷史版本';
  return '待確認';
}

function articleStatusColor(status?: string, legacy?: string): string {
  if (status === 'active' || (!status && legacy === 'EFFECTIVE')) return 'positive';
  if (status === 'pending' || (!status && legacy === 'NOT_YET_EFFECTIVE')) return 'warning';
  if (status === 'repealed' || (!status && legacy === 'ABOLISHED')) return 'grey-7';
  return 'negative';
}

const queryText = ref('');
const searchMode = ref<'ai' | 'raw'>('ai');
const searching = ref(false);
const backendOnline = ref(false);
const healthInfo = ref<HealthCheckResponse | null>(null);
const categories = ref<RegulationCategoryItem[]>([]);
const activeTopic = ref<string>('');
const queryResult = ref<RegulationQueryResponse | null>(null);
const apiError = ref<string | null>(null);
const feedbackGiven = ref<QueryFeedbackType | null>(null);

function openInKnowledgeBase(articleId: string) {
  kbTargetArticleId.value = articleId;
  activeModuleTab.value = 'kb';
}

// Semantic Highlighting & Quick-Locate state
const highlightEnabled = ref(true);
const highlightMode = ref<HighlightDisplayMode>('all');
const expandedArticles = reactive<Record<string, boolean>>({});
const focusedArticleId = ref<string | null>(null);

const totalHighlightsCount = computed(() => queryResult.value?.highlights?.length ?? 0);

function highlightsForArticle(articleId: string): RegulationHighlight[] {
  return (queryResult.value?.highlights ?? []).filter((h) => h.articleId === articleId);
}

function initExpandedForCitations(res: RegulationQueryResponse | null) {
  Object.keys(expandedArticles).forEach((k) => {
    delete expandedArticles[k];
  });
  focusedArticleId.value = null;
  if (!res?.citations?.length) return;
  // Day 7 Section 5: Collapse full legal text by default; click any citation pill to expand & locate highlights!
  res.citations.forEach((cit) => {
    expandedArticles[cit.articleId] = false;
  });
}

async function locateArticle(articleId: string) {
  expandedArticles[articleId] = true;
  focusedArticleId.value = articleId;
  await nextTick();
  const el = document.getElementById(`article-card-${articleId}`);
  if (el) {
    const firstMark = highlightEnabled.value ? el.querySelector('mark.ss-hl') : null;
    (firstMark ?? el).scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  setTimeout(() => {
    if (focusedArticleId.value === articleId) {
      focusedArticleId.value = null;
    }
  }, 2400);
}

const rawPcodeFilter = ref('');
const rawArticles = ref<RawArticleSearchItem[]>([]);

const quickFaqs = [
  '鷹架工作臺需要多寬？',
  '施工架踏板間距有什麼規定？',
  '高處作業有哪些防護要求？',
  '護欄有什麼規格限制？',
  '承攬商進場前需要進行哪些危害告知？',
];

const fallbackTopics: RegulationCategoryItem[] = [
  { id: '施工架／鷹架', label: '施工架／鷹架', description: '', sampleQuery: '鷹架工作臺需要多寬？', articleCount: 0, verifiedRequirementCount: 0 },
  { id: '高處作業與墜落防護', label: '高處作業與墜落防護', description: '', sampleQuery: '高處作業有哪些防護要求？', articleCount: 0, verifiedRequirementCount: 0 },
  { id: '護欄與開口防護', label: '護欄與開口防護', description: '', sampleQuery: '護欄有什麼規格限制？', articleCount: 0, verifiedRequirementCount: 0 },
  { id: '梯具與工作臺', label: '梯具與工作臺', description: '', sampleQuery: '合梯使用有什麼角度與安全規定？', articleCount: 0, verifiedRequirementCount: 0 },
  { id: '承攬管理', label: '承攬管理', description: '', sampleQuery: '共同作業時原事業單位應採取哪些承攬管理措施？', articleCount: 0, verifiedRequirementCount: 0 },
  { id: '危害告知', label: '危害告知', description: '', sampleQuery: '承攬商進場前需要進行哪些危害告知？', articleCount: 0, verifiedRequirementCount: 0 },
];

const displayTopics = computed(() => (categories.value.length > 0 ? categories.value : fallbackTopics));

const dynamicHeaderSubtitle = computed(() => {
  if (healthInfo.value?.regulations?.length) {
    const names = healthInfo.value.regulations.map((r) => r.name).join('、');
    return `依據台灣全國法規資料庫收錄之 ${healthInfo.value.regulations.length} 部官方法規（${names}）提供可追溯查證之施工安全規範快查`;
  }
  return '依據台灣全國法規資料庫官方條文與附表，提供具時間效力檢核與可追溯來源之施工安全規範快查';
});

const pcodeOptions = computed(() => {
  if (healthInfo.value?.regulations?.length) {
    return [
      { label: `全部收錄法規 (${healthInfo.value.regulations.length} 部)`, value: '' },
      ...healthInfo.value.regulations.map((r) => ({
        label: `${r.name} (${r.pcode})`,
        value: r.pcode,
      })),
    ];
  }
  return [
    { label: '全部收錄法規', value: '' },
    { label: '營造安全衛生設施標準 (N0060014)', value: 'N0060014' },
    { label: '職業安全衛生設施規則 (N0060009)', value: 'N0060009' },
    { label: '職業安全衛生法 (N0060001)', value: 'N0060001' },
    { label: '職業安全衛生法施行細則 (N0060002)', value: 'N0060002' },
    { label: '職業安全衛生管理辦法 (N0060027)', value: 'N0060027' },
    { label: '職業安全衛生教育訓練規則 (N0060010)', value: 'N0060010' },
    { label: '勞工作業環境監測實施辦法 (N0060033 · 2027補充)', value: 'N0060033' },
  ];
});

async function initBackendMetadata() {
  try {
    const [health, catRes] = await Promise.all([
      regulationApiService.checkHealth(),
      regulationApiService.getCategories(),
    ]);
    healthInfo.value = health;
    categories.value = catRes.categories;
    backendOnline.value = health.status === 'ok';
  } catch {
    backendOnline.value = false;
  }
}

async function runAiQuery() {
  const q = queryText.value.trim();
  if (!q) return;
  searching.value = true;
  apiError.value = null;
  feedbackGiven.value = null;
  try {
    const effectiveAsOfDate =
      queryTimeMode.value === 'as_of_date' ? customAsOfDate.value : queryAsOfDate.value;
    const res = await regulationApiService.queryRegulations(q, {
      queryMode: queryTimeMode.value,
      asOfDate: effectiveAsOfDate,
    });
    queryResult.value = res;
    topicsExpanded.value = false;
    initExpandedForCitations(res);
  } catch (err) {
    queryResult.value = null;
    apiError.value = err instanceof Error ? err.message : '查詢發生未預期錯誤';
  } finally {
    searching.value = false;
  }
}

async function runRawSearch() {
  searching.value = true;
  apiError.value = null;
  try {
    const res = await regulationApiService.searchArticles({
      q: queryText.value.trim(),
      topic: activeTopic.value || undefined,
      pcode: rawPcodeFilter.value || undefined,
      limit: 25,
    });
    rawArticles.value = res.articles;
  } catch (err) {
    rawArticles.value = [];
    apiError.value = err instanceof Error ? err.message : '原文檢索失敗';
  } finally {
    searching.value = false;
  }
}

function runSearch() {
  if (searchMode.value === 'ai') {
    void runAiQuery();
  } else {
    void runRawSearch();
  }
}

function triggerQuickQuery(q: string) {
  searchMode.value = 'ai';
  queryText.value = q;
  void runAiQuery();
}

function selectTopic(topic: RegulationCategoryItem) {
  activeTopic.value = activeTopic.value === topic.id ? '' : topic.id;
  if (searchMode.value === 'ai') {
    triggerQuickQuery(topic.sampleQuery);
  } else {
    void runRawSearch();
  }
}

async function sendFeedback(fb: QueryFeedbackType) {
  if (!queryResult.value?.queryLogId) return;
  feedbackGiven.value = fb;
  try {
    await regulationApiService.submitFeedback(queryResult.value.queryLogId, fb);
    const msgMap: Record<QueryFeedbackType, string> = {
      HELPFUL: '感謝回饋，已匿名記錄。',
      NOT_HELPFUL: '已記錄「沒有幫助」，將供檢索調校參考。',
      SUSPECTED_ERROR: '已通報「疑似法規錯誤」，管理員將優先核對官方條文。',
      MISSING_CONDITION: '已通報「缺少重要條件」，將納入適用條件補強清單。',
    };
    $q.notify({ type: fb === 'HELPFUL' ? 'positive' : 'warning', message: msgMap[fb] });
  } catch {
    // Non-blocking feedback
  }
}

onMounted(() => {
  void initBackendMetadata();
});

function handleAskReform(payload: { query: string; mode: QueryMode; asOfDate?: string }) {
  activeModuleTab.value = 'lookup';
  searchMode.value = 'ai';
  queryTimeMode.value = payload.mode;
  queryAsOfDate.value = payload.asOfDate;
  queryText.value = payload.query;
  void runAiQuery();
}

watch(
  () => [route.query.q, route.query.tab],
  ([incomingQ, incomingTab]) => {
    if (
      incomingTab === 'reforms' ||
      incomingTab === 'kb' ||
      incomingTab === 'governance' ||
      incomingTab === 'eval'
    ) {
      activeModuleTab.value = incomingTab;
    }
    if (typeof incomingQ === 'string' && incomingQ.trim()) {
      activeModuleTab.value = 'lookup';
      queryText.value = incomingQ.trim();
      searchMode.value = 'ai';
      void runAiQuery();
    }
  },
  { immediate: true }
);
</script>

<style scoped>
.ss-reg-page {
  overflow-x: hidden;
}
.ss-topic-card {
  transition: border-color 0.15s ease, background-color 0.15s ease;
}
.ss-topic-card:hover,
.ss-topic-active {
  border-color: #0f766e;
  background-color: #f0fdfa;
}
.ss-topic-desc {
  line-height: 1.35;
}
.ss-req-card {
  border-top: 3px solid #0f766e;
}
.ss-value-hero {
  background-color: #f8fafc;
  border: 1px solid #e2e8f0;
}
.ss-condition-box {
  background-color: #f0fdfa;
  border-left: 3px solid #0f766e;
}
.ss-exception-box {
  background-color: #fffbeb;
  border-left: 3px solid #d97706;
}
.ss-hero-number {
  font-size: 28px;
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: -0.02em;
  word-break: break-word;
}
.ss-wrap-text {
  word-break: break-word;
  overflow-wrap: anywhere;
}
.ss-error-card {
  border-left: 3px solid #dc2626;
}
.ss-highlight-toolbar {
  background-color: #f8fafc;
  border: 1px solid #e2e8f0;
}
.ss-mode-toggle-wrap {
  max-width: 100%;
  overflow-x: auto;
}
.ss-mode-toggle {
  flex-wrap: wrap;
}
.ss-legend-swatch {
  display: inline-block;
  width: 14px;
  height: 12px;
  border-radius: 3px;
}
.ss-legend-kw {
  background-color: #dbeafe;
  border: 1px solid #93c5fd;
}
.ss-legend-num {
  background-color: #fef3c7;
  border: 1px solid #fcd34d;
}
.ss-legend-text-imp {
  font-weight: 700;
  color: #0f172a;
  text-decoration: underline #0f766e 1.5px;
}
.ss-article-focused {
  outline: 2px solid #0f766e;
  outline-offset: -2px;
  transition: outline-color 0.3s ease;
}
</style>

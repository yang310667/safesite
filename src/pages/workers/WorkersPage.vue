<template>
  <div class="ss-page">
    <PageHeader
      title="人員與證照管理 (Workers & Qualifications)"
      subtitle="管理施工人員進場資格、特殊作業證照、教育訓練紀錄（採可設定效期規則）與模擬進出打卡"
    >
      <template #actions>
        <q-btn-toggle
          v-model="dataSourceMode"
          no-caps
          unelevated
          toggle-color="teal-8"
          color="white"
          text-color="grey-8"
          class="ss-card"
          :options="[
            { label: '雲端同步（與 APP 共享 D1）', value: 'live', icon: 'cloud_sync' },
            { label: '本機管理沙盒', value: 'sandbox', icon: 'science' },
          ]"
        />
        <q-btn
          v-if="dataSourceMode === 'live'"
          outline
          color="primary"
          icon="refresh"
          label="重新整理"
          :loading="liveLoading"
          @click="loadLiveAll"
        />
        <q-btn
          v-if="dataSourceMode === 'sandbox'"
          :unelevated="onlyOnSite"
          :outline="!onlyOnSite"
          color="positive"
          icon="how_to_reg"
          :label="`目前在場名單 (${onSiteCount})`"
          @click="onlyOnSite = !onlyOnSite"
        />
        <q-btn
          v-if="dataSourceMode === 'sandbox' && auth.canManageWorkers"
          unelevated
          color="primary"
          icon="person_add"
          label="新增施工人員"
          @click="openCreateWorker"
        />
      </template>
    </PageHeader>

    <!-- Live Shared D1 Mode (Synced 1:1 with SafeSite Mobile APP) -->
    <template v-if="dataSourceMode === 'live'">
      <div class="ss-card q-pa-sm q-px-md q-mb-md bg-teal-1" style="border-color: #99f6e4">
        <div class="row items-center justify-between q-gutter-sm">
          <div class="row items-center q-gutter-sm text-teal-10 text-body2">
            <q-icon name="sync" color="teal-8" size="20px" />
            <span>
              <b>APP 與 Web 共享雲端 D1 進出場資料</b>（{{ liveSummary?.timezone || 'Asia/Taipei' }} · {{ liveSummary?.dateTaipei || '—' }}）— APP 執行進場／離場後重新整理即可看到一致的在場人數與紀錄。本檢核條件為內部示範規則，非國家法規標準。
            </span>
          </div>
          <q-badge color="teal-8" label="Demo 公開唯讀" />
        </div>
      </div>

      <!-- 3 Backend-Calculated KPIs -->
      <div class="row q-col-gutter-md q-mb-md" v-if="liveSummary">
        <div class="col-12 col-sm-4">
          <div class="ss-card q-pa-md">
            <div class="text-caption text-grey-7">今日進場人數（不重複）</div>
            <div class="text-h4 text-weight-bold text-primary q-mt-xs">{{ liveSummary.todayCheckedInCount }}</div>
            <div class="text-caption text-grey-6">登錄總人數 {{ liveSummary.totalWorkers }} 人</div>
          </div>
        </div>
        <div class="col-12 col-sm-4">
          <div class="ss-card q-pa-md">
            <div class="text-caption text-grey-7">目前在場人數（含跨夜未離場）</div>
            <div class="text-h4 text-weight-bold text-positive q-mt-xs">{{ liveSummary.currentlyOnSiteCount }}</div>
            <div class="text-caption text-deep-orange-8">
              其中跨午夜仍在場：{{ liveSummary.crossMidnightOnSiteCount }} 人
            </div>
          </div>
        </div>
        <div class="col-12 col-sm-4">
          <div class="ss-card q-pa-md">
            <div class="text-caption text-grey-7">資格待確認／異常人數</div>
            <div class="text-h4 text-weight-bold text-amber-9 q-mt-xs">{{ liveSummary.qualificationPendingCount }}</div>
            <div class="text-caption text-grey-6">規則版本 {{ liveSummary.ruleVersion }}（示範）</div>
          </div>
        </div>
      </div>

      <div v-if="liveError" class="ss-card q-pa-md q-mb-md bg-red-1 text-negative">
        無法連線至雲端 Worker API：{{ liveError }}
        <q-btn flat dense color="negative" label="重試" class="q-ml-sm" @click="loadLiveAll" />
      </div>

      <!-- Sub-tabs: Workers vs Recent Attendance Records vs 12 Test QR Codes -->
      <div class="ss-card q-mb-md">
        <q-tabs v-model="liveTab" dense align="left" active-color="primary" indicator-color="primary">
          <q-tab name="workers" :label="`人員名單與進場狀態 (${liveWorkersTotal})`" />
          <q-tab name="attendance" :label="`最新進出場紀錄 (${liveAttendanceTotal})`" />
          <q-tab name="qrSamples" icon="qr_code_2" :label="`示範測試 QR Code (${liveQrSamples.length})`" />
        </q-tabs>
        <q-separator />

        <div v-if="liveTab === 'workers'" class="q-pa-md">
          <div class="row q-col-gutter-sm items-center q-mb-md">
            <div class="col-12 col-sm-4 col-md-3">
              <q-input v-model="liveSearch" outlined dense clearable placeholder="搜尋姓名、編號或工種..." @keyup.enter="loadLiveWorkers">
                <template #prepend><q-icon name="search" /></template>
              </q-input>
            </div>
            <div class="col-6 col-sm-4 col-md-2">
              <q-select v-model="liveZone" :options="liveZoneOptions" emit-value map-options outlined dense label="工區" @update:model-value="loadLiveWorkers" />
            </div>
            <div class="col-6 col-sm-4 col-md-2">
              <q-select
                v-model="liveAttendanceFilter"
                :options="[
                  { label: '全部進出狀態', value: 'ALL' },
                  { label: '目前在場', value: 'ON_SITE' },
                  { label: '已離場', value: 'CHECKED_OUT' },
                  { label: '未進場', value: 'NOT_CHECKED_IN' },
                ]"
                emit-value
                map-options
                outlined
                dense
                label="進出狀態"
                @update:model-value="loadLiveWorkers"
              />
            </div>
            <div class="col-6 col-sm-4 col-md-3">
              <q-select
                v-model="liveQualFilter"
                :options="[
                  { label: '全部資格狀態', value: 'ALL' },
                  { label: '資格待確認／異常', value: 'NEEDS_ATTENTION' },
                  { label: '符合目前示範檢核條件', value: 'MEETS_DEMO_CRITERIA' },
                  { label: '證照已過期', value: 'CERT_EXPIRED' },
                  { label: '資料不足', value: 'INSUFFICIENT_DATA' },
                  { label: '停止進場', value: 'ENTRY_BANNED' },
                ]"
                emit-value
                map-options
                outlined
                dense
                label="示範資格篩選"
                @update:model-value="loadLiveWorkers"
              />
            </div>
            <div class="col-auto">
              <q-btn unelevated color="primary" dense class="q-px-md" label="查詢" :loading="liveLoading" @click="loadLiveWorkers" />
            </div>
          </div>

          <q-table
            flat
            class="ss-table-clean"
            :rows="liveWorkers"
            :columns="liveWorkerColumns"
            row-key="id"
            :loading="liveLoading"
            :pagination="{ rowsPerPage: 15 }"
          >
            <template #body-cell-name="props">
              <q-td :props="props">
                <div class="text-weight-bold text-primary cursor-pointer" @click="openLiveWorkerDetail(props.row.id)">
                  {{ props.row.name }}
                </div>
                <div class="text-caption text-grey-6 ss-mono">{{ props.row.workerCode }}</div>
              </q-td>
            </template>
            <template #body-cell-contractor="props">
              <q-td :props="props">
                <div>{{ props.row.contractorName }}</div>
                <div class="text-caption text-grey-6">{{ props.row.trade }} · {{ props.row.assignedZoneName }}</div>
              </q-td>
            </template>
            <template #body-cell-qualification="props">
              <q-td :props="props">
                <StatusBadge
                  :label="props.row.qualification.label"
                  :bg-hex="QUALIFICATION_STATUS_META[props.row.qualification.status as keyof typeof QUALIFICATION_STATUS_META].bgHex"
                  :text-hex="QUALIFICATION_STATUS_META[props.row.qualification.status as keyof typeof QUALIFICATION_STATUS_META].textHex"
                />
              </q-td>
            </template>
            <template #body-cell-attendance="props">
              <q-td :props="props">
                <q-badge
                  :color="props.row.attendanceStatus === 'ON_SITE' ? (props.row.isCrossMidnightOnSite ? 'deep-orange' : 'positive') : props.row.attendanceStatus === 'CHECKED_OUT' ? 'blue-grey' : 'grey-6'"
                  :label="props.row.attendanceStatus === 'ON_SITE' ? (props.row.isCrossMidnightOnSite ? '跨夜在場' : '在場中') : props.row.attendanceStatus === 'CHECKED_OUT' ? '已離場' : '未進場'"
                />
                <div v-if="props.row.latestCheckInAt" class="text-caption text-grey-7 ss-mono q-mt-xs">
                  進 {{ formatTaipeiDisplay(props.row.latestCheckInAt) }}
                </div>
              </q-td>
            </template>
            <template #body-cell-actions="props">
              <q-td :props="props" class="text-right no-wrap">
                <q-btn flat dense size="sm" color="teal-8" icon="qr_code_2" label="識別證" @click="openLiveQrBadge(props.row)" />
                <q-btn flat dense size="sm" color="primary" icon="visibility" label="詳情" @click="openLiveWorkerDetail(props.row.id)" />
              </q-td>
            </template>
          </q-table>
        </div>

        <div v-else-if="liveTab === 'attendance'" class="q-pa-md">
          <q-table
            flat
            class="ss-table-clean"
            :rows="liveAttendanceRecords"
            :columns="liveAttendanceColumns"
            row-key="id"
            :loading="liveLoading"
            :pagination="{ rowsPerPage: 15 }"
          >
            <template #body-cell-status="props">
              <q-td :props="props">
                <q-badge
                  :color="props.row.status === 'ON_SITE' ? (props.row.isCrossMidnight ? 'deep-orange' : 'positive') : 'blue-grey'"
                  :label="props.row.status === 'ON_SITE' ? (props.row.isCrossMidnight ? '跨夜在場' : '在場中') : '已離場'"
                />
              </q-td>
            </template>
          </q-table>
        </div>

        <!-- 12 Pre-generated Scannable Demo QR Codes -->
        <div v-else class="q-pa-md">
          <div class="row items-center justify-between q-mb-md q-gutter-sm">
            <div class="text-body2 text-grey-8">
              以下 <b>{{ liveQrSamples.length }} 組示範人員 QR Code</b> 採 <code class="ss-mono">SAFESITE:v1:DEMO:&lt;識別碼&gt;</code> 格式（不含個資、密碼或證照資訊），涵蓋正常資格（未進場／已進場／跨夜在場／已離場）、證照過期、教育訓練資料不足、資格待確認與停止進場，可直接以 SafeSite 手機 APP 掃描測試。
            </div>
            <q-btn
              outline
              dense
              color="teal-8"
              icon="open_in_new"
              label="開啟獨立掃描測試頁"
              href="./demo-qr-test-sheet.html"
              target="_blank"
            />
          </div>
          <div class="row q-col-gutter-md">
            <div v-for="sample in liveQrSamples" :key="sample.worker.id" class="col-12 col-sm-6 col-md-4">
              <div class="ss-card q-pa-md full-height column justify-between" style="border: 1px solid #cbd5e1">
                <div>
                  <div class="row items-center justify-between q-mb-xs">
                    <q-badge
                      :color="sample.worker.qualification.badgeColor === 'GREEN' ? 'positive' : sample.worker.qualification.badgeColor === 'ORANGE' ? 'warning' : sample.worker.qualification.badgeColor === 'RED' ? 'negative' : 'grey-7'"
                      :label="sample.scenarioTag"
                    />
                    <span class="text-caption ss-mono text-grey-7">{{ sample.worker.workerCode }}</span>
                  </div>
                  <div class="text-subtitle1 text-weight-bold text-grey-9">{{ sample.worker.name }}</div>
                  <div class="text-caption text-grey-7">{{ sample.worker.contractorName }} · {{ sample.worker.trade }}</div>
                  <div class="text-caption text-grey-6 q-mt-xs">{{ sample.scenarioNote }}</div>

                  <div class="flex flex-center q-my-sm bg-white q-pa-xs rounded-borders" style="border: 1px solid #e2e8f0">
                    <img
                      v-if="liveQrImageMap[sample.worker.id]"
                      :src="liveQrImageMap[sample.worker.id]"
                      :alt="sample.worker.qrPayload"
                      style="width: 176px; height: 176px; image-rendering: pixelated"
                    />
                    <q-spinner v-else color="primary" size="28px" />
                  </div>
                  <div class="text-center ss-mono text-caption text-weight-bold text-grey-8">
                    {{ sample.worker.qrPayload }}
                  </div>
                </div>
                <div class="row justify-between q-mt-sm">
                  <q-btn flat dense size="sm" color="primary" icon="badge" label="識別證預覽" @click="openLiveQrBadge(sample.worker)" />
                  <q-btn flat dense size="sm" color="teal-8" icon="download" label="下載 PNG" @click="downloadSampleQr(sample.worker)" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Live Worker Detail Dialog (with Inline QR Code, Download & Badge Preview) -->
      <q-dialog v-model="liveWorkerDetailOpen">
        <q-card style="width: 780px; max-width: 95vw">
          <q-card-section class="row items-center justify-between bg-grey-1 q-py-sm">
            <div>
              <div class="text-subtitle1 text-weight-bold">{{ liveWorkerDetail?.worker.name || '人員資格詳情' }}</div>
              <div v-if="liveWorkerDetail" class="text-caption text-grey-7">
                {{ liveWorkerDetail.worker.workerCode }} · {{ liveWorkerDetail.worker.contractorName }} · {{ liveWorkerDetail.worker.trade }}
              </div>
            </div>
            <q-btn flat round dense icon="close" v-close-popup />
          </q-card-section>
          <q-separator />
          <q-card-section v-if="liveWorkerDetailLoading" class="text-center q-pa-lg">
            <q-spinner color="primary" size="32px" />
          </q-card-section>
          <q-card-section v-else-if="liveWorkerDetail" class="q-gutter-md" style="max-height: 74vh; overflow-y: auto">
            <!-- Inline QR Code + Badge Actions -->
            <div class="row q-col-gutter-md items-center q-pa-sm rounded-borders bg-teal-1" style="border: 1px solid #99f6e4">
              <div class="col-auto">
                <div class="bg-white q-pa-xs rounded-borders" style="border: 1px solid #cbd5e1">
                  <img
                    v-if="liveDetailQrUrl"
                    :src="liveDetailQrUrl"
                    :alt="liveWorkerDetail.worker.qrPayload"
                    style="width: 112px; height: 112px; display: block; image-rendering: pixelated"
                  />
                </div>
              </div>
              <div class="col">
                <div class="text-subtitle2 text-weight-bold text-teal-10">人員識別 QR Code（供 SafeSite APP 掃描）</div>
                <div class="ss-mono text-caption text-weight-bold text-grey-9 q-my-xs">
                  {{ liveWorkerDetail.worker.qrPayload }}
                </div>
                <div class="text-caption text-grey-7 q-mb-sm">
                  僅包含版本化識別代碼，不含個人資料與證照資訊；掃描時由後端即時查詢最新資格與在場狀態。
                </div>
                <div class="row q-gutter-xs">
                  <q-btn
                    unelevated
                    dense
                    size="sm"
                    color="teal-8"
                    icon="badge"
                    label="簡易人員識別證預覽"
                    @click="openLiveQrBadge(liveWorkerDetail.worker)"
                  />
                  <q-btn
                    outline
                    dense
                    size="sm"
                    color="primary"
                    icon="download"
                    label="下載 QR 圖片"
                    @click="downloadSampleQr(liveWorkerDetail.worker, liveDetailQrUrl)"
                  />
                </div>
              </div>
            </div>
            <div class="q-pa-sm rounded-borders bg-grey-1" style="border: 1px solid #e2e8f0">
              <div class="row items-center q-gutter-sm q-mb-xs">
                <b>示範檢核結果：</b>
                <q-badge
                  :color="QUALIFICATION_STATUS_META[liveWorkerDetail.worker.qualification.status].color"
                  :label="liveWorkerDetail.worker.qualification.label"
                />
              </div>
              <div v-for="(reason, idx) in liveWorkerDetail.worker.qualification.reasons" :key="idx" class="text-caption text-grey-8">
                • {{ reason }}
              </div>
              <div class="text-caption text-grey-6 q-mt-xs">{{ liveWorkerDetail.worker.qualification.disclaimer }}</div>
            </div>

            <div>
              <div class="text-subtitle2 text-weight-bold q-mb-xs">特殊作業資格及證照 ({{ liveWorkerDetail.certificates.length }})</div>
              <q-list dense bordered separator class="rounded-borders" v-if="liveWorkerDetail.certificates.length">
                <q-item v-for="c in liveWorkerDetail.certificates" :key="c.id">
                  <q-item-section>
                    <q-item-label>{{ c.certName }}</q-item-label>
                    <q-item-label caption>發證 {{ c.issuedDate }} · 效期 {{ c.expiryDate || '未登錄' }}</q-item-label>
                  </q-item-section>
                  <q-item-section side>
                    <q-badge :color="c.status === 'EXPIRED' ? 'negative' : 'positive'" :label="c.status === 'EXPIRED' ? '已過期' : '有效'" />
                  </q-item-section>
                </q-item>
              </q-list>
              <div v-else class="text-caption text-grey-6">尚無證照紀錄</div>
            </div>

            <div>
              <div class="text-subtitle2 text-weight-bold q-mb-xs">教育訓練紀錄 ({{ liveWorkerDetail.trainings.length }})</div>
              <q-list dense bordered separator class="rounded-borders" v-if="liveWorkerDetail.trainings.length">
                <q-item v-for="t in liveWorkerDetail.trainings" :key="t.id">
                  <q-item-section>
                    <q-item-label>{{ t.courseName }}（{{ t.hours }} 小時）</q-item-label>
                    <q-item-label caption>完成 {{ t.completedDate }} · 效期 {{ t.expiresAt || '無固定效期' }}</q-item-label>
                  </q-item-section>
                  <q-item-section side>
                    <q-badge :color="t.status === 'VALID' ? 'positive' : 'warning'" :label="t.status" />
                  </q-item-section>
                </q-item>
              </q-list>
            </div>

            <div>
              <div class="text-subtitle2 text-weight-bold q-mb-xs">最近進出場歷史（Asia/Taipei）</div>
              <q-list dense bordered separator class="rounded-borders" v-if="liveWorkerDetail.attendanceHistory.length">
                <q-item v-for="a in liveWorkerDetail.attendanceHistory" :key="a.id">
                  <q-item-section>
                    <q-item-label>{{ a.zoneName }} · 進 {{ formatTaipeiDisplay(a.checkInAt) }}</q-item-label>
                    <q-item-label caption>
                      離 {{ a.checkOutAt ? formatTaipeiDisplay(a.checkOutAt) : '仍在場內' }} · 操作 {{ a.operatedBy }}
                    </q-item-label>
                  </q-item-section>
                  <q-item-section side>
                    <q-badge :color="a.status === 'ON_SITE' ? (a.isCrossMidnight ? 'deep-orange' : 'positive') : 'blue-grey'" :label="a.status === 'ON_SITE' ? (a.isCrossMidnight ? '跨夜在場' : '在場中') : '已離場'" />
                  </q-item-section>
                </q-item>
              </q-list>
              <div v-else class="text-caption text-grey-6">尚無進出場紀錄</div>
            </div>
          </q-card-section>
        </q-card>
      </q-dialog>

      <LiveWorkerQrBadgeModal v-model="liveQrBadgeOpen" :worker="liveQrBadgeWorker" />
    </template>

    <!-- Original Sandbox Management Mode -->
    <template v-else>

    <!-- Alert Banner for Qualification / Training Reminders -->
    <div v-if="alertSummary.total > 0" class="ss-card q-pa-sm q-px-md q-mb-md bg-amber-1" style="border-color: #fde68a">
      <div class="row items-center justify-between q-gutter-sm">
        <div class="row items-center q-gutter-sm text-amber-10 text-body2">
          <q-icon name="warning" color="amber-9" size="20px" />
          <span>
            資格預警提醒：共 <b>{{ alertSummary.expiredOrBlocked }}</b> 位人員資格失效／待補文件／暫停進場，
            另有 <b>{{ alertSummary.expiringSoon }}</b> 筆證照或教育訓練即將於預警天數內到期。
          </span>
        </div>
        <q-btn
          flat
          dense
          size="sm"
          color="amber-10"
          :label="onlyIssueWorkers ? '顯示全部人員' : '只看異常/待補人員'"
          @click="onlyIssueWorkers = !onlyIssueWorkers"
        />
      </div>
    </div>

    <!-- Filter Bar -->
    <div class="ss-card q-pa-md q-mb-md">
      <div class="row q-col-gutter-sm items-center">
        <div class="col-12 col-sm-4 col-md-3">
          <q-input v-model="searchText" outlined dense clearable placeholder="搜尋姓名、工號、工種...">
            <template #prepend><q-icon name="search" /></template>
          </q-input>
        </div>
        <div class="col-6 col-sm-4 col-md-3">
          <q-select
            v-model="contractorFilter"
            :options="contractorFilterOptions"
            emit-value
            map-options
            outlined
            dense
            label="所屬承攬商"
          />
        </div>
        <div class="col-6 col-sm-4 col-md-2">
          <q-select
            v-model="statusFilter"
            :options="statusFilterOptions"
            emit-value
            map-options
            outlined
            dense
            label="進場資格狀態"
          />
        </div>
        <q-space />
        <div class="col-auto text-caption text-grey-7">
          顯示 {{ filteredWorkers.length }} / {{ store.scopedWorkers.length }} 位人員
        </div>
      </div>
    </div>

    <!-- Workers Table -->
    <div class="ss-card">
      <q-table
        flat
        class="ss-table-clean"
        :rows="filteredWorkers"
        :columns="columns"
        row-key="id"
        :pagination="{ rowsPerPage: 12 }"
      >
        <template #body-cell-name="props">
          <q-td :props="props">
            <div class="text-weight-bold text-primary cursor-pointer" @click="openDetail(props.row)">
              {{ props.row.name }}
            </div>
            <div class="text-caption text-grey-6 ss-mono">{{ props.row.employeeCode }}</div>
          </q-td>
        </template>

        <template #body-cell-contractor="props">
          <q-td :props="props">
            <div>{{ store.getContractorName(props.row.contractorId) }}</div>
            <div class="text-caption text-grey-6">{{ props.row.trade }} · {{ store.getZoneCode(props.row.zoneId) }}</div>
          </q-td>
        </template>

        <template #body-cell-qualifications="props">
          <q-td :props="props">
            <div class="row q-gutter-xs items-center">
              <q-badge
                v-for="sc in getWorkerActiveSkillCerts(props.row.id)"
                :key="sc.id"
                color="primary"
                outline
                :label="`${PERMIT_WORK_TYPE_META[sc.workType].label.replace('作業', '')}:${store.getWorkRoleName(sc.workRoleId)}`"
              />
              <q-badge
                v-if="hasWorkerExamFailed(props.row.id)"
                color="negative"
                label="測驗未通過"
              />
              <span
                v-if="getWorkerActiveSkillCerts(props.row.id).length === 0 && !hasWorkerExamFailed(props.row.id)"
                class="text-caption text-grey-6"
              >
                未取得高風險作業認證
              </span>
            </div>
          </q-td>
        </template>

        <template #body-cell-entryStatus="props">
          <q-td :props="props">
            <div class="row items-center q-gutter-xs">
              <StatusBadge
                :label="WORKER_ENTRY_STATUS_META[props.row.entryStatus as WorkerEntryStatus].label"
                :bg-hex="WORKER_ENTRY_STATUS_META[props.row.entryStatus as WorkerEntryStatus].bgHex"
                :text-hex="WORKER_ENTRY_STATUS_META[props.row.entryStatus as WorkerEntryStatus].textHex"
              />
            </div>
            <div class="text-caption text-grey-6 ss-mono" style="font-size: 11px">
              {{ getWorkerCardLabel(props.row.id) }}
            </div>
          </q-td>
        </template>

        <template #body-cell-attendance="props">
          <q-td :props="props">
            <div v-if="props.row.isOnSite">
              <q-badge color="positive" label="在場中" class="q-mr-xs" />
              <span class="text-caption ss-mono text-grey-7">{{ formatDateTime(props.row.todayCheckInAt).slice(11) }}</span>
            </div>
            <div v-else class="text-caption text-grey-6">
              {{ props.row.todayCheckOutAt ? `已離場 ${formatDateTime(props.row.todayCheckOutAt).slice(11)}` : '未進場' }}
            </div>
          </q-td>
        </template>

        <template #body-cell-actions="props">
          <q-td :props="props" class="text-right no-wrap">
            <q-btn
              v-if="auth.canManageWorkers"
              flat
              dense
              size="sm"
              :color="props.row.isOnSite ? 'amber-9' : 'positive'"
              :icon="props.row.isOnSite ? 'logout' : 'login'"
              :label="props.row.isOnSite ? '離場' : '進場'"
              @click="handleAttendance(props.row)"
            />
            <q-btn flat dense size="sm" color="secondary" icon="qr_code_2" @click="openQr(props.row)">
              <q-tooltip>QR 識別證</q-tooltip>
            </q-btn>
            <q-btn flat dense size="sm" color="primary" icon="visibility" @click="openDetail(props.row)">
              <q-tooltip>資格與詳情</q-tooltip>
            </q-btn>
            <q-btn
              v-if="auth.canManageWorkers"
              flat
              dense
              size="sm"
              color="grey-8"
              icon="edit"
              @click="openEditWorker(props.row)"
            >
              <q-tooltip>編輯人員</q-tooltip>
            </q-btn>
          </q-td>
        </template>
      </q-table>
    </div>

    <!-- Worker Create/Edit Dialog -->
    <q-dialog v-model="formOpen" persistent>
      <q-card style="width: 600px; max-width: 95vw">
        <q-card-section class="row items-center justify-between bg-grey-1 q-py-sm">
          <div class="text-subtitle1 text-weight-bold">
            {{ editingWorkerId ? '編輯施工人員資料' : '新增施工人員' }}
          </div>
          <q-btn flat round dense icon="close" v-close-popup />
        </q-card-section>
        <q-separator />

        <q-form @submit.prevent="submitWorkerForm">
          <q-card-section class="row q-col-gutter-md">
            <div class="col-12 col-sm-6">
              <q-input v-model="workerForm.name" outlined dense label="人員姓名 *" :rules="[(v) => !!v?.trim() || '必填']" />
            </div>
            <div class="col-12 col-sm-6">
              <q-input v-model="workerForm.employeeCode" outlined dense label="工號（留空自動產生）" />
            </div>
            <div class="col-12 col-sm-6">
              <q-select
                v-model="workerForm.contractorId"
                :options="store.scopedContractors.map((c) => ({ label: c.companyName, value: c.id }))"
                emit-value
                map-options
                outlined
                dense
                :disable="auth.isContractor"
                label="所屬承攬商 *"
              />
            </div>
            <div class="col-12 col-sm-6">
              <q-select
                v-model="workerForm.zoneId"
                :options="store.zones.map((z) => ({ label: z.name, value: z.id }))"
                emit-value
                map-options
                outlined
                dense
                label="主要施工工區 *"
              />
            </div>
            <div class="col-12 col-sm-6">
              <q-input v-model="workerForm.trade" outlined dense label="工種 *" :rules="[(v) => !!v?.trim() || '必填']" />
            </div>
            <div class="col-12 col-sm-6">
              <q-select
                v-model="workerForm.entryStatus"
                :options="entryStatusOptions"
                emit-value
                map-options
                outlined
                dense
                label="進場資格狀態 *"
              />
            </div>
            <div class="col-12 col-sm-6">
              <q-input v-model="workerForm.phone" outlined dense label="聯絡電話" />
            </div>
            <div class="col-12 col-sm-6">
              <q-input v-model="workerForm.emergencyContact" outlined dense label="緊急聯絡人" />
            </div>
          </q-card-section>
          <q-separator />
          <q-card-actions align="right" class="q-pa-md">
            <q-btn flat label="取消" v-close-popup />
            <q-btn unelevated color="primary" type="submit" :loading="saving" label="儲存人員資料" />
          </q-card-actions>
        </q-form>
      </q-card>
    </q-dialog>

    <!-- Worker Detail & Certificates/Trainings Dialog -->
    <q-dialog v-model="detailOpen">
      <q-card v-if="selectedWorker" style="width: 780px; max-width: 95vw">
        <q-card-section class="row items-center justify-between bg-grey-1 q-py-sm">
          <div>
            <div class="row items-center q-gutter-sm">
              <span class="text-subtitle1 text-weight-bold">{{ selectedWorker.name }}</span>
              <StatusBadge
                :label="WORKER_ENTRY_STATUS_META[selectedWorker.entryStatus].label"
                :bg-hex="WORKER_ENTRY_STATUS_META[selectedWorker.entryStatus].bgHex"
                :text-hex="WORKER_ENTRY_STATUS_META[selectedWorker.entryStatus].textHex"
              />
            </div>
            <div class="text-caption text-grey-7">
              {{ store.getContractorName(selectedWorker.contractorId) }} · {{ selectedWorker.trade }} · {{ selectedWorker.employeeCode }}
            </div>
          </div>
          <q-btn flat round dense icon="close" v-close-popup />
        </q-card-section>
        <q-separator />

        <q-card-section class="q-gutter-md" style="max-height: 70vh; overflow-y: auto">
          <!-- Clear Separation: Access Card Eligibility vs High-Risk Work Skill Certifications (Scenario E) -->
          <div class="row q-col-gutter-sm">
            <div class="col-12 col-sm-6">
              <div class="q-pa-sm rounded-borders bg-grey-1" style="border: 1px solid #e2e8f0">
                <div class="text-caption text-weight-bold text-grey-8 q-mb-xs">工作證與進場資格（獨立判定）</div>
                <div class="row items-center q-gutter-xs q-mb-xs">
                  <q-badge
                    :color="selectedWorkerAccess?.status === 'ELIGIBLE' ? 'positive' : 'negative'"
                    :label="selectedWorkerAccess?.status === 'ELIGIBLE' ? '符合進場條件' : '不符合進場條件'"
                  />
                  <span class="text-caption ss-mono text-grey-7">{{ selectedWorkerAccess?.cardNo || '無有效工作證' }}</span>
                </div>
                <div v-if="selectedWorkerAccess?.reasons.length" class="text-caption text-negative">
                  原因：{{ selectedWorkerAccess.reasons.join('；') }}
                </div>
                <div v-else class="text-caption text-grey-7">
                  可進入授權工區，但不等同具備高風險作業資格。
                </div>
              </div>
            </div>
            <div class="col-12 col-sm-6">
              <div class="q-pa-sm rounded-borders bg-grey-1" style="border: 1px solid #e2e8f0">
                <div class="row items-center justify-between q-mb-xs">
                  <span class="text-caption text-weight-bold text-grey-8">高風險作業數位技能認證（獨立判定）</span>
                  <q-btn flat dense size="xs" color="primary" label="前往訓練認證" to="/training" />
                </div>
                <div class="row q-gutter-xs" v-if="getWorkerActiveSkillCerts(selectedWorker.id).length">
                  <q-badge
                    v-for="sc in getWorkerActiveSkillCerts(selectedWorker.id)"
                    :key="sc.id"
                    color="primary"
                    :label="`${PERMIT_WORK_TYPE_META[sc.workType].label}·${store.getWorkRoleName(sc.workRoleId)}`"
                  />
                </div>
                <div v-else class="text-caption text-warning">
                  尚未取得任何高風險作業數位技能認證（不得指派高風險作業）。
                </div>
              </div>
            </div>
          </div>

          <!-- Certificates -->
          <div>
            <div class="row items-center justify-between q-mb-xs">
              <div class="ss-section-title">特殊作業證照紀錄</div>
              <q-btn
                v-if="auth.canManageWorkers"
                flat
                dense
                size="sm"
                color="primary"
                icon="add"
                label="新增證照"
                @click="addCertOpen = true"
              />
            </div>
            <q-list dense bordered separator class="rounded-borders" v-if="selectedWorkerCerts.length">
              <q-item v-for="cert in selectedWorkerCerts" :key="cert.id">
                <q-item-section>
                  <q-item-label class="text-weight-medium">{{ cert.certificateName }}</q-item-label>
                  <q-item-label caption>
                    證號：{{ cert.certificateNo }} · 發證：{{ cert.issuedDate }} · 效期：{{ cert.expiryDate || '無固定到期日（依可設定規則）' }}
                  </q-item-label>
                </q-item-section>
                <q-item-section side>
                  <q-badge
                    :color="certBadgeColor(cert.expiryDate, cert.ruleId)"
                    :label="certBadgeLabel(cert.expiryDate, cert.ruleId)"
                  />
                </q-item-section>
              </q-item>
            </q-list>
            <div v-else class="text-caption text-grey-6 q-pa-sm bg-grey-1 rounded-borders">尚無登錄特殊作業證照</div>
          </div>

          <!-- Trainings -->
          <div>
            <div class="row items-center justify-between q-mb-xs">
              <div class="ss-section-title">教育訓練紀錄</div>
              <q-btn
                v-if="auth.canManageWorkers"
                flat
                dense
                size="sm"
                color="primary"
                icon="add"
                label="新增訓練"
                @click="addTrnOpen = true"
              />
            </div>
            <q-list dense bordered separator class="rounded-borders" v-if="selectedWorkerTrainings.length">
              <q-item v-for="trn in selectedWorkerTrainings" :key="trn.id">
                <q-item-section>
                  <q-item-label class="text-weight-medium">{{ trn.courseName }}</q-item-label>
                  <q-item-label caption>
                    時數：{{ trn.hours }}h · 完成日：{{ trn.completedDate || '尚未完成' }} · 有效期限：{{ trn.expiryDate || '無固定到期日' }}
                  </q-item-label>
                </q-item-section>
                <q-item-section side>
                  <q-badge
                    :color="trn.status === 'PENDING' ? 'warning' : certBadgeColor(trn.expiryDate, trn.ruleId)"
                    :label="trn.status === 'PENDING' ? '待補訓練' : certBadgeLabel(trn.expiryDate, trn.ruleId)"
                  />
                </q-item-section>
              </q-item>
            </q-list>
            <div v-else class="text-caption text-grey-6 q-pa-sm bg-grey-1 rounded-borders">尚無教育訓練紀錄</div>
          </div>
        </q-card-section>
      </q-card>
    </q-dialog>

    <!-- Add Certificate Mini Dialog -->
    <q-dialog v-model="addCertOpen">
      <q-card style="width: 460px; max-width: 92vw">
        <q-card-section class="text-subtitle1 text-weight-bold">新增特殊作業證照</q-card-section>
        <q-form @submit.prevent="submitAddCert">
          <q-card-section class="q-gutter-sm">
            <q-select
              v-model="certForm.ruleId"
              :options="certRuleOptions"
              emit-value
              map-options
              outlined
              dense
              label="證照資格規則 *"
            />
            <q-input v-model="certForm.certificateNo" outlined dense label="證照編號 *" :rules="[(v) => !!v?.trim() || '必填']" />
            <q-input v-model="certForm.issuedDate" type="date" outlined dense label="發證日期" />
            <q-input v-model="certForm.expiryDate" type="date" outlined dense label="有效期限（若規則無固定效期可留空）" />
          </q-card-section>
          <q-card-actions align="right" class="q-pa-md">
            <q-btn flat label="取消" v-close-popup />
            <q-btn unelevated color="primary" type="submit" label="新增證照" />
          </q-card-actions>
        </q-form>
      </q-card>
    </q-dialog>

    <!-- Add Training Mini Dialog -->
    <q-dialog v-model="addTrnOpen">
      <q-card style="width: 460px; max-width: 92vw">
        <q-card-section class="text-subtitle1 text-weight-bold">新增教育訓練紀錄</q-card-section>
        <q-form @submit.prevent="submitAddTrn">
          <q-card-section class="q-gutter-sm">
            <q-select
              v-model="trnForm.ruleId"
              :options="trnRuleOptions"
              emit-value
              map-options
              outlined
              dense
              label="訓練課程規則 *"
            />
            <q-input v-model="trnForm.completedDate" type="date" outlined dense label="完成日期" />
            <q-input v-model="trnForm.expiryDate" type="date" outlined dense label="有效期限（依規則選填）" />
            <q-input v-model.number="trnForm.hours" type="number" outlined dense label="訓練時數" />
          </q-card-section>
          <q-card-actions align="right" class="q-pa-md">
            <q-btn flat label="取消" v-close-popup />
            <q-btn unelevated color="primary" type="submit" label="新增訓練紀錄" />
          </q-card-actions>
        </q-form>
      </q-card>
    </q-dialog>

    <WorkerQrModal v-model="qrOpen" :worker="qrWorker" />
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useQuasar, type QTableColumn } from 'quasar';
import type { Worker, WorkerEntryStatus } from '@/types';
import { useAuthStore } from '@/stores/authStore';
import { usePlatformStore } from '@/stores/platformStore';
import {
  ACCESS_CARD_TYPE_LABELS,
  PERMIT_WORK_TYPE_META,
  WORKER_ENTRY_STATUS_META,
} from '@/constants/safety';
import { evaluateRecordExpiry } from '@/utils/qualification';
import { formatDateTime, offsetDateOnly } from '@/utils/date';
import {
  contractorWorkerApiService,
  formatTaipeiDisplay,
  QUALIFICATION_STATUS_META,
  type LiveAttendanceRecord,
  type LiveAttendanceSummary,
  type LiveDemoQrSample,
  type LiveWorkerDetailResponse,
  type LiveWorkerItem,
  type LiveZoneOption,
} from '@/services/contractorWorkerApiService';
import QRCode from 'qrcode';
import PageHeader from '@/components/common/PageHeader.vue';
import StatusBadge from '@/components/common/StatusBadge.vue';
import WorkerQrModal from './WorkerQrModal.vue';
import LiveWorkerQrBadgeModal from './LiveWorkerQrBadgeModal.vue';

const $q = useQuasar();
const route = useRoute();
const auth = useAuthStore();
const store = usePlatformStore();

const dataSourceMode = ref<'live' | 'sandbox'>('live');
const liveTab = ref<'workers' | 'attendance' | 'qrSamples'>('workers');
const liveLoading = ref(false);
const liveError = ref('');
const liveSummary = ref<LiveAttendanceSummary | null>(null);
const liveZones = ref<LiveZoneOption[]>([]);
const liveWorkers = ref<LiveWorkerItem[]>([]);
const liveWorkersTotal = ref(0);
const liveAttendanceRecords = ref<LiveAttendanceRecord[]>([]);
const liveAttendanceTotal = ref(0);
const liveQrSamples = ref<LiveDemoQrSample[]>([]);
const liveQrImageMap = ref<Record<string, string>>({});
const liveDetailQrUrl = ref('');
const liveQrBadgeOpen = ref(false);
const liveQrBadgeWorker = ref<LiveWorkerItem | null>(null);
const liveSearch = ref('');
const liveZone = ref('ALL');
const liveAttendanceFilter = ref('ALL');
const liveQualFilter = ref('ALL');
const liveWorkerDetailOpen = ref(false);
const liveWorkerDetailLoading = ref(false);
const liveWorkerDetail = ref<LiveWorkerDetailResponse | null>(null);

const liveZoneOptions = computed(() => [
  { label: '全部工區', value: 'ALL' },
  ...liveZones.value.map((z) => ({ label: z.name, value: z.id })),
]);

const liveWorkerColumns: QTableColumn[] = [
  { name: 'name', label: '姓名 / 編號', field: 'name', align: 'left', sortable: true },
  { name: 'contractor', label: '所屬承攬商 / 工種 / 工區', field: 'contractorName', align: 'left' },
  { name: 'qualification', label: '示範資格檢核', field: (r: LiveWorkerItem) => r.qualification.label, align: 'left' },
  { name: 'attendance', label: '目前進場狀態', field: 'attendanceStatus', align: 'left' },
  { name: 'actions', label: '操作', field: 'id', align: 'right' },
];

const liveAttendanceColumns: QTableColumn[] = [
  { name: 'worker', label: '人員', field: (r: LiveAttendanceRecord) => `${r.workerName} (${r.workerCode})`, align: 'left' },
  { name: 'contractor', label: '承攬商', field: 'contractorName', align: 'left' },
  { name: 'zone', label: '工區', field: 'zoneName', align: 'left' },
  { name: 'checkIn', label: '進場時間 (Asia/Taipei)', field: (r: LiveAttendanceRecord) => formatTaipeiDisplay(r.checkInAt), align: 'left' },
  { name: 'checkOut', label: '離場時間 (Asia/Taipei)', field: (r: LiveAttendanceRecord) => formatTaipeiDisplay(r.checkOutAt), align: 'left' },
  { name: 'status', label: '狀態', field: 'status', align: 'left' },
];

async function loadLiveWorkers() {
  liveLoading.value = true;
  liveError.value = '';
  try {
    const res = await contractorWorkerApiService.listWorkers({
      page: 1,
      pageSize: 100,
      zoneId: liveZone.value,
      q: liveSearch.value,
      attendanceStatus: liveAttendanceFilter.value,
      qualificationStatus: liveQualFilter.value,
    });
    liveWorkers.value = res.workers;
    liveWorkersTotal.value = res.total;
    if (res.zones?.length) liveZones.value = res.zones;
  } catch (err) {
    liveError.value = err instanceof Error ? err.message : '載入人員資料失敗';
  } finally {
    liveLoading.value = false;
  }
}

async function loadLiveAll() {
  liveLoading.value = true;
  liveError.value = '';
  try {
    const [sumRes, workersRes, attRes, qrRes] = await Promise.all([
      contractorWorkerApiService.getAttendanceSummary(),
      contractorWorkerApiService.listWorkers({
        page: 1,
        pageSize: 100,
        zoneId: liveZone.value,
        q: liveSearch.value,
        attendanceStatus: liveAttendanceFilter.value,
        qualificationStatus: liveQualFilter.value,
      }),
      contractorWorkerApiService.listAttendance({ page: 1, pageSize: 50 }),
      contractorWorkerApiService.listDemoQrSamples(),
    ]);
    liveSummary.value = sumRes.summary;
    liveZones.value = sumRes.zones;
    liveWorkers.value = workersRes.workers;
    liveWorkersTotal.value = workersRes.total;
    liveAttendanceRecords.value = attRes.records;
    liveAttendanceTotal.value = attRes.total;
    liveQrSamples.value = qrRes.samples;

    // Pre-generate scannable QR PNG data URLs for all 12 curated demo samples
    const nextMap: Record<string, string> = {};
    for (const s of qrRes.samples) {
      const payload = s.worker.qrPayload || `SAFESITE:v1:DEMO:${s.worker.id}`;
      nextMap[s.worker.id] = await QRCode.toDataURL(payload, {
        errorCorrectionLevel: 'M',
        margin: 2,
        width: 260,
        color: { dark: '#0F172A', light: '#FFFFFF' },
      });
    }
    liveQrImageMap.value = nextMap;
  } catch (err) {
    liveError.value = err instanceof Error ? err.message : '無法連線至雲端進出場 API';
  } finally {
    liveLoading.value = false;
  }
}

function openLiveQrBadge(worker: LiveWorkerItem) {
  liveQrBadgeWorker.value = worker;
  liveQrBadgeOpen.value = true;
}

async function downloadSampleQr(worker: LiveWorkerItem, prebuiltUrl?: string) {
  const payload = worker.qrPayload || `SAFESITE:v1:DEMO:${worker.id}`;
  const dataUrl =
    prebuiltUrl ||
    liveQrImageMap.value[worker.id] ||
    (await QRCode.toDataURL(payload, { errorCorrectionLevel: 'M', margin: 2, width: 320 }));
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = `SafeSite_QR_${worker.workerCode}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

async function openLiveWorkerDetail(workerId: string) {
  liveWorkerDetailOpen.value = true;
  liveWorkerDetailLoading.value = true;
  liveWorkerDetail.value = null;
  liveDetailQrUrl.value = '';
  try {
    const detail = await contractorWorkerApiService.getWorkerDetail(workerId);
    liveWorkerDetail.value = detail;
    const payload = detail.worker.qrPayload || `SAFESITE:v1:DEMO:${detail.worker.id}`;
    liveDetailQrUrl.value = await QRCode.toDataURL(payload, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 240,
      color: { dark: '#0F172A', light: '#FFFFFF' },
    });
  } catch (err) {
    $q.notify({ type: 'negative', message: err instanceof Error ? err.message : '無法載入人員詳情' });
  } finally {
    liveWorkerDetailLoading.value = false;
  }
}

onMounted(() => {
  void loadLiveAll();
});

const searchText = ref('');
const contractorFilter = ref('ALL');
const statusFilter = ref('ALL');
const onlyOnSite = ref(false);
const onlyIssueWorkers = ref(false);

watch(
  () => route.query,
  (q) => {
    onlyOnSite.value = q.onSite === '1';
    onlyIssueWorkers.value = q.issue === '1';
    if (typeof q.contractorId === 'string' && q.contractorId) {
      contractorFilter.value = q.contractorId;
    }
  },
  { immediate: true }
);

const formOpen = ref(false);
const editingWorkerId = ref<string | null>(null);
const saving = ref(false);

const detailOpen = ref(false);
const selectedWorkerId = ref<string | null>(null);
const qrOpen = ref(false);
const qrWorker = ref<Worker | null>(null);

const addCertOpen = ref(false);
const addTrnOpen = ref(false);

const workerForm = reactive({
  employeeCode: '',
  name: '',
  contractorId: 'CTR-001',
  trade: '',
  zoneId: 'ZONE-A',
  phone: '',
  emergencyContact: '',
  entryStatus: 'QUALIFIED' as WorkerEntryStatus,
});

const certForm = reactive({
  ruleId: 'RULE-CERT-HOTWORK',
  certificateNo: '',
  issuedDate: offsetDateOnly(-30),
  expiryDate: offsetDateOnly(730),
});

const trnForm = reactive({
  ruleId: 'RULE-TRN-GENERAL',
  completedDate: offsetDateOnly(0),
  expiryDate: offsetDateOnly(365),
  hours: 6,
});

const columns: QTableColumn[] = [
  { name: 'name', label: '姓名 / 工號', field: 'name', align: 'left', sortable: true },
  { name: 'contractor', label: '承攬商 / 工種', field: 'contractorId', align: 'left' },
  { name: 'qualifications', label: '特殊作業資格', field: 'id', align: 'left' },
  { name: 'entryStatus', label: '進場資格狀態', field: 'entryStatus', align: 'left' },
  { name: 'attendance', label: '今日進出狀態', field: 'isOnSite', align: 'left' },
  { name: 'actions', label: '操作', field: 'id', align: 'right' },
];

const entryStatusOptions = (Object.keys(WORKER_ENTRY_STATUS_META) as WorkerEntryStatus[]).map((s) => ({
  label: WORKER_ENTRY_STATUS_META[s].label,
  value: s,
}));

const statusFilterOptions = [{ label: '全部狀態', value: 'ALL' }, ...entryStatusOptions];

const contractorFilterOptions = computed(() => [
  { label: '全部承攬商', value: 'ALL' },
  ...store.scopedContractors.map((c) => ({ label: c.companyName, value: c.id })),
]);

const certRuleOptions = computed(() =>
  store.qualificationRules
    .filter((r) => r.category === 'CERTIFICATE')
    .map((r) => ({ label: r.name, value: r.id }))
);

const trnRuleOptions = computed(() =>
  store.qualificationRules
    .filter((r) => r.category === 'TRAINING')
    .map((r) => ({ label: r.name, value: r.id }))
);

const onSiteCount = computed(() => store.scopedWorkers.filter((w) => w.isOnSite).length);

const alertSummary = computed(() => {
  const workerIds = new Set(store.scopedWorkers.map((w) => w.id));
  const expiredOrBlocked = store.scopedWorkers.filter((w) => w.entryStatus !== 'QUALIFIED').length;
  const expiringSoon =
    store.certificates.filter((c) => {
      if (!workerIds.has(c.workerId)) return false;
      const rule = store.qualificationRules.find((r) => r.id === c.ruleId);
      return evaluateRecordExpiry(c.expiryDate, rule) === 'EXPIRING_SOON';
    }).length +
    store.trainings.filter((t) => {
      if (!workerIds.has(t.workerId)) return false;
      const rule = store.qualificationRules.find((r) => r.id === t.ruleId);
      return evaluateRecordExpiry(t.expiryDate, rule) === 'EXPIRING_SOON';
    }).length;
  return { expiredOrBlocked, expiringSoon, total: expiredOrBlocked + expiringSoon };
});

const filteredWorkers = computed(() => {
  const kw = searchText.value.trim().toLowerCase();
  return store.scopedWorkers.filter((w) => {
    if (onlyOnSite.value && !w.isOnSite) return false;
    if (onlyIssueWorkers.value) {
      const access = store.evaluateAccess(w.id);
      const hasFailed = hasWorkerExamFailed(w.id);
      const isAbnormal = w.entryStatus !== 'QUALIFIED' || (access && access.status !== 'ELIGIBLE') || hasFailed;
      if (!isAbnormal) return false;
    }
    if (contractorFilter.value !== 'ALL' && w.contractorId !== contractorFilter.value) return false;
    if (statusFilter.value !== 'ALL' && w.entryStatus !== statusFilter.value) return false;
    if (!kw) return true;
    return (
      w.name.toLowerCase().includes(kw) ||
      w.employeeCode.toLowerCase().includes(kw) ||
      w.trade.toLowerCase().includes(kw)
    );
  });
});

const selectedWorker = computed(() =>
  selectedWorkerId.value ? store.workers.find((w) => w.id === selectedWorkerId.value) ?? null : null
);
const selectedWorkerAccess = computed(() =>
  selectedWorkerId.value ? store.evaluateAccess(selectedWorkerId.value) : null
);
const selectedWorkerCerts = computed(() =>
  selectedWorkerId.value ? store.certificates.filter((c) => c.workerId === selectedWorkerId.value) : []
);
const selectedWorkerTrainings = computed(() =>
  selectedWorkerId.value ? store.trainings.filter((t) => t.workerId === selectedWorkerId.value) : []
);

function getWorkerActiveSkillCerts(workerId: string) {
  return store.skillCertifications.filter((sc) => sc.workerId === workerId && sc.status === 'ACTIVE');
}

function hasWorkerExamFailed(workerId: string) {
  return store.trainingEnrollments.some((e) => e.workerId === workerId && e.status === 'EXAM_FAILED');
}

function getWorkerCardLabel(workerId: string) {
  const card = store.accessCards.find((c) => c.workerId === workerId);
  if (!card) return '尚未核發工作證';
  return `${ACCESS_CARD_TYPE_LABELS[card.cardType]} · ${card.cardNo}`;
}

function certBadgeColor(expiryDate: string | null, ruleId: string) {
  const rule = store.qualificationRules.find((r) => r.id === ruleId);
  const st = evaluateRecordExpiry(expiryDate, rule);
  if (st === 'EXPIRED') return 'negative';
  if (st === 'EXPIRING_SOON') return 'warning';
  return 'positive';
}

function certBadgeLabel(expiryDate: string | null, ruleId: string) {
  const rule = store.qualificationRules.find((r) => r.id === ruleId);
  const st = evaluateRecordExpiry(expiryDate, rule);
  if (st === 'EXPIRED') return '已逾期';
  if (st === 'EXPIRING_SOON') return '即將到期';
  return '有效';
}

function openDetail(w: Worker) {
  selectedWorkerId.value = w.id;
  detailOpen.value = true;
}

function openQr(w: Worker) {
  qrWorker.value = w;
  qrOpen.value = true;
}

function openCreateWorker() {
  editingWorkerId.value = null;
  Object.assign(workerForm, {
    employeeCode: '',
    name: '',
    contractorId: auth.isContractor ? auth.activeContractorId : store.contractors[0]?.id || 'CTR-001',
    trade: '',
    zoneId: auth.activeZoneId !== 'ALL' ? auth.activeZoneId : 'ZONE-A',
    phone: '',
    emergencyContact: '',
    entryStatus: 'QUALIFIED',
  });
  formOpen.value = true;
}

function openEditWorker(w: Worker) {
  editingWorkerId.value = w.id;
  Object.assign(workerForm, {
    employeeCode: w.employeeCode,
    name: w.name,
    contractorId: w.contractorId,
    trade: w.trade,
    zoneId: w.zoneId,
    phone: w.phone,
    emergencyContact: w.emergencyContact,
    entryStatus: w.entryStatus,
  });
  formOpen.value = true;
}

async function submitWorkerForm() {
  saving.value = true;
  try {
    if (editingWorkerId.value) {
      await store.updateWorker(editingWorkerId.value, { ...workerForm });
      $q.notify({ type: 'positive', message: '已更新人員資料' });
    } else {
      await store.createWorker({
        siteId: auth.activeSiteId,
        employeeCode: workerForm.employeeCode,
        name: workerForm.name,
        contractorId: workerForm.contractorId,
        trade: workerForm.trade,
        zoneId: workerForm.zoneId,
        phone: workerForm.phone,
        emergencyContact: workerForm.emergencyContact,
        entryStatus: workerForm.entryStatus,
        isOnSite: false,
        todayCheckInAt: null,
        todayCheckOutAt: null,
      });
      $q.notify({ type: 'positive', message: '已新增施工人員' });
    }
    formOpen.value = false;
  } catch (err) {
    $q.notify({ type: 'negative', message: err instanceof Error ? err.message : '操作失敗' });
  } finally {
    saving.value = false;
  }
}

async function handleAttendance(w: Worker) {
  const action = w.isOnSite ? 'CHECK_OUT' : 'CHECK_IN';
  try {
    await store.toggleWorkerAttendance(w.id, action);
    $q.notify({
      type: 'positive',
      message: `${w.name} 已完成${action === 'CHECK_IN' ? '模擬進場' : '模擬離場'}登記`,
    });
  } catch (err) {
    $q.notify({ type: 'negative', message: err instanceof Error ? err.message : '進出登記失敗' });
  }
}

async function submitAddCert() {
  if (!selectedWorker.value) return;
  const rule = store.qualificationRules.find((r) => r.id === certForm.ruleId);
  try {
    await store.addWorkerCertificate({
      workerId: selectedWorker.value.id,
      ruleId: certForm.ruleId,
      certificateName: rule?.name || '特殊作業證照',
      certificateNo: certForm.certificateNo,
      issuer: '職安技能檢定示範中心',
      issuedDate: certForm.issuedDate,
      expiryDate: certForm.expiryDate || null,
      status: 'VALID',
    });
    $q.notify({ type: 'positive', message: '已新增特殊作業證照紀錄' });
    addCertOpen.value = false;
    certForm.certificateNo = '';
  } catch (err) {
    $q.notify({ type: 'negative', message: err instanceof Error ? err.message : '新增失敗' });
  }
}

async function submitAddTrn() {
  if (!selectedWorker.value) return;
  const rule = store.qualificationRules.find((r) => r.id === trnForm.ruleId);
  try {
    await store.addWorkerTraining({
      workerId: selectedWorker.value.id,
      ruleId: trnForm.ruleId,
      courseName: rule?.name || '安全衛生訓練',
      trainer: '工安訓練室（示範）',
      completedDate: trnForm.completedDate || null,
      expiryDate: trnForm.expiryDate || null,
      hours: trnForm.hours,
      status: trnForm.completedDate ? 'COMPLETED' : 'PENDING',
    });
    $q.notify({ type: 'positive', message: '已新增教育訓練紀錄' });
    addTrnOpen.value = false;
  } catch (err) {
    $q.notify({ type: 'negative', message: err instanceof Error ? err.message : '新增失敗' });
  }
}
</script>

<template>
  <div class="ss-page">
    <PageHeader
      title="教育訓練與技能認證 (Training & Certification)"
      subtitle="完整流程管理：資格審查 → 課程報名 → 課堂／實作訓練 → 測驗成績確認 → 人工核發數位技能認證，與 10 大作業資格矩陣即時連動"
    >
      <template #actions>
        <q-btn
          v-if="auth.canEnrollTraining"
          outline
          color="primary"
          icon="person_add"
          label="人員課程報名"
          @click="openEnrollDialog()"
        />
        <q-btn
          v-if="auth.canManageTrainingCourses"
          unelevated
          color="primary"
          icon="add"
          label="建立訓練課程"
          @click="courseDialogOpen = true"
        />
      </template>
    </PageHeader>

    <!-- 4 Training Summary KPI Cards -->
    <div class="row q-col-gutter-sm q-mb-md">
      <div class="col-6 col-md-3">
        <div class="ss-card q-pa-md">
          <div class="text-caption text-grey-7">待資格審查人數</div>
          <div class="ss-kpi-value" :class="trainingKpis.pendingEligibility > 0 ? 'text-warning' : 'text-grey-9'">
            {{ trainingKpis.pendingEligibility }} 人
          </div>
        </div>
      </div>
      <div class="col-6 col-md-3">
        <div class="ss-card q-pa-md">
          <div class="text-caption text-grey-7">待完成訓練／測驗人數</div>
          <div class="ss-kpi-value text-primary">{{ trainingKpis.pendingTraining }} 人</div>
        </div>
      </div>
      <div class="col-6 col-md-3">
        <div class="ss-card q-pa-md">
          <div class="text-caption text-grey-7">測驗未通過人數</div>
          <div class="ss-kpi-value" :class="trainingKpis.examFailed > 0 ? 'text-negative' : 'text-positive'">
            {{ trainingKpis.examFailed }} 人
          </div>
        </div>
      </div>
      <div class="col-6 col-md-3">
        <div class="ss-card q-pa-md">
          <div class="text-caption text-grey-7">已取得有效認證人數</div>
          <div class="ss-kpi-value text-positive">{{ trainingKpis.certifiedWorkers }} 人</div>
        </div>
      </div>
    </div>

    <!-- Main Module Tabs -->
    <div class="ss-card q-mb-md">
      <q-tabs v-model="activeTab" dense align="left" active-color="primary" indicator-color="primary" class="q-px-md">
        <q-tab name="matrix" label="人員作業資格矩陣" icon="grid_view" />
        <q-tab name="enrollments" :label="`訓練流程與測驗成績 (${store.scopedEnrollments.length})`" icon="assignment" />
        <q-tab name="courses" :label="`課程與門檻規則 (${store.trainingCourses.length})`" icon="menu_book" />
        <q-tab name="certifications" :label="`數位技能認證 (${store.scopedCertifications.length})`" icon="workspace_premium" />
      </q-tabs>
    </div>

    <!-- TAB 1: Qualification Matrix -->
    <QualificationMatrixTab v-if="activeTab === 'matrix'" @quick-enroll="handleQuickEnroll" />

    <!-- TAB 2: Enrollments, Attendance & Assessments (Dual Perspective: Course / Worker) -->
    <div v-else-if="activeTab === 'enrollments'">
      <div class="ss-card q-pa-md q-mb-md">
        <div class="row q-col-gutter-sm items-center">
          <div class="col-12 col-sm-4 col-md-3">
            <q-input v-model="enrSearch" outlined dense clearable placeholder="搜尋人員姓名或課程名稱...">
              <template #prepend><q-icon name="search" /></template>
            </q-input>
          </div>
          <div class="col-6 col-sm-4 col-md-3">
            <q-select
              v-model="enrStatusFilter"
              :options="enrStatusOptions"
              emit-value
              map-options
              outlined
              dense
              label="訓練流程狀態"
            />
          </div>
          <q-space />
          <div class="col-auto">
            <q-btn-toggle
              v-model="enrViewMode"
              dense
              unelevated
              no-caps
              toggle-color="primary"
              color="grey-2"
              text-color="grey-8"
              :options="[
                { label: '人員視角', value: 'worker' },
                { label: '課程視角', value: 'course' },
              ]"
            />
          </div>
        </div>
      </div>

      <div class="ss-card">
        <q-table
          flat
          class="ss-table-clean"
          :rows="filteredEnrollments"
          :columns="enrColumns"
          row-key="id"
          :pagination="{ rowsPerPage: 12 }"
        >
          <template #body-cell-worker="props">
            <q-td :props="props">
              <div class="text-weight-bold">{{ store.getWorkerById(props.row.workerId)?.name || props.row.workerId }}</div>
              <div class="text-caption text-grey-6">
                {{ store.getContractorName(store.getWorkerById(props.row.workerId)?.contractorId) }}
              </div>
            </q-td>
          </template>
          <template #body-cell-course="props">
            <q-td :props="props">
              <div class="text-weight-medium">{{ store.getCourseName(props.row.courseId) }}</div>
              <div class="text-caption text-grey-6">
                適用角色：{{ store.getWorkRoleName(props.row.workRoleId) }} · 規則 {{ props.row.ruleVersion }}
              </div>
            </q-td>
          </template>
          <template #body-cell-exam="props">
            <q-td :props="props">
              <div v-if="getLatestAssessment(props.row.id)" class="ss-mono text-caption">
                筆試 <b>{{ getLatestAssessment(props.row.id)!.writtenScore }}</b> / 門檻 {{ getLatestAssessment(props.row.id)!.passingScoreSnapshot }}
                <q-badge
                  class="q-ml-xs"
                  :color="getLatestAssessment(props.row.id)!.passed ? 'positive' : 'negative'"
                  :label="getLatestAssessment(props.row.id)!.passed ? '合格' : '未通過'"
                />
              </div>
              <span v-else class="text-caption text-grey-5">尚未測驗</span>
            </q-td>
          </template>
          <template #body-cell-status="props">
            <q-td :props="props">
              <StatusBadge
                :label="TRAINING_ENROLLMENT_STATUS_META[props.row.status as TrainingEnrollmentStatus].label"
                :bg-hex="TRAINING_ENROLLMENT_STATUS_META[props.row.status as TrainingEnrollmentStatus].bgHex"
                :text-hex="TRAINING_ENROLLMENT_STATUS_META[props.row.status as TrainingEnrollmentStatus].textHex"
              />
            </q-td>
          </template>
          <template #body-cell-actions="props">
            <q-td :props="props" class="text-right no-wrap q-gutter-xs">
              <q-btn
                v-if="props.row.status === 'PENDING_ELIGIBILITY' && auth.canManageTrainingCourses"
                unelevated
                dense
                size="sm"
                color="primary"
                label="核准資格"
                @click="handleApproveEligibility(props.row.id)"
              />
              <q-btn
                v-if="['PENDING_CLASS', 'IN_TRAINING'].includes(props.row.status) && auth.canManageTrainingCourses"
                unelevated
                dense
                size="sm"
                color="blue-8"
                label="登錄完訓"
                @click="handleCompleteAttendance(props.row)"
              />
              <q-btn
                v-if="['PENDING_EXAM', 'EXAM_FAILED'].includes(props.row.status) && auth.canManageTrainingCourses"
                unelevated
                dense
                size="sm"
                color="indigo-7"
                label="登錄測驗成績"
                @click="openExamDialog(props.row)"
              />
              <q-btn
                v-if="props.row.status === 'PASSED' && auth.canManageTrainingCourses"
                unelevated
                dense
                size="sm"
                color="positive"
                icon="verified"
                label="人工核發認證"
                @click="handleIssueCert(props.row.id)"
              />
            </q-td>
          </template>
        </q-table>
      </div>
    </div>

    <!-- TAB 3: Courses & Configurable Passing Thresholds -->
    <div v-else-if="activeTab === 'courses'" class="ss-card">
      <q-table
        flat
        class="ss-table-clean"
        :rows="store.trainingCourses"
        :columns="courseColumns"
        row-key="id"
        :pagination="{ rowsPerPage: 12 }"
      >
        <template #body-cell-courseName="props">
          <q-td :props="props">
            <div class="text-weight-bold">{{ props.row.courseName }}</div>
            <div class="text-caption text-grey-6 ss-mono">
              {{ props.row.courseCode }} · 規則 {{ props.row.ruleVersion }} · 講師：{{ props.row.instructor }}
            </div>
          </q-td>
        </template>
        <template #body-cell-workType="props">
          <q-td :props="props">
            <q-badge
              :color="PERMIT_WORK_TYPE_META[props.row.workType as PermitWorkType].color"
              :label="PERMIT_WORK_TYPE_META[props.row.workType as PermitWorkType].label"
            />
            <div class="text-caption text-grey-6 q-mt-xs">
              {{ props.row.workRoleIds.map((id: string) => store.getWorkRoleName(id)).join('、') }}
            </div>
          </q-td>
        </template>
        <template #body-cell-hours="props">
          <q-td :props="props" class="text-caption">
            <div>課堂：{{ props.row.classroomRequired ? `${props.row.classroomHours}h` : '免' }}</div>
            <div>實作：{{ props.row.practicalRequired ? `${props.row.practicalHours}h` : '免' }}</div>
          </q-td>
        </template>
        <template #body-cell-passingScore="props">
          <q-td :props="props" class="ss-mono">
            <span class="text-weight-bold text-primary">{{ props.row.passingScore }} 分</span>
            <div class="text-caption text-grey-6">
              {{ props.row.requiresExpiry ? `效期 ${props.row.defaultValidDays} 天` : '無固定效期' }}
            </div>
          </q-td>
        </template>
        <template #body-cell-actions="props">
          <q-td :props="props" class="text-right">
            <q-btn
              v-if="auth.canEnrollTraining"
              flat
              dense
              size="sm"
              color="primary"
              label="報名"
              @click="openEnrollDialog(props.row)"
            />
            <q-btn
              v-if="auth.canManageTrainingCourses"
              flat
              dense
              size="sm"
              color="grey-8"
              label="調整門檻"
              @click="openThresholdDialog(props.row)"
            />
          </q-td>
        </template>
      </q-table>
    </div>

    <!-- TAB 4: Digital Skill Certifications -->
    <div v-else class="ss-card">
      <q-table
        flat
        class="ss-table-clean"
        :rows="store.scopedCertifications"
        :columns="certColumns"
        row-key="id"
        :pagination="{ rowsPerPage: 12 }"
      >
        <template #body-cell-certNo="props">
          <q-td :props="props" class="ss-mono text-weight-bold text-primary">
            {{ props.row.certNo }}
          </q-td>
        </template>
        <template #body-cell-worker="props">
          <q-td :props="props">
            <div class="text-weight-bold">{{ store.getWorkerById(props.row.workerId)?.name || props.row.workerId }}</div>
            <div class="text-caption text-grey-6">
              {{ store.getContractorName(store.getWorkerById(props.row.workerId)?.contractorId) }}
            </div>
          </q-td>
        </template>
        <template #body-cell-workRole="props">
          <q-td :props="props">
            <q-badge
              :color="PERMIT_WORK_TYPE_META[props.row.workType as PermitWorkType].color"
              :label="PERMIT_WORK_TYPE_META[props.row.workType as PermitWorkType].label"
            />
            <span class="q-ml-xs text-body2">{{ store.getWorkRoleName(props.row.workRoleId) }}</span>
          </q-td>
        </template>
        <template #body-cell-expiryDate="props">
          <q-td :props="props" class="ss-mono text-caption">
            {{ props.row.expiryDate || '無固定到期日（依規則）' }}
          </q-td>
        </template>
        <template #body-cell-status="props">
          <q-td :props="props">
            <StatusBadge
              :label="SKILL_CERT_STATUS_META[props.row.status as SkillCertificationStatus].label"
              :bg-hex="SKILL_CERT_STATUS_META[props.row.status as SkillCertificationStatus].bgHex"
              :text-hex="SKILL_CERT_STATUS_META[props.row.status as SkillCertificationStatus].textHex"
            />
          </q-td>
        </template>
        <template #body-cell-actions="props">
          <q-td :props="props" class="text-right no-wrap">
            <q-btn
              flat
              dense
              size="sm"
              color="primary"
              icon="verified_user"
              label="數位標章"
              @click="openBadgeModal(props.row)"
            />
            <q-btn
              v-if="auth.canManageTrainingCourses"
              flat
              dense
              size="sm"
              :color="props.row.status === 'ACTIVE' ? 'warning' : 'positive'"
              :label="props.row.status === 'ACTIVE' ? '暫停認證' : '恢復有效'"
              @click="toggleCertStatus(props.row)"
            />
          </q-td>
        </template>
      </q-table>
    </div>

    <!-- Enroll Worker Dialog -->
    <q-dialog v-model="enrollDialogOpen" persistent>
      <q-card style="width: 520px; max-width: 94vw">
        <q-card-section class="text-subtitle1 text-weight-bold bg-grey-1 q-py-sm">課程報名申請</q-card-section>
        <q-separator />
        <q-form @submit.prevent="submitEnrollment">
          <q-card-section class="q-gutter-sm">
            <q-select
              v-model="enrollForm.courseId"
              :options="store.trainingCourses.map((c) => ({ label: `${c.courseCode} ${c.courseName} (門檻 ${c.passingScore}分)`, value: c.id }))"
              emit-value
              map-options
              outlined
              dense
              label="選擇訓練課程 *"
            />
            <q-select
              v-model="enrollForm.workRoleId"
              :options="enrollRoleOptions"
              emit-value
              map-options
              outlined
              dense
              label="申請作業角色 *"
            />
            <q-select
              v-model="enrollForm.workerId"
              :options="store.scopedWorkers.map((w) => ({ label: `${w.name} (${w.employeeCode} · ${store.getContractorName(w.contractorId).slice(0, 6)})`, value: w.id }))"
              emit-value
              map-options
              outlined
              dense
              label="報名人員 *"
            />
          </q-card-section>
          <q-card-actions align="right" class="q-pa-md">
            <q-btn flat label="取消" v-close-popup />
            <q-btn unelevated color="primary" type="submit" label="送出報名（待資格審查）" />
          </q-card-actions>
        </q-form>
      </q-card>
    </q-dialog>

    <!-- Submit Exam Assessment Dialog -->
    <q-dialog v-model="examDialogOpen" persistent>
      <q-card v-if="examTarget" style="width: 480px; max-width: 94vw">
        <q-card-section class="text-subtitle1 text-weight-bold bg-grey-1 q-py-sm">
          登錄測驗成績 — {{ store.getWorkerById(examTarget.workerId)?.name }}
        </q-card-section>
        <q-separator />
        <q-form @submit.prevent="submitExamScore">
          <q-card-section class="q-gutter-sm">
            <div class="text-caption text-grey-7">
              課程：<b>{{ store.getCourseName(examTarget.courseId) }}</b> ·
              本課程合格門檻：<b class="text-primary">{{ examTargetCourse?.passingScore ?? 80 }} 分</b>
            </div>
            <q-input
              v-model.number="examForm.writtenScore"
              type="number"
              outlined
              dense
              label="筆試成績 (0~100) *"
            />
            <q-input
              v-if="examTargetCourse?.practicalRequired"
              v-model.number="examForm.practicalScore"
              type="number"
              outlined
              dense
              label="實作評量成績 (0~100) *"
            />
            <q-input v-model="examForm.remark" outlined dense label="評核備註" />
            <div class="text-caption text-grey-6">
              若成績未達合格門檻，系統將標記「測驗未通過」並禁止核發技能認證；合格後需再經人工確認核發認證。
            </div>
          </q-card-section>
          <q-card-actions align="right" class="q-pa-md">
            <q-btn flat label="取消" v-close-popup />
            <q-btn unelevated color="primary" type="submit" label="確認送出成績" />
          </q-card-actions>
        </q-form>
      </q-card>
    </q-dialog>

    <!-- Create Course Dialog -->
    <q-dialog v-model="courseDialogOpen" persistent>
      <q-card style="width: 600px; max-width: 95vw">
        <q-card-section class="text-subtitle1 text-weight-bold bg-grey-1 q-py-sm">新增教育訓練課程</q-card-section>
        <q-separator />
        <q-form @submit.prevent="submitCreateCourse">
          <q-card-section class="row q-col-gutter-sm">
            <div class="col-12 col-sm-4">
              <q-input v-model="courseForm.courseCode" outlined dense label="課程編號" placeholder="TRN-NEW-01" />
            </div>
            <div class="col-12 col-sm-8">
              <q-input v-model="courseForm.courseName" outlined dense label="課程名稱 *" :rules="[(v) => !!v?.trim() || '必填']" />
            </div>
            <div class="col-12 col-sm-6">
              <q-select
                v-model="courseForm.workType"
                :options="store.workTypes.map((w) => ({ label: w.name, value: w.id }))"
                emit-value
                map-options
                outlined
                dense
                label="適用作業類型 *"
              />
            </div>
            <div class="col-12 col-sm-6">
              <q-input v-model.number="courseForm.passingScore" type="number" outlined dense label="測驗合格門檻分數 *" />
            </div>
            <div class="col-6 col-sm-4">
              <q-input v-model.number="courseForm.classroomHours" type="number" outlined dense label="課堂時數" />
            </div>
            <div class="col-6 col-sm-4">
              <q-input v-model.number="courseForm.practicalHours" type="number" outlined dense label="實作時數" />
            </div>
            <div class="col-12 col-sm-4">
              <q-input v-model="courseForm.ruleVersion" outlined dense label="規則版本" />
            </div>
            <div class="col-12 col-sm-6">
              <q-input v-model="courseForm.courseDate" type="date" outlined dense label="開課日期" />
            </div>
            <div class="col-12 col-sm-6">
              <q-input v-model="courseForm.instructor" outlined dense label="授課講師" />
            </div>
            <div class="col-12 row q-gutter-md">
              <q-checkbox v-model="courseForm.practicalRequired" dense label="包含實作訓練與評量" />
              <q-checkbox v-model="courseForm.requiresExpiry" dense label="認證具固定有效期限（可取消）" />
            </div>
          </q-card-section>
          <q-card-actions align="right" class="q-pa-md">
            <q-btn flat label="取消" v-close-popup />
            <q-btn unelevated color="primary" type="submit" label="建立課程" />
          </q-card-actions>
        </q-form>
      </q-card>
    </q-dialog>

    <!-- Generic Digital Skill Badge Preview (Non-enterprise, Demo Illustration Only) -->
    <q-dialog v-model="badgeDialogOpen">
      <q-card v-if="selectedBadge" style="width: 400px; max-width: 92vw">
        <q-card-section class="bg-secondary text-white row items-center justify-between q-py-sm">
          <div class="text-subtitle2 text-weight-bold">通用數位技能認證標章（Demo 示意）</div>
          <q-btn flat round dense icon="close" color="white" v-close-popup />
        </q-card-section>
        <q-card-section class="text-center q-pa-lg">
          <q-avatar size="68px" color="primary" text-color="white" icon="workspace_premium" class="q-mb-sm" />
          <div class="text-h6 text-weight-bold">
            {{ store.getWorkerById(selectedBadge.workerId)?.name }}
          </div>
          <div class="text-body2 text-primary text-weight-bold q-mt-xs">
            {{ PERMIT_WORK_TYPE_META[selectedBadge.workType].label }} · {{ store.getWorkRoleName(selectedBadge.workRoleId) }}
          </div>
          <div class="q-my-md q-pa-sm rounded-borders bg-grey-1 text-left text-caption">
            <div><b>認證編號：</b><span class="ss-mono">{{ selectedBadge.certNo }}</span></div>
            <div><b>對應課程：</b>{{ store.getCourseName(selectedBadge.courseId) }}</div>
            <div><b>測驗成績：</b>{{ selectedBadge.examScoreSnapshot }} 分（規則 {{ selectedBadge.ruleVersion }}）</div>
            <div><b>核發日期：</b>{{ selectedBadge.certifiedDate }}（審核：{{ selectedBadge.approverName }}）</div>
            <div><b>有效期限：</b>{{ selectedBadge.expiryDate || '無固定到期日（依專案規則）' }}</div>
          </div>
          <div class="text-caption text-grey-6">
            * 本畫面僅為通用數位認證標章示意，非任何真實企業識別證或帽貼樣式。
          </div>
        </q-card-section>
      </q-card>
    </q-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useQuasar, type QTableColumn } from 'quasar';
import type {
  PermitWorkType,
  SkillCertification,
  SkillCertificationStatus,
  TrainingCourse,
  TrainingEnrollment,
  TrainingEnrollmentStatus,
} from '@/types';
import { useAuthStore } from '@/stores/authStore';
import { usePlatformStore } from '@/stores/platformStore';
import {
  PERMIT_WORK_TYPE_META,
  SKILL_CERT_STATUS_META,
  TRAINING_ENROLLMENT_STATUS_META,
} from '@/constants/safety';
import { todayDateString } from '@/utils/date';
import PageHeader from '@/components/common/PageHeader.vue';
import StatusBadge from '@/components/common/StatusBadge.vue';
import QualificationMatrixTab from './QualificationMatrixTab.vue';

const $q = useQuasar();
const route = useRoute();
const auth = useAuthStore();
const store = usePlatformStore();

const activeTab = ref<'matrix' | 'enrollments' | 'courses' | 'certifications'>('matrix');
const enrSearch = ref('');
const enrStatusFilter = ref('ALL');
const enrViewMode = ref<'worker' | 'course'>('worker');

watch(
  () => route.query.tab,
  (t) => {
    if (t === 'enrollments' || t === 'courses' || t === 'certifications' || t === 'matrix') {
      activeTab.value = t;
    }
  },
  { immediate: true }
);

const trainingKpis = computed(() => {
  const list = store.scopedEnrollments;
  const activeCertWorkers = new Set(
    store.scopedCertifications.filter((c) => c.status === 'ACTIVE').map((c) => c.workerId)
  );
  return {
    pendingEligibility: list.filter((e) => e.status === 'PENDING_ELIGIBILITY').length,
    pendingTraining: list.filter((e) =>
      ['PENDING_CLASS', 'IN_TRAINING', 'PENDING_EXAM'].includes(e.status)
    ).length,
    examFailed: list.filter((e) => e.status === 'EXAM_FAILED').length,
    certifiedWorkers: activeCertWorkers.size,
  };
});

const enrStatusOptions = [
  { label: '全部流程狀態', value: 'ALL' },
  ...(Object.keys(TRAINING_ENROLLMENT_STATUS_META) as TrainingEnrollmentStatus[]).map((k) => ({
    label: TRAINING_ENROLLMENT_STATUS_META[k].label,
    value: k,
  })),
];

const filteredEnrollments = computed(() => {
  const kw = enrSearch.value.trim().toLowerCase();
  const list = store.scopedEnrollments.filter((e) => {
    if (enrStatusFilter.value !== 'ALL' && e.status !== enrStatusFilter.value) return false;
    if (!kw) return true;
    const workerName = store.getWorkerById(e.workerId)?.name.toLowerCase() ?? '';
    const courseName = store.getCourseName(e.courseId).toLowerCase();
    return workerName.includes(kw) || courseName.includes(kw);
  });
  if (enrViewMode.value === 'course') {
    return [...list].sort((a, b) => a.courseId.localeCompare(b.courseId));
  }
  return list;
});

const enrColumns: QTableColumn[] = [
  { name: 'worker', label: '人員 / 承攬商', field: 'workerId', align: 'left' },
  { name: 'course', label: '訓練課程與適用角色', field: 'courseId', align: 'left' },
  { name: 'exam', label: '最近測驗結果', field: 'id', align: 'left' },
  { name: 'status', label: '訓練流程狀態', field: 'status', align: 'left' },
  { name: 'actions', label: '流程操作', field: 'id', align: 'right' },
];

const courseColumns: QTableColumn[] = [
  { name: 'courseName', label: '課程名稱 / 編號', field: 'courseName', align: 'left' },
  { name: 'workType', label: '適用作業與角色', field: 'workType', align: 'left' },
  { name: 'hours', label: '課堂 / 實作要求', field: 'classroomHours', align: 'left' },
  { name: 'passingScore', label: '合格門檻 / 效期', field: 'passingScore', align: 'left' },
  { name: 'courseDate', label: '課程日期', field: 'courseDate', align: 'left' },
  { name: 'actions', label: '操作', field: 'id', align: 'right' },
];

const certColumns: QTableColumn[] = [
  { name: 'certNo', label: '認證編號', field: 'certNo', align: 'left' },
  { name: 'worker', label: '人員 / 承攬商', field: 'workerId', align: 'left' },
  { name: 'workRole', label: '作業類型與適用角色', field: 'workType', align: 'left' },
  { name: 'examScoreSnapshot', label: '測驗成績', field: (r: SkillCertification) => `${r.examScoreSnapshot} 分`, align: 'center' },
  { name: 'expiryDate', label: '有效期限', field: 'expiryDate', align: 'left' },
  { name: 'approverName', label: '審核人員', field: 'approverName', align: 'left' },
  { name: 'status', label: '認證狀態', field: 'status', align: 'left' },
  { name: 'actions', label: '操作', field: 'id', align: 'right' },
];

function getLatestAssessment(enrollmentId: string) {
  return store.trainingAssessments.find((a) => a.enrollmentId === enrollmentId) ?? null;
}

// Enrollment Dialog
const enrollDialogOpen = ref(false);
const enrollForm = reactive({
  courseId: 'CRS-HW-01',
  workRoleId: 'WR-HW-WELD',
  workerId: '',
});

const enrollRoleOptions = computed(() => {
  const course = store.trainingCourses.find((c) => c.id === enrollForm.courseId);
  const roleIds = course?.workRoleIds ?? [];
  return store.workRoles
    .filter((r) => roleIds.includes(r.id))
    .map((r) => ({ label: r.name, value: r.id }));
});

watch(
  () => enrollForm.courseId,
  (cid) => {
    const course = store.trainingCourses.find((c) => c.id === cid);
    if (course && !course.workRoleIds.includes(enrollForm.workRoleId)) {
      enrollForm.workRoleId = course.workRoleIds[0] ?? '';
    }
  }
);

function openEnrollDialog(course?: TrainingCourse) {
  enrollForm.courseId = course?.id ?? store.trainingCourses[0]?.id ?? '';
  enrollForm.workRoleId = course?.workRoleIds[0] ?? enrollRoleOptions.value[0]?.value ?? '';
  enrollForm.workerId = store.scopedWorkers[0]?.id ?? '';
  enrollDialogOpen.value = true;
}

function handleQuickEnroll(payload: { workerId: string; workType: PermitWorkType; workRoleId: string }) {
  const course =
    store.trainingCourses.find(
      (c) => c.workType === payload.workType && c.workRoleIds.includes(payload.workRoleId)
    ) ?? store.trainingCourses.find((c) => c.workType === payload.workType);
  enrollForm.courseId = course?.id ?? store.trainingCourses[0]?.id ?? '';
  enrollForm.workRoleId = payload.workRoleId;
  enrollForm.workerId = payload.workerId;
  enrollDialogOpen.value = true;
}

async function submitEnrollment() {
  try {
    await store.enrollWorkerInCourse(enrollForm.courseId, enrollForm.workerId, enrollForm.workRoleId);
    $q.notify({ type: 'positive', message: '已完成課程報名，進入待資格審查' });
    enrollDialogOpen.value = false;
    activeTab.value = 'enrollments';
  } catch (err) {
    $q.notify({ type: 'negative', message: err instanceof Error ? err.message : '報名失敗' });
  }
}

async function handleApproveEligibility(id: string) {
  try {
    await store.approveEnrollmentEligibility(id, '先備資格查核符合，准予參訓');
    $q.notify({ type: 'positive', message: '資格審查通過，人員進入待上課階段' });
  } catch (err) {
    $q.notify({ type: 'negative', message: err instanceof Error ? err.message : '操作失敗' });
  }
}

async function handleCompleteAttendance(enr: TrainingEnrollment) {
  const course = store.trainingCourses.find((c) => c.id === enr.courseId);
  try {
    await store.recordTrainingAttendance(enr.id, 'CLASSROOM', course?.classroomHours ?? 2);
    if (course?.practicalRequired) {
      await store.recordTrainingAttendance(enr.id, 'PRACTICAL', course.practicalHours);
    }
    $q.notify({ type: 'positive', message: '已完成課堂與實作訓練紀錄，進入待測驗階段' });
  } catch (err) {
    $q.notify({ type: 'negative', message: err instanceof Error ? err.message : '登錄失敗' });
  }
}

// Exam Assessment Dialog
const examDialogOpen = ref(false);
const examTarget = ref<TrainingEnrollment | null>(null);
const examForm = reactive({ writtenScore: 85, practicalScore: 85, remark: '' });

const examTargetCourse = computed(() =>
  examTarget.value ? store.trainingCourses.find((c) => c.id === examTarget.value!.courseId) ?? null : null
);

function openExamDialog(enr: TrainingEnrollment) {
  examTarget.value = enr;
  examForm.writtenScore = 85;
  examForm.practicalScore = 85;
  examForm.remark = '';
  examDialogOpen.value = true;
}

async function submitExamScore() {
  if (!examTarget.value) return;
  try {
    const res = await store.submitTrainingAssessment(
      examTarget.value.id,
      examForm.writtenScore,
      examTargetCourse.value?.practicalRequired ? examForm.practicalScore : null,
      examForm.remark
    );
    $q.notify({
      type: res.assessment.passed ? 'positive' : 'warning',
      message: res.assessment.passed
        ? '測驗合格！請點擊「人工核發認證」完成數位技能認證。'
        : `測驗未達合格門檻 (${res.assessment.passingScoreSnapshot} 分)，未核發技能認證！`,
    });
    examDialogOpen.value = false;
  } catch (err) {
    $q.notify({ type: 'negative', message: err instanceof Error ? err.message : '送出失敗' });
  }
}

async function handleIssueCert(enrollmentId: string) {
  $q.dialog({
    title: '確認人工核發數位技能認證',
    message: '確認已查驗學員訓練出席與測驗合格成績，並核發數位技能認證？核發後作業資格矩陣將立即更新。',
    cancel: { flat: true, label: '取消' },
    ok: { unelevated: true, color: 'positive', label: '確認核發認證' },
  }).onOk(async () => {
    try {
      const cert = await store.issueSkillCertification(enrollmentId, null);
      $q.notify({ type: 'positive', message: `已核發技能認證 ${cert.certNo}，資格矩陣已同步更新！` });
    } catch (err) {
      $q.notify({ type: 'negative', message: err instanceof Error ? err.message : '核發失敗' });
    }
  });
}

// Create Course Dialog
const courseDialogOpen = ref(false);
const courseForm = reactive({
  courseCode: '',
  courseName: '',
  workType: 'HOT_WORK' as PermitWorkType,
  passingScore: 80,
  classroomHours: 2,
  practicalRequired: true,
  practicalHours: 2,
  requiresExpiry: true,
  courseDate: todayDateString(),
  instructor: '林雅婷 (第二級安管)',
  ruleVersion: 'v2.1',
});

async function submitCreateCourse() {
  const roleIds = store.workRoles.filter((r) => r.workType === courseForm.workType).map((r) => r.id);
  try {
    await store.createTrainingCourse({
      siteId: auth.activeSiteId,
      courseCode: courseForm.courseCode,
      courseName: courseForm.courseName,
      workType: courseForm.workType,
      workRoleIds: roleIds,
      prerequisites: ['一般安全衛生入場教育訓練'],
      classroomRequired: true,
      classroomHours: courseForm.classroomHours,
      practicalRequired: courseForm.practicalRequired,
      practicalHours: courseForm.practicalRequired ? courseForm.practicalHours : 0,
      passingScore: courseForm.passingScore,
      requiresExpiry: courseForm.requiresExpiry,
      defaultValidDays: courseForm.requiresExpiry ? 365 : null,
      courseDate: courseForm.courseDate,
      instructor: courseForm.instructor,
      ruleVersion: courseForm.ruleVersion,
    });
    $q.notify({ type: 'positive', message: '已建立教育訓練課程並持久化' });
    courseDialogOpen.value = false;
    courseForm.courseName = '';
  } catch (err) {
    $q.notify({ type: 'negative', message: err instanceof Error ? err.message : '建立失敗' });
  }
}

function openThresholdDialog(course: TrainingCourse) {
  $q.dialog({
    title: `調整合格分數門檻 — ${course.courseCode}`,
    message: '請輸入新的測驗合格分數門檻 (1 ~ 100)：',
    prompt: { model: String(course.passingScore), type: 'number' },
    cancel: { flat: true, label: '取消' },
    ok: { unelevated: true, color: 'primary', label: '儲存規則' },
  }).onOk(async (val: string) => {
    const score = Number(val);
    try {
      await store.updateCoursePassingScore(course.id, score, 'v2.1');
      $q.notify({ type: 'positive', message: `已更新合格分數門檻為 ${score} 分` });
    } catch (err) {
      $q.notify({ type: 'negative', message: err instanceof Error ? err.message : '更新失敗' });
    }
  });
}

// Badge Preview & Status Toggle
const badgeDialogOpen = ref(false);
const selectedBadge = ref<SkillCertification | null>(null);

function openBadgeModal(cert: SkillCertification) {
  selectedBadge.value = cert;
  badgeDialogOpen.value = true;
}

async function toggleCertStatus(cert: SkillCertification) {
  const next = cert.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
  try {
    await store.setSkillCertificationStatus(cert.id, next, '由第二級安全管理人員調整狀態');
    $q.notify({ type: 'info', message: `認證 ${cert.certNo} 已更新為 ${next === 'ACTIVE' ? '有效' : '暫停'}` });
  } catch (err) {
    $q.notify({ type: 'negative', message: err instanceof Error ? err.message : '更新失敗' });
  }
}
</script>

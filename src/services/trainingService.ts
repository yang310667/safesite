import type {
  PermitWorkType,
  SkillCertification,
  TrainingAssessment,
  TrainingAttendance,
  TrainingCourse,
  TrainingEnrollment,
} from '@/types';
import { nowIso, offsetDateOnly, todayDateString } from '@/utils/date';
import {
  appendAuditLog,
  assertNotReadOnly,
  generateEntityId,
  runMockRequest,
  ServiceError,
  type ActorContext,
} from './mockApiBase';

export interface CreateCourseInput {
  siteId: string;
  courseCode: string;
  courseName: string;
  workType: PermitWorkType;
  workRoleIds: string[];
  prerequisites: string[];
  classroomRequired: boolean;
  classroomHours: number;
  practicalRequired: boolean;
  practicalHours: number;
  passingScore: number;
  requiresExpiry: boolean;
  defaultValidDays: number | null;
  courseDate: string;
  instructor: string;
  ruleVersion: string;
}

function isApproverRole(role: ActorContext['actorRole']): boolean {
  return role === 'ADMIN' || role === 'EHS_OFFICER' || role === 'TIER2_SAFETY_MANAGER';
}

export const trainingService = {
  async createCourse(input: CreateCourseInput, actor: ActorContext): Promise<TrainingCourse> {
    assertNotReadOnly(actor);
    if (!isApproverRole(actor.actorRole)) {
      throw new ServiceError('僅系統管理員或第二級安全管理人員可建立教育訓練課程。', 'FORBIDDEN');
    }
    if (!input.courseName.trim()) throw new ServiceError('請填寫課程名稱');
    if (input.passingScore < 1 || input.passingScore > 100) {
      throw new ServiceError('測驗合格門檻分數須介於 1 ~ 100 之間');
    }

    return runMockRequest((db) => {
      const now = nowIso();
      const created: TrainingCourse = {
        ...input,
        id: generateEntityId('CRS'),
        courseCode: input.courseCode.trim() || `CRS-${Date.now().toString().slice(-4)}`,
        courseName: input.courseName.trim(),
        status: 'OPEN',
        createdAt: now,
        createdBy: actor.actorName,
        updatedAt: now,
        updatedBy: actor.actorName,
      };
      db.trainingCourses.unshift(created);
      appendAuditLog(
        db,
        actor,
        'TRAINING',
        'CREATE_COURSE',
        'TrainingCourse',
        created.id,
        `建立教育訓練課程 ${created.courseCode}：${created.courseName}（合格門檻 ${created.passingScore} 分）`
      );
      return created;
    }, true);
  },

  async updateCoursePassingScore(
    courseId: string,
    passingScore: number,
    ruleVersion: string,
    actor: ActorContext
  ): Promise<TrainingCourse> {
    assertNotReadOnly(actor);
    if (!isApproverRole(actor.actorRole)) {
      throw new ServiceError('無權限調整課程合格門檻規則。', 'FORBIDDEN');
    }
    if (passingScore < 1 || passingScore > 100) {
      throw new ServiceError('測驗合格分數必須介於 1 ~ 100 之間');
    }
    return runMockRequest((db) => {
      const idx = db.trainingCourses.findIndex((c) => c.id === courseId);
      if (idx === -1) throw new ServiceError('找不到指定課程', 'NOT_FOUND');
      const updated: TrainingCourse = {
        ...db.trainingCourses[idx],
        passingScore,
        ruleVersion: ruleVersion.trim() || db.trainingCourses[idx].ruleVersion,
        updatedAt: nowIso(),
        updatedBy: actor.actorName,
      };
      db.trainingCourses[idx] = updated;
      appendAuditLog(
        db,
        actor,
        'TRAINING',
        'UPDATE_COURSE_RULE',
        'TrainingCourse',
        updated.id,
        `調整課程 ${updated.courseCode} 合格門檻為 ${passingScore} 分（規則版本 ${updated.ruleVersion}）`
      );
      return updated;
    }, true);
  },

  async enrollWorker(
    courseId: string,
    workerId: string,
    workRoleId: string,
    actor: ActorContext
  ): Promise<TrainingEnrollment> {
    assertNotReadOnly(actor);
    return runMockRequest((db) => {
      const course = db.trainingCourses.find((c) => c.id === courseId);
      if (!course) throw new ServiceError('找不到指定的課程', 'NOT_FOUND');
      const worker = db.workers.find((w) => w.id === workerId);
      if (!worker) throw new ServiceError('找不到指定的施工人員', 'NOT_FOUND');

      if (
        (actor.actorRole === 'CONTRACTOR' || actor.actorRole === 'TIER1_CONTRACTOR_MANAGER') &&
        worker.contractorId !== actor.actorContractorId
      ) {
        throw new ServiceError('承攬商僅能為自身所屬人員報名訓練課程。', 'FORBIDDEN');
      }

      const duplicate = db.trainingEnrollments.find(
        (e) =>
          e.courseId === courseId &&
          e.workerId === workerId &&
          e.workRoleId === workRoleId &&
          !['EXAM_FAILED', 'EXPIRED'].includes(e.status)
      );
      if (duplicate) {
        throw new ServiceError(`${worker.name} 已報名此課程且仍在流程或已取得認證，請勿重複報名。`);
      }

      const now = nowIso();
      const enrollment: TrainingEnrollment = {
        id: generateEntityId('ENR'),
        courseId,
        workerId,
        workRoleId,
        enrolledAt: now,
        eligibilityReviewedBy: null,
        eligibilityReviewedAt: null,
        eligibilityRemark: '',
        ruleVersion: course.ruleVersion,
        status: 'PENDING_ELIGIBILITY',
        createdAt: now,
        createdBy: actor.actorName,
        updatedAt: now,
        updatedBy: actor.actorName,
      };
      db.trainingEnrollments.unshift(enrollment);
      appendAuditLog(
        db,
        actor,
        'TRAINING',
        'ENROLL',
        'TrainingEnrollment',
        enrollment.id,
        `${worker.name} 報名課程「${course.courseName}」，進入待資格審查`
      );
      return enrollment;
    }, true);
  },

  async approveEligibility(
    enrollmentId: string,
    remark: string,
    actor: ActorContext
  ): Promise<TrainingEnrollment> {
    assertNotReadOnly(actor);
    if (!isApproverRole(actor.actorRole)) {
      throw new ServiceError('僅第二級安全管理人員或系統管理員可執行報名資格審查。', 'FORBIDDEN');
    }
    return runMockRequest((db) => {
      const idx = db.trainingEnrollments.findIndex((e) => e.id === enrollmentId);
      if (idx === -1) throw new ServiceError('找不到報名紀錄', 'NOT_FOUND');
      const enr = db.trainingEnrollments[idx];
      if (enr.status !== 'PENDING_ELIGIBILITY') {
        throw new ServiceError('僅「待資格審查」狀態可核准參訓資格。');
      }
      const now = nowIso();
      const updated: TrainingEnrollment = {
        ...enr,
        eligibilityReviewedBy: actor.actorName,
        eligibilityReviewedAt: now,
        eligibilityRemark: remark.trim() || '先備資格審查符合，准予上課',
        status: 'PENDING_CLASS',
        updatedAt: now,
        updatedBy: actor.actorName,
      };
      db.trainingEnrollments[idx] = updated;
      appendAuditLog(
        db,
        actor,
        'TRAINING',
        'APPROVE_ELIGIBILITY',
        'TrainingEnrollment',
        updated.id,
        `核准報名 ${updated.id} 參訓資格，狀態更新為待上課`
      );
      return updated;
    }, true);
  },

  async recordAttendance(
    enrollmentId: string,
    sessionType: 'CLASSROOM' | 'PRACTICAL',
    hoursCompleted: number,
    actor: ActorContext
  ): Promise<{ attendance: TrainingAttendance; enrollment: TrainingEnrollment }> {
    assertNotReadOnly(actor);
    if (!isApproverRole(actor.actorRole)) {
      throw new ServiceError('僅第二級安全管理人員或講師／管理員可登錄訓練出席紀錄。', 'FORBIDDEN');
    }
    return runMockRequest((db) => {
      const idx = db.trainingEnrollments.findIndex((e) => e.id === enrollmentId);
      if (idx === -1) throw new ServiceError('找不到報名紀錄', 'NOT_FOUND');
      const enr = db.trainingEnrollments[idx];
      const course = db.trainingCourses.find((c) => c.id === enr.courseId);
      if (!course) throw new ServiceError('找不到對應課程', 'NOT_FOUND');
      if (!['PENDING_CLASS', 'IN_TRAINING'].includes(enr.status)) {
        throw new ServiceError('目前狀態無法登錄上課／實作訓練出席。');
      }

      const now = nowIso();
      const attendance: TrainingAttendance = {
        id: generateEntityId('ATT'),
        enrollmentId: enr.id,
        courseId: enr.courseId,
        workerId: enr.workerId,
        sessionType,
        attendedDate: todayDateString(),
        hoursCompleted,
        instructorSignOff: actor.actorName,
        status: 'ATTENDED',
        createdAt: now,
        createdBy: actor.actorName,
        updatedAt: now,
        updatedBy: actor.actorName,
      };
      db.trainingAttendances.unshift(attendance);

      const allAtt = db.trainingAttendances.filter((a) => a.enrollmentId === enr.id && a.status === 'ATTENDED');
      const hasClassroom = !course.classroomRequired || allAtt.some((a) => a.sessionType === 'CLASSROOM');
      const hasPractical = !course.practicalRequired || allAtt.some((a) => a.sessionType === 'PRACTICAL');
      const nextStatus: TrainingEnrollment['status'] =
        hasClassroom && hasPractical ? 'PENDING_EXAM' : 'IN_TRAINING';

      const updated: TrainingEnrollment = {
        ...enr,
        status: nextStatus,
        updatedAt: now,
        updatedBy: actor.actorName,
      };
      db.trainingEnrollments[idx] = updated;
      appendAuditLog(
        db,
        actor,
        'TRAINING',
        'RECORD_ATTENDANCE',
        'TrainingAttendance',
        attendance.id,
        `登錄 ${sessionType === 'CLASSROOM' ? '課堂訓練' : '實作訓練'} (${hoursCompleted}h)，狀態：${nextStatus}`
      );
      return { attendance, enrollment: updated };
    }, true);
  },

  async submitAssessment(
    enrollmentId: string,
    writtenScore: number,
    practicalScore: number | null,
    remark: string,
    actor: ActorContext
  ): Promise<{ assessment: TrainingAssessment; enrollment: TrainingEnrollment }> {
    assertNotReadOnly(actor);
    if (!isApproverRole(actor.actorRole)) {
      throw new ServiceError('僅第二級安全管理人員或管理員可登錄與確認測驗成績。', 'FORBIDDEN');
    }
    if (writtenScore < 0 || writtenScore > 100) {
      throw new ServiceError('筆試成績須介於 0 ~ 100 分之間');
    }

    return runMockRequest((db) => {
      const idx = db.trainingEnrollments.findIndex((e) => e.id === enrollmentId);
      if (idx === -1) throw new ServiceError('找不到報名紀錄', 'NOT_FOUND');
      const enr = db.trainingEnrollments[idx];
      const course = db.trainingCourses.find((c) => c.id === enr.courseId);
      if (!course) throw new ServiceError('找不到對應課程', 'NOT_FOUND');
      if (!['PENDING_EXAM', 'EXAM_FAILED'].includes(enr.status)) {
        throw new ServiceError('須先完成課堂／實作訓練後才可進行測驗成績登錄。');
      }

      const practicalPassed =
        !course.practicalRequired ||
        (practicalScore !== null && practicalScore >= course.passingScore);
      const passed = writtenScore >= course.passingScore && practicalPassed;

      const now = nowIso();
      const assessment: TrainingAssessment = {
        id: generateEntityId('ASM'),
        enrollmentId: enr.id,
        courseId: enr.courseId,
        workerId: enr.workerId,
        examDate: todayDateString(),
        writtenScore,
        practicalScore,
        passingScoreSnapshot: course.passingScore,
        passed,
        evaluatorName: actor.actorName,
        remark: remark.trim() || (passed ? '測驗合格，可進入人工技能認證核發' : '測驗未達合格門檻，不得核發技能認證'),
        ruleVersion: course.ruleVersion,
        status: 'CONFIRMED',
        createdAt: now,
        createdBy: actor.actorName,
        updatedAt: now,
        updatedBy: actor.actorName,
      };
      db.trainingAssessments.unshift(assessment);

      const updated: TrainingEnrollment = {
        ...enr,
        status: passed ? 'PASSED' : 'EXAM_FAILED',
        updatedAt: now,
        updatedBy: actor.actorName,
      };
      db.trainingEnrollments[idx] = updated;

      appendAuditLog(
        db,
        actor,
        'TRAINING',
        passed ? 'ASSESSMENT_PASSED' : 'ASSESSMENT_FAILED',
        'TrainingAssessment',
        assessment.id,
        `登錄課程 ${course.courseCode} 測驗成績：筆試 ${writtenScore} 分（門檻 ${course.passingScore} 分）→ ${passed ? '合格' : '未通過'}`
      );
      return { assessment, enrollment: updated };
    }, true);
  },

  async issueSkillCertification(
    enrollmentId: string,
    customExpiryDate: string | null,
    actor: ActorContext
  ): Promise<SkillCertification> {
    assertNotReadOnly(actor);
    if (!isApproverRole(actor.actorRole)) {
      throw new ServiceError('僅第二級安全管理人員或系統管理員可人工核發技能認證。', 'FORBIDDEN');
    }

    return runMockRequest((db) => {
      const idx = db.trainingEnrollments.findIndex((e) => e.id === enrollmentId);
      if (idx === -1) throw new ServiceError('找不到報名紀錄', 'NOT_FOUND');
      const enr = db.trainingEnrollments[idx];
      const course = db.trainingCourses.find((c) => c.id === enr.courseId);
      if (!course) throw new ServiceError('找不到對應課程', 'NOT_FOUND');
      const worker = db.workers.find((w) => w.id === enr.workerId);
      if (!worker) throw new ServiceError('找不到對應人員', 'NOT_FOUND');

      if (enr.status !== 'PASSED') {
        throw new ServiceError('僅「測驗已合格 (PASSED)」之人員才可核發數位技能認證，未通過測驗不得核發！');
      }

      const passedExam = db.trainingAssessments.find(
        (a) => a.enrollmentId === enr.id && a.passed
      );
      if (!passedExam) {
        throw new ServiceError('查無合格測驗成績紀錄，禁止核發技能認證！');
      }

      const now = nowIso();
      const seq = String(db.skillCertifications.length + 1).padStart(4, '0');
      const expiryDate =
        customExpiryDate !== null
          ? customExpiryDate || null
          : course.requiresExpiry && course.defaultValidDays
            ? offsetDateOnly(course.defaultValidDays)
            : null;

      const cert: SkillCertification = {
        id: generateEntityId('SKC'),
        certNo: `SC-2026-${seq}`,
        workerId: enr.workerId,
        workType: course.workType,
        workRoleId: enr.workRoleId,
        courseId: course.id,
        enrollmentId: enr.id,
        assessmentId: passedExam.id,
        examScoreSnapshot: passedExam.writtenScore,
        certifiedDate: todayDateString(),
        expiryDate,
        approverName: actor.actorName,
        badgeCode: `DEMO-BADGE-${course.workType.slice(0, 3)}-${seq}`,
        ruleVersion: course.ruleVersion,
        status: 'ACTIVE',
        createdAt: now,
        createdBy: actor.actorName,
        updatedAt: now,
        updatedBy: actor.actorName,
      };
      db.skillCertifications.unshift(cert);

      db.trainingEnrollments[idx] = {
        ...enr,
        status: 'CERTIFIED',
        updatedAt: now,
        updatedBy: actor.actorName,
      };

      appendAuditLog(
        db,
        actor,
        'TRAINING',
        'ISSUE_CERTIFICATION',
        'SkillCertification',
        cert.id,
        `人工審核核發 ${worker.name} 數位技能認證 ${cert.certNo}（${course.courseName}，規則 ${cert.ruleVersion}）`
      );
      return cert;
    }, true);
  },

  async setCertificationStatus(
    certificationId: string,
    status: 'ACTIVE' | 'SUSPENDED',
    reason: string,
    actor: ActorContext
  ): Promise<SkillCertification> {
    assertNotReadOnly(actor);
    if (!isApproverRole(actor.actorRole)) {
      throw new ServiceError('僅第二級安全管理人員或系統管理員可變更技能認證狀態。', 'FORBIDDEN');
    }
    return runMockRequest((db) => {
      const idx = db.skillCertifications.findIndex((c) => c.id === certificationId);
      if (idx === -1) throw new ServiceError('找不到指定的技能認證', 'NOT_FOUND');
      const updated: SkillCertification = {
        ...db.skillCertifications[idx],
        status,
        updatedAt: nowIso(),
        updatedBy: actor.actorName,
      };
      db.skillCertifications[idx] = updated;
      appendAuditLog(
        db,
        actor,
        'TRAINING',
        status === 'SUSPENDED' ? 'SUSPEND_CERTIFICATION' : 'REACTIVATE_CERTIFICATION',
        'SkillCertification',
        updated.id,
        `${status === 'SUSPENDED' ? '暫停' : '恢復'}技能認證 ${updated.certNo}（${reason || '管理處置'}）`
      );
      return updated;
    }, true);
  },
};

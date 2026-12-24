import type {
  AccessEvaluation,
  PermitWorkType,
  QualificationEvaluation,
  QualificationRule,
  QualificationStatusCode,
  SafeSiteDatabase,
  SkillCertification,
  TrainingAssessment,
  TrainingCourse,
  TrainingEnrollment,
  TrainingRecord,
  Worker,
  WorkerCertificate,
} from '@/types';
import { daysUntil, nowIso, todayDateString } from '@/utils/date';
import { evaluateRecordExpiry } from '@/utils/qualification';

export interface QualificationEngineInput {
  worker: Worker;
  workType: PermitWorkType;
  workRoleId: string;
  rules: QualificationRule[];
  certificates: WorkerCertificate[];
  trainings: TrainingRecord[];
  courses: TrainingCourse[];
  enrollments: TrainingEnrollment[];
  assessments: TrainingAssessment[];
  certifications: SkillCertification[];
  evaluationTime?: string;
}

/**
 * 獨立作業資格判定引擎 (Qualification Engine)
 * 嚴格依「作業類型 + 作業角色」判定人員是否具備必要證照、教育訓練、測驗合格與技能認證。
 * 不得僅以通用工作證或一般進場資格判定人員符合所有高風險作業資格。
 */
export function evaluateWorkerQualification(input: QualificationEngineInput): QualificationEvaluation {
  const evaluatedAt = input.evaluationTime ?? nowIso();
  const {
    worker,
    workType,
    workRoleId,
    rules,
    certificates,
    trainings,
    courses,
    enrollments,
    assessments,
    certifications,
  } = input;

  const missingRequirements: string[] = [];
  const warnings: string[] = [];
  const matchedRules: string[] = [];

  // Match role-specific rule first; fallback to workType-level rules if no role-specific rule exists
  let roleRules = rules.filter((r) => r.workType === workType && r.workRoleId === workRoleId);
  if (roleRules.length === 0) {
    roleRules = rules.filter(
      (r) => r.workType === workType || r.requiredForPermitTypes.includes(workType)
    );
  }

  const ruleVersion = roleRules[0]?.ruleVersion ?? 'v2.0';
  roleRules.forEach((r) => matchedRules.push(`${r.code} (${r.ruleVersion ?? 'v2.0'})`));

  const workerCerts = certificates.filter((c) => c.workerId === worker.id);
  const workerTrainings = trainings.filter((t) => t.workerId === worker.id);
  const workerEnrollments = enrollments.filter((e) => e.workerId === worker.id);
  const workerAssessments = assessments.filter((a) => a.workerId === worker.id);
  const workerSkillCerts = certifications.filter((sc) => sc.workerId === worker.id);

  // Track specific status codes in severity order
  let hasExpired = false;
  let hasExamFailed = false;
  let hasMissingCert = false;
  let hasTrainingIncomplete = false;
  let hasMissingSkillCert = false;
  let hasPendingManual = false;
  let hasAnyEvidenceForWorkType = false;

  if (worker.entryStatus === 'SUSPENDED') {
    missingRequirements.push(`${worker.name} 目前為「暫停進場」狀態，暫停所有作業指派`);
    hasExpired = true;
  } else if (worker.entryStatus === 'PENDING_REVIEW') {
    warnings.push(`${worker.name} 一般進場資格尚待人工確認`);
  }

  for (const rule of roleRules) {
    // 1. Check required professional certificates
    const reqCertCodes = rule.requiredCertificateCodes ?? [];
    if (rule.category === 'CERTIFICATE' && reqCertCodes.length === 0) {
      reqCertCodes.push(rule.code);
    }

    for (const certCode of reqCertCodes) {
      const cert = workerCerts.find(
        (c) => c.ruleId === rule.id || c.certificateCode === certCode || c.certificateNo.startsWith(certCode)
      );
      if (!cert) {
        hasMissingCert = true;
        missingRequirements.push(`缺少必要專業證照：${rule.name} (${certCode})`);
      } else {
        hasAnyEvidenceForWorkType = true;
        if (cert.status === 'PENDING_VERIFY') {
          hasPendingManual = true;
          missingRequirements.push(`證照「${cert.certificateName}」尚待人工確認`);
        } else {
          const expState = evaluateRecordExpiry(cert.expiryDate, rule);
          if (expState === 'EXPIRED' || cert.status === 'EXPIRED') {
            hasExpired = true;
            missingRequirements.push(
              `專業證照「${cert.certificateName}」已逾期失效（到期日 ${cert.expiryDate ?? '未知'}）`
            );
          } else if (expState === 'EXPIRING_SOON') {
            warnings.push(`專業證照「${cert.certificateName}」將於 ${cert.expiryDate} 到期`);
          }
        }
      }
    }

    // 2. Check required training courses & exam assessments
    const reqCourseIds = rule.requiredCourseIds ?? [];
    for (const courseId of reqCourseIds) {
      const course = courses.find((c) => c.id === courseId);
      const courseLabel = course?.courseName ?? courseId;
      const enrollment = workerEnrollments.find(
        (e) => e.courseId === courseId && (!e.workRoleId || e.workRoleId === workRoleId)
      );
      const legacyTraining = workerTrainings.find(
        (t) => t.courseId === courseId || t.ruleId === rule.id
      );

      if (enrollment) {
        hasAnyEvidenceForWorkType = true;
        const latestExam = workerAssessments
          .filter((a) => a.enrollmentId === enrollment.id)
          .sort((a, b) => b.examDate.localeCompare(a.examDate))[0];

        if (enrollment.status === 'EXAM_FAILED' || (latestExam && !latestExam.passed)) {
          hasExamFailed = true;
          missingRequirements.push(
            `課程「${courseLabel}」測驗未通過（${latestExam ? `成績 ${latestExam.writtenScore} 分，門檻 ${latestExam.passingScoreSnapshot} 分` : '未達標準'}）`
          );
        } else if (enrollment.status === 'EXPIRED') {
          hasExpired = true;
          missingRequirements.push(`課程「${courseLabel}」訓練／認證效期已失效`);
        } else if (enrollment.status === 'SUSPENDED') {
          hasExpired = true;
          missingRequirements.push(`課程「${courseLabel}」認證目前暫停中`);
        } else if (enrollment.status === 'PENDING_ELIGIBILITY') {
          hasPendingManual = true;
          missingRequirements.push(`課程「${courseLabel}」尚待資格審查`);
        } else if (
          enrollment.status === 'PENDING_CLASS' ||
          enrollment.status === 'IN_TRAINING' ||
          enrollment.status === 'PENDING_EXAM'
        ) {
          hasTrainingIncomplete = true;
          missingRequirements.push(`尚未完成必要教育訓練／測驗：「${courseLabel}」`);
        }
      } else if (legacyTraining) {
        hasAnyEvidenceForWorkType = true;
        if (legacyTraining.status === 'PENDING') {
          hasTrainingIncomplete = true;
          missingRequirements.push(`尚未完成教育訓練：「${legacyTraining.courseName}」`);
        } else {
          const expState = evaluateRecordExpiry(legacyTraining.expiryDate, rule);
          if (expState === 'EXPIRED' || legacyTraining.status === 'EXPIRED') {
            hasExpired = true;
            missingRequirements.push(`教育訓練「${legacyTraining.courseName}」已失效`);
          } else if (expState === 'EXPIRING_SOON') {
            warnings.push(`教育訓練「${legacyTraining.courseName}」即將到期`);
          }
        }
      } else {
        hasTrainingIncomplete = true;
        missingRequirements.push(`尚未報名／完成必要課程：「${courseLabel}」`);
      }
    }

    // 3. Check required skill certification (cannot bypass by training alone!)
    if (rule.requiresSkillCertification) {
      const skillCert = workerSkillCerts.find(
        (sc) => sc.workType === workType && sc.workRoleId === workRoleId
      );
      if (!skillCert) {
        hasMissingSkillCert = true;
        missingRequirements.push(`缺少必要數位技能認證（${rule.name}）`);
      } else {
        hasAnyEvidenceForWorkType = true;
        if (skillCert.status === 'PENDING_APPROVAL') {
          hasPendingManual = true;
          missingRequirements.push(`技能認證 ${skillCert.certNo} 尚待人工確認核發`);
        } else if (skillCert.status === 'SUSPENDED') {
          hasExpired = true;
          missingRequirements.push(`技能認證 ${skillCert.certNo} 已被暫停`);
        } else if (skillCert.status === 'EXPIRED') {
          hasExpired = true;
          missingRequirements.push(`技能認證 ${skillCert.certNo} 已失效`);
        } else if (skillCert.expiryDate) {
          const remain = daysUntil(skillCert.expiryDate);
          if (remain !== null && remain < 0) {
            hasExpired = true;
            missingRequirements.push(`技能認證 ${skillCert.certNo} 已過期（${skillCert.expiryDate}）`);
          } else if (remain !== null && remain <= (rule.expiringAlertDays ?? 30)) {
            warnings.push(`技能認證 ${skillCert.certNo} 將於 ${skillCert.expiryDate} 到期`);
          }
        }
      }
    }
  }

  let status: QualificationStatusCode = 'ELIGIBLE';
  if (missingRequirements.length > 0) {
    if (hasExamFailed) {
      status = 'EXAM_FAILED';
    } else if (hasExpired) {
      status = 'EXPIRED';
    } else if (hasPendingManual && !hasMissingCert && !hasTrainingIncomplete) {
      status = 'PENDING_MANUAL_REVIEW';
    } else if (!hasAnyEvidenceForWorkType) {
      status = 'NOT_ACQUIRED';
    } else if (hasMissingCert) {
      status = 'MISSING_CERTIFICATE';
    } else if (hasTrainingIncomplete) {
      status = 'TRAINING_INCOMPLETE';
    } else if (hasMissingSkillCert) {
      status = 'MISSING_CERTIFICATION';
    } else {
      status = 'NOT_ACQUIRED';
    }
  }

  return {
    workerId: worker.id,
    workType,
    workRoleId,
    eligible: missingRequirements.length === 0,
    status,
    missingRequirements,
    warnings,
    matchedRules,
    evaluatedAt,
    ruleVersion,
  };
}

/**
 * 獨立進場資格引擎 (Access Eligibility Engine)
 * 嚴格將「工作證進場資格」與「高風險作業資格」分開判定。
 * 擁有有效工作證代表可進入核准工區，但不代表具有任何高風險作業資格！
 */
export function evaluateAccessEligibility(
  worker: Worker,
  db: SafeSiteDatabase,
  evaluationTime = nowIso()
): AccessEvaluation {
  const reasons: string[] = [];
  const warnings: string[] = [];
  const card = db.accessCards.find((c) => c.workerId === worker.id) ?? null;
  const rule = card ? db.accessRules.find((r) => r.cardType === card.cardType) : undefined;
  const ruleVersion = rule?.ruleVersion ?? 'v2.0';

  if (worker.entryStatus === 'SUSPENDED') {
    reasons.push('人員目前處於「暫停進場」限制狀態');
  }

  if (!card) {
    if (worker.entryStatus === 'PENDING_DOCS') {
      reasons.push('尚未核發工作證且入場文件待補');
    } else if (worker.entryStatus === 'PENDING_REVIEW') {
      reasons.push('工作證與入場資格尚待人工確認');
    } else if (worker.entryStatus === 'EXPIRED') {
      reasons.push('進場資格已失效，無有效工作證');
    } else {
      reasons.push('尚未核發任何有效工作證');
    }
  } else {
    if (card.entryRestricted) {
      reasons.push(`存在進場限制：${card.restrictionReason || '工安管制'}`);
    }
    if (card.status === 'SUSPENDED') {
      reasons.push(`工作證 ${card.cardNo} 已暫停使用`);
    } else if (card.status === 'PENDING') {
      reasons.push(`工作證 ${card.cardNo} 尚待審核核發`);
    } else if (card.status === 'EXPIRED' || (card.validTo && card.validTo < todayDateString())) {
      reasons.push(`工作證 ${card.cardNo} 已逾期（有效至 ${card.validTo}）`);
    } else if (card.validTo) {
      const rem = daysUntil(card.validTo);
      if (rem !== null && rem <= 14) {
        warnings.push(`工作證 ${card.cardNo} 將於 ${card.validTo} 到期`);
      }
    }

    if (!card.allowedZoneIds.includes(worker.zoneId)) {
      reasons.push(`工作證未授權進入所屬工區 (${worker.zoneId})`);
    }
    if (!card.documentsVerified) {
      reasons.push('必要入場文件尚未完成審核');
    }
    if (!card.ppeConfirmed) {
      warnings.push('尚未勾選當日基本個人防護具確認');
    }
    if (rule?.escortRequired && !card.escortName) {
      reasons.push(`${rule.name} 規定必須指派全程陪同人員`);
    }
  }

  // Check general safety training
  const generalRule = db.qualificationRules.find((r) => r.id === 'RULE-TRN-GENERAL');
  const genTrn = db.trainings.find(
    (t) => t.workerId === worker.id && t.ruleId === 'RULE-TRN-GENERAL'
  );
  if (!genTrn || genTrn.status === 'PENDING') {
    reasons.push('尚未完成一般安全衛生入場教育訓練');
  } else if (
    genTrn.status === 'EXPIRED' ||
    evaluateRecordExpiry(genTrn.expiryDate, generalRule) === 'EXPIRED'
  ) {
    reasons.push('一般安全衛生入場教育訓練已逾期失效');
  }

  // Note: Today's TBM check (do not treat yesterday's TBM as today's!)
  const today = todayDateString();
  const hasTodayTbm = db.toolboxMeetings.some(
    (t) => t.meetingDate === today && t.attendeeWorkerIds.includes(worker.id)
  );
  if (worker.isOnSite && !hasTodayTbm) {
    warnings.push('今日尚未登錄工具箱會議 (TBM) 簽到紀錄（不得沿用昨日紀錄）');
  }

  let status: AccessEvaluation['status'] = 'ELIGIBLE';
  if (reasons.length > 0) {
    const onlyManualReview =
      worker.entryStatus === 'PENDING_REVIEW' &&
      (!card || card.status === 'PENDING');
    status = onlyManualReview ? 'PENDING_MANUAL_REVIEW' : 'INELIGIBLE';
  }

  return {
    workerId: worker.id,
    status,
    reasons,
    warnings,
    cardNo: card?.cardNo ?? null,
    cardType: card?.cardType ?? null,
    evaluatedAt: evaluationTime,
    ruleVersion,
  };
}

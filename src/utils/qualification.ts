import type {
  PermitWorkType,
  QualificationRule,
  TrainingRecord,
  Worker,
  WorkerCertificate,
} from '@/types';
import { daysUntil } from './date';

export interface WorkerQualificationCheck {
  eligible: boolean;
  reasons: string[];
  warnings: string[];
}

export function evaluateRecordExpiry(
  expiryDate: string | null,
  rule: QualificationRule | undefined
): 'VALID' | 'EXPIRING_SOON' | 'EXPIRED' {
  if (!rule?.requiresExpiry || !expiryDate) {
    return 'VALID';
  }
  const remain = daysUntil(expiryDate);
  if (remain === null) return 'VALID';
  if (remain < 0) return 'EXPIRED';
  if (remain <= (rule.expiringAlertDays ?? 30)) return 'EXPIRING_SOON';
  return 'VALID';
}

/**
 * 檢查單一施工人員是否具備指定高風險作業類型之必要進場與特殊資格。
 */
export function checkWorkerPermitEligibility(
  worker: Worker,
  workTypes: PermitWorkType[],
  certificates: WorkerCertificate[],
  trainings: TrainingRecord[],
  rules: QualificationRule[]
): WorkerQualificationCheck {
  const reasons: string[] = [];
  const warnings: string[] = [];

  if (worker.entryStatus === 'SUSPENDED') {
    reasons.push(`${worker.name} 目前處於「暫停進場」狀態，不得指派作業`);
  } else if (worker.entryStatus === 'EXPIRED') {
    reasons.push(`${worker.name} 進場資格已失效，請先更新證照或教育訓練`);
  } else if (worker.entryStatus === 'PENDING_DOCS') {
    reasons.push(`${worker.name} 尚有入場文件待補，尚未核准進場`);
  } else if (worker.entryStatus === 'PENDING_REVIEW') {
    reasons.push(`${worker.name} 入場資格尚待工安確認`);
  }

  const workerCerts = certificates.filter((c) => c.workerId === worker.id);
  const workerTrainings = trainings.filter((t) => t.workerId === worker.id);

  // Check general safety training
  const generalRule = rules.find((r) => r.id === 'RULE-TRN-GENERAL');
  if (generalRule) {
    const genRec = workerTrainings.find((t) => t.ruleId === generalRule.id);
    if (!genRec || genRec.status === 'PENDING') {
      reasons.push(`${worker.name} 缺少「${generalRule.name}」完成紀錄`);
    } else {
      const state = evaluateRecordExpiry(genRec.expiryDate, generalRule);
      if (state === 'EXPIRED' || genRec.status === 'EXPIRED') {
        reasons.push(`${worker.name} 的「${generalRule.name}」已逾期失效`);
      } else if (state === 'EXPIRING_SOON') {
        warnings.push(`${worker.name} 的「${generalRule.name}」即將到期`);
      }
    }
  }

  // Check required rules for each selected high-risk work type
  const requiredRules = rules.filter((r) =>
    r.requiredForPermitTypes.some((wt) => workTypes.includes(wt))
  );

  for (const rule of requiredRules) {
    if (rule.category === 'CERTIFICATE') {
      const cert = workerCerts.find((c) => c.ruleId === rule.id);
      if (!cert) {
        reasons.push(`${worker.name} 缺少必要證照：「${rule.name}」`);
      } else if (cert.status === 'PENDING_VERIFY') {
        reasons.push(`${worker.name} 的「${rule.name}」尚待驗證`);
      } else {
        const state = evaluateRecordExpiry(cert.expiryDate, rule);
        if (state === 'EXPIRED' || cert.status === 'EXPIRED') {
          reasons.push(`${worker.name} 的「${rule.name}」已失效（到期日 ${cert.expiryDate ?? '未知'}）`);
        } else if (state === 'EXPIRING_SOON') {
          warnings.push(`${worker.name} 的「${rule.name}」即將到期（${cert.expiryDate}）`);
        }
      }
    } else {
      const trn = workerTrainings.find((t) => t.ruleId === rule.id);
      if (!trn || trn.status === 'PENDING') {
        reasons.push(`${worker.name} 尚未完成必要訓練：「${rule.name}」`);
      } else {
        const state = evaluateRecordExpiry(trn.expiryDate, rule);
        if (state === 'EXPIRED' || trn.status === 'EXPIRED') {
          reasons.push(`${worker.name} 的「${rule.name}」訓練已逾期失效`);
        } else if (state === 'EXPIRING_SOON') {
          warnings.push(`${worker.name} 的「${rule.name}」訓練即將到期`);
        }
      }
    }
  }

  return {
    eligible: reasons.length === 0,
    reasons,
    warnings,
  };
}

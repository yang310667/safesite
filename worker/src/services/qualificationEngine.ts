/**
 * Configurable Demo Internal Qualification Engine (Day 3 & Day 4).
 * Explicitly distinguishes internal Demo management rules from statutory legal standards,
 * and never infers full multi-trade legal qualification from a single certificate.
 */

export type QualificationStatusCode =
  | 'MEETS_DEMO_CRITERIA'
  | 'PENDING_CONFIRMATION'
  | 'INSUFFICIENT_DATA'
  | 'CERT_EXPIRED'
  | 'ENTRY_BANNED';

/** Day 4 4-level visual + text badge contract (never rely on color alone). */
export type QualificationBadgeColor = 'GREEN' | 'ORANGE' | 'RED' | 'GRAY';

export interface QualificationRuleConfig {
  ruleVersion: string;
  requireGeneralSafetyTraining: boolean;
  requireHazardBriefing: boolean;
  expiringSoonDays: number;
}

export const DEFAULT_QUALIFICATION_RULES: QualificationRuleConfig = {
  ruleVersion: 'DEMO-INTERNAL-v1.0',
  requireGeneralSafetyTraining: true,
  requireHazardBriefing: true,
  expiringSoonDays: 30,
};

export const QUALIFICATION_LABELS: Record<QualificationStatusCode, string> = {
  MEETS_DEMO_CRITERIA: '符合示範檢核條件',
  PENDING_CONFIRMATION: '資格待確認',
  INSUFFICIENT_DATA: '資料不足',
  CERT_EXPIRED: '不符合檢核條件（證照已過期）',
  ENTRY_BANNED: '不符合檢核條件（停止進場）',
};

export const QUALIFICATION_DISCLAIMER =
  '本檢核結果僅依系統可設定之示範內部管理條件計算，不等同正式法定資格，不能據此認定人員可以實際進場施工，亦不可僅憑單一證照自動認定具備所有特殊作業資格。';

export interface TrainingEvalInput {
  course_name: string;
  course_type: string;
  status: string;
  expires_at: string | null;
}

export interface CertificateEvalInput {
  cert_name: string;
  status: string;
  expiry_date: string | null;
}

export interface WorkerEvalInput {
  is_entry_banned: number;
  ban_reason: string;
  missing_basic_docs: number;
}

export interface QualificationEvaluation {
  status: QualificationStatusCode;
  statusLabel: string;
  label: string;
  badgeColor: QualificationBadgeColor;
  needsAttention: boolean;
  canDemoCheckIn: boolean;
  reasons: string[];
  ruleVersion: string;
  rulesApplied: QualificationRuleConfig;
  disclaimer: string;
}

/** Deterministic non-PII opaque worker identifier for Demo QR Code payloads. */
export function buildOpaqueWorkerId(workerId: string): string {
  const clean = workerId.trim().toUpperCase();
  let h = 2166136261;
  const input = `SAFESITE-DEMO-QR-V1:${clean}`;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  const suffix = h.toString(16).toUpperCase().padStart(8, '0').slice(0, 6);
  const numMatch = clean.match(/(\d{3})$/);
  const seq = numMatch ? numMatch[1] : '000';
  return `OPQ${seq}${suffix}`;
}

export function buildSafeSiteQrPayload(opaqueWorkerId: string): string {
  return `SAFESITE:v1:DEMO:${opaqueWorkerId.trim()}`;
}

export type ParsedQrResult =
  | { ok: true; version: 'v1'; env: 'DEMO'; opaqueWorkerId: string; raw: string }
  | { ok: false; code: 'EMPTY' | 'EXTERNAL_URL_BLOCKED' | 'INVALID_FORMAT'; error: string };

/**
 * Strictly validates Day 4 versioned QR format:
 *   SAFESITE:v1:DEMO:<opaque_worker_id>
 * Never accepts URLs or arbitrary strings as valid QR payloads.
 */
export function parseSafeSiteQrPayload(rawInput: string): ParsedQrResult {
  const raw = rawInput.trim();
  if (!raw) {
    return { ok: false, code: 'EMPTY', error: 'QR Code 內容不可為空。' };
  }

  const lower = raw.toLowerCase();
  if (
    lower.startsWith('http://') ||
    lower.startsWith('https://') ||
    lower.startsWith('www.') ||
    lower.startsWith('javascript:') ||
    lower.startsWith('mailto:') ||
    lower.startsWith('tel:') ||
    lower.includes('://')
  ) {
    return {
      ok: false,
      code: 'EXTERNAL_URL_BLOCKED',
      error: '偵測到外部網址或非 SafeSite 識別條碼，基於安全考量已攔截，系統不會自動開啟陌生連結。',
    };
  }

  const match = raw.match(/^SAFESITE:v1:DEMO:([A-Za-z0-9_-]{4,48})$/);
  if (!match) {
    return {
      ok: false,
      code: 'INVALID_FORMAT',
      error: '無效的 QR Code 格式（僅接受 SAFESITE:v1:DEMO:<識別碼> 格式）。',
    };
  }

  return {
    ok: true,
    version: 'v1',
    env: 'DEMO',
    opaqueWorkerId: match[1],
    raw,
  };
}

/** Returns current date string YYYY-MM-DD in Asia/Taipei (UTC+8). */
export function getTodayTaipeiDate(now = new Date()): string {
  const utcMs = now.getTime() + 8 * 60 * 60 * 1000;
  return new Date(utcMs).toISOString().slice(0, 10);
}

/** Returns ISO 8601 timestamp string formatted explicitly in Asia/Taipei (+08:00). */
export function getNowTaipeiIso(now = new Date()): string {
  const utcMs = now.getTime() + 8 * 60 * 60 * 1000;
  const iso = new Date(utcMs).toISOString().slice(0, 19);
  return `${iso}+08:00`;
}

function diffDays(fromYmd: string, toYmd: string): number | null {
  const a = Date.parse(`${fromYmd}T00:00:00Z`);
  const b = Date.parse(`${toYmd}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.round((b - a) / (24 * 60 * 60 * 1000));
}

export function evaluateWorkerQualification(
  worker: WorkerEvalInput,
  trainings: TrainingEvalInput[],
  certificates: CertificateEvalInput[],
  todayTaipei: string,
  rules: QualificationRuleConfig = DEFAULT_QUALIFICATION_RULES
): QualificationEvaluation {
  const reasons: string[] = [];

  // 1. Entry banned has highest priority -> RED, blocked from check-in
  if (worker.is_entry_banned === 1) {
    reasons.push(worker.ban_reason || '人員已列為示範停止進場管制對象');
    return {
      status: 'ENTRY_BANNED',
      statusLabel: QUALIFICATION_LABELS.ENTRY_BANNED,
      label: QUALIFICATION_LABELS.ENTRY_BANNED,
      badgeColor: 'RED',
      needsAttention: true,
      canDemoCheckIn: false,
      reasons,
      ruleVersion: rules.ruleVersion,
      rulesApplied: rules,
      disclaimer: QUALIFICATION_DISCLAIMER,
    };
  }

  // 2. Check expired certificates or trainings -> RED, blocked from normal check-in
  let hasExpired = false;
  let hasPendingOrExpiring = false;

  for (const cert of certificates) {
    const daysLeft = cert.expiry_date ? diffDays(todayTaipei, cert.expiry_date) : null;
    if (cert.status === 'EXPIRED' || (daysLeft !== null && daysLeft < 0)) {
      hasExpired = true;
      reasons.push(`證照已過期：${cert.cert_name}（效期 ${cert.expiry_date || '未知'}）`);
    } else if (
      cert.status === 'PENDING_REVIEW' ||
      cert.status === 'EXPIRING_SOON' ||
      (daysLeft !== null && daysLeft <= rules.expiringSoonDays)
    ) {
      hasPendingOrExpiring = true;
      reasons.push(
        cert.status === 'PENDING_REVIEW'
          ? `證照待人工複核：${cert.cert_name}`
          : `證照即將到期（${daysLeft ?? '<=30'} 天內）：${cert.cert_name}`
      );
    }
  }

  for (const tr of trainings) {
    const daysLeft = tr.expires_at ? diffDays(todayTaipei, tr.expires_at) : null;
    if (tr.status === 'EXPIRED' || (daysLeft !== null && daysLeft < 0)) {
      hasExpired = true;
      reasons.push(`教育訓練已過期：${tr.course_name}`);
    } else if (
      tr.status === 'EXPIRING_SOON' ||
      (daysLeft !== null && daysLeft <= rules.expiringSoonDays)
    ) {
      hasPendingOrExpiring = true;
      reasons.push(`教育訓練即將到期：${tr.course_name}`);
    }
  }

  if (hasExpired) {
    return {
      status: 'CERT_EXPIRED',
      statusLabel: QUALIFICATION_LABELS.CERT_EXPIRED,
      label: QUALIFICATION_LABELS.CERT_EXPIRED,
      badgeColor: 'RED',
      needsAttention: true,
      canDemoCheckIn: false,
      reasons,
      ruleVersion: rules.ruleVersion,
      rulesApplied: rules,
      disclaimer: QUALIFICATION_DISCLAIMER,
    };
  }

  // 3. Check insufficient data (missing docs or required training incomplete) -> GRAY, blocked from normal check-in
  const hasGeneralSafety = trainings.some(
    (t) => t.course_type === 'GENERAL_SAFETY' && t.status !== 'INCOMPLETE'
  );
  const hasHazardBriefing = trainings.some(
    (t) => t.course_type === 'HAZARD_BRIEFING' && t.status !== 'INCOMPLETE'
  );

  let insufficient = false;
  if (worker.missing_basic_docs === 1) {
    insufficient = true;
    reasons.push('缺少必要基本進場文件（示範檢核項目）');
  }
  if (rules.requireGeneralSafetyTraining && !hasGeneralSafety) {
    insufficient = true;
    reasons.push('尚未完成一般安全衛生教育訓練');
  }
  if (rules.requireHazardBriefing && !hasHazardBriefing) {
    insufficient = true;
    reasons.push('尚未完成進場危害告知宣導');
  }
  if (certificates.length === 0) {
    insufficient = true;
    reasons.push('尚未登錄任何作業證照資料');
  }

  if (insufficient) {
    return {
      status: 'INSUFFICIENT_DATA',
      statusLabel: QUALIFICATION_LABELS.INSUFFICIENT_DATA,
      label: QUALIFICATION_LABELS.INSUFFICIENT_DATA,
      badgeColor: 'GRAY',
      needsAttention: true,
      canDemoCheckIn: false,
      reasons,
      ruleVersion: rules.ruleVersion,
      rulesApplied: rules,
      disclaimer: QUALIFICATION_DISCLAIMER,
    };
  }

  // 4. Pending confirmation / expiring soon -> ORANGE, blocked from normal check-in until confirmed
  if (hasPendingOrExpiring) {
    return {
      status: 'PENDING_CONFIRMATION',
      statusLabel: QUALIFICATION_LABELS.PENDING_CONFIRMATION,
      label: QUALIFICATION_LABELS.PENDING_CONFIRMATION,
      badgeColor: 'ORANGE',
      needsAttention: true,
      canDemoCheckIn: false,
      reasons,
      ruleVersion: rules.ruleVersion,
      rulesApplied: rules,
      disclaimer: QUALIFICATION_DISCLAIMER,
    };
  }

  // 5. Meets current Demo criteria -> GREEN, eligible for manual confirmed Demo check-in
  return {
    status: 'MEETS_DEMO_CRITERIA',
    statusLabel: QUALIFICATION_LABELS.MEETS_DEMO_CRITERIA,
    label: QUALIFICATION_LABELS.MEETS_DEMO_CRITERIA,
    badgeColor: 'GREEN',
    needsAttention: false,
    canDemoCheckIn: true,
    reasons: ['已通過目前示範檢核條件（一般安衛訓練、危害告知及登錄證照皆在效期內）'],
    ruleVersion: rules.ruleVersion,
    rulesApplied: rules,
    disclaimer: QUALIFICATION_DISCLAIMER,
  };
}

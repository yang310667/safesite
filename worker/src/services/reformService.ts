import type {
  PriorVersionStatus,
  ReformDynamicStatus,
  TextDiffLine,
} from '../types';

/**
 * Returns current date string (YYYY-MM-DD) strictly in Asia/Taipei timezone.
 */
export function getTaipeiTodayIso(now: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Taipei',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback to UTC+8 offset math if Intl timezone data is unavailable
  }
  const taipeiMs = now.getTime() + 8 * 60 * 60 * 1000;
  return new Date(taipeiMs).toISOString().slice(0, 10);
}

/**
 * Validates YYYY-MM-DD date string; falls back to Asia/Taipei today when absent or invalid.
 */
export function resolveAsOfDate(asOfDate?: string | null): string {
  if (asOfDate && /^\d{4}-\d{2}-\d{2}$/.test(asOfDate.trim())) {
    return asOfDate.trim();
  }
  return getTaipeiTodayIso();
}

/**
 * Dynamically calculates reform effective status relative to Asia/Taipei date (never hardcoded!).
 */
export function computeDynamicReformStatus(
  effectiveDate: string | null,
  isPhased: boolean,
  asOfDate: string = getTaipeiTodayIso()
): { status: ReformDynamicStatus; label: string; daysRemaining: number | null } {
  if (!effectiveDate || !/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate)) {
    return { status: 'PENDING_CONFIRMATION', label: '生效狀態待確認', daysRemaining: null };
  }

  const effMs = Date.parse(`${effectiveDate}T00:00:00+08:00`);
  const curMs = Date.parse(`${asOfDate}T00:00:00+08:00`);
  const daysRemaining = Math.ceil((effMs - curMs) / (24 * 60 * 60 * 1000));

  if (effectiveDate <= asOfDate) {
    return { status: 'EFFECTIVE', label: '已正式施行', daysRemaining: 0 };
  }
  if (isPhased) {
    return { status: 'PHASED', label: '分階段施行', daysRemaining };
  }
  return { status: 'UPCOMING', label: '即將施行', daysRemaining };
}

/**
 * Deterministic official-text diff engine for New vs Prior Regulation Comparison.
 * NEVER uses AI to fabricate prior legal text!
 */
export function computeOfficialTextDiff(params: {
  priorVersionStatus: PriorVersionStatus;
  priorText: string;
  newText: string;
}): {
  comparable: boolean;
  notice: string;
  lines: TextDiffLine[];
} {
  const { priorVersionStatus, priorText, newText } = params;
  const newLines = (newText || '')
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (priorVersionStatus === 'NEW_ARTICLE_NO_PRIOR') {
    return {
      comparable: true,
      notice: '本次為增訂新條文，無對應舊版條文；以下全文皆屬新增內容。',
      lines: newLines.map((line) => ({ type: 'added', newLine: line })),
    };
  }

  if (priorVersionStatus !== 'OFFICIAL_PRIOR_AVAILABLE' || !priorText.trim()) {
    return {
      comparable: false,
      notice:
        '尚無匯入之官方歷史舊版本原文，無法進行逐字新舊條文對比。為防止錯誤資訊，系統絕不以 AI 憑空生成舊法規內容；請透過下方「全國法規資料庫」官方連結查閱歷次修法沿革。',
      lines: newLines.map((line) => ({ type: 'unchanged', newLine: line })),
    };
  }

  const oldLines = priorText
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const oldSet = new Set(oldLines);
  const newSet = new Set(newLines);
  const maxLen = Math.max(oldLines.length, newLines.length);
  const lines: TextDiffLine[] = [];

  for (let i = 0; i < maxLen; i++) {
    const o = oldLines[i];
    const n = newLines[i];
    if (o !== undefined && n !== undefined) {
      if (o === n) {
        lines.push({ type: 'unchanged', oldLine: o, newLine: n });
      } else if (!newSet.has(o) && !oldSet.has(n)) {
        lines.push({ type: 'modified', oldLine: o, newLine: n });
      } else {
        if (!newSet.has(o)) lines.push({ type: 'removed', oldLine: o });
        if (!oldSet.has(n)) lines.push({ type: 'added', newLine: n });
        if (newSet.has(o) && oldSet.has(n)) {
          lines.push({ type: 'unchanged', oldLine: o, newLine: n });
        }
      }
    } else if (o !== undefined) {
      lines.push({ type: 'removed', oldLine: o });
    } else if (n !== undefined) {
      lines.push({ type: 'added', newLine: n });
    }
  }

  return {
    comparable: true,
    notice: '以下差異係依據官方歷史舊版本與新版原文逐段比對產生（未經 AI 改寫）。',
    lines,
  };
}

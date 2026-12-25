import type { DefectType } from '@/types';
import { DEFECT_TYPE_LABELS } from '@/constants/safety';

const DEFECT_TYPE_SAFETY_HINTS: Record<DefectType, string> = {
  FALL_PROTECTION: '高處作業 護欄 開口 墜落防護',
  ELECTRICAL_HAZARD: '電氣作業 感電 防護',
  LIFTING_OPERATION: '吊掛作業 起重 管制',
  HOT_WORK: '動火作業 防火',
  PPE: '安全帶 安全帽 個人防護具',
  SCAFFOLDING: '施工架 工作臺 踏板 護欄',
  EQUIPMENT: '機具設備 安全防護',
  CHEMICAL: '化學品 危害標示 通風',
  CONFINED_SPACE: '局限空間 通風 氣體偵測',
  HOUSEKEEPING: '通道 物料堆放 整理整頓',
};

/**
 * Builds a strictly non-sensitive regulation lookup query from a defect's safety context.
 * Intentionally excludes contractor names, person names, site/zone identifiers, and IDs.
 */
export function buildNonSensitiveDefectRegulationQuery(params: {
  defectType: DefectType;
  description: string;
  potentialHazard?: string;
}): string {
  const typeLabel = DEFECT_TYPE_LABELS[params.defectType] || '';
  const hint = DEFECT_TYPE_SAFETY_HINTS[params.defectType] || '';
  const cleanDesc = (params.description || '')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '')
    .replace(/\b09\d{2}-?\d{3}-?\d{3}\b/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90);
  const cleanHazard = (params.potentialHazard || '').replace(/\s+/g, ' ').trim().slice(0, 50);

  return `${typeLabel}：${cleanDesc}${cleanHazard ? `（${cleanHazard}）` : ''} 相關法規要求與防護規定 ${hint}`
    .trim()
    .slice(0, 220);
}

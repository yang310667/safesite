import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import {
  classifyRiskLevel,
  getCaseAssessmentsSorted,
  getInitialAssessment,
  getLatestPendingAssessment,
  getLatestVerifiedPostAssessment,
  RISK_LEVEL_META,
  type MatrixViewMode,
  type RiskAssessmentDataset,
  type RiskAssessmentVersionItem,
  type RiskCaseItem,
  type RiskControlItem,
  type RiskHazardItem,
  type RiskMatrixConfig,
  type RiskMatrixLevel,
} from '@/types/riskAssessment';
import {
  riskAssessmentService,
  type AppendAssessmentInput,
  type RiskDataSourceType,
  type UpsertRiskCaseInput,
} from '@/services/riskAssessmentService';

export interface MatrixCellData {
  likelihood: number;
  severity: number;
  score: number;
  level: RiskMatrixLevel;
  color: string;
  bg: string;
  textColor: string;
  caseIds: string[];
  count: number;
}

export interface EnrichedRiskCase extends RiskCaseItem {
  initialAssessment: RiskAssessmentVersionItem | null;
  verifiedPostAssessment: RiskAssessmentVersionItem | null;
  pendingAssessment: RiskAssessmentVersionItem | null;
  versionCount: number;
  hazardCount: number;
  controlCount: number;
  hasVerifiedReduction: boolean;
}

export const useRiskAssessmentStore = defineStore('riskAssessment', () => {
  const initialized = ref(false);
  const loading = ref(false);
  const errorMessage = ref<string | null>(null);
  const dataSource = ref<RiskDataSourceType>('D1_READ_ONLY');
  const hasLocalSandboxEdits = ref(false);
  const sandboxUpdatedAt = ref<string | null>(null);
  const readOnlyD1Notice = ref('');

  const matrixConfig = ref<RiskMatrixConfig | null>(null);
  const cases = ref<RiskCaseItem[]>([]);
  const hazards = ref<RiskHazardItem[]>([]);
  const controls = ref<RiskControlItem[]>([]);
  const assessments = ref<RiskAssessmentVersionItem[]>([]);

  // Interactive Matrix State
  const matrixMode = ref<MatrixViewMode>('before');
  const selectedCell = ref<{ likelihood: number; severity: number } | null>(null);

  function applyDataset(ds: RiskAssessmentDataset) {
    matrixConfig.value = ds.matrixConfig;
    cases.value = ds.cases;
    hazards.value = ds.hazards;
    controls.value = ds.controls;
    assessments.value = ds.assessments;
  }

  function currentDatasetSnapshot(): RiskAssessmentDataset {
    if (!matrixConfig.value) {
      throw new Error('風險矩陣設定尚未載入');
    }
    return {
      matrixConfig: matrixConfig.value,
      cases: cases.value,
      hazards: hazards.value,
      controls: controls.value,
      assessments: assessments.value,
    };
  }

  async function hydrate(force = false) {
    if (initialized.value && !force) return;
    loading.value = true;
    errorMessage.value = null;
    try {
      const res = await riskAssessmentService.loadOverview();
      applyDataset(res.dataset);
      dataSource.value = res.dataSource;
      hasLocalSandboxEdits.value = res.hasLocalSandboxEdits;
      sandboxUpdatedAt.value = res.sandboxUpdatedAt;
      readOnlyD1Notice.value = res.readOnlyD1Notice;
      initialized.value = true;
    } catch (err) {
      errorMessage.value = err instanceof Error ? err.message : '無法載入風險評估資料';
    } finally {
      loading.value = false;
    }
  }

  async function saveCase(input: UpsertRiskCaseInput, actorName: string) {
    const res = await riskAssessmentService.saveCaseInSandbox(
      currentDatasetSnapshot(),
      input,
      actorName
    );
    applyDataset(res.dataset);
    hasLocalSandboxEdits.value = true;
    sandboxUpdatedAt.value = new Date().toISOString();
    dataSource.value =
      dataSource.value === 'D1_READ_ONLY' ? 'D1_WITH_LOCAL_SANDBOX' : dataSource.value;
    return res.savedCase;
  }

  async function appendReassessment(input: AppendAssessmentInput, actorName: string) {
    const res = await riskAssessmentService.appendAssessmentVersion(
      currentDatasetSnapshot(),
      input,
      actorName
    );
    applyDataset(res.dataset);
    hasLocalSandboxEdits.value = true;
    sandboxUpdatedAt.value = new Date().toISOString();
    dataSource.value =
      dataSource.value === 'D1_READ_ONLY' ? 'D1_WITH_LOCAL_SANDBOX' : dataSource.value;
    return res.createdVersion;
  }

  async function resetDemoSandbox() {
    loading.value = true;
    try {
      const res = await riskAssessmentService.resetDemoSandbox();
      applyDataset(res.dataset);
      dataSource.value = res.dataSource;
      hasLocalSandboxEdits.value = res.hasLocalSandboxEdits;
      sandboxUpdatedAt.value = res.sandboxUpdatedAt;
      readOnlyD1Notice.value = res.readOnlyD1Notice;
      selectedCell.value = null;
    } finally {
      loading.value = false;
    }
  }

  function setMatrixMode(mode: MatrixViewMode) {
    matrixMode.value = mode;
    selectedCell.value = null;
  }

  function selectMatrixCell(likelihood: number, severity: number) {
    if (
      selectedCell.value &&
      selectedCell.value.likelihood === likelihood &&
      selectedCell.value.severity === severity
    ) {
      selectedCell.value = null;
    } else {
      selectedCell.value = { likelihood, severity };
    }
  }

  function clearSelectedCell() {
    selectedCell.value = null;
  }

  const enrichedCases = computed<EnrichedRiskCase[]>(() =>
    cases.value.map((c) => {
      const initial = getInitialAssessment(c.id, assessments.value);
      const verifiedPost = getLatestVerifiedPostAssessment(c.id, assessments.value);
      const pending = getLatestPendingAssessment(c.id, assessments.value);
      const vers = getCaseAssessmentsSorted(c.id, assessments.value);
      return {
        ...c,
        initialAssessment: initial,
        verifiedPostAssessment: verifiedPost,
        pendingAssessment: pending,
        versionCount: vers.length,
        hazardCount: hazards.value.filter((h) => h.caseId === c.id).length,
        controlCount: controls.value.filter((ctl) => ctl.caseId === c.id).length,
        hasVerifiedReduction: Boolean(
          initial && verifiedPost && verifiedPost.riskScore < initial.riskScore
        ),
      };
    })
  );

  // Dynamically computed 4 Core KPIs (Zero hardcoded stats!)
  const kpis = computed(() => {
    const list = enrichedCases.value;
    const totalCases = list.length;

    // Effective current risk: ONLY use verifiedPostAssessment if verified; unverified cases stay at INITIAL risk!
    const highAndCriticalCount = list.filter((c) => {
      const active = c.verifiedPostAssessment ?? c.initialAssessment;
      return active && (active.riskLevel === 'HIGH' || active.riskLevel === 'CRITICAL');
    }).length;

    const pendingImprovementCount = list.filter(
      (c) =>
        c.caseStatus === 'PENDING_ASSESSMENT' ||
        c.caseStatus === 'PENDING_IMPROVEMENT' ||
        c.caseStatus === 'IN_PROGRESS' ||
        c.caseStatus === 'PENDING_REASSESSMENT'
    ).length;

    const verifiedReassessedCount = list.filter((c) => Boolean(c.verifiedPostAssessment)).length;
    const unverifiedNotReducedCount = totalCases - verifiedReassessedCount;

    return {
      totalCases,
      highAndCriticalCount,
      pendingImprovementCount,
      verifiedReassessedCount,
      unverifiedNotReducedCount,
    };
  });

  /**
   * 5x5 Matrix Grid (Rows: Severity 5 -> 1, Cols: Likelihood 1 -> 5)
   * In 'verified_after' mode:
   * - ONLY cases with verifiedPostAssessment are plotted at their post-improvement (L, S).
   * - Cases NOT YET verified are kept out of verified lowered positions and explicitly surfaced as unverified!
   */
  const matrixGrid = computed<MatrixCellData[][]>(() => {
    const thresholds = matrixConfig.value?.thresholds;
    const rows: MatrixCellData[][] = [];

    for (let s = 5; s >= 1; s--) {
      const row: MatrixCellData[] = [];
      for (let l = 1; l <= 5; l++) {
        const score = l * s;
        const level = classifyRiskLevel(score, thresholds);
        const meta = RISK_LEVEL_META[level];
        const matchingIds: string[] = [];

        for (const c of enrichedCases.value) {
          const target =
            matrixMode.value === 'before' ? c.initialAssessment : c.verifiedPostAssessment;
          if (target && target.likelihood === l && target.severity === s) {
            matchingIds.push(c.id);
          }
        }

        row.push({
          likelihood: l,
          severity: s,
          score,
          level,
          color: meta.color,
          bg: meta.bg,
          textColor: meta.textColor,
          caseIds: matchingIds,
          count: matchingIds.length,
        });
      }
      rows.push(row);
    }
    return rows;
  });

  const casesInSelectedCell = computed<EnrichedRiskCase[]>(() => {
    if (!selectedCell.value) return [];
    const { likelihood, severity } = selectedCell.value;
    return enrichedCases.value.filter((c) => {
      const target =
        matrixMode.value === 'before' ? c.initialAssessment : c.verifiedPostAssessment;
      return Boolean(target && target.likelihood === likelihood && target.severity === severity);
    });
  });

  const unverifiedCases = computed<EnrichedRiskCase[]>(() =>
    enrichedCases.value.filter((c) => !c.verifiedPostAssessment)
  );

  // Dynamically calculated distribution counts for ECharts (Before vs Effective After [unverified stays at Initial])
  const riskDistribution = computed(() => {
    const levels: RiskMatrixLevel[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
    const beforeCounts: Record<RiskMatrixLevel, number> = { LOW: 0, MEDIUM: 0, HIGH: 0, CRITICAL: 0 };
    const afterVerifiedOnlyCounts: Record<RiskMatrixLevel, number> = {
      LOW: 0,
      MEDIUM: 0,
      HIGH: 0,
      CRITICAL: 0,
    };
    const effectiveCurrentCounts: Record<RiskMatrixLevel, number> = {
      LOW: 0,
      MEDIUM: 0,
      HIGH: 0,
      CRITICAL: 0,
    };

    for (const c of enrichedCases.value) {
      if (c.initialAssessment) {
        beforeCounts[c.initialAssessment.riskLevel] += 1;
      }
      if (c.verifiedPostAssessment) {
        afterVerifiedOnlyCounts[c.verifiedPostAssessment.riskLevel] += 1;
        effectiveCurrentCounts[c.verifiedPostAssessment.riskLevel] += 1;
      } else if (c.initialAssessment) {
        // Unverified cases remain at initial risk in current site exposure!
        effectiveCurrentCounts[c.initialAssessment.riskLevel] += 1;
      }
    }

    return { levels, beforeCounts, afterVerifiedOnlyCounts, effectiveCurrentCounts };
  });

  // High & Critical risk cases list (sorted by effective score desc)
  const highRiskCases = computed<EnrichedRiskCase[]>(() =>
    enrichedCases.value
      .filter((c) => {
        const eff = c.verifiedPostAssessment ?? c.initialAssessment;
        return Boolean(eff && (eff.riskLevel === 'HIGH' || eff.riskLevel === 'CRITICAL'));
      })
      .sort((a, b) => {
        const sa = (a.verifiedPostAssessment ?? a.initialAssessment)?.riskScore ?? 0;
        const sb = (b.verifiedPostAssessment ?? b.initialAssessment)?.riskScore ?? 0;
        return sb - sa;
      })
  );

  // 4-Week Risk Trend Series derived directly from immutable assessment records
  const trendSeries = computed(() => {
    const sorted = [...assessments.value].sort((a, b) =>
      a.assessedDate.localeCompare(b.assessedDate)
    );
    const byWeek = new Map<
      string,
      { label: string; scores: number[]; verifiedScores: number[]; count: number }
    >();

    for (const a of sorted) {
      // Group into weekly buckets by ISO date prefix (start of 7-day window)
      const d = new Date(`${a.assessedDate}T00:00:00+08:00`);
      const day = d.getDay();
      const diffToMon = (day === 0 ? -6 : 1) - day;
      const mon = new Date(d.getTime() + diffToMon * 86400000);
      const weekKey = mon.toISOString().slice(0, 10);
      const entry = byWeek.get(weekKey) ?? {
        label: `${weekKey.slice(5)} 週`,
        scores: [],
        verifiedScores: [],
        count: 0,
      };
      entry.scores.push(a.riskScore);
      if (a.isVerifiedPostImprovement && a.verificationStatus === 'VERIFIED') {
        entry.verifiedScores.push(a.riskScore);
      }
      entry.count += 1;
      byWeek.set(weekKey, entry);
    }

    const keys = Array.from(byWeek.keys()).sort();
    return keys.map((k) => {
      const e = byWeek.get(k)!;
      const avgAll = Number((e.scores.reduce((s, n) => s + n, 0) / e.scores.length).toFixed(1));
      const avgVerified =
        e.verifiedScores.length > 0
          ? Number(
              (
                e.verifiedScores.reduce((s, n) => s + n, 0) / e.verifiedScores.length
              ).toFixed(1)
            )
          : null;
      return {
        weekKey: k,
        label: e.label,
        avgAllScore: avgAll,
        avgVerifiedPostScore: avgVerified,
        assessmentCount: e.count,
      };
    });
  });

  function getHazardsForCase(caseId: string): RiskHazardItem[] {
    return hazards.value.filter((h) => h.caseId === caseId).sort((a, b) => a.stepNo - b.stepNo);
  }

  function getControlsForCase(caseId: string): RiskControlItem[] {
    return controls.value.filter((c) => c.caseId === caseId);
  }

  function getAssessmentsForCase(caseId: string): RiskAssessmentVersionItem[] {
    return getCaseAssessmentsSorted(caseId, assessments.value);
  }

  return {
    initialized,
    loading,
    errorMessage,
    dataSource,
    hasLocalSandboxEdits,
    sandboxUpdatedAt,
    readOnlyD1Notice,
    matrixConfig,
    cases,
    hazards,
    controls,
    assessments,
    matrixMode,
    selectedCell,
    enrichedCases,
    kpis,
    matrixGrid,
    casesInSelectedCell,
    unverifiedCases,
    riskDistribution,
    highRiskCases,
    trendSeries,
    hydrate,
    saveCase,
    appendReassessment,
    resetDemoSandbox,
    setMatrixMode,
    selectMatrixCell,
    clearSelectedCell,
    getHazardsForCase,
    getControlsForCase,
    getAssessmentsForCase,
  };
});

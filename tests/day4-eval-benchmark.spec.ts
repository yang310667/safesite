import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { WorkerEnv } from '../worker/src/types';
import { EVAL_BENCHMARK_CASES } from '../worker/eval/benchmark-cases';
import { runEvalBenchmark } from '../worker/eval/evaluator';
import { createMemoryRegulationFixtures } from './helpers/memoryRegulationStore';

const evalEnv = {
  DB: {} as WorkerEnv['DB'],
  ENVIRONMENT: 'test',
  MAX_QUERY_LENGTH: '300',
  LLM_TIMEOUT_MS: '500',
} as WorkerEnv;

describe('SafeSite Day 4 — 54-Case Regulation QA Accuracy Benchmark', () => {
  it('executes all 54 repeatable benchmark cases and records structured accuracy metrics', async () => {
    expect(EVAL_BENCHMARK_CASES.length).toBeGreaterThanOrEqual(50);

    const { store, validArticleIds } = createMemoryRegulationFixtures();
    const report = await runEvalBenchmark(EVAL_BENCHMARK_CASES, store, evalEnv, validArticleIds);

    const snapshotMode = process.env.RECORD_EVAL_SNAPSHOT;
    if (snapshotMode === 'baseline' || snapshotMode === 'after') {
      const outPath = path.resolve(
        process.cwd(),
        `worker/eval/${snapshotMode}-report.json`
      );
      fs.writeFileSync(
        outPath,
        JSON.stringify(
          {
            capturedAt: new Date().toISOString(),
            mode: snapshotMode,
            ...report,
          },
          null,
          2
        )
      );
    }

    console.log(
      JSON.stringify(
        {
          totalCases: report.totalCases,
          verifiedCasesCount: report.verifiedCasesCount,
          pendingValidationCasesCount: report.pendingValidationCasesCount,
          retrievalHitRate: `${report.retrievalHitRate}% (${report.retrievalHitDetail})`,
          citationAccuracyRate: `${report.citationAccuracyRate}% (${report.citationAccuracyDetail})`,
          numericAccuracyRate: `${report.numericAccuracyRate}% (${report.numericAccuracyDetail})`,
          conditionCompletenessRate: `${report.conditionCompletenessRate}% (${report.conditionCompletenessDetail})`,
          refusalAccuracyRate: `${report.refusalAccuracyRate}% (${report.refusalAccuracyDetail})`,
          clarificationAccuracyRate: `${report.clarificationAccuracyRate}% (${report.clarificationAccuracyDetail})`,
          overallPassRate: `${report.overallPassRate}%`,
          verifiedSubsetPassRate: `${report.verifiedSubsetPassRate}%`,
          avgResponseTimeMs: report.avgResponseTimeMs,
          p95ResponseTimeMs: report.p95ResponseTimeMs,
          failedCount: report.failedCases.length,
          failedIds: report.failedCases.map((f) => `${f.id}: ${f.failureReasons.join('; ')}`),
        },
        null,
        2
      )
    );

    expect(report.totalCases).toBe(54);
    expect(report.refusalAccuracyRate).toBe(100);
  });
});

#!/usr/bin/env node
/**
 * SafeSite Official MOJ Regulation Update Checker & Diff Generator (Day 4)
 *
 * Workflow (NEVER overwrites live knowledge base automatically!):
 * 1. Downloads official MOJ XML datasets (18289 laws / 18290 regulations) or reads local cache.
 * 2. Compares article-by-article against current `worker/data/imported-regulations.json`.
 * 3. Identifies ADDED / MODIFIED / REMOVED articles and affected safety_requirements.
 * 4. Writes a reviewable JSON diff report to `worker/data/latest-update-diff.json`.
 * 5. Optional `--submit` pushes candidate diff to `POST /api/admin/updates/check` as PENDING_REVIEW
 *    using ADMIN_API_TOKEN (admin must still manually inspect & click Activate in UI!).
 *
 * Usage:
 *   node worker/scripts/check-moj-updates.mjs [--from-cache] [--submit --api-url=https://... ]
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WORKER_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(WORKER_DIR, 'data');
const BASELINE_JSON = path.join(DATA_DIR, 'imported-regulations.json');
const DIFF_OUTPUT = path.join(DATA_DIR, 'latest-update-diff.json');
const IMPORTER_SCRIPT = path.join(__dirname, 'import-moj-regulations.mjs');

const args = process.argv.slice(2);
const fromCache = args.includes('--from-cache');
const shouldSubmit = args.includes('--submit');
const apiUrlArg = args.find((a) => a.startsWith('--api-url='));
const apiUrl = (apiUrlArg ? apiUrlArg.split('=')[1] : process.env.SAFESITE_WORKER_URL || 'http://127.0.0.1:8787').replace(/\/+$/, '');
const adminToken = process.env.ADMIN_API_TOKEN || '';

function readCurrentSnapshot() {
  if (!fs.existsSync(BASELINE_JSON)) {
    throw new Error(`找不到基準法規檔 ${BASELINE_JSON}，請先執行 import-moj-regulations.mjs`);
  }
  return JSON.parse(fs.readFileSync(BASELINE_JSON, 'utf-8'));
}

function diffRegulation(prevReg, nextReg) {
  const prevMap = new Map(prevReg.articles.map((a) => [a.id, a]));
  const nextMap = new Map(nextReg.articles.map((a) => [a.id, a]));

  const added = [];
  const modified = [];
  const removed = [];

  for (const cand of nextReg.articles) {
    const old = prevMap.get(cand.id);
    if (!old) {
      added.push({
        articleId: cand.id,
        articleNo: cand.article_no,
        chapter: cand.chapter,
        effectiveStatus: cand.effective_status,
      });
    } else if (
      old.full_text.trim() !== cand.full_text.trim() ||
      old.effective_status !== cand.effective_status
    ) {
      modified.push({
        articleId: cand.id,
        articleNo: cand.article_no,
        chapter: cand.chapter,
        oldEffectiveStatus: old.effective_status,
        newEffectiveStatus: cand.effective_status,
        oldSnippet: old.full_text.slice(0, 120),
        newSnippet: cand.full_text.slice(0, 120),
      });
    }
  }

  for (const old of prevReg.articles) {
    if (!nextMap.has(old.id)) {
      removed.push({
        articleId: old.id,
        articleNo: old.article_no,
        chapter: old.chapter,
      });
    }
  }

  return {
    pcode: nextReg.pcode,
    regulationName: nextReg.name,
    fromVersion: prevReg.version_label,
    toVersion: nextReg.version_label,
    fromModifiedDate: prevReg.modified_date,
    toModifiedDate: nextReg.modified_date,
    toEffectiveDate: nextReg.effective_date,
    toEffectiveStatus: nextReg.effective_status,
    hasChanges:
      added.length > 0 ||
      modified.length > 0 ||
      removed.length > 0 ||
      prevReg.version_label !== nextReg.version_label,
    addedCount: added.length,
    modifiedCount: modified.length,
    removedCount: removed.length,
    added,
    modified,
    removed,
  };
}

async function main() {
  const previous = readCurrentSnapshot();
  const prevByPcode = new Map(previous.map((r) => [r.pcode, r]));

  // Backup baseline before re-running official XML download into a temp check
  const backupCopy = fs.readFileSync(BASELINE_JSON, 'utf-8');
  try {
    execFileSync(
      process.execPath,
      [IMPORTER_SCRIPT, ...(fromCache ? ['--from-cache'] : [])],
      { stdio: 'inherit' }
    );
    const latest = readCurrentSnapshot();
    const checkedAt = new Date().toISOString();

    const reports = [];
    for (const nextReg of latest) {
      const prevReg = prevByPcode.get(nextReg.pcode);
      if (!prevReg) continue;
      const diff = diffRegulation(prevReg, nextReg);
      reports.push(diff);

      if (shouldSubmit && diff.hasChanges) {
        if (!adminToken) {
          throw new Error('使用 --submit 時必須設定環境變數 ADMIN_API_TOKEN');
        }
        const resp = await fetch(`${apiUrl}/api/admin/updates/check`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            pcode: nextReg.pcode,
            toVersion: nextReg.version_label,
            newModifiedDate: nextReg.modified_date,
            newEffectiveDate: nextReg.effective_date,
            newEffectiveStatus: nextReg.effective_status,
            sourceUrl: nextReg.official_url,
            checkedBy: 'MOJ_XML_CLI_CHECKER',
            articles: nextReg.articles.map((a) => ({
              id: a.id,
              articleNo: a.article_no,
              articleNoNormalized: a.article_no_normalized,
              chapter: a.chapter,
              fullText: a.full_text,
              paragraphs: a.paragraphs,
              topicTags: a.topic_tags,
              officialUrl: a.official_url,
              effectiveStatus: a.effective_status,
            })),
          }),
        });
        const body = await resp.json();
        console.log(`[MOJ Update Checker] Submitted PENDING_REVIEW diff for ${nextReg.pcode}:`, resp.status, body.ok);
      }
    }

    fs.writeFileSync(
      DIFF_OUTPUT,
      JSON.stringify({ checkedAt, fromCache, reports }, null, 2),
      'utf-8'
    );
    console.log(`[MOJ Update Checker] Diff report written to ${DIFF_OUTPUT}`);
    for (const r of reports) {
      console.log(
        `  - ${r.pcode} ${r.regulationName}: ${r.fromVersion} -> ${r.toVersion} | +${r.addedCount} ~${r.modifiedCount} -${r.removedCount} (hasChanges=${r.hasChanges})`
      );
    }
  } finally {
    // Restore baseline file so checking updates NEVER silently overwrites active repo data
    fs.writeFileSync(BASELINE_JSON, backupCopy, 'utf-8');
  }
}

main().catch((err) => {
  console.error('[MOJ Update Checker] Failed:', err.message);
  process.exit(1);
});

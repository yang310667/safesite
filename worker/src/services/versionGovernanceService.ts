import type {
  EffectiveStatus,
  RegulationArticleDiffItem,
  RegulationArticleRecord,
  RegulationUpdateDiffRecord,
  SafetyRequirementRecord,
} from '../types';
import type { RegulationDataStore } from '../repositories/regulationRepository';

export interface CandidateArticlePayload {
  id: string;
  articleNo: string;
  articleNoNormalized: string;
  chapter: string;
  fullText: string;
  paragraphs?: string[];
  topicTags?: string[];
  officialUrl?: string;
  effectiveStatus: EffectiveStatus;
}

export interface RegulationUpdateCandidateInput {
  pcode: string;
  toVersion: string;
  newModifiedDate: string | null;
  newEffectiveDate: string | null;
  newEffectiveStatus: EffectiveStatus;
  sourceUrl?: string;
  articles: CandidateArticlePayload[];
  checkedBy?: string;
}

/**
 * Pure deterministic diff engine: compares current active articles against a candidate official XML snapshot.
 * Identifies ADDED, MODIFIED, REMOVED articles AND every safety_requirement affected by those articles.
 */
export function computeArticleVersionDiff(
  currentArticles: RegulationArticleRecord[],
  candidateArticles: CandidateArticlePayload[],
  existingRequirements: SafetyRequirementRecord[]
): {
  items: RegulationArticleDiffItem[];
  addedCount: number;
  modifiedCount: number;
  removedCount: number;
  affectedRequirementIds: string[];
} {
  const currentMap = new Map(currentArticles.map((a) => [a.id, a]));
  const candidateMap = new Map(candidateArticles.map((a) => [a.id, a]));

  const items: RegulationArticleDiffItem[] = [];
  let addedCount = 0;
  let modifiedCount = 0;
  let removedCount = 0;

  for (const cand of candidateArticles) {
    const prev = currentMap.get(cand.id);
    if (!prev) {
      addedCount += 1;
      items.push({
        articleId: cand.id,
        articleNo: cand.articleNo,
        chapter: cand.chapter,
        changeType: 'ADDED',
        newTextSnippet: cand.fullText.slice(0, 140),
        effectiveStatus: cand.effectiveStatus,
      });
    } else if (
      prev.full_text.trim() !== cand.fullText.trim() ||
      prev.effective_status !== cand.effectiveStatus
    ) {
      modifiedCount += 1;
      items.push({
        articleId: cand.id,
        articleNo: cand.articleNo,
        chapter: cand.chapter,
        changeType: 'MODIFIED',
        oldTextSnippet: prev.full_text.slice(0, 140),
        newTextSnippet: cand.fullText.slice(0, 140),
        effectiveStatus: cand.effectiveStatus,
      });
    }
  }

  for (const prev of currentArticles) {
    if (!candidateMap.has(prev.id) && prev.effective_status !== 'ABOLISHED') {
      removedCount += 1;
      items.push({
        articleId: prev.id,
        articleNo: prev.article_no,
        chapter: prev.chapter,
        changeType: 'REMOVED',
        oldTextSnippet: prev.full_text.slice(0, 140),
        effectiveStatus: 'ABOLISHED',
      });
    }
  }

  const changedArticleIds = new Set(items.map((i) => i.articleId));
  const affectedRequirementIds = existingRequirements
    .filter((r) => changedArticleIds.has(r.article_id))
    .map((r) => r.id);

  return {
    items,
    addedCount,
    modifiedCount,
    removedCount,
    affectedRequirementIds,
  };
}

/**
 * Stages a candidate official update into `regulation_update_diffs` as PENDING_REVIEW.
 * NEVER auto-activates unverified changes!
 */
export async function stageRegulationUpdateDiff(
  store: RegulationDataStore,
  input: RegulationUpdateCandidateInput
): Promise<{
  diff: RegulationUpdateDiffRecord;
  hasChanges: boolean;
}> {
  if (
    !store.getAllArticlesForPcode ||
    !store.listRequirementsForAdmin ||
    !store.insertUpdateDiff
  ) {
    throw new Error('目前儲存層未啟用版本差異管理功能');
  }

  const regulations = await store.getRegulations();
  const reg = regulations.find((r) => r.pcode === input.pcode);
  if (!reg) {
    throw new Error(`找不到法規代碼 ${input.pcode}`);
  }

  const [currentArticles, allReqs] = await Promise.all([
    store.getAllArticlesForPcode(input.pcode),
    store.listRequirementsForAdmin({ pcode: input.pcode }),
  ]);

  const computed = computeArticleVersionDiff(currentArticles, input.articles, allReqs);
  const now = new Date().toISOString();
  const diffId = `DIFF-${input.pcode}-${Date.now()}`;

  const diff: RegulationUpdateDiffRecord = {
    id: diffId,
    pcode: reg.pcode,
    regulation_name: reg.name,
    from_version: reg.version_label,
    to_version: input.toVersion,
    new_modified_date: input.newModifiedDate,
    new_effective_date: input.newEffectiveDate,
    new_effective_status: input.newEffectiveStatus,
    source_url: input.sourceUrl || reg.official_url,
    added_count: computed.addedCount,
    modified_count: computed.modifiedCount,
    removed_count: computed.removedCount,
    diff_summary_json: JSON.stringify({ items: computed.items }),
    affected_requirement_ids_json: JSON.stringify(computed.affectedRequirementIds),
    candidate_articles_json: JSON.stringify(input.articles),
    status: 'PENDING_REVIEW',
    checked_at: now,
    checked_by: input.checkedBy || 'ADMIN_MANUAL',
    reviewed_by: null,
    reviewed_at: null,
    review_note:
      computed.items.length === 0
        ? '與現行版本條文逐字一致，無異動條文。'
        : `偵測到新增 ${computed.addedCount} 條、修正 ${computed.modifiedCount} 條、刪除 ${computed.removedCount} 條，影響 ${computed.affectedRequirementIds.length} 項結構化規範；須人工確認後始可啟用。`,
  };

  await store.insertUpdateDiff(diff);
  return {
    diff,
    hasChanges: computed.items.length > 0 || reg.version_label !== input.toVersion,
  };
}

/**
 * Admin-only activation of a reviewed diff:
 * 1. Saves full pre-activation snapshot into `regulation_versions` (enabling rollback!)
 * 2. Applies candidate articles & new version metadata to D1
 * 3. Marks all affected `safety_requirements` as `outdated` so they enter human re-review!
 * 4. Marks diff as `APPLIED`
 */
export async function activateUpdateDiff(
  store: RegulationDataStore,
  diffId: string,
  adminIdentity: string,
  reviewNote = ''
): Promise<{
  activatedVersionId: string;
  backupVersionId: string;
  outdatedRequirementsCount: number;
}> {
  if (
    !store.getUpdateDiffById ||
    !store.getAllArticlesForPcode ||
    !store.saveVersionSnapshot ||
    !store.replaceArticlesForPcode ||
    !store.setActiveVersion ||
    !store.markRequirementsOutdatedByArticleIds ||
    !store.updateDiffStatus
  ) {
    throw new Error('儲存層未支援版本啟用操作');
  }

  const diff = await store.getUpdateDiffById(diffId);
  if (!diff) throw new Error('找不到指定的版本差異紀錄');
  if (diff.status !== 'PENDING_REVIEW') {
    throw new Error(`此差異紀錄目前狀態為 ${diff.status}，無法重複啟用`);
  }

  const regulations = await store.getRegulations();
  const reg = regulations.find((r) => r.pcode === diff.pcode);
  if (!reg) throw new Error(`找不到法規 ${diff.pcode}`);

  const currentArticles = await store.getAllArticlesForPcode(diff.pcode);
  const now = new Date().toISOString();

  // 1. Save full rollback snapshot of current active version
  const backupVersionId = `VER-${diff.pcode}-BACKUP-${Date.now()}`;
  await store.saveVersionSnapshot({
    id: backupVersionId,
    regulation_id: reg.id,
    pcode: reg.pcode,
    regulation_name: reg.name,
    version_label: `${reg.version_label} (備份快照)`,
    modified_date: reg.modified_date,
    effective_date: reg.effective_date,
    effective_status: reg.effective_status,
    article_count: currentArticles.length,
    source_url: reg.official_url,
    articles_snapshot_json: JSON.stringify(currentArticles),
    is_active: 0,
    activated_at: reg.last_synced_at,
    activated_by: 'SYSTEM_BACKUP_BEFORE_UPDATE',
  });

  // 2. Apply candidate articles
  const candidateArticles = JSON.parse(
    diff.candidate_articles_json || '[]'
  ) as CandidateArticlePayload[];

  const mappedArticles = candidateArticles.map((c) => ({
    id: c.id,
    regulation_id: reg.id,
    pcode: reg.pcode,
    chapter: c.chapter,
    article_no: c.articleNo,
    article_no_normalized: c.articleNoNormalized,
    paragraphs_json: JSON.stringify(c.paragraphs ?? []),
    full_text: c.fullText,
    topic_tags: JSON.stringify(c.topicTags ?? []),
    official_url:
      c.officialUrl ||
      `https://law.moj.gov.tw/LawClass/LawSingle.aspx?pcode=${reg.pcode}&flno=${encodeURIComponent(c.articleNoNormalized)}`,
    effective_status: c.effectiveStatus,
  }));

  await store.replaceArticlesForPcode(
    reg.pcode,
    {
      versionLabel: diff.to_version,
      modifiedDate: diff.new_modified_date,
      effectiveDate: diff.new_effective_date,
      effectiveStatus: diff.new_effective_status,
      lastSyncedAt: now,
    },
    mappedArticles
  );

  // 3. Save newly activated version record
  const activatedVersionId = `VER-${diff.pcode}-${diff.to_version}-${Date.now()}`;
  await store.saveVersionSnapshot({
    id: activatedVersionId,
    regulation_id: reg.id,
    pcode: reg.pcode,
    regulation_name: reg.name,
    version_label: diff.to_version,
    modified_date: diff.new_modified_date,
    effective_date: diff.new_effective_date,
    effective_status: diff.new_effective_status,
    article_count: mappedArticles.length,
    source_url: diff.source_url,
    articles_snapshot_json: JSON.stringify(mappedArticles),
    is_active: 1,
    activated_at: now,
    activated_by: adminIdentity,
  });
  await store.setActiveVersion(reg.pcode, activatedVersionId, adminIdentity);

  // 4. Mark affected structured requirements as outdated so human must re-verify them!
  const diffSummary = JSON.parse(diff.diff_summary_json || '{}') as {
    items?: RegulationArticleDiffItem[];
  };
  const changedArticleIds = (diffSummary.items ?? []).map((i) => i.articleId);
  const outdatedRequirementsCount = await store.markRequirementsOutdatedByArticleIds(
    changedArticleIds,
    `法規已更新至版本 ${diff.to_version}，原條文內容或狀態有異動，請管理員重新核對。`
  );

  await store.updateDiffStatus(
    diffId,
    'APPLIED',
    adminIdentity,
    reviewNote || `已啟用版本 ${diff.to_version}，共 ${outdatedRequirementsCount} 項受影響規範標記為 outdated 待複核。`
  );

  return {
    activatedVersionId,
    backupVersionId,
    outdatedRequirementsCount,
  };
}

/**
 * Admin-only rollback to a previously saved `regulation_versions` snapshot.
 */
export async function rollbackToVersionSnapshot(
  store: RegulationDataStore,
  versionId: string,
  adminIdentity: string
): Promise<{ pcode: string; restoredVersion: string; restoredArticleCount: number }> {
  if (
    !store.getVersionById ||
    !store.replaceArticlesForPcode ||
    !store.setActiveVersion
  ) {
    throw new Error('儲存層未支援版本回復操作');
  }

  const version = await store.getVersionById(versionId);
  if (!version) throw new Error('找不到指定的歷史版本快照');

  const snapshotArticles = JSON.parse(
    version.articles_snapshot_json || '[]'
  ) as RegulationArticleRecord[];
  if (snapshotArticles.length === 0) {
    throw new Error('此版本紀錄僅為初始中繼資料，未包含可回復之完整條文快照');
  }

  const now = new Date().toISOString();
  await store.replaceArticlesForPcode(
    version.pcode,
    {
      versionLabel: version.version_label,
      modifiedDate: version.modified_date,
      effectiveDate: version.effective_date,
      effectiveStatus: version.effective_status,
      lastSyncedAt: now,
    },
    snapshotArticles.map((a) => ({
      id: a.id,
      regulation_id: version.regulation_id,
      pcode: version.pcode,
      chapter: a.chapter,
      article_no: a.article_no,
      article_no_normalized: a.article_no_normalized,
      paragraphs_json: a.paragraphs_json || '[]',
      full_text: a.full_text,
      topic_tags: a.topic_tags || '[]',
      official_url: a.official_url,
      effective_status: a.effective_status,
    }))
  );

  await store.setActiveVersion(version.pcode, version.id, adminIdentity);
  return {
    pcode: version.pcode,
    restoredVersion: version.version_label,
    restoredArticleCount: snapshotArticles.length,
  };
}

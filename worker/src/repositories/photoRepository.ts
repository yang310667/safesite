import type { D1DatabaseLike } from '../types';

export const VALID_PHOTO_CATEGORIES = new Set([
  '日常巡檢',
  '工安缺失',
  '改善前',
  '改善後',
  '高風險作業',
  '其他',
]);

export interface PhotoRecordRow {
  id: string;
  photo_code: string;
  project_id: string;
  region_id?: string;
  zone_id: string;
  zone_name: string;
  contractor_id: string | null;
  contractor_name: string;
  title: string;
  category: string;
  description: string;
  work_type: string;
  related_case_id: string | null;
  created_by: string;
  captured_at: string;
  captured_time_source: string;
  created_at: string;
  updated_at: string;
  is_demo: number;
  visibility: 'public_demo' | 'private_test';
}

export interface PhotoAssetRow {
  id: string;
  record_id: string;
  asset_role: 'original' | 'annotated';
  parent_asset_id: string | null;
  object_key: string;
  mime_type: string;
  file_size: number;
  width: number | null;
  height: number | null;
  content_hash: string;
  uploaded_at: string;
  upload_status: 'PENDING' | 'UPLOADED' | 'FAILED' | 'ORPHAN_CLEANED';
}

export interface PhotoComparisonRow {
  id: string;
  before_record_id: string;
  after_record_id: string;
  related_case_id: string | null;
  description: string;
  created_by: string;
  created_at: string;
  is_demo: number;
  visibility: 'public_demo' | 'private_test';
  region_id?: string;
}

export interface ListPhotosQuery {
  page: number;
  pageSize: number;
  regionId?: string;
  dateFrom?: string;
  dateTo?: string;
  zoneId?: string;
  contractorId?: string;
  category?: string;
  q?: string;
  relatedCaseId?: string;
  includePrivate: boolean;
  callerUserId?: string;
  isAdmin: boolean;
}

export class D1PhotoRepository {
  constructor(private readonly db: D1DatabaseLike) {}

  async listRecords(params: ListPhotosQuery): Promise<{
    total: number;
    page: number;
    pageSize: number;
    records: Array<PhotoRecordRow & { assets: PhotoAssetRow[] }>;
  }> {
    const where: string[] = [];
    const binds: unknown[] = [];

    if (!params.includePrivate) {
      where.push(`is_demo = 1 AND visibility = 'public_demo'`);
    } else if (!params.isAdmin && params.callerUserId) {
      where.push(`(visibility = 'public_demo' OR created_by = ?)`);
      binds.push(params.callerUserId);
    }

    if (params.regionId) {
      where.push(`COALESCE(region_id, 'NORTH') = ?`);
      binds.push(params.regionId);
    }

    if (params.dateFrom) {
      where.push(`substr(captured_at, 1, 10) >= ?`);
      binds.push(params.dateFrom.slice(0, 10));
    }
    if (params.dateTo) {
      where.push(`substr(captured_at, 1, 10) <= ?`);
      binds.push(params.dateTo.slice(0, 10));
    }
    if (params.zoneId) {
      where.push(`(zone_id = ? OR zone_name = ?)`);
      binds.push(params.zoneId, params.zoneId);
    }
    if (params.contractorId) {
      where.push(`(contractor_id = ? OR contractor_name = ?)`);
      binds.push(params.contractorId, params.contractorId);
    }
    if (params.category) {
      where.push(`category = ?`);
      binds.push(params.category);
    }
    if (params.relatedCaseId) {
      where.push(`related_case_id = ?`);
      binds.push(params.relatedCaseId);
    }
    if (params.q) {
      const like = `%${params.q.trim()}%`;
      where.push(
        `(title LIKE ? OR description LIKE ? OR photo_code LIKE ? OR work_type LIKE ? OR related_case_id LIKE ? OR contractor_name LIKE ?)`
      );
      binds.push(like, like, like, like, like, like);
    }

    const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const countRow = await this.db
      .prepare(`SELECT COUNT(*) AS cnt FROM photo_records ${whereClause}`)
      .bind(...binds)
      .first<{ cnt: number }>();
    const total = Number(countRow?.cnt ?? 0);

    const offset = (params.page - 1) * params.pageSize;
    const rowsRes = await this.db
      .prepare(
        `SELECT * FROM photo_records ${whereClause} ORDER BY captured_at DESC, created_at DESC LIMIT ? OFFSET ?`
      )
      .bind(...binds, params.pageSize, offset)
      .all<PhotoRecordRow>();

    const rows = rowsRes.results ?? [];
    const assetsByRecord = await this.getAssetsForRecordIds(rows.map((r) => r.id));

    return {
      total,
      page: params.page,
      pageSize: params.pageSize,
      records: rows.map((r) => ({
        ...r,
        assets: assetsByRecord.get(r.id) ?? [],
      })),
    };
  }

  async getRecordById(id: string): Promise<(PhotoRecordRow & { assets: PhotoAssetRow[] }) | null> {
    const row = await this.db
      .prepare(`SELECT * FROM photo_records WHERE id = ?`)
      .bind(id)
      .first<PhotoRecordRow>();
    if (!row) return null;
    const assetsRes = await this.db
      .prepare(
        `SELECT * FROM photo_assets WHERE record_id = ? AND upload_status = 'UPLOADED' ORDER BY uploaded_at ASC`
      )
      .bind(id)
      .all<PhotoAssetRow>();
    return { ...row, assets: assetsRes.results ?? [] };
  }

  async getAssetsForRecordIds(recordIds: string[]): Promise<Map<string, PhotoAssetRow[]>> {
    const map = new Map<string, PhotoAssetRow[]>();
    if (recordIds.length === 0) return map;
    const placeholders = recordIds.map(() => '?').join(', ');
    const res = await this.db
      .prepare(
        `SELECT * FROM photo_assets WHERE record_id IN (${placeholders}) AND upload_status = 'UPLOADED' ORDER BY uploaded_at ASC`
      )
      .bind(...recordIds)
      .all<PhotoAssetRow>();
    for (const a of res.results ?? []) {
      const list = map.get(a.record_id) ?? [];
      list.push(a);
      map.set(a.record_id, list);
    }
    return map;
  }

  async createRecord(input: {
    id: string;
    photoCode: string;
    projectId: string;
    regionId?: string;
    zoneId: string;
    zoneName: string;
    contractorId: string | null;
    contractorName: string;
    title: string;
    category: string;
    description: string;
    workType: string;
    relatedCaseId: string | null;
    createdBy: string;
    capturedAt: string;
    capturedTimeSource: string;
    isDemo: boolean;
    visibility: 'public_demo' | 'private_test';
  }): Promise<PhotoRecordRow> {
    const now = new Date().toISOString();
    const regionId = input.regionId || 'NORTH';
    await this.db
      .prepare(
        `INSERT INTO photo_records (
          id, photo_code, project_id, zone_id, zone_name, contractor_id, contractor_name,
          title, category, description, work_type, related_case_id, created_by,
          captured_at, captured_time_source, created_at, updated_at, is_demo, visibility, region_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        input.id,
        input.photoCode,
        input.projectId,
        input.zoneId,
        input.zoneName,
        input.contractorId,
        input.contractorName,
        input.title,
        input.category,
        input.description,
        input.workType,
        input.relatedCaseId,
        input.createdBy,
        input.capturedAt,
        input.capturedTimeSource,
        now,
        now,
        input.isDemo ? 1 : 0,
        input.visibility,
        regionId
      )
      .run();

    const created = await this.db
      .prepare(`SELECT * FROM photo_records WHERE id = ?`)
      .bind(input.id)
      .first<PhotoRecordRow>();
    if (!created) {
      throw new Error('建立照片紀錄失敗');
    }
    return created;
  }

  async updateRecord(
    id: string,
    patch: Partial<{
      title: string;
      zoneId: string;
      zoneName: string;
      contractorId: string | null;
      contractorName: string;
      category: string;
      description: string;
      workType: string;
      relatedCaseId: string | null;
      capturedAt: string;
    }>
  ): Promise<PhotoRecordRow | null> {
    const sets: string[] = [];
    const binds: unknown[] = [];

    if (patch.title !== undefined) {
      sets.push('title = ?');
      binds.push(patch.title);
    }
    if (patch.zoneId !== undefined) {
      sets.push('zone_id = ?');
      binds.push(patch.zoneId);
    }
    if (patch.zoneName !== undefined) {
      sets.push('zone_name = ?');
      binds.push(patch.zoneName);
    }
    if (patch.contractorId !== undefined) {
      sets.push('contractor_id = ?');
      binds.push(patch.contractorId);
    }
    if (patch.contractorName !== undefined) {
      sets.push('contractor_name = ?');
      binds.push(patch.contractorName);
    }
    if (patch.category !== undefined) {
      sets.push('category = ?');
      binds.push(patch.category);
    }
    if (patch.description !== undefined) {
      sets.push('description = ?');
      binds.push(patch.description);
    }
    if (patch.workType !== undefined) {
      sets.push('work_type = ?');
      binds.push(patch.workType);
    }
    if (patch.relatedCaseId !== undefined) {
      sets.push('related_case_id = ?');
      binds.push(patch.relatedCaseId);
    }
    if (patch.capturedAt !== undefined) {
      sets.push('captured_at = ?');
      binds.push(patch.capturedAt);
    }

    if (sets.length === 0) {
      return this.db
        .prepare(`SELECT * FROM photo_records WHERE id = ?`)
        .bind(id)
        .first<PhotoRecordRow>();
    }

    sets.push('updated_at = ?');
    binds.push(new Date().toISOString(), id);

    await this.db
      .prepare(`UPDATE photo_records SET ${sets.join(', ')} WHERE id = ?`)
      .bind(...binds)
      .run();

    return this.db
      .prepare(`SELECT * FROM photo_records WHERE id = ?`)
      .bind(id)
      .first<PhotoRecordRow>();
  }

  async deleteRecord(id: string): Promise<PhotoAssetRow[]> {
    const assetsRes = await this.db
      .prepare(`SELECT * FROM photo_assets WHERE record_id = ?`)
      .bind(id)
      .all<PhotoAssetRow>();
    const assets = assetsRes.results ?? [];

    await this.db
      .prepare(`DELETE FROM photo_comparisons WHERE before_record_id = ? OR after_record_id = ?`)
      .bind(id, id)
      .run();
    await this.db.prepare(`DELETE FROM photo_assets WHERE record_id = ?`).bind(id).run();
    await this.db.prepare(`DELETE FROM photo_records WHERE id = ?`).bind(id).run();

    return assets;
  }

  async findDuplicateAsset(
    recordId: string,
    contentHash: string,
    assetRole: 'original' | 'annotated'
  ): Promise<PhotoAssetRow | null> {
    return this.db
      .prepare(
        `SELECT * FROM photo_assets WHERE record_id = ? AND content_hash = ? AND asset_role = ? AND upload_status = 'UPLOADED' LIMIT 1`
      )
      .bind(recordId, contentHash, assetRole)
      .first<PhotoAssetRow>();
  }

  async insertAsset(asset: {
    id: string;
    recordId: string;
    assetRole: 'original' | 'annotated';
    parentAssetId: string | null;
    objectKey: string;
    mimeType: string;
    fileSize: number;
    width: number | null;
    height: number | null;
    contentHash: string;
  }): Promise<PhotoAssetRow> {
    const uploadedAt = new Date().toISOString();
    await this.db
      .prepare(
        `INSERT INTO photo_assets (
          id, record_id, asset_role, parent_asset_id, object_key, mime_type,
          file_size, width, height, content_hash, uploaded_at, upload_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'UPLOADED')`
      )
      .bind(
        asset.id,
        asset.recordId,
        asset.assetRole,
        asset.parentAssetId,
        asset.objectKey,
        asset.mimeType,
        asset.fileSize,
        asset.width,
        asset.height,
        asset.contentHash,
        uploadedAt
      )
      .run();

    const created = await this.db
      .prepare(`SELECT * FROM photo_assets WHERE id = ?`)
      .bind(asset.id)
      .first<PhotoAssetRow>();
    if (!created) {
      throw new Error('寫入照片資產資料失敗');
    }
    return created;
  }

  async getAssetById(recordId: string, assetId: string): Promise<PhotoAssetRow | null> {
    return this.db
      .prepare(`SELECT * FROM photo_assets WHERE record_id = ? AND id = ? LIMIT 1`)
      .bind(recordId, assetId)
      .first<PhotoAssetRow>();
  }

  async listAllReferencedObjectKeys(): Promise<Set<string>> {
    const res = await this.db
      .prepare(`SELECT object_key FROM photo_assets WHERE upload_status = 'UPLOADED'`)
      .all<{ object_key: string }>();
    return new Set((res.results ?? []).map((r) => r.object_key));
  }

  async listComparisons(params: {
    includePrivate: boolean;
    callerUserId?: string;
    isAdmin: boolean;
    relatedCaseId?: string;
    regionId?: string;
  }): Promise<PhotoComparisonRow[]> {
    const where: string[] = [];
    const binds: unknown[] = [];

    if (!params.includePrivate) {
      where.push(`is_demo = 1 AND visibility = 'public_demo'`);
    } else if (!params.isAdmin && params.callerUserId) {
      where.push(`(visibility = 'public_demo' OR created_by = ?)`);
      binds.push(params.callerUserId);
    }

    if (params.regionId) {
      where.push(`COALESCE(region_id, 'NORTH') = ?`);
      binds.push(params.regionId);
    }

    if (params.relatedCaseId) {
      where.push(`related_case_id = ?`);
      binds.push(params.relatedCaseId);
    }

    const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const res = await this.db
      .prepare(`SELECT * FROM photo_comparisons ${whereClause} ORDER BY created_at DESC`)
      .bind(...binds)
      .all<PhotoComparisonRow>();
    return res.results ?? [];
  }

  async createComparison(input: {
    id: string;
    beforeRecordId: string;
    afterRecordId: string;
    relatedCaseId: string | null;
    description: string;
    createdBy: string;
    isDemo: boolean;
    visibility: 'public_demo' | 'private_test';
    regionId?: string;
  }): Promise<PhotoComparisonRow> {
    const now = new Date().toISOString();
    const regionId = input.regionId || 'NORTH';
    await this.db
      .prepare(
        `INSERT INTO photo_comparisons (
          id, before_record_id, after_record_id, related_case_id, description,
          created_by, created_at, is_demo, visibility, region_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        input.id,
        input.beforeRecordId,
        input.afterRecordId,
        input.relatedCaseId,
        input.description,
        input.createdBy,
        now,
        input.isDemo ? 1 : 0,
        input.visibility,
        regionId
      )
      .run();

    const created = await this.db
      .prepare(`SELECT * FROM photo_comparisons WHERE id = ?`)
      .bind(input.id)
      .first<PhotoComparisonRow>();
    if (!created) {
      throw new Error('建立改善前後比較組失敗');
    }
    return created;
  }
}

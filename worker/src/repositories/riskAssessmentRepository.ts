import type { D1DatabaseLike } from '../types';

export interface RiskMatrixConfigRow {
  id: string;
  version: string;
  name: string;
  description: string;
  is_default: number;
  is_demo_method: number;
  thresholds_json: string;
  likelihood_scale_json: string;
  severity_scale_json: string;
  created_at: string;
  created_by: string;
}

export interface RiskCaseRow {
  id: string;
  case_no: string;
  project_id: string;
  project_name: string;
  zone_id: string;
  zone_name: string;
  contractor_id: string;
  contractor_name: string;
  work_item: string;
  hazard_type: string;
  hazard_summary: string;
  assessor_name: string;
  assessed_date: string;
  due_date: string;
  case_status:
    | 'PENDING_ASSESSMENT'
    | 'PENDING_IMPROVEMENT'
    | 'IN_PROGRESS'
    | 'PENDING_REASSESSMENT'
    | 'COMPLETED';
  is_demo_data: number;
  region_id?: string;
  created_at: string;
  created_by: string;
  updated_at: string;
  updated_by: string;
}

export interface RiskHazardRow {
  id: string;
  case_id: string;
  step_no: number;
  work_step: string;
  hazard_type: string;
  hazard_description: string;
  potential_consequence: string;
}

export interface RiskControlRow {
  id: string;
  case_id: string;
  control_phase: 'EXISTING' | 'NEW_IMPROVEMENT';
  hierarchy_level: 'ELIMINATION' | 'SUBSTITUTION' | 'ENGINEERING' | 'ADMINISTRATIVE' | 'PPE';
  description: string;
  owner_name: string;
  implementation_status: 'PLANNED' | 'IN_PROGRESS' | 'IMPLEMENTED';
}

export interface RiskAssessmentRow {
  id: string;
  case_id: string;
  version_no: number;
  assessment_stage: 'INITIAL' | 'INTERIM' | 'REASSESSMENT';
  likelihood: number;
  severity: number;
  risk_score: number;
  risk_level: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  rationale: string;
  controls_summary: string;
  assessor_name: string;
  assessed_date: string;
  method_version: string;
  verification_status: 'VERIFIED' | 'UNVERIFIED' | 'PENDING_REVIEW';
  is_verified_post_improvement: number;
}

export class D1RiskAssessmentRepository {
  constructor(private readonly db: D1DatabaseLike) {}

  async getDefaultMatrixConfig(): Promise<RiskMatrixConfigRow | null> {
    const row = await this.db
      .prepare('SELECT * FROM risk_matrix_configs ORDER BY is_default DESC, created_at DESC LIMIT 1')
      .first<RiskMatrixConfigRow>();
    return row ?? null;
  }

  async listCases(params?: {
    regionId?: string;
    zoneId?: string;
    contractorId?: string;
    status?: string;
    q?: string;
  }): Promise<RiskCaseRow[]> {
    const conditions: string[] = [];
    const bindings: string[] = [];
    let idx = 1;
    if (params?.regionId && params.regionId !== 'ALL') {
      conditions.push(`region_id = ?${idx++}`);
      bindings.push(params.regionId);
    }
    if (params?.zoneId && params.zoneId !== 'ALL') {
      conditions.push(`zone_id = ?${idx++}`);
      bindings.push(params.zoneId);
    }
    if (params?.contractorId) {
      conditions.push(`contractor_id = ?${idx++}`);
      bindings.push(params.contractorId);
    }
    if (params?.status) {
      conditions.push(`case_status = ?${idx++}`);
      bindings.push(params.status);
    }
    if (params?.q) {
      conditions.push(
        `(case_no LIKE ?${idx} OR work_item LIKE ?${idx} OR hazard_type LIKE ?${idx} OR hazard_summary LIKE ?${idx} OR contractor_name LIKE ?${idx})`
      );
      bindings.push(`%${params.q}%`);
      idx += 1;
    }
    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const res = await this.db
      .prepare(`SELECT * FROM risk_cases ${where} ORDER BY case_no ASC`)
      .bind(...bindings)
      .all<RiskCaseRow>();
    return res.results ?? [];
  }

  async getCaseById(id: string): Promise<RiskCaseRow | null> {
    const row = await this.db
      .prepare('SELECT * FROM risk_cases WHERE id = ?1 OR case_no = ?1 LIMIT 1')
      .bind(id)
      .first<RiskCaseRow>();
    return row ?? null;
  }

  async listHazards(caseId?: string): Promise<RiskHazardRow[]> {
    if (caseId) {
      const res = await this.db
        .prepare('SELECT * FROM risk_hazards WHERE case_id = ?1 ORDER BY step_no ASC, id ASC')
        .bind(caseId)
        .all<RiskHazardRow>();
      return res.results ?? [];
    }
    const res = await this.db
      .prepare('SELECT * FROM risk_hazards ORDER BY case_id ASC, step_no ASC')
      .all<RiskHazardRow>();
    return res.results ?? [];
  }

  async listControls(caseId?: string): Promise<RiskControlRow[]> {
    if (caseId) {
      const res = await this.db
        .prepare('SELECT * FROM risk_controls WHERE case_id = ?1 ORDER BY control_phase ASC, id ASC')
        .bind(caseId)
        .all<RiskControlRow>();
      return res.results ?? [];
    }
    const res = await this.db
      .prepare('SELECT * FROM risk_controls ORDER BY case_id ASC, id ASC')
      .all<RiskControlRow>();
    return res.results ?? [];
  }

  async listAssessments(caseId?: string): Promise<RiskAssessmentRow[]> {
    if (caseId) {
      const res = await this.db
        .prepare('SELECT * FROM risk_assessments WHERE case_id = ?1 ORDER BY version_no ASC')
        .bind(caseId)
        .all<RiskAssessmentRow>();
      return res.results ?? [];
    }
    const res = await this.db
      .prepare('SELECT * FROM risk_assessments ORDER BY assessed_date ASC, case_id ASC, version_no ASC')
      .all<RiskAssessmentRow>();
    return res.results ?? [];
  }
}

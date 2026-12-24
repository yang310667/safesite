# SafeSite 資料模型設計文件 (DATA_MODEL)

## 1. 共用稽核基礎欄位 (`BaseEntity`)
所有核心業務資料皆繼承或包含以下欄位：
- `id: string` — 唯一識別碼
- `createdAt: string` — ISO 8601 建立時間
- `createdBy: string` — 建立者名稱或 ID
- `updatedAt: string` — ISO 8601 最後更新時間
- `updatedBy: string` — 更新者名稱或 ID
- `status: string` — 業務狀態

## 2. 實體清單與關聯設計（共 24 個核心模型）

| # | 模型名稱 | 說明 | 主要關聯外鍵 |
| :- | :--- | :--- | :--- |
| 1 | `ConstructionSite` | 工地專案主檔 | — |
| 2 | `WorkZone` | 施工工區 | `siteId -> ConstructionSite.id` |
| 3 | `Contractor` | 承攬商／再承攬商 | `siteId`, `parentContractorId -> Contractor.id`, `zoneIds[]` |
| 4 | `Worker` | 施工人員 | `contractorId -> Contractor.id`, `zoneId -> WorkZone.id` |
| 5 | `WorkerCertificate` | 特殊作業證照資格 | `workerId -> Worker.id`, `ruleId -> QualificationRule.id` |
| 6 | `TrainingRecord` | 教育訓練紀錄 | `workerId -> Worker.id`, `ruleId -> QualificationRule.id` |
| 7 | `HazardNotification` | 危害告知紀錄 | `contractorId`, `zoneId` |
| 8 | `ToolboxMeeting` | 每日工具箱會議 (TBM) | `contractorId`, `zoneId`, `attendeeWorkerIds[]` |
| 9 | `CoordinationMeeting` | 協議組織會議紀錄 | `siteId`, `participatingContractorIds[]` |
| 10 | `WorkPermit` | 高風險作業許可 (PTW) | `siteId`, `zoneId`, `contractorId`, `supervisorId`, `workerIds[]` |
| 11 | `PermitChecklist` | 作業前檢查表項目 | 內嵌於 `WorkPermit.checklists[]` |
| 12 | `PermitApproval` | 許可審核與歷程紀錄 | 內嵌於 `WorkPermit.approvals[]` |
| 13 | `SafetyInspection` | 安全巡檢紀錄 | `siteId`, `zoneId`, `contractorId?` |
| 14 | `SafetyDefect` | 安全缺失改善案件 | `siteId`, `zoneId`, `contractorId`, `inspectionId?`, `alertId?` |
| 15 | `DefectImprovement` | 缺失改善／複查歷程紀錄 | 內嵌於 `SafetyDefect.improvements[]` |
| 16 | `SafetyAlert` | AI 影像／安全告警（模擬） | `siteId`, `zoneId`, `linkedDefectId?` |
| 17 | `SensorDevice` | IoT 環境感測器（模擬） | `siteId`, `zoneId` |
| 18 | `SensorReading` | 感測器時序讀數（模擬） | `sensorId -> SensorDevice.id` |
| 19 | `SafetyIncident` | 緊急事件／虛驚通報 | `siteId`, `zoneId`, `contractorId?` |
| 20 | `EmergencyRollCall` | 緊急撤離點名紀錄 | `incidentId`, `workerId` |
| 21 | `RiskAssessment` | AI 規則引擎風險評估 | `siteId`, `zoneId`, `linkedPermitId?` |
| 22 | `AuditLog` | 系統操作稽核軌跡 | `entityType`, `entityId`, `actorRole` |
| 23 | `User` | 系統模擬使用者帳號 | `role`, `contractorId?` |
| 24 | `Role` | 系統角色列舉 (`ADMIN`, `EHS_OFFICER`, `CONTRACTOR`, `MANAGER`) | — |

## 3. 關鍵狀態機定義

### 3.1 高風險作業許可 (`PermitStatus`)
- 主流程：`DRAFT` → `PENDING_APPROVAL` → `APPROVED` → `IN_PROGRESS` → `PENDING_COMPLETION` → `CLOSED`
- 分支狀態：
  - `PENDING_APPROVAL` → `RETURNED`（退回補件，可修改後重新送審） / `REJECTED`（駁回終止）
  - `IN_PROGRESS` → `SUSPENDED`（暫停作業，可恢復 `IN_PROGRESS` 或 `CANCELLED`）
  - `DRAFT` / `PENDING_APPROVAL` / `APPROVED` / `RETURNED` / `SUSPENDED` → `CANCELLED`
  - `OVERDUE`（當已核准或施工中超過作業結束時間時標示，不得再繼續核准或忽略）

### 3.2 缺失改善 (`DefectStatus`)
- 主流程：`REPORTED`（新通報）→ `ASSIGNED`（已指派）→ `IN_PROGRESS`（改善中）→ `PENDING_REVIEW`（待複查）→ `CLOSED`（已結案）
- 複查退回：`PENDING_REVIEW` → `IN_PROGRESS`
- 獨立逾期判斷：`isDefectOverdue(defect)` = `status !== 'CLOSED'` 且 `dueDate < now`，作為獨立警示徽章顯示，不覆蓋 `status`。

---

## 4. Day 2 擴充資料模型（Schema Version 2）

透過 `storageRepository.ts` 之 `migrateV1ToV2()` 無損遷移，保留所有 v1 資料並擴充以下 23 個模型：

| 類別 | 新增／擴充模型 | 核心用途與關聯 |
| :--- | :--- | :--- |
| 教育訓練與認證 | `TrainingCourse`, `TrainingEnrollment`, `TrainingAttendance`, `TrainingAssessment`, `SkillCertification` | 獨立管理課程、報名審查、出席、測驗成績與數位技能認證，保留 `passingScoreSnapshot` 與 `ruleVersion` |
| 作業角色資格引擎 | `WorkType`, `WorkRole`, `QualificationRule`, `QualificationEvaluation` | 支援 10 大作業類型 × 角色資格規則，輸出 8 種細分狀態供資格矩陣與 PTW 強制驗證 |
| 三級安全管理 | `SafetyManagementTier`, `StaffingRatioRule`, `SafetyStaffAssignment` | 獨立登錄三級在班管理人員（`personId` 去重）與可設定監工比規則 |
| 工作證與進場 | `AccessCard`, `AccessCardApplication`, `AccessRule`, `AccessEvaluation` | 獨立判定人員工作證進場資格，與高風險作業資格分離 |
| 每日與夜間施工 | `DailyWorkPlan`, `NightWorkApplication`, `ExitConfirmation` | 支援每日施工整合與夜間施工個別離場確認（串接 Action Center） |
| PIP 資訊保護 | `InformationProtectionRule`, `AttachmentAuthorization`, `ViolationRecord` | 工區資訊管制等級、附件來源授權與人工審核違規調查紀錄 |
| 戰情決策待辦 | `ActionItem` | Action Center 統一異常待辦結構（具 `dedupKey` 防重複機制） |

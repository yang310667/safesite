# SafeSite 安全管理業務規則說明書 (SAFETY_MANAGEMENT_RULES)

> **聲明**：本文件所列比例、合格分數、作業角色與有效期限均為 **SafeSite Demo 預設可設定規則**，僅用於驗證企業級規則引擎架構，不代表任何真實企業內部規定或通用法定標準。正式導入前須依企業核定版本調整並納入規則版本控管。

---

## 1. 作業資格判定引擎 (`QualificationEngine`)

### 1.1 十項高風險作業與作業角色 (`WorkType` × `WorkRole`)
系統將高風險作業細分為 10 種作業類型，並於同一作業下區分不同角色責任：
- **吊掛作業 (`LIFTING`)**：操作手、吊掛手、交管人員
- **動火作業 (`HOT_WORK`)**：電銲工、監火人員、其他相關作業人員
- **電力作業 (`ELECTRICAL`)**：電氣技術人員、活線監護人員
- **局限空間作業 (`CONFINED_SPACE`)**：作業主管、現場施工人員、其他依作業需求配置之人員
- **堆高機作業 (`FORKLIFT`)**：堆高機操作手、動線引導人員
- **開挖作業 (`EXCAVATION`)**：開挖作業主管、開挖施工人員
- **高架作業 (`WORK_AT_HEIGHT`)**：高架施工人員、施工架組配主管
- **高空工作車作業 (`AERIAL_WORK_PLATFORM`)**：高空車操作員
- **化學品相關作業 (`CHEMICAL_HANDLING`)**：化學品作業人員
- **鋼瓶更換作業 (`GAS_CYLINDER_CHANGE`)**：鋼瓶更換技師

### 1.2 判定輸入與輸出
- **輸入**：`Worker`, `WorkType`, `WorkRole`, `QualificationRule`, `WorkerCertificate[]`, `TrainingRecord[]`, `TrainingCourse[]`, `TrainingEnrollment[]`, `TrainingAssessment[]`, `SkillCertification[]`, `EvaluationTime`
- **輸出 (`QualificationEvaluation`)**：`eligible`, `status`（8 種細分狀態）, `missingRequirements[]`, `warnings[]`, `matchedRules[]`, `evaluatedAt`, `ruleVersion`
- **8 種資格狀態**：`ELIGIBLE`（符合資格）、`MISSING_CERTIFICATE`（缺少必要證照）、`TRAINING_INCOMPLETE`（尚未完成教育訓練）、`EXAM_FAILED`（測驗未通過）、`MISSING_CERTIFICATION`（缺少技能認證）、`EXPIRED`（資格失效）、`PENDING_MANUAL_REVIEW`（待人工確認）、`NOT_ACQUIRED`（未取得該項資格）。

### 1.3 與高風險作業許可 (PTW) 強制連動
- 承攬商申請 PTW 時，必須針對指派人員指定作業角色（`workerAssignments`）。
- 任一指派人員經 `QualificationEngine` 判定為不符合時，系統明確列出缺漏項目並**阻止指派與核准**。
- 送審與核准時會將當時的 `QualificationEvaluation` 與 `ruleVersionSnapshot` 寫入許可證歷程快照，避免後續規則改版改寫歷史審核結果。

---

## 2. 進場資格與作業資格分離原則 (`AccessEligibilityEngine`)
- **工作證進場資格**與**特定高風險作業資格**完全獨立判定。
- 具備有效「一般工作證」僅代表可依規則進入授權工區，**絕不代表具備動火、吊掛、電力等高風險作業資格**。
- 工具箱會議 (TBM) 簽到僅採計「當日」紀錄，不得將昨日紀錄沿用為今日已完成。

---

## 3. 教育訓練與數位技能認證流程
1. **流程狀態機**：`待資格審查 (PENDING_ELIGIBILITY)` → `待上課 (PENDING_CLASS)` → `訓練中 (IN_TRAINING)` → `待測驗 (PENDING_EXAM)` → `測驗未通過 (EXAM_FAILED)` / `已合格 (PASSED)` → `已取得認證 (CERTIFIED)`（另支援 `SUSPENDED`、`EXPIRED`）。
2. **測驗合格判定**：依各課程可設定之 `passingScore`（含課堂與實作）自動判定。未達門檻時標記 `EXAM_FAILED` 且**禁止核發數位技能認證**。
3. **人工核發認證**：測驗合格後須由第二級安全管理人員或系統管理員人工確認核發 `SkillCertification`。效期依課程規則可設定為「固定天數」或「無固定到期日」。
4. **數位標章規範**：系統提供通用數位認證標章示意，不仿製任何真實企業識別證、貼紙或帽貼。

---

## 4. 三級安全管理與監工比試算 (`ThreeTierSafetyService`)
- **第一級（主承攬商監工及工安人員）**：施工前危害告知、自主檢查、教育訓練、現場督導與缺失改善。
- **第二級（安全管理委員會及安全管理中心）**：全區監督查核、PTW 審查、獨立巡檢、認證確認與改善複查。
- **第三級（業主及外部專家）**：安全衛生環境督導、專案稽核、現場觀察與重大異常追蹤（唯讀督導視角）。
- **Demo 簡化試算公式**：
  - `requiredStaff = workerCount === 0 ? 0 : Math.ceil(workerCount / workersPerManager)`
  - `staffShortage = Math.max(0, requiredStaff - actualStaff)`
- **防重複計算原則**：
  - 依管理人員唯一 `personId` 去重，同一管理人員不得重複計數。
  - 僅計入明確配置且處於值勤狀態（`isOnDuty === true`）之管理人員，**不得將所有持有工安證照的一般施工人員自動視為當班管理人員**。

---

## 5. 今日優先處理事項 (`ActionCenterService`) 去重規則
Action Center 整合 8 類異常來源（管理人力不足、PTW 待審核、重大缺失未改善、缺失改善逾期、人員資格異常、工作證逾期、教育訓練未完成／未通過、夜間施工離場待確認），每筆異常皆透過唯一 `dedupKey` 去重；若同一缺失同時符合「重大」與「逾期」，僅產生一筆最高優先等級待辦，避免戰情中心資訊噪音。

# SafeSite 開發進度追蹤 (PROGRESS)

最後更新：2026-12-24

## 整體階段進度
- [x] **專案文件建立** (`AGENTS.md`, `docs/ARCHITECTURE.md`, `docs/REQUIREMENTS.md`, `docs/DATA_MODEL.md`, `docs/DEVELOPMENT_PLAN.md`, `docs/SAFETY_MANAGEMENT_RULES.md`, `docs/PROGRESS.md`)
- [x] **Phase 1A：核心管理平台**（已完成並部署至 GitHub Pages）
- [x] **Day 2 P0：半導體建廠安全管理核心優化**（已完成並通過全套自動化驗證）
- [ ] **Day 2 P1：進場工作證、每日施工管理、TBM 連動與 PIP 基本管控**（待 P0 驗收確認後啟動）
- [ ] **Day 2 P2：進階夜間施工／違規流程、智慧監控／AI 評估與雲端後端**（依規劃暫緩）

## Day 2 P0 完成清單
- [x] 現況盤點與 Schema v1 → v2 無損 LocalStorage 遷移機制（`storageRepository.ts`）
- [x] Sidebar 依管理流程分組重整（管理總覽／事前預防／事中監督／事後改善／系統管理 + 收合 P1/P2 次選單）
- [x] Dashboard Progressive Disclosure 改版：4 張可點擊 Drill-down KPI、去重 Action Center、三級安全管理概況、承攬商安全概況；6 張 ECharts 圖表移至 `/reports`
- [x] 獨立「教育訓練與技能認證」模組（課程管理、報名審查、課堂／實作出席、測驗成績判定、人工核發數位技能認證與通用示範標章、課程／人員雙視角）
- [x] 10 大高風險作業 × 作業角色資格矩陣與獨立 `QualificationEngine`
- [x] 高風險作業許可 (PTW) 支援 10 類作業與指派角色資格即時檢核及版本快照
- [x] 獨立 `AccessEligibilityEngine`，明確分離人員「進場工作證資格」與「高風險作業資格」
- [x] 三級安全管理模組、可設定監工比規則 (`StaffingRatioRule`)、防重複計數管理人員配置 (`SafetyStaffAssignment`) 與三級 Demo 角色視角
- [x] Day 2 Scenario A ~ F ＋ Phase 1A 回歸測試全數通過（TypeScript / ESLint / Vitest / Build）

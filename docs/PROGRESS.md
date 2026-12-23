# SafeSite 開發進度追蹤 (PROGRESS)

最後更新：2026-12-23

## 整體階段進度
- [x] **專案文件建立** (`AGENTS.md`, `docs/ARCHITECTURE.md`, `docs/REQUIREMENTS.md`, `docs/DATA_MODEL.md`, `docs/DEVELOPMENT_PLAN.md`, `docs/PROGRESS.md`)
- [x] **Phase 1A：核心管理平台**（已完成並通過自動化測試與 Build 驗證）
- [ ] **Phase 1B：工安管理擴充**（規劃中：危害告知／TBM／協議組織會議、緊急應變與事件通報、統計報表）
- [ ] **Phase 1C：智慧工安展示**（規劃中：智慧監控中心模擬、AI 風險評估助手與 5×5 風險矩陣）
- [ ] **Phase 1D：測試與部署強化**（規劃中：E2E 驗證、線上 GitHub Pages 驗證、完整操作手冊）

## Phase 1A 模組檢查清單
- [x] 專案初始化與工具鏈 (Vue 3 / Quasar / TS / Pinia / ECharts / ESLint / Vitest / GitHub Actions)
- [x] UI Layout & Router (Hash Mode) & Demo 角色切換 (Admin / EHS / Contractor / Manager)
- [x] TypeScript 24 項資料模型 (`src/types/models.ts`)
- [x] LocalStorage + IndexedDB Repository 與虛構高科技廠房 Seed Data
- [x] Async Service Layer & Pinia Stores
- [x] Module 02：承攬商管理（列表、樹狀圖、6 Tabs 詳細頁、CRUD）
- [x] Module 03：人員與證照管理（CRUD、可設定效期規則、進出模擬、在場名單、QR 識別證）
- [x] Module 04：高風險作業許可 PTW（6 類複選、動態檢查表、資格阻擋、嚴格狀態機、Timeline、電子許可證預覽）
- [x] Module 06：安全巡檢與缺失改善（巡檢與異常轉缺失、列表／Kanban、IndexedDB 前後照片對比、複查退回／結案、獨立逾期標記）
- [x] Module 01：安全戰情中心 Dashboard（10 項動態 KPI、6 張 ECharts 圖表、即時事件與待辦看板）
- [x] Module 11：系統設定（重置 Demo 資料、可設定 PTW 檢查表與資格規則、AuditLog）
- [x] 核心業務測試 (`tests/phase1a-workflows.spec.ts`)、TypeScript、ESLint、Build 驗收

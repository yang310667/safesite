# SafeSite 開發階段計畫 (DEVELOPMENT_PLAN)

## Phase 1A：核心管理平台（本次執行）
1. 專案初始化（Vue 3 + TS + Vite + Quasar + Pinia + Vue Router Hash Mode + ECharts + ESLint + Vitest）
2. 企業級工安 UI Layout（深藍側邊欄、頂部工地／工區與 Demo 角色切換、通知與時鐘）
3. 完整 24 個 TypeScript 資料模型與關聯定義
4. Repository Layer（LocalStorage 結構化持久化 + IndexedDB 圖片媒體庫）與虛構高科技廠房 Seed Data
5. Async Service Layer（狀態機驗證、人員資格檢核、權限邊界、AuditLog）與 Pinia Stores
6. Module 02：承攬商管理（列表、篩選、承攬樹狀圖、6 Tabs 詳細頁）
7. Module 03：人員與證照管理（CRUD、可設定資格效期規則、進出模擬、在場名單、QR 識別證）
8. Module 04：高風險作業許可 PTW（6 類作業、動態可設定檢查表、嚴格狀態機、資格阻擋、歷程 Timeline、電子許可證預覽）
9. Module 06：安全巡檢與缺失改善（巡檢與異常轉缺失、缺失列表／Kanban 看板、改善前後照片 IndexedDB 對比、獨立逾期標記、完整複查閉環）
10. Module 01：安全戰情中心 Dashboard（10 項動態 KPI、6 張 ECharts 圖表、待辦與警示面板）
11. 系統設定（重置 Demo 資料、可設定 PTW 檢查表範本與證照規則、AuditLog 檢視）
12. 核心業務流程測試（Scenario A/B/E/F）、TypeScript / ESLint / Build 驗證、GitHub Actions 部署檔

## Phase 1B：工安管理擴充（下一階段）
1. Module 05：危害告知管理、每日工具箱會議 (TBM)、協議組織會議獨立管理與簽署流程
2. Module 08：緊急應變與事件通報、SOS 告警模擬、緊急撤離集合點名（串接在場人員）
3. Module 10：統計與稽核報表（日期／工區／承攬商多維篩選、CSV 匯出、列印友善版面）

## Phase 1C：智慧工安展示
1. Module 07：智慧監控中心（AI 影像安全告警模擬、IoT 環境感測器即時卡片與時序圖表、門檻設定、告警確認轉缺失）
2. Module 09：AI 風險評估助手（Rule-Based 自然語言解析、可操作 5×5 風險矩陣、初始／殘餘風險、轉作業許可草稿）

## Phase 1D：完整測試與正式上線
1. 跨模組整合與 E2E 操作測試（Scenario A ~ F 全覆蓋）
2. GitHub Pages 正式發佈與線上驗證
3. 完整 Demo 操作手冊與未來 Cloudflare 後端整合設計細化

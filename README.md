# SafeSite — 智慧工地安全管理平台

> **Phase 1A 核心管理平台（Demo）**  
> 以數位化閉環實現「事前預防、事中監控、事後改善」之企業級工地安全管理系統。

## 技術架構
- **前端**：Vue 3 (`<script setup lang="ts">`) + TypeScript + Vite + Quasar Framework + Pinia + Vue Router (Hash Mode) + Apache ECharts
- **本地持久化**：統一透過 `src/repositories/` 與 `src/services/` 分層操作
  - 結構化業務資料：`LocalStorage`（版本化 Schema，重新整理後保留完整操作與歷程紀錄）
  - 現場巡檢／缺失改善前後照片：`IndexedDB`（避免大量 Base64 圖片撐爆 LocalStorage）
- **品質驗證**：TypeScript (`vue-tsc`) + ESLint + Vitest 自動化業務流程測試
- **部署**：支援 GitHub Pages（Hash Mode + GitHub Actions 自動建置部署），無需後端或 API Key 即可運作
- **未來後端擴充藍圖**：可將 `src/services/` 無痛抽換為 **Cloudflare Workers + D1 + R2** 或企業地端 **Spring Boot + PostgreSQL + MinIO**

## 本機啟動指令

```bash
# 1. 安裝相依套件
npm install

# 2. 啟動開發伺服器
npm run dev

# 3. 型別檢查 / ESLint / 單元與流程測試 / 正式 Build
npm run typecheck
npm run lint
npm run test
npm run build
```

## Phase 1A 已實作模組與操作指南

1. **安全戰情中心 (`/dashboard`)**
   - 10 項動態計算 KPI（今日在場人數、承攬商數、待審核／進行中 PTW、未結案／逾期缺失、改善完成率、即將到期證照等）
   - 6 張 Apache ECharts 即時互動圖表（近七日缺失趨勢、作業類型分布、風險等級、各工區缺失、承攬商缺失、許可狀態）
   - 頂部可切換工區與 Demo 角色（`Admin` / `EHS Officer` / `Contractor` / `Manager 唯讀`），全頁指標同步更新
2. **承攬商管理 (`/contractors`)**
   - 搜尋、工區與狀態篩選、承攬與再承攬層級樹狀圖、新增／編輯承攬商、6 大 Tabs 承攬商詳細頁
3. **人員與證照管理 (`/workers`)**
   - 40 位虛構高科技廠房施工人員、教育訓練與特殊證照管理、可設定有效期規則、模擬進場／離場、目前在場名單、模擬 QR Code 識別證
4. **高風險作業許可 PTW (`/permits`)**
   - 支援動火、高處、吊掛、局限空間、開挖、電氣（支援複選）與動態可設定檢查表
   - 即時施工人員資格檢核與違規指派阻擋
   - 嚴格狀態機：`草稿 → 待審核 → 已核准 → 施工中 → 待完工確認 → 已結案`（支援退回、駁回、暫停、恢復、取消、逾期）
   - 審核歷程 Timeline 與電子工作許可證列印預覽
5. **安全巡檢與缺失改善 (`/defects`)**
   - 安全巡檢建立、項目檢核（正常／異常／不適用）、異常項目一鍵轉缺失案件
   - 缺失改善列表與 Kanban 看板切換、獨立逾期標記、高風險隔離／停工處置、IndexedDB 改善前後照片上傳對比、複查通過結案或退回改善中
6. **系統設定 (`/settings`)**
   - 可設定證照與訓練有效期規則、PTW 檢查表範本維護、系統操作稽核紀錄檢視、「重置 Demo 資料」（含確認視窗）

> **聲明**：本階段所有人員、公司、工區、告警與感測器資料均為虛構示範數據；系統檢查表與資格規則皆為可設定 Demo 範本，不代表正式法定檢查標準。

# SafeSite 系統架構設計文件 (ARCHITECTURE)

## 1. 系統總覽
SafeSite 採用前後端分離架構設計。Phase 1 以純前端 SPA 搭配模擬非同步服務層與瀏覽器端持久化引擎運行，可直接部署於 GitHub Pages；架構設計上保留標準 Repository / Service 邊界，方便 Phase 2 無痛串接雲端後端（Cloudflare Workers + D1 + R2，或企業內網 Spring Boot + PostgreSQL + MinIO）。

## 2. 分層架構

```text
+-------------------------------------------------------------------+
| Presentation Layer (Vue 3 + Quasar + ECharts)                     |
|   - src/layouts/MainLayout.vue                                    |
|   - src/pages/* (模組頁面)                                         |
|   - src/components/* (共用 UI、圖表、安全業務元件)                   |
+-------------------------------------------------------------------+
                                  |
                                  v
+-------------------------------------------------------------------+
| State Management Layer (Pinia Stores)                             |
|   - authStore (Demo 角色、目前工地與工區切換)                       |
|   - contractorStore / workerStore / permitStore                   |
|   - inspectionStore / defectStore / settingsStore / auditStore    |
+-------------------------------------------------------------------+
                                  |
                                  v
+-------------------------------------------------------------------+
| Service Layer (Async Mock RESTful API + Business Rules)           |
|   - 狀態機轉換驗證 (PTW / Defect)                                   |
|   - 人員資格檢核 (Worker Qualification Guard)                       |
|   - 權限邊界檢核 (Role & Contractor Scope Guard)                    |
|   - 稽核日誌記錄 (AuditLog)                                         |
+-------------------------------------------------------------------+
                                  |
                                  v
+-------------------------------------------------------------------+
| Repository Layer (Persistence Abstraction)                        |
|   - storageRepository.ts -> LocalStorage (結構化 JSON + Schema 版號)|
|   - mediaRepository.ts   -> IndexedDB (巡檢與缺失照片二進位/DataURL) |
+-------------------------------------------------------------------+
```

## 3. 目錄結構
```text
safesite/
├── .github/workflows/deploy.yml   # GitHub Pages 自動建置部署
├── docs/                          # 架構、需求、資料模型、開發計畫與進度
├── public/                        # 靜態資源
├── src/
│   ├── components/
│   │   ├── common/                # 狀態標籤、風險標籤、確認視窗、空狀態、頁頭
│   │   ├── charts/                # Apache ECharts 通用封裝元件
│   │   ├── forms/                 # 圖片上傳 (IndexedDB) 等表單元件
│   │   └── safety/                # 審核歷程 Timeline、QR 識別證、PTW 預覽卡
│   ├── constants/                 # 角色、作業類型、檢查表範本、狀態設定
│   ├── layouts/                   # 主系統版面 (Sidebar + Header)
│   ├── mock/                      # 虛構高科技廠房 Seed Data
│   ├── pages/                     # 11 大功能模組頁面
│   ├── repositories/              # LocalStorage 與 IndexedDB 存取層
│   ├── router/                    # Vue Router (Hash Mode)
│   ├── services/                  # 非同步業務服務與規則驗證引擎
│   ├── stores/                    # Pinia 狀態庫
│   ├── styles/                    # 企業工安設計系統樣式與變數
│   ├── types/                     # TypeScript 資料模型定義
│   └── utils/                     # 日期、狀態機、資格驗證與報表工具
├── tests/                         # Vitest 核心業務流程測試
├── AGENTS.md
└── README.md
```

## 4. 儲存與持久化策略
1. **LocalStorage (`safesite_db_v1`)**：
   - 儲存單一版本化 JSON 資料庫快照，確保跨模組關聯資料一致。
   - 初次啟動或版本不符時自動載入 `seedData.ts`。
   - 提供「重置 Demo 資料」機制，清除 IndexedDB 圖片與 LocalStorage 並重新載入初始資料。
2. **IndexedDB (`SafeSiteMediaDB`)**：
   - 專門儲存現場巡檢照片、缺失改善前後照片。
   - 結構化資料中僅保留 `mediaId` 參照，避免 LocalStorage 5MB 上限問題。

## 5. 未來後端擴充藍圖（Cloudflare / Enterprise）
Phase 2 可直接將 `src/services/*` 的實作替換為 HTTP Client（例如 `fetch` / `axios`），無需改動 Vue Component 與 Pinia Store 介面：
- **首選雲端無伺服器方案（Cloudflare）**：
  - API 層：Cloudflare Workers (Hono / TypeScript REST API)
  - 關聯式資料庫：Cloudflare D1 (SQLite)
  - 圖片與附件儲存：Cloudflare R2（取代 IndexedDB）
  - 身分驗證：Cloudflare Access / JWT RBAC
- **企業地端部署方案**：
  - Java Spring Boot REST API + PostgreSQL + Spring Security (JWT) + MinIO + Docker Compose。

## 6. Day 3 新增：AI 工安法規快查架構（Cloudflare Workers + D1）
法規快查子系統採獨立後端部署於 `worker/` 目錄，不更動既有管理模組之 LocalStorage / IndexedDB 運作方式：
- **資料匯入層**：`worker/scripts/import-moj-regulations.mjs` 直接抓取台灣政府開放資料平台 18289（法律）與 18290（命令）XML 壓縮檔，擷取 `N0060001`、`N0060009`、`N0060014` 全文並解析 `<生效內容>` 區分尚未生效條文。
- **儲存層（Cloudflare D1）**：`regulations`、`regulation_articles`、`safety_requirements`（保留 `source_type` 供未來擴充 `OWNER_STANDARD` / `CONTRACTOR_RULE` / `SITE_SOP`）、`regulation_aliases`、`query_logs`。
- **5 步驟檢索與防幻覺管線**：輸入安全與 Prompt Injection 攔截 → 問題理解與同義詞展開 → 4 階法規檢索（精準條號 → 人工驗證規範 → 同義詞檢索 → 條文交叉參照）→ 模糊問題歧義澄清 → LLM 整理（受 12 條 System Prompt、逾時與 Token 上限保護）→ 後端確定性驗證器（禁止幻覺條號與改寫已驗證數值）。

# AGENTS.md — SafeSite 智慧工地安全管理平台開發規範

## 1. 專案定位
SafeSite（智慧工地安全管理平台，Smart Construction Safety Management Platform）是一款面向企業級高科技廠房與大型工程的工地安全管理系統，服務對象包括工地安全衛生管理人員（EHS）、工地主任、承攬商與再承攬商、業主及管理階層、現場施工管理人員。

核心目標：透過數位化流程實現「**事前預防、事中監控、事後改善**」的完整安全管理閉環。

目前處於 **Phase 1 Demo 階段**，必須提供完整可操作的業務閉環與持久化儲存，絕非靜態展示頁，並為未來擴充企業級後端（如 Cloudflare Workers + D1 + R2 或 Spring Boot + PostgreSQL + MinIO）保留清晰分層架構。

---

## 2. 技術規範
- **前端框架**：Vue 3 (`<script setup lang="ts">`) + TypeScript（嚴格模式）+ Vite
- **UI 元件庫**：Quasar Framework（`@quasar/vite-plugin`, `quasar`, `@quasar/extras`）
- **狀態管理與路由**：Pinia + Vue Router（**必須使用 Hash Mode** `createWebHashHistory` 以相容 GitHub Pages）
- **視覺化圖表**：Apache ECharts
- **程式碼品質**：ESLint + TypeScript (`vue-tsc --noEmit`) + Vitest 單元與流程測試
- **部署目標**：GitHub Pages + GitHub Actions，不得依賴本機後端或付費 API Key 即可完整運作。

---

## 3. UI/UX 規範
- 風格定位：現代化企業級工安與工業戰情室風格（專業、簡潔、沉穩，不得使用任何真實企業商標或暗示官方授權）。
- 色彩規範：
  - 深藍色側邊選單：`#0F1F38`
  - 淺灰色主畫面背景：`#F1F5F9`
  - 白色資訊卡片：`#FFFFFF`（搭配細微邊框 `#E2E8F0`）
  - 深青色主要操作色：`#0F766E`
  - 紅色高風險／嚴重異常：`#DC2626`
  - 橘色警告／待審核／即將逾期：`#D97706`
  - 綠色正常／完成／已核准：`#15803D`
- 禁止事項：避免過度漸層、花俏動畫、AI 聊天式主頁或行銷 Landing Page 風格。
- 語系：繁體中文，必要專業術語附英文（如 PTW、TBM、Near Miss、LOTO）。
- 版面：固定左側 Sidebar + 頂部 Header（工地／工區切換、系統通知、目前使用者、Demo 角色切換、系統日期時間）+ 右側主要工作區（桌面版及平板版優先）。

---

## 4. 資料儲存與分層原則
- **嚴格分層**：`Vue Pages / Components` → `Pinia Stores` → `Services (Async Mock API)` → `Repositories (LocalStorage / IndexedDB)`。
- **禁止在 Vue Component 內直接存取 `localStorage` 或 `indexedDB`**，必須統一透過 `src/repositories/` 與 `src/services/` 操作。
- 結構化業務資料儲存於 `LocalStorage`（帶 schema 版本控制與無損 Migration，目前為 `schemaVersion: 2`，由 v1 升級至 v2 時自動保留既有使用者操作紀錄），重新整理後必須完整保留所有操作紀錄。
- 照片／影像檔案統一儲存於 `IndexedDB`（`mediaRepository`），避免 Base64 圖片撐爆 LocalStorage 容量。
- 所有 Service 方法皆以非同步 `Promise` 設計，模擬未來 RESTful API（未來可無痛抽換為 Cloudflare Workers API 或 Spring Boot API）。
- 提供「重置 Demo 資料」功能，執行前必須經過使用者確認。

---

## 5. 模組化原則
- 禁止將多個業務模組或完整系統集中於單一大型 Vue 檔案。
- 共用元件（狀態標籤、風險標籤、確認視窗、搜尋篩選列、審核歷程 Timeline、空狀態／載入狀態、ECharts 封裝元件）應抽離至 `src/components/`。
- 所有主要表單需具備欄位驗證；所有核心列表需具備搜尋、篩選與分頁。
- 所有 Dashboard KPI 與圖表必須由實際 Store / Service 資料動態計算，**禁止寫死統計數字**。

---

## 6. 安全管理業務規則（強制執行）
1. **PTW 狀態機不得跳關**：
   `DRAFT → PENDING_APPROVAL → APPROVED → IN_PROGRESS → PENDING_COMPLETION → CLOSED`（另支援 `RETURNED`、`REJECTED`、`SUSPENDED`、`CANCELLED`、`OVERDUE`）。
2. **安全檢核與資格驗證**：
   - 當施工人員不符合該作業類型必要資格（或資格失效／暫停進場）時，系統必須顯示明確原因並**阻止指派**。
   - 安全檢查表未完成或有不符合項目、或必要資料缺漏時，**禁止核准作業許可**。
   - **禁止以 AI 自動核准高風險作業**。
3. **證照與訓練規則可設定**：
   - 不得假設所有教育訓練或證照皆有固定法定有效期限，須透過可設定規則管理。
   - PTW 檢查表為 Demo 可設定範本，不得宣稱已完整符合所有法規與現場要求。
4. **缺失改善閉環與獨立逾期標記**：
   - 狀態機：`REPORTED → ASSIGNED → IN_PROGRESS → PENDING_REVIEW → CLOSED`；複查不通過時退回 `IN_PROGRESS`。
   - **逾期（Overdue）必須作為獨立警示標記**，不得覆蓋原本的流程狀態。
   - 高風險缺失必須支援立即隔離／暫停受影響作業之處置紀錄欄位。
5. **三級安全管理與角色權限模擬（Frontend Demo RBAC）**：
   - `ADMIN`：完整管理權限、規則版本與系統設定。
   - `TIER2_SAFETY_MANAGER`（相容 `EHS_OFFICER`）：第二級安全管理中心，負責審核 PTW、核發技能認證、建立巡檢與缺失、指派與複查、調整監工比規則。
   - `TIER1_CONTRACTOR_MANAGER`（相容 `CONTRACTOR`）：第一級主承攬商管理人員，僅檢視與管理自身承攬商人員、課程報名、第一級監工配置、申請 PTW、提交缺失改善；**不得執行工安審核，也不得修改其他承攬商資料**。
   - `TIER3_OWNER_MANAGER`（相容 `MANAGER`）：第三級業主管理人員，總覽整體安全狀況、三級人力與重大異常，採**唯讀督導模式**。
6. **教育訓練、作業資格矩陣與進場資格分離**：
   - 進場工作證資格（`AccessEligibilityEngine`）與 10 大作業角色資格（`QualificationEngine`）必須獨立判定，不得以通用工作證取代高風險作業資格。
   - 測驗未達課程可設定門檻時，系統禁止核發技能認證，並於 PTW 申請與審核時阻擋指派。
   - 三級安全管理人員計算須依 `personId` 去重，不得重複計算同一管理人員或誤計一般持證施工人員。
7. **Progressive Disclosure（漸進式資訊揭露）**：
   - 首頁僅保留 4 張可點擊 Drill-down KPI、去重後的 Action Center、三級安全管理概況與承攬商安全概況；歷史趨勢與統計圓餅圖置於統計報表頁。
8. **稽核與歷史紀錄**：
   - 重要實體皆包含唯一 ID、`createdAt`、`createdBy`、`updatedAt`、`updatedBy`、`status`。
   - 所有規則皆具版本號（`ruleVersion`），PTW 審核與測驗紀錄必須保留當時的規則版本快照，避免規則更新改寫歷史案件。

---

## 7. 禁止事項
- 禁止使用任何真實企業商標、真實個人身分證字號或真實敏感個資。
- 禁止提交任何 API Key、金鑰或憑證至 Git 儲存庫。
- 禁止建立無作用的假按鈕、空白未標示頁面或假裝已完成的功能；未開發階段之模組必須清楚標示「規劃中」與所屬階段。
- 禁止在未經確認下覆蓋既有專案檔案。

---

## 8. 測試與驗收標準
每次完成模組或重大修改後，必須執行：
1. `npm run typecheck`（TypeScript 零錯誤）
2. `npm run lint`（ESLint 零錯誤）
3. `npm run test`（Vitest 核心業務流程測試全數通過，含 Scenario A/B/E/F）
4. `npm run build`（Vite 正式建置成功）
5. 更新 `docs/PROGRESS.md`。

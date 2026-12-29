# SafeSite — 智慧工地安全管理平台

> **Day 1 ~ Day 11 整合版本（ESG 營建工地安全績效戰情室 ＋ 帳號權限 RBAC ＋ 北／中／南區域隔離 ＋ AI 法規快查與評測）**  
> 參考公開 ESG 營建工地安全管理目標（2025 永續報告書第 171 頁），導入 **三項核心 ESG 落後指標（千人率、職災死亡事故、重大職災發生頻率）＋五項事前預防領先指標＋四級燈號與原始分子分母跨區彙總**，整合 **北／中／南三區一鍵示範登入、PBKDF2 安全認證與 5 級 RBAC 帳號管理**、**AI 工安法規快查（867 條＋51 件官方附表＋2027 新制專區）**、**5×5 風險矩陣評估** 與 **60 題 AI 問答品質評測**。

---

## 一、技術架構
- **前端 SPA（GitHub Pages）**：Vue 3 (`<script setup lang="ts">`) + TypeScript + Vite + Quasar Framework + Pinia + Vue Router (Hash Mode) + Apache ECharts
- **業務資料持久化（既有模組）**：`LocalStorage`（Schema v2 無損遷移）+ `IndexedDB`（現場照片儲存）
- **法規快查、版本治理與 2027 新制後端（獨立 Cloudflare Worker）**：
  - `worker/`：Cloudflare Workers + TypeScript + Cron Trigger (`0 2 * * 1`)
  - 資料庫：Cloudflare D1（27 張資料表，Migration `0001`～`0016`：法規與版本治理 11 表＋風險矩陣評估 5 表＋AI 品質評測 3 表＋帳號權限與區域隔離 6 表＋ESG 營建工安績效 2 表 `esg_performance_targets`, `esg_safety_metrics`）
  - 法規與官方附表匯入：`worker/scripts/import-moj-regulations.mjs`、`worker/scripts/extract-day6-attachments-and-reforms.mjs` 與 `worker/scripts/check-moj-updates.mjs` 從政府資料開放平臺（`data.gov.tw` 18289／18290）逐字匯入官方 XML 原文與 PDF 附表連結，區分**法規修正日與個別條文／附表生效日**，自動辨識已刪除條文（`repealed`）與部分延後施行條文（`pending`）。
  - **時間與版本感知分層 RAG + 完整性驗證 + 智慧標記**：
    1. 支援 `asOfDate`（預設 `Asia/Taipei` 當日）與 `queryMode`（`current` 現行法規／`upcoming` 預告新制／`compare` 新舊比較），隔離未生效新條文、保留舊版本回退能力，並嚴格區分 `2027-01-01` 元旦新制與 `2027-07-01` 分階段施行條文。
    2. 6 大問題意圖分類、26 組同義詞展開、最長法規名稱精準比對（避免「施行細則」誤觸母法）與情境優先排序。
    3. 單次 LLM 生成＋後端完整性驗證＋官方附表連結揭示（未解析之 PDF 表格誠實標註 `OFFICIAL_PDF_LINK_ONLY`，禁止 AI 自行編造數字）＋三層無 `v-html` 智慧標記。

---

## 二、本機啟動與開發

### 1. 啟動前端（Port 5173）
```bash
npm install
cp .env.example .env.local   # VITE_REGULATION_API_URL=http://127.0.0.1:8787
npm run dev
```

### 2. 啟動法規快查 Worker + 本機 D1（Port 8787）
```bash
cd worker
npm install

# 依序套用 0001 ~ 0016 D1 Migration 至本機 SQLite D1
for m in migrations/00*.sql; do
  npx wrangler d1 execute safesite-regulations --local --file="$m" --yes
done

# 選用：安全建立正式平台管理員帳號（密碼僅由環境變數傳入，絕不寫入 Git）
SAFESITE_ADMIN_USERNAME=safesite_admin SAFESITE_ADMIN_PASSWORD='<StrongPassword>' \
  node scripts/bootstrap-super-admin.mjs

# 啟動本機 Worker API
npm run dev
```

### 3. 品質檢查與自動化測試（15 份測試檔，151 項測試＋54 題 Day 4 基準集＋60 題 Day 9 評測題庫）
```bash
npm run typecheck
npm run lint
npm run test
npm run build
(cd worker && npm run typecheck)
```

---

## 三、Cloudflare Workers & D1 部署與金鑰管理

> **資安規定**：禁止將 `LLM_API_KEY` 或 `ADMIN_API_TOKEN` 寫入前端程式碼、`VITE_*` 環境變數或 Git 儲存庫。管理員審核與版本切換寫入 API 皆由後端驗證 `ADMIN_API_TOKEN`（預設公開唯讀展示，寫入採 Fail-Closed 保護）。

```bash
cd worker
npx wrangler secret put LLM_API_KEY
npx wrangler secret put ADMIN_API_TOKEN   # 選用：未設定時治理頁為公開唯讀模式
npm run deploy
```

---

## 四、已匯入官方法規與附表範圍（6 部完整法規＋1 部 2027 新制專區補充，共 867 條、51 件官方 PDF 附表）
| 法規名稱 | 代碼 | 收錄範圍 | 總條數 | 現行有效 (`active`) | 尚未生效 (`pending`) | 已刪除 (`repealed`) | 官方 PDF 附表 | 最新修正日 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| 職業安全衛生法 | `N0060001` | 完整收錄 | 61 | 61 | 0 | 0 | 0 | 2025-12-19 |
| 職業安全衛生法施行細則 | `N0060002` | 完整收錄 | 56 | 49 | 0 | 7 | 0 | 2026-06-26 |
| 職業安全衛生設施規則 | `N0060009` | 完整收錄 | 393 | 367 | 7 | 19 | 4 | 2026-06-30 |
| 職業安全衛生教育訓練規則 | `N0060010` | 完整收錄 | 51 | 47 | 3 | 1 | 33 | 2026-06-25 |
| 營造安全衛生設施標準 | `N0060014` | 完整收錄 | 189 | 183 | 1 | 5 | 0 | 2026-06-30 |
| 職業安全衛生管理辦法 | `N0060027` | 完整收錄 | 111 | 107 | 0 | 4 | 4 | 2026-06-29 |
| 勞工作業環境監測實施辦法 | `N0060033` | **2027 專區補充**（僅 6 條） | 6 | 0 | 6 | 0 | 10 | 2026-06-29 |
| **合計** | **6 完整＋1 補充** | — | **867** | **814** | **17** | **36** | **51** | — |

> **收錄誠實聲明**：
> 1. `N0060033` 目前僅收錄 `2027-01-01` 施行之 6 條修正條文（第 6、10、11、13、16、21 條）與 10 件官方 PDF 附表供「2027 職安新制專區」使用，尚未匯入全法供一般問答。
> 2. 所有官方 PDF 附表均標註 `OFFICIAL_PDF_LINK_ONLY` 並提供全國法規資料庫官網原檔連結，在完成表格結構化解析與人工查核前，系統不允許 AI 自行編造附表時數或人數配置。
> 3. 全國法規資料庫開放 XML 僅提供現行綜整條文、不含修法前舊文，故新舊比較介面針對新增條文標示「無舊條文」，針對修訂條文標示「尚待匯入官方歷史舊版」，絕不以 AI 捏造舊法規差異。

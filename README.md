# SafeSite — 智慧工地安全管理平台

> **Day 1 ~ Day 5 整合版本**  
> 以 **AI 工安法規快查與官方法規知識庫治理（Cloudflare Workers + D1）** 作為核心能力，收錄 **6 部台灣官方職安法規（861 條原文）**，具備個別條文生效日與 5 態生命週期管理、三級審核誠實標示、六大意圖情境式分層 RAG、智慧法規標記、版本快照回復，以及缺失巡檢「查詢相關法規」整合。

---

## 一、技術架構
- **前端 SPA（GitHub Pages）**：Vue 3 (`<script setup lang="ts">`) + TypeScript + Vite + Quasar Framework + Pinia + Vue Router (Hash Mode) + Apache ECharts
- **業務資料持久化（既有模組）**：`LocalStorage`（Schema v2 無損遷移）+ `IndexedDB`（現場照片儲存）
- **法規快查與知識庫治理後端（獨立 Cloudflare Worker）**：
  - `worker/`：Cloudflare Workers + TypeScript + Cron Trigger (`0 2 * * 1`)
  - 資料庫：Cloudflare D1（7 張資料表：`regulations`, `regulation_articles`, `safety_requirements`, `regulation_aliases`, `query_logs`, `regulation_versions`, `regulation_update_diffs`）
  - 法規知識庫：透過 `worker/scripts/import-moj-regulations.mjs` 與 `worker/scripts/check-moj-updates.mjs` 從政府資料開放平臺（`data.gov.tw` 18289／18290）逐字匯入官方 XML 原文，區分**法規修正日與個別條文生效日**，並自動辨識已刪除條文（`repealed`）與部分延後施行條文（`pending`）。
  - **情境式四層 RAG + 完整性驗證 + 智慧標記**：
    1. 第一層：6 大問題意圖分類（單一數值、多項規範、法規原文、現場情境、承攬責任、合規性疑問）與 26 組同義詞展開
    2. 第二層：法規來源優先排序（調整優先序但不排除其他適用法規）
    3. 第三層：情境義務優先排序＋多項子句保留＋嚴格排除 `repealed`/`pending` 條文作為現行依據
    4. 第四層：單次 LLM 生成＋後端完整性驗證（多項數值涵蓋、運算子方向、適用條件與例外、責任主體區分、禁止逕判合規）＋三層無 `v-html` 智慧標記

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

# 依序套用 0001 ~ 0009 D1 Migration 至本機 SQLite D1
for m in migrations/000*.sql; do
  npx wrangler d1 execute safesite-regulations --local --file="$m" --yes
done

# 啟動本機 Worker API
npm run dev
```

### 3. 品質檢查與自動化測試（8 份測試檔，75 項測試＋54 題準確率基準集）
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

## 四、已匯入官方法規範圍（6 部法規，共 861 條）
| 法規名稱 | 代碼 | 總條數 | 現行有效 (`active`) | 尚未生效 (`pending`) | 已刪除 (`repealed`) | 最新修正日 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| 職業安全衛生法 | `N0060001` | 61 | 61 | 0 | 0 | 2025-12-19 |
| 職業安全衛生法施行細則 | `N0060002` | 56 | 49 | 0 | 7 | 2026-06-26 |
| 職業安全衛生設施規則 | `N0060009` | 393 | 367 | 7 | 19 | 2026-06-30 |
| 職業安全衛生教育訓練規則 | `N0060010` | 51 | 47 | 3 | 1 | 2026-06-25 |
| 營造安全衛生設施標準 | `N0060014` | 189 | 183 | 1 | 5 | 2026-06-30 |
| 職業安全衛生管理辦法 | `N0060027` | 111 | 107 | 0 | 4 | 2026-06-29 |
| **合計** | **6 部** | **861** | **814** | **11** | **36** | — |

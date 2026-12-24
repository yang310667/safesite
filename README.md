# SafeSite — 智慧工地安全管理平台

> **Day 1 ~ Day 4 整合版本**  
> 以 **AI 工安法規快查與官方法規知識庫治理（Cloudflare Workers + D1）** 作為核心能力，結合四層分層式 RAG、智慧法規標記、人工審核與版本差異回復機制，並保留既有半導體建廠承攬商安全管理閉環（教育訓練資格矩陣、三級安全管理、PTW 與缺失改善）。

---

## 一、技術架構
- **前端 SPA（GitHub Pages）**：Vue 3 (`<script setup lang="ts">`) + TypeScript + Vite + Quasar Framework + Pinia + Vue Router (Hash Mode) + Apache ECharts
- **業務資料持久化（既有模組）**：`LocalStorage`（Schema v2 無損遷移）+ `IndexedDB`（現場照片儲存）
- **法規快查與知識庫治理後端（Day 3 + Day 4，獨立 Cloudflare Worker）**：
  - `worker/`：Cloudflare Workers + TypeScript + Cron Trigger (`0 2 * * 1`)
  - 資料庫：Cloudflare D1（7 張資料表：`regulations`, `regulation_articles`, `safety_requirements`, `regulation_aliases`, `query_logs`, `regulation_versions`, `regulation_update_diffs`）
  - 法規知識庫：透過 `worker/scripts/import-moj-regulations.mjs` 與 `worker/scripts/check-moj-updates.mjs` 從政府資料開放平臺（`data.gov.tw` 18289／18290）下載全國法規資料庫官方 XML 原文，**絕不以 AI 編造法規原文**
  - **四層分層式 RAG + 智慧法規標記**：
    1. 第一層：問題意圖辨識（作業類型、設備名稱、7 大主題、查詢項目、適用情境、同義詞與歧義偵測）
    2. 第二層：法規來源優先排序（依主題動態調整法規優先序，但不排除其他適用法規）
    3. 第三層：多因子相關性檢索排序與自動擴大檢索（支援跨法規多樣性保留、中文／阿拉伯條號交叉引用）
    4. 第四層：單次 LLM 答案生成＋後端嚴格驗證（條號、法規名稱、數值、單位、比較運算子方向、生效狀態）＋混合式智慧原文標記（無 `v-html`）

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

# （選用）重新下載最新全國法規資料庫官方 XML 並產生 SQL Migration
npm run import:moj

# 套用 4 份 D1 Migration 至本機 SQLite D1
npx wrangler d1 execute safesite-regulations --local --file=migrations/0001_initial_schema.sql --yes
npx wrangler d1 execute safesite-regulations --local --file=migrations/0002_seed_official_regulations.sql --yes
npx wrangler d1 execute safesite-regulations --local --file=migrations/0003_seed_aliases_and_requirements.sql --yes
npx wrangler d1 execute safesite-regulations --local --file=migrations/0004_day4_governance_and_versioning.sql --yes

# 啟動本機 Worker API
npm run dev
```

### 3. 品質檢查、自動化測試與 54 題問答準確率基準測試
```bash
npm run typecheck
npm run lint
npm run test                                            # 含 54 題 Day 4 基準測試與全部 63 項測試
RECORD_EVAL_SNAPSHOT=after npx vitest run tests/day4-eval-benchmark.spec.ts
npm run build
(cd worker && npm run typecheck)
```

---

## 三、Cloudflare Workers & D1 正式部署與金鑰管理

> **資安規定**：禁止將 `LLM_API_KEY` 或 `ADMIN_API_TOKEN` 寫入前端程式碼、`VITE_*` 環境變數、Git 儲存庫或任何 Log。所有管理員審核與版本切換 API 皆於後端以 `ADMIN_API_TOKEN` 進行 Fail-Closed 驗證，絕不信任前端角色切換。

```bash
cd worker

# 1. 設定 LLM API Key Secret（OpenAI / Gemini）
npx wrangler secret put LLM_API_KEY

# 2. 設定管理員治理金鑰 Secret（供法規數值人工審核、版本啟用與回復使用）
npx wrangler secret put ADMIN_API_TOKEN

# 3. 套用最新 Migration 至遠端 D1
npx wrangler d1 execute safesite-regulations --remote --file=migrations/0004_day4_governance_and_versioning.sql --yes

# 4. 部署 Worker（含每週過期匿名查詢紀錄清理排程）
npm run deploy
```

### 官方 XML 版本更新檢查（絕不自動覆寫正式知識庫）
```bash
# 僅檢查差異並輸出 worker/data/latest-update-diff.json
node worker/scripts/check-moj-updates.mjs

# 檢查並送出待人工審核之差異紀錄（PENDING_REVIEW）至後端，仍須管理員於 UI 核准啟用
ADMIN_API_TOKEN="<your-admin-token>" node worker/scripts/check-moj-updates.mjs --submit --api-url=https://safesite-regulation-worker.yanglo100379.workers.dev
```

---

## 四、已匯入官方法規範圍（即時 D1 盤點）
| 法規名稱 | 官方法規代碼 | 條文總數 | 現行有效 / 尚未生效 | 修正日期 | 預定／現行生效日 | 版本標籤 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| 職業安全衛生法 | `N0060001` | 61 | 61 / 0 | 2025-12-19 | 2026-07-01 | `MOJ-2025-12-19` |
| 職業安全衛生設施規則 | `N0060009` | 393 | 386 / 7 | 2026-06-30 | 2027-01-01 | `MOJ-2026-06-30` |
| 營造安全衛生設施標準 | `N0060014` | 189 | 188 / 1 | 2026-06-30 | 2027-07-01 | `MOJ-2026-06-30` |

七大優先問答主題：`施工架及施工構臺`、`高處作業及墜落防護`、`護欄與開口防護`、`梯具與施工通道`、`承攬管理`、`危害告知`、`一般職安管理`。

# SafeSite — 智慧工地安全管理平台

> **Day 1 ~ Day 3 整合版本**  
> 面向高科技與半導體新建廠工程之承攬商安全管理平台，結合 **AI 工安法規快查與官方知識庫（Cloudflare Workers + D1）**、**教育訓練與 10 大作業資格矩陣**、**三級安全管理監工比試算**、**高風險作業許可 (PTW)** 與 **巡檢缺失改善閉環**。

---

## 一、技術架構
- **前端 SPA（GitHub Pages）**：Vue 3 (`<script setup lang="ts">`) + TypeScript + Vite + Quasar Framework + Pinia + Vue Router (Hash Mode) + Apache ECharts
- **業務資料持久化（既有模組）**：`LocalStorage`（Schema v2 無損遷移）+ `IndexedDB`（現場照片儲存）
- **法規快查後端（Day 3 新增，獨立 Worker）**：
  - `worker/`：Cloudflare Workers + TypeScript
  - 資料庫：Cloudflare D1（5 張資料表：`regulations`, `regulation_articles`, `safety_requirements`, `regulation_aliases`, `query_logs`）
  - 法規知識庫：透過 `worker/scripts/import-moj-regulations.mjs` 直接從政府資料開放平台（`data.gov.tw` 18289／18290）下載全國法規資料庫官方 XML 原文匯入，**不以 AI 編造法規原文**
  - 檢索與防幻覺架構：Lightweight RAG + Rule-based Retrieval + 5 步驟管線（問題理解 → 4 階檢索 → 歧義澄清 → LLM 整理 → 後端條號／數值一致性驗證）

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

# 套用 3 份 D1 Migration 至本機 SQLite D1
npx wrangler d1 migrations apply safesite-regulations --local

# 啟動本機 Worker API
npm run dev
```

### 3. 品質檢查與自動化測試（48 項測試）
```bash
npm run typecheck
npm run lint
npm run test
npm run build
(cd worker && npm run typecheck)
```

---

## 三、Cloudflare Workers & D1 正式部署與 API Key 設定

> **資安規定**：禁止將 `LLM_API_KEY` 寫入前端程式碼、`VITE_*` 環境變數、Git 儲存庫或任何 Log。所有金鑰必須使用 `wrangler secret` 管理。

```bash
cd worker

# 1. 登入 Cloudflare（若有多個帳號，請選擇目標帳號）
npx wrangler login

# 2. 建立 D1 資料庫，並將輸出的 database_id 填入 worker/wrangler.toml
npx wrangler d1 create safesite-regulations

# 3. 套用 Migration 並匯入三部官方法規（643 條）＋ 同義詞與人工驗證規範
npx wrangler d1 migrations apply safesite-regulations --remote

# 4. 設定 LLM API Key Secret（支援 gemini / openai，對應 wrangler.toml 之 LLM_PROVIDER）
npx wrangler secret put LLM_API_KEY

# 5. 部署 Worker
npm run deploy
# 或部署至 Staging / Production 環境：
# npm run deploy:staging
# npm run deploy:prod
```

部署完成取得 Worker URL（例如 `https://safesite-regulation-worker.<subdomain>.workers.dev`）後，於 GitHub Repository 的 **Settings → Secrets and variables → Actions → Variables** 新增公開變數：
- Name: `VITE_REGULATION_API_URL`
- Value: `https://safesite-regulation-worker.<subdomain>.workers.dev`

重新觸發 GitHub Actions 部署後，線上前端即可直接連結 Cloudflare Worker + D1。

---

## 四、已匯入官方法規範圍（第一階段）
| 法規名稱 | 官方法規代碼 | 條文數 | 修正日期 | 備註 |
| :--- | :---: | :---: | :---: | :--- |
| 職業安全衛生法 | `N0060001` | 61 | 2025-12-19 | 2026-07-01 施行（現行有效） |
| 職業安全衛生設施規則 | `N0060009` | 393 | 2026-06-30 | 7 條預定 2027-01-01 施行，已獨立標記 `NOT_YET_EFFECTIVE` |
| 營造安全衛生設施標準 | `N0060014` | 189 | 2026-06-30 | 第 11-2 條預定 2027-07-01 施行，已獨立標記 `NOT_YET_EFFECTIVE` |

優先精準問答主題：`施工架／鷹架`、`高處作業與墜落防護`、`護欄與開口防護`、`梯具與工作臺`、`承攬管理`、`危害告知`。

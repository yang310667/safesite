# SafeSite 開發進度追蹤 (PROGRESS)

最後更新：2026-12-24

## 整體階段進度
- [x] **Day 1 / Phase 1A**：核心安全管理平台（Dashboard、承攬商、人員與證照、PTW、巡檢與缺失閉環、設定、GitHub Pages 部署）
- [x] **Day 2 P0**：半導體建廠管理優化（Progressive Disclosure 首頁與 Action Center、教育訓練與數位技能認證、10 大作業角色資格矩陣與 Qualification Engine、三級安全管理與監工比試算、Schema v1→v2 無損遷移）
- [x] **Day 3 P0**：AI 工安法規快查與官方知識庫（Cloudflare Worker + D1 Schema 與 Migration、全國法規資料庫官方 XML 匯入程式、三部核心法規 643 條原文、20 筆同義詞與 23 項人工驗證結構化規範、5 步驟檢索＋防幻覺驗證＋Prompt Injection 防護、前端「工安法規快查」頁與 Dashboard 快搜列、38 項 Day 3 自動化測試）
- [x] **Day 3 遠端雲端部署（Cloudflare Workers + D1 + OpenAI）**：已於 `Yanglo100379@gmail.com` 帳號建立 APAC 區域 D1 資料庫 `safesite-regulations`、套用遠端 Migration（643 條官方條文＋23 項驗證規範）、透過 Cloudflare Secret 綁定 `LLM_API_KEY`（`gpt-4o-mini`）、部署 `https://safesite-regulation-worker.yanglo100379.workers.dev` 並透過 GitHub Actions Variable `VITE_REGULATION_API_URL` 串接至線上 GitHub Pages
- [x] **Day 3.1 智慧法規標記與閱讀體驗優化（Semantic Highlighting & Quick-Locate）**：
  - 後端混合式標記引擎（`worker/src/services/semanticHighlighter.ts`）：程式規則精準擷取中文／阿拉伯數字與單位限制並排除條號／年份／標準碼；於既有單次 LLM 請求內共用取得語意詞與重點條文候選（零額外 LLM 呼叫成本）；後端嚴格比對 D1 原文計算 `startOffset`／`endOffset`、支援重複詞上下文消歧、優先序重疊解析與 AI 失敗自動降級。
  - API 擴充：`POST /api/regulations/query` 回傳結構化 `highlights[]`（`articleId`、`text`、`type`、`reason`、`startOffset`、`endOffset`，支援 `keyword` / `numeric` / `obligation` / `prohibition` / `condition` / `exception`）。
  - 前端無 XSS 安全分段渲染（`src/utils/highlightSegments.ts`、`src/components/regulations/HighlightedLegalText.vue`，完全不使用 `v-html`）、三層克制視覺標記（淡藍關鍵詞、淡橘數值限制、粗體底線安全要求／禁止／例外）、智慧標記開關與 5 模式顯示切換（全部標記／僅關鍵詞／僅重要數值／僅安全要求／完整原文）。
  - 法規依據快速定位：點擊回答或數值卡片中的法規依據可自動展開對應條文並平滑捲動定位至重點原文，保留完整條文上下文與全國法規資料庫官方連結。
- [ ] **Day 2 P1 / Day 3 P1**：工作證申請核發、每日施工與 TBM 連動、PIP 基本管控、查詢紀錄分析與熱門統計、法規更新排程、法規數值人工審核介面
- [ ] **P2（暫緩）**：向量資料庫、授權企業知識庫正式匯入、真實 AI 影像與 IoT 串接、全平台後端遷移

## Day 3 / Day 3.1 驗收紀錄
- [x] 官方 XML 匯入程式（`worker/scripts/import-moj-regulations.mjs`）實測下載 `data.gov.tw` 18289 / 18290 並解析 643 條原文，精準區分尚未生效條文（`N0060014 第 11-2 條`、`N0060009` 7 條）
- [x] 本機與遠端 Cloudflare D1 Migration（0001 / 0002 / 0003）全數套用成功（`regulations=3`, `regulation_articles=643`, `safety_requirements=23`, `regulation_aliases=20`）
- [x] 線上 Cloudflare Worker（含 OpenAI `gpt-4o-mini` 與 `highlights[]`）端對端實測通過：驗證所有回傳標記之 `fullText.slice(startOffset, endOffset) === text` 且無重疊
- [x] 自動化測試：`npm run test` 共 **57 / 57** 通過（Phase 1A 5 項 + Day 2 P0 5 項 + Day 3 38 項 + Day 3.1 智慧法規標記 9 項）
- [x] `npm run typecheck`、`npm run lint`、`npm run build`、`worker tsc --noEmit` 全部零錯誤通過

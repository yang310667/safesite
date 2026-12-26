# SafeSite 開發進度追蹤 (PROGRESS)

最後更新：2026-12-25

## 整體階段進度
- [x] **Day 1 / Phase 1A**：核心安全管理平台（Dashboard、承攬商、人員與證照、PTW、巡檢與缺失閉環、設定、GitHub Pages 部署）
- [x] **Day 2 P0**：半導體建廠管理優化（Progressive Disclosure 首頁與 Action Center、教育訓練與數位技能認證、10 大作業角色資格矩陣與 Qualification Engine、三級安全管理與監工比試算、Schema v1→v2 無損遷移）
- [x] **Day 3 / Day 3.1**：AI 工安法規快查、官方 XML 匯入、Cloudflare Workers + D1 + OpenAI 部署、三層無 `v-html` 智慧法規標記與原文快速定位
- [x] **Day 4**：四層分層式 RAG、知識庫總覽與無 AI 條文瀏覽、公開唯讀治理展示＋後端 Token 寫入保護、官方 XML 版本差異比對與快照回復、54 題評估基準測試框架
- [x] **Day 5 Phase 1（P0 法規資料正確性修正）**：
  - 區分法規修正日與個別條文生效日（`article_effective_date`），修正 `N0060014 第 48 條` 誤套第 11-2 條 `2027-07-01` 未來生效日問題，並於查詢當下動態核對生效日。
  - 建立 5 態條文狀態（`active` / `pending` / `repealed` / `historical` / `unknown`），將 24 條（擴充後共 36 條）「（刪除）」條文正確標記為 `repealed` 且排除於現行法規答案依據外，同步修正知識庫統計。
  - 全面複查 26 項結構化規範，修正護欄前方禁止堆料距離由 `>= 2 公尺` 改為 `<= 2 公尺內禁止堆料、架梯或停放車輛機械`，修正鋼管壁連座運算子為 `< 9 公尺` 及 `>` 顯示格式（「超過 1.5 公尺」）。
  - 實作三級誠實審核標示（`MOJ_TEXT_MATCHED` 官方法規原文比對通過 / `AI_EXTRACTED_PENDING` AI 自動抽取待確認 / `EHS_HUMAN_VERIFIED` 工安專業人員人工審核通過），不再將 `MOJ-XML-VERIFIED` 等同於專家人工審核。
- [x] **Day 5 Phase 2（P0 情境式 RAG 強化）**：
  - 實作 6 大意圖分類（單一數值、多項規範、法規原文、現場情境、承攬責任、合規性疑問）與多項子句拆分保留機制。
  - 改善情境優先排序（如「3 公尺無護欄但穿安全帶」優先檢索集體防墜原則與例外條文，不誤被護欄尺寸條文淹沒）與答案完整性驗證（多項數值覆蓋、適用條件／例外／責任主體檢查、禁止逕判合規）。
  - 納入三道實測工地情境正式回歸測試（`tests/day5-p0-accuracy-and-scenarios.spec.ts`）。
- [x] **Day 5 Phase 3（P1 UI／UX 改善）**：提高左側深藍選單文字與圖示對比度、查詢輸入框改為自動增高 `autogrow`（Enter 送出／Shift+Enter 換行）、查詢後自動收合主題分類卡片、桌面／平板多項數值卡片並排呈現、強化適用條件（青色邊框）與例外規定（琥珀邊框）視覺辨識度。
- [x] **Day 5 Phase 4（P1 漸進式知識庫擴充）**：依序逐部匯入並逐次檢核零回歸（54/54 皆維持 100%）：
  1. `N0060002` 職業安全衛生法施行細則（56 條：49 active / 0 pending / 7 repealed）
  2. `N0060027` 職業安全衛生管理辦法（111 條：107 active / 0 pending / 4 repealed）
  3. `N0060010` 職業安全衛生教育訓練規則（51 條：47 active / 3 pending / 1 repealed）
  - 新增 6 組新法規常用同義詞（總計 26 組），知識庫擴增至 **6 部法規、861 條原文**（814 現行、11 尚未生效、36 已刪除）。
- [x] **Day 5 Phase 5（P2 缺失巡檢整合）**：於 `DefectDetailDialog.vue` 新增「查詢相關法規」按鈕，僅傳送去識別化缺失類型與危害描述查詢現行法規、適用條件、確認事項與官方連結，且明確禁止自動判定缺失已改善或現場已合規。

## Day 5 驗收紀錄
- [x] 自動化測試：`npm run test` 共 **8 份測試檔、75 / 75 項全數通過**（含 54 題基準集 100%、Day 5 P0 7 項、Phase 4/5 5 項與 Day 1~4 既有測試零回歸）
- [x] 本機與遠端 D1 Migration（`0005`～`0009`）全數套用成功並完成線上 Cloudflare Worker 部署與實測
- [x] `npm run typecheck`、`npm run lint`（0 errors, 0 warnings）、`npm run build`、`worker tsc --noEmit` 全部通過

---

## Day 6：法規知識庫擴充補強與「2027 職安新制」專區
- [x] **官方附表抽取與《勞工作業環境監測實施辦法》專區補充**（`worker/scripts/extract-day6-attachments-and-reforms.mjs` + Migration `0010`）：
  - 由 MOJ 官方 XML 解析出 **51 件官方 PDF 附表連結**（`N0060009` 4 件、`N0060010` 33 件含附表一～十五、`N0060027` 4 件含附表一～三、`N0060033` 10 件含附表一～七），全部誠實標註 `OFFICIAL_PDF_LINK_ONLY` 並關聯對應條文與個別施行日期。
  - 補充匯入《勞工作業環境監測實施辦法》（`N0060033`）於 `2027-01-01` 施行的 6 條修正條文（第 6、10、11、13、16、21 條），明確標示為 `SUPPLEMENTAL_2027_ONLY`（不宣稱提供一般全法問答）。
- [x] **D1 結構擴充與版本感知（Migration `0010_day6_reforms_attachments_and_history.sql`）**：
  - 新增 `regulation_attachments`、`regulation_article_prior_versions`（支援官方歷史舊版掛載與回退）、`regulation_reforms` 三張資料表，不複製第二套不一致知識庫。
- [x] **「2027 職安新制」專區（第 4 頁籤 + Dashboard 快捷入口）**：
  - 收錄 7 項正式新制主題：6 項 `2027-01-01` 元旦新制（設施規則第 21-3 條危險作業風險評估及事前通報、第 57 條斷電上鎖／復電作業計畫、第 116 條堆高機／車輛機械安全、第 185-1～185-4 條高危害化學品管線隔離、教育訓練規則第 3～5 條附表一～三、作業環境監測實施辦法擴大 13 種化學物質及結晶型游離二氧化矽認證實驗室監測），並將《營造安全衛生設施標準》第 11-2 條（`2027-07-01`）獨立標示為分階段施行，絕不誤歸類為元旦新制。
  - 動態生效狀態（`UPCOMING` / `EFFECTIVE` / `PHASED` / `PENDING_CONFIRMATION`）完全依 `Asia/Taipei` 時區即時計算，支援切換模擬基準日（`2026-12-31`、`2027-01-01`、`2027-07-01`）。
  - 實作 `ReformDiffViewer.vue`（桌面左右並排／窄螢幕上下排列，淡綠新增、淡紅刪除線、淡橘修正），當缺乏官方歷史舊文時明確提示「尚無可比較官方舊版」，絕不由 AI 捏造差異。
  - 實作 6 面向結構化修法摘要（區分法定義務／主管機關指引／系統實務建議＋MOL 102791／OSHA 221497 官方來源）、互動式自主準備清單（附非合規開工聲明）與「詢問新制」（直接複用既有治理 RAG 流程）。
- [x] **時間與版本感知 RAG 與最長法規名稱比對修正**：
  - `POST /api/regulations/query` 支援 `asOfDate` 與 `queryMode`（`current` / `upcoming` / `compare`），查詢未來生效條文時於 `current` 模式下優先回退既有官方有效舊版，無舊版則明確標示尚未生效。
  - 新增 `GET /api/reforms` 與 `GET /api/kb/attachments`。
  - 修正法規名稱比對改為最長優先，消除「職業安全衛生法施行細則」誤同時命中母法 `N0060001` 的問題。

## Day 6 驗收紀錄
- [x] 自動化測試：`npm run test` 共 **10 份測試檔、112 / 112 項全數通過**（含 54 題基準集 100%、Day 6 擴充三法規 30 題專屬測試 `day6-expansion-30cases.spec.ts`、Day 6 2027 新制與跨日期模擬 7 項測試 `day6-2027-reforms-and-time.spec.ts`、Day 1~5 零回歸）
- [x] 本機與遠端 D1 Migration `0010` 套用成功（72 queries, 222 rows written），並部署 Cloudflare Worker（Version `bf0f8cb4-a697-4f03-be13-486fbbd354e9`）
- [x] 正式環境 API 實測通過：驗證 `2026-12-31` → `2027-01-01` → `2027-07-01` 動態狀態切換、`N0060009-21-3` 於 `2026-12-31` 正確隔離而在 `2027-01-01` 啟用完整 OpenAI `gpt-4o-mini` 回答、`N0060010` 33 件官方 PDF 附表回傳無誤
- [x] `npm run typecheck`、`npm run lint`（0 errors, 0 warnings）、`npm run build`、`worker tsc --noEmit` 全部通過

---

## Day 7：法規精準化、官方歷史版本、附表結構化與跨法規時效驗證
- [x] **P0 官方歷史法規版本與獨立附表生效日**（`worker/scripts/import-day7-history-and-schedules.mjs` + Migration `0011`）：
  - 直接自全國法規資料庫歷史版本頁（`law.moj.gov.tw/LawClass/LawOldVer.aspx`）逐字匯入 6 筆官方歷史原文並計算 SHA-256 `content_hash`：《職業安全衛生設施規則》第 57、116、185-1 條（2024-08-01 現行有效版）及《職業安全衛生教育訓練規則》第 3、4、5 條（2025-09-04 版）。
  - 落實「條文與附表獨立施行日控管」：將 `N0060010` 第 3、4、5 條本文正名為現行有效（`active`），其所屬 2027 修正版「附表一／二／三」獨立標記 `2027-01-01` 施行。
  - 更新 `REF-2027-LOTO-PLAN`（第 57 條）、`REF-2027-VEHICLE-FORKLIFT`（第 116 條）、`REF-2027-HIGH-HAZARD-CHEM`（第 185-1 條）為 `OFFICIAL_PRIOR_AVAILABLE`，提供真實官方新舊逐段差異比較（絕不由 AI 捏造）。
- [x] **P0 RAG 時間效力（4 模式）與跨法規引用驗證**（`worker/src/services/scheduleAndCrossLawService.ts`）：
  - 完整支援 `current`（現行法規）、`upcoming`（預告新制）、`compare`（新舊法規比較）、`as_of_date`（指定日期查詢）四種模式，預設 `Asia/Taipei` 當日。
  - 新增 `verifyCrossLawReferences()`：自動檢核檢索條文中引用他法條文之基準日效力（例如查詢《教育訓練規則》第 17 條時，自動偵測其引用之《營造安全衛生設施標準》第 11-2 條自 `2027-07-01` 始施行，並於 2026-12-26 主動發出跨法規時效警示）。
- [x] **P1 官方 PDF 附表結構化知識庫（`regulation_schedule_entries` + `GET /api/kb/schedules`）**：
  - 針對 8 份優先官方 PDF 附表（`N0060010` 附表一／二／三／八／十四；`N0060027` 附表一／二／二之一）建立 **20 筆保留欄列關係、原始頁碼、適用條件與備註之結構化條目**並納入時間感知 RAG 檢索；文字層 PDF 標註 `MOJ_PDF_TEXT_PARSED`（16 筆），掃描圖表 PDF（`N0060027` 附表二／二之一）誠實標註 `PENDING_HUMAN_REVIEW`（4 筆）待工安專家二次核對。
- [x] **P1 現場快速閱讀版面與智慧標記強化**：
  - 回答頁重整為 6 區塊架構（直接答案置頂 → 新舊比對／重要數值卡片 → 適用條件與跨法規警示 → 現場注意事項 → 法規依據與官方附表 → 完整原文預設收合）。
  - 升級 `semanticHighlighter.ts`，完整標記「留存紀錄或文件三年」「留存紀錄三年」「不得少於三小時」「應各增列三小時」「坡度不得超過三十度」等完整限制語句。
- [x] **P2 UI／UX 改善與防空白頁保護**：
  - 更新側邊欄版本資訊為 Day 7 並改由 `GET /api/kb/overview` 動態呈現收錄法規與條文數；`RegulationSearchPage.vue` 標題與下拉改為動態法規清單；`KnowledgeBaseBrowserTab.vue` 明確標註「全文收錄」與「部分補充收錄（2027 專區）」。
  - 於 `index.html` 加入首屏載入保護畫面，並於 `src/main.ts` 加入 GitHub Pages 部署後 chunk 失效自動復原機制。

## Day 7 驗收紀錄
- [x] 自動化測試：`npm run test` 共 **11 份測試檔、127 / 127 項全數通過**（含 Day 7 12 道必測情境＋3 項加測 `tests/day7-precision-regression.spec.ts`、54 題基準集 100%、Day 1~6 全數零回歸）
- [x] 已先執行遠端 D1 完整 SQL 備份，再套用本機與遠端非破壞性 Migration `0011`（49 queries, 129 rows written, 1.61 MB），並部署 Cloudflare Worker（Version `7d7ca621-31db-414f-bc13-2e5f054aac8c`）
- [x] `npm run typecheck`、`npm run lint`（0 errors, 0 warnings）、`npm run build`、`worker tsc --noEmit` 全部通過

---

## Day 7.5：風險矩陣評估與案件紀錄（Risk Assessment Management）
- [x] **D1 結構與可重複 Demo Seed（Migration `0012_day75_risk_assessment.sql`）**：
  - 非破壞性新增 5 張資料表：`risk_matrix_configs`、`risk_cases`、`risk_hazards`、`risk_assessments`、`risk_controls`（保留 `project_id`, `zone_id`, `contractor_id`, `created_by`, `updated_by` 供 Day 8 RBAC 擴充）。
  - 透過可重複腳本 `worker/scripts/seed-day75-risk-assessment.mjs` 預先匯入 **12 筆完整工地風險情境案件**（高處施工架、大型機具吊掛、易踏穿屋頂、局限空間、臨時用電、動火電焊、深開挖、化學品搬運、堆高機、高溫戶外、物料搬運、一般設備巡檢）、24 項作業步驟危害、35 項五層控制措施與 **25 筆跨近 4 週之不可覆蓋歷史評估版本**，皆明確標記 `is_demo_data = 1`。
- [x] **Cloudflare Worker 唯讀公開 API ＋ 瀏覽器本機 Demo 沙盒隔離**：
  - 新增 `GET /api/risk/overview`、`/api/risk/cases`、`/api/risk/cases/:id`、`/api/risk/assessments` 供唯讀查閱；所有匿名寫入（`POST/PUT/PATCH/DELETE /api/risk/*`）強制回傳 `403` 保護正式 D1。
  - 前端依嚴格分層（`riskAssessmentRepository` → `riskAssessmentService` → `riskAssessmentStore`）提供獨立瀏覽器 Demo 沙盒（`safesite_risk_demo_sandbox_v1`）與二次確認「重置 Demo 沙盒」。
- [x] **三大業務分頁與互動式 5×5 風險矩陣**：
  - 側邊欄「事前預防」新增「風險評估管理」，同步提升深藍側邊欄文字與群組標題對比度。
  - **風險評估總覽**：4 張動態 KPI、互動式 5×5 熱圖（`R = L × S`，支援改善前／已驗證改善後切換、點擊矩陣格篩選案件、未複評案件獨立警示絕不計入降險）、ECharts 分布長條圖與改善前後比較圖、高風險案件優先表。
  - **案件紀錄**：13 欄位搜尋篩選列表、7 區段完整新增／編輯表單（多危害＋五層控制措施＋新增 V+1 人工重評，絕不依措施數量自動降分）、案件詳情頁改善前後對比與「查詢相關工安法規」一鍵連動既有 AI 法規快查。
  - **矩陣紀錄**：近 4 週風險趨勢圖、歷次評估分布圖、各案件改善前後分數比較表、不可覆蓋歷史時間軸與獨立「新增複評版本 (V+1)」。

## Day 7.5 驗收紀錄
- [x] 自動化測試：`npm run test` 共 **12 份測試檔、134 / 134 項全數通過**（含 Day 7.5 7 項核心驗證 `tests/day75-risk-assessment.spec.ts`、Day 7 15 項、54 題基準集 100%、Day 1~7 全數零回歸）
- [x] `npm run typecheck`、`npm run lint`（0 errors, 0 warnings）、`npm run build`、`worker tsc --noEmit` 全部通過

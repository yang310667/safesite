# SafeSite 開發進度追蹤 (PROGRESS)

最後更新：2026-12-29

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

## Day 9：AI 工安問答品質評測與自動化測試（Day 8 帳號權限暫緩）
- [x] **60 題官方實務工安評測題庫（`worker/scripts/build-day9-eval-bank.mjs` + `worker/data/day9-eval-cases.json`）**：
  - 涵蓋 8 大工安主題精確配額：施工架與工作臺（8）、高處作業與墜落防護（8）、護欄、開口與安全網（6）、梯具、機具與施工安全（6）、承攬商管理與危害告知（8）、教育訓練及人員資格（8）、2027 新制與歷史版本（10）、資料不足、錯誤條號及幻覺測試（6），共 **60 題**（其中 **15 題核心快速回歸**涵蓋第 57 條、第 116 條、第 17 條附表十四、第 11-2 條跨法規時效、高處護欄與安全帶、共同作業義務、已刪除／不存在條號）。
  - 全部標準答案皆依全國法規資料庫與勞動部／職安署官方原文建置（59 題 `MOJ_OFFICIAL_VERIFIED`、1 題涉及掃描 PDF 附表之 `EQ-42` 誠實標註 `PENDING_HUMAN_REVIEW`），絕不使用 AI 生成結果充當標準答案。
- [x] **自動化評測引擎（`worker/src/services/aiEvalEngine.ts`）**：
  - 實作五維度計分與動態權重正規化（A 法規引用 25 / B 數值單位 25 / C 適用條件與例外 20 / D 施行版本 20 / E 清晰度 10 = 100；不適用之維度標為 `null` 並重算其餘權重至 100，絕不白送滿分）。
  - 實作 7 項重大錯誤一票否決制（`FABRICATED_LAW`、`WRONG_ARTICLE_NO`、`NUMERIC_OR_UNIT_ERROR`、`OPERATOR_REVERSED`、`FUTURE_AS_CURRENT`、`MISSING_CRITICAL_CONDITION`、`UNSAFE_APPROVAL`），命中任一項強制判定 `FAIL`；`PENDING_HUMAN_REVIEW` 題目強制回傳 `NEEDS_HUMAN_REVIEW`。
  - 實作有限併發（`concurrency = 2`）、逾時保護、重試上限（`maxRetries = 1`）、P95 回應延遲統計與 OpenAI `gpt-4o-mini` Token 成本估算。
- [x] **D1 結構與防濫用 API（Migration `0013`、`0014` + `worker/src/repositories/aiEvalRepository.ts`）**：
  - 非破壞性新增 `ai_eval_cases`、`ai_eval_runs`（唯讀追加不覆蓋歷史）、`ai_eval_results` 三張表；2 筆模擬演進基線（`is_simulated = 1`）與正式實測結果（`is_simulated = 0`）嚴格隔離。
  - 新增公開唯讀端點 `GET /api/eval/overview`、`/api/eval/cases`、`/api/eval/runs`、`/api/eval/runs/:id`，以及強制通過 `verifyAdminAuth` 保護之 `POST /api/eval/runs/execute`（匿名呼叫實測回傳 HTTP `503`）。
- [x] **前端「AI 品質評測」第 5 分頁（`src/components/regulations/AiEvalQualityTab.vue`）**：
  - 掛載於「工安法規快查」頁內，不新增側邊選單項目；包含品質總覽（預設呈現真實實測，可獨立切換檢視模擬基線與 60 題題庫）、分類正確率橫向長條圖（ECharts）、歷史通過率與重大錯誤趨勢圖、案件明細與 5 維度詳情檢視器、不可覆蓋歷史紀錄列表與受金鑰保護之批次執行控制台。
- [x] **正式線上真實快速回歸實測（`RUN-REAL-QUICK-20261226151210`）與全題庫 60 題稽核**：
  - **線上正式 Worker + D1 + OpenAI `gpt-4o-mini` 15 題核心快速回歸**：**15 / 15 通過（100.0%）**、平均分數 **99.1 / 100**、法規引用正確率 **100.0%**、數值正確率 **100.0%**、重大錯誤 **0 件**、平均回應 **3,492 ms**（P95 **11,325 ms**）、總用量 **20,119 tokens**（估算成本 **$0.004185 USD**），已透過 Migration `0014` 持久化至正式 D1（`is_simulated = 0`）。
  - **全 60 題規則模式完整稽核（誠實揭露非核心題弱點）**：**56 / 60 通過（93.3%）**、**3 題不通過**（`EQ-07` 漏引營造標準第 41 條 5 公尺組配作業主管、`EQ-15` 漏引設施規則第 224 條邊緣防護例外、`EQ-53` 缺 2027 掃描附表一 42 小時數值）、**1 題待人工審核**（`EQ-42`），保留作為後續 RAG 檢索與 PDF OCR 優化依據，絕不放寬評測規則或竄改答案。

## Day 9 驗收紀錄
- [x] 自動化測試：`npm run test` 共 **13 份測試檔、139 / 139 項全數通過**（含 Day 9 5 項核心評測引擎與 60 題庫驗證 `tests/day9-ai-evaluation.spec.ts`、Day 7.5 7 項、Day 7 15 項、Day 4 54 題基準集 100%、Day 1~7.5 零回歸）
- [x] 先完成遠端 D1 完整 SQL 備份，再套用本機與遠端非破壞性 Migration `0013`（68 queries, 198 rows）與 `0014`（16 queries, 48 rows），並部署 Cloudflare Worker（Version `3126b6b6-0b68-46bb-afb8-d3c71ed1fc19`）
- [x] 正式環境 API 驗證：`GET /api/eval/overview` 回傳 60 題庫＋1 筆真實實測（`100%`）＋2 筆隔離模擬基線；`POST /api/eval/runs/execute` 匿名呼叫正確回傳 `503`
- [x] `npm run typecheck`、`npm run lint`（0 errors, 0 warnings）、`npm run build`、`worker tsc --noEmit` 全部通過

---

## Day 10：帳號管理、系統 RBAC 與北／中／南區域登入隔離
- [x] **非破壞性 D1 Migration `0015_auth_rbac_regions.sql`（保留所有既有法規、評測與北區資料）**：
  - 新增 6 張資料表：`regions`（`NORTH` 北區／`CENTRAL` 中區／`SOUTH` 南區）、`roles`（5 級系統角色）、`users`（PBKDF2-HMAC-SHA256 100,000 次迭代加鹽雜湊密碼，禁止明文）、`user_region_assignments`、`sessions`（SHA-256 Token 雜湊、12 小時效期、可即時撤銷）、`auth_audit_logs`。
  - 非破壞性為 `risk_cases` 新增 `region_id`（既有 12 筆歸屬 `NORTH`）並補充中區（`RA-C01`～`RA-C04`）與南區（`RA-S01`～`RA-S04`）示範風險案件與評估版本。
  - 建立獨立安全初始化腳本 `worker/scripts/bootstrap-super-admin.mjs`（正式 `SUPER_ADMIN` 密碼僅由環境變數傳入，絕不寫入前端或 Git）。
- [x] **Cloudflare Worker 認證、帳號管理與後端資料隔離 API**：
  - `GET /api/regions`、`POST /api/auth/login`、`POST /api/auth/logout`、`GET /api/auth/me`、`POST /api/auth/change-password`
  - `GET /api/users`、`POST /api/users`、`PATCH /api/users/:id`、`POST /api/users/:id/reset-password`（管理員不可檢視原密碼；停用或重設密碼立即撤銷所有舊 Session）。
  - `/api/risk/*` 加入後端身分與區域／承攬商強制隔離（`enforceBusinessDataScope`）：區域帳號跨區查詢回傳 `403`、承攬商查他商回傳 `403`、示範帳號存取 `/api/users` 或修改共用密碼回傳 `403`；未帶 Token 之法規問答與既有機制維持與 Flutter APP 100% 相容。
- [x] **全新登入頁面、路由守衛與三區差異化資料**：
  - `src/pages/auth/LoginPage.vue`：一屏完成 RWD 設計，預設「示範登入＋北區」，點擊北／中／南三張區域卡片自動帶入 `demo_north` / `demo_central` / `demo_south`（`SafeSiteDemo123!`）一鍵「進入示範平台」；切換「正式登入」時清空帳密不自動帶入任何正式憑證。
  - `src/router/index.ts`：未登入強制導回 `/login?redirect=...`，重新整理自動呼叫 `/api/auth/me` 驗證有效 Session。
  - `src/mock/regionalSeedFactory.ts`＋`storageRepository.ts`：北區（新竹 Fab-X1）、中區（台中 Fab-C2）、南區（台南 Fab-S3）具備獨立工地、工區、承攬商、人員、PTW、缺失與風險矩陣沙盒隔離。
- [x] **頂部導覽列與「系統設定」帳號管理介面**：
  - `MainLayout.vue` 頂部顯示目前區域、目前工地、示範環境標籤、使用者姓名、系統角色與登出按鈕；Demo 角色視角切換僅於示範環境顯示，不影響正式系統權限。
  - `SettingsPage.vue`＋`AccountManagementTab.vue`：新增帳號管理（僅正式 `SUPER_ADMIN` / `REGION_ADMIN` 可見，含 9 欄位、搜尋、區域／角色篩選、新增／編輯／啟停／重設密碼）、個人資料與修改密碼（驗證原密碼）。

## Day 10 驗收紀錄
- [x] 自動化測試：`npm run test` 共 **14 份測試檔、146 / 146 項全數通過**（含 `tests/day10-auth-rbac-regions.spec.ts` 7 組涵蓋 12 項驗收場景，Day 1～9 全數零回歸）
- [x] 先完成遠端 D1 完整 SQL 備份，再套用本機與遠端非破壞性 Migration `0015`（24 queries, 296 rows written, 2.35 MB）並部署 Cloudflare Worker
- [x] 正式環境 9 項端到端 API 實測全數通過（三區 Demo 一鍵登入、三區風險資料隔離 NORTH=12/CENTRAL=4/SOUTH=4、錯誤密碼 401、停用帳號 403、未登入 401、Demo 帳號拒絕 `/api/users` 403、區域管理員跨區拒絕 403 與本區正常查詢 200、承攬商跨公司拒絕 403、登出後撤銷 401、AI 法規問答與既有 API 相容 200）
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

## Day 9：AI 工安問答品質評測與自動化測試（Day 8 帳號權限暫緩）
- [x] **60 題官方實務工安評測題庫（`worker/scripts/build-day9-eval-bank.mjs` + `worker/data/day9-eval-cases.json`）**：
  - 涵蓋 8 大工安主題精確配額：施工架與工作臺（8）、高處作業與墜落防護（8）、護欄、開口與安全網（6）、梯具、機具與施工安全（6）、承攬商管理與危害告知（8）、教育訓練及人員資格（8）、2027 新制與歷史版本（10）、資料不足、錯誤條號及幻覺測試（6），共 **60 題**（其中 **15 題核心快速回歸**涵蓋第 57 條、第 116 條、第 17 條附表十四、第 11-2 條跨法規時效、高處護欄與安全帶、共同作業義務、已刪除／不存在條號）。
  - 全部標準答案皆依全國法規資料庫與勞動部／職安署官方原文建置（59 題 `MOJ_OFFICIAL_VERIFIED`、1 題涉及掃描 PDF 附表之 `EQ-42` 誠實標註 `PENDING_HUMAN_REVIEW`），絕不使用 AI 生成結果充當標準答案。
- [x] **自動化評測引擎（`worker/src/services/aiEvalEngine.ts`）**：
  - 實作五維度計分與動態權重正規化（A 法規引用 25 / B 數值單位 25 / C 適用條件與例外 20 / D 施行版本 20 / E 清晰度 10 = 100；不適用之維度標為 `null` 並重算其餘權重至 100，絕不白送滿分）。
  - 實作 7 項重大錯誤一票否決制（`FABRICATED_LAW`、`WRONG_ARTICLE_NO`、`NUMERIC_OR_UNIT_ERROR`、`OPERATOR_REVERSED`、`FUTURE_AS_CURRENT`、`MISSING_CRITICAL_CONDITION`、`UNSAFE_APPROVAL`），命中任一項強制判定 `FAIL`；`PENDING_HUMAN_REVIEW` 題目強制回傳 `NEEDS_HUMAN_REVIEW`。
  - 實作有限併發（`concurrency = 2`）、逾時保護、重試上限（`maxRetries = 1`）、P95 回應延遲統計與 OpenAI `gpt-4o-mini` Token 成本估算。
- [x] **D1 結構與防濫用 API（Migration `0013`、`0014` + `worker/src/repositories/aiEvalRepository.ts`）**：
  - 非破壞性新增 `ai_eval_cases`、`ai_eval_runs`（唯讀追加不覆蓋歷史）、`ai_eval_results` 三張表；2 筆模擬演進基線（`is_simulated = 1`）與正式實測結果（`is_simulated = 0`）嚴格隔離。
  - 新增公開唯讀端點 `GET /api/eval/overview`、`/api/eval/cases`、`/api/eval/runs`、`/api/eval/runs/:id`，以及強制通過 `verifyAdminAuth` 保護之 `POST /api/eval/runs/execute`（匿名呼叫實測回傳 HTTP `503`）。
- [x] **前端「AI 品質評測」第 5 分頁（`src/components/regulations/AiEvalQualityTab.vue`）**：
  - 掛載於「工安法規快查」頁內，不新增側邊選單項目；包含品質總覽（預設呈現真實實測，可獨立切換檢視模擬基線與 60 題題庫）、分類正確率橫向長條圖（ECharts）、歷史通過率與重大錯誤趨勢圖、案件明細與 5 維度詳情檢視器、不可覆蓋歷史紀錄列表與受金鑰保護之批次執行控制台。
- [x] **正式線上真實快速回歸實測（`RUN-REAL-QUICK-20261226151210`）與全題庫 60 題稽核**：
  - **線上正式 Worker + D1 + OpenAI `gpt-4o-mini` 15 題核心快速回歸**：**15 / 15 通過（100.0%）**、平均分數 **99.1 / 100**、法規引用正確率 **100.0%**、數值正確率 **100.0%**、重大錯誤 **0 件**、平均回應 **3,492 ms**（P95 **11,325 ms**）、總用量 **20,119 tokens**（估算成本 **$0.004185 USD**），已透過 Migration `0014` 持久化至正式 D1（`is_simulated = 0`）。
  - **全 60 題規則模式完整稽核（誠實揭露非核心題弱點）**：**56 / 60 通過（93.3%）**、**3 題不通過**（`EQ-07` 漏引營造標準第 41 條 5 公尺組配作業主管、`EQ-15` 漏引設施規則第 224 條邊緣防護例外、`EQ-53` 缺 2027 掃描附表一 42 小時數值）、**1 題待人工審核**（`EQ-42`），保留作為後續 RAG 檢索與 PDF OCR 優化依據，絕不放寬評測規則或竄改答案。

## Day 9 驗收紀錄
- [x] 自動化測試：`npm run test` 共 **13 份測試檔、139 / 139 項全數通過**（含 Day 9 5 項核心評測引擎與 60 題庫驗證 `tests/day9-ai-evaluation.spec.ts`、Day 7.5 7 項、Day 7 15 項、Day 4 54 題基準集 100%、Day 1~7.5 零回歸）
- [x] 先完成遠端 D1 完整 SQL 備份，再套用本機與遠端非破壞性 Migration `0013`（68 queries, 198 rows）與 `0014`（16 queries, 48 rows），並部署 Cloudflare Worker（Version `3126b6b6-0b68-46bb-afb8-d3c71ed1fc19`）
- [x] 正式環境 API 驗證：`GET /api/eval/overview` 回傳 60 題庫＋1 筆真實實測（`100%`）＋2 筆隔離模擬基線；`POST /api/eval/runs/execute` 匿名呼叫正確回傳 `503`
- [x] `npm run typecheck`、`npm run lint`（0 errors, 0 warnings）、`npm run build`、`worker tsc --noEmit` 全部通過

---

## Day 10：帳號管理、系統 RBAC 與北／中／南區域登入隔離
- [x] **非破壞性 D1 Migration `0015_auth_rbac_regions.sql`（保留所有既有法規、評測與北區資料）**：
  - 新增 6 張資料表：`regions`（`NORTH` 北區／`CENTRAL` 中區／`SOUTH` 南區）、`roles`（5 級系統角色）、`users`（PBKDF2-HMAC-SHA256 100,000 次迭代加鹽雜湊密碼，禁止明文）、`user_region_assignments`、`sessions`（SHA-256 Token 雜湊、12 小時效期、可即時撤銷）、`auth_audit_logs`。
  - 非破壞性為 `risk_cases` 新增 `region_id`（既有 12 筆歸屬 `NORTH`）並補充中區（`RA-C01`～`RA-C04`）與南區（`RA-S01`～`RA-S04`）示範風險案件與評估版本。
  - 建立獨立安全初始化腳本 `worker/scripts/bootstrap-super-admin.mjs`（正式 `SUPER_ADMIN` 密碼僅由環境變數傳入，絕不寫入前端或 Git）。
- [x] **Cloudflare Worker 認證、帳號管理與後端資料隔離 API**：
  - `GET /api/regions`、`POST /api/auth/login`、`POST /api/auth/logout`、`GET /api/auth/me`、`POST /api/auth/change-password`
  - `GET /api/users`、`POST /api/users`、`PATCH /api/users/:id`、`POST /api/users/:id/reset-password`（管理員不可檢視原密碼；停用或重設密碼立即撤銷所有舊 Session）。
  - `/api/risk/*` 加入後端身分與區域／承攬商強制隔離（`enforceBusinessDataScope`）：區域帳號跨區查詢回傳 `403`、承攬商查他商回傳 `403`、示範帳號存取 `/api/users` 或修改共用密碼回傳 `403`；未帶 Token 之法規問答與既有機制維持與 Flutter APP 100% 相容。
- [x] **全新登入頁面、路由守衛與三區差異化資料**：
  - `src/pages/auth/LoginPage.vue`：一屏完成 RWD 設計，預設「示範登入＋北區」，點擊北／中／南三張區域卡片自動帶入 `demo_north` / `demo_central` / `demo_south`（`SafeSiteDemo123!`）一鍵「進入示範平台」；切換「正式登入」時清空帳密不自動帶入任何正式憑證。
  - `src/router/index.ts`：未登入強制導回 `/login?redirect=...`，重新整理自動呼叫 `/api/auth/me` 驗證有效 Session。
  - `src/mock/regionalSeedFactory.ts`＋`storageRepository.ts`：北區（新竹 Fab-X1）、中區（台中 Fab-C2）、南區（台南 Fab-S3）具備獨立工地、工區、承攬商、人員、PTW、缺失與風險矩陣沙盒隔離。
- [x] **頂部導覽列與「系統設定」帳號管理介面**：
  - `MainLayout.vue` 頂部顯示目前區域、目前工地、示範環境標籤、使用者姓名、系統角色與登出按鈕；Demo 角色視角切換僅於示範環境顯示，不影響正式系統權限。
  - `SettingsPage.vue`＋`AccountManagementTab.vue`：新增帳號管理（僅正式 `SUPER_ADMIN` / `REGION_ADMIN` 可見，含 9 欄位、搜尋、區域／角色篩選、新增／編輯／啟停／重設密碼）、個人資料與修改密碼（驗證原密碼）。

## Day 10 驗收紀錄
- [x] 自動化測試：`npm run test` 共 **14 份測試檔、146 / 146 項全數通過**（含 `tests/day10-auth-rbac-regions.spec.ts` 7 組涵蓋 12 項驗收場景，Day 1～9 全數零回歸）
- [x] 先完成遠端 D1 完整 SQL 備份，再套用本機與遠端非破壞性 Migration `0015`（24 queries, 296 rows written, 2.35 MB）並部署 Cloudflare Worker
- [x] 正式環境 9 項端到端 API 實測全數通過（三區 Demo 一鍵登入、三區風險資料隔離 NORTH=12/CENTRAL=4/SOUTH=4、錯誤密碼 401、停用帳號 403、未登入 401、Demo 帳號拒絕 `/api/users` 403、區域管理員跨區拒絕 403 與本區正常查詢 200、承攬商跨公司拒絕 403、登出後撤銷 401、AI 法規問答與既有 API 相容 200）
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

## Day 9：AI 工安問答品質評測與自動化測試（Day 8 帳號權限暫緩）
- [x] **60 題官方實務工安評測題庫（`worker/scripts/build-day9-eval-bank.mjs` + `worker/data/day9-eval-cases.json`）**：
  - 涵蓋 8 大工安主題精確配額：施工架與工作臺（8）、高處作業與墜落防護（8）、護欄、開口與安全網（6）、梯具、機具與施工安全（6）、承攬商管理與危害告知（8）、教育訓練及人員資格（8）、2027 新制與歷史版本（10）、資料不足、錯誤條號及幻覺測試（6），共 **60 題**（其中 **15 題核心快速回歸**涵蓋第 57 條、第 116 條、第 17 條附表十四、第 11-2 條跨法規時效、高處護欄與安全帶、共同作業義務、已刪除／不存在條號）。
  - 全部標準答案皆依全國法規資料庫與勞動部／職安署官方原文建置（59 題 `MOJ_OFFICIAL_VERIFIED`、1 題涉及掃描 PDF 附表之 `EQ-42` 誠實標註 `PENDING_HUMAN_REVIEW`），絕不使用 AI 生成結果充當標準答案。
- [x] **自動化評測引擎（`worker/src/services/aiEvalEngine.ts`）**：
  - 實作五維度計分與動態權重正規化（A 法規引用 25 / B 數值單位 25 / C 適用條件與例外 20 / D 施行版本 20 / E 清晰度 10 = 100；不適用之維度標為 `null` 並重算其餘權重至 100，絕不白送滿分）。
  - 實作 7 項重大錯誤一票否決制（`FABRICATED_LAW`、`WRONG_ARTICLE_NO`、`NUMERIC_OR_UNIT_ERROR`、`OPERATOR_REVERSED`、`FUTURE_AS_CURRENT`、`MISSING_CRITICAL_CONDITION`、`UNSAFE_APPROVAL`），命中任一項強制判定 `FAIL`；`PENDING_HUMAN_REVIEW` 題目強制回傳 `NEEDS_HUMAN_REVIEW`。
  - 實作有限併發（`concurrency = 2`）、逾時保護、重試上限（`maxRetries = 1`）、P95 回應延遲統計與 OpenAI `gpt-4o-mini` Token 成本估算。
- [x] **D1 結構與防濫用 API（Migration `0013`、`0014` + `worker/src/repositories/aiEvalRepository.ts`）**：
  - 非破壞性新增 `ai_eval_cases`、`ai_eval_runs`（唯讀追加不覆蓋歷史）、`ai_eval_results` 三張表；2 筆模擬演進基線（`is_simulated = 1`）與正式實測結果（`is_simulated = 0`）嚴格隔離。
  - 新增公開唯讀端點 `GET /api/eval/overview`、`/api/eval/cases`、`/api/eval/runs`、`/api/eval/runs/:id`，以及強制通過 `verifyAdminAuth` 保護之 `POST /api/eval/runs/execute`（匿名呼叫實測回傳 HTTP `503`）。
- [x] **前端「AI 品質評測」第 5 分頁（`src/components/regulations/AiEvalQualityTab.vue`）**：
  - 掛載於「工安法規快查」頁內，不新增側邊選單項目；包含品質總覽（預設呈現真實實測，可獨立切換檢視模擬基線與 60 題題庫）、分類正確率橫向長條圖（ECharts）、歷史通過率與重大錯誤趨勢圖、案件明細與 5 維度詳情檢視器、不可覆蓋歷史紀錄列表與受金鑰保護之批次執行控制台。
- [x] **正式線上真實快速回歸實測（`RUN-REAL-QUICK-20261226151210`）與全題庫 60 題稽核**：
  - **線上正式 Worker + D1 + OpenAI `gpt-4o-mini` 15 題核心快速回歸**：**15 / 15 通過（100.0%）**、平均分數 **99.1 / 100**、法規引用正確率 **100.0%**、數值正確率 **100.0%**、重大錯誤 **0 件**、平均回應 **3,492 ms**（P95 **11,325 ms**）、總用量 **20,119 tokens**（估算成本 **$0.004185 USD**），已透過 Migration `0014` 持久化至正式 D1（`is_simulated = 0`）。
  - **全 60 題規則模式完整稽核（誠實揭露非核心題弱點）**：**56 / 60 通過（93.3%）**、**3 題不通過**（`EQ-07` 漏引營造標準第 41 條 5 公尺組配作業主管、`EQ-15` 漏引設施規則第 224 條邊緣防護例外、`EQ-53` 缺 2027 掃描附表一 42 小時數值）、**1 題待人工審核**（`EQ-42`），保留作為後續 RAG 檢索與 PDF OCR 優化依據，絕不放寬評測規則或竄改答案。

## Day 9 驗收紀錄
- [x] 自動化測試：`npm run test` 共 **13 份測試檔、139 / 139 項全數通過**（含 Day 9 5 項核心評測引擎與 60 題庫驗證 `tests/day9-ai-evaluation.spec.ts`、Day 7.5 7 項、Day 7 15 項、Day 4 54 題基準集 100%、Day 1~7.5 零回歸）
- [x] 先完成遠端 D1 完整 SQL 備份，再套用本機與遠端非破壞性 Migration `0013`（68 queries, 198 rows）與 `0014`（16 queries, 48 rows），並部署 Cloudflare Worker（Version `3126b6b6-0b68-46bb-afb8-d3c71ed1fc19`）
- [x] 正式環境 API 驗證：`GET /api/eval/overview` 回傳 60 題庫＋1 筆真實實測（`100%`）＋2 筆隔離模擬基線；`POST /api/eval/runs/execute` 匿名呼叫正確回傳 `503`
- [x] `npm run typecheck`、`npm run lint`（0 errors, 0 warnings）、`npm run build`、`worker tsc --noEmit` 全部通過

---

## Day 10：帳號管理、系統 RBAC 與北／中／南區域登入隔離
- [x] **非破壞性 D1 Migration `0015_auth_rbac_regions.sql`（保留所有既有法規、評測與北區資料）**：
  - 新增 6 張資料表：`regions`（`NORTH` 北區／`CENTRAL` 中區／`SOUTH` 南區）、`roles`（5 級系統角色）、`users`（PBKDF2-HMAC-SHA256 100,000 次迭代加鹽雜湊密碼，禁止明文）、`user_region_assignments`、`sessions`（SHA-256 Token 雜湊、12 小時效期、可即時撤銷）、`auth_audit_logs`。
  - 非破壞性為 `risk_cases` 新增 `region_id`（既有 12 筆歸屬 `NORTH`）並補充中區（`RA-C01`～`RA-C04`）與南區（`RA-S01`～`RA-S04`）示範風險案件與評估版本。
  - 建立獨立安全初始化腳本 `worker/scripts/bootstrap-super-admin.mjs`（正式 `SUPER_ADMIN` 密碼僅由環境變數傳入，絕不寫入前端或 Git）。
- [x] **Cloudflare Worker 認證、帳號管理與後端資料隔離 API**：
  - `GET /api/regions`、`POST /api/auth/login`、`POST /api/auth/logout`、`GET /api/auth/me`、`POST /api/auth/change-password`
  - `GET /api/users`、`POST /api/users`、`PATCH /api/users/:id`、`POST /api/users/:id/reset-password`（管理員不可檢視原密碼；停用或重設密碼立即撤銷所有舊 Session）。
  - `/api/risk/*` 加入後端身分與區域／承攬商強制隔離（`enforceBusinessDataScope`）：區域帳號跨區查詢回傳 `403`、承攬商查他商回傳 `403`、示範帳號存取 `/api/users` 或修改共用密碼回傳 `403`；未帶 Token 之法規問答與既有機制維持與 Flutter APP 100% 相容。
- [x] **全新登入頁面、路由守衛與三區差異化資料**：
  - `src/pages/auth/LoginPage.vue`：一屏完成 RWD 設計，預設「示範登入＋北區」，點擊北／中／南三張區域卡片自動帶入 `demo_north` / `demo_central` / `demo_south`（`SafeSiteDemo123!`）一鍵「進入示範平台」；切換「正式登入」時清空帳密不自動帶入任何正式憑證。
  - `src/router/index.ts`：未登入強制導回 `/login?redirect=...`，重新整理自動呼叫 `/api/auth/me` 驗證有效 Session。
  - `src/mock/regionalSeedFactory.ts`＋`storageRepository.ts`：北區（新竹 Fab-X1）、中區（台中 Fab-C2）、南區（台南 Fab-S3）具備獨立工地、工區、承攬商、人員、PTW、缺失與風險矩陣沙盒隔離。
- [x] **頂部導覽列與「系統設定」帳號管理介面**：
  - `MainLayout.vue` 頂部顯示目前區域、目前工地、示範環境標籤、使用者姓名、系統角色與登出按鈕；Demo 角色視角切換僅於示範環境顯示，不影響正式系統權限。
  - `SettingsPage.vue`＋`AccountManagementTab.vue`：新增帳號管理（僅正式 `SUPER_ADMIN` / `REGION_ADMIN` 可見，含 9 欄位、搜尋、區域／角色篩選、新增／編輯／啟停／重設密碼）、個人資料與修改密碼（驗證原密碼）。

## Day 10 驗收紀錄
- [x] 自動化測試：`npm run test` 共 **14 份測試檔、146 / 146 項全數通過**（含 `tests/day10-auth-rbac-regions.spec.ts` 7 組涵蓋 12 項驗收場景，Day 1～9 全數零回歸）
- [x] 先完成遠端 D1 完整 SQL 備份，再套用本機與遠端非破壞性 Migration `0015`（24 queries, 296 rows written, 2.35 MB）並部署 Cloudflare Worker
- [x] 正式環境 9 項端到端 API 實測全數通過（三區 Demo 一鍵登入、三區風險資料隔離 NORTH=12/CENTRAL=4/SOUTH=4、錯誤密碼 401、停用帳號 403、未登入 401、Demo 帳號拒絕 `/api/users` 403、區域管理員跨區拒絕 403 與本區正常查詢 200、承攬商跨公司拒絕 403、登出後撤銷 401、AI 法規問答與既有 API 相容 200）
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

---

## Day 9：AI 工安問答品質評測與自動化測試（Day 8 帳號權限暫緩）
- [x] **60 題官方實務工安評測題庫（`worker/scripts/build-day9-eval-bank.mjs` + `worker/data/day9-eval-cases.json`）**：
  - 涵蓋 8 大工安主題精確配額：施工架與工作臺（8）、高處作業與墜落防護（8）、護欄、開口與安全網（6）、梯具、機具與施工安全（6）、承攬商管理與危害告知（8）、教育訓練及人員資格（8）、2027 新制與歷史版本（10）、資料不足、錯誤條號及幻覺測試（6），共 **60 題**（其中 **15 題核心快速回歸**涵蓋第 57 條、第 116 條、第 17 條附表十四、第 11-2 條跨法規時效、高處護欄與安全帶、共同作業義務、已刪除／不存在條號）。
  - 全部標準答案皆依全國法規資料庫與勞動部／職安署官方原文建置（59 題 `MOJ_OFFICIAL_VERIFIED`、1 題涉及掃描 PDF 附表之 `EQ-42` 誠實標註 `PENDING_HUMAN_REVIEW`），絕不使用 AI 生成結果充當標準答案。
- [x] **自動化評測引擎（`worker/src/services/aiEvalEngine.ts`）**：
  - 實作五維度計分與動態權重正規化（A 法規引用 25 / B 數值單位 25 / C 適用條件與例外 20 / D 施行版本 20 / E 清晰度 10 = 100；不適用之維度標為 `null` 並重算其餘權重至 100，絕不白送滿分）。
  - 實作 7 項重大錯誤一票否決制（`FABRICATED_LAW`、`WRONG_ARTICLE_NO`、`NUMERIC_OR_UNIT_ERROR`、`OPERATOR_REVERSED`、`FUTURE_AS_CURRENT`、`MISSING_CRITICAL_CONDITION`、`UNSAFE_APPROVAL`），命中任一項強制判定 `FAIL`；`PENDING_HUMAN_REVIEW` 題目強制回傳 `NEEDS_HUMAN_REVIEW`。
  - 實作有限併發（`concurrency = 2`）、逾時保護、重試上限（`maxRetries = 1`）、P95 回應延遲統計與 OpenAI `gpt-4o-mini` Token 成本估算。
- [x] **D1 結構與防濫用 API（Migration `0013`、`0014` + `worker/src/repositories/aiEvalRepository.ts`）**：
  - 非破壞性新增 `ai_eval_cases`、`ai_eval_runs`（唯讀追加不覆蓋歷史）、`ai_eval_results` 三張表；2 筆模擬演進基線（`is_simulated = 1`）與正式實測結果（`is_simulated = 0`）嚴格隔離。
  - 新增公開唯讀端點 `GET /api/eval/overview`、`/api/eval/cases`、`/api/eval/runs`、`/api/eval/runs/:id`，以及強制通過 `verifyAdminAuth` 保護之 `POST /api/eval/runs/execute`（匿名呼叫實測回傳 HTTP `503`）。
- [x] **前端「AI 品質評測」第 5 分頁（`src/components/regulations/AiEvalQualityTab.vue`）**：
  - 掛載於「工安法規快查」頁內，不新增側邊選單項目；包含品質總覽（預設呈現真實實測，可獨立切換檢視模擬基線與 60 題題庫）、分類正確率橫向長條圖（ECharts）、歷史通過率與重大錯誤趨勢圖、案件明細與 5 維度詳情檢視器、不可覆蓋歷史紀錄列表與受金鑰保護之批次執行控制台。
- [x] **正式線上真實快速回歸實測（`RUN-REAL-QUICK-20261226151210`）與全題庫 60 題稽核**：
  - **線上正式 Worker + D1 + OpenAI `gpt-4o-mini` 15 題核心快速回歸**：**15 / 15 通過（100.0%）**、平均分數 **99.1 / 100**、法規引用正確率 **100.0%**、數值正確率 **100.0%**、重大錯誤 **0 件**、平均回應 **3,492 ms**（P95 **11,325 ms**）、總用量 **20,119 tokens**（估算成本 **$0.004185 USD**），已透過 Migration `0014` 持久化至正式 D1（`is_simulated = 0`）。
  - **全 60 題規則模式完整稽核（誠實揭露非核心題弱點）**：**56 / 60 通過（93.3%）**、**3 題不通過**（`EQ-07` 漏引營造標準第 41 條 5 公尺組配作業主管、`EQ-15` 漏引設施規則第 224 條邊緣防護例外、`EQ-53` 缺 2027 掃描附表一 42 小時數值）、**1 題待人工審核**（`EQ-42`），保留作為後續 RAG 檢索與 PDF OCR 優化依據，絕不放寬評測規則或竄改答案。

## Day 9 驗收紀錄
- [x] 自動化測試：`npm run test` 共 **13 份測試檔、139 / 139 項全數通過**（含 Day 9 5 項核心評測引擎與 60 題庫驗證 `tests/day9-ai-evaluation.spec.ts`、Day 7.5 7 項、Day 7 15 項、Day 4 54 題基準集 100%、Day 1~7.5 零回歸）
- [x] 先完成遠端 D1 完整 SQL 備份，再套用本機與遠端非破壞性 Migration `0013`（68 queries, 198 rows）與 `0014`（16 queries, 48 rows），並部署 Cloudflare Worker（Version `3126b6b6-0b68-46bb-afb8-d3c71ed1fc19`）
- [x] 正式環境 API 驗證：`GET /api/eval/overview` 回傳 60 題庫＋1 筆真實實測（`100%`）＋2 筆隔離模擬基線；`POST /api/eval/runs/execute` 匿名呼叫正確回傳 `503`
- [x] `npm run typecheck`、`npm run lint`（0 errors, 0 warnings）、`npm run build`、`worker tsc --noEmit` 全部通過

---

## Day 10：帳號管理、系統 RBAC 與北／中／南區域登入隔離
- [x] **非破壞性 D1 Migration `0015_auth_rbac_regions.sql`（保留所有既有法規、評測與北區資料）**：
  - 新增 6 張資料表：`regions`（`NORTH` 北區／`CENTRAL` 中區／`SOUTH` 南區）、`roles`（5 級系統角色）、`users`（PBKDF2-HMAC-SHA256 100,000 次迭代加鹽雜湊密碼，禁止明文）、`user_region_assignments`、`sessions`（SHA-256 Token 雜湊、12 小時效期、可即時撤銷）、`auth_audit_logs`。
  - 非破壞性為 `risk_cases` 新增 `region_id`（既有 12 筆歸屬 `NORTH`）並補充中區（`RA-C01`～`RA-C04`）與南區（`RA-S01`～`RA-S04`）示範風險案件與評估版本。
  - 建立獨立安全初始化腳本 `worker/scripts/bootstrap-super-admin.mjs`（正式 `SUPER_ADMIN` 密碼僅由環境變數傳入，絕不寫入前端或 Git）。
- [x] **Cloudflare Worker 認證、帳號管理與後端資料隔離 API**：
  - `GET /api/regions`、`POST /api/auth/login`、`POST /api/auth/logout`、`GET /api/auth/me`、`POST /api/auth/change-password`
  - `GET /api/users`、`POST /api/users`、`PATCH /api/users/:id`、`POST /api/users/:id/reset-password`（管理員不可檢視原密碼；停用或重設密碼立即撤銷所有舊 Session）。
  - `/api/risk/*` 加入後端身分與區域／承攬商強制隔離（`enforceBusinessDataScope`）：區域帳號跨區查詢回傳 `403`、承攬商查他商回傳 `403`、示範帳號存取 `/api/users` 或修改共用密碼回傳 `403`；未帶 Token 之法規問答與既有機制維持與 Flutter APP 100% 相容。
- [x] **全新登入頁面、路由守衛與三區差異化資料**：
  - `src/pages/auth/LoginPage.vue`：一屏完成 RWD 設計，預設「示範登入＋北區」，點擊北／中／南三張區域卡片自動帶入 `demo_north` / `demo_central` / `demo_south`（`SafeSiteDemo123!`）一鍵「進入示範平台」；切換「正式登入」時清空帳密不自動帶入任何正式憑證。
  - `src/router/index.ts`：未登入強制導回 `/login?redirect=...`，重新整理自動呼叫 `/api/auth/me` 驗證有效 Session。
  - `src/mock/regionalSeedFactory.ts`＋`storageRepository.ts`：北區（新竹 Fab-X1）、中區（台中 Fab-C2）、南區（台南 Fab-S3）具備獨立工地、工區、承攬商、人員、PTW、缺失與風險矩陣沙盒隔離。
- [x] **頂部導覽列與「系統設定」帳號管理介面**：
  - `MainLayout.vue` 頂部顯示目前區域、目前工地、示範環境標籤、使用者姓名、系統角色與登出按鈕；Demo 角色視角切換僅於示範環境顯示，不影響正式系統權限。
  - `SettingsPage.vue`＋`AccountManagementTab.vue`：新增帳號管理（僅正式 `SUPER_ADMIN` / `REGION_ADMIN` 可見，含 9 欄位、搜尋、區域／角色篩選、新增／編輯／啟停／重設密碼）、個人資料與修改密碼（驗證原密碼）。

## Day 10 驗收紀錄
- [x] 自動化測試：`npm run test` 共 **14 份測試檔、146 / 146 項全數通過**（含 `tests/day10-auth-rbac-regions.spec.ts` 7 組涵蓋 12 項驗收場景，Day 1～9 全數零回歸）
- [x] 先完成遠端 D1 完整 SQL 備份，再套用本機與遠端非破壞性 Migration `0015`（24 queries, 296 rows written, 2.35 MB）並部署 Cloudflare Worker
- [x] 正式環境 9 項端到端 API 實測全數通過（三區 Demo 一鍵登入、三區風險資料隔離 NORTH=12/CENTRAL=4/SOUTH=4、錯誤密碼 401、停用帳號 403、未登入 401、Demo 帳號拒絕 `/api/users` 403、區域管理員跨區拒絕 403 與本區正常查詢 200、承攬商跨公司拒絕 403、登出後撤銷 401、AI 法規問答與既有 API 相容 200）
- [x] `npm run typecheck`、`npm run lint`（0 errors, 0 warnings）、`npm run build`、`worker tsc --noEmit` 全部通過

---

## Day 11：ESG 營建工地安全績效與首頁儀表板重新設計
- [x] **非破壞性 D1 Migration `0016_esg_safety_performance.sql`**：
  - 新增 `esg_performance_targets`（僅收錄公開之 2026 與 2030 目標：千人率 `< 3.7` / `< 3.2`、職災死亡事故 `0 件`、重大職災發生頻率 `< 0.77`，明確標示非國家法規標準且不推算未公布年度）與 `esg_safety_metrics`（2026 全年 12 個月 × 北／中／南三區 × 承攬商明細，共 84 筆虛構模擬示範數據，涵蓋綠／黃／紅／灰四種情境，含中區 `2026-12` 缺漏資料情境與南區模擬死亡事故）。
- [x] **ESG 計算引擎與後端 RBAC API（`esgRepository.ts`、`esgService.ts`、`GET /api/esg/overview`、`GET /api/esg/metrics/:metricCode`）**：
  - 嚴格區分「事件及事故發生千人率（案件數 ÷ 統計人數 × 1,000）」與「重大職災發生頻率（災害人數 ÷ 累計總工時 × 1,000,000）」，死亡事故件數與人數分開紀錄，絕不含一般巡檢缺失，跨月／跨區一律重新彙總原始分子與分母（絕不直接平均比率），分母為 0 顯示「資料不足」（灰燈）。
  - 四色燈號門檻明確標註 80% 黃燈為 SafeSite 自訂示範規則；後端強制驗證區域與承攬商存取權限（跨區／跨公司 `403`，禁止寫入 `403`）。
- [x] **首頁儀表板四區塊重構（`DashboardPage.vue` ＋ `EsgKpiDetailDialog.vue`）**：
  - 第一區塊（免捲動首屏）：三張並排大型 ESG 核心 KPI 卡片（數值、2026／2030 目標、四色燈號、前期變化、內嵌趨勢 Sparkline，點擊開啟完整明細與 4 張分析圖表）。
  - 第二區塊：今日工地安全概況（5 項事前預防領先指標：即時在場人數、今日高風險作業、待改善缺失、逾期未改善、缺失改善完成率）。
  - 第三區塊：AI 工安法規快速問答（含 5 項常用快捷選項）。
  - 第四區塊：2026 月度代表性趨勢圖（含年度目標線與 80% 示範預警線）＋區域安全績效比較表。

## Day 11 驗收紀錄
- [x] 自動化測試：`npm run test` 共 **15 份測試檔、151 / 151 項全數通過**（含 `tests/day11-esg-performance.spec.ts` 5 項核心計算／四燈號／跨區彙總／分母為 0／RBAC 驗證，Day 1～10 全數零回歸）
- [x] 先完成遠端 D1 完整 SQL 備份，再套用本機與遠端非破壞性 Migration `0016`（89 queries, 363 rows written, 2.41 MB）並部署 Cloudflare Worker（Version `1e9458cb-029b-4746-883d-a7c0634fa9f1`）
- [x] `npm run typecheck`、`npm run lint`（0 errors）、`npm run build`、`worker tsc --noEmit` 全部通過

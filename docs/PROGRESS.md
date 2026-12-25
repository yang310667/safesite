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

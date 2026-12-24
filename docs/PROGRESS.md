# SafeSite 開發進度追蹤 (PROGRESS)

最後更新：2026-12-24

## 整體階段進度
- [x] **Day 1 / Phase 1A**：核心安全管理平台（Dashboard、承攬商、人員與證照、PTW、巡檢與缺失閉環、設定、GitHub Pages 部署）
- [x] **Day 2 P0**：半導體建廠管理優化（Progressive Disclosure 首頁與 Action Center、教育訓練與數位技能認證、10 大作業角色資格矩陣與 Qualification Engine、三級安全管理與監工比試算、Schema v1→v2 無損遷移）
- [x] **Day 3 P0 & 雲端部署**：AI 工安法規快查與官方知識庫（Cloudflare Workers + D1、全國法規資料庫官方 XML 匯入 3 部法規 643 條、OpenAI `gpt-4o-mini` 透過 Secret 串接、線上 GitHub Pages 與 Worker 端對端連線）
- [x] **Day 3.1 智慧法規標記與閱讀體驗優化**：規則＋單次 LLM 共用混合標記、後端原文驗證與優先序重疊解決、無 `v-html` 三層視覺標記與 5 模式切換、法規依據快速定位。
- [x] **Day 4 AI 可信度強化與知識庫治理**：
  - **D1 知識庫盤點與治理 Schema（Migration `0004`）**：保留既有 643 條原文與 23 項已驗證規範，升級 `safety_requirements` 支援 `pending` / `approved` / `rejected` / `outdated` 並新增 3 項 `AI_EXTRACTED` 待審核候選；升級 `query_logs` 記錄去識別化查詢、檢索條文、Token 用量、4 類使用者回饋（`HELPFUL` / `NOT_HELPFUL` / `SUSPECTED_ERROR` / `MISSING_CONDITION`）與 90 天保存期限；新增 `regulation_versions`（快照回復）與 `regulation_update_diffs`（版本差異審核佇列）。
  - **四層分層式 RAG 與加強驗證**：意圖辨識（7 大主題、作業／設備／情境／同義詞／4 類歧義澄清）→ 法規來源優先排序（不排除其他適用法規）→ 多因子相關性排序＋自動擴大檢索＋中／阿條號交叉引用＋跨法規多樣性保留 → 單次 LLM 生成＋後端嚴格驗證（新增比較運算子反向攔截與未知法規名稱攔截）。
  - **工安法規知識庫總覽與無 AI 獨立瀏覽**：於 `/#/regulations` 新增「知識庫總覽與條文」頁籤，動態呈現 D1 實時統計、依章節／條號／關鍵字檢索並附智慧數值與關鍵詞標記，支援由 AI 回答直接跳轉。
  - **法規數值人工審核與版本差異回復介面**：於 `/#/regulations` 新增「審核與版本治理（管理員）」頁籤，後端以 Cloudflare Secret `ADMIN_API_TOKEN` 實作 Fail-Closed 驗證（絕不依賴前端角色切換），支援修改並確認／退回／標記 `outdated`、人工確認啟用官方 XML 差異（自動備份快照並將受影響規範轉為 `outdated`）以及一鍵版本回復。
  - **官方 XML 更新檢查腳本與排程**：新增 `worker/scripts/check-moj-updates.mjs` 與每週 Cron Trigger（`0 2 * * 1`），僅檢查差異與清理過期匿名查詢紀錄，絕不自動啟用未驗證新版本。
  - **54 題問答準確率基準測試框架**：`worker/eval/benchmark-cases.ts` + `worker/eval/evaluator.ts` + `tests/day4-eval-benchmark.spec.ts`（含 41 題 `VERIFIED_MOJ_EXACT` 與 13 題標記為 `PENDING_HUMAN_VALIDATION` 的延伸情境，實測改善前後比較由 88.9% 提升至 100.0%）。
- [ ] **暫緩項目（依 Day 4 範圍控管）**：工作證核發流程、每日施工與 TBM 進場連動、PIP 管控、APP／手機專項優化、額外戰情室與統計儀表板、全部法規一次性擴充、向量資料庫、授權企業知識庫匯入。

## Day 4 驗收紀錄
- [x] 遠端與本機 Cloudflare D1 成功套用 Migration `0004`（3 部法規、643 條原文、23 項 `approved`＋3 項 `pending` 規範、20 筆同義詞、3 筆初始版本快照）
- [x] 線上 Cloudflare Worker（版本 `68fddd04`）部署完成並含 Cron Trigger `0 2 * * 1`
- [x] 自動化測試：`npm run test` 共 **63 / 63** 通過（Phase 1A 5 項 + Day 2 P0 5 項 + Day 3 38 項 + Day 3.1 9 項 + Day 4 治理／安全驗證 5 項 + Day 4 54 題基準測試 1 套）
- [x] `npm run typecheck`、`npm run lint`（0 errors, 0 warnings）、`npm run build`、`worker tsc --noEmit` 全數通過

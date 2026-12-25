-- SafeSite Day 5 Phase 1 — Legal Accuracy, Per-Article Effective Dates, Repealed Status & 3-Tier Verification
-- Fixes:
--   1. Per-article effective date & 5-state article_status (active | pending | repealed | historical | unknown)
--   2. Repealed ("（刪除）") articles properly marked repealed/ABOLISHED and excluded from active RAG citations
--   3. Operator & unit corrections on REQ-GUARDRAIL-CLEARANCE (<= 2m prohibition zone, NEVER >= 2m) and REQ-SCAFFOLD-TIE-FRAME (< 9m)
--   4. Honest 3-tier verification_tier separating MOJ_TEXT_MATCHED, AI_EXTRACTED_PENDING, and EHS_HUMAN_VERIFIED

-- 1. Add per-article status and effective date columns to regulation_articles
ALTER TABLE regulation_articles ADD COLUMN article_status TEXT NOT NULL DEFAULT 'active'
  CHECK (article_status IN ('active', 'pending', 'repealed', 'historical', 'unknown'));
ALTER TABLE regulation_articles ADD COLUMN article_effective_date TEXT;
ALTER TABLE regulation_articles ADD COLUMN article_effective_note TEXT NOT NULL DEFAULT '';

-- Sync existing NOT_YET_EFFECTIVE / ABOLISHED / PENDING_CONFIRMATION into article_status
UPDATE regulation_articles
SET article_status = CASE effective_status
  WHEN 'EFFECTIVE' THEN 'active'
  WHEN 'NOT_YET_EFFECTIVE' THEN 'pending'
  WHEN 'ABOLISHED' THEN 'repealed'
  ELSE 'unknown'
END;

-- Mark all deleted ("（刪除）") articles strictly as repealed / ABOLISHED and clear topic_tags
UPDATE regulation_articles
SET article_status = 'repealed',
    effective_status = 'ABOLISHED',
    article_effective_date = NULL,
    article_effective_note = '本條文已刪除或廢止，僅保留歷史條號紀錄，不得作為現行法規依據。',
    topic_tags = '[]'
WHERE trim(replace(replace(full_text, char(10), ''), ' ', '')) IN ('（刪除）', '(刪除)', '（廢止）', '(廢止)', '');

-- Assign exact per-article effective dates ONLY to articles explicitly scoped by MOJ effective_note
-- N0060014: ONLY 第 11-2 條 is postponed to 2027-07-01; other active articles must NOT display 2027-07-01!
UPDATE regulation_articles
SET article_effective_date = '2027-07-01',
    article_effective_note = '一百十五年六月三十日增訂之第 11-2 條，自一百十六年七月一日施行（尚未生效）。'
WHERE id = 'N0060014-11-2';

UPDATE regulations
SET effective_date = NULL
WHERE pcode IN ('N0060014', 'N0060009');

-- N0060009: ONLY 7 articles are postponed to 2027-01-01
UPDATE regulation_articles
SET article_effective_date = '2027-01-01',
    article_effective_note = '一百十五年六月三十日修正之第 21-3、57、116、185-1～185-4 條，自一百十六年一月一日施行（尚未生效）。'
WHERE id IN (
  'N0060009-21-3', 'N0060009-57', 'N0060009-116',
  'N0060009-185-1', 'N0060009-185-2', 'N0060009-185-3', 'N0060009-185-4'
);

-- N0060001: 2025-12-19 amended articles took effect 2026-07-01
UPDATE regulation_articles
SET article_effective_date = '2026-07-01',
    article_effective_note = '一百十四年十二月十九日修正公布，自一百十五年七月一日施行。'
WHERE pcode = 'N0060001'
  AND article_no_normalized IN (
    '2', '6', '9', '15-1', '22', '22-1', '22-2', '22-3', '23', '24', '26', '27', '27-1',
    '32', '39', '40', '41', '43', '44', '45', '46', '48', '49', '51', '51-1'
  );

-- 2. Fix operator & unit wording on structured safety requirements
UPDATE safety_requirements
SET operator = '<=',
    unit = '公尺內禁止堆料、架梯或停放車輛機械',
    updated_at = datetime('now')
WHERE id = 'REQ-GUARDRAIL-CLEARANCE';

UPDATE safety_requirements
SET operator = '<',
    unit = '公尺（框式垂直；水平 8 公尺；單管垂直 5 公尺／水平 5.5 公尺）',
    updated_at = datetime('now')
WHERE id = 'REQ-SCAFFOLD-TIE-FRAME';

-- 3. Add explicit 3-tier verification_tier column to safety_requirements
--    MOJ_TEXT_MATCHED     = 官方法規原文比對通過（系統／匯入比對，不等同工安專業人員人工審核）
--    AI_EXTRACTED_PENDING = AI 自動抽取，待確認
--    EHS_HUMAN_VERIFIED   = 工安專業人員人工審核通過
ALTER TABLE safety_requirements ADD COLUMN verification_tier TEXT NOT NULL DEFAULT 'MOJ_TEXT_MATCHED'
  CHECK (verification_tier IN ('MOJ_TEXT_MATCHED', 'AI_EXTRACTED_PENDING', 'EHS_HUMAN_VERIFIED'));

UPDATE safety_requirements
SET verification_tier = CASE
  WHEN extracted_by = 'AI_EXTRACTED' OR review_status IN ('pending', 'PENDING_REVIEW') THEN 'AI_EXTRACTED_PENDING'
  WHEN verified_by IS NOT NULL AND verified_by != '' AND verified_by != 'MOJ-XML-VERIFIED' AND review_status IN ('approved', 'VERIFIED') THEN 'EHS_HUMAN_VERIFIED'
  ELSE 'MOJ_TEXT_MATCHED'
END;

-- Create index for active status lookups
CREATE INDEX IF NOT EXISTS idx_articles_article_status
  ON regulation_articles(pcode, article_status);

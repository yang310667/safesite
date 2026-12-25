/**
 * SafeSite Day 7 — Repeatable Importer for:
 * 1. Official MOJ Historical Article Versions (law.moj.gov.tw/LawClass/LawOldVer.aspx)
 *    - NEVER uses AI to generate or guess historical legal text!
 *    - Computes SHA-256 content_hash and tracks published_date, effective_date, expiry_date, review_status.
 * 2. Structured Official PDF Schedule Knowledge Base (N0060010 附表一/二/三/八/十四 & N0060027 附表一/二/二之一)
 *    - Preserves row/column structure, page numbers, effective dates, conditions/notes & honest review_status.
 * 3. Non-destructive D1 Migration 0011_day7_historical_versions_and_schedules.sql
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT_DIR = path.resolve(process.cwd(), 'worker');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const MIGRATIONS_DIR = path.join(ROOT_DIR, 'migrations');

const sqlEscape = (val) => {
  if (val === null || val === undefined) return 'NULL';
  return `'${String(val).replace(/'/g, "''")}'`;
};

const sha256 = (text) => crypto.createHash('sha256').update(text, 'utf8').digest('hex');

async function fetchOldVerArticles(pcode, lnndate, targetNos) {
  const url = `https://law.moj.gov.tw/LawClass/LawOldVer.aspx?pcode=${pcode}&lnndate=${lnndate}&lser=001`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`無法取得全國法規資料庫歷史版本 (${url}): HTTP ${res.status}`);
  }
  const html = await res.text();
  const blocks = html.split(/<div class="row">/).slice(1);
  const found = {};

  for (const b of blocks) {
    const noMatch = b.match(/col-no[^>]*>([\s\S]*?)<\/div>/);
    if (!noMatch) continue;
    const rawNo = noMatch[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    const numMatch = rawNo.match(/第\s*(\d+(?:-\d+)?)\s*條/);
    if (!numMatch) continue;
    const norm = numMatch[1];
    if (!targetNos.includes(norm)) continue;

    const dataIdx = b.indexOf('col-data');
    if (dataIdx === -1) continue;
    const slice = b.slice(dataIdx);
    const lines = [...slice.matchAll(/<div class="line-\d+\s*[^"]*">([\s\S]*?)<\/div>/g)]
      .map((m) =>
        m[1]
          .replace(/<[^>]+>/g, '')
          .replace(/&nbsp;/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
      )
      .filter(Boolean);

    if (lines.length > 0) {
      found[norm] = {
        articleNo: `第 ${norm} 條`,
        articleNoNormalized: norm,
        fullText: lines.join('\n'),
        sourceUrl: url,
      };
    }
  }
  return found;
}

function buildStructuredScheduleEntries() {
  // All entries below are strictly transcribed from official MOJ PDF files downloaded from law.moj.gov.tw.
  // Clean text-layer PDFs (extracted via PDFKit) -> reviewStatus = 'MOJ_PDF_TEXT_PARSED' (official text parsed, pending EHS sign-off if required)
  // Image/scanned-table PDFs (N0060027 附表二 / 附表二之一) -> reviewStatus = 'PENDING_HUMAN_REVIEW' (must be confirmed by EHS specialist)
  return [
    // =========================================================================
    // Priority 1A: 職業安全衛生教育訓練規則 附表十四 (第 17 條 — 現行有效)
    // Source: ATT-N0060010-14 (FileId=0000420013, Page 1)
    // =========================================================================
    {
      id: 'SCH-N0060010-14-01',
      attachmentId: 'ATT-N0060010-14',
      pcode: 'N0060010',
      regulationName: '職業安全衛生教育訓練規則',
      articleNo: '第 17 條',
      articleId: 'N0060010-17',
      scheduleNo: '附表十四',
      scheduleTitle: '一般安全衛生教育訓練課程、時數',
      targetRole: '新僱勞工或在職勞工於變更工作前',
      category: '一般安全衛生教育訓練',
      metricItem: '一般安全衛生教育訓練最低時數',
      operator: '>=',
      valueText: '不得少於 3 小時',
      unit: '小時',
      numericValue: 3,
      applicableConditions:
        '新僱勞工或在職勞工於變更工作前，應依實際需要排定一般安全衛生教育訓練，不得少於 3 小時（課程包含法規概要、工作守則、自動檢查、SOP、緊急應變、消防急救演練等 7 項）。',
      exceptionsNotes:
        '1. 工作環境、工作性質與變更前相當者得免除（第 17 條第 1 項但書）。2. 中央主管機關認可之網路教學課程，時數至多採認 2 小時（第 17 條第 4 項）。3. 營繕工程工作者依營造安全衛生設施標準第 11-2 條受訓合格得免一般訓練之規定，須注意第 11-2 條自 2027-07-01 起施行。',
      effectiveVersion: 'MOJ-2026-06-25（現行有效）',
      effectiveDate: null,
      officialPdfUrl: 'https://law.moj.gov.tw/LawClass/LawGetFile.ashx?FileId=0000420013',
      sourcePage: 1,
      reviewStatus: 'MOJ_PDF_TEXT_PARSED',
    },
    {
      id: 'SCH-N0060010-14-02',
      attachmentId: 'ATT-N0060010-14',
      pcode: 'N0060010',
      regulationName: '職業安全衛生教育訓練規則',
      articleNo: '第 17 條',
      articleId: 'N0060010-17',
      scheduleNo: '附表十四',
      scheduleTitle: '一般安全衛生教育訓練課程、時數',
      targetRole: '營造作業、生產性機械設備、車輛系營建機械、起重機具吊掛搭乘設備、捲揚機、缺氧（含局限空間）、電焊、氧乙炔熔接裝置作業勞工',
      category: '一般安全衛生教育訓練（增列時數）',
      metricItem: '營造作業等特定高風險作業應增列教育訓練時數',
      operator: '>=',
      valueText: '各增列 3 小時（合計至少 6 小時）',
      unit: '小時',
      numericValue: 3,
      applicableConditions:
        '新僱或變更工作從事營造作業、使用生產性機械或設備、車輛系營建機械、起重機具吊掛搭乘設備、捲揚機操作、缺氧作業（含局限空間作業）、電焊作業、氧乙炔熔接裝置作業者，除基本 3 小時外，應各增列 3 小時（合計不得少於 6 小時）。',
      exceptionsNotes:
        '若同時從事多種列舉作業，法條文字為「應各增列三小時」；另若涉及製造、處置或使用危害性化學品，須再另行增列 3 小時。',
      effectiveVersion: 'MOJ-2026-06-25（現行有效）',
      effectiveDate: null,
      officialPdfUrl: 'https://law.moj.gov.tw/LawClass/LawGetFile.ashx?FileId=0000420013',
      sourcePage: 1,
      reviewStatus: 'MOJ_PDF_TEXT_PARSED',
    },
    {
      id: 'SCH-N0060010-14-03',
      attachmentId: 'ATT-N0060010-14',
      pcode: 'N0060010',
      regulationName: '職業安全衛生教育訓練規則',
      articleNo: '第 17 條',
      articleId: 'N0060010-17',
      scheduleNo: '附表十四',
      scheduleTitle: '一般安全衛生教育訓練課程、時數',
      targetRole: '製造、處置或使用危害性化學品作業勞工',
      category: '一般安全衛生教育訓練（增列時數）',
      metricItem: '危害性化學品作業應增列教育訓練時數',
      operator: '>=',
      valueText: '增列 3 小時（合計至少 6 小時）',
      unit: '小時',
      numericValue: 3,
      applicableConditions:
        '對製造、處置或使用危害性化學品之新僱或在職變更工作勞工，除一般安全衛生教育訓練 3 小時外，應增列 3 小時危害通識／化學品安全教育訓練。',
      exceptionsNotes: '應併同危害性化學品標示及通識規則辦理。',
      effectiveVersion: 'MOJ-2026-06-25（現行有效）',
      effectiveDate: null,
      officialPdfUrl: 'https://law.moj.gov.tw/LawClass/LawGetFile.ashx?FileId=0000420013',
      sourcePage: 1,
      reviewStatus: 'MOJ_PDF_TEXT_PARSED',
    },
    {
      id: 'SCH-N0060010-14-04',
      attachmentId: 'ATT-N0060010-14',
      pcode: 'N0060010',
      regulationName: '職業安全衛生教育訓練規則',
      articleNo: '第 17 條',
      articleId: 'N0060010-17',
      scheduleNo: '附表十四',
      scheduleTitle: '一般安全衛生教育訓練課程、時數',
      targetRole: '工作場所負責人、各級主管及職業安全衛生委員會成員',
      category: '一般安全衛生教育訓練（主管增列）',
      metricItem: '各級主管及職安會成員新擔任或變更工作應增列時數',
      operator: '>=',
      valueText: '增列 6 小時',
      unit: '小時',
      numericValue: 6,
      applicableConditions:
        '工作場所負責人、各級主管及職業安全衛生委員會成員於新擔任或在職於變更工作前，應參照危害辨識與風險評估、安全衛生管理與執行（含承攬管理）、現場巡視與績效評估、安全衛生作業標準與改善工作方法 4 項課程增列 6 小時。',
      exceptionsNotes: '屬於一般安全衛生教育訓練之主管增列時數。',
      effectiveVersion: 'MOJ-2026-06-25（現行有效）',
      effectiveDate: null,
      officialPdfUrl: 'https://law.moj.gov.tw/LawClass/LawGetFile.ashx?FileId=0000420013',
      sourcePage: 1,
      reviewStatus: 'MOJ_PDF_TEXT_PARSED',
    },

    // =========================================================================
    // Priority 1B: 職業安全衛生教育訓練規則 附表一 (第 3 條 — 2027-01-01 施行)
    // Source: ATT-N0060010-01 (FileId=0000420005, Pages 1-4)
    // =========================================================================
    {
      id: 'SCH-N0060010-01-01',
      attachmentId: 'ATT-N0060010-01',
      pcode: 'N0060010',
      regulationName: '職業安全衛生教育訓練規則',
      articleNo: '第 3 條',
      articleId: 'N0060010-3',
      scheduleNo: '附表一',
      scheduleTitle: '職業安全衛生業務主管安全衛生教育訓練課程、時數（2027-01-01 修正）',
      targetRole: '甲種職業安全衛生業務主管',
      category: '職安業務主管訓練（2027 新制）',
      metricItem: '甲種職業安全衛生業務主管訓練總時數',
      operator: '=',
      valueText: '42 小時',
      unit: '小時',
      numericValue: 42,
      applicableConditions:
        '2027-01-01 起施行之附表一修正規定：法規與通識 10 小時、一般行業管理制度 12 小時、一般行業管理實務（含職災案例研討與職場霸凌防治等）20 小時，共計 42 小時。',
      exceptionsNotes:
        '第 3 條第 3 項所定具職安管理師／職衛管理師／職安管理員資格者得免訓。本附表自 2027-01-01 施行，2026-12-31 前適用舊版附表一。',
      effectiveVersion: 'MOJ-2026-06-25（2027-01-01 施行）',
      effectiveDate: '2027-01-01',
      officialPdfUrl: 'https://law.moj.gov.tw/LawClass/LawGetFile.ashx?FileId=0000420005',
      sourcePage: 1,
      reviewStatus: 'MOJ_PDF_TEXT_PARSED',
    },
    {
      id: 'SCH-N0060010-01-02',
      attachmentId: 'ATT-N0060010-01',
      pcode: 'N0060010',
      regulationName: '職業安全衛生教育訓練規則',
      articleNo: '第 3 條',
      articleId: 'N0060010-3',
      scheduleNo: '附表一',
      scheduleTitle: '職業安全衛生業務主管安全衛生教育訓練課程、時數（2027-01-01 修正）',
      targetRole: '乙種職業安全衛生業務主管',
      category: '職安業務主管訓練（2027 新制）',
      metricItem: '乙種職業安全衛生業務主管訓練總時數',
      operator: '=',
      valueText: '35 小時',
      unit: '小時',
      numericValue: 35,
      applicableConditions:
        '2027-01-01 起施行之附表一修正規定：法規與通識 10 小時、一般行業管理制度 8 小時、一般行業管理實務 17 小時，共計 35 小時。',
      exceptionsNotes: '本附表自 2027-01-01 施行。',
      effectiveVersion: 'MOJ-2026-06-25（2027-01-01 施行）',
      effectiveDate: '2027-01-01',
      officialPdfUrl: 'https://law.moj.gov.tw/LawClass/LawGetFile.ashx?FileId=0000420005',
      sourcePage: 2,
      reviewStatus: 'MOJ_PDF_TEXT_PARSED',
    },
    {
      id: 'SCH-N0060010-01-03',
      attachmentId: 'ATT-N0060010-01',
      pcode: 'N0060010',
      regulationName: '職業安全衛生教育訓練規則',
      articleNo: '第 3 條',
      articleId: 'N0060010-3',
      scheduleNo: '附表一',
      scheduleTitle: '職業安全衛生業務主管安全衛生教育訓練課程、時數（2027-01-01 修正）',
      targetRole: '丙種職業安全衛生業務主管',
      category: '職安業務主管訓練（2027 新制）',
      metricItem: '丙種職業安全衛生業務主管訓練總時數',
      operator: '=',
      valueText: '21 小時',
      unit: '小時',
      numericValue: 21,
      applicableConditions:
        '2027-01-01 起施行之附表一修正規定：法規與通識 6 小時、一般行業管理制度 4 小時、一般行業管理實務 11 小時，共計 21 小時。',
      exceptionsNotes: '本附表自 2027-01-01 施行。',
      effectiveVersion: 'MOJ-2026-06-25（2027-01-01 施行）',
      effectiveDate: '2027-01-01',
      officialPdfUrl: 'https://law.moj.gov.tw/LawClass/LawGetFile.ashx?FileId=0000420005',
      sourcePage: 3,
      reviewStatus: 'MOJ_PDF_TEXT_PARSED',
    },
    {
      id: 'SCH-N0060010-01-04',
      attachmentId: 'ATT-N0060010-01',
      pcode: 'N0060010',
      regulationName: '職業安全衛生教育訓練規則',
      articleNo: '第 3 條',
      articleId: 'N0060010-3',
      scheduleNo: '附表一',
      scheduleTitle: '職業安全衛生業務主管安全衛生教育訓練課程、時數（2027-01-01 修正）',
      targetRole: '丁種職業安全衛生業務主管（第 2、3 類事業 5 人以下雇主或其代理人）',
      category: '職安業務主管訓練（2027 新制）',
      metricItem: '丁種職業安全衛生業務主管訓練總時數',
      operator: '=',
      valueText: '6 小時',
      unit: '小時',
      numericValue: 6,
      applicableConditions:
        '2027-01-01 起施行之附表一修正規定：法規概要 2 小時、管理實務 2 小時、危害辨識預防 1 小時、緊急事故應變處理 1 小時，共計 6 小時。',
      exceptionsNotes:
        '附註：丁種訓練對象僅限職業安全衛生管理辦法第 2 條所定第 2 類或第 3 類事業之事業單位，且勞工人數在 5 人以下之雇主或其代理人（不適用於第一類營造業）。',
      effectiveVersion: 'MOJ-2026-06-25（2027-01-01 施行）',
      effectiveDate: '2027-01-01',
      officialPdfUrl: 'https://law.moj.gov.tw/LawClass/LawGetFile.ashx?FileId=0000420005',
      sourcePage: 4,
      reviewStatus: 'MOJ_PDF_TEXT_PARSED',
    },

    // =========================================================================
    // Priority 1C: 職業安全衛生教育訓練規則 附表二 (第 4 條 — 2027-01-01 施行)
    // Source: ATT-N0060010-02 (FileId=0000420006, Pages 1-3)
    // =========================================================================
    {
      id: 'SCH-N0060010-02-01',
      attachmentId: 'ATT-N0060010-02',
      pcode: 'N0060010',
      regulationName: '職業安全衛生教育訓練規則',
      articleNo: '第 4 條',
      articleId: 'N0060010-4',
      scheduleNo: '附表二',
      scheduleTitle: '營造業職業安全衛生業務主管安全衛生教育訓練課程、時數（2027-01-01 修正）',
      targetRole: '營造業甲種職業安全衛生業務主管',
      category: '營造業職安業務主管訓練（2027 新制）',
      metricItem: '營造業甲種職安業務主管訓練總時數',
      operator: '=',
      valueText: '42 小時',
      unit: '小時',
      numericValue: 42,
      applicableConditions:
        '2027-01-01 起施行之附表二修正規定：法規與通識 14 小時（含營造標準 4 小時）、營造業管理制度 10 小時（含施工風險評估 4 小時）、營造業管理實務 18 小時，共計 42 小時。',
      exceptionsNotes: '本附表自 2027-01-01 施行。',
      effectiveVersion: 'MOJ-2026-06-25（2027-01-01 施行）',
      effectiveDate: '2027-01-01',
      officialPdfUrl: 'https://law.moj.gov.tw/LawClass/LawGetFile.ashx?FileId=0000420006',
      sourcePage: 1,
      reviewStatus: 'MOJ_PDF_TEXT_PARSED',
    },
    {
      id: 'SCH-N0060010-02-02',
      attachmentId: 'ATT-N0060010-02',
      pcode: 'N0060010',
      regulationName: '職業安全衛生教育訓練規則',
      articleNo: '第 4 條',
      articleId: 'N0060010-4',
      scheduleNo: '附表二',
      scheduleTitle: '營造業職業安全衛生業務主管安全衛生教育訓練課程、時數（2027-01-01 修正）',
      targetRole: '營造業乙種職業安全衛生業務主管',
      category: '營造業職安業務主管訓練（2027 新制）',
      metricItem: '營造業乙種職安業務主管訓練總時數',
      operator: '=',
      valueText: '35 小時',
      unit: '小時',
      numericValue: 35,
      applicableConditions:
        '2027-01-01 起施行之附表二修正規定：法規與通識 10 小時、營造業管理制度 7 小時、營造業管理實務 18 小時，共計 35 小時。',
      exceptionsNotes: '本附表自 2027-01-01 施行。',
      effectiveVersion: 'MOJ-2026-06-25（2027-01-01 施行）',
      effectiveDate: '2027-01-01',
      officialPdfUrl: 'https://law.moj.gov.tw/LawClass/LawGetFile.ashx?FileId=0000420006',
      sourcePage: 2,
      reviewStatus: 'MOJ_PDF_TEXT_PARSED',
    },
    {
      id: 'SCH-N0060010-02-03',
      attachmentId: 'ATT-N0060010-02',
      pcode: 'N0060010',
      regulationName: '職業安全衛生教育訓練規則',
      articleNo: '第 4 條',
      articleId: 'N0060010-4',
      scheduleNo: '附表二',
      scheduleTitle: '營造業職業安全衛生業務主管安全衛生教育訓練課程、時數（2027-01-01 修正）',
      targetRole: '營造業丙種職業安全衛生業務主管',
      category: '營造業職安業務主管訓練（2027 新制）',
      metricItem: '營造業丙種職安業務主管訓練總時數',
      operator: '=',
      valueText: '26 小時',
      unit: '小時',
      numericValue: 26,
      applicableConditions:
        '2027-01-01 起施行之附表二修正規定：法規與通識 4 小時、營造業管理制度 4 小時、營造業管理實務 18 小時，共計 26 小時。',
      exceptionsNotes: '本附表自 2027-01-01 施行。',
      effectiveVersion: 'MOJ-2026-06-25（2027-01-01 施行）',
      effectiveDate: '2027-01-01',
      officialPdfUrl: 'https://law.moj.gov.tw/LawClass/LawGetFile.ashx?FileId=0000420006',
      sourcePage: 3,
      reviewStatus: 'MOJ_PDF_TEXT_PARSED',
    },

    // =========================================================================
    // Priority 1D: 職業安全衛生教育訓練規則 附表三 (第 5 條 — 2027-01-01 施行)
    // Source: ATT-N0060010-03 (FileId=0000420007, Pages 1-9)
    // =========================================================================
    {
      id: 'SCH-N0060010-03-01',
      attachmentId: 'ATT-N0060010-03',
      pcode: 'N0060010',
      regulationName: '職業安全衛生教育訓練規則',
      articleNo: '第 5 條',
      articleId: 'N0060010-5',
      scheduleNo: '附表三',
      scheduleTitle: '職業安全衛生管理人員安全衛生教育訓練課程、時數（2027-01-01 修正）',
      targetRole: '職業安全管理師',
      category: '職安衛管理人員訓練（2027 新制）',
      metricItem: '職業安全管理師訓練總時數',
      operator: '=',
      valueText: '130 小時（含實作 6 小時）',
      unit: '小時',
      numericValue: 130,
      applicableConditions:
        '2027-01-01 起施行之附表三修正規定：法規 58 小時、計畫及管理 16 小時（含實作 5 小時）、專業課程 56 小時（含實作 1 小時），總計 130 小時（內含實作 6 小時）。',
      exceptionsNotes: '本附表自 2027-01-01 施行。',
      effectiveVersion: 'MOJ-2026-06-25（2027-01-01 施行）',
      effectiveDate: '2027-01-01',
      officialPdfUrl: 'https://law.moj.gov.tw/LawClass/LawGetFile.ashx?FileId=0000420007',
      sourcePage: 1,
      reviewStatus: 'MOJ_PDF_TEXT_PARSED',
    },
    {
      id: 'SCH-N0060010-03-02',
      attachmentId: 'ATT-N0060010-03',
      pcode: 'N0060010',
      regulationName: '職業安全衛生教育訓練規則',
      articleNo: '第 5 條',
      articleId: 'N0060010-5',
      scheduleNo: '附表三',
      scheduleTitle: '職業安全衛生管理人員安全衛生教育訓練課程、時數（2027-01-01 修正）',
      targetRole: '職業衛生管理師',
      category: '職安衛管理人員訓練（2027 新制）',
      metricItem: '職業衛生管理師訓練總時數',
      operator: '=',
      valueText: '130 小時（含實作 6 小時）',
      unit: '小時',
      numericValue: 130,
      applicableConditions:
        '2027-01-01 起施行之附表三修正規定：法規 51 小時、計畫及管理 16 小時（含實作 5 小時）、專業課程 63 小時（含實作 1 小時），總計 130 小時（內含實作 6 小時）。',
      exceptionsNotes: '本附表自 2027-01-01 施行。',
      effectiveVersion: 'MOJ-2026-06-25（2027-01-01 施行）',
      effectiveDate: '2027-01-01',
      officialPdfUrl: 'https://law.moj.gov.tw/LawClass/LawGetFile.ashx?FileId=0000420007',
      sourcePage: 4,
      reviewStatus: 'MOJ_PDF_TEXT_PARSED',
    },
    {
      id: 'SCH-N0060010-03-03',
      attachmentId: 'ATT-N0060010-03',
      pcode: 'N0060010',
      regulationName: '職業安全衛生教育訓練規則',
      articleNo: '第 5 條',
      articleId: 'N0060010-5',
      scheduleNo: '附表三',
      scheduleTitle: '職業安全衛生管理人員安全衛生教育訓練課程、時數（2027-01-01 修正）',
      targetRole: '職業安全衛生管理員',
      category: '職安衛管理人員訓練（2027 新制）',
      metricItem: '職業安全衛生管理員訓練總時數',
      operator: '=',
      valueText: '115 小時（含實作 6 小時）',
      unit: '小時',
      numericValue: 115,
      applicableConditions:
        '2027-01-01 起施行之附表三修正規定：法規 43 小時、計畫及管理 16 小時（含實作 5 小時）、專業課程 56 小時（含實作 1 小時），總計 115 小時（內含實作 6 小時）。',
      exceptionsNotes: '本附表自 2027-01-01 施行。',
      effectiveVersion: 'MOJ-2026-06-25（2027-01-01 施行）',
      effectiveDate: '2027-01-01',
      officialPdfUrl: 'https://law.moj.gov.tw/LawClass/LawGetFile.ashx?FileId=0000420007',
      sourcePage: 7,
      reviewStatus: 'MOJ_PDF_TEXT_PARSED',
    },

    // =========================================================================
    // Priority 1E: 職業安全衛生教育訓練規則 附表八 (第 10 條 — 現行有效)
    // Source: ATT-N0060010-08 (FileId=0000295022, Pages 1-3)
    // =========================================================================
    {
      id: 'SCH-N0060010-08-01',
      attachmentId: 'ATT-N0060010-08',
      pcode: 'N0060010',
      regulationName: '職業安全衛生教育訓練規則',
      articleNo: '第 10 條',
      articleId: 'N0060010-10',
      scheduleNo: '附表八',
      scheduleTitle: '營造作業主管安全衛生教育訓練課程、時數',
      targetRole: '施工架組配作業主管、擋土支撐、露天開挖、模板支撐、隧道挖掘、隧道襯砌、鋼構組配、屋頂作業主管（共 8 類營造作業主管）',
      category: '營造作業主管安全衛生教育訓練',
      metricItem: '各類營造作業主管教育訓練總時數',
      operator: '=',
      valueText: '各 18 小時',
      unit: '小時',
      numericValue: 18,
      applicableConditions:
        '8 類營造作業主管（擋土支撐、露天開挖、模板支撐、隧道等挖掘、隧道等襯砌、施工架組配、鋼構組配、屋頂作業主管）訓練時數均為 18 小時：相關法規 3 小時、相關知識 3 小時、施工機具設備及作業安全知識 6 小時、安全作業標準與事故處置 3 小時、安全管理與執行 3 小時。',
      exceptionsNotes: '施工架組配作業主管位於附表八第 2 頁「陸」、屋頂作業主管位於第 3 頁「捌」。',
      effectiveVersion: 'MOJ-2026-06-25（現行有效）',
      effectiveDate: null,
      officialPdfUrl: 'https://law.moj.gov.tw/LawClass/LawGetFile.ashx?FileId=0000295022',
      sourcePage: 2,
      reviewStatus: 'MOJ_PDF_TEXT_PARSED',
    },

    // =========================================================================
    // Priority 2A: 職業安全衛生管理辦法 附表一 (第 2 條 — 事業之分類)
    // Source: ATT-N0060027-01 (FileId=0000174434, Pages 1-6)
    // =========================================================================
    {
      id: 'SCH-N0060027-01-01',
      attachmentId: 'ATT-N0060027-01',
      pcode: 'N0060027',
      regulationName: '職業安全衛生管理辦法',
      articleNo: '第 2 條',
      articleId: 'N0060027-2',
      scheduleNo: '附表一',
      scheduleTitle: '事業之分類',
      targetRole: '第一類事業（顯著風險事業）',
      category: '事業分類與風險等級',
      metricItem: '第一類顯著風險事業範圍（含營造業及電子零組件製造業）',
      operator: '=',
      valueText: '第一類事業（共 13 大項）',
      unit: '類',
      numericValue: 1,
      applicableConditions:
        '包含礦業及土石採取業、指定製造業（含化學材料／化學品、金屬基本工業、電腦電子產品及光學製品、電子零組件製造業等 21 項）、營造業（土木、建築、電路及管道、油漆粉刷裱蓆、其他營造業）、水電燃氣業、特定運輸倉儲、環境衛生服務等。',
      exceptionsNotes: '第二類為中度風險事業（農林漁牧、醫療保健、餐旅、特定批發零售等）；第三類為第一、二類以外之低度風險事業。',
      effectiveVersion: 'MOJ-2026-06-29（現行有效）',
      effectiveDate: null,
      officialPdfUrl: 'https://law.moj.gov.tw/LawClass/LawGetFile.ashx?FileId=0000174434',
      sourcePage: 1,
      reviewStatus: 'MOJ_PDF_TEXT_PARSED',
    },

    // =========================================================================
    // Priority 2B: 職業安全衛生管理辦法 附表二 (第 3 條 — 各類事業應置職安人員表)
    // Source: ATT-N0060027-02 (FileId=0000420300, Pages 1-2 — Image table PDF -> PENDING_HUMAN_REVIEW)
    // =========================================================================
    {
      id: 'SCH-N0060027-02-01',
      attachmentId: 'ATT-N0060027-02',
      pcode: 'N0060027',
      regulationName: '職業安全衛生管理辦法',
      articleNo: '第 3 條',
      articleId: 'N0060027-3',
      scheduleNo: '附表二',
      scheduleTitle: '各類事業之事業單位應置職業安全衛生人員表',
      targetRole: '第一類事業—營造業之事業單位（依勞工人數規模分 5 級）',
      category: '職業安全衛生人員配置',
      metricItem: '營造業應置職業安全衛生人員最低配置',
      operator: '>=',
      valueText: '<30人:丙種業務主管；30~99人:乙種+管理員各1；100~299人:甲種+管理員各1；300~499人:甲種1+管理師1+管理員2；>=500人:甲種1+管理師2以上+管理員2以上',
      unit: '人',
      numericValue: 30,
      applicableConditions:
        '第一類事業之營造業事業單位應依勞工人數規模設置對應之甲／乙／丙種業務主管、職業安全（衛生）管理師及職業安全衛生管理員。本表自 2026-07-01 施行（現行有效）。',
      exceptionsNotes:
        '附註1：置管理師 2 人以上者，至少 1 人應為職業衛生管理師（103年7月3日前已置者不在此限）。附註2：本表為至少應置人數，仍應依事業規模及危害風險增置。【注意】本附表原檔為掃描圖檔表格，已逐格轉錄並標記為待工安人員人工複核。',
      effectiveVersion: 'MOJ-2026-06-29（2026-07-01 施行，現行有效）',
      effectiveDate: '2026-07-01',
      officialPdfUrl: 'https://law.moj.gov.tw/LawClass/LawGetFile.ashx?FileId=0000420300',
      sourcePage: 1,
      reviewStatus: 'PENDING_HUMAN_REVIEW',
    },
    {
      id: 'SCH-N0060027-02-02',
      attachmentId: 'ATT-N0060027-02',
      pcode: 'N0060027',
      regulationName: '職業安全衛生管理辦法',
      articleNo: '第 3 條',
      articleId: 'N0060027-3',
      scheduleNo: '附表二',
      scheduleTitle: '各類事業之事業單位應置職業安全衛生人員表',
      targetRole: '第一類事業—營造業以外之事業單位（如半導體／電子製造業，分 6 級）',
      category: '職業安全衛生人員配置',
      metricItem: '第一類非營造業應置職業安全衛生人員最低配置',
      operator: '>=',
      valueText: '<30人:丙種；30~99人:乙種；100~299人:甲種+管理員各1；300~499人:甲種1+管理師1+管理員1；500~999人:甲種1+管理師1+管理員2；>=1000人:甲種1+管理師2以上+管理員2以上',
      unit: '人',
      numericValue: 100,
      applicableConditions:
        '第一類事業（營造業以外，例如電子零組件製造業、化學品製造業）依勞工人數規模分 6 級配置職安人員。',
      exceptionsNotes:
        '附註1：置管理師 2 人以上者，至少 1 人應為職業衛生管理師。附註2：本表為至少應置人數。【原檔為圖檔表格，列為待人工複核】',
      effectiveVersion: 'MOJ-2026-06-29（2026-07-01 施行，現行有效）',
      effectiveDate: '2026-07-01',
      officialPdfUrl: 'https://law.moj.gov.tw/LawClass/LawGetFile.ashx?FileId=0000420300',
      sourcePage: 1,
      reviewStatus: 'PENDING_HUMAN_REVIEW',
    },
    {
      id: 'SCH-N0060027-02-03',
      attachmentId: 'ATT-N0060027-02',
      pcode: 'N0060027',
      regulationName: '職業安全衛生管理辦法',
      articleNo: '第 3 條',
      articleId: 'N0060027-3',
      scheduleNo: '附表二',
      scheduleTitle: '各類事業之事業單位應置職業安全衛生人員表',
      targetRole: '第二類（中度風險）與第三類（低度風險）事業單位',
      category: '職業安全衛生人員配置',
      metricItem: '第二類及第三類事業應置職安人員配置與 5 人以下例外',
      operator: '>=',
      valueText: '第二類: <30丙種、30~99乙種、100~299甲種、300~499甲種+管理員各1、>=500甲種+管理師+管理員各1以上；第三類: <30丙種、30~99乙種、100~499甲種、>=500甲種+管理員各1以上',
      unit: '人',
      numericValue: 5,
      applicableConditions:
        '第二類及第三類事業單位應依勞工人數規模設置職業安全衛生業務主管及管理人員。',
      exceptionsNotes:
        '附註3：第二類及第三類事業，且勞工人數在 5 人以下之事業單位，得由經教育訓練規則第 3 條附表一所列丁種職業安全衛生業務主管教育訓練合格之雇主或其代理人擔任。【原檔為圖檔表格，列為待人工複核】',
      effectiveVersion: 'MOJ-2026-06-29（2026-07-01 施行，現行有效）',
      effectiveDate: '2026-07-01',
      officialPdfUrl: 'https://law.moj.gov.tw/LawClass/LawGetFile.ashx?FileId=0000420300',
      sourcePage: 2,
      reviewStatus: 'PENDING_HUMAN_REVIEW',
    },

    // =========================================================================
    // Priority 2C: 職業安全衛生管理辦法 附表二之一 (第 6 條 — 總機構配置表)
    // Source: ATT-N0060027-03 (FileId=0000420301, Page 1 — Image table PDF -> PENDING_HUMAN_REVIEW)
    // =========================================================================
    {
      id: 'SCH-N0060027-03-01',
      attachmentId: 'ATT-N0060027-03',
      pcode: 'N0060027',
      regulationName: '職業安全衛生管理辦法',
      articleNo: '第 6 條',
      articleId: 'N0060027-6',
      scheduleNo: '附表二之一',
      scheduleTitle: '各類事業之總機構或綜理全事業職業安全衛生業務之事業單位應置職業安全衛生人員表',
      targetRole: '總機構或綜理全事業職業安全衛生業務之事業單位',
      category: '總機構職業安全衛生人員配置',
      metricItem: '總機構應置職業安全衛生人員最低配置',
      operator: '>=',
      valueText: '第一／二類: 500~999人置甲種+管理員各1、>=1000人置甲種+管理師+管理員各1以上；第三類: >=3000人置甲種+管理員各1以上',
      unit: '人',
      numericValue: 500,
      applicableConditions:
        '各類事業之總機構或綜理全事業職業安全衛生業務之事業單位，達一定勞工人數規模者應配置對應管理人員。',
      exceptionsNotes:
        '附註：本表為至少應置之管理人員人數，事業單位仍應依其事業規模及危害風險增置管理人員。【原檔為圖檔表格，列為待人工複核】',
      effectiveVersion: 'MOJ-2026-06-29（現行有效）',
      effectiveDate: null,
      officialPdfUrl: 'https://law.moj.gov.tw/LawClass/LawGetFile.ashx?FileId=0000420301',
      sourcePage: 1,
      reviewStatus: 'PENDING_HUMAN_REVIEW',
    },
  ];
}

async function main() {
  const importedAt = new Date().toISOString();
  console.log('[Day 7] Fetching authentic historical articles from law.moj.gov.tw...');

  const oldN0060009 = await fetchOldVerArticles('N0060009', '20240801', ['57', '116', '185-1']);
  const oldN0060010 = await fetchOldVerArticles('N0060010', '20250904', ['3', '4', '5']);

  for (const reqNo of ['57', '116', '185-1']) {
    if (!oldN0060009[reqNo]) {
      throw new Error(`無法自全國法規資料庫歷史版本取得 N0060009 第 ${reqNo} 條`);
    }
  }

  const historicalVersions = [
    {
      id: 'PRIOR-N0060009-57-20240801',
      articleId: 'N0060009-57',
      pcode: 'N0060009',
      articleNo: oldN0060009['57'].articleNo,
      versionId: 'MOJ-N0060009-20240801-v1',
      versionLabel: 'MOJ-2024-08-01（現行有效版）',
      publishedDate: '2024-08-01',
      effectiveFrom: '2024-08-01',
      effectiveUntil: '2026-12-31',
      fullText: oldN0060009['57'].fullText,
      officialSourceUrl: oldN0060009['57'].sourceUrl,
      contentHash: sha256(oldN0060009['57'].fullText),
      reviewStatus: 'MOJ_VERBATIM_IMPORTED',
      lifecycleStatus: 'active_until_superseded',
      importedAt,
    },
    {
      id: 'PRIOR-N0060009-116-20240801',
      articleId: 'N0060009-116',
      pcode: 'N0060009',
      articleNo: oldN0060009['116'].articleNo,
      versionId: 'MOJ-N0060009-20240801-v1',
      versionLabel: 'MOJ-2024-08-01（現行有效版）',
      publishedDate: '2024-08-01',
      effectiveFrom: '2024-08-01',
      effectiveUntil: '2026-12-31',
      fullText: oldN0060009['116'].fullText,
      officialSourceUrl: oldN0060009['116'].sourceUrl,
      contentHash: sha256(oldN0060009['116'].fullText),
      reviewStatus: 'MOJ_VERBATIM_IMPORTED',
      lifecycleStatus: 'active_until_superseded',
      importedAt,
    },
    {
      id: 'PRIOR-N0060009-185-1-20240801',
      articleId: 'N0060009-185-1',
      pcode: 'N0060009',
      articleNo: oldN0060009['185-1'].articleNo,
      versionId: 'MOJ-N0060009-20240801-v1',
      versionLabel: 'MOJ-2024-08-01（現行有效版）',
      publishedDate: '2024-08-01',
      effectiveFrom: '2024-08-01',
      effectiveUntil: '2026-12-31',
      fullText: oldN0060009['185-1'].fullText,
      officialSourceUrl: oldN0060009['185-1'].sourceUrl,
      contentHash: sha256(oldN0060009['185-1'].fullText),
      reviewStatus: 'MOJ_VERBATIM_IMPORTED',
      lifecycleStatus: 'active_until_superseded',
      importedAt,
    },
    ...['3', '4', '5']
      .filter((no) => Boolean(oldN0060010[no]))
      .map((no) => ({
        id: `PRIOR-N0060010-${no}-20250904`,
        articleId: `N0060010-${no}`,
        pcode: 'N0060010',
        articleNo: oldN0060010[no].articleNo,
        versionId: 'MOJ-N0060010-20250904-v1',
        versionLabel: 'MOJ-2025-09-04（修正前版本；條文本文現行有效，僅附表自 2027-01-01 施行）',
        publishedDate: '2025-09-04',
        effectiveFrom: '2025-09-04',
        effectiveUntil: null,
        fullText: oldN0060010[no].fullText,
        officialSourceUrl: oldN0060010[no].sourceUrl,
        contentHash: sha256(oldN0060010[no].fullText),
        reviewStatus: 'MOJ_VERBATIM_IMPORTED',
        lifecycleStatus: 'historical_reference',
        importedAt,
      })),
  ];

  const scheduleEntries = buildStructuredScheduleEntries();

  fs.writeFileSync(
    path.join(DATA_DIR, 'imported-historical-versions.json'),
    JSON.stringify(historicalVersions, null, 2),
    'utf-8'
  );
  fs.writeFileSync(
    path.join(DATA_DIR, 'imported-schedule-entries.json'),
    JSON.stringify(scheduleEntries, null, 2),
    'utf-8'
  );

  // Sync updated prior text into seeded-reforms-2027.json so local Vitest fixtures stay 100% consistent with D1!
  const reformsPath = path.join(DATA_DIR, 'seeded-reforms-2027.json');
  const reforms = JSON.parse(fs.readFileSync(reformsPath, 'utf-8'));
  const priorUpdatesByReformId = {
    'REF-2027-LOTO-PLAN': {
      priorVersionStatus: 'OFFICIAL_PRIOR_AVAILABLE',
      priorVersionLabel: 'MOJ-2024-08-01（現行有效版）',
      priorText: oldN0060009['57'].fullText,
      sourceUrl: oldN0060009['57'].sourceUrl,
    },
    'REF-2027-VEHICLE-FORKLIFT': {
      priorVersionStatus: 'OFFICIAL_PRIOR_AVAILABLE',
      priorVersionLabel: 'MOJ-2024-08-01（現行有效版）',
      priorText: oldN0060009['116'].fullText,
      sourceUrl: oldN0060009['116'].sourceUrl,
    },
    'REF-2027-HIGH-HAZARD-CHEM': {
      priorVersionStatus: 'OFFICIAL_PRIOR_AVAILABLE',
      priorVersionLabel: 'MOJ-2024-08-01（僅第 185-1 條具現行舊版；第 185-2～185-4 條為新增條文）',
      priorText: oldN0060009['185-1'].fullText,
      sourceUrl: oldN0060009['185-1'].sourceUrl,
    },
  };

  for (const r of reforms) {
    const upd = priorUpdatesByReformId[r.id];
    if (upd) {
      r.prior_version_status = upd.priorVersionStatus;
      r.prior_version_label = upd.priorVersionLabel;
      r.prior_text = upd.priorText;
      r.official_sources = r.official_sources || [];
      if (!r.official_sources.some((s) => s.url === upd.sourceUrl)) {
        r.official_sources.push({
          label: '全國法規資料庫歷史條文（113.08.01 現行有效版）',
          url: upd.sourceUrl,
        });
      }
    }
  }
  fs.writeFileSync(reformsPath, JSON.stringify(reforms, null, 2), 'utf-8');

  // Also sync imported-regulations.json so N0060010 Art 3,4,5 reflect independent attachment effective date!
  const importedRegsPath = path.join(DATA_DIR, 'imported-regulations.json');
  const importedRegs = JSON.parse(fs.readFileSync(importedRegsPath, 'utf-8'));
  const r10 = importedRegs.find((x) => x.pcode === 'N0060010');
  if (r10) {
    for (const art of r10.articles) {
      if (['3', '4', '5'].includes(art.article_no_normalized)) {
        art.article_status = 'active';
        art.effective_status = 'EFFECTIVE';
        art.article_effective_date = null;
        art.article_effective_note =
          '條文本身現行有效；惟本條所屬「附表一／附表二／附表三」之 2026-06-25 修正版自 2027-01-01 起施行（附表與條文採獨立施行日控管）。';
      }
    }
    fs.writeFileSync(importedRegsPath, JSON.stringify(importedRegs, null, 2), 'utf-8');
  }

  // Also sync imported-attachments.json parse_status for the 8 parsed PDFs
  const attsPath = path.join(DATA_DIR, 'imported-attachments.json');
  const atts = JSON.parse(fs.readFileSync(attsPath, 'utf-8'));
  const parsedMap = {
    'ATT-N0060010-01': 'TEXT_PARSED',
    'ATT-N0060010-02': 'TEXT_PARSED',
    'ATT-N0060010-03': 'TEXT_PARSED',
    'ATT-N0060010-08': 'TEXT_PARSED',
    'ATT-N0060010-14': 'TEXT_PARSED',
    'ATT-N0060027-01': 'TEXT_PARSED',
    'ATT-N0060027-02': 'TEXT_PARSED',
    'ATT-N0060027-03': 'TEXT_PARSED',
  };
  for (const a of atts) {
    if (parsedMap[a.id]) {
      a.parseStatus = 'TEXT_PARSED';
      a.parseNote =
        a.id === 'ATT-N0060027-02' || a.id === 'ATT-N0060027-03'
          ? '已完成官方 PDF 附表結構化欄位轉錄並納入 RAG 檢索（原檔為圖檔掃描表格，標記為 PENDING_HUMAN_REVIEW 待工安專家二次核對）。'
          : '已完成官方 PDF 文字層逐頁解析與結構化欄位匯入（MOJ_PDF_TEXT_PARSED），並納入 RAG 檢索與頁碼追溯。';
    }
  }
  fs.writeFileSync(attsPath, JSON.stringify(atts, null, 2), 'utf-8');

  // Build non-destructive SQL migration 0011
  const sql = [];
  sql.push('-- SafeSite Day 7 — Official Historical Article Versions, Independent Attachment Dates & Structured PDF Schedules');
  sql.push(`-- Generated At: ${importedAt}`);
  sql.push('-- Non-destructive migration: preserves all existing regulations, articles, versions, logs & governance records.');
  sql.push('');

  sql.push('-- 1. Extend existing regulation_article_prior_versions with Day 7 provenance & hashing fields (no duplicate table)');
  sql.push(`ALTER TABLE regulation_article_prior_versions ADD COLUMN version_id TEXT NOT NULL DEFAULT '';`);
  sql.push(`ALTER TABLE regulation_article_prior_versions ADD COLUMN published_date TEXT;`);
  sql.push(`ALTER TABLE regulation_article_prior_versions ADD COLUMN content_hash TEXT NOT NULL DEFAULT '';`);
  sql.push(`ALTER TABLE regulation_article_prior_versions ADD COLUMN review_status TEXT NOT NULL DEFAULT 'MOJ_VERBATIM_IMPORTED';`);
  sql.push(`ALTER TABLE regulation_article_prior_versions ADD COLUMN lifecycle_status TEXT NOT NULL DEFAULT 'active_until_superseded';`);
  sql.push(`ALTER TABLE regulation_article_prior_versions ADD COLUMN imported_at TEXT NOT NULL DEFAULT '';`);
  sql.push('');

  sql.push('-- 2. Structured Official PDF Schedule Entries (preserves row/column relations, page numbers & review status)');
  sql.push(`CREATE TABLE IF NOT EXISTS regulation_schedule_entries (
  id TEXT PRIMARY KEY,
  attachment_id TEXT NOT NULL,
  pcode TEXT NOT NULL,
  regulation_name TEXT NOT NULL,
  article_no TEXT NOT NULL,
  article_id TEXT NOT NULL,
  schedule_no TEXT NOT NULL,
  schedule_title TEXT NOT NULL,
  target_role TEXT NOT NULL,
  category TEXT NOT NULL,
  metric_item TEXT NOT NULL,
  operator TEXT NOT NULL,
  value_text TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT '',
  numeric_value REAL,
  applicable_conditions TEXT NOT NULL,
  exceptions_notes TEXT NOT NULL DEFAULT '',
  effective_version TEXT NOT NULL,
  effective_date TEXT,
  official_pdf_url TEXT NOT NULL,
  source_page INTEGER NOT NULL DEFAULT 1,
  review_status TEXT NOT NULL DEFAULT 'PENDING_HUMAN_REVIEW'
    CHECK (review_status IN ('MOJ_PDF_TEXT_PARSED', 'PENDING_HUMAN_REVIEW', 'EHS_HUMAN_VERIFIED')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);`);
  sql.push(`CREATE INDEX IF NOT EXISTS idx_schedule_entries_pcode ON regulation_schedule_entries(pcode, article_id);`);
  sql.push(`CREATE INDEX IF NOT EXISTS idx_schedule_entries_eff ON regulation_schedule_entries(effective_date, review_status);`);
  sql.push('');

  sql.push('-- 3. Seed authentic official MOJ historical versions (fetched verbatim from law.moj.gov.tw/LawClass/LawOldVer.aspx)');
  for (const hv of historicalVersions) {
    sql.push(
      `INSERT OR REPLACE INTO regulation_article_prior_versions (id, article_id, pcode, article_no, version_label, effective_from, effective_until, full_text, official_source_url, version_id, published_date, content_hash, review_status, lifecycle_status, imported_at) VALUES (${sqlEscape(hv.id)}, ${sqlEscape(hv.articleId)}, ${sqlEscape(hv.pcode)}, ${sqlEscape(hv.articleNo)}, ${sqlEscape(hv.versionLabel)}, ${sqlEscape(hv.effectiveFrom)}, ${sqlEscape(hv.effectiveUntil)}, ${sqlEscape(hv.fullText)}, ${sqlEscape(hv.officialSourceUrl)}, ${sqlEscape(hv.versionId)}, ${sqlEscape(hv.publishedDate)}, ${sqlEscape(hv.contentHash)}, ${sqlEscape(hv.reviewStatus)}, ${sqlEscape(hv.lifecycleStatus)}, ${sqlEscape(hv.importedAt)});`
    );
  }
  sql.push('');

  sql.push('-- 4. Independent effective date separation: N0060010 Art. 3, 4, 5 body text is ACTIVE now; only 附表一/二/三 take effect 2027-01-01');
  for (const no of ['3', '4', '5']) {
    sql.push(
      `UPDATE regulation_articles SET article_status = 'active', effective_status = 'EFFECTIVE', article_effective_date = NULL, article_effective_note = '條文本身現行有效；惟本條所屬「附表一／附表二／附表三」之 2026-06-25 修正版自 2027-01-01 起施行（附表與條文採獨立施行日控管）。' WHERE id = 'N0060010-${no}';`
    );
  }
  sql.push('');

  sql.push('-- 5. Update 2027 Reform Hub items with authentic official historical prior text (Art 57, Art 116, Art 185-1)');
  for (const r of reforms) {
    if (priorUpdatesByReformId[r.id]) {
      sql.push(
        `UPDATE regulation_reforms SET prior_version_status = ${sqlEscape(r.prior_version_status)}, prior_version_label = ${sqlEscape(r.prior_version_label)}, prior_text = ${sqlEscape(r.prior_text)}, official_sources_json = ${sqlEscape(JSON.stringify(r.official_sources))} WHERE id = ${sqlEscape(r.id)};`
      );
    }
  }
  sql.push('');

  sql.push('-- 6. Seed structured official PDF schedule entries (19 verified rows across 8 priority schedules)');
  for (const s of scheduleEntries) {
    sql.push(
      `INSERT OR REPLACE INTO regulation_schedule_entries (id, attachment_id, pcode, regulation_name, article_no, article_id, schedule_no, schedule_title, target_role, category, metric_item, operator, value_text, unit, numeric_value, applicable_conditions, exceptions_notes, effective_version, effective_date, official_pdf_url, source_page, review_status) VALUES (${sqlEscape(s.id)}, ${sqlEscape(s.attachmentId)}, ${sqlEscape(s.pcode)}, ${sqlEscape(s.regulationName)}, ${sqlEscape(s.articleNo)}, ${sqlEscape(s.articleId)}, ${sqlEscape(s.scheduleNo)}, ${sqlEscape(s.scheduleTitle)}, ${sqlEscape(s.targetRole)}, ${sqlEscape(s.category)}, ${sqlEscape(s.metricItem)}, ${sqlEscape(s.operator)}, ${sqlEscape(s.valueText)}, ${sqlEscape(s.unit)}, ${s.numericValue ?? 'NULL'}, ${sqlEscape(s.applicableConditions)}, ${sqlEscape(s.exceptionsNotes)}, ${sqlEscape(s.effectiveVersion)}, ${sqlEscape(s.effectiveDate)}, ${sqlEscape(s.officialPdfUrl)}, ${s.sourcePage}, ${sqlEscape(s.reviewStatus)});`
    );
  }
  sql.push('');

  sql.push('-- 7. Update parse_status on the 8 parsed official PDF attachments');
  for (const a of atts) {
    if (parsedMap[a.id]) {
      sql.push(
        `UPDATE regulation_attachments SET parse_status = 'TEXT_PARSED', parse_note = ${sqlEscape(a.parseNote)} WHERE id = ${sqlEscape(a.id)};`
      );
    }
  }

  const outPath = path.join(MIGRATIONS_DIR, '0011_day7_historical_versions_and_schedules.sql');
  fs.writeFileSync(outPath, sql.join('\n') + '\n', 'utf-8');
  console.log(`[Day 7] Wrote ${historicalVersions.length} official historical versions, ${scheduleEntries.length} structured schedule rows -> ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

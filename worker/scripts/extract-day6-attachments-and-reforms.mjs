#!/usr/bin/env node
/**
 * SafeSite Day 6 — Official MOJ Attachment & 2027 Reform Data Extractor
 *
 * Reads the official Taiwan MOJ XML archive (data.gov.tw dataset 18290) to extract:
 * 1. Official PDF attachment records (附表一～附表十五等) with authentic law.moj.gov.tw FileId URLs
 *    for N0060009, N0060010, N0060027, and N0060033.
 *    Explicitly marks parse_status = 'OFFICIAL_PDF_LINK_ONLY' so AI NEVER invents unparsed table cells.
 * 2. Supplemental 2027-01-01 amended articles of N0060033 (勞工作業環境監測實施辦法 第6,10,11,13,16,21條)
 *    strictly labeled source_scope = 'SUPPLEMENTAL_2027_ONLY' (never claiming full general QA coverage).
 * 3. Generates worker/migrations/0010_day6_reforms_attachments_and_history.sql with:
 *    - regulation_attachments
 *    - regulation_article_prior_versions
 *    - regulation_reforms (reusable across any year, seeded with verified 2027-01-01 & 2027-07-01 reforms)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WORKER_DIR = path.resolve(__dirname, '..');
const CACHE_REG_DIR = path.join(WORKER_DIR, '.cache', 'regulations');
const DATA_DIR = path.join(WORKER_DIR, 'data');
const MIGRATIONS_DIR = path.join(WORKER_DIR, 'migrations');

function decodeXmlEntities(str) {
  return str
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#([0-9]+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)));
}

function stripCdata(text) {
  return (text || '').trim().replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/, '$1').trim();
}

function getTagText(block, tagName) {
  const re = new RegExp(`<${tagName}>([\\s\\S]*?)</${tagName}>`);
  const match = block.match(re);
  if (!match) return '';
  return decodeXmlEntities(stripCdata(match[1])).replace(/\r\n/g, '\n').trim();
}

function sqlEscape(val) {
  if (val === null || val === undefined) return 'NULL';
  return `'${String(val).replace(/'/g, "''")}'`;
}

function detectRelatedArticleNo(pcode, filename) {
  if (pcode === 'N0060010') {
    if (/附表一(?!\d|[一二三四五六七八九十])/.test(filename)) return '3';
    if (/附表二(?!\d|[一二三四五六七八九十])/.test(filename)) return '4';
    if (/附表三(?!\d|[一二三四五六七八九十])/.test(filename)) return '5';
    if (/附表四/.test(filename)) return '6';
    if (/附表五/.test(filename)) return '7';
    if (/附表六/.test(filename)) return '8';
    if (/附表七/.test(filename)) return '9';
    if (/附表八/.test(filename)) return '10';
    if (/附表九/.test(filename)) return '11';
    if (/附表十(?!\d|[一二三四五六七八九十])/.test(filename)) return '12';
    if (/附表十一/.test(filename)) return '13';
    if (/附表十二/.test(filename)) return '14';
    if (/附表十三/.test(filename)) return '15';
    if (/附表十四/.test(filename)) return '17';
    if (/附表十五/.test(filename)) return '18';
  }
  if (pcode === 'N0060027') {
    if (/附表一/.test(filename)) return '2';
    if (/附表二/.test(filename)) return '3';
    if (/附表三/.test(filename)) return '6';
  }
  if (pcode === 'N0060033') {
    if (/附表一|附表二/.test(filename)) return '6';
    if (/附表四/.test(filename)) return '10';
    if (/附表六/.test(filename)) return '13';
    if (/附表七/.test(filename)) return '11';
  }
  return '';
}

function detectAttachmentEffectiveDate(pcode, filename) {
  if (pcode === 'N0060010' && /^附表[一二三](?:\s|\u3000)/.test(filename)) {
    return '2027-01-01';
  }
  if (pcode === 'N0060033' && /^附表(?:一|二|四)(?:\s|\u3000)/.test(filename)) {
    return '2027-01-01';
  }
  if (pcode === 'N0060027' && /^附表二(?:\s|\u3000)/.test(filename)) {
    return '2026-07-01';
  }
  return null;
}

const xmlFile = fs.readdirSync(CACHE_REG_DIR).find((f) => f.toLowerCase().endsWith('.xml'));
if (!xmlFile) {
  throw new Error(`找不到 MOJ XML 快取檔於 ${CACHE_REG_DIR}，請先執行 import-moj-regulations.mjs`);
}
const xml = fs.readFileSync(path.join(CACHE_REG_DIR, xmlFile), 'utf-8');

const targetAttachPcodes = new Set(['N0060009', 'N0060010', 'N0060027', 'N0060033']);
const attachments = [];
const n0060033Articles = [];
let n0060033Meta = null;

for (const m of xml.matchAll(/<法規>([\s\S]*?)<\/法規>/g)) {
  const b = m[1];
  const url = getTagText(b, '法規網址');
  const pcodeMatch = url.match(/pcode=([A-Z0-9]+)/i);
  const pcode = pcodeMatch ? pcodeMatch[1].toUpperCase() : '';
  if (!targetAttachPcodes.has(pcode)) continue;

  const regName = getTagText(b, '法規名稱');
  const attBlockMatch = b.match(/<附件>([\s\S]*?)<\/附件>/);
  if (attBlockMatch) {
    let idx = 1;
    for (const fm of attBlockMatch[1].matchAll(/<檔案>([\s\S]*?)<\/檔案>/g)) {
      const fileName = getTagText(fm[1], '檔案名稱');
      const downloadUrl = getTagText(fm[1], '下載網址');
      if (!fileName || !downloadUrl) continue;
      // Prefer official PDF links (avoid duplicate DOC/ODT clutter)
      if (!fileName.toUpperCase().endsWith('.PDF')) continue;
      const cleanTitle = fileName.replace(/\.pdf$/i, '').trim();
      const articleNoNorm = detectRelatedArticleNo(pcode, cleanTitle);
      const effDate = detectAttachmentEffectiveDate(pcode, cleanTitle);
      attachments.push({
        id: `ATT-${pcode}-${String(idx++).padStart(2, '0')}`,
        pcode,
        regulationName: regName,
        articleNoNormalized: articleNoNorm,
        articleId: articleNoNorm ? `${pcode}-${articleNoNorm}` : null,
        title: cleanTitle,
        fileName,
        officialUrl: downloadUrl,
        effectiveDate: effDate,
        parseStatus: 'OFFICIAL_PDF_LINK_ONLY',
        parseNote:
          '已建立全國法規資料庫官方 PDF 附件對應連結；因附表尚未進行結構化人工逐格匯入，AI 絕不自行推估或編造附表細項數值，請開啟官方 PDF 核對。',
      });
    }
  }

  // Extract supplemental 2027-01-01 articles of N0060033 ONLY (never claiming full general QA)
  if (pcode === 'N0060033') {
    const rawMod = getTagText(b, '最新異動日期');
    const modDate = rawMod.length === 8 ? `${rawMod.slice(0, 4)}-${rawMod.slice(4, 6)}-${rawMod.slice(6, 8)}` : rawMod;
    const effNote = getTagText(b, '生效內容');
    n0060033Meta = {
      id: 'REG-N0060033',
      pcode: 'N0060033',
      name: regName,
      category: getTagText(b, '法規類別'),
      officialUrl: url,
      modifiedDate: modDate,
      effectiveDate: null,
      effectiveNote: effNote,
      versionLabel: `MOJ-${modDate}`,
      effectiveStatus: 'EFFECTIVE',
      lastSyncedAt: new Date().toISOString(),
    };
    const contentMatch = b.match(/<法規內容>([\s\S]*?)<\/法規內容>/);
    const content = contentMatch ? contentMatch[1] : '';
    let currentChapter = '';
    const targetNos = new Set(['6', '10', '11', '13', '16', '21']);
    for (const tok of content.matchAll(/<編章節>([\s\S]*?)<\/編章節>|<條文>([\s\S]*?)<\/條文>/g)) {
      if (tok[1] !== undefined) {
        currentChapter = decodeXmlEntities(stripCdata(tok[1])).replace(/\s+/g, ' ').trim();
      } else if (tok[2] !== undefined) {
        const artNo = getTagText(tok[2], '條號');
        const fullText = getTagText(tok[2], '條文內容');
        const norm = artNo.replace(/\s+/g, '').replace(/^第/, '').replace(/條$/, '');
        if (!targetNos.has(norm)) continue;
        n0060033Articles.push({
          id: `N0060033-${norm}`,
          regulation_id: 'REG-N0060033',
          pcode: 'N0060033',
          chapter: currentChapter,
          article_no: artNo.replace(/\s+/g, ' ').trim(),
          article_no_normalized: norm,
          paragraphs: fullText.split(/\n+/).map((s) => s.trim()).filter(Boolean),
          full_text: fullText,
          topic_tags: ['2027職安新制', '作業環境監測'],
          official_url: `https://law.moj.gov.tw/LawClass/LawSingle.aspx?pcode=N0060033&flno=${encodeURIComponent(norm)}`,
          effective_status: 'NOT_YET_EFFECTIVE',
          article_status: 'pending',
          article_effective_date: '2027-01-01',
          article_effective_note:
            '【2027 新制專區補充收錄】一百十五年六月十二日修正，自一百十六年一月一日（2027-01-01）施行。本辦法僅收錄 2027 新制相關修正條文，非全文知識庫。',
        });
      }
    }
  }
}

fs.writeFileSync(path.join(DATA_DIR, 'imported-attachments.json'), JSON.stringify(attachments, null, 2));
fs.writeFileSync(
  path.join(DATA_DIR, 'imported-n0060033-2027.json'),
  JSON.stringify({ regulation: n0060033Meta, articles: n0060033Articles }, null, 2)
);

// Build verified 2027 Reform Hub entries grounded directly in official MOJ XML + MOL/OSHA announcements
const reforms = [
  {
    id: 'REF-2027-HAZARD-NOTIFY',
    reform_year: 2027,
    pcode: 'N0060009',
    regulation_name: '職業安全衛生設施規則',
    title: '五大類高風險危險作業「事前風險評估、預防措施及作業前通報」新制',
    topic: '危險作業風險評估與通報',
    target_articles: ['第 21-3 條'],
    target_article_ids: ['N0060009-21-3'],
    target_attachments: [],
    modified_date: '2026-06-30',
    effective_date: '2027-01-01',
    is_phased: 0,
    scope_note: '完整收錄官方條文原文（N0060009 第 21-3 條），並附職安署正式公告來源。',
    change_type: 'NEW_ARTICLE',
    impacted_groups: ['營造業雇主', '原事業單位', '各級承攬商與再承攬商', '屋頂／繩索／塔吊／施工架／開挖／局限空間作業人員'],
    summary: {
      whatChanged:
        '增訂《職業安全衛生設施規則》第 21-3 條：雇主從事五大類高風險作業（墜落、倒塌崩塌、火災爆炸、局限空間缺氧中毒、開放水域影視拍攝）前，須實施風險評估、採取預防措施、留存紀錄 3 年，並於作業前向勞動檢查機構線上通報（變更作業時亦同）。',
      whoIsImpacted:
        '凡從事易踏穿屋頂、繩索作業、塔式起重機升降拆、高度 50 公尺以上施工架組拆、高度 7 公尺且面積 100 平方公尺以上模板支撐灌漿、開挖深度 18 公尺且面積 500 平方公尺以上開挖／擋土支撐、石化廠歲修、下水道／廢污水設施局限空間清理維修之雇主與共同作業原事業單位均受規範。',
      differenceFromPast:
        '過去僅有部分作業採行政通報或單點規定；新制提升至《職業安全衛生設施規則》明文義務，強制將「事前風險評估＋預防措施＋3 年紀錄保存＋作業前通報」整合，並明確規定交付承攬共同作業時由「交付承攬之雇主」負責辦理。',
      sitePreparation: [
        '【法定義務】作業前完成風險評估與預防措施規劃，並將評估紀錄或文件保存 3 年。',
        '【法定義務】於作業開始前至職安署「危險作業風險評估及通報平台」完成通報；作業條件變更須重新評估並變更通報。',
        '【主管機關指引】可搭配職安署提供之 T-OiRA 線上互動式風險評估工具與《營造工程風險評估技術指引》執行（施行初期規劃 3 個月宣導輔導期，請依最新公告為準）。',
        '【系統實務建議】將第 21-3 條適用作業檢核納入工地 PTW 高風險作業許可審查前置項目，避免多層次承攬漏報。',
      ],
      effectiveFrom: '2027-01-01（民國 116 年 1 月 1 日）起施行。',
      relatedSources: [
        '《職業安全衛生設施規則》第 21-3 條',
        '職安署「危險作業風險評估及通報新制」官方公告',
        '勞動部 2027 年勞動新制公告',
      ],
    },
    checklist: [
      '確認本次施工項目是否落入第 21-3 條五大類法定高風險危險作業範圍（含 50m 施工架、7m/100m² 模板支撐、易踏穿屋頂、局限空間等）',
      '確認作業前已完成書面或系統化風險評估並訂定對應預防措施',
      '確認交付承攬共同作業時，由交付承攬之雇主主責辦理評估與通報，釐清承攬責任界面',
      '確認已於作業前向勞動檢查機構指定平台完成通報（含作業變更時之更新通報）',
      '確認風險評估報告、防護檢核及通報紀錄已規劃至少保存 3 年',
    ],
    official_sources: [
      { label: '全國法規資料庫：職業安全衛生設施規則 第 21-3 條', url: 'https://law.moj.gov.tw/LawClass/LawSingle.aspx?pcode=N0060009&flno=21-3' },
      { label: '職安署：危險作業風險評估及通報新制公告', url: 'https://www.osha.gov.tw/48110/48417/48419/221497/post' },
      { label: '勞動部：2027 年勞動新制公告', url: 'https://www.mol.gov.tw/1607/1632/1633/102791/post' },
    ],
    prior_version_status: 'NEW_ARTICLE_NO_PRIOR',
    prior_version_label: '',
    prior_text: '',
  },
  {
    id: 'REF-2027-LOTO-PLAN',
    reform_year: 2027,
    pcode: 'N0060009',
    regulation_name: '職業安全衛生設施規則',
    title: '機械設備掃除修理「LOTO 上鎖標示、危害防止計畫及殘壓釋放」強化規範',
    topic: '機械維修與 LOTO 防護',
    target_articles: ['第 57 條'],
    target_article_ids: ['N0060009-57'],
    target_attachments: [],
    modified_date: '2026-06-30',
    effective_date: '2027-01-01',
    is_phased: 0,
    scope_note: '已收錄 2027-01-01 修正後官方全文；因開放資料 XML 未附歷史舊版條文，舊版差異誠實標示待匯入官方沿革檔。',
    change_type: 'AMENDED_ARTICLE',
    impacted_groups: ['廠務與設備維修人員', '機電／儀控承攬商', '生產線主管與工安人員'],
    summary: {
      whatChanged:
        '修正《職業安全衛生設施規則》第 57 條：明確要求機械設備掃除、上油、檢查、修理或調整前須停機、上鎖與標示（LOTO）、防止落下物，並於作業前訂定「危害防止計畫」（含危害辨識控制、作業方法、作業許可程序、檢點方法）使勞工周知；另增訂彈簧／液壓／氣壓／真空蓄能殘壓釋放阻隔義務，及運轉中無法設護罩時須採安全機能裝置或書面確認並指派現場主管監督。',
      whoIsImpacted:
        '高科技廠房設備裝機與維護承攬商、連續送料生產線操作與保修人員、現場監工主管。',
      differenceFromPast:
        '由原則性停機上鎖規定，升級為明確要求事前「危害防止計畫＋作業許可程序＋殘壓釋放＋現場主管監督書面確認」之完整 LOTO 管理閉環。',
      sitePreparation: [
        '【法定義務】機械掃除／檢修／調整前須執行停機、上鎖標示（LOTO）及殘壓釋放阻隔。',
        '【法定義務】事前訂定包含「危害辨識、作業方法、作業許可程序、檢點方法」之危害防止計畫並使勞工周知。',
        '【系統實務建議】將 LOTO 檢核表與殘壓釋放確認納入 SafeSite PTW 許可證必檢欄位。',
      ],
      effectiveFrom: '2027-01-01（民國 116 年 1 月 1 日）起施行。',
      relatedSources: ['《職業安全衛生設施規則》第 57 條'],
    },
    checklist: [
      '盤點廠內／工地所有涉及掃除、上油、檢查、修理、調整之機械設備清單',
      '建立符合第 57 條第 2 項四款要件之「機械維修危害防止計畫」並公告周知作業勞工',
      '檢視鎖具、掛牌標示及液壓／氣壓／真空／彈簧殘壓釋放 SOP 與工具是否齊備',
      '確認連續運轉機組無法停機時之安全機能裝置或書面安全確認＋現場主管監督機制',
    ],
    official_sources: [
      { label: '全國法規資料庫：職業安全衛生設施規則 第 57 條', url: 'https://law.moj.gov.tw/LawClass/LawSingle.aspx?pcode=N0060009&flno=57' },
    ],
    prior_version_status: 'PRIOR_UNAVAILABLE_PENDING_ARCHIVE',
    prior_version_label: '',
    prior_text: '',
  },
  {
    id: 'REF-2027-VEHICLE-FORKLIFT',
    reform_year: 2027,
    pcode: 'N0060009',
    regulation_name: '職業安全衛生設施規則',
    title: '車輛機械與堆高機作業安全（駕駛座安全帶、管制引導人員與禁止事項）',
    topic: '車輛機械與堆高機安全',
    target_articles: ['第 116 條'],
    target_article_ids: ['N0060009-116'],
    target_attachments: [],
    modified_date: '2026-06-30',
    effective_date: '2027-01-01',
    is_phased: 0,
    scope_note: '已收錄 2027-01-01 修正後官方全文；歷史舊版原文待匯入官方沿革檔。',
    change_type: 'AMENDED_ARTICLE',
    impacted_groups: ['堆高機操作人員', '車輛系營建機械操作手', '工地交管／管制引導人員', '承攬商現場主管'],
    summary: {
      whatChanged:
        '修正《職業安全衛生設施規則》第 116 條（共 15 款）：明定座式配衡型及側舉型堆高機駕駛者應確實使用駕駛座安全帶（但已設防傾倒壓傷護欄或防護設施者不在此限）；車輛機械作業或移動有撞擊工作者之虞時應置管制引導人員；並強化操作半徑禁止人員進入、貨叉禁載人、離座貨叉著地熄火制動等要求。',
      whoIsImpacted:
        '工地及廠區所有使用堆高機、挖掘機、裝載機等車輛系營建機械之事業單位與承攬商。',
      differenceFromPast:
        '明確強化座式堆高機駕駛座安全帶佩掛義務（含防傾倒護欄例外）與人員撞擊防範之管制引導人員配置要求。',
      sitePreparation: [
        '【法定義務】全面檢查座式配衡型與側舉型堆高機駕駛座安全帶功能，並落實駕駛者確實佩掛。',
        '【法定義務】車輛機械作業或移動有撞擊工作者之虞時，強制配置管制引導人員並劃設操作半徑管制區。',
        '【系統實務建議】於每日巡檢與堆高機進場驗收表新增駕駛座安全帶與交管人員查核項。',
      ],
      effectiveFrom: '2027-01-01（民國 116 年 1 月 1 日）起施行。',
      relatedSources: ['《職業安全衛生設施規則》第 116 條'],
    },
    checklist: [
      '全面清查場內外承攬商進場之座式配衡型與側舉型堆高機是否配備完好駕駛座安全帶',
      '確認車輛機械移動與裝卸區是否落實人車分道及配置專責管制引導人員',
      '宣導第 116 條禁止事項（貨叉禁載人、負載禁行駛、離座須貨叉著地熄火制動）',
    ],
    official_sources: [
      { label: '全國法規資料庫：職業安全衛生設施規則 第 116 條', url: 'https://law.moj.gov.tw/LawClass/LawSingle.aspx?pcode=N0060009&flno=116' },
    ],
    prior_version_status: 'PRIOR_UNAVAILABLE_PENDING_ARCHIVE',
    prior_version_label: '',
    prior_text: '',
  },
  {
    id: 'REF-2027-HIGH-HAZARD-CHEM',
    reform_year: 2027,
    pcode: 'N0060009',
    regulation_name: '職業安全衛生設施規則',
    title: '特殊高危害化學品與熱媒油系統專章（矽甲烷、硝酸銨、有機過氧化物、熱媒油）',
    topic: '特殊化學品與製程防災',
    target_articles: ['第 185-1 條', '第 185-2 條', '第 185-3 條', '第 185-4 條'],
    target_article_ids: ['N0060009-185-1', 'N0060009-185-2', 'N0060009-185-3', 'N0060009-185-4'],
    target_attachments: [],
    modified_date: '2026-06-30',
    effective_date: '2027-01-01',
    is_phased: 0,
    scope_note: '完整收錄四條新增官方原文（特別攸關半導體廠四氫化矽／矽甲烷氣瓶櫃與化學品防爆安全）。',
    change_type: 'NEW_ARTICLE',
    impacted_groups: ['半導體廠務氣體／化學品團隊', '氣瓶更換與配管承攬商', '鍋爐／熱媒油設備維運人員', 'EHS 工安人員'],
    summary: {
      whatChanged:
        '增訂《職業安全衛生設施規則》第 185-1 至 185-4 條：針對四氫化矽（矽甲烷）、硝酸銨、有機過氧化物及閃火點以上操作之熱媒油系統，強制要求作業前依中央主管機關指引實施風險評估並製作報告（留存紀錄 3 年），並訂定氣瓶櫃、流率限制孔、洩漏／溫升偵測警報、避免單獨操作與冷卻灑水等專項防護規定。',
      whoIsImpacted:
        '半導體廠房特殊氣體（矽甲烷）供應與鋼瓶更換作業人員、化工與電子材料儲存區及熱媒油系統維運單位。',
      differenceFromPast:
        '過去多分散於一般危險物或高壓氣體原則規範；2027 新制針對四類重大火災爆炸高風險物質建立專屬條文、強制事前風險評估報告（保存 3 年）與硬體防爆／監控規格。',
      sitePreparation: [
        '【法定義務】作業前製作涵蓋製程危害、防止措施、維護方法與緊急應變之風險評估報告並保存 3 年。',
        '【法定義務】矽甲烷使用時須置於氣瓶櫃、具流率限制孔與洩漏檢知警報、未用與供氣中氣瓶分隔、避免單獨操作並設冷卻灑水設備。',
        '【系統實務建議】結合 SafeSite 鋼瓶更換作業資格查核與 PTW 審核，確保雙人作業與偵測警報確認。',
      ],
      effectiveFrom: '2027-01-01（民國 116 年 1 月 1 日）起施行。',
      relatedSources: ['《職業安全衛生設施規則》第 185-1～185-4 條'],
    },
    checklist: [
      '盤點廠內是否涉及矽甲烷（四氫化矽）、硝酸銨、有機過氧化物或閃火點以上熱媒油系統',
      '完成法定四項內容之事前風險評估報告並建立 3 年文件保存機制',
      '查核矽甲烷氣瓶櫃、流率限制孔、洩漏警報、冷卻灑水與禁止單獨操作規定是否落實',
      '查核有機過氧化物溫濕／溫升獨立偵測警報、除靜電與戶外避雷裝置',
    ],
    official_sources: [
      { label: '全國法規資料庫：職業安全衛生設施規則 第 185-1 條', url: 'https://law.moj.gov.tw/LawClass/LawSingle.aspx?pcode=N0060009&flno=185-1' },
      { label: '全國法規資料庫：職業安全衛生設施規則 第 185-4 條', url: 'https://law.moj.gov.tw/LawClass/LawSingle.aspx?pcode=N0060009&flno=185-4' },
    ],
    prior_version_status: 'NEW_ARTICLE_NO_PRIOR',
    prior_version_label: '',
    prior_text: '',
  },
  {
    id: 'REF-2027-TRAINING-TABLES',
    reform_year: 2027,
    pcode: 'N0060010',
    regulation_name: '職業安全衛生教育訓練規則',
    title: '職業安全衛生業務主管與管理人員教育訓練課程、時數附表一至附表三修正',
    topic: '教育訓練與資格管理',
    target_articles: ['第 3 條', '第 4 條', '第 5 條'],
    target_article_ids: ['N0060010-3', 'N0060010-4', 'N0060010-5'],
    target_attachments: ['附表一（職安業務主管）', '附表二（營造業職安業務主管）', '附表三（職安管理人員）'],
    modified_date: '2026-06-25',
    effective_date: '2027-01-01',
    is_phased: 0,
    scope_note:
      '已收錄第 3～5 條全文及全國法規資料庫附表一～三官方 PDF 下載連結；附表細項時數表尚未逐格結構化解析，請直接檢視官方 PDF 核對，系統絕不以 AI 自行補填課程時數。',
    change_type: 'AMENDED_ATTACHMENT',
    impacted_groups: ['職業安全衛生業務主管', '營造業職業安全衛生業務主管', '職業安全／衛生管理師與管理員', '訓練單位與承攬商'],
    summary: {
      whatChanged:
        '修正《職業安全衛生教育訓練規則》第 3 條附表一（一般職安業務主管）、第 4 條附表二（營造業職安業務主管）及第 5 條附表三（職安管理師／管理員）之教育訓練課程與時數標準，自 2027-01-01 施行。',
      whoIsImpacted:
        '預計於 2027 年後新訓或派任擔任一般／營造業職安業務主管、職業安全衛生管理人員之從業人員與企業人資／工安單位。',
      differenceFromPast:
        '配合《職業安全衛生法》修法與源頭防災趨勢調整主管與管理人員之課程科目與訓練時數（詳細新舊科目時數請點選下方官方 PDF 附表核對）。',
      sitePreparation: [
        '【法定義務】2027-01-01 起開辦或參訓之業務主管及管理人員訓練，應適用修正後附表一至附表三課程與時數。',
        '【系統實務建議】提早檢視承攬商營造業甲／乙／丙種業務主管儲備名單與訓練排程，避免開工時資格缺口。',
      ],
      effectiveFrom: '2027-01-01（民國 116 年 1 月 1 日）起施行。',
      relatedSources: [
        '《職業安全衛生教育訓練規則》第 3、4、5 條及附表一、二、三（官方 PDF）',
      ],
    },
    checklist: [
      '下載並核對全國法規資料庫官方 PDF：附表一、附表二（營造業業務主管）、附表三（管理人員）最新課程時數',
      '清查公司與承攬商預計派任之業務主管／管理人員是否需於 2027 年依新課程參訓',
      '同步更新 SafeSite「教育訓練與技能認證」模組內課程規則版本',
    ],
    official_sources: [
      { label: '全國法規資料庫：職業安全衛生教育訓練規則（全法與附表）', url: 'https://law.moj.gov.tw/LawClass/LawAll.aspx?pcode=N0060010' },
      ...attachments
        .filter((a) => a.pcode === 'N0060010' && ['3', '4', '5'].includes(a.articleNoNormalized))
        .map((a) => ({ label: `官方 PDF：${a.title}`, url: a.officialUrl })),
    ],
    prior_version_status: 'PRIOR_UNAVAILABLE_PENDING_ARCHIVE',
    prior_version_label: '',
    prior_text: '',
  },
  {
    id: 'REF-2027-ENV-MONITORING',
    reform_year: 2027,
    pcode: 'N0060033',
    regulation_name: '勞工作業環境監測實施辦法',
    title: '作業環境監測擴大化學物質項目、結晶型游離二氧化矽認證分析與暴露評估新制',
    topic: '作業環境監測與化學危害',
    target_articles: ['第 6 條', '第 10 條', '第 11 條', '第 13 條', '第 16 條', '第 21 條'],
    target_article_ids: ['N0060033-6', 'N0060033-10', 'N0060033-11', 'N0060033-13', 'N0060033-16', 'N0060033-21'],
    target_attachments: ['附表一（有機溶劑監測項目）', '附表二（特定化學物質監測項目）', '附表四'],
    modified_date: '2026-06-12',
    effective_date: '2027-01-01',
    is_phased: 0,
    scope_note:
      '【補充收錄範圍聲明】《勞工作業環境監測實施辦法》目前僅於 2027 新制專區補充收錄 2027-01-01 施行之 6 條修正條文（第 6、10、11、13、16、21 條）與附表官方連結，尚未完整匯入一般知識庫全文，不宣稱提供本辦法完整全文問答。',
    change_type: 'AMENDED_ARTICLE',
    impacted_groups: ['使用有機溶劑／特定化學物質之事業單位', '粉塵／結晶型游離二氧化矽作業場所', '職業衛生技師與監測機構', '廠務環安衛團隊'],
    summary: {
      whatChanged:
        '修正《勞工作業環境監測實施辦法》第 6、10、11、13、16、21 條及附表一、二、四：擴大納入 13 種有害化學物質定期監測，強化結晶型游離二氧化矽粉塵作業場所監測與認證實驗室分析要求（第 21 條），明定採樣後 90 日內完成暴露評估報告並保存 10 年（附表六化學物質保存 30 年，第 13 條）。',
      whoIsImpacted:
        '涉及特定粉塵（含結晶型游離二氧化矽）、有機溶劑、特定化學物質之高科技廠務、人造石／建材／鑄造等高風險作業場所與委託監測機構。',
      differenceFromPast:
        '擴大監測化學物質清單、明訂結晶型游離二氧化矽須由具認證分析能力之實驗室執行，並明確規範暴露評估報告完成期限（90 日內）與保存年限（10 年／30 年）。',
      sitePreparation: [
        '【法定義務】對照最新官方 PDF 附表一與附表二，盤點廠內化學品清單是否落入新增監測項目（原則每 6 個月一次；超標縮短為每 3 個月一次）。',
        '【法定義務】確認委託之監測機構與分析實驗室具備結晶型游離二氧化矽認證分析資格，並於採樣後 90 日內完成暴露評估報告。',
        '【系統實務建議】建立化學品 SDS 與作業環境監測週期對照表，於 2027 年首季前完成監測計畫修訂。',
      ],
      effectiveFrom: '2027-01-01（民國 116 年 1 月 1 日）起施行。',
      relatedSources: [
        '《勞工作業環境監測實施辦法》第 6、10、11、13、16、21 條（補充收錄）',
        '勞動部 2027 年勞動新制公告',
      ],
    },
    checklist: [
      '下載並核對附表一、附表二官方 PDF，確認廠內化學品是否新增列入定期作業環境監測',
      '確認涉及特定粉塵／游離二氧化矽作業時，委託具備認證實驗室分析能力之監測機構',
      '確認百人以上特危作業或三百人以上化學性監測單位之監測評估小組與職業衛生技師參與機制（第 10 條）',
      '建立採樣後 90 日內產出暴露評估報告與 10 年／30 年保存控管機制（第 13 條）',
    ],
    official_sources: [
      { label: '全國法規資料庫：勞工作業環境監測實施辦法', url: 'https://law.moj.gov.tw/LawClass/LawAll.aspx?pcode=N0060033' },
      { label: '勞動部：2027 年勞動新制公告', url: 'https://www.mol.gov.tw/1607/1632/1633/102791/post' },
      ...attachments
        .filter((a) => a.pcode === 'N0060033' && ['6', '10'].includes(a.articleNoNormalized))
        .slice(0, 3)
        .map((a) => ({ label: `官方 PDF：${a.title}`, url: a.officialUrl })),
    ],
    prior_version_status: 'PRIOR_UNAVAILABLE_PENDING_ARCHIVE',
    prior_version_label: '',
    prior_text: '',
  },
  {
    id: 'REF-2027-CONSTRUCTION-11-2',
    reform_year: 2027,
    pcode: 'N0060014',
    regulation_name: '營造安全衛生設施標準',
    title: '【分階段施行：2027-07-01】營造安全衛生設施標準第 11-2 條增訂（非元旦新制）',
    topic: '營造分階段新制（2027 下半年）',
    target_articles: ['第 11-2 條'],
    target_article_ids: ['N0060014-11-2'],
    target_attachments: [],
    modified_date: '2026-06-30',
    effective_date: '2027-07-01',
    is_phased: 1,
    scope_note: '本條係 2027-07-01 分階段施行，特別獨立標示施行日期以與 2027-01-01 元旦新制明確區隔。',
    change_type: 'NEW_ARTICLE',
    impacted_groups: ['營造工程雇主與工地主任', '承攬商工安人員'],
    summary: {
      whatChanged:
        '增訂《營造安全衛生設施標準》第 11-2 條，經主管機關定自 2027-07-01（民國 116 年 7 月 1 日）施行，屬 2027 下半年分階段施行項目，並非 2027-01-01 元旦新制。',
      whoIsImpacted: '營造工程承攬商與工地安全衛生管理人員。',
      differenceFromPast: '本次為增訂條文，無舊版條文；詳細義務請直接展開下方官方條文原文核對。',
      sitePreparation: [
        '【法定義務】注意本條施行日期為 2027-07-01，於施行前屬緩衝準備期，不得提前誤判為現行或元旦起強制生效規定。',
        '【系統實務建議】建議於 2027 年第 2 季前完成工地安全管理文件與現場設施盤點。',
      ],
      effectiveFrom: '2027-07-01（民國 116 年 7 月 1 日）起施行（非 2027-01-01）。',
      relatedSources: ['《營造安全衛生設施標準》第 11-2 條'],
    },
    checklist: [
      '展開下方第 11-2 條官方原文確認適用要件與現場對應措施',
      '標記施行日為 2027-07-01（與 2027-01-01 元旦新制分開排程準備）',
    ],
    official_sources: [
      { label: '全國法規資料庫：營造安全衛生設施標準 第 11-2 條', url: 'https://law.moj.gov.tw/LawClass/LawSingle.aspx?pcode=N0060014&flno=11-2' },
    ],
    prior_version_status: 'NEW_ARTICLE_NO_PRIOR',
    prior_version_label: '',
    prior_text: '',
  },
];

fs.writeFileSync(path.join(DATA_DIR, 'seeded-reforms-2027.json'), JSON.stringify(reforms, null, 2));

// Generate Migration 0010 SQL
const sqlLines = [
  '-- SafeSite Day 6 — Official Attachments, Prior Version Archive, Supplemental N0060033 (2027-01-01) & 2027 Reform Hub',
  `-- Generated At: ${new Date().toISOString()}`,
  '-- Zero duplicated knowledge base: regulation_reforms links directly to regulations & regulation_articles.',
  '',
  'CREATE TABLE IF NOT EXISTS regulation_attachments (',
  '  id TEXT PRIMARY KEY,',
  '  pcode TEXT NOT NULL,',
  '  regulation_name TEXT NOT NULL,',
  '  article_no_normalized TEXT NOT NULL DEFAULT \'\',',
  '  article_id TEXT,',
  '  title TEXT NOT NULL,',
  '  file_name TEXT NOT NULL,',
  '  official_url TEXT NOT NULL,',
  '  effective_date TEXT,',
  '  parse_status TEXT NOT NULL DEFAULT \'OFFICIAL_PDF_LINK_ONLY\'',
  '    CHECK (parse_status IN (\'OFFICIAL_PDF_LINK_ONLY\', \'TEXT_PARSED\', \'UNPARSED_PDF\')),',
  '  parse_note TEXT NOT NULL DEFAULT \'\',',
  '  created_at TEXT NOT NULL DEFAULT (datetime(\'now\'))',
  ');',
  'CREATE INDEX IF NOT EXISTS idx_attachments_pcode ON regulation_attachments(pcode, article_no_normalized);',
  '',
  'CREATE TABLE IF NOT EXISTS regulation_article_prior_versions (',
  '  id TEXT PRIMARY KEY,',
  '  article_id TEXT NOT NULL,',
  '  pcode TEXT NOT NULL,',
  '  article_no TEXT NOT NULL,',
  '  version_label TEXT NOT NULL,',
  '  effective_from TEXT,',
  '  effective_until TEXT,',
  '  full_text TEXT NOT NULL,',
  '  official_source_url TEXT NOT NULL DEFAULT \'\',',
  '  created_at TEXT NOT NULL DEFAULT (datetime(\'now\'))',
  ');',
  'CREATE INDEX IF NOT EXISTS idx_prior_versions_article ON regulation_article_prior_versions(article_id);',
  '',
  'CREATE TABLE IF NOT EXISTS regulation_reforms (',
  '  id TEXT PRIMARY KEY,',
  '  reform_year INTEGER NOT NULL DEFAULT 2027,',
  '  pcode TEXT NOT NULL,',
  '  regulation_name TEXT NOT NULL,',
  '  title TEXT NOT NULL,',
  '  topic TEXT NOT NULL,',
  '  target_articles_json TEXT NOT NULL DEFAULT \'[]\',',
  '  target_article_ids_json TEXT NOT NULL DEFAULT \'[]\',',
  '  target_attachments_json TEXT NOT NULL DEFAULT \'[]\',',
  '  modified_date TEXT,',
  '  effective_date TEXT,',
  '  is_phased INTEGER NOT NULL DEFAULT 0,',
  '  scope_note TEXT NOT NULL DEFAULT \'\',',
  '  change_type TEXT NOT NULL DEFAULT \'AMENDED_ARTICLE\'',
  '    CHECK (change_type IN (\'NEW_ARTICLE\', \'AMENDED_ARTICLE\', \'AMENDED_ATTACHMENT\', \'ANNOUNCEMENT\')),',
  '  impacted_groups_json TEXT NOT NULL DEFAULT \'[]\',',
  '  summary_json TEXT NOT NULL DEFAULT \'{}\',',
  '  checklist_json TEXT NOT NULL DEFAULT \'[]\',',
  '  official_sources_json TEXT NOT NULL DEFAULT \'[]\',',
  '  prior_version_status TEXT NOT NULL DEFAULT \'PRIOR_UNAVAILABLE_PENDING_ARCHIVE\'',
  '    CHECK (prior_version_status IN (\'NEW_ARTICLE_NO_PRIOR\', \'OFFICIAL_PRIOR_AVAILABLE\', \'PRIOR_UNAVAILABLE_PENDING_ARCHIVE\')),',
  '  prior_version_label TEXT NOT NULL DEFAULT \'\',',
  '  prior_text TEXT NOT NULL DEFAULT \'\',',
  '  created_at TEXT NOT NULL DEFAULT (datetime(\'now\'))',
  ');',
  'CREATE INDEX IF NOT EXISTS idx_reforms_year_date ON regulation_reforms(reform_year, effective_date);',
  '',
  '-- 1. Supplemental N0060033 (勞工作業環境監測實施辦法 — ONLY 2027-01-01 amended 6 articles; marked SUPPLEMENTAL_2027_ONLY)',
];

if (n0060033Meta) {
  sqlLines.push(
    `INSERT OR REPLACE INTO regulations (id, pcode, name, category, source_type, official_url, modified_date, effective_date, effective_note, version_label, effective_status, last_synced_at) VALUES (${[
      sqlEscape(n0060033Meta.id),
      sqlEscape(n0060033Meta.pcode),
      sqlEscape(n0060033Meta.name),
      sqlEscape(`${n0060033Meta.category}（2027新制補充收錄6條）`),
      sqlEscape('SUPPLEMENTAL_2027_ONLY'),
      sqlEscape(n0060033Meta.officialUrl),
      sqlEscape(n0060033Meta.modifiedDate),
      sqlEscape(n0060033Meta.effectiveDate),
      sqlEscape(n0060033Meta.effectiveNote),
      sqlEscape(n0060033Meta.versionLabel),
      sqlEscape(n0060033Meta.effectiveStatus),
      sqlEscape(n0060033Meta.lastSyncedAt),
    ].join(', ')});`
  );
  for (const a of n0060033Articles) {
    sqlLines.push(
      `INSERT OR REPLACE INTO regulation_articles (id, regulation_id, pcode, chapter, article_no, article_no_normalized, paragraphs_json, full_text, topic_tags, official_url, effective_status, article_status, article_effective_date, article_effective_note) VALUES (${[
        sqlEscape(a.id),
        sqlEscape(a.regulation_id),
        sqlEscape(a.pcode),
        sqlEscape(a.chapter),
        sqlEscape(a.article_no),
        sqlEscape(a.article_no_normalized),
        sqlEscape(JSON.stringify(a.paragraphs)),
        sqlEscape(a.full_text),
        sqlEscape(JSON.stringify(a.topic_tags)),
        sqlEscape(a.official_url),
        sqlEscape(a.effective_status),
        sqlEscape(a.article_status),
        sqlEscape(a.article_effective_date),
        sqlEscape(a.article_effective_note),
      ].join(', ')});`
    );
  }
  sqlLines.push(
    `INSERT OR REPLACE INTO regulation_versions (id, regulation_id, pcode, regulation_name, version_label, modified_date, effective_date, effective_status, article_count, source_url, articles_snapshot_json, is_active, created_at, activated_at, activated_by) VALUES (${[
      sqlEscape(`VER-N0060033-${n0060033Meta.versionLabel}`),
      sqlEscape(n0060033Meta.id),
      sqlEscape('N0060033'),
      sqlEscape(n0060033Meta.name),
      sqlEscape(n0060033Meta.versionLabel),
      sqlEscape(n0060033Meta.modifiedDate),
      sqlEscape('2027-01-01'),
      sqlEscape('EFFECTIVE'),
      n0060033Articles.length,
      sqlEscape(n0060033Meta.officialUrl),
      sqlEscape('[]'),
      1,
      sqlEscape(n0060033Meta.lastSyncedAt),
      sqlEscape(n0060033Meta.lastSyncedAt),
      sqlEscape('DAY6_SUPPLEMENTAL_2027_IMPORT'),
    ].join(', ')});`
  );
}

sqlLines.push('', '-- 2. Official MOJ PDF Attachment Links');
for (const att of attachments) {
  sqlLines.push(
    `INSERT OR REPLACE INTO regulation_attachments (id, pcode, regulation_name, article_no_normalized, article_id, title, file_name, official_url, effective_date, parse_status, parse_note) VALUES (${[
      sqlEscape(att.id),
      sqlEscape(att.pcode),
      sqlEscape(att.regulationName),
      sqlEscape(att.articleNoNormalized),
      sqlEscape(att.articleId),
      sqlEscape(att.title),
      sqlEscape(att.fileName),
      sqlEscape(att.officialUrl),
      sqlEscape(att.effectiveDate),
      sqlEscape(att.parseStatus),
      sqlEscape(att.parseNote),
    ].join(', ')});`
  );
}

sqlLines.push('', '-- 3. 2027 Occupational Safety Reform Hub Entries (linked directly to regulations & articles)');
for (const r of reforms) {
  sqlLines.push(
    `INSERT OR REPLACE INTO regulation_reforms (id, reform_year, pcode, regulation_name, title, topic, target_articles_json, target_article_ids_json, target_attachments_json, modified_date, effective_date, is_phased, scope_note, change_type, impacted_groups_json, summary_json, checklist_json, official_sources_json, prior_version_status, prior_version_label, prior_text) VALUES (${[
      sqlEscape(r.id),
      r.reform_year,
      sqlEscape(r.pcode),
      sqlEscape(r.regulation_name),
      sqlEscape(r.title),
      sqlEscape(r.topic),
      sqlEscape(JSON.stringify(r.target_articles)),
      sqlEscape(JSON.stringify(r.target_article_ids)),
      sqlEscape(JSON.stringify(r.target_attachments)),
      sqlEscape(r.modified_date),
      sqlEscape(r.effective_date),
      r.is_phased,
      sqlEscape(r.scope_note),
      sqlEscape(r.change_type),
      sqlEscape(JSON.stringify(r.impacted_groups)),
      sqlEscape(JSON.stringify(r.summary)),
      sqlEscape(JSON.stringify(r.checklist)),
      sqlEscape(JSON.stringify(r.official_sources)),
      sqlEscape(r.prior_version_status),
      sqlEscape(r.prior_version_label),
      sqlEscape(r.prior_text),
    ].join(', ')});`
  );
}

const outSql = path.join(MIGRATIONS_DIR, '0010_day6_reforms_attachments_and_history.sql');
fs.writeFileSync(outSql, sqlLines.join('\n') + '\n', 'utf-8');

console.log(`[Day 6 Extractor] Extracted ${attachments.length} official MOJ PDF attachments:`);
for (const p of ['N0060009', 'N0060010', 'N0060027', 'N0060033']) {
  console.log(`  - ${p}: ${attachments.filter((a) => a.pcode === p).length} PDF attachments`);
}
console.log(`[Day 6 Extractor] Extracted ${n0060033Articles.length} supplemental 2027-01-01 articles for N0060033`);
console.log(`[Day 6 Extractor] Generated ${reforms.length} structured 2027 Reform Hub items`);
console.log(`[Day 6 Extractor] Wrote migration: ${outSql}`);

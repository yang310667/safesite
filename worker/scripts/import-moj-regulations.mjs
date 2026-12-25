#!/usr/bin/env node
/**
 * SafeSite Official MOJ Regulation Importer
 *
 * Repeatable ETL script that downloads official Taiwan Ministry of Justice
 * (全國法規資料庫 / data.gov.tw datasets 18289 & 18290) structured XML archives,
 * extracts the three Phase-1 core occupational safety regulations verbatim:
 *   - N0060001: 職業安全衛生法 (Law, dataset 18289)
 *   - N0060009: 職業安全衛生設施規則 (Regulation, dataset 18290)
 *   - N0060014: 營造安全衛生設施標準 (Regulation, dataset 18290)
 *
 * NEVER uses AI to generate or rewrite legal text.
 * Preserves verbatim official text, chapters, article numbers, modified_date,
 * effective_date, effective_note, repeal flags, and official law.moj.gov.tw URLs.
 *
 * Usage:
 *   node worker/scripts/import-moj-regulations.mjs
 *   node worker/scripts/import-moj-regulations.mjs --from-cache
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WORKER_DIR = path.resolve(__dirname, '..');
const CACHE_DIR = path.join(WORKER_DIR, '.cache');
const DATA_DIR = path.join(WORKER_DIR, 'data');
const MIGRATIONS_DIR = path.join(WORKER_DIR, 'migrations');

const SOURCES = [
  {
    key: 'laws',
    datasetId: '18289',
    url: 'https://sendlaw.moj.gov.tw/PublicData/GetFile.ashx?DType=XML&AuData=CF',
    targetPcodes: ['N0060001'],
  },
  {
    key: 'regulations',
    datasetId: '18290',
    url: 'https://sendlaw.moj.gov.tw/PublicData/GetFile.ashx?DType=XML&AuData=CM',
    targetPcodes: ['N0060009', 'N0060014', 'N0060002', 'N0060027', 'N0060010'],
  },
];

const TOPIC_RULES = [
  {
    topic: '施工架／鷹架',
    keywords: ['施工架', '鷹架', '構臺', '施工構臺', '踏板', '交叉拉桿', '壁連座', '立柱'],
  },
  {
    topic: '高處作業與墜落防護',
    keywords: ['高處', '墜落', '安全帶', '安全母索', '安全網', '防墜', '二公尺', '2公尺', '屋頂', '高度二公尺'],
  },
  {
    topic: '護欄與開口防護',
    keywords: ['護欄', '開口', '上欄杆', '中欄杆', '腳趾板', '護蓋', '覆蓋', '臨邊', '樓板開口'],
  },
  {
    topic: '梯具與工作臺',
    keywords: ['工作臺', '工作台', '合梯', '移動梯', '固定梯', '爬梯', '梯子', '踏條', '梯腳'],
  },
  {
    topic: '承攬管理',
    keywords: ['承攬', '再承攬', '共同作業', '協議組織', '原事業單位', '連帶責任', '轉包'],
  },
  {
    topic: '危害告知',
    keywords: ['危害告知', '事前告知', '工作環境', '危害因素', '防災措施', '應採取之措施'],
  },
  {
    topic: '一般職安管理',
    keywords: [
      '安全衛生工作守則', '安全衛生管理人員', '職業安全衛生管理計畫', '自動檢查',
      '安全衛生委員會', '教育訓練', '在職教育訓練', '業務主管', '管理師', '管理員',
    ],
  },
];

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function downloadAndExtractXml(source, fromCache) {
  ensureDir(CACHE_DIR);
  const zipPath = path.join(CACHE_DIR, `moj_${source.key}.zip`);
  const extractDir = path.join(CACHE_DIR, source.key);

  if (!fromCache || !fs.existsSync(zipPath)) {
    console.log(`[MOJ Importer] Downloading official dataset ${source.datasetId} from ${source.url} ...`);
    execFileSync('curl', ['-fsSL', '-A', 'SafeSite-MOJ-Importer/1.0', '-o', zipPath, source.url], {
      stdio: 'inherit',
    });
  } else {
    console.log(`[MOJ Importer] Using cached archive ${zipPath}`);
  }

  ensureDir(extractDir);
  execFileSync('unzip', ['-qo', zipPath, '-d', extractDir]);

  const files = fs.readdirSync(extractDir).filter((f) => f.toLowerCase().endsWith('.xml'));
  if (files.length === 0) {
    throw new Error(`No XML file found inside ${zipPath}`);
  }
  return path.join(extractDir, files[0]);
}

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
  return text.replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/, '$1');
}

function getTagText(block, tagName) {
  const re = new RegExp(`<${tagName}>([\\s\\S]*?)</${tagName}>`);
  const match = block.match(re);
  if (!match) return '';
  const inner = stripCdata(match[1].trim());
  return decodeXmlEntities(inner).replace(/\r\n/g, '\n').trim();
}

function formatMojDate(raw) {
  if (!raw) return null;
  const clean = raw.replace(/[^0-9]/g, '');
  if (clean.length === 8) {
    return `${clean.slice(0, 4)}-${clean.slice(4, 6)}-${clean.slice(6, 8)}`;
  }
  return raw;
}

function normalizeArticleNo(articleNo) {
  // e.g. "第 40 條" -> "40", "第 40-1 條" -> "40-1", "第 19 條之 1" -> "19-1"
  const compact = articleNo.replace(/\s+/g, '');
  const m1 = compact.match(/^第(\d+)(?:-(\d+))?條$/);
  if (m1) return m1[2] ? `${m1[1]}-${m1[2]}` : m1[1];
  const m2 = compact.match(/^第(\d+)條之(\d+)$/);
  if (m2) return `${m2[1]}-${m2[2]}`;
  return compact;
}

function detectTopics(chapter, fullText) {
  const haystack = `${chapter} ${fullText}`;
  const matched = [];
  for (const rule of TOPIC_RULES) {
    if (rule.keywords.some((kw) => haystack.includes(kw))) {
      matched.push(rule.topic);
    }
  }
  return matched;
}

function splitParagraphs(fullText) {
  return fullText
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
}

/**
 * Extract specific postponed article numbers from MOJ 生效內容 when effectiveDate > today.
 * Example: "一百十五年六月三十日修正之第 21-3、57、116、185-1～185-4 條，自一百十六年一月一日施行。"
 */
function parsePostponedArticleNos(effectiveNote) {
  const postponed = new Set();
  if (!effectiveNote) return postponed;
  const compact = effectiveNote.replace(/\s+/g, '');
  const listMatches = compact.matchAll(/第([0-9\-、～~]+)條/g);
  for (const m of listMatches) {
    const parts = m[1].split('、');
    for (const part of parts) {
      const range = part.match(/^(\d+)(?:-(\d+))?[～~](\d+)(?:-(\d+))?$/);
      if (range) {
        const baseStart = Number(range[1]);
        const subStart = range[2] ? Number(range[2]) : null;
        const baseEnd = Number(range[3]);
        const subEnd = range[4] ? Number(range[4]) : null;
        if (subStart !== null && subEnd !== null && baseStart === baseEnd) {
          for (let s = subStart; s <= subEnd; s++) postponed.add(`${baseStart}-${s}`);
        } else if (subStart === null && subEnd === null) {
          for (let b = baseStart; b <= baseEnd; b++) postponed.add(String(b));
        }
      } else if (/^\d+(?:-\d+)?$/.test(part)) {
        postponed.add(part);
      }
    }
  }
  return postponed;
}

/**
 * Determine regulation-level & article-level status and per-article effective dates conservatively:
 * - Repealed flag ('廢') -> regStatus: 'ABOLISHED', articleStatus: 'repealed'
 * - If effectiveDate > today AND effectiveNote specifies individual postponed articles:
 *   only those specific articles get article_status='pending' + article_effective_date=effectiveDate;
 *   all other non-deleted articles stay article_status='active' with article_effective_date=null (never mis-stamped!).
 * - If effectiveDate <= today AND effectiveNote lists specific amended articles:
 *   those specific articles get article_effective_date=effectiveDate while unamended articles stay null.
 * - If effectiveDate is absent and status cannot be confirmed -> 'unknown' ('PENDING_CONFIRMATION').
 */
function determineEffectiveInfo(modifiedDate, effectiveDate, effectiveNote, abolishFlag) {
  const today = new Date().toISOString().slice(0, 10);
  const scopedArticles = parsePostponedArticleNos(effectiveNote);

  if (abolishFlag && abolishFlag.includes('廢')) {
    return {
      regStatus: 'ABOLISHED',
      regArticleStatus: 'repealed',
      postponedArticles: new Set(),
      scopedActiveArticles: new Set(),
      regEffectiveDateForActive: null,
      postponedEffectiveDate: null,
    };
  }
  if (effectiveDate && effectiveDate > today) {
    if (scopedArticles.size > 0) {
      return {
        regStatus: 'EFFECTIVE',
        regArticleStatus: 'active',
        postponedArticles: scopedArticles,
        scopedActiveArticles: new Set(),
        regEffectiveDateForActive: null,
        postponedEffectiveDate: effectiveDate,
      };
    }
    return {
      regStatus: 'NOT_YET_EFFECTIVE',
      regArticleStatus: 'pending',
      postponedArticles: new Set(),
      scopedActiveArticles: new Set(),
      regEffectiveDateForActive: null,
      postponedEffectiveDate: effectiveDate,
    };
  }
  if (effectiveNote && /尚未施行|施行日期.*另定之/.test(effectiveNote) && !effectiveDate) {
    return {
      regStatus: 'PENDING_CONFIRMATION',
      regArticleStatus: 'unknown',
      postponedArticles: new Set(),
      scopedActiveArticles: new Set(),
      regEffectiveDateForActive: null,
      postponedEffectiveDate: null,
    };
  }
  if (effectiveDate || modifiedDate) {
    return {
      regStatus: 'EFFECTIVE',
      regArticleStatus: 'active',
      postponedArticles: new Set(),
      scopedActiveArticles: scopedArticles,
      regEffectiveDateForActive: effectiveDate || null,
      postponedEffectiveDate: null,
    };
  }
  return {
    regStatus: 'PENDING_CONFIRMATION',
    regArticleStatus: 'unknown',
    postponedArticles: new Set(),
    scopedActiveArticles: new Set(),
    regEffectiveDateForActive: null,
    postponedEffectiveDate: null,
  };
}

function isRepealedArticleText(fullText) {
  const compact = (fullText || '').replace(/\s+/g, '');
  return !compact || /^[（(](?:刪除|廢止|停止適用)[）)]$/.test(compact);
}

function parseTargetRegulationsFromXml(xmlPath, targetPcodes, datasetId) {
  const rawXml = fs.readFileSync(xmlPath, 'utf-8');
  const results = [];
  const lawRegex = /<法規>([\s\S]*?)<\/法規>/g;
  let match;

  while ((match = lawRegex.exec(rawXml)) !== null) {
    const block = match[1];
    const url = getTagText(block, '法規網址');
    const pcodeMatch = url.match(/pcode=([A-Z0-9]+)/i);
    const pcode = pcodeMatch ? pcodeMatch[1].toUpperCase() : '';
    if (!targetPcodes.includes(pcode)) continue;

    const name = getTagText(block, '法規名稱');
    const nature = getTagText(block, '法規性質');
    const category = getTagText(block, '法規類別');
    const modifiedDate = formatMojDate(getTagText(block, '最新異動日期'));
    const effectiveDate = formatMojDate(getTagText(block, '生效日期'));
    const effectiveNote = getTagText(block, '生效內容');
    const abolishFlag = getTagText(block, '廢止註記');
    const {
      regStatus: effectiveStatus,
      regArticleStatus,
      postponedArticles,
      scopedActiveArticles,
      regEffectiveDateForActive,
      postponedEffectiveDate,
    } = determineEffectiveInfo(modifiedDate, effectiveDate, effectiveNote, abolishFlag);

    const contentBlockMatch = block.match(/<法規內容>([\s\S]*?)<\/法規內容>/);
    const contentBlock = contentBlockMatch ? contentBlockMatch[1] : '';

    const articles = [];
    let currentChapter = '';
    const tokenRegex = /<編章節>([\s\S]*?)<\/編章節>|<條文>([\s\S]*?)<\/條文>/g;
    let tok;
    while ((tok = tokenRegex.exec(contentBlock)) !== null) {
      if (tok[1] !== undefined) {
        currentChapter = decodeXmlEntities(stripCdata(tok[1].trim())).replace(/\s+/g, ' ').trim();
      } else if (tok[2] !== undefined) {
        const artBlock = tok[2];
        const articleNo = getTagText(artBlock, '條號');
        const fullText = getTagText(artBlock, '條文內容');
        if (!articleNo) continue;
        const normalized = normalizeArticleNo(articleNo);
        const articleUrl = `https://law.moj.gov.tw/LawClass/LawSingle.aspx?pcode=${pcode}&flno=${encodeURIComponent(normalized)}`;

        let articleStatus = regArticleStatus;
        let legacyEffectiveStatus = effectiveStatus;
        let articleEffectiveDate = null;
        let articleEffectiveNote = '';

        if (isRepealedArticleText(fullText)) {
          articleStatus = 'repealed';
          legacyEffectiveStatus = 'ABOLISHED';
          articleEffectiveDate = null;
          articleEffectiveNote = '本條文已刪除或廢止，僅保留歷史條號紀錄，不得作為現行法規依據。';
        } else if (postponedArticles.has(normalized)) {
          articleStatus = 'pending';
          legacyEffectiveStatus = 'NOT_YET_EFFECTIVE';
          articleEffectiveDate = postponedEffectiveDate;
          articleEffectiveNote = effectiveNote || `預定自 ${postponedEffectiveDate} 施行（尚未生效）。`;
        } else if (articleStatus === 'pending') {
          articleEffectiveDate = postponedEffectiveDate;
          articleEffectiveNote = effectiveNote || '';
        } else if (articleStatus === 'active') {
          // Only stamp effectiveDate onto articles explicitly covered by that effective_note,
          // or when no partial article scoping exists and effectiveDate <= today
          if (scopedActiveArticles.size > 0) {
            if (scopedActiveArticles.has(normalized)) {
              articleEffectiveDate = regEffectiveDateForActive;
              articleEffectiveNote = effectiveNote;
            } else {
              articleEffectiveDate = null;
              articleEffectiveNote = '現行有效條文（未受本次延後或指定施行日影響）。';
            }
          } else if (postponedArticles.size === 0 && regEffectiveDateForActive) {
            articleEffectiveDate = regEffectiveDateForActive;
          } else {
            articleEffectiveDate = null;
            articleEffectiveNote = '現行有效條文（法規內僅部分條文延後施行，本條文不受影響）。';
          }
        }

        const topics = articleStatus === 'repealed' ? [] : detectTopics(currentChapter, fullText);
        articles.push({
          id: `${pcode}-${normalized}`,
          pcode,
          chapter: currentChapter,
          article_no: articleNo.replace(/\s+/g, ' ').trim(),
          article_no_normalized: normalized,
          paragraphs: splitParagraphs(fullText),
          full_text: fullText,
          topic_tags: topics,
          official_url: articleUrl,
          effective_status: legacyEffectiveStatus,
          article_status: articleStatus,
          article_effective_date: articleEffectiveDate,
          article_effective_note: articleEffectiveNote,
        });
      }
    }

    // Regulation-level effective_date should NOT mislead users into thinking all articles take effect in the future
    const regDisplayEffectiveDate =
      postponedArticles.size > 0 ? null : effectiveDate || null;

    results.push({
      id: `REG-${pcode}`,
      pcode,
      name,
      nature,
      category,
      dataset_id: datasetId,
      official_url: url || `https://law.moj.gov.tw/LawClass/LawAll.aspx?pcode=${pcode}`,
      modified_date: modifiedDate,
      effective_date: regDisplayEffectiveDate,
      effective_note: effectiveNote,
      version_label: modifiedDate ? `MOJ-${modifiedDate}` : 'MOJ-UNKNOWN',
      effective_status: effectiveStatus,
      last_synced_at: new Date().toISOString(),
      articles,
    });
  }

  return results;
}

function sqlEscape(val) {
  if (val === null || val === undefined) return 'NULL';
  return `'${String(val).replace(/'/g, "''")}'`;
}

function generateSqlMigration(regulations) {
  const lines = [
    '-- Auto-generated by worker/scripts/import-moj-regulations.mjs',
    '-- Source: Taiwan Ministry of Justice Official Open Data (data.gov.tw datasets 18289 & 18290)',
    `-- Generated At: ${new Date().toISOString()}`,
    '-- Verbatim official regulation text; NOT AI-generated.',
    '',
  ];

  for (const reg of regulations) {
    lines.push(
      `INSERT OR REPLACE INTO regulations (id, pcode, name, category, source_type, official_url, modified_date, effective_date, effective_note, version_label, effective_status, last_synced_at) VALUES (${[
        sqlEscape(reg.id),
        sqlEscape(reg.pcode),
        sqlEscape(reg.name),
        sqlEscape(reg.category),
        sqlEscape('NATIONAL_LAW'),
        sqlEscape(reg.official_url),
        sqlEscape(reg.modified_date),
        sqlEscape(reg.effective_date),
        sqlEscape(reg.effective_note),
        sqlEscape(reg.version_label),
        sqlEscape(reg.effective_status),
        sqlEscape(reg.last_synced_at),
      ].join(', ')});`
    );

    for (const art of reg.articles) {
      lines.push(
        `INSERT OR REPLACE INTO regulation_articles (id, regulation_id, pcode, chapter, article_no, article_no_normalized, paragraphs_json, full_text, topic_tags, official_url, effective_status) VALUES (${[
          sqlEscape(art.id),
          sqlEscape(reg.id),
          sqlEscape(art.pcode),
          sqlEscape(art.chapter),
          sqlEscape(art.article_no),
          sqlEscape(art.article_no_normalized),
          sqlEscape(JSON.stringify(art.paragraphs)),
          sqlEscape(art.full_text),
          sqlEscape(JSON.stringify(art.topic_tags)),
          sqlEscape(art.official_url),
          sqlEscape(art.effective_status),
        ].join(', ')});`
      );
    }
    lines.push('');
  }

  return lines.join('\n');
}

function generateExpansionSql(regulations, targetPcodes) {
  const subset = regulations.filter((r) => targetPcodes.includes(r.pcode));
  const lines = [
    '-- Auto-generated by worker/scripts/import-moj-regulations.mjs (Day 5 Phase 4 Incremental Expansion)',
    '-- Source: Taiwan Ministry of Justice Official Open Data (data.gov.tw dataset 18290)',
    `-- Generated At: ${new Date().toISOString()}`,
    '-- Includes per-article article_status, article_effective_date, article_effective_note, and initial version snapshot.',
    '',
  ];
  for (const reg of subset) {
    lines.push(
      `INSERT OR REPLACE INTO regulations (id, pcode, name, category, source_type, official_url, modified_date, effective_date, effective_note, version_label, effective_status, last_synced_at) VALUES (${[
        sqlEscape(reg.id),
        sqlEscape(reg.pcode),
        sqlEscape(reg.name),
        sqlEscape(reg.category),
        sqlEscape('NATIONAL_LAW'),
        sqlEscape(reg.official_url),
        sqlEscape(reg.modified_date),
        sqlEscape(reg.effective_date),
        sqlEscape(reg.effective_note),
        sqlEscape(reg.version_label),
        sqlEscape(reg.effective_status),
        sqlEscape(reg.last_synced_at),
      ].join(', ')});`
    );
    for (const art of reg.articles) {
      lines.push(
        `INSERT OR REPLACE INTO regulation_articles (id, regulation_id, pcode, chapter, article_no, article_no_normalized, paragraphs_json, full_text, topic_tags, official_url, effective_status, article_status, article_effective_date, article_effective_note) VALUES (${[
          sqlEscape(art.id),
          sqlEscape(reg.id),
          sqlEscape(art.pcode),
          sqlEscape(art.chapter),
          sqlEscape(art.article_no),
          sqlEscape(art.article_no_normalized),
          sqlEscape(JSON.stringify(art.paragraphs)),
          sqlEscape(art.full_text),
          sqlEscape(JSON.stringify(art.topic_tags)),
          sqlEscape(art.official_url),
          sqlEscape(art.effective_status),
          sqlEscape(art.article_status),
          sqlEscape(art.article_effective_date),
          sqlEscape(art.article_effective_note),
        ].join(', ')});`
      );
    }
    lines.push(
      `INSERT OR REPLACE INTO regulation_versions (id, regulation_id, pcode, regulation_name, version_label, modified_date, effective_date, effective_status, article_count, source_url, articles_snapshot_json, is_active, created_at, activated_at, activated_by) VALUES (${[
        sqlEscape(`VER-${reg.pcode}-${reg.version_label}`),
        sqlEscape(reg.id),
        sqlEscape(reg.pcode),
        sqlEscape(reg.name),
        sqlEscape(reg.version_label),
        sqlEscape(reg.modified_date),
        sqlEscape(reg.effective_date),
        sqlEscape(reg.effective_status),
        reg.articles.length,
        sqlEscape(reg.official_url),
        sqlEscape('[]'),
        1,
        sqlEscape(reg.last_synced_at),
        sqlEscape(reg.last_synced_at),
        sqlEscape('PHASE4_INCREMENTAL_IMPORT'),
      ].join(', ')});`
    );
    lines.push('');
  }
  return lines.join('\n');
}

function main() {
  const fromCache = process.argv.includes('--from-cache');
  const expandArg = process.argv.find((a) => a.startsWith('--expand-sql='));
  const expandPcodeArg = process.argv.find((a) => a.startsWith('--expand-pcodes='));
  const allRegulations = [];

  for (const source of SOURCES) {
    const xmlPath = downloadAndExtractXml(source, fromCache);
    const extracted = parseTargetRegulationsFromXml(xmlPath, source.targetPcodes, source.datasetId);
    allRegulations.push(...extracted);
  }

  const foundPcodes = new Set(allRegulations.map((r) => r.pcode));
  for (const expected of ['N0060001', 'N0060009', 'N0060014']) {
    if (!foundPcodes.has(expected)) {
      throw new Error(`Expected official regulation ${expected} was not found in MOJ XML!`);
    }
  }

  ensureDir(DATA_DIR);
  ensureDir(MIGRATIONS_DIR);

  const jsonPath = path.join(DATA_DIR, 'imported-regulations.json');
  fs.writeFileSync(jsonPath, JSON.stringify(allRegulations, null, 2), 'utf-8');

  const coreOnly = allRegulations.filter((r) => ['N0060001', 'N0060009', 'N0060014'].includes(r.pcode));
  const sqlPath = path.join(MIGRATIONS_DIR, '0002_seed_official_regulations.sql');
  fs.writeFileSync(sqlPath, generateSqlMigration(coreOnly), 'utf-8');

  if (expandArg && expandPcodeArg) {
    const outFile = path.join(MIGRATIONS_DIR, expandArg.split('=')[1]);
    const pcodes = expandPcodeArg.split('=')[1].split(',').map((s) => s.trim()).filter(Boolean);
    fs.writeFileSync(outFile, generateExpansionSql(allRegulations, pcodes), 'utf-8');
    console.log(`[MOJ Importer] Wrote incremental expansion SQL: ${outFile}`);
  }

  console.log('\n[MOJ Importer] Successfully extracted official regulations:');
  for (const reg of allRegulations) {
    const activeCount = reg.articles.filter((a) => a.article_status === 'active').length;
    const pendingCount = reg.articles.filter((a) => a.article_status === 'pending').length;
    const repealedCount = reg.articles.filter((a) => a.article_status === 'repealed').length;
    console.log(
      `  - ${reg.pcode} ${reg.name}: ${reg.articles.length} articles (active=${activeCount}, pending=${pendingCount}, repealed=${repealedCount}, modified=${reg.modified_date}, status=${reg.effective_status})`
    );
  }
  console.log(`[MOJ Importer] Wrote JSON: ${jsonPath}`);
  console.log(`[MOJ Importer] Wrote SQL:  ${sqlPath}`);
}

main();

#!/usr/bin/env node
/* =============================================================
   fetch-policy.js — 候选正文与附件抓取（V5.0 Sprint 3）

   对 data/candidates.json 中的候选：
     1. 抓取 HTML 正文，保留原始 URL / 最终 URL / 抓取时间 / HTTP 状态
     2. 抽取标题、发布日期、文号线索、发文机关线索、条款段落、表格行
     3. 识别并下载 PDF / DOC / DOCX 等附件到非公开目录 data/drafts/_raw/
     4. 解析 DOCX / PDF 文本；扫描件、旧版 .doc、加密 PDF 等标记为需人工核验
     5. 生成正文 Hash，与正式库原文比对，识别疑似政策更新（不覆盖旧记录）
     6. 写出草稿骨架 data/drafts/YYYY-MM/candidate-<id>.json

   约束：
   - 不修改 data/policies.json；不把抓取结果直接当正式记录
   - 页面抓取失败与附件抓取失败分别记录，不因页面可访问就认定附件成功

   用法：
     node tools/fetch-policy.js [--id <候选ID>] [--status new,possible_duplicate,needs_manual_check]
                                [--limit N] [--force] [--drafts-dir <dir>] [--raw-dir <dir>]
   ============================================================= */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { fetchUrl, decodeBody } = require('./lib/http');
const text = require('./lib/text');
const docparse = require('./lib/docparse');
const dedupe = require('./lib/dedupe');

const ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(__dirname, 'monitor-config.json');
const POLICIES_PATH = path.join(ROOT, 'data', 'policies.json');
const CANDIDATES_PATH = path.join(ROOT, 'data', 'candidates.json');

function parseArgs(argv) {
  const out = { ids: [], statuses: ['new', 'possible_duplicate', 'needs_manual_check'], limit: 20, force: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--id' && argv[i + 1]) { out.ids.push(argv[++i]); }
    else if (a === '--status' && argv[i + 1]) { out.statuses = argv[++i].split(',').map(function (s) { return s.trim(); }).filter(Boolean); }
    else if (a === '--limit' && argv[i + 1]) { out.limit = Number(argv[++i]) || 20; }
    else if (a === '--force') { out.force = true; }
    else if (a === '--drafts-dir' && argv[i + 1]) { out.draftsDir = path.resolve(argv[++i]); }
    else if (a === '--raw-dir' && argv[i + 1]) { out.rawDir = path.resolve(argv[++i]); }
  }
  return out;
}

function nowStr(d) {
  d = d || new Date();
  const p = function (n) { return String(n).padStart(2, '0'); };
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
}
function todayStr() { return nowStr().slice(0, 10); }
function ymStr() { return nowStr().slice(0, 7); }

function safeFileName(name, fallback) {
  let s = String(name || '').replace(/[\\/:*?"<>|\r\n\t]/g, '_').replace(/\s+/g, ' ').trim();
  s = s.replace(/^\.+/, '');
  if (s.length > 80) {
    const ext = path.extname(s);
    s = s.slice(0, 80 - ext.length) + ext;
  }
  return s || fallback || 'attachment.bin';
}

function findExistingDraft(draftsDir, candidateId) {
  if (!fs.existsSync(draftsDir)) return null;
  const months = fs.readdirSync(draftsDir).filter(function (d) { return /^\d{4}-\d{2}$/.test(d); });
  for (let i = 0; i < months.length; i++) {
    const p = path.join(draftsDir, months[i], 'candidate-' + candidateId + '.json');
    if (fs.existsSync(p)) {
      try { return { path: p, data: JSON.parse(fs.readFileSync(p, 'utf8')) }; } catch (e) { return null; }
    }
  }
  return null;
}

function policyContentHashMap(policies) {
  const map = {};
  (policies || []).forEach(function (p) {
    if (p.originalText) map[p.id] = dedupe.policyTextHash(p);
  });
  return map;
}

async function fetchOne(cand, ctx) {
  const fetchCfg = ctx.config.fetch || {};
  const fetchedAt = nowStr();
  const risks = [];

  // ---- 1. 页面 ----
  const pageRes = await fetchUrl(cand.url, {
    timeoutSec: fetchCfg.timeoutSec || 25,
    retries: fetchCfg.retries === undefined ? 1 : fetchCfg.retries,
    hostIntervalMs: fetchCfg.hostIntervalMs === undefined ? 600 : fetchCfg.hostIntervalMs
  });
  if (!pageRes.ok) {
    cand.status = 'fetch_failed';
    cand.fetch = { ok: false, fetchedAt: fetchedAt, httpStatus: pageRes.status, finalUrl: pageRes.finalUrl, errorType: pageRes.errorType, errorMessage: pageRes.errorMessage };
    cand.statusReasons = (cand.statusReasons || []).concat('原文获取失败：' + pageRes.errorMessage);
    return { ok: false, candidateId: cand.id, error: pageRes.errorMessage };
  }
  const html = decodeBody(pageRes.body);
  const art = text.extractArticle(html, pageRes.finalUrl);
  if (!art.bodyText || art.wordCount < 120) {
    risks.push('页面正文抽取仅 ' + art.wordCount + ' 字（可能为脚本渲染、视频页或正文位于附件），需人工核验原文');
  }

  // ---- 2. 附件 ----
  const candRawDir = path.join(ctx.rawDir, cand.id);
  fs.mkdirSync(candRawDir, { recursive: true });
  const rawBodyPath = path.join(candRawDir, 'page.txt');
  fs.writeFileSync(rawBodyPath, art.bodyText + '\n', 'utf8');

  const maxAtt = fetchCfg.maxAttachmentsPerCandidate || 10;
  const attList = art.attachments.slice(0, maxAtt);
  if (art.attachments.length > maxAtt) risks.push('附件数量 ' + art.attachments.length + ' 个，超过单次抓取上限 ' + maxAtt + '，其余未下载');
  const attachments = [];
  const attTexts = [];
  const usedNames = {};
  for (let i = 0; i < attList.length; i++) {
    const a = attList[i];
    let fname = safeFileName(a.name || ('附件' + (i + 1) + '.' + a.ext), 'attachment-' + (i + 1) + '.' + (a.ext || 'bin'));
    if (usedNames[fname]) fname = i + '-' + fname;
    usedNames[fname] = true;
    const rec = {
      name: a.name, url: a.url, ext: a.ext, file: '', bytes: 0, sha256: '',
      fetchStatus: 'pending', httpStatus: 0, fetchError: '',
      textStatus: 'not_attempted', textEngine: '', textChars: 0, textPath: '', textExcerpt: '', note: a.note || ''
    };
    const res = await fetchUrl(a.url, {
      timeoutSec: fetchCfg.timeoutSec || 25, retries: 0, maxBytes: fetchCfg.maxAttachmentBytes || 30 * 1024 * 1024,
      hostIntervalMs: fetchCfg.hostIntervalMs === undefined ? 600 : fetchCfg.hostIntervalMs
    });
    if (!res.ok) {
      rec.fetchStatus = res.errorType === 'blocked' ? 'blocked' : 'failed';
      rec.httpStatus = res.status;
      rec.fetchError = res.errorMessage;
      risks.push('附件获取失败：' + (a.name || a.url) + '（' + res.errorMessage + '）');
      attachments.push(rec);
      continue;
    }
    const filePath = path.join(candRawDir, fname);
    fs.writeFileSync(filePath, res.body);
    rec.fetchStatus = 'ok';
    rec.httpStatus = res.status;
    rec.bytes = res.body.length;
    rec.sha256 = crypto.createHash('sha256').update(res.body).digest('hex');
    rec.file = path.relative(ctx.rawDir, filePath).replace(/\\/g, '/');

    // 解析（仅 docx / pdf）
    const parsed = docparse.parseAttachmentFile(res.body, a.ext, filePath);
    if (parsed.ok) {
      rec.textStatus = 'ok';
      rec.textEngine = parsed.engine || '';
      rec.textChars = parsed.text.replace(/\s+/g, '').length;
      const txtPath = path.join(candRawDir, fname + '.txt');
      fs.writeFileSync(txtPath, parsed.text + '\n', 'utf8');
      rec.textPath = path.relative(ctx.rawDir, txtPath).replace(/\\/g, '/');
      rec.textExcerpt = parsed.text.slice(0, 600);
      attTexts.push(parsed.text);
    } else {
      rec.textStatus = 'needs_manual_check';
      rec.textEngine = '';
      rec.note = parsed.reason || '无法解析';
      risks.push('附件需人工核验：' + (a.name || a.url) + '（' + rec.note + '）');
    }
    attachments.push(rec);
  }

  // ---- 3. 内容指纹 ----
  const fullText = [art.bodyText].concat(attTexts).join('\n\n');
  const cHash = text.contentHash(fullText);
  const bodyChars = art.bodyText.replace(/\s+/g, '').length;
  // 文号可能只出现在附件正文（如 PDF 版正式文件）或页面头部（正文容器之外）：
  // 统一在「页面正文 + 附件正文」全文里按发布年份重新挑选，避免误取被引用文件或旧文号
  const pubYear = art.publishDate ? art.publishDate.slice(0, 4) : '';
  let docNumber = text.pickDocNumber(fullText, pubYear) || art.docNumber || '';
  if (!docNumber) risks.push('未从页面或附件中识别到文号，需人工核对原文');
  if (bodyChars < 120 && attTexts.length) {
    risks.push('页面正文过少，正文主要来自附件（附件可解析 ' + attTexts.length + ' 个），需人工确认页面与附件对应关系');
  }

  // ---- 4. 与正式库比对 ----
  const match = dedupe.matchPolicies({
    url: cand.url, finalUrl: pageRes.finalUrl, title: art.title || cand.title,
    agency: art.agencyHint || cand.agency, publishDate: art.publishDate,
    docNumber: docNumber, contentHash: cHash, province: cand.province
  }, ctx.policies);
  let suspectedUpdate = false;
  const matchedPolicyIds = match.matches.map(function (m) { return m.policyId; });
  match.matches.forEach(function (m) {
    const oldHash = ctx.policyHashes[m.policyId];
    if (oldHash && oldHash !== cHash && m.by !== 'similarTitle') {
      suspectedUpdate = true;
      risks.push('正文与库内记录 ' + m.policyId + ' 的原文 Hash 不一致，疑似政策更新或页面差异，需人工比对（不自动覆盖旧记录）');
    }
  });
  if (match.status === 'already_in_library') {
    cand.status = 'already_in_library';
  } else if (match.status === 'possible_duplicate') {
    cand.status = 'possible_duplicate';
  }
  cand.duplicates = match.matches;
  cand.publishedDate = art.publishDate || cand.publishedDate || '';
  if (art.publishDate) cand.publishDateSource = art.publishDateSource;

  // ---- 5. 草稿 ----
  const existing = findExistingDraft(ctx.draftsDir, cand.id);
  const prevDraft = existing ? existing.data : null;
  const contentChanged = !!(prevDraft && prevDraft.page && prevDraft.page.contentHash && prevDraft.page.contentHash !== cHash);
  if (contentChanged) risks.push('与上次抓取相比正文 Hash 已变化，已重置 AI 抽取结果，需重新审核');
  const draft = {
    schemaVersion: 'draft-1.0',
    candidateId: cand.id,
    status: 'draft_fetched',
    reviewStatus: 'pending_review',
    firstSeenAt: cand.firstSeenAt || fetchedAt,
    lastSeenAt: fetchedAt,
    fetchedAt: fetchedAt,
    source: {
      sourceId: cand.sourceId, sourceName: cand.sourceName, agency: cand.agency || '',
      province: cand.province, level: cand.level || 'province', columnType: cand.columnType || '',
      pageUrl: cand.url, finalUrl: pageRes.finalUrl, httpStatus: pageRes.status
    },
    listing: {
      title: cand.title, url: cand.url, keywords: cand.keywords || [],
      signals: cand.signals || {}, candidateStatus: cand.status, statusReasons: cand.statusReasons || []
    },
    page: {
      title: art.title || '', titleSource: art.titleSource || '',
      publishDate: art.publishDate || '', publishDateSource: art.publishDateSource || '',
      agencyHint: art.agencyHint || '', docNumber: docNumber,
      wordCount: art.wordCount, bodyChars: bodyChars, bodyMethod: art.bodyMethod || '', htmlHash: art.htmlHash, contentHash: cHash,
      rawBodyPath: path.relative(ctx.rawDir, rawBodyPath).replace(/\\/g, '/'),
      bodyExcerpt: art.bodyText.slice(0, 800),
      bodyText: fullText.slice(0, 60000)
    },
    attachments: attachments,
    dedupe: { status: match.status || 'new', matches: match.matches, suspectedUpdate: suspectedUpdate, matchedPolicyIds: matchedPolicyIds },
    risks: risks,
    ai: contentChanged ? null : (prevDraft && prevDraft.ai ? prevDraft.ai : null),
    validation: null,
    review: (prevDraft && prevDraft.review) || { status: 'pending_review', reviewer: null, reviewedAt: null, comment: null },
    history: (prevDraft && prevDraft.history ? prevDraft.history : []).concat([{ at: fetchedAt, event: 'fetched', contentHash: cHash, contentChanged: contentChanged }])
  };
  if (draft.ai && draft.ai.status === 'ok') draft.status = 'ai_extracted';
  const monthDir = path.join(ctx.draftsDir, ymStr());
  fs.mkdirSync(monthDir, { recursive: true });
  const draftPath = path.join(monthDir, 'candidate-' + cand.id + '.json');
  fs.writeFileSync(draftPath, JSON.stringify(draft, null, 2) + '\n', 'utf8');

  cand.fetch = {
    ok: true, fetchedAt: fetchedAt, httpStatus: pageRes.status, finalUrl: pageRes.finalUrl,
    title: art.title || '', publishDate: art.publishDate || '', docNumber: docNumber,
    bodyChars: bodyChars, contentHash: cHash, attachments: attachments.length,
    attachmentsOk: attachments.filter(function (a) { return a.fetchStatus === 'ok'; }).length,
    attachmentsTextOk: attachments.filter(function (a) { return a.textStatus === 'ok'; }).length,
    draftPath: path.relative(ROOT, draftPath).replace(/\\/g, '/'),
    suspectedUpdate: suspectedUpdate
  };
  return { ok: true, candidateId: cand.id, title: art.title, bodyChars: bodyChars, attachments: attachments.length, draftPath: draftPath, suspectedUpdate: suspectedUpdate, risks: risks.length };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const config = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
  const policies = JSON.parse(fs.readFileSync(POLICIES_PATH, 'utf8')).policies || [];
  const candData = JSON.parse(fs.readFileSync(CANDIDATES_PATH, 'utf8'));
  const draftsDir = args.draftsDir || path.join(ROOT, 'data', 'drafts');
  const rawDir = args.rawDir || path.join(draftsDir, '_raw');
  fs.mkdirSync(rawDir, { recursive: true });
  const ctx = { config: config, policies: policies, draftsDir: draftsDir, rawDir: rawDir, policyHashes: policyContentHashMap(policies) };

  let targets = candData.items || [];
  if (args.ids.length) targets = targets.filter(function (c) { return args.ids.indexOf(c.id) !== -1; });
  else targets = targets.filter(function (c) { return args.statuses.indexOf(c.status) !== -1; });
  if (!args.force) {
    // 已抓取成功且草稿仍存在的跳过，除非正文或草稿缺失
    targets = targets.filter(function (c) {
      if (!c.fetch || !c.fetch.ok) return true;
      const ex = findExistingDraft(draftsDir, c.id);
      return !ex;
    });
  }
  targets = targets.slice(0, args.limit);

  if (!targets.length) {
    console.log('没有需要抓取的候选（可用 --force 强制重抓，或 --id 指定候选）');
    return;
  }

  console.log('待抓取候选 ' + targets.length + ' 条；草稿目录：' + path.relative(ROOT, draftsDir));
  const results = [];
  for (let i = 0; i < targets.length; i++) {
    const cand = targets[i];
    try {
      const r = await fetchOne(cand, ctx);
      results.push(r);
      if (r.ok) {
        console.log('OK   ' + cand.id + ' 正文 ' + r.bodyChars + ' 字 附件 ' + r.attachments + ' 个' + (r.suspectedUpdate ? ' [疑似更新]' : '') + ' 风险 ' + r.risks + ' → ' + path.relative(ROOT, r.draftPath));
      } else {
        console.log('FAIL ' + cand.id + ' ' + r.error);
      }
    } catch (e) {
      cand.status = 'fetch_failed';
      cand.fetch = { ok: false, fetchedAt: nowStr(), errorType: 'exception', errorMessage: e.message };
      results.push({ ok: false, candidateId: cand.id, error: e.message });
      console.log('FAIL ' + cand.id + ' ' + e.message);
    }
  }

  // 更新候选状态统计与文件（只写 candidates.json，不写 policies.json）
  const byStatus = function (s) { return candData.items.filter(function (x) { return x.status === s; }).length; };
  candData.summary = Object.assign({}, candData.summary, {
    newItems: byStatus('new'), possibleDuplicates: byStatus('possible_duplicate'), inLibrary: byStatus('already_in_library'),
    needsManualCheck: byStatus('needs_manual_check'), fetchFailed: byStatus('fetch_failed'),
    fetchedOk: candData.items.filter(function (x) { return x.fetch && x.fetch.ok; }).length
  });
  candData.fetchedAt = nowStr();
  fs.writeFileSync(CANDIDATES_PATH, JSON.stringify(candData, null, 2) + '\n', 'utf8');

  const okN = results.filter(function (r) { return r.ok; }).length;
  console.log('\n抓取完成：成功 ' + okN + ' / 失败 ' + (results.length - okN) + '；已更新 data/candidates.json');
}

main().catch(function (err) {
  console.error('抓取流程失败：' + err.message);
  process.exitCode = 1;
});

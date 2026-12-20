#!/usr/bin/env node
/* =============================================================
   scan-sources.js — 政策候选发现（V5.0 Sprint 3）

   读取 tools/monitor-config.json（v2），抓取已启用的公开政府栏目页：
     1. 按关键词 + 栏目类型 + 政策标题特征 + 新闻特征 综合判定候选
     2. 与正式库、候选之间按 URL / 文号 / 标题 / 相似标题 去重（只标记不合并）
     3. 记录每个来源的健康状态（成功 / 无新增 / 超时 / HTTP 错误 / 页面结构变化 / 抓取失败）
     4. 成功源不足阈值时保留上一批候选不覆盖；失败源的旧候选结转保留

   输出：
     data/candidates.json      候选清单（含 status / signals / 健康摘要）
     data/source-health.json   来源健康状态
     docs/候选清单.md           可读清单（供人工核验）
     tools/monitor-config.json 回写 lastSuccessAt / lastError

   重要：候选只是线索，不进入正式库，不修改 data/policies.json。
   用法：node tools/scan-sources.js [--dry-run] [--config <path>]
   无第三方依赖；通过系统 curl 访问（见 tools/lib/http.js）。
   ============================================================= */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { fetchUrl, decodeBody } = require('./lib/http');
const { extractAnchors, dateFromString } = require('./lib/text');
const dedupe = require('./lib/dedupe');

const ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(__dirname, 'monitor-config.json');
const POLICIES_PATH = path.join(ROOT, 'data', 'policies.json');
const OUT_JSON = path.join(ROOT, 'data', 'candidates.json');
const HEALTH_JSON = path.join(ROOT, 'data', 'source-health.json');
const OUT_MD = path.join(ROOT, 'docs', '候选清单.md');

const STATUS_LABEL = {
  'new': '新候选',
  'possible_duplicate': '疑似重复',
  'already_in_library': '已收录',
  'fetch_failed': '原文获取失败',
  'needs_manual_check': '需人工检查'
};

const HEALTH_LABEL = {
  ok: '成功',
  no_new: '成功（无新增）',
  structure_changed: '页面结构变化',
  timeout: '超时',
  http_error: 'HTTP 错误',
  blocked: '访问受限（403/429）',
  tls_error: 'TLS 错误',
  dns_error: '域名解析失败',
  connect_error: '连接失败',
  network_error: '网络错误',
  fetch_failed: '抓取失败',
  disabled: '已停用'
};

function nowStr(d) {
  d = d || new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') +
    ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}

function todayStr() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function matchedKeywords(text, keywords, excludes) {
  let hay = String(text || '');
  try { hay += ' ' + decodeURIComponent(hay); } catch (e) { /* 保留原文 */ }
  hay = hay.toLowerCase();
  if ((excludes || []).some(function (k) { return hay.indexOf(String(k).toLowerCase()) !== -1; })) return [];
  return (keywords || []).filter(function (k) { return hay.indexOf(String(k).toLowerCase()) !== -1; });
}

function guessDateFromUrl(url, title) {
  const patterns = [/t(20\d{2})(\d{2})(\d{2})/, /(20\d{2})[-/.年](\d{1,2})[-/.月](\d{1,2})/, /art\/(20\d{2})\/(\d{1,2})\/(\d{1,2})/, /\/(20\d{2})\/(\d{2})\/(\d{2})\//, /\/(20\d{2})(\d{2})\/(\d{2})\//];
  for (let i = 0; i < patterns.length; i++) {
    const m = patterns[i].exec(url) || patterns[i].exec(title || '');
    if (!m) continue;
    const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    const dt = new Date(Date.UTC(y, mo - 1, d));
    if (y >= 2015 && y <= 2100 && dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d) {
      return y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0');
    }
  }
  return '';
}

function loadJson(p, fallback) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return fallback; }
}

function assessLink(link, src, config) {
  const kws = matchedKeywords(link.text + ' ' + link.url, src.keywords || config.keywords, (config.excludeKeywords || []).concat(src.excludeKeywords || []));
  if (!kws.length) return null;
  const title = link.text;
  const policyTitleRe = new RegExp((config.policyTitleKeywords || []).join('|'));
  const newsRe = new RegExp((config.newsKeywords || []).join('|'));
  const strongPolicyRe = /(办法|规定|细则|条例|规划|指南|标准|决定|批复|复函|征求意见|实施方案|实施意见|管理办法|实施细则|通知)/;
  const policyTitleLike = policyTitleRe.test(title);
  const newsLike = newsRe.test(title) && !strongPolicyRe.test(title);
  const docNumber = dedupe.extractDocNumber(title);
  const dateGuess = guessDateFromUrl(link.url, title);
  const columnType = src.columnType || '';
  const columnWeight = ['政策文件', '通知公告', '意见征集', '调查征集'].indexOf(columnType) !== -1 ? 1 : 0;
  let score = 1 + columnWeight + (policyTitleLike ? 2 : 0) + (docNumber ? 2 : 0) - (newsLike ? 2 : 0);
  if (score < 0) score = 0;
  const reasons = [];
  if (policyTitleLike) reasons.push('标题含政策文件特征词');
  if (newsLike) reasons.push('标题更像新闻/工作动态，非政策文件');
  if (docNumber) reasons.push('标题含文号');
  if (columnWeight) reasons.push('来源栏目为' + columnType);
  return {
    keywords: kws,
    signals: {
      titleKeyword: kws,
      columnType: columnType,
      policyTitleLike: policyTitleLike,
      newsLike: newsLike,
      docNumberInTitle: docNumber || '',
      dateGuess: dateGuess,
      score: score
    },
    reasons: reasons
  };
}

async function scanOne(src, config) {
  const fetchCfg = config.fetch || {};
  const t0 = Date.now();
  const res = await fetchUrl(src.url, {
    timeoutSec: fetchCfg.timeoutSec || 25,
    retries: fetchCfg.retries === undefined ? 1 : fetchCfg.retries,
    hostIntervalMs: fetchCfg.hostIntervalMs === undefined ? 600 : fetchCfg.hostIntervalMs
  });
  const durationMs = Date.now() - t0;
  if (!res.ok) {
    const health = res.errorType === 'blocked' ? 'blocked' : (res.errorType === 'http_error' ? 'http_error' : res.errorType);
    return { ok: false, health: health, httpStatus: res.status, errorType: res.errorType, errorMessage: res.errorMessage, durationMs: durationMs, linksFound: 0, items: [], htmlBytes: res.body.length };
  }
  const html = decodeBody(res.body);
  const anchors = extractAnchors(html, res.finalUrl);
  const links = anchors.filter(function (a) { return a.text && a.text.length >= 6; });
  const minLinks = 5;
  if (links.length < minLinks) {
    return {
      ok: false, health: 'structure_changed', httpStatus: res.status, errorType: 'structure_changed',
      errorMessage: '页面可访问但仅解析到 ' + links.length + ' 个链接（阈值 ' + minLinks + '），可能改为脚本渲染或页面结构变化',
      durationMs: durationMs, linksFound: links.length, items: [], htmlBytes: res.body.length
    };
  }
  const items = [];
  let matched = 0;
  const maxItems = src.maxItems || 30;
  for (let j = 0; j < links.length && matched < maxItems; j++) {
    const link = links[j];
    const a = assessLink(link, src, config);
    if (!a) continue;
    matched++;
    const id = crypto.createHash('sha1').update(dedupe.normUrl(link.url)).digest('hex').slice(0, 12);
    items.push({
      id: id,
      title: link.text,
      url: link.url,
      sourceId: src.id,
      sourceName: src.name,
      agency: src.agency || '',
      province: src.province,
      level: src.level || 'province',
      columnType: src.columnType || '',
      publishedDate: '',
      dateGuess: a.signals.dateGuess || '',
      publishDateSource: a.signals.dateGuess ? 'url_guess' : '',
      keywords: a.keywords,
      signals: a.signals,
      status: 'new',
      statusReasons: a.reasons,
      duplicates: [],
      firstSeenAt: '',
      lastSeenAt: '',
      carriedOver: false,
      fetch: null
    });
  }
  return {
    ok: true,
    health: matched > 0 ? 'ok' : 'no_new',
    httpStatus: res.status,
    errorType: '',
    errorMessage: '',
    durationMs: durationMs,
    linksFound: links.length,
    items: items,
    htmlBytes: res.body.length,
    finalUrl: res.finalUrl
  };
}

function renderMarkdown(cand, health) {
  const s = cand.summary;
  const lines = [
    '# 政策候选清单（自动生成）',
    '',
    '- 生成时间：' + cand.generatedAt,
    '- 监测配置版本：' + cand.configVersion,
    '- 监测源：启用 ' + s.sourcesEnabled + ' 个（成功 ' + s.sourcesOk + ' / 无新增 ' + s.sourcesNoNew + ' / 结构变化 ' + s.sourcesStructureChanged + ' / 失败 ' + s.sourcesFailed + ' / 受限 ' + s.sourcesBlocked + '）',
    '- 候选：' + s.itemsTotal + ' 条（新候选 ' + s.newItems + ' / 疑似重复 ' + s.possibleDuplicates + ' / 已收录 ' + s.inLibrary + ' / 需人工检查 ' + s.needsManualCheck + ' / 失败结转 ' + s.carriedOver + '）',
    '- 说明：候选来自公开政府栏目页，仅作线索，**未核实前不得作为用地审批或备案依据**。候选不会自动写入 `data/policies.json`。',
    ''
  ];

  // 来源健康状态
  lines.push('## 来源健康状态', '');
  lines.push('| 来源 | 省份 | 栏目 | 状态 | 链接数 | 命中 | 耗时 | 上次成功 | 错误 |', '| --- | --- | --- | --- | --- | --- | --- | --- | --- |');
  (health.sources || []).forEach(function (h) {
    lines.push('| ' + h.name + ' | ' + h.province + ' | ' + (h.columnType || '—') + ' | ' + (HEALTH_LABEL[h.status] || h.status) + ' | ' +
      (h.linksFound || 0) + ' | ' + (h.matched || 0) + ' | ' + (h.durationMs || 0) + 'ms | ' + (h.lastSuccessAt || '—') + ' | ' +
      String(h.errorMessage || '').replace(/\s+/g, ' ').replace(/\|/g, '\\|').slice(0, 80) + ' |');
  });
  lines.push('');

  // 候选按状态分组
  const order = ['new', 'needs_manual_check', 'possible_duplicate', 'already_in_library', 'fetch_failed'];
  order.forEach(function (st) {
    const list = cand.items.filter(function (it) { return it.status === st; });
    if (!list.length) return;
    lines.push('## ' + STATUS_LABEL[st] + '（' + list.length + '）', '');
    lines.push('| 标题 | 来源 | 省份 | 日期线索 | 命中词 | 说明 |', '| --- | --- | --- | --- | --- | --- |');
    list.forEach(function (it) {
      const t = '[' + String(it.title).replace(/\|/g, '\\|') + '](' + it.url + ')';
      const notes = [];
      if (it.statusReasons && it.statusReasons.length) notes.push(it.statusReasons.join('；'));
      if (it.possibleDuplicates && it.possibleDuplicates.length) notes.push('疑似重复：' + it.possibleDuplicates.map(function (d) { return d.id; }).join('、'));
      if (it.duplicates && it.duplicates.length) notes.push('与库内：' + it.duplicates.map(function (d) { return d.policyId + '(' + d.by + ')'; }).join('、'));
      if (it.carriedOver) notes.push('上次结果结转（来源本次抓取失败）');
      lines.push('| ' + t + ' | ' + it.sourceName + ' | ' + it.province + ' | ' + (it.publishedDate || it.dateGuess || '—') + ' | ' + it.keywords.join('、') + ' | ' + (notes.join('；').replace(/\|/g, '\\|') || '—') + ' |');
    });
    lines.push('');
  });

  if (!cand.items.length) {
    lines.push('本次未命中候选。请查看上方来源健康状态，确认栏目 URL 是否仍然有效。', '');
  }
  if (cand.failedSources.length) {
    lines.push('## 抓取失败 / 受限的来源', '');
    lines.push('| 源 | 地址 | 类型 | 原因 |', '| --- | --- | --- | --- |');
    cand.failedSources.forEach(function (f) {
      lines.push('| ' + f.name + ' | ' + f.url + ' | ' + (HEALTH_LABEL[f.health] || f.health) + ' | ' + String(f.error).replace(/\s+/g, ' ').replace(/\|/g, '\\|').slice(0, 160) + ' |');
    });
    lines.push('');
  }
  return lines.join('\n');
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.indexOf('--dry-run') !== -1;
  const ci = args.indexOf('--config');
  const configPath = ci >= 0 && args[ci + 1] ? path.resolve(args[ci + 1]) : CONFIG_PATH;

  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  const fetchCfg = config.fetch || {};
  const policies = loadJson(POLICIES_PATH, { policies: [] }).policies || [];
  const oldCand = loadJson(OUT_JSON, { items: [] });
  const oldHealth = loadJson(HEALTH_JSON, { sources: [] });
  const oldItems = Array.isArray(oldCand.items) ? oldCand.items : [];
  const oldFirstSeen = {};
  oldItems.forEach(function (it) { if (it.id && it.firstSeenAt) oldFirstSeen[it.id] = it.firstSeenAt; });
  const oldHealthMap = {};
  (oldHealth.sources || []).forEach(function (h) { oldHealthMap[h.id] = h; });

  const now = nowStr();
  const today = todayStr();
  const enabledSources = config.sources.filter(function (s) { return s.enabled !== false; });
  const disabledSources = config.sources.filter(function (s) { return s.enabled === false; });

  const healthList = [];
  const collected = [];
  const failedSources = [];
  let okCount = 0, noNewCount = 0, structCount = 0, failCount = 0, blockedCount = 0;
  const okSourceIds = {};
  const failedSourceIds = {};

  for (let i = 0; i < config.sources.length; i++) {
    const src = config.sources[i];
    if (src.enabled === false) {
      healthList.push({
        id: src.id, name: src.name, province: src.province, columnType: src.columnType || '', url: src.url,
        enabled: false, status: 'disabled', httpStatus: 0, errorType: '', errorMessage: src.lastError || '已停用',
        linksFound: 0, matched: 0, durationMs: 0, priority: src.priority || 3,
        lastSuccessAt: src.lastSuccessAt || '', lastError: src.lastError || '', consecutiveFailures: 0
      });
      continue;
    }
    const r = await scanOne(src, config);
    const prev = oldHealthMap[src.id] || {};
    const consec = r.ok ? 0 : ((prev.consecutiveFailures || 0) + 1);
    let status = r.health;
    if (r.ok) {
      if (status === 'ok') okCount++;
      else if (status === 'no_new') noNewCount++;
      okSourceIds[src.id] = true;
    } else if (status === 'structure_changed') {
      structCount++; failCount++; failedSourceIds[src.id] = true;
      failedSources.push({ id: src.id, name: src.name, url: src.url, health: status, error: r.errorMessage });
    } else if (status === 'blocked') {
      blockedCount++; failCount++; failedSourceIds[src.id] = true;
      failedSources.push({ id: src.id, name: src.name, url: src.url, health: status, error: r.errorMessage });
    } else {
      failCount++; failedSourceIds[src.id] = true;
      failedSources.push({ id: src.id, name: src.name, url: src.url, health: status, error: r.errorMessage });
    }

    if (r.ok) {
      r.items.forEach(function (it) {
        it.firstSeenAt = oldFirstSeen[it.id] || now;
        it.lastSeenAt = now;
        collected.push(it);
      });
      console.log('OK   ' + src.id.padEnd(16) + ' links=' + r.linksFound + ' matched=' + r.items.length + ' ' + r.durationMs + 'ms');
      src.lastSuccessAt = today;
      src.lastError = '';
    } else {
      console.log('FAIL ' + src.id.padEnd(16) + ' [' + status + '] ' + r.errorMessage);
      src.lastError = r.errorMessage.slice(0, 200);
    }
    healthList.push({
      id: src.id, name: src.name, province: src.province, columnType: src.columnType || '', url: src.url,
      enabled: true, status: status, httpStatus: r.httpStatus || 0, errorType: r.errorType || '', errorMessage: r.errorMessage || '',
      linksFound: r.linksFound || 0, matched: r.items.length || 0, durationMs: r.durationMs || 0, priority: src.priority || 3,
      lastSuccessAt: src.lastSuccessAt || '', lastError: src.lastError || '', consecutiveFailures: consec
    });
  }

  // 失败源的旧候选结转保留（不丢线索）
  let carriedCount = 0;
  oldItems.forEach(function (it) {
    if (!it.sourceId || !failedSourceIds[it.sourceId]) return;
    if (collected.some(function (x) { return x.id === it.id; })) return;
    const copy = JSON.parse(JSON.stringify(it));
    copy.carriedOver = true;
    copy.lastSeenAt = copy.lastSeenAt || now;
    copy.firstSeenAt = copy.firstSeenAt || now;
    collected.push(copy);
    carriedCount++;
  });

  // 候选去重（同批之间）
  const dedupMap = new Map();
  collected.forEach(function (it) {
    const prev = dedupMap.get(it.id);
    if (!prev) { dedupMap.set(it.id, it); return; }
    // 同一规范化 URL：保留更早发现的，合并关键词
    if (it.firstSeenAt < prev.firstSeenAt) { it.firstSeenAt = prev.firstSeenAt; dedupMap.set(it.id, it); }
    else { prev.keywords = Array.from(new Set(prev.keywords.concat(it.keywords))); }
  });
  const items = Array.from(dedupMap.values());

  // 与正式库比对 + 判定状态
  items.forEach(function (it) {
    const m = dedupe.matchPolicies({
      url: it.url, finalUrl: it.fetch && it.fetch.finalUrl, title: it.title, agency: it.agency,
      publishDate: it.publishedDate || it.dateGuess, docNumber: (it.signals && it.signals.docNumberInTitle) || '',
      contentHash: it.fetch && it.fetch.contentHash, province: it.province
    }, policies);
    it.duplicates = m.matches;
    if (it.carriedOver && it.status && it.status !== 'new') {
      // 结转项保留原状态，但补全去重信息
      if (m.status === 'already_in_library') { it.status = 'already_in_library'; }
      return;
    }
    if (m.status === 'already_in_library') {
      it.status = 'already_in_library';
      it.statusReasons.push('与正式库已有记录重复：' + m.matches.map(function (x) { return x.policyId + '(' + x.by + ')'; }).join('、'));
    } else if (m.status === 'possible_duplicate') {
      it.status = 'possible_duplicate';
      it.statusReasons.push('与正式库记录相似，疑似重复：' + m.matches.map(function (x) { return x.policyId + '(' + x.by + ',' + x.score + ')'; }).join('、'));
    } else if (it.status !== 'fetch_failed') {
      if (it.signals && it.signals.newsLike) {
        it.status = 'needs_manual_check';
      } else if (it.status !== 'possible_duplicate') {
        it.status = 'new';
      }
    }
  });
  dedupe.markCandidateDuplicates(items);
  items.forEach(function (it) { it.inLibrary = it.status === 'already_in_library'; });

  items.sort(function (a, b) {
    const da = a.publishedDate || a.dateGuess || '';
    const db = b.publishedDate || b.dateGuess || '';
    if (da !== db) { if (!da) return 1; if (!db) return -1; return db.localeCompare(da); }
    return String(b.firstSeenAt).localeCompare(String(a.firstSeenAt));
  });

  // 阈值保护：成功源不足时不覆盖旧候选
  const minCount = fetchCfg.minSuccessCount === undefined ? 5 : fetchCfg.minSuccessCount;
  const minRatio = fetchCfg.minSuccessRatio === undefined ? 0.5 : fetchCfg.minSuccessRatio;
  const okTotal = okCount + noNewCount;
  const threshold = Math.min(minCount, enabledSources.length);
  const ratioOk = enabledSources.length ? okTotal / enabledSources.length : 0;
  const aborted = okTotal < threshold || ratioOk < minRatio;

  const byStatus = function (s) { return items.filter(function (x) { return x.status === s; }).length; };
  const summary = {
    sourcesTotal: config.sources.length,
    sourcesEnabled: enabledSources.length,
    sourcesDisabled: disabledSources.length,
    sourcesOk: okTotal,
    sourcesNoNew: noNewCount,
    sourcesFailed: failCount,
    sourcesBlocked: blockedCount,
    sourcesStructureChanged: structCount,
    itemsTotal: items.length,
    newItems: byStatus('new'),
    possibleDuplicates: byStatus('possible_duplicate'),
    inLibrary: byStatus('already_in_library'),
    needsManualCheck: byStatus('needs_manual_check'),
    fetchFailed: byStatus('fetch_failed'),
    carriedOver: carriedCount,
    aborted: aborted
  };

  const health = {
    generatedAt: now,
    runStatus: aborted ? 'aborted_low_success' : 'ok',
    alert: aborted ? ('成功源 ' + okTotal + '/' + enabledSources.length + '（阈值：至少 ' + threshold + ' 个且比例 ≥ ' + Math.round(minRatio * 100) + '%），已保留上一批候选不覆盖') : '',
    summary: summary,
    sources: healthList
  };

  if (!dryRun) {
    fs.writeFileSync(HEALTH_JSON, JSON.stringify(health, null, 2) + '\n', 'utf8');
    // 回写 config 的 lastSuccessAt / lastError
    config.updatedAt = config.updatedAt || today;
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2) + '\n', 'utf8');
  }

  if (aborted) {
    console.error('\n[告警] ' + health.alert);
    console.error('未覆盖 data/candidates.json 与 docs/候选清单.md');
    if (!dryRun) console.error('已更新 data/source-health.json 与 monitor-config.json 的 lastSuccessAt/lastError');
    process.exitCode = 2;
    return;
  }

  const cand = {
    generatedAt: now,
    configVersion: config.version,
    provinces: (config.coverage && config.coverage.provincesConfigured) || config.provinces || [],
    keywords: config.keywords,
    summary: summary,
    failedSources: failedSources,
    items: items
  };
  if (!dryRun) {
    fs.writeFileSync(OUT_JSON, JSON.stringify(cand, null, 2) + '\n', 'utf8');
    fs.writeFileSync(OUT_MD, renderMarkdown(cand, health), 'utf8');
  }
  console.log('\n候选 ' + items.length + ' 条（新 ' + summary.newItems + ' / 需人工检查 ' + summary.needsManualCheck + ' / 疑似重复 ' + summary.possibleDuplicates + ' / 已收录 ' + summary.inLibrary + ' / 失败结转 ' + carriedCount + '）');
  console.log('来源：启用 ' + enabledSources.length + '，成功 ' + okTotal + '（无新增 ' + noNewCount + '），结构变化 ' + structCount + '，失败/受限 ' + (failCount - structCount));
  console.log('输出：data/candidates.json，data/source-health.json，docs/候选清单.md');
}

main().catch(function (err) {
  console.error('扫描失败：' + err.message);
  process.exitCode = 1;
});

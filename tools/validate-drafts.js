#!/usr/bin/env node
/* =============================================================
   validate-drafts.js — 草稿自动质量校验与发布门禁（V5.0 Sprint 3）

   对 data/drafts/YYYY-MM/candidate-*.json 逐条检查（任务书 §16）：
     1. JSON 结构与字段类型
     2. 标题 / 文号 / 发文机关 / 发布日期等关键字段
     3. sourceUrl 可访问性（重定向、HTTP 状态）
     4. 政府域名白名单（*.gov.cn）
     5. 附件 URL 与类型；附件抓取/解析状态
     6. 与正式库重复检查（URL / 文号+机关 / 标题+机关+日期 / 内容指纹 / 相似标题）
     7. 日期顺序、有效性与文件状态冲突
     8. 征求意见稿必须为 pending_effective
     9. 证据为空或证据引文在原文中找不到 → 必须人工核对
    10. verified 不得由机器人设置
    11. 正文 Hash 与历史版本不同 → 疑似政策更新队列（不自动覆盖）
    12. 抓取源成功数低于阈值 → 报告告警

   输出：
     data/review/review-report-YYYY-MM-DD.md / .json
   退出码：存在阻断错误时 1（可用 --no-fail 忽略），否则 0。
   本脚本不修改草稿、不修改 data/policies.json。
   ============================================================= */
'use strict';

const fs = require('fs');
const path = require('path');
const { fetchUrl } = require('./lib/http');
const dedupe = require('./lib/dedupe');

const ROOT = path.resolve(__dirname, '..');
const POLICIES_PATH = path.join(ROOT, 'data', 'policies.json');
const CANDIDATES_PATH = path.join(ROOT, 'data', 'candidates.json');
const DEFAULT_DRAFTS = path.join(ROOT, 'data', 'drafts');
const DEFAULT_REVIEW = path.join(ROOT, 'data', 'review');

function nowStr() {
  const d = new Date();
  const p = function (n) { return String(n).padStart(2, '0'); };
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
}
function todayStr() { return nowStr().slice(0, 10); }

function parseArgs(argv) {
  const out = { draftsDir: DEFAULT_DRAFTS, reportDir: DEFAULT_REVIEW, reportFile: '', offline: false, noFail: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--drafts-dir' && argv[i + 1]) out.draftsDir = path.resolve(argv[++i]);
    else if (a === '--report-dir' && argv[i + 1]) out.reportDir = path.resolve(argv[++i]);
    else if (a === '--report' && argv[i + 1]) out.reportFile = path.resolve(argv[++i]);
    else if (a === '--offline') out.offline = true;
    else if (a === '--no-fail') out.noFail = true;
  }
  return out;
}

function listDraftFiles(draftsDir) {
  if (!fs.existsSync(draftsDir)) return [];
  const out = [];
  fs.readdirSync(draftsDir).filter(function (d) { return /^\d{4}-\d{2}$/.test(d); }).sort().forEach(function (m) {
    const dir = path.join(draftsDir, m);
    fs.readdirSync(dir).filter(function (f) { return /^candidate-.+\.json$/.test(f); }).sort().forEach(function (f) {
      out.push(path.join(dir, f));
    });
  });
  return out;
}

function isValidDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))) return false;
  const y = Number(s.slice(0, 4)), m = Number(s.slice(5, 7)), d = Number(s.slice(8, 10));
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function isGovHost(u) {
  try { const h = new URL(u).hostname.toLowerCase(); return h === 'gov.cn' || h.endsWith('.gov.cn'); } catch (e) { return false; }
}

function normForQuote(s) {
  return String(s || '').replace(/[\s\u3000“”‘’"'（）()《》〈〉【】\[\]：:，,。、；;·\-—_/\\|]/g, '').toLowerCase();
}

function fileExt(u) { const m = /\.([a-z0-9]{2,5})(?=$|[?#&])/i.exec(String(u || '')); return m ? m[1].toLowerCase() : ''; }

const ALLOWED_ATT_EXT = ['pdf', 'doc', 'docx', 'wps', 'ofd', 'xls', 'xlsx', 'zip', 'rar'];
const ALLOWED_LEVEL = ['national', 'province', 'local'];
const ALLOWED_STATUS = ['正式文件', '征求意见稿', '政策答复', '工作部署', '转载解读'];
const ALLOWED_VALIDITY = ['effective', 'pending_effective', 'amended', 'repealed', 'expired'];
const ALLOWED_SOURCE_TYPE = ['official_original', 'official_repost', 'media_interpretation', 'manual_transcript'];

function issue(list, level, code, message) { list.push({ level: level, code: code, message: message }); }

async function validateOne(draft, ctx) {
  const errors = [], warnings = [], manual = [];
  const r = draft.ai && draft.ai.result ? draft.ai.result : null;
  // 证据引文核对语料：页面正文 + 页面元数据（标题/日期/机关/文号）+ 附件文本摘要
  const corpusParts = [(draft.page && draft.page.bodyText) || '', (draft.page && draft.page.title) || '', (draft.page && draft.page.publishDate) || '', (draft.page && draft.page.agencyHint) || '', (draft.page && draft.page.docNumber) || ''];
  (draft.attachments || []).forEach(function (a) { if (a.textExcerpt) corpusParts.push(a.textExcerpt); });
  const fullText = normForQuote(corpusParts.join('\n'));
  const today = todayStr();

  // 1. 结构
  ['schemaVersion', 'candidateId', 'source', 'page', 'attachments', 'dedupe', 'review'].forEach(function (k) {
    if (!(k in draft)) issue(errors, 'error', 'STRUCTURE', '草稿缺少字段 ' + k);
  });
  if (!draft.page || !draft.page.contentHash) issue(errors, 'error', 'STRUCTURE', '缺少 page.contentHash');
  if (!draft.ai || draft.ai.status !== 'ok' || !r) {
    const st = draft.ai ? draft.ai.status : 'none';
    issue(errors, 'error', 'AI_NOT_READY', 'AI 抽取未完成（状态 ' + st + '），草稿不得进入可发布队列' + (draft.ai && draft.ai.message ? '：' + draft.ai.message : ''));
    return { errors: errors, warnings: warnings, manual: manual };
  }

  // 2. 字段类型与枚举
  if (typeof r.title !== 'string') issue(errors, 'error', 'TYPE', 'title 不是字符串');
  ['keyPoints', 'tags', 'attachments', 'warnings'].forEach(function (k) {
    if (!Array.isArray(r[k])) issue(errors, 'error', 'TYPE', k + ' 不是数组');
  });
  if (r.evidence && typeof r.evidence !== 'object') issue(errors, 'error', 'TYPE', 'evidence 不是对象');
  if (r.level && ALLOWED_LEVEL.indexOf(r.level) === -1) issue(errors, 'error', 'ENUM', 'level 非法：' + r.level);
  if (r.status && ALLOWED_STATUS.indexOf(r.status) === -1) issue(errors, 'error', 'ENUM', 'status 非法：' + r.status);
  if (r.validity && ALLOWED_VALIDITY.indexOf(r.validity) === -1) issue(errors, 'error', 'ENUM', 'validity 非法：' + r.validity);
  if (r.sourceType && ALLOWED_SOURCE_TYPE.indexOf(r.sourceType) === -1) issue(errors, 'error', 'ENUM', 'sourceType 非法：' + r.sourceType);

  // 10. verified 禁令
  if (r.verificationStatus === 'verified' || draft.verificationStatus === 'verified') {
    issue(errors, 'error', 'VERIFIED_FORBIDDEN', '自动草稿不得为 verified（机器人不得自动设置已核实）');
  }
  if (['pending', 'partial'].indexOf(r.verificationStatus) === -1) {
    issue(errors, 'error', 'VERIFY_STATUS', 'verificationStatus 必须为 pending 或 partial，当前：' + r.verificationStatus);
  }

  // 2. 关键字段
  ['title', 'agency', 'publishDate'].forEach(function (k) {
    if (!String(r[k] || '').trim()) issue(errors, 'error', 'KEY_FIELD_MISSING', '关键字段缺失：' + k);
  });
  if (!String(r.docNumber || '').trim()) {
    if (r.status === '征求意见稿' || r.status === '工作部署') issue(manual, 'manual', 'DOCNUMBER_MISSING', '未识别到文号（' + r.status + '可无文号），需人工确认是否填写「无文号」及依据');
    else issue(errors, 'error', 'KEY_FIELD_MISSING', '关键字段缺失：docNumber（如原文确无文号，需人工核定后填写说明）');
  }
  ['publishDate', 'effectiveDate', 'expiryDate'].forEach(function (k) {
    if (r[k] && !isValidDate(r[k])) issue(errors, 'error', 'DATE_FORMAT', k + ' 不是有效日期：' + r[k]);
  });
  if (!r.keyPoints || !r.keyPoints.length) issue(errors, 'error', 'KEY_POINTS_EMPTY', 'keyPoints 为空');
  if (!String(r.summary || '').trim()) issue(errors, 'error', 'SUMMARY_EMPTY', 'summary 为空');

  // 8. 征求意见稿 ⇒ pending_effective
  if (r.status === '征求意见稿' && r.validity !== 'pending_effective') {
    issue(errors, 'error', 'STATUS_VALIDITY_CONFLICT', 'status=征求意见稿 必须对应 validity=pending_effective，当前 validity=' + (r.validity || '空'));
  }

  // 7. 日期顺序与有效性冲突
  if (r.effectiveDate && r.publishDate && r.effectiveDate < r.publishDate) issue(errors, 'error', 'DATE_ORDER', '实施日期早于发布日期');
  if (r.expiryDate && r.publishDate && r.expiryDate < r.publishDate) issue(errors, 'error', 'DATE_ORDER', '失效日期早于发布日期');
  if (r.expiryDate && r.effectiveDate && r.expiryDate < r.effectiveDate) issue(errors, 'error', 'DATE_ORDER', '失效日期早于实施日期');
  if (r.validity === 'pending_effective' && r.expiryDate) issue(errors, 'error', 'VALIDITY_CONFLICT', 'pending_effective 不应填写失效日期');
  if (['amended', 'repealed', 'expired'].indexOf(r.validity) !== -1 && !r.expiryDate) issue(errors, 'error', 'VALIDITY_CONFLICT', r.validity + ' 必须填写失效日期');
  if (['amended', 'repealed', 'expired'].indexOf(r.validity) !== -1 && r.expiryDate && r.expiryDate > today) issue(warnings, 'warning', 'VALIDITY_FUTURE', '失效日期晚于今天（' + r.expiryDate + '），当前可能仍为 effective，需人工确认');
  if (r.validity === 'effective' && r.expiryDate && r.expiryDate < today) issue(errors, 'error', 'VALIDITY_CONFLICT', 'effective 但失效日期已过（' + r.expiryDate + '），应改为 expired 或核实');
  if (r.validity === 'effective' && r.effectiveDate && r.effectiveDate > today) issue(warnings, 'warning', 'EFFECTIVE_FUTURE', 'effective 但实施日期未到（' + r.effectiveDate + '），可能应为 pending_effective');

  // 3. sourceUrl 可访问性 & 4. 白名单
  const sourceUrl = r.sourceUrl || (draft.source && (draft.source.finalUrl || draft.source.pageUrl)) || '';
  if (!/^https?:\/\//i.test(sourceUrl)) {
    issue(errors, 'error', 'SOURCE_URL', 'sourceUrl 不是 http(s) 链接：' + sourceUrl);
  } else {
    if (!isGovHost(sourceUrl)) {
      if (r.sourceType === 'media_interpretation') issue(warnings, 'warning', 'NON_GOV_SOURCE', '来源不是 .gov.cn 政府域名（媒体/机构解读），需人工确认');
      else issue(errors, 'error', 'NON_GOV_SOURCE', '来源不是 .gov.cn 政府域名，且 sourceType 不是媒体解读：' + sourceUrl);
    }
    if (ctx.offline) {
      issue(warnings, 'warning', 'SOURCE_CHECK_SKIPPED', '离线模式：未检查 sourceUrl 可访问性');
    } else {
      const res = await fetchUrl(sourceUrl, { timeoutSec: 20, retries: 0, hostIntervalMs: 400 });
      if (res.ok) {
        if (dedupe.normUrl(res.finalUrl) !== dedupe.normUrl(sourceUrl)) {
          issue(warnings, 'warning', 'SOURCE_REDIRECT', 'sourceUrl 重定向到：' + res.finalUrl + '（需人工确认是否使用最终地址）');
        }
      } else if (res.errorType === 'blocked') {
        issue(manual, 'manual', 'SOURCE_BLOCKED', 'sourceUrl 返回 HTTP ' + res.status + '（访问受限，未绕过），需人工在浏览器核验');
      } else {
        issue(errors, 'error', 'SOURCE_UNREACHABLE', 'sourceUrl 无法访问：' + res.errorMessage + '（HTTP ' + res.status + '）');
      }
    }
  }

  // 5. 附件
  (r.attachments || []).forEach(function (a, i) {
    if (!/^https?:\/\//i.test(String(a.url || ''))) issue(errors, 'error', 'ATTACHMENT_URL', '附件 ' + (i + 1) + ' URL 非法：' + (a.url || '空'));
    const ext = fileExt(a.url);
    if (ext && ALLOWED_ATT_EXT.indexOf(ext) === -1) issue(warnings, 'warning', 'ATTACHMENT_TYPE', '附件 ' + (a.name || a.url) + ' 类型 .' + ext + ' 不在常见范围');
    if (!ext) issue(warnings, 'warning', 'ATTACHMENT_TYPE', '附件 ' + (a.name || a.url) + ' 无法从 URL 判断类型，需人工确认');
  });
  (draft.attachments || []).forEach(function (a) {
    if (a.fetchStatus && a.fetchStatus !== 'ok') {
      issue(errors, 'error', 'ATTACHMENT_FETCH_FAILED', '附件抓取失败：' + (a.name || a.url) + '（' + (a.fetchError || a.fetchStatus) + '）');
    } else if (a.textStatus && a.textStatus !== 'ok') {
      issue(manual, 'manual', 'ATTACHMENT_TEXT_UNPARSED', '附件无法自动解析（' + (a.note || a.textStatus) + '），需人工核验：' + (a.name || a.url));
    }
  });

  // 6. 重复政策
  const dup = dedupe.matchPolicies({
    url: sourceUrl, finalUrl: draft.source && draft.source.finalUrl, title: r.title, agency: r.agency,
    publishDate: r.publishDate, docNumber: r.docNumber, contentHash: draft.page.contentHash
  }, ctx.policies);
  if (dup.status === 'already_in_library') {
    issue(errors, 'error', 'DUPLICATE_IN_LIBRARY', '与正式库记录重复：' + dup.matches.map(function (m) { return m.policyId + '(' + m.by + ')'; }).join('、'));
  } else if (dup.status === 'possible_duplicate') {
    issue(warnings, 'warning', 'POSSIBLE_DUPLICATE', '与正式库记录相似，疑似重复（不得自动合并）：' + dup.matches.map(function (m) { return m.policyId + '(' + m.by + ',' + m.score + ')'; }).join('、'));
  }

  // 9. 证据
  const evidence = r.evidence || {};
  const keyFields = ['title', 'agency', 'docNumber', 'publishDate', 'effectiveDate', 'expiryDate', 'status', 'validity', 'summary', 'keyPoints'];
  keyFields.forEach(function (k) {
    const ev = evidence[k];
    if (!Array.isArray(ev) || !ev.length) {
      issue(manual, 'manual', 'EVIDENCE_MISSING', '字段 ' + k + ' 缺少原文证据，需人工核对');
      return;
    }
    ev.forEach(function (e) {
      if (!e.quote) { issue(manual, 'manual', 'EVIDENCE_QUOTE_EMPTY', '字段 ' + k + ' 的证据 quote 为空'); return; }
      if (!e.location) issue(warnings, 'warning', 'EVIDENCE_LOCATION_EMPTY', '字段 ' + k + ' 的证据缺少 location（章节/页码）');
      const q = normForQuote(e.quote);
      if (q.length >= 8 && fullText.indexOf(q) === -1) {
        // 引文可能来自附件（草稿仅保存前 600 字摘要）→ 提示人工核对，不直接判定造假
        issue(manual, 'manual', 'EVIDENCE_QUOTE_NOT_FOUND', '字段 ' + k + ' 的证据引文未在已存正文中逐字命中（可能来自附件或经改写），需人工核对：' + e.quote.slice(0, 40));
      }
    });
  });

  // 11. 疑似政策更新
  const matchedIds = (draft.dedupe && draft.dedupe.matchedPolicyIds) || [];
  let suspectedUpdate = !!(draft.dedupe && draft.dedupe.suspectedUpdate);
  const policyHash = ctx.policyHashes;
  matchedIds.forEach(function (pid) {
    if (policyHash[pid] && policyHash[pid] !== draft.page.contentHash) suspectedUpdate = true;
  });
  if (suspectedUpdate) {
    issue(warnings, 'warning', 'SUSPECTED_UPDATE', '正文 Hash 与库内记录或历史版本不一致，进入「疑似政策更新」队列，不自动覆盖旧记录');
  }

  // 草稿自身风险提示
  (draft.risks || []).forEach(function (x) { issue(manual, 'manual', 'DRAFT_RISK', x); });
  (r.warnings || []).forEach(function (x) { issue(warnings, 'warning', 'AI_WARNING', String(x)); });

  return { errors: errors, warnings: warnings, manual: manual, suspectedUpdate: suspectedUpdate, dupMatches: dup.matches };
}

function renderMarkdown(report) {
  const s = report.summary;
  const L = [];
  L.push('# 政策草稿校验报告（' + report.date + '）', '');
  L.push('- 生成时间：' + report.generatedAt);
  L.push('- 草稿数：' + s.total + '（技术校验通过 ' + s.passed + ' / 阻断 ' + s.blocked + ' / 待人工审核 ' + s.total + '）');
  L.push('- AI 状态：' + Object.keys(s.aiStatus).map(function (k) { return k + ' ' + s.aiStatus[k]; }).join(' · '));
  L.push('- 疑似政策更新：' + s.suspectedUpdates + ' 条；疑似重复：' + s.possibleDuplicates + ' 条');
  if (report.sourceHealthAlert) L.push('- **来源健康告警**：' + report.sourceHealthAlert);
  L.push('- 说明：本报告只做结构与技术校验。**法律效力、正式/征求意见状态、失效判断必须人工复核**；草稿不会自动写入 `data/policies.json`，也不会计入网站正式统计。', '');

  L.push('## 一、汇总', '');
  L.push('| 候选ID | 标题 | 来源 | AI | 阻断错误 | 警告 | 人工核对 | 疑似更新 | 结论 |');
  L.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- |');
  report.items.forEach(function (it) {
    L.push('| ' + it.candidateId + ' | ' + String(it.title || '').replace(/\|/g, '\\|').slice(0, 40) + ' | ' + it.province + ' | ' + it.aiStatus + ' | ' +
      it.errors.length + ' | ' + it.warnings.length + ' | ' + it.manual.length + ' | ' + (it.suspectedUpdate ? '是' : '—') + ' | ' +
      (it.errors.length ? '阻断' : '通过技术校验，待人工审核') + ' |');
  });
  L.push('');

  L.push('## 二、逐条明细', '');
  report.items.forEach(function (it) {
    L.push('### ' + it.candidateId + ' · ' + (it.title || '（无标题）'), '');
    L.push('- 来源：' + (it.sourceUrl || '—') + '（' + it.sourceName + '，' + it.province + '）');
    L.push('- 草稿：`' + it.draftPath + '`');
    if (it.aiStatus === 'ok') {
      L.push('- AI 建议：status=' + (it.fields.status || '空') + ' · validity=' + (it.fields.validity || '空') + ' · docNumber=' + (it.fields.docNumber || '空') + ' · publishDate=' + (it.fields.publishDate || '空') + ' · verificationStatus=' + it.fields.verificationStatus);
    } else {
      L.push('- AI 状态：' + it.aiStatus + (it.aiMessage ? '（' + it.aiMessage + '）' : ''));
    }
    if (it.errors.length) {
      L.push('- **阻断错误**：');
      it.errors.forEach(function (e) { L.push('  - [' + e.code + '] ' + e.message); });
    }
    if (it.warnings.length) {
      L.push('- 警告：');
      it.warnings.forEach(function (e) { L.push('  - [' + e.code + '] ' + e.message); });
    }
    if (it.manual.length) {
      L.push('- 需人工核对：');
      it.manual.forEach(function (e) { L.push('  - [' + e.code + '] ' + e.message); });
    }
    if (!it.errors.length && !it.warnings.length && !it.manual.length) L.push('- 未发现问题');
    L.push('');
  });

  L.push('## 三、疑似政策更新队列', '');
  const ups = report.items.filter(function (it) { return it.suspectedUpdate; });
  if (!ups.length) L.push('无。', '');
  else { ups.forEach(function (it) { L.push('- ' + it.candidateId + '：' + (it.title || '') + '（不自动覆盖旧记录，需人工比对原文）'); }); L.push(''); }

  L.push('## 四、疑似重复', '');
  const dups = report.items.filter(function (it) { return it.dupMatches && it.dupMatches.length; });
  if (!dups.length) L.push('无。', '');
  else {
    dups.forEach(function (it) {
      L.push('- ' + it.candidateId + '：' + it.dupMatches.map(function (m) { return m.policyId + '（' + m.by + '，' + m.score + '）'; }).join('、'));
    });
    L.push('');
  }

  L.push('## 五、人工审核清单（逐条确认）', '');
  L.push('- [ ] 文件性质：正式文件 / 征求意见稿 / 政策答复 / 工作部署 / 转载解读');
  L.push('- [ ] 文号、发文机关、发布日期、实施日期、失效日期与原文逐字核对');
  L.push('- [ ] 有效性（effective / pending_effective / amended / repealed / expired）及依据');
  L.push('- [ ] 摘要与关键条款是否忠实原文，是否把解读/新闻当成条文');
  L.push('- [ ] 来源核验等级（verified / partial / pending / disputed）由人工最终确定');
  L.push('- [ ] 审核通过后，手工写入 `data/policies.json` 并运行 `node tools/build-data.js`、`node tools/check-data.js --strict`、`node tools/check-readme.js`');
  L.push('');
  return L.join('\n');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const policies = JSON.parse(fs.readFileSync(POLICIES_PATH, 'utf8')).policies || [];
  const policyHashes = {};
  policies.forEach(function (p) { if (p.originalText) policyHashes[p.id] = dedupe.policyTextHash(p); });
  const ctx = { policies: policies, policyHashes: policyHashes, offline: args.offline };

  // 12. 来源健康阈值告警
  let healthAlert = '';
  try {
    const cand = JSON.parse(fs.readFileSync(CANDIDATES_PATH, 'utf8'));
    const s = cand.summary || {};
    if (s.aborted) healthAlert = '最近一次扫描因成功源不足已中止，候选未覆盖：' + (s.sourcesOk || 0) + '/' + (s.sourcesEnabled || 0);
    else if (s.sourcesEnabled && (s.sourcesOk / s.sourcesEnabled) < 0.5) healthAlert = '最近一次扫描成功源比例偏低：' + s.sourcesOk + '/' + s.sourcesEnabled;
    else if (s.sourcesOk === 0 && s.sourcesEnabled > 0) healthAlert = '最近一次扫描没有任何来源成功，不能把「未发现候选」当成正常结果';
  } catch (e) { healthAlert = '无法读取 data/candidates.json，未能核对来源健康状态'; }

  const files = listDraftFiles(args.draftsDir);
  const items = [];
  const aiStatusCount = {};
  for (let i = 0; i < files.length; i++) {
    const draft = JSON.parse(fs.readFileSync(files[i], 'utf8'));
    const res = await validateOne(draft, ctx);
    const aiStatus = draft.ai ? draft.ai.status : 'none';
    aiStatusCount[aiStatus] = (aiStatusCount[aiStatus] || 0) + 1;
    const r = draft.ai && draft.ai.result ? draft.ai.result : {};
    items.push({
      candidateId: draft.candidateId,
      title: (r.title || (draft.page && draft.page.title) || (draft.listing && draft.listing.title) || ''),
      sourceUrl: r.sourceUrl || (draft.source && draft.source.pageUrl) || '',
      sourceName: (draft.source && draft.source.sourceName) || '',
      province: (draft.source && draft.source.province) || '',
      draftPath: path.relative(ROOT, files[i]).replace(/\\/g, '/'),
      aiStatus: aiStatus,
      aiMessage: draft.ai && draft.ai.message ? draft.ai.message : (draft.ai && draft.ai.error ? draft.ai.error : ''),
      fields: {
        status: r.status || '', validity: r.validity || '', docNumber: r.docNumber || '',
        publishDate: r.publishDate || '', verificationStatus: r.verificationStatus || ''
      },
      errors: res.errors, warnings: res.warnings, manual: res.manual,
      suspectedUpdate: !!res.suspectedUpdate, dupMatches: res.dupMatches || []
    });
    const tag = res.errors.length ? 'BLOCKED' : 'PASS   ';
    console.log(tag + ' ' + draft.candidateId + '  错误 ' + res.errors.length + ' / 警告 ' + res.warnings.length + ' / 人工核对 ' + res.manual.length);
  }

  const summary = {
    total: items.length,
    passed: items.filter(function (x) { return x.errors.length === 0; }).length,
    blocked: items.filter(function (x) { return x.errors.length > 0; }).length,
    suspectedUpdates: items.filter(function (x) { return x.suspectedUpdate; }).length,
    possibleDuplicates: items.filter(function (x) { return x.dupMatches && x.dupMatches.length; }).length,
    aiStatus: aiStatusCount
  };
  const date = todayStr();
  const report = { generatedAt: nowStr(), date: date, offline: args.offline, summary: summary, sourceHealthAlert: healthAlert, items: items };

  const md = renderMarkdown(report);
  if (args.reportFile) {
    fs.mkdirSync(path.dirname(args.reportFile), { recursive: true });
    fs.writeFileSync(args.reportFile, md, 'utf8');
    console.log('\n报告：' + args.reportFile);
  } else {
    fs.mkdirSync(args.reportDir, { recursive: true });
    const mdPath = path.join(args.reportDir, 'review-report-' + date + '.md');
    const jsonPath = path.join(args.reportDir, 'review-report-' + date + '.json');
    fs.writeFileSync(mdPath, md, 'utf8');
    fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2) + '\n', 'utf8');
    console.log('\n报告：' + path.relative(ROOT, mdPath) + ' / ' + path.relative(ROOT, jsonPath));
  }
  console.log('草稿 ' + summary.total + ' 份：技术校验通过 ' + summary.passed + '，阻断 ' + summary.blocked + '，疑似更新 ' + summary.suspectedUpdates + '，疑似重复 ' + summary.possibleDuplicates);
  if (healthAlert) console.log('[告警] ' + healthAlert);
  if (summary.blocked > 0 && !args.noFail) process.exitCode = 1;
}

main().catch(function (err) {
  console.error('草稿校验失败：' + err.message);
  process.exitCode = 1;
});

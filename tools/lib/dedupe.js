/* =============================================================
   tools/lib/dedupe.js — 规范化与去重判断（候选 / 草稿 / 正式库共用）

   去重优先级（任务书 §12）：
     1. 规范化 URL
     2. 文号 + 发文机关
     3. 标题规范化 + 发布机关 + 日期
     4. 正文 Hash / 内容指纹
     5. 相似标题 → 只标记 possible_duplicate，不自动合并
   ============================================================= */
'use strict';

const { contentHash, normalizeForHash } = require('./text');

function normUrl(u) {
  let s = String(u || '').trim();
  if (!s) return '';
  try {
    const url = new URL(s);
    let host = url.hostname.toLowerCase().replace(/^www\./, '');
    let pathname = url.pathname.replace(/\/+$/, '');
    const params = [];
    url.searchParams.forEach(function (v, k) {
      if (/^utm_/i.test(k)) return;
      params.push(k + '=' + v);
    });
    params.sort();
    return host + pathname + (params.length ? '?' + params.join('&') : '');
  } catch (e) {
    return s.replace(/^https?:\/\//i, '').replace(/^www\./i, '').split('#')[0].replace(/\/+$/, '');
  }
}

function normTitle(t) {
  return String(t || '')
    .replace(/[\s\u3000（）()《》〈〉【】\[\]：:，,。、·\-—_/\\|"“”‘’']/g, '')
    .toLowerCase();
}

function toHalfWidthDigits(s) {
  return String(s || '').replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); });
}

function normDocNumber(s) {
  let x = toHalfWidthDigits(String(s || '')).replace(/\s+/g, '');
  x = x.replace(/[（(\[]/g, '〔').replace(/[）)\]]/g, '〕');
  x = x.replace(/【/g, '〔').replace(/】/g, '〕');
  return x;
}

const DOC_NUMBER_RE = /([\u4e00-\u9fa5A-Za-z]{2,16})\s*[〔\[（(【]\s*((?:19|20)\d{2})\s*[〕\]）)】]\s*(?:第\s*)?(\d+)\s*号/;

function extractDocNumber(text) {
  const m = DOC_NUMBER_RE.exec(String(text || ''));
  if (!m) return '';
  return normDocNumber(m[0]);
}

function bigrams(s) {
  const out = [];
  for (let i = 0; i < s.length - 1; i++) out.push(s.slice(i, i + 2));
  return out;
}

/** Dice 系数（0~1），用于标题相似度 */
function similarity(a, b) {
  const x = normTitle(a), y = normTitle(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const A = bigrams(x), B = bigrams(y);
  if (!A.length || !B.length) return 0;
  const map = {};
  A.forEach(function (g) { map[g] = (map[g] || 0) + 1; });
  let hit = 0;
  B.forEach(function (g) { if (map[g] > 0) { hit++; map[g]--; } });
  return (2 * hit) / (A.length + B.length);
}

function agencyOverlap(a, b) {
  const x = String(a || '').replace(/\s+/g, '');
  const y = String(b || '').replace(/\s+/g, '');
  if (!x || !y) return false;
  return x === y || x.indexOf(y) !== -1 || y.indexOf(x) !== -1;
}

function policyTextHash(p) {
  if (!p || !p.originalText) return '';
  return contentHash(p.originalText);
}

/**
 * 与正式库比对
 * @param {object} item {url, finalUrl, title, agency, publishDate, docNumber, contentHash, province}
 * @param {Array} policies 正式库记录
 * @returns {{status:string, matches:Array<{policyId:string, by:string, score:number}>}}
 */
function matchPolicies(item, policies) {
  const matches = [];
  const urls = [item.url, item.finalUrl].filter(Boolean).map(normUrl);
  const docNo = normDocNumber(item.docNumber || extractDocNumber(item.title || ''));
  const title = item.title || '';
  (policies || []).forEach(function (p) {
    let by = '';
    let score = 1;
    if (urls.length && p.sourceUrl && urls.indexOf(normUrl(p.sourceUrl)) !== -1) {
      by = 'url';
    } else if (docNo && p.docNumber && normDocNumber(p.docNumber) === docNo && (!item.agency || agencyOverlap(item.agency, p.agency) || !p.agency)) {
      by = 'docNumber+agency';
    } else if (title && p.title && normTitle(title) === normTitle(p.title)) {
      const agOk = !item.agency || agencyOverlap(item.agency, p.agency);
      const dateOk = !item.publishDate || !p.publishDate || item.publishDate === p.publishDate;
      if (agOk && dateOk) { by = 'title+agency+date'; }
      else { by = 'title'; score = 0.95; }
    } else if (item.contentHash && policyTextHash(p) && item.contentHash === policyTextHash(p)) {
      by = 'contentHash';
    } else if (title && p.title) {
      const sim = similarity(title, p.title);
      if (sim >= 0.88) { by = 'similarTitle'; score = Number(sim.toFixed(2)); }
    }
    if (by) matches.push({ policyId: p.id, by: by, score: score });
  });
  if (!matches.length) return { status: '', matches: [] };
  const exact = matches.some(function (m) { return m.by !== 'similarTitle' && !(m.by === 'title' && m.score < 1); });
  return { status: exact ? 'already_in_library' : 'possible_duplicate', matches: matches };
}

/** 候选之间互相查重：只标记，不合并、不删除 */
function markCandidateDuplicates(items) {
  for (let i = 0; i < items.length; i++) {
    const a = items[i];
    if (a.duplicateOf && a.duplicateOf.length) continue;
    const dups = [];
    for (let j = 0; j < items.length; j++) {
      if (i === j) continue;
      const b = items[j];
      let by = '';
      if (a.docNumber && b.docNumber && normDocNumber(a.docNumber) === normDocNumber(b.docNumber)) by = 'docNumber';
      else if (a.title && b.title && normTitle(a.title) === normTitle(b.title)) by = 'sameTitle';
      else if (a.title && b.title && similarity(a.title, b.title) >= 0.9) by = 'similarTitle';
      if (by) dups.push({ id: b.id, by: by });
    }
    if (dups.length) {
      a.possibleDuplicates = dups;
      const ids = dups.map(function (d) { return d.id + '(' + d.by + ')'; }).join('、');
      if (!a.status || a.status === 'new') {
        a.status = 'possible_duplicate';
      } else if (a.status === 'needs_manual_check') {
        // 新闻类候选保留「需人工检查」主状态，重复信息写入原因，避免被当成普通政策重复项
        if (!Array.isArray(a.statusReasons)) a.statusReasons = [];
        if (!a.statusReasons.some(function (r) { return r.indexOf('与其他候选疑似重复') !== -1; })) {
          a.statusReasons.push('与其他候选疑似重复：' + ids);
        }
      }
    }
  }
  return items;
}

module.exports = {
  normUrl, normTitle, normDocNumber, extractDocNumber, similarity,
  matchPolicies, markCandidateDuplicates, policyTextHash, normalizeForHash, contentHash
};

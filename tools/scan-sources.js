#!/usr/bin/env node
/* =============================================================
   scan-sources.js — 政策候选发现（半自动更新的第一步）

   读取 tools/monitor-config.json 中的监测源，抓取公开政府栏目页，
   按关键词筛出可能相关的政策链接，输出：
     data/candidates.json   结构化候选（供后续脚本或人工处理）
     docs/候选清单.md        可读清单（供人工核验）

   重要：候选只是线索，verificationStatus 一律未入库；
   人工核对官方原文后，才按 docs/录入规范.md 写入 policies.json。

   用法：node tools/scan-sources.js
   无第三方依赖；借助系统 curl 处理代理、重定向与压缩。
   ============================================================= */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(__dirname, 'monitor-config.json');
const POLICIES_PATH = path.join(ROOT, 'data', 'policies.json');
const OUT_JSON = path.join(ROOT, 'data', 'candidates.json');
const OUT_MD = path.join(ROOT, 'docs', '候选清单.md');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const MARK = '__FAPD_STATUS__';

/** 依据 meta charset 解码 HTML（政府站仍有 GBK 页面） */
function decodeBody(buf) {
  let enc = '';
  const head = buf.slice(0, 4096).toString('latin1');
  let m = /<meta[^>]*charset\s*=\s*["']?([\w-]+)/i.exec(head);
  if (!m) m = /charset\s*=\s*["']?([\w-]+)/i.exec(head);
  if (m) enc = m[1].toLowerCase();
  if (['gb2312', 'gbk', 'gb18030'].indexOf(enc) !== -1) {
    try { return new TextDecoder('gb18030').decode(buf); } catch (e) { /* fall through */ }
  }
  if (!enc || enc === 'utf-8' || enc === 'utf8') return buf.toString('utf8');
  try { return new TextDecoder(enc).decode(buf); } catch (e) { return buf.toString('utf8'); }
}

/** 用系统 curl 抓取页面：自动跟随重定向、解压、走环境代理 */
function curlText(url, timeoutSec) {
  return new Promise(function (resolve, reject) {
    const args = [
      '-sSL', '--compressed', '--max-time', String(timeoutSec || 20), '-A', UA,
      '-w', '\n' + MARK + '%{http_code}__URL__%{url_effective}', url
    ];
    execFile('curl', args, {
      encoding: 'buffer', maxBuffer: 6 * 1024 * 1024, timeout: (timeoutSec + 5) * 1000
    }, function (err, stdout) {
      if (err && !stdout) return reject(new Error(err.message || 'curl failed'));
      const buf = Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout || '');
      const marker = Buffer.from('\n' + MARK);
      const idx = buf.lastIndexOf(marker);
      if (idx < 0) return reject(new Error('curl 输出缺少状态标记'));
      const meta = buf.slice(idx + marker.length).toString('utf8').trim();
      const mm = /^(\d+)__URL__([\s\S]*)$/.exec(meta);
      const status = mm ? Number(mm[1]) : 0;
      const finalUrl = mm && mm[2] ? mm[2] : url;
      if (status !== 200) {
        let detail = '';
        if (err) {
          const m = /(curl: \(\d+\)[^\r\n]*)/.exec(err.message || '');
          detail = m ? m[1] : String(err.code || 'curl failed');
        }
        return reject(new Error('HTTP ' + status + (detail ? ' · ' + detail : '')));
      }
      resolve({ body: decodeBody(buf.slice(0, idx)), finalUrl: finalUrl });
    });
  });
}

/** 提取页面中的 a 链接，返回 {title, url}（绝对地址） */
function extractLinks(html, baseUrl) {
  const out = [];
  const re = /<a\b[^>]*?href\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const href = (m[2] || '').trim();
    if (!href || /^(javascript:|#|mailto:|tel:)/i.test(href)) continue;
    let abs;
    try { abs = new URL(href, baseUrl).href; } catch (e) { continue; }
    if (!/^https?:/i.test(abs)) continue;
    const title = String(m[3] || '')
      .replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/\s+/g, ' ')
      .trim();
    if (title.length < 6) continue;
    out.push({ title: title, url: abs });
  }
  return out;
}

/** 关键词匹配；命中排除词直接丢弃 */
function matchedKeywords(text, keywords, excludes) {
  let hay = String(text || '');
  try { hay += ' ' + decodeURIComponent(hay); } catch (e) { /* 保留原文 */ }
  hay = hay.toLowerCase();
  if ((excludes || []).some(function (k) { return hay.indexOf(String(k).toLowerCase()) !== -1; })) return [];
  return (keywords || []).filter(function (k) { return hay.indexOf(String(k).toLowerCase()) !== -1; });
}

/** 从 URL / 标题中猜测发布日期，猜不到留空 */
function extractDate(url, title) {
  const patterns = [
    /t(20\d{2})(\d{2})(\d{2})/,
    /(20\d{2})[-/.年](\d{1,2})[-/.月](\d{1,2})/,
    /art\/(20\d{2})\/(\d{1,2})\/(\d{1,2})/,
    /\/(20\d{2})\/(\d{2})\/(\d{2})\//
  ];
  for (let i = 0; i < patterns.length; i++) {
    const m = patterns[i].exec(url) || patterns[i].exec(title || '');
    if (!m) continue;
    const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    if (y >= 2015 && y <= 2100 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      return y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0');
    }
  }
  return '';
}

function normUrl(u) {
  return String(u || '').replace(/^https?:\/\//i, '').replace(/^www\./i, '').split('#')[0].replace(/\/+$/, '');
}

function normTitle(t) {
  return String(t || '').replace(/[\s（）()《》【】\[\]：:，,。、·\-—_]/g, '').toLowerCase();
}

function loadPolicies() {
  try {
    const data = JSON.parse(fs.readFileSync(POLICIES_PATH, 'utf8'));
    return Array.isArray(data.policies) ? data.policies : [];
  } catch (e) { return []; }
}

function loadOldFirstSeen() {
  const map = {};
  try {
    const old = JSON.parse(fs.readFileSync(OUT_JSON, 'utf8'));
    (old.items || []).forEach(function (it) { if (it.id && it.firstSeenAt) map[it.id] = it.firstSeenAt; });
  } catch (e) { /* 首次运行 */ }
  return map;
}

function renderMarkdown(cand, config) {
  const s = cand.summary;
  const lines = [
    '# 政策候选清单（自动生成）',
    '',
    '- 生成时间：' + cand.generatedAt,
    '- 监测范围：' + cand.provinces.join('、'),
    '- 监测源：' + s.sourcesTotal + ' 个（成功 ' + s.sourcesOk + ' / 失败 ' + s.sourcesFailed + '）',
    '- 候选：' + s.itemsTotal + ' 条（新候选 ' + s.newItems + ' / 疑似已收录 ' + s.inLibrary + '）',
    '- 说明：候选来自公开政府栏目页，仅作线索，**未核实前不得作为用地审批或备案依据**。人工核对官方原文后按 `docs/录入规范.md` 写入 `data/policies.json`，再执行 `node tools/build-data.js` 与 `node tools/check-data.js`。',
    ''
  ];
  const groups = {};
  cand.items.forEach(function (it) { (groups[it.province] = groups[it.province] || []).push(it); });
  config.provinces.forEach(function (prov) {
    const list = groups[prov];
    if (!list || !list.length) return;
    lines.push('## ' + prov + '（' + list.length + '）', '');
    lines.push('| 标题 | 日期 | 命中词 | 来源栏目 | 状态 |', '| --- | --- | --- | --- | --- |');
    list.forEach(function (it) {
      const t = '[' + String(it.title).replace(/\|/g, '\\|') + '](' + it.url + ')';
      lines.push('| ' + t + ' | ' + (it.publishedDate || '—') + ' | ' + it.keywords.join('、') + ' | ' + it.sourceName + ' | ' + (it.inLibrary ? '疑似已收录' : '新候选') + ' |');
    });
    lines.push('');
  });
  if (cand.failedSources.length) {
    lines.push('## 抓取失败的源', '');
    lines.push('| 源 | 地址 | 原因 |', '| --- | --- | --- |');
    cand.failedSources.forEach(function (f) {
      lines.push('| ' + f.name + ' | ' + f.url + ' | ' + String(f.error).replace(/\s+/g, ' ').replace(/\|/g, '\\|').slice(0, 160) + ' |');
    });
    lines.push('');
  }
  if (!cand.items.length) {
    lines.push('本次未命中候选。可检查 `tools/monitor-config.json` 中的栏目 URL 是否仍然有效。', '');
  }
  return lines.join('\n');
}

async function main() {
  const config = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
  const policies = loadPolicies();
  const old = loadOldFirstSeen();
  const d = new Date();
  const now = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') +
    ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  const collected = [];
  const failed = [];
  let ok = 0;

  for (let i = 0; i < config.sources.length; i++) {
    const src = config.sources[i];
    try {
      const res = await curlText(src.url, 20);
      const links = extractLinks(res.body, res.finalUrl);
      const keywords = src.keywords || config.keywords;
      let n = 0;
      for (let j = 0; j < links.length; j++) {
        if (n >= (src.maxItems || 20)) break;
        const link = links[j];
        const kws = matchedKeywords(link.title + ' ' + link.url, keywords, config.excludeKeywords);
        if (!kws.length) continue;
        const id = crypto.createHash('sha1').update(normUrl(link.url)).digest('hex').slice(0, 12);
        collected.push({
          id: id,
          title: link.title,
          url: link.url,
          sourceId: src.id,
          sourceName: src.name,
          province: src.province,
          level: src.level,
          publishedDate: extractDate(link.url, link.title),
          keywords: kws,
          firstSeenAt: old[id] || now,
          inLibrary: false
        });
        n++;
      }
      ok++;
      console.log('OK   ' + src.id + ' links=' + links.length + ' matched=' + n);
    } catch (e) {
      failed.push({ id: src.id, name: src.name, url: src.url, error: e.message });
      console.log('FAIL ' + src.id + ' ' + e.message);
    }
  }

  const dedup = new Map();
  collected.forEach(function (it) {
    const prev = dedup.get(it.id);
    if (!prev || it.firstSeenAt < prev.firstSeenAt) dedup.set(it.id, it);
  });
  const items = Array.from(dedup.values());
  items.forEach(function (it) {
    it.inLibrary = policies.some(function (p) {
      return (p.sourceUrl && normUrl(p.sourceUrl) === normUrl(it.url)) ||
        (p.title && normTitle(p.title) === normTitle(it.title));
    });
  });
  items.sort(function (a, b) {
    if (a.publishedDate !== b.publishedDate) {
      if (!a.publishedDate) return 1;
      if (!b.publishedDate) return -1;
      return b.publishedDate.localeCompare(a.publishedDate);
    }
    return String(b.firstSeenAt).localeCompare(String(a.firstSeenAt));
  });

  // 网络整体失败时（例如从海外环境抓取政府站点）保留上一版候选，避免好数据被空结果覆盖
  if (ok < Math.min(5, config.sources.length)) {
    console.error('成功源仅 ' + ok + '/' + config.sources.length + '，疑似网络不可达；保留原有候选文件不覆盖');
    return;
  }

  const inLib = items.filter(function (x) { return x.inLibrary; }).length;
  const cand = {
    generatedAt: now,
    configVersion: config.version,
    provinces: config.provinces,
    keywords: config.keywords,
    summary: {
      sourcesTotal: config.sources.length,
      sourcesOk: ok,
      sourcesFailed: failed.length,
      itemsTotal: items.length,
      inLibrary: inLib,
      newItems: items.length - inLib
    },
    failedSources: failed,
    items: items
  };
  fs.writeFileSync(OUT_JSON, JSON.stringify(cand, null, 2) + '\n', 'utf8');
  fs.writeFileSync(OUT_MD, renderMarkdown(cand, config), 'utf8');
  console.log('\n候选 ' + items.length + ' 条（新 ' + (items.length - inLib) + '，疑似已收录 ' + inLib + '）；源 ' + ok + '/' + config.sources.length + ' 成功');
  console.log('输出：data/candidates.json，docs/候选清单.md');
}

main().catch(function (err) {
  console.error('扫描失败：' + err.message);
  process.exitCode = 1;
});

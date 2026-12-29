#!/usr/bin/env node
/* =============================================================
   tools/review-server.js — 本地政策草稿审核台（仅本机访问，不部署）

   用途：把「人工审核」从命令行变成网页：查看每天检索到的草稿、
   校验结果与原文，点「通过 / 拒绝」，已通过的草稿可一键写入正式库。

   用法：
     node tools/review-server.js              # 默认 http://127.0.0.1:8787
     node tools/review-server.js --port 8787 --no-open
     node tools/review-server.js --drafts-dir <dir> --report-dir <dir>   # 测试用

   说明：
   - 只监听 127.0.0.1，只提供 review/ 下的页面与白名单静态文件，不暴露仓库其他文件；
   - 审核操作调用 tools/review-draft.js（写草稿 review 字段，不改正式库）；
   - 「写入正式库」调用 tools/promote-drafts.js --apply（仅限默认草稿目录），
     写入后仍需按流程提交 PR、通过 validate 后合并；
   - 本服务不修改 data/policies.json 以外的任何正式数据，不推送、不合并。
   ============================================================= */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawnSync, spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const NODE = process.execPath;

function parseArgs(argv) {
  const out = { port: 8787, draftsDir: path.join(ROOT, 'data', 'drafts'), reportDir: path.join(ROOT, 'data', 'review'), open: true };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--port' && argv[i + 1]) out.port = Number(argv[++i]) || 8787;
    else if (a === '--drafts-dir' && argv[i + 1]) out.draftsDir = path.resolve(argv[++i]);
    else if (a === '--report-dir' && argv[i + 1]) out.reportDir = path.resolve(argv[++i]);
    else if (a === '--no-open') out.open = false;
    else if (a === '--help' || a === '-h') { console.log('用法：node tools/review-server.js [--port 8787] [--no-open] [--drafts-dir <dir>] [--report-dir <dir>]'); process.exit(0); }
  }
  return out;
}

const ARGS = parseArgs(process.argv.slice(2));
const IS_TEST_DIR = path.resolve(ARGS.draftsDir) !== path.resolve(ROOT, 'data', 'drafts');

function listDraftFiles(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  fs.readdirSync(dir).filter(function (d) { return /^\d{4}-\d{2}$/.test(d); }).sort().forEach(function (m) {
    const sub = path.join(dir, m);
    fs.readdirSync(sub).filter(function (f) { return /^candidate-.+\.json$/.test(f); }).sort().forEach(function (f) {
      out.push(path.join(sub, f));
    });
  });
  return out;
}

function readJson(p, fallback) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return fallback; }
}

/** 最新一份校验报告（review-report-*.json），按 candidateId 索引 */
function loadLatestReport() {
  if (!fs.existsSync(ARGS.reportDir)) return { file: '', date: '', summary: null, items: {} };
  const files = fs.readdirSync(ARGS.reportDir).filter(function (f) { return /^review-report-\d{4}-\d{2}-\d{2}\.json$/.test(f); }).sort();
  if (!files.length) return { file: '', date: '', summary: null, items: {} };
  const file = files[files.length - 1];
  const j = readJson(path.join(ARGS.reportDir, file), null) || {};
  const items = {};
  (j.items || []).forEach(function (it) { items[it.candidateId] = it; });
  return { file: file, date: j.date || '', summary: j.summary || null, items: items };
}

function slimItem(d) {
  const rv = d.review || {};
  const page = d.page || {};
  const src = d.source || {};
  const listing = d.listing || {};
  const dedupe = d.dedupe || {};
  return {
    candidateId: d.candidateId,
    title: page.title || listing.title || '',
    sourceName: src.sourceName || '',
    province: src.province || '',
    sourceUrl: src.finalUrl || src.pageUrl || listing.url || '',
    publishDate: page.publishDate || '',
    docNumber: page.docNumber || '',
    bodyChars: page.bodyChars || 0,
    fetchedAt: d.fetchedAt || d.lastSeenAt || '',
    dedupe: { status: dedupe.status || '', suspectedUpdate: !!dedupe.suspectedUpdate, matchedPolicyIds: dedupe.matchedPolicyIds || [] },
    ai: { status: (d.ai && d.ai.status) || 'none', warningsCount: (d.ai && d.ai.warnings && d.ai.warnings.length) || 0 },
    review: {
      status: rv.status || d.reviewStatus || 'pending_review',
      reviewer: rv.reviewer || null,
      reviewedAt: rv.reviewedAt || null,
      verificationStatus: rv.verificationStatus || null,
      comment: rv.comment || null,
      promotedPolicyId: rv.promotedPolicyId || null
    },
    risks: d.risks || []
  };
}

function apiDrafts() {
  const report = loadLatestReport();
  const drafts = [];
  listDraftFiles(ARGS.draftsDir).forEach(function (f) {
    const d = readJson(f, null);
    if (!d) return;
    const item = slimItem(d);
    const r = report.items[item.candidateId];
    item.validation = r ? {
      errors: (r.errors || []).map(function (e) { return { code: e.code, message: e.message }; }),
      warnings: (r.warnings || []).map(function (e) { return { code: e.code, message: e.message }; }),
      manual: (r.manual || []).map(function (e) { return { code: e.code, message: e.message }; })
    } : null;
    drafts.push(item);
  });
  const order = { pending_review: 0, approved: 1, rejected: 2 };
  drafts.sort(function (a, b) {
    const oa = order[a.review.status] === undefined ? 0 : order[a.review.status];
    const ob = order[b.review.status] === undefined ? 0 : order[b.review.status];
    if (oa !== ob) return oa - ob;
    return String(b.fetchedAt).localeCompare(String(a.fetchedAt));
  });
  return { generatedAt: new Date().toISOString(), reportDate: report.date, reportSummary: report.summary, drafts: drafts, isTestDir: IS_TEST_DIR };
}

function apiDraft(id) {
  const files = listDraftFiles(ARGS.draftsDir);
  for (const f of files) {
    const d = readJson(f, null);
    if (d && d.candidateId === id) {
      const report = loadLatestReport();
      const r = report.items[id] || null;
      return {
        ok: true,
        draft: d,
        validation: r ? {
          errors: (r.errors || []).map(function (e) { return { code: e.code, message: e.message }; }),
          warnings: (r.warnings || []).map(function (e) { return { code: e.code, message: e.message }; }),
          manual: (r.manual || []).map(function (e) { return { code: e.code, message: e.message }; })
        } : null
      };
    }
  }
  return { ok: false, error: '找不到草稿：' + id };
}

function runNode(script, args, timeoutMs) {
  const r = spawnSync(NODE, [path.join(__dirname, script)].concat(args), {
    cwd: ROOT, encoding: 'utf8', timeout: timeoutMs || 120000, maxBuffer: 16 * 1024 * 1024
  });
  return { ok: r.status === 0, code: r.status === null ? -1 : r.status, stdout: String(r.stdout || ''), stderr: String(r.stderr || '') };
}

function apiReview(body) {
  const id = String(body.id || '').trim();
  const action = String(body.action || '').trim();
  const reviewer = String(body.reviewer || '').trim();
  const verification = String(body.verification || '').trim();
  const comment = String(body.comment || '').trim();
  const checklist = body.checklist || '';
  if (!id) return { ok: false, error: '缺少草稿 ID' };
  if (['approve', 'reject', 'reset'].indexOf(action) < 0) return { ok: false, error: 'action 只能是 approve / reject / reset' };
  if (!reviewer) return { ok: false, error: '必须填写审核人' };
  const args = ['--id', id, '--reviewer', reviewer, '--drafts-dir', ARGS.draftsDir];
  if (action === 'approve') {
    if (['pending', 'partial', 'verified', 'disputed'].indexOf(verification) < 0) return { ok: false, error: '通过时必须选择核验状态（pending / partial / verified / disputed）' };
    if (verification === 'verified') {
      const ck = typeof checklist === 'string' ? checklist : '';
      const parts = ck === 'all' ? ['source', 'fields', 'evidence', 'status'] : ck.split(',').map(function (x) { return x.trim(); }).filter(Boolean);
      const all4 = ['source', 'fields', 'evidence', 'status'].every(function (k) { return parts.indexOf(k) >= 0; });
      if (!all4) return { ok: false, error: '核验状态选「已核实」时，必须勾选全部 4 项核对（来源、字段、证据、效力）' };
    }
    args.push('--approve', '--verification', verification);
    if (verification === 'verified') args.push('--checklist', 'all');
    if (comment) args.push('--comment', comment);
  } else if (action === 'reject') {
    if (!comment) return { ok: false, error: '拒绝时必须填写原因' };
    args.push('--reject', '--comment', comment);
  } else {
    args.push('--reset');
  }
  const r = runNode('review-draft.js', args, 60000);
  return { ok: r.ok, stdout: r.stdout, stderr: r.stderr, code: r.code };
}

function apiValidate() {
  const r = runNode('validate-drafts.js', ['--no-fail', '--drafts-dir', ARGS.draftsDir, '--report-dir', ARGS.reportDir], 300000);
  return { ok: r.ok, stdout: r.stdout.slice(-6000), stderr: r.stderr.slice(-2000), code: r.code };
}

function apiPromote(body) {
  if (IS_TEST_DIR) return { ok: false, error: '当前使用的是测试草稿目录，禁止写入正式库' };
  const id = String((body && body.id) || '').trim();
  const args = ['--apply'];
  if (id) args.push('--id', id);
  const r = runNode('promote-drafts.js', args, 300000);
  return { ok: r.ok, stdout: r.stdout.slice(-6000), stderr: r.stderr.slice(-2000), code: r.code };
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.ico': 'image/x-icon', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };

function sendFile(res, file) {
  if (!fs.existsSync(file)) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Not Found'); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
}

function sendJson(res, obj, status) {
  const s = JSON.stringify(obj);
  res.writeHead(status || 200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(s);
}

function readBody(req) {
  return new Promise(function (resolve, reject) {
    let size = 0; const chunks = [];
    req.on('data', function (c) { size += c.length; if (size > 1024 * 1024) { reject(new Error('请求体过大')); req.destroy(); return; } chunks.push(c); });
    req.on('end', function () {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (e) { reject(new Error('请求体不是合法 JSON')); }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async function (req, res) {
  const u = new URL(req.url, 'http://127.0.0.1');
  const p = u.pathname;
  try {
    if (req.method === 'GET') {
      if (p === '/' || p === '/index.html' || p === '/review.html') return sendFile(res, path.join(ROOT, 'review', 'index.html'));
      if (p === '/review.js') return sendFile(res, path.join(ROOT, 'review', 'review.js'));
      if (p === '/review.css') return sendFile(res, path.join(ROOT, 'review', 'review.css'));
      if (p === '/favicon.ico') return sendFile(res, path.join(ROOT, 'favicon.ico'));
      if (p === '/api/drafts') return sendJson(res, apiDrafts());
      if (p === '/api/draft') return sendJson(res, apiDraft(String(u.searchParams.get('id') || '')));
      return sendJson(res, { ok: false, error: 'Not Found' }, 404);
    }
    if (req.method === 'POST') {
      let body;
      try { body = await readBody(req); } catch (e) { return sendJson(res, { ok: false, error: e.message }, 400); }
      if (p === '/api/review') return sendJson(res, apiReview(body));
      if (p === '/api/validate') return sendJson(res, apiValidate());
      if (p === '/api/promote') return sendJson(res, apiPromote(body));
      return sendJson(res, { ok: false, error: 'Not Found' }, 404);
    }
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
  } catch (e) {
    sendJson(res, { ok: false, error: String(e && e.message ? e.message : e) }, 500);
  }
});

server.listen(ARGS.port, '127.0.0.1', function () {
  const url = 'http://127.0.0.1:' + ARGS.port + '/';
  console.log('政策草稿审核台已启动：' + url);
  console.log('草稿目录：' + ARGS.draftsDir + (IS_TEST_DIR ? '（测试模式，禁止写入正式库）' : ''));
  console.log('仅本机可访问；按 Ctrl+C 停止。');
  if (ARGS.open) {
    try {
      if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '', url], { stdio: 'ignore', detached: true }).unref();
      else if (process.platform === 'darwin') spawn('open', [url], { stdio: 'ignore', detached: true }).unref();
      else spawn('xdg-open', [url], { stdio: 'ignore', detached: true }).unref();
    } catch (e) { /* ignore */ }
  }
});

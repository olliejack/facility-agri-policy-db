#!/usr/bin/env node
/* =============================================================
   tools/smoke-test.js — 页面与脚本基础测试（CI 快速门禁）

   检查：
     1. tools/*.js、tools/lib/*.js、js/*.js 语法
     2. 页面 HTML 引用的本地 css/js 文件存在
     3. data/policies.js 与 data/policies.json 同步（与 check-data 一致）
     4. js/stats.js 可在 Node 下计算统计，且记录数与 meta 一致
     5. 可选 --site <dir>：部署目录不得含草稿 / 工具 / 密钥 / 报告
     6. 仓库中不得有被提交的 .env（.env.example 允许）

   用法：node tools/smoke-test.js [--site _site]
   ============================================================= */
'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const argv = process.argv.slice(2);
const siteIdx = argv.indexOf('--site');
const SITE = path.resolve(ROOT, siteIdx !== -1 && argv[siteIdx + 1] ? argv[siteIdx + 1] : '_site');
let failures = 0;

function fail(msg) { failures++; console.error('✗ ' + msg); }
function ok(msg) { console.log('✓ ' + msg); }

function listJs(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(function (f) { return f.endsWith('.js'); }).map(function (f) { return path.join(dir, f); });
}

/* 1. 语法检查 */
const jsFiles = listJs(path.join(ROOT, 'tools')).concat(listJs(path.join(ROOT, 'tools', 'lib')), listJs(path.join(ROOT, 'js')));
let bad = 0;
jsFiles.forEach(function (f) {
  const r = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
  if (r.status !== 0) { bad++; fail('语法错误：' + path.relative(ROOT, f) + ' ' + (r.stderr || '').trim()); }
});
if (!bad) ok('脚本语法通过：' + jsFiles.length + ' 个 JS 文件');

/* 2. HTML 本地引用 */
const htmls = ['index.html', 'policies.html', 'province.html', 'detail.html', 'compare.html'];
let refs = 0, missing = 0;
htmls.forEach(function (h) {
  const p = path.join(ROOT, h);
  if (!fs.existsSync(p)) { fail('缺少页面：' + h); return; }
  const html = fs.readFileSync(p, 'utf8');
  const re = /(?:src|href)\s*=\s*["']([^"']+)["']/g;
  let m;
  while ((m = re.exec(html))) {
    const raw = m[1];
    if (/^(https?:|#|mailto:|data:|\{\{)/i.test(raw)) continue;
    const rel = raw.split(/[?#]/)[0].replace(/^\.\//, '');
    if (!rel) continue;
    refs++;
    if (!fs.existsSync(path.join(ROOT, rel))) { missing++; fail(h + ' 引用不存在：' + raw); }
  }
});
if (!missing) ok('页面本地引用通过：' + refs + ' 个引用');

/* 3. 兜底数据同步 */
try {
  const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'policies.json'), 'utf8'));
  const sandbox = {};
  const code = fs.readFileSync(path.join(ROOT, 'data', 'policies.js'), 'utf8');
  new Function('window', code)(sandbox);
  if (JSON.stringify(sandbox.POLICIES) !== JSON.stringify(data)) fail('data/policies.js 与 data/policies.json 不一致');
  else ok('兜底数据同步：' + data.policies.length + ' 条记录');

  /* 4. 统计模块 */
  const Stats = require(path.join(ROOT, 'js', 'stats.js'));
  const st = Stats.compute(data.policies, data.meta);
  if (!st || st.total !== data.policies.length) fail('js/stats.js 计算的总数 ' + (st && st.total) + ' 与记录数 ' + data.policies.length + ' 不一致');
  else ok('统计模块可运行：total=' + st.total);
} catch (e) {
  fail('数据/统计模块检查失败：' + e.message);
}

/* 5. 部署目录 */
if (fs.existsSync(SITE)) {
  const found = [];
  (function walk(d) {
    fs.readdirSync(d, { withFileTypes: true }).forEach(function (ent) {
      const p = path.join(d, ent.name);
      if (ent.isDirectory()) walk(p); else found.push(path.relative(SITE, p).replace(/\\/g, '/'));
    });
  })(SITE);
  const badFiles = found.filter(function (f) {
    return /(^|\/)(tools|docs|logs|data\/drafts|data\/review)(\/|$)/.test(f) || /(^|\/)\.env/.test(f)
      || /candidates\.json|source-health\.json|review-report/.test(f);
  });
  if (badFiles.length) fail('部署目录含敏感/非站点文件：' + badFiles.slice(0, 8).join(', '));
  else ok('部署目录检查通过：' + found.length + ' 个文件');
}

/* 6. 仓库不得提交密钥 */
try {
  const r = spawnSync('git', ['-C', ROOT, 'ls-files'], { encoding: 'utf8' });
  if (r.status === 0) {
    const envTracked = r.stdout.split(/\r?\n/).filter(function (f) { return /(^|\/)\.env(\..+)?$/.test(f) && !/\.env\.example$/.test(f); });
    if (envTracked.length) fail('仓库中跟踪了密钥文件：' + envTracked.join(', '));
    else ok('仓库未跟踪 .env 密钥文件');
  }
} catch (e) { /* git 不可用时跳过 */ }

if (failures) {
  console.error('\n✗ 基础测试失败：' + failures + ' 项');
  process.exit(1);
}
console.log('\n✓ 基础测试全部通过');

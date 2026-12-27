#!/usr/bin/env node
/* =============================================================
   tools/build-site.js — 生成仅含静态网站文件的 _site 目录（Pages 部署用）

   只复制白名单文件：HTML / css / js / assets / 允许的 data 文件。
   显式排除 tools、docs、logs、data/drafts、data/review、候选与健康状态、
   .env、.git 与所有 Markdown，避免把草稿或未审核数据部署到正式网站。

   用法：
     node tools/build-site.js [--out _site] [--check]
       --check 只检查已有目录，不重建（CI 中用于复核）
   ============================================================= */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const argv = process.argv.slice(2);
const CHECK = argv.includes('--check');
const outIdx = argv.indexOf('--out');
const OUT = path.resolve(ROOT, outIdx !== -1 && argv[outIdx + 1] ? argv[outIdx + 1] : '_site');

const HTML_FILES = ['index.html', 'policies.html', 'province.html', 'detail.html', 'compare.html', '.nojekyll', 'favicon.ico'];
const DATA_FILES = ['policies.json', 'policies.js', 'provinces.json', 'provinces.js', 'china-map.js', 'topics.json', 'topics.js'];
const DIRS = ['css', 'js', 'assets'];

function copyDir(from, to) {
  if (!fs.existsSync(from)) return 0;
  let n = 0;
  fs.mkdirSync(to, { recursive: true });
  fs.readdirSync(from, { withFileTypes: true }).forEach(function (ent) {
    const src = path.join(from, ent.name);
    const dst = path.join(to, ent.name);
    if (ent.isDirectory()) n += copyDir(src, dst);
    else if (ent.isFile()) { fs.copyFileSync(src, dst); n++; }
  });
  return n;
}

function walk(dir, out) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach(function (ent) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(p, out);
    else out.push(path.relative(OUT, p).replace(/\\/g, '/'));
  });
  return out;
}

function verify(files) {
  const errors = [];
  const forbidden = files.filter(function (f) {
    return /(^|\/)(tools|docs|logs|data\/drafts|data\/review)(\/|$)/.test(f)
      || /(^|\/)\.env/.test(f) || /(^|\/)\.git(\/|$)/.test(f)
      || /candidates\.json|source-health\.json|review-report/.test(f)
      || /\.(md|log)$/.test(f);
  });
  if (forbidden.length) errors.push('部署目录含禁止文件：' + forbidden.slice(0, 12).join(', '));
  HTML_FILES.forEach(function (f) { if (f !== '.nojekyll' && !files.includes(f)) errors.push('缺少页面文件：' + f); });
  DATA_FILES.forEach(function (f) { if (!files.includes('data/' + f)) errors.push('缺少数据文件：data/' + f); });
  return errors;
}

if (!CHECK) {
  if (fs.existsSync(OUT)) fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  let count = 0;
  HTML_FILES.forEach(function (f) {
    const src = path.join(ROOT, f);
    if (fs.existsSync(src)) { fs.copyFileSync(src, path.join(OUT, f)); count++; }
  });
  DIRS.forEach(function (d) { count += copyDir(path.join(ROOT, d), path.join(OUT, d)); });
  fs.mkdirSync(path.join(OUT, 'data'), { recursive: true });
  DATA_FILES.forEach(function (f) {
    const src = path.join(ROOT, 'data', f);
    if (!fs.existsSync(src)) throw new Error('缺少 data/' + f + '，请先运行 node tools/build-data.js');
    fs.copyFileSync(src, path.join(OUT, 'data', f));
    count++;
  });
  console.log('[build-site] 已生成 ' + path.relative(ROOT, OUT) + '，共 ' + count + ' 个文件');
}

const files = walk(OUT, []);
const errors = verify(files);
if (errors.length) {
  errors.forEach(function (e) { console.error('✗ ' + e); });
  process.exit(1);
}
console.log('[build-site] 检查通过：' + files.length + ' 个文件，无草稿 / 工具 / 密钥 / 报告文件');

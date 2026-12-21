#!/usr/bin/env node
/* tools/update-readme-stats.js — 重新生成 README.md 的统计区块（数字来自 data/policies.json） */
'use strict';
const fs = require('fs');
const path = require('path');
const lib = require('./readme-stats.js');

const data = lib.loadData(lib.ROOT);
const PolicyStats = require(path.join(lib.ROOT, 'js', 'stats.js'));
const block = lib.renderBlock(PolicyStats.compute(data.policies, data.meta));
const file = path.join(lib.ROOT, 'README.md');
const readme = fs.readFileSync(file, 'utf8');
const i = readme.indexOf(lib.START);
const j = readme.indexOf(lib.END);
if (i < 0 || j < 0 || j < i) {
  console.error('README.md 缺少 ' + lib.START + ' / ' + lib.END + ' 标记，未修改文件');
  process.exit(1);
}
// 保持 README 既有行尾风格，避免 Windows/LF 混用产生无意义 diff
const eol = readme.indexOf('\r\n') !== -1 ? '\r\n' : '\n';
const blockToWrite = eol === '\n' ? block : block.replace(/\n/g, '\r\n');
const out = readme.slice(0, i) + blockToWrite + readme.slice(j + lib.END.length);
fs.writeFileSync(file, out, 'utf8');
console.log('[update-readme-stats] 已更新 README.md 统计区块（' + data.policies.length + ' 条记录）');

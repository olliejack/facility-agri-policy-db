#!/usr/bin/env node
/* tools/check-readme.js — 校验 README.md 统计区块与 data/policies.json 是否一致 */
'use strict';
const res = require('./readme-stats.js').check();
if (res.ok) {
  console.log('✓ README 统计校验通过：' + res.message);
  process.exit(0);
}
console.error('✗ README 统计校验失败：' + res.message);
if (res.actual) {
  console.error('\n--- README 当前内容 ---\n' + res.actual);
  console.error('\n--- 应为 ---\n' + res.expected);
} else {
  console.error('\n--- 应为 ---\n' + res.expected);
}
console.error('\n请运行 node tools/update-readme-stats.js 重新生成统计区块。');
process.exit(1);

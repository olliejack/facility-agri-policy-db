#!/usr/bin/env node
/* =============================================================
   tools/readme-stats.js — README 统计区块生成/校验的公共库
   数字全部来自 data/policies.json，经 js/stats.js 统一口径计算
   ============================================================= */
'use strict';

const fs = require('fs');
const path = require('path');
const PolicyStats = require(path.join(__dirname, '..', 'js', 'stats.js'));

const ROOT = path.join(__dirname, '..');
const START = '<!-- STATS:START -->';
const END = '<!-- STATS:END -->';
const SITE_VERSION = 'V4.1';
const AUTOMATION_VERSION = 'V5.0';

function loadData(root) {
  const p = path.join(root || ROOT, 'data', 'policies.json');
  const raw = JSON.parse(fs.readFileSync(p, 'utf8'));
  return { meta: raw.meta || {}, policies: raw.policies || [] };
}

function renderBlock(s) {
  return [
    START,
    '> 以下统计区块由 `node tools/update-readme-stats.js` 从 `data/policies.json` 自动生成，`node tools/check-readme.js` 校验；请勿手动修改数字。',
    '',
    '- **版本信息**：网站版本 ' + SITE_VERSION + ' · 后台自动化版本 ' + AUTOMATION_VERSION + ' · 数据版本 `' + s.dataVersion + '` · Schema 版本 `' + s.schemaVersion + '` · 数据库更新时间 ' + s.updatedAt,
    '- **当前数据**：**' + s.total + ' 条政策**（国家级 ' + s.byLevel.national + ' 条、省级 ' + s.byLevel.province + ' 条、市县级 ' + s.byLevel.local + ' 条）',
    '- **有效性**：现行有效 ' + s.effective + ' 条 · 尚未生效 ' + s.pending + ' 条 · 已修订 ' + s.amended + ' 条 · 已废止 ' + s.repealed + ' 条 · 已失效 ' + s.expired + ' 条（历史失效合计 ' + s.historical + ' 条）',
    '- **核验状态**：已核实 ' + s.verified + ' 条 · 部分核实 ' + s.partial + ' 条 · 待核实 ' + s.pendingVerify + ' 条 · 存疑 ' + s.disputed + ' 条（待核验合计 ' + s.needsVerify + ' 条）',
    '- **地区覆盖**：' + s.coveredCount + ' / ' + s.mainlandTotal + ' 个大陆省级行政区有政策记录（不含「全国」记录，港澳台地图单元不纳入大陆覆盖统计）；省级政策涉及 ' + s.provincialLevelCount + ' 个省级地区',
    '- **统计口径**：政策层级、有效性、核验状态三套字段相互独立；全国级政策不计入省份覆盖数；待核验 = 部分核实 + 待核实 + 存疑，不改变有效性归类',
    END
  ].join('\n');
}

function readReadme(root) {
  return fs.readFileSync(path.join(root || ROOT, 'README.md'), 'utf8');
}

/** 返回 { ok, expected, actual, message } */
function check(root) {
  const data = loadData(root);
  const s = PolicyStats.compute(data.policies, data.meta);
  const expected = renderBlock(s);
  const readme = readReadme(root);
  const i = readme.indexOf(START);
  const j = readme.indexOf(END);
  if (i < 0 || j < 0 || j < i) {
    return { ok: false, expected: expected, actual: null, message: 'README.md 缺少 ' + START + ' / ' + END + ' 统计区块标记' };
  }
  // Windows 工作区常为 CRLF，CI（Linux）为 LF；统计内容比较忽略行尾差异
  const actual = readme.slice(i, j + END.length).replace(/\r\n/g, '\n');
  if (actual.trim() !== expected.trim()) {
    return { ok: false, expected: expected, actual: actual, message: 'README.md 统计区块与 data/policies.json 不一致' };
  }
  return { ok: true, expected: expected, actual: actual, message: 'README.md 统计区块与 data/policies.json 一致' };
}

module.exports = { ROOT, START, END, SITE_VERSION, AUTOMATION_VERSION, loadData, renderBlock, readReadme, check };

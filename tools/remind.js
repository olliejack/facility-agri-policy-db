#!/usr/bin/env node
/* =============================================================
   tools/remind.js — 数据维护提醒（按日期扫描待办事项）

   用法：
     node tools/remind.js                              按今天日期扫描
     node tools/remind.js --today 2027-01-01           指定基准日期（测试或补跑）
     node tools/remind.js --skip-demo                  跳过演示数据
     node tools/remind.js --draft-days 180 --verify-days 30 --expiry-days 60
     node tools/remind.js --file 某文件.json

   检查内容（只提示，不修改数据，不阻断；退出码恒为 0）：
     1. 生效状态：实施日期已到但仍「尚未生效」；有效期临近；有效期已过仍「现行有效」
     2. 征求意见稿：发布超过阈值天数，提示核实是否已转正或废止
     3. 核验进度：待核实 / 部分核实记录，收录超过阈值天数，提示安排核验
     4. 关联修订：已修订 / 已废止 / 已失效，但修订依据文件未入库（relatedId 为空）
     5. 信息完整性：现行有效的正式文件 / 政策答复缺少实施日期
   ============================================================= */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const argv = process.argv.slice(2);

function getOpt(name, def) {
  const i = argv.indexOf(name);
  return (i !== -1 && argv[i + 1] !== undefined) ? argv[i + 1] : def;
}
function toInt(v, def) {
  const n = parseInt(v, 10);
  return isNaN(n) ? def : n;
}
function pad2(n) { return (n < 10 ? '0' : '') + n; }
function todayStr() {
  const d = new Date();
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}
function isValidDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const parts = s.split('-').map(Number);
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return dt.getUTCFullYear() === parts[0] && dt.getUTCMonth() === parts[1] - 1 && dt.getUTCDate() === parts[2];
}
function toUtc(s) {
  const parts = s.split('-').map(Number);
  return Date.UTC(parts[0], parts[1] - 1, parts[2]);
}
/** 从 a 到 b 相隔的天数（b 晚于 a 为正） */
function daysBetween(a, b) {
  return Math.round((toUtc(b) - toUtc(a)) / 86400000);
}
function isNonEmptyString(v) { return typeof v === 'string' && v.trim() !== ''; }

const VERIFY_CN = { pending: '待核实', partial: '部分核实', verified: '已核实', disputed: '存疑' };

/* ---------- 参数 ---------- */
const FILE_ARG = getOpt('--file', null);
const TODAY = getOpt('--today', null) || todayStr();
const DRAFT_DAYS = toInt(getOpt('--draft-days', '180'), 180);
const VERIFY_DAYS = toInt(getOpt('--verify-days', '30'), 30);
const EXPIRY_DAYS = toInt(getOpt('--expiry-days', '60'), 60);
const SKIP_DEMO = argv.includes('--skip-demo');

if (!isValidDate(TODAY)) {
  console.error('参数错误：--today 需要 YYYY-MM-DD 格式的日期，当前为「' + TODAY + '」');
  process.exit(1);
}

const jsonPath = FILE_ARG ? path.resolve(process.cwd(), FILE_ARG) : path.join(ROOT, 'data', 'policies.json');
const displayPath = FILE_ARG || 'data/policies.json';

if (!fs.existsSync(jsonPath)) {
  console.error('找不到数据文件：' + jsonPath);
  process.exit(1);
}

let data;
try {
  data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
} catch (e) {
  console.error('数据文件不是合法 JSON：' + e.message);
  process.exit(1);
}

const all = Array.isArray(data.policies) ? data.policies : [];
const list = SKIP_DEMO ? all.filter(function (p) { return p && p.isDemo !== true; }) : all;

/* ---------- 扫描 ---------- */
const SECTIONS = ['生效状态', '征求意见稿', '核验进度', '关联修订', '信息完整性'];
const items = [];

function add(section, p, msg) {
  items.push({ section: section, id: p.id || '-', title: p.title || '', msg: msg });
}

list.forEach(function (p) {
  if (!p || typeof p !== 'object') return;

  /* 1. 生效状态 */
  if (p.validity === 'pending_effective' && isValidDate(p.effectiveDate) && p.effectiveDate <= TODAY) {
    add('生效状态', p, '实施日期 ' + p.effectiveDate + ' 已到，仍标记为「尚未生效」，请确认是否改为现行有效（effective）');
  }
  if (p.validity === 'effective' && isValidDate(p.expiryDate)) {
    const left = daysBetween(TODAY, p.expiryDate);
    if (left < 0) {
      add('生效状态', p, '失效日期 ' + p.expiryDate + ' 已过（' + (-left) + ' 天），仍标记为「现行有效」，请改为已失效（expired）');
    } else if (left <= EXPIRY_DAYS) {
      add('生效状态', p, '有效期至 ' + p.expiryDate + '，还剩 ' + left + ' 天，请准备失效处理或续期文件');
    }
  }

  /* 2. 征求意见稿跟踪 */
  if (p.status === '征求意见稿' && isValidDate(p.publishDate)) {
    const age = daysBetween(p.publishDate, TODAY);
    if (age > DRAFT_DAYS) {
      add('征求意见稿', p, '已发布 ' + age + ' 天（' + p.publishDate + '），超过 ' + DRAFT_DAYS + ' 天，请核实是否已正式发布或废止');
    }
  }

  /* 3. 核验进度 */
  if (['pending', 'partial'].includes(p.verificationStatus) && isValidDate(p.collectedDate)) {
    const age = daysBetween(p.collectedDate, TODAY);
    if (age > VERIFY_DAYS) {
      add('核验进度', p, '收录 ' + age + ' 天（' + p.collectedDate + '）仍为「' + (VERIFY_CN[p.verificationStatus] || p.verificationStatus) + '」，请安排对照官方原文核验');
    }
  }

  /* 4. 关联修订：依据文件未入库 */
  if (['amended', 'repealed', 'expired'].includes(p.validity) && Array.isArray(p.revisionHistory)) {
    p.revisionHistory.forEach(function (r) {
      if (r && !isNonEmptyString(r.relatedId)) {
        add('关联修订', p, '修订/废止依据文件「' + (r.docNumber || '未标注') + '」（' + (r.date || '日期未标注') + '）未入库，建议补录后填写 relatedId');
      }
    });
  }

  /* 5. 信息完整性 */
  if (p.validity === 'effective' && ['正式文件', '政策答复'].includes(p.status) && !isNonEmptyString(p.effectiveDate)) {
    add('信息完整性', p, '标记为现行有效，但未填写实施日期，请补全或确认原文未明确');
  }
});

/* ---------- 输出 ---------- */
function shortTitle(t) {
  const s = String(t || '');
  return s.length > 28 ? s.slice(0, 28) + '…' : s;
}

console.log('');
console.log('中国设施农业政策数据库 · 数据维护提醒');
console.log('数据文件：' + displayPath);
console.log('基准日期：' + TODAY + '（可用 --today 指定）');
console.log('记录数量：' + list.length + (SKIP_DEMO ? '（已跳过演示数据）' : ''));
console.log('');

SECTIONS.forEach(function (sec) {
  const arr = items.filter(function (x) { return x.section === sec; });
  console.log(sec + '（' + arr.length + '）');
  if (!arr.length) {
    console.log('  （无）');
  } else {
    arr.forEach(function (x) {
      console.log('  ! ' + x.id + '  ' + shortTitle(x.title));
      console.log('      ' + x.msg);
    });
  }
  console.log('');
});

if (items.length) {
  console.log('共 ' + items.length + ' 项待办（基准日期 ' + TODAY + '）。处理完成后请重新运行 node tools/build-data.js 与 node tools/check-data.js。');
} else {
  console.log('暂无待办（基准日期 ' + TODAY + '）。');
}
process.exit(0);

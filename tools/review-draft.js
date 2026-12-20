#!/usr/bin/env node
/* =============================================================
   tools/review-draft.js — 人工审核草稿的本地记录工具（V5.0 Sprint 4）

   用途：把审核人的逐条决定写进草稿 JSON 的 review 字段，供
   tools/promote-drafts.js 执行「仅审核通过的草稿可进入正式库」门槛。
   本脚本只改草稿的 review / reviewStatus / history，不修改 data/policies.json。

   用法：
     node tools/review-draft.js --list
     node tools/review-draft.js --id 1d81b9c22489 --approve --reviewer 张三 \
       --verification pending --comment "已核对原文，字段无误" \
       --overrides my-review.json
     node tools/review-draft.js --id 1d81b9c22489 --reject --reviewer 张三 --comment "实为政策解读，不入库"
     node tools/review-draft.js --id 1d81b9c22489 --reset --reviewer 张三

   参数：
     --id <候选ID>            草稿 ID（必填，--list 除外）
     --approve | --reject | --reset
     --reviewer <姓名>        审核人（approve / reject / reset 必填）
     --comment <意见>         审核意见（reject 必填；approve 建议填写）
     --verification <pending|partial|verified|disputed>
                              approve 必填：人工核定的来源核验状态
     --policy-id <ID>         approve 可选：指定正式库政策 ID（缺省自动生成）
     --collected-date <日期>  approve 可选：收录日期（默认当天）
     --overrides <file.json>  approve 可选：覆盖 AI 字段的 JSON 文件（标题/文号/摘要/条款/标签等）
     --set key=value          approve 可选，可重复；value 以 [ 或 { 开头按 JSON 解析
     --checklist a,b,c        approve 可选：source,fields,evidence,status（verified 必须四项齐全）
     --drafts-dir <dir>       草稿目录（默认 data/drafts）
     --no-history             不写 history 记录（测试用）
   ============================================================= */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const ALLOWED_VERIFY = ['pending', 'partial', 'verified', 'disputed'];
const OVERRIDE_KEYS = [
  'title', 'agency', 'docNumber', 'publishDate', 'effectiveDate', 'expiryDate',
  'level', 'province', 'city', 'regionLabel', 'policyType', 'status', 'validity',
  'summary', 'keyPoints', 'tags', 'sourceUrl', 'attachments', 'sourceType',
  'relatedPolicyIds', 'standardTopics'
];

function nowStr() {
  const d = new Date();
  const p = function (n) { return String(n).padStart(2, '0'); };
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
}
function todayStr() { return nowStr().slice(0, 10); }

function parseArgs(argv) {
  const out = {
    id: '', action: '', reviewer: '', comment: '', verification: '', policyId: '', collectedDate: '',
    overridesFile: '', sets: [], checklist: '', draftsDir: path.join(ROOT, 'data', 'drafts'),
    list: false, noHistory: false
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--list') out.list = true;
    else if (a === '--approve') out.action = 'approve';
    else if (a === '--reject') out.action = 'reject';
    else if (a === '--reset') out.action = 'reset';
    else if (a === '--no-history') out.noHistory = true;
    else if (a === '--id' && argv[i + 1]) out.id = argv[++i];
    else if (a === '--reviewer' && argv[i + 1]) out.reviewer = argv[++i];
    else if (a === '--comment' && argv[i + 1]) out.comment = argv[++i];
    else if (a === '--verification' && argv[i + 1]) out.verification = argv[++i];
    else if (a === '--policy-id' && argv[i + 1]) out.policyId = argv[++i];
    else if (a === '--collected-date' && argv[i + 1]) out.collectedDate = argv[++i];
    else if (a === '--overrides' && argv[i + 1]) out.overridesFile = argv[++i];
    else if (a === '--set' && argv[i + 1]) out.sets.push(argv[++i]);
    else if (a === '--checklist' && argv[i + 1]) out.checklist = argv[++i];
    else if (a === '--drafts-dir' && argv[i + 1]) out.draftsDir = path.resolve(argv[++i]);
  }
  return out;
}

function listDrafts(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  fs.readdirSync(dir).filter(function (d) { return /^\d{4}-\d{2}$/.test(d); }).sort().forEach(function (m) {
    fs.readdirSync(path.join(dir, m)).filter(function (f) { return /^candidate-.+\.json$/.test(f); }).sort().forEach(function (f) {
      const p = path.join(dir, m, f);
      try {
        const d = JSON.parse(fs.readFileSync(p, 'utf8'));
        out.push({ path: p, draft: d });
      } catch (e) {
        out.push({ path: p, error: e.message });
      }
    });
  });
  return out;
}

function parseValue(v) {
  const t = String(v).trim();
  if (/^[[{]/.test(t)) {
    try { return JSON.parse(t); } catch (e) { return v; }
  }
  if (t === 'true') return true;
  if (t === 'false') return false;
  return v;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const all = listDrafts(args.draftsDir);

  if (args.list || !args.id) {
    if (!all.length) { console.log('未找到草稿：' + args.draftsDir); return; }
    console.log('草稿 ' + all.length + ' 份（' + args.draftsDir + '）');
    all.forEach(function (x) {
      if (x.error) { console.log('  ' + path.basename(x.path) + ' 解析失败：' + x.error); return; }
      const d = x.draft;
      const rv = d.review || {};
      console.log('  ' + String(d.candidateId).padEnd(14) + ' review=' + String(rv.status || d.reviewStatus || '-').padEnd(16)
        + ' ai=' + String((d.ai && d.ai.status) || '-').padEnd(24) + ' ' + String(d.page && d.page.title || '').slice(0, 42));
    });
    if (!args.id) { console.log('\n用 --id <候选ID> --approve/--reject/--reset 记录审核决定。'); return; }
  }

  const hit = all.find(function (x) { return x.draft && x.draft.candidateId === args.id; });
  if (!hit) { console.error('✗ 找不到草稿：' + args.id); process.exit(1); }
  if (!args.action) { console.error('✗ 请指定 --approve / --reject / --reset（或 --list）'); process.exit(1); }
  if (!args.reviewer) { console.error('✗ 必须填写 --reviewer <审核人>'); process.exit(1); }

  const draft = hit.draft;
  const now = nowStr();
  const prevReview = draft.review && typeof draft.review === 'object' ? draft.review : {};

  if (args.action === 'reset') {
    draft.review = { status: 'pending_review', reviewer: null, reviewedAt: null, comment: null };
    draft.reviewStatus = 'pending_review';
  } else if (args.action === 'reject') {
    if (!args.comment) { console.error('✗ --reject 必须填写 --comment 说明拒绝原因'); process.exit(1); }
    draft.review = {
      status: 'rejected', reviewer: args.reviewer, reviewedAt: now, comment: args.comment,
      verificationStatus: null, policyId: null, overrides: {}, checklist: null
    };
    draft.reviewStatus = 'rejected';
  } else {
    /* approve */
    if (!ALLOWED_VERIFY.includes(args.verification)) {
      console.error('✗ --approve 必须填写 --verification <' + ALLOWED_VERIFY.join('|') + '>（由人工核定，机器人不得代填 verified）');
      process.exit(1);
    }
    if (args.collectedDate && !/^\d{4}-\d{2}-\d{2}$/.test(args.collectedDate)) {
      console.error('✗ --collected-date 需要 YYYY-MM-DD'); process.exit(1);
    }
    const overrides = Object.assign({}, (prevReview.overrides && typeof prevReview.overrides === 'object') ? prevReview.overrides : {});
    if (args.overridesFile) {
      const fp = path.resolve(process.cwd(), args.overridesFile);
      if (!fs.existsSync(fp)) { console.error('✗ 找不到 overrides 文件：' + fp); process.exit(1); }
      const obj = JSON.parse(fs.readFileSync(fp, 'utf8'));
      Object.keys(obj).forEach(function (k) { overrides[k] = obj[k]; });
    }
    args.sets.forEach(function (s) {
      const eq = s.indexOf('=');
      if (eq < 1) { console.error('✗ --set 需要 key=value 形式：' + s); process.exit(1); }
      overrides[s.slice(0, eq)] = parseValue(s.slice(eq + 1));
    });
    const badKeys = Object.keys(overrides).filter(function (k) { return !OVERRIDE_KEYS.includes(k); });
    if (badKeys.length) {
      console.error('✗ overrides 含不支持的字段：' + badKeys.join(', ') + '（允许：' + OVERRIDE_KEYS.join(', ') + '）');
      process.exit(1);
    }
    let checklist = prevReview.checklist || null;
    if (args.checklist) {
      const keys = ['source', 'fields', 'evidence', 'status'];
      checklist = { source: false, fields: false, evidence: false, status: false };
      const parts = args.checklist === 'all' ? keys : args.checklist.split(',').map(function (x) { return x.trim(); }).filter(Boolean);
      parts.forEach(function (k) {
        if (!keys.includes(k)) { console.error('✗ --checklist 不支持：' + k + '（可选 source,fields,evidence,status 或 all）'); process.exit(1); }
        checklist[k] = true;
      });
    }
    draft.review = {
      status: 'approved',
      reviewer: args.reviewer,
      reviewedAt: now,
      comment: args.comment || null,
      verificationStatus: args.verification,
      policyId: args.policyId || prevReview.policyId || null,
      collectedDate: args.collectedDate || prevReview.collectedDate || null,
      overrides: overrides,
      checklist: checklist
    };
    draft.reviewStatus = 'approved';
  }

  if (!args.noHistory) {
    if (!Array.isArray(draft.history)) draft.history = [];
    draft.history.push({ at: now, event: 'review_' + args.action, reviewer: args.reviewer, status: draft.review.status });
  }
  fs.writeFileSync(hit.path, JSON.stringify(draft, null, 2) + '\n', 'utf8');
  console.log('已记录审核决定：' + args.id + ' → review.status = ' + draft.review.status + '（审核人：' + args.reviewer + '）');
  if (draft.review.status === 'approved') {
    console.log('下一步：node tools/promote-drafts.js --apply --id ' + args.id + '  （写入正式库并校验；通过后提交到 PR 分支）');
  }
}

main();

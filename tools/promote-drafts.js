#!/usr/bin/env node
/* =============================================================
   tools/promote-drafts.js — 审核通过的草稿写入正式库（V5.0 Sprint 4 审核门槛）

   原则（任务书 §16 / §17）：
   - 只有 review.status === 'approved' 且审核人 / 时间 / 核验状态齐全的草稿才能进入 data/policies.json；
   - verificationStatus 一律由人工在审核时填写，机器人不得自行设为 verified；
   - 写入后自动生成 data/policies.js、更新 README 统计，并运行 check-data --strict 与 check-readme；
     任一校验失败则整体回滚，不留下半成品；
   - 不修改未被批准的草稿；不删除任何已有正式记录。

   用法：
     node tools/promote-drafts.js --list
     node tools/promote-drafts.js --apply [--id <候选ID>] [--dry-run]
     node tools/promote-drafts.js --check         （CI 门禁：批准草稿必须有对应正式记录，且正式记录必须来自批准草稿）
   ============================================================= */
'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { tagPolicy } = require('./tag-topics');

const ROOT = path.resolve(__dirname, '..');
const NODE = process.execPath;

const ENUM = {
  level: ['national', 'province', 'local'],
  status: ['正式文件', '征求意见稿', '政策答复', '工作部署', '转载解读'],
  validity: ['effective', 'pending_effective', 'amended', 'repealed', 'expired'],
  verificationStatus: ['pending', 'partial', 'verified', 'disputed'],
  sourceType: ['official_original', 'official_repost', 'media_interpretation', 'manual_transcript']
};

const PROVINCE_CODE = {
  '全国': 'cn', '北京市': 'bj', '天津市': 'tj', '河北省': 'he', '山西省': 'sx', '内蒙古自治区': 'nmg',
  '辽宁省': 'ln', '吉林省': 'jl', '黑龙江省': 'hlj', '上海市': 'sh', '江苏省': 'js', '浙江省': 'zj',
  '安徽省': 'ah', '福建省': 'fj', '江西省': 'jx', '山东省': 'sd', '河南省': 'ha', '湖北省': 'hb',
  '湖南省': 'hn', '广东省': 'gd', '广西壮族自治区': 'gx', '海南省': 'hi', '重庆市': 'cq', '四川省': 'sc',
  '贵州省': 'gz', '云南省': 'yn', '西藏自治区': 'xz', '陕西省': 'sn', '甘肃省': 'gs', '青海省': 'qh',
  '宁夏回族自治区': 'nx', '新疆维吾尔自治区': 'xj'
};

function nowStr() {
  const d = new Date();
  const p = function (n) { return String(n).padStart(2, '0'); };
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
}
function todayStr() { return nowStr().slice(0, 10); }

function isValidDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const p = s.split('-').map(Number);
  const dt = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
  return dt.getUTCFullYear() === p[0] && dt.getUTCMonth() === p[1] - 1 && dt.getUTCDate() === p[2];
}
function isNonEmpty(v) { return typeof v === 'string' && v.trim() !== ''; }
function isGovUrl(u) {
  try { const h = new URL(u).hostname.toLowerCase(); return h === 'gov.cn' || h.endsWith('.gov.cn'); } catch (e) { return false; }
}

function parseArgs(argv) {
  const out = { apply: false, check: false, list: false, dryRun: false, ids: [], draftsDir: path.join(ROOT, 'data', 'drafts') };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--apply') out.apply = true;
    else if (a === '--check') out.check = true;
    else if (a === '--list') out.list = true;
    else if (a === '--dry-run') out.dryRun = true;
    else if (a === '--id' && argv[i + 1]) out.ids.push(argv[++i]);
    else if (a === '--drafts-dir' && argv[i + 1]) out.draftsDir = path.resolve(argv[++i]);
  }
  return out;
}

function loadDrafts(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  fs.readdirSync(dir).filter(function (d) { return /^\d{4}-\d{2}$/.test(d); }).sort().forEach(function (m) {
    fs.readdirSync(path.join(dir, m)).filter(function (f) { return /^candidate-.+\.json$/.test(f); }).sort().forEach(function (f) {
      const p = path.join(dir, m, f);
      try { out.push({ path: p, draft: JSON.parse(fs.readFileSync(p, 'utf8')) }); }
      catch (e) { out.push({ path: p, error: e.message }); }
    });
  });
  return out;
}

function normUrl(u) {
  let s = String(u || '').trim();
  if (!s) return '';
  try { const url = new URL(s); return url.hostname.toLowerCase().replace(/^www\./, '') + url.pathname.replace(/\/+$/, ''); }
  catch (e) { return s; }
}

function nextPolicyId(list, province, publishYear) {
  const code = PROVINCE_CODE[province] || 'cn';
  let max = 0;
  const re = new RegExp('^' + code + '-' + publishYear + '-(\\d+)$');
  list.forEach(function (p) {
    const m = re.exec(String(p.id || ''));
    if (m) max = Math.max(max, Number(m[1]));
  });
  return code + '-' + publishYear + '-' + String(max + 1).padStart(2, '0');
}

/**
 * 根据草稿 + 人工审核决定构造正式记录；不修改任何文件。
 * @returns {{record:object, errors:string[], warnings:string[]}}
 */
function buildRecord(draft, existingList, opts) {
  opts = opts || {};
  const errors = [];
  const warnings = [];
  const rv = draft.review || {};
  if (rv.status !== 'approved') errors.push('草稿未标记为 approved（当前：' + (rv.status || 'pending_review') + '）');
  if (!isNonEmpty(rv.reviewer)) errors.push('缺少审核人 review.reviewer');
  if (!isNonEmpty(rv.reviewedAt)) errors.push('缺少审核时间 review.reviewedAt');
  if (!ENUM.verificationStatus.includes(rv.verificationStatus)) {
    errors.push('缺少人工核定的来源核验状态 review.verificationStatus（' + ENUM.verificationStatus.join(' / ') + '）');
  }

  const ai = (draft.ai && draft.ai.result) || {};
  const ov = (rv.overrides && typeof rv.overrides === 'object') ? rv.overrides : {};
  const f = Object.assign({}, ai, ov);

  // 来源 URL 默认取草稿页面地址
  const defaultUrl = (draft.source && draft.source.pageUrl) || (draft.listing && draft.listing.url) || '';
  f.sourceUrl = f.sourceUrl || defaultUrl;
  // 附件默认取抓取到的附件（只保留 http(s) 链接）
  if (!ov.attachments && Array.isArray(draft.attachments)) {
    f.attachments = draft.attachments.filter(function (a) { return a && /^https?:\/\//i.test(a.url || ''); }).map(function (a) { return { name: a.name || '附件', url: a.url }; });
  }
  if (!Array.isArray(f.attachments)) f.attachments = [];
  f.attachments = f.attachments.map(function (a) { return { name: String((a && a.name) || '').trim(), url: String((a && a.url) || '').trim() }; });
  if (!Array.isArray(f.tags)) f.tags = [];
  f.tags = Array.from(new Set(f.tags.map(function (t) { return String(t || '').trim(); }).filter(Boolean)));
  if (!Array.isArray(f.keyPoints)) f.keyPoints = [];
  f.keyPoints = f.keyPoints.filter(function (k) { return k && isNonEmpty(k.label) && isNonEmpty(k.content); }).map(function (k) { return { label: k.label.trim(), content: k.content.trim() }; });
  if (!Array.isArray(f.relatedPolicyIds)) f.relatedPolicyIds = [];

  const text = function (k) { return typeof f[k] === 'string' ? f[k].trim() : ''; };
  const required = ['title', 'agency', 'docNumber', 'publishDate', 'level', 'province', 'regionLabel', 'policyType', 'status', 'validity', 'summary', 'sourceUrl', 'sourceType'];
  required.forEach(function (k) { if (!text(k)) errors.push('缺少必填字段：' + k); });

  if (text('level') && !ENUM.level.includes(text('level'))) errors.push('level 取值不合法：' + text('level'));
  if (text('status') && !ENUM.status.includes(text('status'))) errors.push('status 取值不合法：' + text('status'));
  if (text('validity') && !ENUM.validity.includes(text('validity'))) errors.push('validity 取值不合法：' + text('validity'));
  if (text('sourceType') && !ENUM.sourceType.includes(text('sourceType'))) errors.push('sourceType 取值不合法：' + text('sourceType'));

  if (text('status') === '征求意见稿' && text('validity') !== 'pending_effective') {
    errors.push('文件状态为「征求意见稿」时，政策有效性必须为 pending_effective');
  }
  if (text('publishDate') && !isValidDate(text('publishDate'))) errors.push('publishDate 不是有效日期：' + text('publishDate'));
  ['effectiveDate', 'expiryDate'].forEach(function (k) {
    if (text(k) && !isValidDate(text(k))) errors.push(k + ' 不是有效日期：' + text(k));
  });
  if (text('expiryDate') && text('publishDate') && text('expiryDate') < text('publishDate')) errors.push('失效日期早于发布日期');
  if (text('expiryDate') && text('effectiveDate') && text('expiryDate') < text('effectiveDate')) errors.push('失效日期早于实施日期');
  if (['amended', 'repealed', 'expired'].includes(text('validity')) && !text('expiryDate')) errors.push('有效性为 ' + text('validity') + ' 时必须填写 expiryDate');
  if (text('expiryDate') && text('validity') === 'effective' && text('expiryDate') <= todayStr()) errors.push('失效日期已过，validity 不应为 effective');

  if (!f.keyPoints.length) errors.push('关键条款 keyPoints 至少 1 条（需 label + content）');
  if (!f.tags.length) errors.push('标签 tags 至少 1 个');
  if (text('sourceUrl') && !/^https?:\/\//i.test(text('sourceUrl'))) errors.push('sourceUrl 应以 http(s) 开头');
  else if (text('sourceUrl') && !isGovUrl(text('sourceUrl'))) errors.push('sourceUrl 不是政府域名（*.gov.cn）：' + text('sourceUrl'));
  f.attachments.forEach(function (a, i) {
    if (!a.name) errors.push('attachments[' + i + '].name 为空');
    if (!/^https?:\/\//i.test(a.url)) errors.push('attachments[' + i + '].url 不合法');
  });

  // verified 门槛：必须人工勾选全部核对项，且来源为官方原文/官方转载
  if (rv.verificationStatus === 'verified') {
    if (!['official_original', 'official_repost'].includes(text('sourceType'))) {
      errors.push('核验状态为 verified 时，来源类型必须为官方原文或官方转载');
    }
    const ck = rv.checklist || {};
    if (!(ck.source && ck.fields && ck.evidence && ck.status)) {
      errors.push('核验状态为 verified 时，审核人必须完成全部核对项（--checklist all：source,fields,evidence,status）');
    }
  }

  // 原文
  const bodyText = (draft.page && draft.page.bodyText) || '';
  if (String(bodyText).trim().length < 100) errors.push('草稿正文过短（' + String(bodyText).trim().length + ' 字），不足以作为正式原文留档');

  // ID
  let id = isNonEmpty(rv.policyId) ? rv.policyId.trim() : '';
  if (id) {
    if (!/^[a-z]{2,}(-[a-z]{2,})*-\d{4}-\d{1,3}$/.test(id)) errors.push('指定的政策 ID 不符合「层级-地区-年份-序号」格式：' + id);
    if (existingList.some(function (p) { return p.id === id; })) errors.push('政策 ID 已存在：' + id);
  } else if (isValidDate(text('publishDate')) && PROVINCE_CODE[text('province')]) {
    id = nextPolicyId(existingList, text('province'), text('publishDate').slice(0, 4));
  } else if (!opts.dryRunOnly) {
    errors.push('无法自动生成政策 ID（省份或发布日期不合法），请用 --policy-id 指定');
  }

  const collectedDate = isNonEmpty(rv.collectedDate) && isValidDate(rv.collectedDate) ? rv.collectedDate : todayStr();

  const record = {
    id: id,
    title: text('title'),
    agency: text('agency'),
    docNumber: text('docNumber'),
    publishDate: text('publishDate'),
    effectiveDate: text('effectiveDate'),
    expiryDate: text('expiryDate'),
    level: text('level'),
    province: text('province'),
    city: text('city'),
    regionLabel: text('regionLabel'),
    policyType: text('policyType'),
    status: text('status'),
    validity: text('validity'),
    summary: text('summary'),
    keyPoints: f.keyPoints,
    tags: f.tags,
    sourceUrl: text('sourceUrl'),
    attachments: f.attachments,
    sourceType: text('sourceType'),
    verificationStatus: rv.verificationStatus || 'pending',
    collectedDate: collectedDate,
    relatedPolicyIds: f.relatedPolicyIds.map(function (x) { return String(x); }),
    revisionHistory: [],
    isDemo: false,
    originalText: String(bodyText).trim(),
    originalTextSource: text('sourceUrl'),
    standardTopics: Array.isArray(ov.standardTopics) ? ov.standardTopics : tagPolicy({ keyPoints: f.keyPoints, summary: text('summary') })
  };

  // 关联政策必须存在
  record.relatedPolicyIds.forEach(function (rid) {
    if (rid === record.id) errors.push('relatedPolicyIds 不能指向自身');
    else if (!existingList.some(function (p) { return p.id === rid; })) errors.push('relatedPolicyIds 指向不存在的政策：' + rid);
  });

  return { record: record, errors: errors, warnings: warnings };
}

function bumpVersion(v) {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(v || ''));
  if (!m) return '3.2.0';
  return m[1] + '.' + (Number(m[2]) + 1) + '.0';
}

function runNode(script, args) {
  return spawnSync(NODE, [path.join(__dirname, script)].concat(args || []), { cwd: ROOT, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
}

function listMode(all) {
  if (!all.length) { console.log('未找到草稿'); return; }
  console.log('草稿 ' + all.length + ' 份：');
  all.forEach(function (x) {
    if (x.error) { console.log('  ' + path.basename(x.path) + ' 解析失败：' + x.error); return; }
    const d = x.draft, rv = d.review || {};
    console.log('  ' + String(d.candidateId).padEnd(14) + ' ' + String(rv.status || 'pending_review').padEnd(16)
      + ' 核验=' + String(rv.verificationStatus || '-').padEnd(8)
      + ' 正式ID=' + String(rv.promotedPolicyId || '-').padEnd(14)
      + ' ' + String(d.page && d.page.title || '').slice(0, 40));
  });
}

function checkMode(all, policiesData) {
  const errors = [];
  const list = policiesData.policies || [];
  const byId = new Map(list.map(function (p) { return [p.id, p]; }));
  let approved = 0, promoted = 0, pending = 0, rejected = 0;

  all.forEach(function (x) {
    if (x.error) { errors.push(path.basename(x.path) + ' 解析失败：' + x.error); return; }
    const d = x.draft, rv = d.review || {};
    const st = rv.status || 'pending_review';
    const cid = d.candidateId;
    if (st === 'pending_review') { pending++; return; }
    if (st === 'rejected') {
      rejected++;
      if (rv.promotedPolicyId) errors.push(cid + '：已拒绝的草稿不应有 promotedPolicyId');
      return;
    }
    if (st !== 'approved') { errors.push(cid + '：未知的 review.status「' + st + '」'); return; }
    approved++;
    if (!isNonEmpty(rv.reviewer) || !isNonEmpty(rv.reviewedAt)) errors.push(cid + '：approved 但缺少审核人或审核时间');
    const res = buildRecord(d, list);
    if (res.errors.length) errors.push(cid + '：审核通过的草稿字段不满足入库条件 → ' + res.errors.join('；'));
    if (!rv.promotedPolicyId) {
      errors.push(cid + '：已标记 approved 但尚未写入正式库（请运行 node tools/promote-drafts.js --apply）');
      return;
    }
    promoted++;
    const rec = byId.get(rv.promotedPolicyId);
    if (!rec) { errors.push(cid + '：promotedPolicyId「' + rv.promotedPolicyId + '」在 data/policies.json 中不存在'); return; }
    const expected = res.record;
    ['title', 'agency', 'docNumber', 'publishDate', 'status', 'validity', 'verificationStatus', 'sourceUrl'].forEach(function (k) {
      if (String(rec[k] || '') !== String(expected[k] || '')) {
        errors.push(cid + '：正式记录 ' + rec.id + ' 的 ' + k + ' 与审核草稿不一致（库内「' + rec[k] + '」，草稿「' + expected[k] + '」）');
      }
    });
    if (rec.verificationStatus === 'verified' && !(rv.checklist && rv.checklist.source && rv.checklist.fields && rv.checklist.evidence && rv.checklist.status)) {
      errors.push(cid + '：正式记录为 verified，但审核草稿缺少完整核对清单');
    }
  });

  // 反向：正式记录若由草稿转入，必须来自已批准草稿
  list.forEach(function (p) {
    const src = all.find(function (x) { return x.draft && x.draft.review && x.draft.review.promotedPolicyId === p.id; });
    if (src && src.draft.review.status !== 'approved') {
      errors.push(p.id + '：正式记录对应的草稿 ' + src.draft.candidateId + ' 审核状态不是 approved');
    }
  });

  console.log('审核门槛检查：草稿 ' + all.length + ' 份（待审核 ' + pending + ' / 已批准 ' + approved + ' / 已入库 ' + promoted + ' / 已拒绝 ' + rejected + '）');
  if (errors.length) {
    console.log('\n✗ 未通过（' + errors.length + ' 项）：');
    errors.forEach(function (e) { console.log('  - ' + e); });
    process.exitCode = 1;
    return;
  }
  console.log('✓ 通过：所有已批准草稿均已入库且字段一致；正式库中由草稿转入的记录均有审核记录');
}

function applyMode(all, args) {
  const policiesPath = path.join(ROOT, 'data', 'policies.json');
  const jsPath = path.join(ROOT, 'data', 'policies.js');
  const readmePath = path.join(ROOT, 'README.md');
  const backups = {};
  [policiesPath, jsPath, readmePath].forEach(function (p) {
    backups[p] = fs.existsSync(p) ? fs.readFileSync(p) : null;
  });
  const data = JSON.parse(fs.readFileSync(policiesPath, 'utf8'));
  const list = data.policies || [];

  const targets = all.filter(function (x) {
    if (!x.draft) return false;
    const rv = x.draft.review || {};
    if (rv.status !== 'approved') return false;
    if (rv.promotedPolicyId) return false;
    if (args.ids.length) return args.ids.includes(x.draft.candidateId);
    return true;
  });
  if (args.ids.length) {
    const missing = args.ids.filter(function (id) { return !all.some(function (x) { return x.draft && x.draft.candidateId === id; }); });
    if (missing.length) { console.error('✗ 找不到草稿：' + missing.join(', ')); process.exitCode = 1; return; }
    const notApproved = args.ids.filter(function (id) {
      const x = all.find(function (y) { return y.draft && y.draft.candidateId === id; });
      const rv = (x.draft.review) || {};
      return rv.status !== 'approved' || rv.promotedPolicyId;
    });
    if (notApproved.length) { console.error('✗ 以下草稿未批准或已入库，不能重复写入：' + notApproved.join(', ')); process.exitCode = 1; return; }
  }
  if (!targets.length) {
    console.log('没有待写入的已批准草稿（先运行 node tools/review-draft.js --id <ID> --approve ...）');
    return;
  }

  const results = [];
  const now = nowStr();
  for (const x of targets) {
    const res = buildRecord(x.draft, list);
    if (res.errors.length) {
      console.error('✗ 草稿 ' + x.draft.candidateId + ' 不满足入库条件：');
      res.errors.forEach(function (e) { console.error('  - ' + e); });
      process.exitCode = 1;
      return;
    }
    if (args.dryRun) {
      console.log('--- dry-run：' + x.draft.candidateId + ' → ' + res.record.id + ' ---');
      console.log(JSON.stringify(res.record, null, 2));
      results.push({ candidateId: x.draft.candidateId, id: res.record.id, dryRun: true });
      continue;
    }
    list.push(res.record);
    x.draft.review.promotedPolicyId = res.record.id;
    x.draft.review.promotedAt = now;
    x.draft.reviewStatus = 'approved';
    x.draft.status = 'promoted';
    if (!Array.isArray(x.draft.history)) x.draft.history = [];
    x.draft.history.push({ at: now, event: 'promoted', policyId: res.record.id, reviewer: x.draft.review.reviewer });
    results.push({ candidateId: x.draft.candidateId, id: res.record.id, title: res.record.title });
  }
  if (args.dryRun) { console.log('\n（dry-run：未写入任何文件）'); return; }

  data.meta = data.meta || {};
  data.meta.recordCount = list.length;
  data.meta.version = bumpVersion(data.meta.version);
  data.meta.updatedAt = todayStr();

  const restore = function () {
    Object.keys(backups).forEach(function (p) { if (backups[p] !== null) fs.writeFileSync(p, backups[p]); });
  };

  fs.writeFileSync(policiesPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
  const build = runNode('build-data.js', []);
  if (build.status !== 0) {
    restore();
    console.error('✗ build-data.js 失败，已回滚：' + (build.stderr || build.stdout).trim());
    process.exitCode = 1;
    return;
  }
  const stats = runNode('update-readme-stats.js', []);
  if (stats.status !== 0) {
    restore();
    console.error('✗ update-readme-stats.js 失败，已回滚：' + (stats.stderr || stats.stdout).trim());
    process.exitCode = 1;
    return;
  }
  const chk = runNode('check-data.js', ['--strict']);
  const rdm = runNode('check-readme.js', []);
  if (chk.status !== 0 || rdm.status !== 0) {
    restore();
    console.error('✗ 数据校验未通过，已回滚全部改动：');
    console.error((chk.stdout || '') + (chk.stderr || '') + (rdm.stdout || '') + (rdm.stderr || ''));
    process.exitCode = 1;
    return;
  }

  // 校验通过后才落盘草稿的审核结果
  targets.forEach(function (x) { fs.writeFileSync(x.path, JSON.stringify(x.draft, null, 2) + '\n', 'utf8'); });

  console.log('✓ 已写入正式库：' + results.map(function (r) { return r.id + '（← ' + r.candidateId + '）'; }).join('、'));
  console.log('  记录数：' + (list.length - results.length) + ' → ' + list.length + '；meta.version = ' + data.meta.version + '；已生成 data/policies.js 并更新 README 统计');
  console.log('  check-data --strict 与 check-readme 均通过');
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const all = loadDrafts(args.draftsDir);
  if (args.list) { listMode(all); return; }
  if (args.check) {
    const policiesData = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'policies.json'), 'utf8'));
    checkMode(all, policiesData);
    return;
  }
  if (args.apply) { applyMode(all, args); return; }
  console.log('用法：node tools/promote-drafts.js --list | --apply [--id <ID>] [--dry-run] | --check');
}

main();

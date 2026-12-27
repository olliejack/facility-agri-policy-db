#!/usr/bin/env node
/* =============================================================
   tools/open-pr.js — 自动化分支 + Pull Request（V5.0 Sprint 4）

   职责（任务书 §17 / §18A；2026-12-27 P0 调整）：
   - 从 origin/main（或 --base 指定分支）切出自动化分支 bot/policy-drafts-YYYY-MM-DD；
   - 只提交「候选 / 来源健康 / 草稿 / 校验报告 / 候选清单」这些数据产物，
     绝不提交 data/policies.json、原始附件目录 _raw、.env、日志；
   - 推送分支并通过 GitHub API 创建或更新 Pull Request（标题：政策更新待审核｜YYYY-MM-DD｜N条候选）；
   - 不直接推送 main，不合并 PR；PR 正文列出候选、原文链接、附件、AI 字段、证据、风险与审核步骤。
   - 安全约束（P0）：不使用 force push；目标分支在本地或远端已存在时直接中止，
     绝不覆盖已有 bot 分支；git fetch 失败自动重试（应对 TLS 偶发中断）。

   用法：
     node tools/open-pr.js                       # 生成分支 + 创建/更新 PR
     node tools/open-pr.js --dry-run             # 只生成 PR 正文（logs/pr-body-<date>.md），不动 Git
     node tools/open-pr.js --local-only          # 只推送分支（用于本地裸仓库沙箱测试），不调 GitHub API
     node tools/open-pr.js --date 2026-12-20 --base main --remote origin
   凭据：优先环境变量 GH_TOKEN / GITHUB_TOKEN，其次从 git credential（github.com）读取；
        密钥不写入任何文件或日志。
   ============================================================= */
'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');

function pad2(n) { return String(n).padStart(2, '0'); }
function todayStr() { const d = new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }

function parseArgs(argv) {
  const out = { date: todayStr(), base: 'main', remote: 'origin', branch: '', dryRun: false, localOnly: false, token: '', repo: '', title: '' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') out.dryRun = true;
    else if (a === '--local-only') out.localOnly = true;
    else if (a === '--date' && argv[i + 1]) out.date = argv[++i];
    else if (a === '--base' && argv[i + 1]) out.base = argv[++i];
    else if (a === '--remote' && argv[i + 1]) out.remote = argv[++i];
    else if (a === '--branch' && argv[i + 1]) out.branch = argv[++i];
    else if (a === '--token' && argv[i + 1]) out.token = argv[++i];
    else if (a === '--repo' && argv[i + 1]) out.repo = argv[++i];
    else if (a === '--title' && argv[i + 1]) out.title = argv[++i];
  }
  if (!out.branch) out.branch = 'bot/policy-drafts-' + out.date;
  return out;
}

function run(cmd, args, opts) {
  const r = spawnSync(cmd, args, Object.assign({ encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }, opts || {}));
  return { ok: r.status === 0, code: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
}

function readJson(p, def) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return def; }
}

function git(args, opts) {
  return run('git', ['-C', ROOT].concat(args), opts);
}

function resolveRepo(remote) {
  const r = git(['remote', 'get-url', remote]);
  const url = (r.stdout || '').trim();
  const m = /github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?$/.exec(url);
  return m ? m[1] + '/' + m[2] : '';
}

function getToken(args) {
  if (args.token) return args.token;
  if (process.env.GH_TOKEN) return process.env.GH_TOKEN;
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN;
  const r = run('git', ['credential', 'fill'], { input: 'protocol=https\nhost=github.com\n\n' });
  if (r.ok) {
    const m = /^password=(.+)$/m.exec(r.stdout);
    if (m) return m[1].trim();
  }
  return '';
}

function listDrafts(root) {
  const dir = path.join(root, 'data', 'drafts');
  const out = [];
  if (!fs.existsSync(dir)) return out;
  fs.readdirSync(dir).filter(function (d) { return /^\d{4}-\d{2}$/.test(d); }).sort().forEach(function (m) {
    fs.readdirSync(path.join(dir, m)).filter(function (f) { return /^candidate-.+\.json$/.test(f); }).sort().forEach(function (f) {
      const d = readJson(path.join(dir, m, f), null);
      if (d) out.push({ file: 'data/drafts/' + m + '/' + f, draft: d });
    });
  });
  return out;
}

function truncate(s, n) {
  s = String(s || '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n) + '…' : s;
}

function mdCell(s) { return String(s === undefined || s === null ? '' : s).replace(/\|/g, '\\|').replace(/\r?\n/g, ' '); }

/* ---------- PR 正文 ---------- */
function buildPrBody(root, date) {
  const cand = readJson(path.join(root, 'data', 'candidates.json'), { items: [], summary: {} });
  const health = readJson(path.join(root, 'data', 'source-health.json'), { sources: [], summary: {} });
  const review = readJson(path.join(root, 'data', 'review', 'review-report-' + date + '.json'), null);
  const drafts = listDrafts(root);
  const draftByCand = new Map(drafts.map(function (x) { return [x.draft.candidateId, x]; }));
  const items = cand.items || [];
  const s = cand.summary || {};
  const byStatus = function (st) { return items.filter(function (x) { return x.status === st; }); };
  const fresh = byStatus('new');
  const dup = byStatus('possible_duplicate');
  const manual = byStatus('needs_manual_check');
  const inLib = byStatus('already_in_library');
  const failed = byStatus('fetch_failed');
  const alerts = [];
  if (s.aborted) alerts.push('扫描达到阈值保护：成功源不足，上一批候选已保留（详见 `data/source-health.json`）');
  if (items.length === 0) alerts.push('候选数为 0：可能是当期确无新文件，也可能是源站结构变化，请核对来源健康表');
  if (s.sourcesEnabled && s.sourcesOk / s.sourcesEnabled < 0.7) alerts.push('成功源比例低于 70%（' + s.sourcesOk + '/' + s.sourcesEnabled + '），请检查来源健康');
  const failedSources = (health.sources || []).filter(function (x) { return x.enabled && x.status !== 'ok' && x.status !== 'no_new'; });
  if (failedSources.length) alerts.push('有 ' + failedSources.length + ' 个启用源未正常返回：' + failedSources.map(function (x) { return x.id + '(' + x.status + ')'; }).join('、'));
  if (review && review.sourceHealthAlert) alerts.push('校验脚本来源健康告警：' + review.sourceHealthAlert);

  const L = [];
  L.push('## 政策更新待审核｜' + date);
  L.push('');
  L.push('> 本 PR 由本地 WorkBuddy 自动化调用 `tools/open-pr.js` 创建（唯一采集调度者；GitHub Actions 不再定时扫描），**只包含候选、草稿、来源健康与审核报告，不包含 `data/policies.json` 变更**。');
  L.push('> 未经人工审核批准，不得合并；合并本 PR 不会新增任何正式政策记录。正式记录只能由审核人逐条批准后运行 `tools/promote-drafts.js --apply` 写入。');
  L.push('');
  if (alerts.length) {
    L.push('### ⚠ 本次告警');
    alerts.forEach(function (a) { L.push('- ' + a); });
    L.push('');
  }
  L.push('### 一、运行概览');
  L.push('');
  L.push('| 指标 | 数值 |');
  L.push('| --- | --- |');
  L.push('| 监测源 | 启用 ' + (s.sourcesEnabled || 0) + ' / 总数 ' + (s.sourcesTotal || 0) + '（成功 ' + (s.sourcesOk || 0) + '，无新增 ' + (s.sourcesNoNew || 0) + '，失败 ' + (s.sourcesFailed || 0) + '，受限 ' + (s.sourcesBlocked || 0) + '，结构变化 ' + (s.sourcesStructureChanged || 0) + '） |');
  L.push('| 候选 | 共 ' + items.length + ' 条：新候选 ' + fresh.length + ' / 疑似重复 ' + dup.length + ' / 需人工检查 ' + manual.length + ' / 已收录 ' + inLib.length + ' / 抓取失败 ' + failed.length + ' |');
  L.push('| 草稿 | ' + drafts.length + ' 份（AI 成功 ' + drafts.filter(function (x) { return x.draft.ai && x.draft.ai.status === 'ok'; }).length + '，未配置 Key ' + drafts.filter(function (x) { return x.draft.ai && x.draft.ai.status === 'skipped_no_key'; }).length + '，其他 ' + drafts.filter(function (x) { return !x.draft.ai || (x.draft.ai.status !== 'ok' && x.draft.ai.status !== 'skipped_no_key'); }).length + '） |');
  if (review) L.push('| 草稿校验 | 共 ' + review.summary.total + ' 份：技术校验通过 ' + review.summary.passed + '，阻断 ' + review.summary.blocked + '，疑似更新 ' + review.summary.suspectedUpdates + '，疑似重复 ' + review.summary.possibleDuplicates + ' |');
  L.push('| 生成时间 | ' + (cand.generatedAt || '—') + ' |');
  L.push('');

  const candBlock = function (it, idx) {
    const dEntry = draftByCand.get(it.id);
    const d = dEntry ? dEntry.draft : null;
    const rv = (d && d.review) || {};
    const ai = (d && d.ai) || {};
    const res = (ai.result || {});
    const ov = rv.overrides || {};
    const f = Object.assign({}, res, ov);
    const lines = [];
    lines.push('#### ' + idx + '. ' + (it.title || '(无标题)'));
    lines.push('');
    lines.push('- 原文：' + (it.url || ''));
    lines.push('- 来源：' + (it.sourceName || it.sourceId || '—') + ' · ' + (it.province || '—') + ' · 日期线索：' + (it.publishedDate || it.dateGuess || '—'));
    lines.push('- 状态：`' + it.status + '`' + ((it.statusReasons || []).length ? '（' + it.statusReasons.join('；') + '）' : ''));
    if (it.duplicates && it.duplicates.length) lines.push('- 与正式库重复：' + it.duplicates.map(function (x) { return x.policyId + '(' + x.by + (x.score < 1 ? ',' + x.score : '') + ')'; }).join('、'));
    if (it.possibleDuplicates && it.possibleDuplicates.length) lines.push('- 与其他候选疑似重复：' + it.possibleDuplicates.map(function (x) { return x.id + '(' + x.by + ')'; }).join('、'));
    if (!d) {
      lines.push('- 草稿：未生成（抓取失败或正文过短）' + (it.fetch && it.fetch.errorType ? '；错误：' + it.fetch.errorType + ' ' + truncate(it.fetch.errorMessage || '', 120) : ''));
      return lines.join('\n');
    }
    lines.push('- 草稿文件：`' + dEntry.file + '`');
    lines.push('- 抓取：正文 ' + ((d.page && d.page.wordCount) || 0) + ' 字；发布日期 ' + ((d.page && d.page.publishDate) || '—') + '（' + ((d.page && d.page.publishDateSource) || '—') + '）；文号 ' + ((d.page && d.page.docNumber) || '未识别') + '；正文 Hash `' + String((d.page && d.page.contentHash) || '').slice(0, 12) + '`');
    const atts = d.attachments || [];
    if (atts.length) {
      lines.push('- 附件（' + atts.length + '）：');
      atts.forEach(function (a) {
        const st = a.fetchStatus !== 'ok' ? '抓取失败' : (a.textStatus === 'ok' ? '已解析 ' + a.textChars + ' 字' : '需人工核验（' + (a.textStatus || '未解析') + '）');
        lines.push('  - [' + (a.name || '附件') + '](' + a.url + ') — ' + (a.ext || '') + ' · ' + st);
      });
    } else {
      lines.push('- 附件：无');
    }
    lines.push('- AI 抽取：`' + (ai.status || '未运行') + '`' + (ai.model ? '（' + ai.model + '）' : '') + (ai.message ? '；' + truncate(ai.message, 140) : ''));
    if (rv.status && rv.status !== 'pending_review') {
      lines.push('- 人工审核：`' + rv.status + '` · 审核人 ' + (rv.reviewer || '—') + ' · ' + (rv.reviewedAt || '—') + (rv.comment ? ' · ' + truncate(rv.comment, 100) : ''));
      if (rv.promotedPolicyId) lines.push('- 已写入正式库：`' + rv.promotedPolicyId + '`');
    }
    const shown = ['status', 'validity', 'docNumber', 'publishDate', 'effectiveDate', 'verificationStatus'];
    if (shown.some(function (k) { return f[k]; })) {
      lines.push('- 抽取/审核建议：' + shown.filter(function (k) { return f[k]; }).map(function (k) { return k + '=' + f[k]; }).join(' · '));
    }
    if (f.summary) lines.push('- 摘要：' + truncate(f.summary, 220));
    if (Array.isArray(f.keyPoints) && f.keyPoints.length) {
      lines.push('- 关键条款：');
      f.keyPoints.slice(0, 6).forEach(function (k) { lines.push('  - **' + (k.label || '') + '**：' + truncate(k.content || '', 180)); });
    }
    const ev = res.evidence || {};
    const evKeys = Object.keys(ev).filter(function (k) { return Array.isArray(ev[k]) && ev[k].length; });
    if (evKeys.length) {
      lines.push('- 原文证据：');
      evKeys.slice(0, 8).forEach(function (k) {
        const q = ev[k][0] || {};
        lines.push('  - ' + k + '：「' + truncate(q.quote || '', 90) + '」（' + (q.location || '') + '）');
      });
    }
    if ((d.risks || []).length) lines.push('- 风险提示：' + d.risks.join('；'));
    if (d.validation && d.validation.errors && d.validation.errors.length) lines.push('- 校验阻断：' + d.validation.errors.join('；'));
    return lines.join('\n');
  };

  L.push('### 二、新候选与草稿（' + fresh.length + '）');
  L.push('');
  if (!fresh.length) L.push('本期无新候选。');
  fresh.forEach(function (it, i) { L.push(candBlock(it, i + 1)); L.push(''); });

  if (manual.length) {
    L.push('### 三、需人工检查（' + manual.length + '，疑似新闻/工作动态）');
    L.push('');
    L.push('| 标题 | 来源 | 日期线索 | 说明 |');
    L.push('| --- | --- | --- | --- |');
    manual.forEach(function (it) {
      L.push('| [' + mdCell(it.title) + '](' + it.url + ') | ' + mdCell(it.sourceName || '') + ' | ' + mdCell(it.publishedDate || it.dateGuess || '—') + ' | ' + mdCell((it.statusReasons || []).join('；')) + ' |');
    });
    L.push('');
  }

  L.push('### 四、疑似重复（' + dup.length + '）');
  L.push('');
  if (!dup.length) L.push('无。');
  dup.forEach(function (it, i) { L.push(candBlock(it, i + 1)); L.push(''); });

  L.push('### 五、疑似政策更新（正文 Hash 与库内记录或历史版本不一致，不自动覆盖）');
  L.push('');
  const updates = drafts.filter(function (x) { return x.draft.dedupe && x.draft.dedupe.suspectedUpdate; });
  if (!updates.length) L.push('无。');
  updates.forEach(function (x) {
    L.push('- `' + x.draft.candidateId + '` ' + (x.draft.page && x.draft.page.title || '') + ' → 与 ' + ((x.draft.dedupe.matchedPolicyIds || []).join('、') || '库内记录') + ' 正文不一致，需人工判断是否修订/替代，不得直接覆盖旧记录。');
  });
  L.push('');

  L.push('### 六、已收录 / 抓取失败');
  L.push('');
  L.push('- 已收录（与正式库重复，不再处理）：' + (inLib.length ? inLib.map(function (x) { return '`' + x.id + '` ' + (x.title || ''); }).join('；') : '无'));
  L.push('- 抓取失败：' + (failed.length ? failed.map(function (x) { return '`' + x.id + '` ' + (x.title || ''); }).join('；') : '无'));
  L.push('');

  if (review) {
    L.push('### 七、校验报告摘要');
    L.push('');
    L.push('- 报告：`data/review/review-report-' + date + '.md`（完整逐条明细见文件）');
    L.push('- 技术校验通过 ' + review.summary.passed + ' / 阻断 ' + review.summary.blocked + ' / 疑似更新 ' + review.summary.suspectedUpdates + ' / 疑似重复 ' + review.summary.possibleDuplicates);
    const blocked = (review.items || []).filter(function (x) { return (x.errors || []).length; });
    if (blocked.length) {
      L.push('- 阻断项（合并前必须人工处理或拒绝）：');
      blocked.slice(0, 12).forEach(function (x) {
        L.push('  - `' + x.candidateId + '`：' + (x.errors || []).map(function (e) { return '[' + e.code + '] ' + truncate(e.message, 80); }).join('；'));
      });
    }
    L.push('');
  }

  L.push('### 八、审核与合并步骤');
  L.push('');
  L.push('审核人逐条确认：文件类型（正式文件 / 征求意见稿 / 政策答复 / 工作部署 / 转载解读）、文号、发文机关、日期、有效性、摘要与关键条款、来源核验等级。');
  L.push('');
  L.push('- [ ] 已核对每条拟入库草稿的原文、附件与字段证据');
  L.push('- [ ] 对拟入库草稿记录审核决定（示例）：');
  L.push('  ```bash');
  L.push('  node tools/review-draft.js --id <候选ID> --approve --reviewer <审核人> \\');
  L.push('    --verification pending --comment "已核对原文" --overrides review/<候选ID>.json');
  L.push('  node tools/promote-drafts.js --apply');
  L.push('  node tools/check-data.js --strict && node tools/check-readme.js');
  L.push('  node tools/promote-drafts.js --check');
  L.push('  ```');
  L.push('- [ ] 对不入库的草稿执行 `--reject --comment "原因"`（仍保留在草稿区，不进入正式库与统计）');
  L.push('- [ ] 将审核结果提交并推送到本分支，等待 `policy-validate` 通过');
  L.push('- [ ] 合并后由 `pages-deploy` 部署；`data/policies.json` 中只允许出现已批准草稿对应的记录');
  L.push('');
  L.push('### 九、安全声明');
  L.push('');
  L.push('- 本 PR 不含 `data/policies.json`、`data/policies.js`、`README.md` 的自动改动，也不含原始附件 `_raw` 与任何密钥/日志。');
  L.push('- 未批准的草稿不会进入正式库、首页统计或地图统计；AI 永不设置 `verificationStatus = verified`。');
  L.push('- 合并本 PR 只把候选与草稿归档进仓库；正式发布必须由审核人完成批准与入库后，随下一次 PR 合并部署。');
  L.push('');
  return { body: L.join('\n'), counts: { candidates: items.length, fresh: fresh.length, dup: dup.length, manual: manual.length, drafts: drafts.length, alerts: alerts.length } };
}

/* ---------- 复制产物到自动化分支 ---------- */
function copyArtifacts(fromRoot, toRoot, date) {
  const copied = [];
  const copyFile = function (rel) {
    const src = path.join(fromRoot, rel);
    if (!fs.existsSync(src)) return false;
    const dst = path.join(toRoot, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
    copied.push(rel);
    return true;
  };
  ['data/candidates.json', 'data/source-health.json', 'docs/候选清单.md'].forEach(copyFile);
  ['data/review/review-report-' + date + '.md', 'data/review/review-report-' + date + '.json'].forEach(copyFile);
  // 草稿：所有月份 JSON（排除 _raw 与附件）
  const draftsDir = path.join(fromRoot, 'data', 'drafts');
  if (fs.existsSync(draftsDir)) {
    fs.readdirSync(draftsDir).filter(function (d) { return /^\d{4}-\d{2}$/.test(d); }).sort().forEach(function (m) {
      fs.readdirSync(path.join(draftsDir, m)).filter(function (f) { return /^candidate-.+\.json$/.test(f); }).sort().forEach(function (f) {
        copyFile('data/drafts/' + m + '/' + f);
      });
    });
  }
  return copied;
}

async function ghApi(token, method, apiPath, body) {
  const res = await fetch('https://api.github.com' + apiPath, {
    method: method,
    headers: Object.assign({
      'Authorization': 'Bearer ' + token,
      'Accept': 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'fapd-policy-bot'
    }, body ? { 'Content-Type': 'application/json' } : {}),
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch (e) { /* ignore */ }
  return { ok: res.ok, status: res.status, json: json, text: text };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const logDir = path.join(ROOT, 'logs');
  if (!fs.existsSync(logDir)) fs.mkdirSync(logDir, { recursive: true });

  const pr = buildPrBody(ROOT, args.date);
  const bodyPath = path.join(logDir, 'pr-body-' + args.date + '.md');
  fs.writeFileSync(bodyPath, pr.body + '\n', 'utf8');
  const title = args.title || ('政策更新待审核｜' + args.date + '｜' + pr.counts.candidates + '条候选');
  console.log('PR 标题：' + title);
  console.log('PR 正文：' + path.relative(ROOT, bodyPath) + '（' + pr.body.length + ' 字符；候选 ' + pr.counts.candidates + '，草稿 ' + pr.counts.drafts + '，告警 ' + pr.counts.alerts + '）');

  if (args.dryRun) {
    console.log('\n--dry-run：未创建分支、未提交、未调用 GitHub API。');
    return;
  }

  // 安全约束（P0）：目标分支已存在时中止，绝不覆盖本地或远端已有分支
  const localExists = git(['show-ref', '--verify', '--quiet', 'refs/heads/' + args.branch]).ok;
  if (localExists) throw new Error('本地分支已存在：' + args.branch + '；为避免覆盖已有自动化成果，已中止。如需新分支请用 --branch 指定其他名称。');
  const remoteExists = git(['ls-remote', '--heads', args.remote, 'refs/heads/' + args.branch]);
  if (!remoteExists.ok) throw new Error('检查远端分支失败（' + args.remote + '）：' + remoteExists.stderr.trim());
  if ((remoteExists.stdout || '').trim()) throw new Error('远端分支已存在：' + args.remote + '/' + args.branch + '；为避免覆盖已有自动化成果，已中止。如需新分支请用 --branch 指定其他名称。');

  // 1. 拉取基线分支到临时 worktree（TLS 偶发中断时重试）
  let fetched = git(['fetch', args.remote, args.base]);
  for (let attempt = 2; !fetched.ok && attempt <= 3; attempt++) {
    console.log('git fetch 失败，第 ' + attempt + ' 次重试：' + fetched.stderr.trim().split('\n')[0]);
    await new Promise(function (r) { setTimeout(r, 1500 * attempt); });
    fetched = git(['fetch', args.remote, args.base]);
  }
  if (!fetched.ok) throw new Error('git fetch ' + args.remote + ' ' + args.base + ' 失败（已重试 3 次）：' + fetched.stderr.trim());
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'fapd-bot-'));
  const wt = path.join(tmpRoot, 'wt');
  let added = false;
  try {
    const add = git(['worktree', 'add', '--detach', wt, 'FETCH_HEAD']);
    if (!add.ok) throw new Error('git worktree add 失败：' + add.stderr.trim());
    added = true;
    git(['-C', wt, 'config', 'user.name', 'policy-bot']);
    git(['-C', wt, 'config', 'user.email', 'policy-bot@users.noreply.github.com']);
    const checkout = run('git', ['-C', wt, 'checkout', '-b', args.branch]);
    if (!checkout.ok) throw new Error('创建分支失败：' + checkout.stderr.trim());

    // 2. 复制产物（绝不复制 data/policies.json）
    const copied = copyArtifacts(ROOT, wt, args.date);
    console.log('复制产物 ' + copied.length + ' 个文件到分支 ' + args.branch);

    // 安全自检：暂存区不得出现 policies.json / _raw / .env / logs
    const st = run('git', ['-C', wt, 'status', '--porcelain']);
    const changedFiles = st.stdout.split(/\r?\n/).filter(Boolean).map(function (l) { return l.slice(3).trim(); });
    const forbidden = changedFiles.filter(function (f) { return /(^|\/)policies\.(json|js)$/.test(f) || /_raw\//.test(f) || /(^|\/)\.env/.test(f) || /^logs\//.test(f); });
    if (forbidden.length) throw new Error('安全自检失败：自动化分支出现禁止提交的文件：' + forbidden.join(', '));

    if (!changedFiles.length) {
      console.log('与基线 ' + args.base + ' 相比没有数据变化，无需创建 PR。');
      return;
    }
    run('git', ['-C', wt, 'add', '-A']);
    const commitMsg = 'chore(policy): 自动检索候选与草稿 ' + args.date + '（' + pr.counts.candidates + ' 条候选 / ' + pr.counts.drafts + ' 份草稿）';
    const commit = run('git', ['-C', wt, 'commit', '-m', commitMsg]);
    if (!commit.ok) throw new Error('git commit 失败：' + commit.stderr.trim());
    const sha = run('git', ['-C', wt, 'rev-parse', '--short', 'HEAD']).stdout.trim();
    console.log('已提交 ' + sha + '：' + changedFiles.length + ' 个文件');

    // 推送前再次确认远端分支不存在（防止并发运行覆盖）
    const remoteRecheck = git(['ls-remote', '--heads', args.remote, 'refs/heads/' + args.branch]);
    if (!remoteRecheck.ok) throw new Error('推送前检查远端分支失败：' + remoteRecheck.stderr.trim());
    if ((remoteRecheck.stdout || '').trim()) throw new Error('推送前发现远端分支已存在：' + args.remote + '/' + args.branch + '；已中止，不覆盖。');

    const push = run('git', ['-C', wt, 'push', args.remote, 'HEAD:refs/heads/' + args.branch]);
    if (!push.ok) throw new Error('git push 失败（未使用 force，不会覆盖远端分支）：' + push.stderr.trim());
    console.log('已推送分支 ' + args.branch + ' → ' + args.remote + '（未触碰 ' + args.base + '；非强制推送）');

    if (args.localOnly) {
      console.log('--local-only：跳过 GitHub API，未创建 PR。');
      return;
    }

    // 3. 创建或更新 PR
    const repo = args.repo || resolveRepo(args.remote);
    if (!repo) throw new Error('无法识别 GitHub 仓库（remote ' + args.remote + '），请用 --repo owner/name 指定');
    const token = getToken(args);
    if (!token) throw new Error('缺少 GitHub Token：请设置环境变量 GH_TOKEN（或 GITHUB_TOKEN），且不要写入仓库');
    const owner = repo.split('/')[0];
    const existing = await ghApi(token, 'GET', '/repos/' + repo + '/pulls?state=open&head=' + encodeURIComponent(owner + ':' + args.branch));
    if (!existing.ok) throw new Error('查询 PR 失败（HTTP ' + existing.status + '）：' + truncate(existing.text, 200));
    if (Array.isArray(existing.json) && existing.json.length) {
      const num = existing.json[0].number;
      const upd = await ghApi(token, 'PATCH', '/repos/' + repo + '/pulls/' + num, { title: title, body: pr.body });
      if (!upd.ok) throw new Error('更新 PR 失败（HTTP ' + upd.status + '）：' + truncate(upd.text, 200));
      console.log('已更新 PR #' + num + '：' + upd.json.html_url);
      fs.writeFileSync(path.join(logDir, 'pr-' + args.date + '.json'), JSON.stringify({ number: num, url: upd.json.html_url, branch: args.branch, commit: sha, updated: true }, null, 2) + '\n');
      return;
    }
    const created = await ghApi(token, 'POST', '/repos/' + repo + '/pulls', { title: title, head: args.branch, base: args.base, body: pr.body });
    if (!created.ok) throw new Error('创建 PR 失败（HTTP ' + created.status + '）：' + truncate(created.text, 300));
    console.log('已创建 PR #' + created.json.number + '：' + created.json.html_url);
    fs.writeFileSync(path.join(logDir, 'pr-' + args.date + '.json'), JSON.stringify({ number: created.json.number, url: created.json.html_url, branch: args.branch, commit: sha, created: true }, null, 2) + '\n');
  } finally {
    if (added) git(['worktree', 'remove', '--force', wt]);
    try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch (e) { /* ignore */ }
  }
}

if (require.main === module) {
  main().catch(function (err) {
    console.error('✗ open-pr 失败：' + err.message);
    process.exitCode = 1;
  });
}

module.exports = { buildPrBody };

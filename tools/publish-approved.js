#!/usr/bin/env node
/* =============================================================
   tools/publish-approved.js — 用户确认后一键完成「审核记录 → 入库 → 校验 → PR → 合并 → 部署 → 上线核验」

   目标：用户只做一件事——确认最新收集到的草稿（通过 / 拒绝）；
   其余步骤由本脚本一次执行完毕，不再需要手工跑 review / promote / 建 PR / 合并。

   用法：
     node tools/publish-approved.js --approve 80c6840ea7f0 --reject-rest --reviewer 头儿
     node tools/publish-approved.js --approve id1,id2 --reject id3,id4 --reject-rest
     node tools/publish-approved.js --from-approved          # 只发布已标记 approved 的草稿
     node tools/publish-approved.js ... --dry-run            # 只演练：在临时 worktree 中执行到校验，不推送
     node tools/publish-approved.js ... --no-merge           # 只创建 PR，不自动合并

   参数：
     --approve <ids>        通过的候选ID（逗号分隔，可重复）
     --reject <ids>         拒绝的候选ID（逗号分隔，可重复）
     --reject-rest          其余待审核草稿全部拒绝
     --from-approved        跳过审核记录，直接发布已 approved 未入库的草稿
     --reviewer <姓名>      审核人（默认：头儿）
     --verification <状态>  approve 时写入的核验状态（pending|partial|verified|disputed，默认 pending）
     --comment <意见>       统一审核意见（approve 默认「用户确认通过」；reject 默认「用户审核拒绝」）
     --dry-run              演练模式：在临时 worktree 执行全部校验，不推送、不建 PR
     --no-merge             创建 PR 后停止，不自动合并
     --keep-tmp             保留临时 worktree（排错用）
     --branch <name>        指定发布分支名（默认 auto/publish-YYYYMMDD-HHmmss）
     --base <branch>        目标分支（默认 main）
     --remote <name>        远端名（默认 origin）

   安全与回滚：
   - 所有修改都在从 origin/main 新建的临时 git worktree 中进行，主工作区在合并成功前不被改动；
   - 任一校验失败即中止并清理临时 worktree，不推送、不建 PR；
   - 推送前必须通过 check-data --strict、check-readme、build-site、smoke-test；
   - 合并后自动同步主工作区到 origin/main，并核验 GitHub Pages 线上数据。
   ============================================================= */
'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const https = require('https');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const NODE = process.execPath;
const TODAY = (function () {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
})();

function pad2(n) { return String(n).padStart(2, '0'); }
function stamp() {
  const d = new Date();
  return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '-' + pad2(d.getHours()) + pad2(d.getMinutes()) + pad2(d.getSeconds());
}
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function parseArgs(argv) {
  const out = {
    approve: [], reject: [], rejectRest: false, fromApproved: false,
    reviewer: '头儿', verification: 'pending', comment: '', approveComment: '', rejectComment: '',
    dryRun: false, noMerge: false, keepTmp: false, branch: '', base: 'main', remote: 'origin'
  };
  function addIds(v, arr) {
    String(v || '').split(',').map(s => s.trim()).filter(Boolean).forEach(x => { if (!arr.includes(x)) arr.push(x); });
  }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--approve' && argv[i + 1]) addIds(argv[++i], out.approve);
    else if (a === '--reject' && argv[i + 1]) addIds(argv[++i], out.reject);
    else if (a === '--reject-rest') out.rejectRest = true;
    else if (a === '--from-approved') out.fromApproved = true;
    else if (a === '--reviewer' && argv[i + 1]) out.reviewer = argv[++i];
    else if (a === '--verification' && argv[i + 1]) out.verification = argv[++i];
    else if (a === '--comment' && argv[i + 1]) out.comment = argv[++i];
    else if (a === '--approve-comment' && argv[i + 1]) out.approveComment = argv[++i];
    else if (a === '--reject-comment' && argv[i + 1]) out.rejectComment = argv[++i];
    else if (a === '--dry-run') out.dryRun = true;
    else if (a === '--no-merge') out.noMerge = true;
    else if (a === '--keep-tmp') out.keepTmp = true;
    else if (a === '--branch' && argv[i + 1]) out.branch = argv[++i];
    else if (a === '--base' && argv[i + 1]) out.base = argv[++i];
    else if (a === '--remote' && argv[i + 1]) out.remote = argv[++i];
    else if (a === '--help' || a === '-h') { out.help = true; }
  }
  if (!out.branch) out.branch = 'auto/publish-' + stamp();
  return out;
}

function run(cmd, args, opts) {
  const r = spawnSync(cmd, args, Object.assign({ encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 600000 }, opts || {}));
  return { ok: r.status === 0, code: r.status, stdout: r.stdout || '', stderr: r.stderr || '', error: r.error ? String(r.error.message || r.error) : '' };
}
function git(cwd, args, opts) { return run('git', ['-C', cwd].concat(args), opts); }
function runNode(cwd, script, args, opts) {
  return run(NODE, [path.join(cwd, 'tools', script)].concat(args || []), Object.assign({ cwd }, opts || {}));
}
function log(msg) { console.log('[publish] ' + msg); }
function fail(msg) { throw new Error(msg); }

function readJson(p) { return JSON.parse(fs.readFileSync(p, 'utf8')); }

function listDrafts(draftsDir) {
  const out = [];
  if (!fs.existsSync(draftsDir)) return out;
  fs.readdirSync(draftsDir).filter(d => /^\d{4}-\d{2}$/.test(d)).sort().forEach(m => {
    const dir = path.join(draftsDir, m);
    fs.readdirSync(dir).filter(f => /^candidate-.+\.json$/.test(f)).sort().forEach(f => {
      const p = path.join(dir, f);
      try {
        const draft = readJson(p);
        const rv = draft.review || {};
        out.push({ path: p, draft, candidateId: draft.candidateId, reviewStatus: rv.status || draft.reviewStatus || 'pending_review', review: rv });
      } catch (e) { /* 跳过无法解析的草稿 */ }
    });
  });
  return out;
}
function isPending(d) { return !d.reviewStatus || d.reviewStatus === 'pending' || d.reviewStatus === 'pending_review'; }
function isApprovedUnpromoted(d) { return d.reviewStatus === 'approved' && !d.review.promotedPolicyId; }

function copyDrafts(srcDir, dstDir) {
  if (!fs.existsSync(srcDir)) return;
  fs.mkdirSync(dstDir, { recursive: true });
  for (const name of fs.readdirSync(srcDir)) {
    if (name === '_raw') continue;
    const s = path.join(srcDir, name), d = path.join(dstDir, name);
    const st = fs.statSync(s);
    if (st.isDirectory()) copyDrafts(s, d);
    else fs.copyFileSync(s, d);
  }
}

function copyLocalState(mainRoot, tmpRoot) {
  // 1) 主工作区中已修改的受跟踪文件（日常扫描产物等），原样带入临时 worktree
  const st = git(mainRoot, ['status', '--porcelain', '-z']);
  if (st.ok) {
    const parts = st.stdout.split('\0').filter(Boolean);
    for (let i = 0; i < parts.length; i++) {
      const entry = parts[i];
      const xy = entry.slice(0, 2);
      let rel = entry.slice(3);
      if (xy[0] === 'R' || xy[0] === 'C') { i++; rel = parts[i] || rel; }
      if (!rel || rel.startsWith('.workbuddy-ai/')) continue;
      if (xy === '??') continue; // 未跟踪文件只复制草稿目录（下面处理）
      const src = path.join(mainRoot, rel), dst = path.join(tmpRoot, rel);
      if (!fs.existsSync(src)) continue;
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(src, dst);
    }
  }
  // 2) 草稿目录（含未跟踪的新候选与 data/drafts/ai 抽取结果）
  copyDrafts(path.join(mainRoot, 'data', 'drafts'), path.join(tmpRoot, 'data', 'drafts'));
}

function getToken() {
  if (process.env.GH_TOKEN) return process.env.GH_TOKEN;
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN;
  const r = run('git', ['credential', 'fill'], { input: 'protocol=https\nhost=github.com\n\n', env: Object.assign({}, process.env, { GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' }) });
  if (r.ok) {
    const m = /^password=(.+)$/m.exec(r.stdout);
    if (m) return m[1].trim();
  }
  return '';
}

function api(token, method, urlPath, body) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const u = new URL(urlPath.startsWith('http') ? urlPath : 'https://api.github.com' + urlPath);
    const req = https.request({
      hostname: u.hostname, path: u.pathname + u.search, method,
      headers: Object.assign({
        Authorization: 'Bearer ' + token,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'facility-agri-policy-db-publisher'
      }, data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}, {})
    }, res => {
      let d = '';
      res.on('data', c => { d += c; });
      res.on('end', () => {
        let j = null;
        try { j = JSON.parse(d); } catch (e) { /* 非 JSON */ }
        resolve({ status: res.statusCode, json: j, text: d });
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

function httpGet(url) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = https.get({ hostname: u.hostname, path: u.pathname + u.search, headers: { 'User-Agent': 'facility-agri-policy-db-publisher', 'Cache-Control': 'no-cache' } }, res => {
      let d = '';
      res.on('data', c => { d += c; });
      res.on('end', () => resolve({ status: res.statusCode, text: d }));
    });
    req.on('error', reject);
    req.setTimeout(30000, () => { req.destroy(new Error('timeout')); });
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0].replace(/^[\s\S]*?\/\*/, ''));
    return;
  }

  const draftsDir = path.join(ROOT, 'data', 'drafts');
  const allDrafts = listDrafts(draftsDir);
  const pending = allDrafts.filter(isPending);
  const approvedUnpromoted = allDrafts.filter(isApprovedUnpromoted);

  if (args.fromApproved) {
    if (!approvedUnpromoted.length) fail('没有「已批准但未入库」的草稿，无需发布。');
  } else {
    if (!pending.length) fail('当前没有待审核草稿，无需发布。');
    // 校验 ID 是否合法
    const known = new Map(allDrafts.map(d => [d.candidateId, d]));
    for (const id of args.approve.concat(args.reject)) {
      const d = known.get(id);
      if (!d) fail('找不到草稿：' + id);
      if (!isPending(d)) fail('草稿 ' + id + ' 当前状态为 ' + d.reviewStatus + '，不是待审核，不能重复处理。');
    }
    if (!args.approve.length && !args.reject.length && !args.rejectRest) {
      fail('请指定 --approve / --reject / --reject-rest；待审核草稿：' + pending.map(d => d.candidateId).join(', '));
    }
    const overlap = args.approve.filter(id => args.reject.includes(id));
    if (overlap.length) fail('同一草稿不能同时通过和拒绝：' + overlap.join(', '));
  }

  const token = getToken();
  if (!token && !args.dryRun) fail('未取得 GitHub 凭据（GH_TOKEN / GITHUB_TOKEN / git credential），无法创建 PR 与合并。');

  // 1) 准备临时 worktree（基于 origin/main）
  log('拉取 ' + args.remote + '/' + args.base + ' …');
  const fetch1 = git(ROOT, ['fetch', args.remote, args.base]);
  if (!fetch1.ok) fail('git fetch 失败：' + (fetch1.stderr || fetch1.stdout).trim());

  const tmpRoot = path.join(os.tmpdir(), 'policy-publish-' + stamp() + '-' + Math.floor(Math.random() * 1000));
  const addWt = git(ROOT, ['worktree', 'add', '--detach', tmpRoot, args.remote + '/' + args.base]);
  if (!addWt.ok) fail('创建临时 worktree 失败：' + (addWt.stderr || addWt.stdout).trim());
  log('临时 worktree：' + tmpRoot);

  let merged = false;
  try {
    copyLocalState(ROOT, tmpRoot);

    // 2) 记录审核决定
    const tmpDraftsDir = path.join(tmpRoot, 'data', 'drafts');
    let approvedIds = [], rejectedIds = [];
    if (!args.fromApproved) {
      const approveSet = new Set(args.approve);
      const rejectSet = new Set(args.reject);
      if (args.rejectRest) pending.forEach(d => { if (!approveSet.has(d.candidateId) && !rejectSet.has(d.candidateId)) rejectSet.add(d.candidateId); });
      const approveComment = args.approveComment || args.comment || '用户确认通过';
      const rejectComment = args.rejectComment || args.comment || '用户审核拒绝';
      for (const id of Array.from(approveSet)) {
        const r = runNode(tmpRoot, 'review-draft.js', ['--id', id, '--approve', '--reviewer', args.reviewer, '--verification', args.verification, '--comment', approveComment]);
        if (!r.ok) fail('记录通过失败（' + id + '）：' + (r.stderr || r.stdout).trim());
        log('通过：' + id);
        approvedIds.push(id);
      }
      for (const id of Array.from(rejectSet)) {
        const r = runNode(tmpRoot, 'review-draft.js', ['--id', id, '--reject', '--reviewer', args.reviewer, '--comment', rejectComment]);
        if (!r.ok) fail('记录拒绝失败（' + id + '）：' + (r.stderr || r.stdout).trim());
        log('拒绝：' + id);
        rejectedIds.push(id);
      }
    } else {
      approvedIds = approvedUnpromoted.map(d => d.candidateId);
      log('发布已批准草稿：' + approvedIds.join(', '));
    }

    // 3) 入库（promote-drafts 自带 build-data / README 统计 / check-data / check-readme，失败整体回滚）
    const beforePromoted = new Set(listDrafts(tmpDraftsDir).filter(d => d.review.promotedPolicyId).map(d => d.candidateId));
    const toPromote = listDrafts(tmpDraftsDir).filter(isApprovedUnpromoted);
    let newlyPromoted = [];
    if (toPromote.length) {
      log('写入正式库（' + toPromote.length + ' 份已批准草稿）…');
      const pr = runNode(tmpRoot, 'promote-drafts.js', ['--apply']);
      if (!pr.ok) fail('promote-drafts 失败：' + (pr.stderr || pr.stdout).trim());
      newlyPromoted = listDrafts(tmpDraftsDir).filter(d => d.review.promotedPolicyId && !beforePromoted.has(d.candidateId)).map(d => ({ candidateId: d.candidateId, policyId: d.review.promotedPolicyId }));
      log('已入库：' + (newlyPromoted.map(x => x.candidateId + ' → ' + x.policyId).join(', ') || '无'));
    } else {
      log('没有待入库的已批准草稿（仅记录拒绝结果）。');
    }

    // 4) 刷新草稿校验报告
    log('刷新草稿校验报告 …');
    const vd = runNode(tmpRoot, 'validate-drafts.js', ['--no-fail'], { timeout: 300000 });
    if (!vd.ok && vd.code !== 0) log('validate-drafts 提示：' + (vd.stderr || vd.stdout).trim().slice(0, 300));

    // 5) 发布门禁
    log('运行发布门禁（check-data --strict / check-readme / build-site / smoke-test）…');
    const gates = [
      ['check-data.js', ['--strict']],
      ['check-readme.js', []],
      ['build-site.js', []],
      ['smoke-test.js', []]
    ];
    for (const [script, gargs] of gates) {
      const r = runNode(tmpRoot, script, gargs, { timeout: 180000 });
      if (!r.ok) fail(script + ' 未通过：' + (r.stderr || r.stdout).trim().slice(0, 800));
      log('✓ ' + script);
    }

    // 6) 检查变更并提交
    const status = git(tmpRoot, ['status', '--porcelain']);
    if (!status.stdout.trim()) {
      log('没有产生任何文件变更，结束。');
      return;
    }
    log('变更文件：\n' + status.stdout.trim().split('\n').map(l => '  ' + l).join('\n'));
    if (args.dryRun) {
      log('dry-run：已完成演练（未提交、未推送、未创建 PR）。');
      return;
    }

    const title = newlyPromoted.length
      ? 'feat: 发布审核通过草稿（入库 ' + newlyPromoted.length + ' 条，拒绝 ' + rejectedIds.length + ' 条）'
      : 'chore: 记录草稿审核结果（入库 0 条，拒绝 ' + rejectedIds.length + ' 条）';
    const bodyLines = [
      '## 发布内容', '',
      '用户确认后由 `tools/publish-approved.js` 自动执行：记录审核决定 → 写入正式库 → 校验 → 提交 → 合并 → 部署。', '',
      '### 通过并入库（' + newlyPromoted.length + '）', ''
    ];
    if (newlyPromoted.length) newlyPromoted.forEach(x => bodyLines.push('- `' + x.candidateId + '` → `' + x.policyId + '`'));
    else bodyLines.push('- 无');
    bodyLines.push('', '### 拒绝（' + rejectedIds.length + '）', '');
    if (rejectedIds.length) rejectedIds.forEach(id => bodyLines.push('- `' + id + '`'));
    else bodyLines.push('- 无');
    bodyLines.push('', '### 校验', '', '- `check-data --strict`、`check-readme`、`build-site`、`smoke-test` 全部通过');
    const prBody = bodyLines.join('\n');

    git(tmpRoot, ['add', '-A']);
    const cmsg = title + '\n\n' + prBody;
    const commit = git(tmpRoot, ['commit', '-m', cmsg]);
    if (!commit.ok) fail('git commit 失败：' + (commit.stderr || commit.stdout).trim());
    log('已提交：' + git(tmpRoot, ['rev-parse', '--short', 'HEAD']).stdout.trim());

    // 7) 推送并创建 PR
    log('推送分支 ' + args.branch + ' …');
    const push = git(tmpRoot, ['push', '-u', args.remote, args.branch]);
    if (!push.ok) fail('git push 失败：' + (push.stderr || push.stdout).trim());

    const repoInfo = /github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?$/.exec((git(ROOT, ['remote', 'get-url', args.remote]).stdout || '').trim());
    if (!repoInfo) fail('无法从 remote 解析 GitHub 仓库：' + args.remote);
    const slug = repoInfo[1] + '/' + repoInfo[2];

    const prRes = await api(token, 'POST', '/repos/' + slug + '/pulls', { title, head: args.branch, base: args.base, body: prBody });
    if (prRes.status !== 201) fail('创建 PR 失败（HTTP ' + prRes.status + '）：' + prRes.text.slice(0, 400));
    const pr = prRes.json;
    log('PR #' + pr.number + ' 已创建：' + pr.html_url);

    if (args.noMerge) {
      log('--no-merge：已停在 PR 创建阶段，未合并。');
      return;
    }

    // 8) 等待 validate 通过
    log('等待 PR 校验（validate）…');
    let validated = false;
    for (let i = 0; i < 40; i++) {
      const cr = await api(token, 'GET', '/repos/' + slug + '/commits/' + encodeURIComponent(args.branch) + '/check-runs');
      const runs = (cr.json && cr.json.check_runs) || [];
      const v = runs.find(x => x.name === 'validate');
      if (v && v.status === 'completed') {
        if (v.conclusion !== 'success') fail('PR validate 未通过（' + v.conclusion + '）：' + pr.html_url);
        validated = true;
        break;
      }
      await sleep(8000);
    }
    if (!validated) fail('等待 validate 超时：' + pr.html_url);

    // 9) 合并（squash）
    log('合并 PR #' + pr.number + ' …');
    const mergeTitle = title + ' (#' + pr.number + ')';
    const mergeRes = await api(token, 'PUT', '/repos/' + slug + '/pulls/' + pr.number + '/merge', { merge_method: 'squash', commit_title: mergeTitle });
    if (mergeRes.status !== 200 || !mergeRes.json || !mergeRes.json.merged) fail('合并 PR 失败（HTTP ' + mergeRes.status + '）：' + mergeRes.text.slice(0, 400));
    const mergeSha = mergeRes.json.sha;
    merged = true;
    log('已合并：' + mergeSha.slice(0, 7));

    // 10) 等待 GitHub Pages 部署
    log('等待 GitHub Pages 部署 …');
    let pagesOk = false;
    for (let i = 0; i < 40; i++) {
      const runsRes = await api(token, 'GET', '/repos/' + slug + '/actions/runs?per_page=10');
      const runs = (runsRes.json && runsRes.json.workflow_runs) || [];
      const pg = runs.find(r => /pages/i.test(r.name || '') && r.head_sha === mergeSha);
      if (pg && pg.status === 'completed') {
        if (pg.conclusion !== 'success') fail('GitHub Pages 部署失败（' + pg.conclusion + '）：' + pg.html_url);
        pagesOk = true;
        break;
      }
      await sleep(10000);
    }
    if (!pagesOk) log('⚠ 等待 Pages 部署超时，继续核验线上数据 …');

    // 11) 核验线上数据
    const liveUrl = 'https://' + repoInfo[1].toLowerCase() + '.github.io/' + repoInfo[2] + '/data/policies.json?t=' + Date.now();
    const expected = readJson(path.join(tmpRoot, 'data', 'policies.json'));
    let liveOk = false;
    for (let i = 0; i < 18; i++) {
      try {
        const r = await httpGet(liveUrl);
        if (r.status === 200) {
          const live = JSON.parse(r.text);
          const ids = new Set((live.policies || []).map(p => p.id));
          const allPresent = newlyPromoted.every(x => ids.has(x.policyId));
          if (live.meta && live.meta.version === expected.meta.version && live.meta.recordCount === expected.meta.recordCount && allPresent) {
            liveOk = true;
            log('线上核验通过：version=' + live.meta.version + '，记录 ' + live.meta.recordCount + ' 条');
            break;
          }
        }
      } catch (e) { /* 重试 */ }
      await sleep(10000);
    }
    if (!liveOk) log('⚠ 线上数据尚未与本次发布一致（version=' + expected.meta.version + '，记录 ' + expected.meta.recordCount + ' 条），请稍后刷新确认。');

    // 12) 同步主工作区到 origin/main
    log('同步主工作区到 ' + args.remote + '/' + args.base + ' …');
    const fetch2 = git(ROOT, ['fetch', args.remote, args.base]);
    if (fetch2.ok) {
      const st2 = git(ROOT, ['status', '--porcelain', '-z']);
      const parts = st2.stdout.split('\0').filter(Boolean);
      for (const entry of parts) {
        if (entry.slice(0, 2) !== '??') continue;
        const rel = entry.slice(3);
        if (!rel || rel.startsWith('.workbuddy-ai/')) continue;
        const inMain = git(ROOT, ['cat-file', '-e', args.remote + '/' + args.base + ':' + rel]);
        if (inMain.ok) { try { fs.rmSync(path.join(ROOT, rel), { force: true }); } catch (e) { /* ignore */ } }
      }
      git(ROOT, ['checkout', '--', '.']);
      const cur = (git(ROOT, ['rev-parse', '--abbrev-ref', 'HEAD']).stdout || '').trim();
      if (cur === args.base) {
        const mg = git(ROOT, ['merge', '--ff-only', args.remote + '/' + args.base]);
        if (!mg.ok) log('⚠ 主工作区同步失败：' + (mg.stderr || mg.stdout).trim());
        else log('主工作区已同步到 ' + git(ROOT, ['rev-parse', '--short', 'HEAD']).stdout.trim());
      } else {
        log('⚠ 主工作区当前分支为 ' + cur + '，未自动合并 ' + args.base);
      }
    }

    log('完成：' + pr.html_url);
  } finally {
    if (args.keepTmp) {
      log('保留临时 worktree：' + tmpRoot);
    } else {
      git(ROOT, ['worktree', 'remove', '--force', tmpRoot]);
      git(ROOT, ['worktree', 'prune']);
    }
    if (!merged && args.dryRun) log('dry-run 结束，主工作区未改动。');
  }
}

main().catch(err => {
  console.error('✗ [publish] ' + (err && err.message ? err.message : err));
  process.exit(1);
});

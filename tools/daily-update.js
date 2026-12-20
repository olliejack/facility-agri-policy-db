#!/usr/bin/env node
/* =============================================================
   daily-update.js — 本地自动检索入口（V5.0 Sprint 3）

   在本机网络环境（能访问中国政府网站）下依次执行：
     1. scan-sources.js    抓取监测源 → 候选清单 + 来源健康状态
     2. fetch-policy.js    抓取候选正文与附件 → data/drafts/YYYY-MM/*.json
     3. extract-policy.js  DeepSeek 结构化抽取（未配置 Key 时自动跳过，候选保留）
     4. validate-drafts.js 草稿校验 → data/review/review-report-YYYY-MM-DD.md
     5. check-data.js / check-readme.js / remind.js 正式库校验与维护提醒
     6. 写出运行报告 logs/run-<时间>.json（logs/ 已被 .gitignore 排除）

   重要（任务书 §10 / §17）：
   - 本脚本只在本机生成候选、草稿与报告，**不会自动提交或推送到 main**，
     也不修改 data/policies.json。
   - 自动化分支与 Pull Request 流程在 Sprint 4 接入；当前需人工查看草稿后
     按 docs/录入规范.md 手工写入正式库。
   - API Key 只从环境变量或本地 .env 读取（DEEPSEEK_API_KEY），不写入日志。

   用法：node tools/daily-update.js
   Windows 计划任务示例（每天 08:30）：
     schtasks /Create /TN "FAPD Daily Policy Scan" /SC DAILY /ST 08:30 ^
       /TR "\"C:\Program Files\nodejs\node.exe\" \"C:\path\to\facility-agri-policy-db\tools\daily-update.js\""
   暂停自动运行：删除或禁用该计划任务（schtasks /Delete /TN "FAPD Daily Policy Scan" /F）
   ============================================================= */
'use strict';

const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs');

const ROOT = path.resolve(__dirname, '..');
const NODE = process.execPath;
const LOG_DIR = path.join(ROOT, 'logs');

function run(script, args) {
  return new Promise(function (resolve) {
    const t0 = Date.now();
    execFile(NODE, [path.join(__dirname, script)].concat(args || []), { cwd: ROOT, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, timeout: 20 * 60 * 1000 }, function (err, stdout, stderr) {
      resolve({
        script: script, code: err ? (typeof err.code === 'number' ? err.code : 1) : 0,
        stdout: String(stdout || ''), stderr: String(stderr || ''), durationMs: Date.now() - t0
      });
    });
  });
}

function tailLines(s, n) {
  return String(s || '').trim().split(/\r?\n/).slice(-n).join('\n');
}

async function main() {
  if (!fs.existsSync(LOG_DIR)) fs.mkdirSync(LOG_DIR, { recursive: true });
  const startedAt = new Date();
  const stamp = startedAt.toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const steps = [];
  const alerts = [];

  console.log('=== 政策自动检索（本地）' + startedAt.toLocaleString() + ' ===');
  console.log('说明：只生成本地候选 / 草稿 / 报告，不推送 main，不修改 data/policies.json\n');

  // 1. 扫描
  console.log('[1/6] 抓取监测源…');
  const scan = await run('scan-sources.js', []);
  console.log(tailLines(scan.stdout, 4));
  if (scan.code === 2) alerts.push('扫描成功源不足，已保留上一批候选未覆盖（详见 data/source-health.json）');
  if (scan.code !== 0 && scan.code !== 2) alerts.push('扫描脚本异常退出（code ' + scan.code + '）：' + tailLines(scan.stderr, 2));
  steps.push({ step: 'scan-sources', code: scan.code, durationMs: scan.durationMs });

  // 2. 正文与附件抓取（扫描中止时跳过，避免基于旧候选重复抓取）
  if (scan.code === 0) {
    console.log('\n[2/6] 抓取候选正文与附件…');
    const fetchRes = await run('fetch-policy.js', ['--limit', '30']);
    console.log(tailLines(fetchRes.stdout, 4));
    if (fetchRes.code !== 0) alerts.push('正文抓取脚本异常退出（code ' + fetchRes.code + '）：' + tailLines(fetchRes.stderr, 2));
    steps.push({ step: 'fetch-policy', code: fetchRes.code, durationMs: fetchRes.durationMs });

    console.log('\n[3/6] DeepSeek 结构化抽取…');
    const extract = await run('extract-policy.js', ['--limit', '30']);
    console.log(tailLines(extract.stdout, 4));
    if (extract.code !== 0) alerts.push('AI 抽取脚本异常退出（code ' + extract.code + '）：' + tailLines(extract.stderr, 2));
    steps.push({ step: 'extract-policy', code: extract.code, durationMs: extract.durationMs });
  } else {
    console.log('\n[2/6] 扫描中止，跳过正文抓取与 AI 抽取');
    console.log('[3/6] 同上');
    steps.push({ step: 'fetch-policy', code: -1, skipped: true });
    steps.push({ step: 'extract-policy', code: -1, skipped: true });
  }

  // 4. 草稿校验
  console.log('\n[4/6] 草稿校验与审核报告…');
  const validate = await run('validate-drafts.js', ['--no-fail']);
  console.log(tailLines(validate.stdout, 4));
  if (validate.code !== 0) alerts.push('草稿校验脚本异常退出（code ' + validate.code + '）');
  steps.push({ step: 'validate-drafts', code: validate.code, durationMs: validate.durationMs });

  // 5. 正式库校验与维护提醒
  console.log('\n[5/6] 正式库校验与维护提醒…');
  const check = await run('check-data.js', ['--strict']);
  console.log(tailLines(check.stdout, 2));
  if (check.code !== 0) alerts.push('正式库数据校验未通过（check-data --strict），请立即检查');
  const readme = await run('check-readme.js', []);
  if (readme.code !== 0) alerts.push('README 统计校验未通过');
  const remind = await run('remind.js', []);
  const todoLine = (remind.stdout.match(/共 \d+ 项待办[^\n]*/) || ['（未生成待办汇总）'])[0];
  console.log(todoLine);
  steps.push({ step: 'check-data', code: check.code, durationMs: check.durationMs });
  steps.push({ step: 'check-readme', code: readme.code, durationMs: readme.durationMs });
  steps.push({ step: 'remind', code: remind.code, durationMs: remind.durationMs });

  // 6. 汇总
  let candSummary = null, healthSummary = null, draftStats = null, reviewSummary = null;
  try { candSummary = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'candidates.json'), 'utf8')).summary; } catch (e) { /* ignore */ }
  try {
    const h = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'source-health.json'), 'utf8'));
    healthSummary = { runStatus: h.runStatus, alert: h.alert, summary: h.summary };
  } catch (e) { /* ignore */ }
  try {
    const ddir = path.join(ROOT, 'data', 'drafts');
    draftStats = { total: 0, aiOk: 0, aiSkippedNoKey: 0, other: 0 };
    fs.readdirSync(ddir).filter(function (d) { return /^\d{4}-\d{2}$/.test(d); }).forEach(function (m) {
      fs.readdirSync(path.join(ddir, m)).filter(function (f) { return /^candidate-.+\.json$/.test(f); }).forEach(function (f) {
        draftStats.total++;
        try {
          const d = JSON.parse(fs.readFileSync(path.join(ddir, m, f), 'utf8'));
          const st = d.ai && d.ai.status;
          if (st === 'ok') draftStats.aiOk++;
          else if (st === 'skipped_no_key') draftStats.aiSkippedNoKey++;
          else draftStats.other++;
        } catch (e) { draftStats.other++; }
      });
    });
  } catch (e) { /* ignore */ }
  try {
    const today = startedAt.getFullYear() + '-' + String(startedAt.getMonth() + 1).padStart(2, '0') + '-' + String(startedAt.getDate()).padStart(2, '0');
    reviewSummary = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'review', 'review-report-' + today + '.json'), 'utf8')).summary;
  } catch (e) { /* ignore */ }

  const finishedAt = new Date();
  const report = {
    startedAt: startedAt.toISOString(), finishedAt: finishedAt.toISOString(), durationMs: finishedAt - startedAt,
    mode: 'local-only (no git push, no policies.json write)',
    steps: steps, alerts: alerts,
    candidates: candSummary, sourceHealth: healthSummary, drafts: draftStats, review: reviewSummary
  };
  const reportPath = path.join(LOG_DIR, 'run-' + stamp + '.json');
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n', 'utf8');

  console.log('\n[6/6] 运行报告已写入 ' + path.relative(ROOT, reportPath));
  if (candSummary) console.log('候选：' + candSummary.itemsTotal + ' 条（新 ' + candSummary.newItems + ' / 需人工检查 ' + candSummary.needsManualCheck + ' / 疑似重复 ' + candSummary.possibleDuplicates + ' / 已收录 ' + candSummary.inLibrary + '）');
  if (draftStats) console.log('草稿：' + draftStats.total + ' 份（AI 成功 ' + draftStats.aiOk + ' / 未配置 Key ' + draftStats.aiSkippedNoKey + '）');
  if (reviewSummary) console.log('草稿校验：通过技术校验 ' + reviewSummary.passed + ' / 阻断 ' + reviewSummary.blocked + ' / 疑似更新 ' + reviewSummary.suspectedUpdates);
  if (alerts.length) {
    console.log('\n[告警]');
    alerts.forEach(function (a) { console.log(' - ' + a); });
  }
  console.log('\n本次未提交或推送任何 Git 变更；请查看 data/review/ 下当日报告与 data/drafts/ 草稿后人工审核。');
}

main().catch(function (err) {
  console.error('本地更新失败：' + err.message);
  process.exitCode = 1;
});

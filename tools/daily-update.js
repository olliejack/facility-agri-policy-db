#!/usr/bin/env node
/* =============================================================
   daily-update.js — 本地半自动更新入口

   在本机网络环境（能访问中国政府网站）下依次执行：
     1. scan-sources.js   抓取候选政策
     2. check-data.js     校验正式数据集
     3. remind.js         生成维护待办（写入 logs/）
     4. git add/commit/push 候选清单变化，GitHub Pages 随之重建

   为什么不放 GitHub Actions：海外节点访问政府站点会 DNS 失败 / 超时；
   抓取必须在可访问国内站点的网络环境执行。

   用法：node tools/daily-update.js
   计划任务示例（Windows，每天 08:30）：
     schtasks /Create /TN "FAPD Daily Policy Scan" /SC DAILY /ST 08:30 ^
       /TR "\"C:\\Program Files\\nodejs\\node.exe\" \"C:\\path\\to\\facility-agri-policy-db\\tools\\daily-update.js\""
   ============================================================= */
'use strict';

const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs');

const ROOT = path.resolve(__dirname, '..');
const NODE = process.execPath;
const proxy = process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy || '';
const gitProxyArgs = proxy ? ['-c', 'http.proxy=' + proxy, '-c', 'https.proxy=' + proxy] : [];
const LOG_DIR = path.join(ROOT, 'logs');

function run(cmd, args) {
  return new Promise(function (resolve, reject) {
    execFile(cmd, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }, function (err, stdout, stderr) {
      if (err) return reject(new Error(String(stderr || stdout || err.message).trim().slice(0, 600)));
      resolve(String(stdout || ''));
    });
  });
}

async function main() {
  if (!fs.existsSync(LOG_DIR)) fs.mkdirSync(LOG_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);

  console.log('[1/4] 抓取政策候选…');
  const scan = await run(NODE, [path.join(__dirname, 'scan-sources.js')]);
  console.log(scan.trim());

  console.log('\n[2/4] 数据校验…');
  const check = await run(NODE, [path.join(ROOT, 'tools', 'check-data.js')]);
  console.log(check.trim().split('\n').slice(-2).join('\n'));
  fs.writeFileSync(path.join(LOG_DIR, 'check-' + stamp + '.txt'), check, 'utf8');

  console.log('\n[3/4] 维护提醒…');
  const remind = await run(NODE, [path.join(ROOT, 'tools', 'remind.js')]);
  const todoLine = (remind.match(/共 \d+ 项待办[^\n]*/) || ['（未生成待办汇总）'])[0];
  console.log(todoLine);
  fs.writeFileSync(path.join(LOG_DIR, 'remind-' + stamp + '.txt'), remind, 'utf8');

  console.log('\n[4/4] 同步候选清单到 GitHub…');
  await run('git', ['add', 'data/candidates.json', 'docs/候选清单.md']);
  let changed = false;
  try { await run('git', ['diff', '--cached', '--quiet']); } catch (e) { changed = true; }
  if (!changed) {
    console.log('候选清单无变化，无需提交');
    return;
  }
  const date = new Date().toISOString().slice(0, 10);
  await run('git', ['commit', '-m', 'chore: 政策候选清单更新 ' + date]);
  if (gitProxyArgs.length) console.log('（使用环境代理同步）');
  await run('git', gitProxyArgs.concat(['push']));
  console.log('已推送，GitHub Pages 将在数分钟内重建');
}

main().catch(function (err) {
  console.error('本地更新失败：' + err.message);
  process.exitCode = 1;
});

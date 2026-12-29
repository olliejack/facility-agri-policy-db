#!/usr/bin/env node
/* =============================================================
   tools/apply-ai.js — 把 WorkBuddy 抽取的结构化结果写回草稿
   （不调用任何外部 API，不需要 API Key）

   背景：V5.0 的 extract-policy.js 调用 DeepSeek 需要 DEEPSEEK_API_KEY；
   未配置 Key 时草稿停在 skipped_no_key，validate-drafts 会以
   AI_NOT_READY 阻断。本脚本让 WorkBuddy 自动化任务自己阅读草稿正文，
   按字段规范生成 JSON，再由本脚本做强制规则与逐字校验后写回草稿。

   用法：
     node tools/apply-ai.js --id <candidateId>     # 读取 data/drafts/ai/<candidateId>.json
     node tools/apply-ai.js --file <path.json>     # 读取指定 JSON
     node tools/apply-ai.js --all                  # 处理 data/drafts/ai/*.json
     node tools/apply-ai.js --all --dry-run        # 只校验，不写草稿
     --drafts-dir <dir>                            # 可选，测试用草稿目录

   输入 JSON：
     直接是字段对象（与 extract-policy.js REQUIRED_KEYS 一致），
     或 { "candidateId": "...", "result": { ...字段对象... } }。
     字段：title agency docNumber publishDate effectiveDate expiryDate
           level province city regionLabel policyType status validity
           summary keyPoints tags sourceUrl attachments sourceType
           verificationStatus evidence warnings

   强制规则（复用 extract-policy.js 的 normalizeResult）：
     - verificationStatus 一律强制为 pending，AI 不得写 verified
     - 枚举非法值清空并记 warning；征求意见稿强制 pending_effective
     - evidence.quote 与草稿正文逐字比对，未命中写入 warnings（不删除、不改写）
   只写 data/drafts/ 草稿文件，不修改 data/policies.json，不合并、不推送。
   ============================================================= */
'use strict';

const fs = require('fs');
const path = require('path');
const { normalizeResult } = require('./extract-policy.js');

const ROOT = path.resolve(__dirname, '..');
const DEFAULT_DRAFTS = path.join(ROOT, 'data', 'drafts');
const AI_DIR_NAME = 'ai';

function nowStr() {
  const d = new Date();
  const p = function (n) { return String(n).padStart(2, '0'); };
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
}

function parseArgs(argv) {
  const out = { ids: [], file: '', all: false, dryRun: false, draftsDir: DEFAULT_DRAFTS };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--id' && argv[i + 1]) out.ids.push(argv[++i]);
    else if (a === '--file' && argv[i + 1]) out.file = path.resolve(argv[++i]);
    else if (a === '--all') out.all = true;
    else if (a === '--dry-run') out.dryRun = true;
    else if (a === '--drafts-dir' && argv[i + 1]) out.draftsDir = path.resolve(argv[++i]);
    else if (a === '--help' || a === '-h') { printHelp(); process.exit(0); }
    else { console.error('未知参数：' + a); printHelp(); process.exit(2); }
  }
  return out;
}

function printHelp() {
  console.log('用法：node tools/apply-ai.js --id <candidateId> | --file <path> | --all [--dry-run] [--drafts-dir <dir>]');
}

function listDraftFiles(draftsDir) {
  if (!fs.existsSync(draftsDir)) return [];
  const out = [];
  fs.readdirSync(draftsDir).filter(function (d) { return /^\d{4}-\d{2}$/.test(d); }).sort().forEach(function (m) {
    const dir = path.join(draftsDir, m);
    fs.readdirSync(dir).filter(function (f) { return /^candidate-.+\.json$/.test(f); }).sort().forEach(function (f) {
      out.push(path.join(dir, f));
    });
  });
  return out;
}

function findDraftById(draftsDir, id) {
  const files = listDraftFiles(draftsDir);
  for (const f of files) {
    if (path.basename(f) === 'candidate-' + id + '.json') return f;
  }
  return '';
}

/** 与 validate-drafts.js 的 normForQuote 保持一致：去空白与常见标点后再比对 */
function normQuote(s) {
  return String(s || '').replace(/[\s\u3000“”‘’"'（）()《》〈〉【】\[\]：:，,。、；;·\-—_/\\|]/g, '').toLowerCase();
}

function checkQuotes(result, bodyText) {
  const warnings = [];
  const body = normQuote(bodyText);
  const ev = (result && result.evidence) || {};
  Object.keys(ev).forEach(function (k) {
    const arr = Array.isArray(ev[k]) ? ev[k] : [];
    arr.forEach(function (e) {
      const q = String((e && e.quote) || '').trim();
      if (!q) return;
      if (!body || body.indexOf(normQuote(q)) < 0) {
        warnings.push('字段 ' + k + ' 的证据引文未在草稿正文逐字命中（可能来自附件或经改写），需人工核对：' + q.slice(0, 40));
      }
    });
  });
  return warnings;
}

function loadInput(file) {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (raw && typeof raw === 'object' && raw.result && typeof raw.result === 'object') {
    return { candidateId: String(raw.candidateId || '').trim(), obj: raw.result };
  }
  return { candidateId: String((raw && raw.candidateId) || '').trim(), obj: raw };
}

function applyOne(inputFile, opts) {
  let input;
  try { input = loadInput(inputFile); } catch (e) {
    return { ok: false, file: inputFile, error: '输入 JSON 解析失败：' + (e && e.message ? e.message : e) };
  }
  const guessedId = input.candidateId || path.basename(inputFile).replace(/\.json$/i, '').replace(/^candidate-/, '');
  const draftPath = findDraftById(opts.draftsDir, guessedId);
  if (!draftPath) return { ok: false, file: inputFile, error: '未找到草稿 candidate-' + guessedId + '.json（draftsDir=' + opts.draftsDir + '）' };

  let draft;
  try { draft = JSON.parse(fs.readFileSync(draftPath, 'utf8')); } catch (e) {
    return { ok: false, file: inputFile, error: '草稿解析失败：' + (e && e.message ? e.message : e) };
  }

  const norm = normalizeResult(input.obj, draft);
  if (!norm.ok) return { ok: false, file: inputFile, candidateId: draft.candidateId, error: '字段规范化失败：' + norm.error };

  const bodyText = String((draft.page && draft.page.bodyText) || '');
  const quoteWarnings = checkQuotes(norm.result, bodyText);
  const warnings = norm.result.warnings.concat(quoteWarnings);
  const at = nowStr();

  const ai = {
    provider: 'workbuddy',
    model: 'workbuddy-agent',
    status: 'ok',
    attemptedAt: at,
    durationMs: 0,
    usage: null,
    result: norm.result,
    warnings: warnings.slice(),
    meta: {
      legalEffectNote: 'status / validity 为 WorkBuddy 抽取建议值，须人工核定；verificationStatus 强制为 pending，AI 不得设置为 verified',
      sourceNote: '由本地 WorkBuddy 自动化任务阅读草稿正文后按字段规范抽取，未调用外部 API；evidence.quote 已与草稿正文逐字比对，未命中项记入 warnings',
      bodyChars: bodyText.length
    }
  };

  if (!opts.dryRun) {
    draft.ai = ai;
    draft.status = 'ai_extracted';
    draft.history = (draft.history || []).concat([{ at: at, event: 'ai_extracted', model: 'workbuddy-agent', via: 'apply-ai.js' }]);
    fs.writeFileSync(draftPath, JSON.stringify(draft, null, 2) + '\n', 'utf8');
  }
  return { ok: true, candidateId: draft.candidateId, draftPath: draftPath, warnings: warnings, dryRun: !!opts.dryRun };
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  let inputs = [];
  if (opts.file) {
    inputs = [opts.file];
  } else if (opts.ids.length) {
    inputs = opts.ids.map(function (id) { return path.join(opts.draftsDir, AI_DIR_NAME, id + '.json'); });
  } else if (opts.all) {
    const dir = path.join(opts.draftsDir, AI_DIR_NAME);
    inputs = fs.existsSync(dir)
      ? fs.readdirSync(dir).filter(function (f) { return /\.json$/i.test(f); }).sort().map(function (f) { return path.join(dir, f); })
      : [];
  } else {
    printHelp();
    process.exit(2);
  }

  if (!inputs.length) {
    console.log('未发现待回填的抽取结果（目录：' + path.join(opts.draftsDir, AI_DIR_NAME) + '）');
    return;
  }

  let okN = 0, failN = 0;
  inputs.forEach(function (f) {
    if (!fs.existsSync(f)) {
      failN++;
      console.log('FAIL ' + path.basename(f) + '：输入文件不存在');
      return;
    }
    const r = applyOne(f, opts);
    if (!r.ok) {
      failN++;
      console.log('FAIL ' + path.basename(f) + '：' + r.error);
      return;
    }
    okN++;
    console.log((r.dryRun ? 'DRY  ' : 'OK   ') + r.candidateId + ' 字段回填完成，warnings ' + r.warnings.length + ' 条');
    r.warnings.slice(0, 8).forEach(function (w) { console.log('       - ' + w); });
    if (r.warnings.length > 8) console.log('       - ……其余 ' + (r.warnings.length - 8) + ' 条见草稿 ai.warnings');
  });
  console.log('\n完成：成功 ' + okN + ' / 失败 ' + failN + '（只写 data/drafts 草稿，不修改正式库，不推送）');
  if (failN > 0) process.exitCode = 1;
}

if (require.main === module) main();

module.exports = { checkQuotes, normQuote, applyOne };

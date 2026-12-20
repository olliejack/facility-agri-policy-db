#!/usr/bin/env node
/* =============================================================
   extract-policy.js — DeepSeek 结构化抽取（V5.0 Sprint 3）

   读取 data/drafts/ 中已抓取的草稿，调用 DeepSeek API 做字段抽取：
     - 只从已抓取原文（页面正文 + 附件正文）抽取，找不到留空并写 warnings
     - verificationStatus 强制为 pending，绝不输出 verified
     - status / validity 只是 AI 建议值，须人工核定
     - 每个关键字段保留原文证据（quote / location / source）
     - 严格 JSON；解析失败 / 缺字段 / 证据为空 → 标记失败，不进入可发布队列

   API Key：
     - 只从环境变量 DEEPSEEK_API_KEY 读取；本地也可写在仓库根目录 .env（已被 .gitignore 排除）
     - 可选 DEEPSEEK_BASE_URL（默认 https://api.deepseek.com，测试时可指向本地 mock）
     - 可选 DEEPSEEK_MODEL（默认 deepseek-chat）
     - 不打印、不写入任何日志或草稿文件

   无 Key 时：不报错退出，草稿标记 ai.status = skipped_no_key，候选保留等待人工处理。

   用法：node tools/extract-policy.js [--id <候选ID>] [--all] [--force] [--limit N] [--drafts-dir <dir>]
   ============================================================= */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DEFAULT_DRAFTS = path.join(ROOT, 'data', 'drafts');
const DEFAULT_BASE = 'https://api.deepseek.com';
const DEFAULT_MODEL = 'deepseek-chat';

function nowStr(d) {
  d = d || new Date();
  const p = function (n) { return String(n).padStart(2, '0'); };
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
}

/** 读取本地 .env（KEY=VALUE），不覆盖已存在的环境变量；不打印内容 */
function loadDotEnv() {
  const p = path.join(ROOT, '.env');
  if (!fs.existsSync(p)) return;
  const lines = fs.readFileSync(p, 'utf8').split(/\r?\n/);
  lines.forEach(function (line) {
    const s = line.trim();
    if (!s || s[0] === '#') return;
    const i = s.indexOf('=');
    if (i < 0) return;
    const k = s.slice(0, i).trim();
    let v = s.slice(i + 1).trim();
    if ((v[0] === '"' && v[v.length - 1] === '"') || (v[0] === "'" && v[v.length - 1] === "'")) v = v.slice(1, -1);
    if (k && process.env[k] === undefined) process.env[k] = v;
  });
}

function parseArgs(argv) {
  const out = { ids: [], all: false, force: false, limit: 20, draftsDir: DEFAULT_DRAFTS };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--id' && argv[i + 1]) out.ids.push(argv[++i]);
    else if (a === '--all') out.all = true;
    else if (a === '--force') out.force = true;
    else if (a === '--limit' && argv[i + 1]) out.limit = Number(argv[++i]) || 20;
    else if (a === '--drafts-dir' && argv[i + 1]) out.draftsDir = path.resolve(argv[++i]);
  }
  return out;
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

function loadDraft(p) { return JSON.parse(fs.readFileSync(p, 'utf8')); }
function saveDraft(p, d) { fs.writeFileSync(p, JSON.stringify(d, null, 2) + '\n', 'utf8'); }

const SYSTEM_PROMPT = [
  '你是设施农业用地政策数据库的数据抽取助手。你的唯一任务是从用户提供的政策页面原文和附件原文中，逐字抽取结构化字段，供人工审核。',
  '',
  '硬性规则：',
  '1. 只能使用给定原文中出现的信息，严禁根据常识、记忆或推测补全任何字段。找不到依据的字段填 ""（字符串）或 null，并在 warnings 中说明原因。',
  '2. verificationStatus 必须固定输出 "pending"，绝对不允许输出 "verified"、"partial" 或 "disputed"。',
  '3. status 只能是以下之一：正式文件、征求意见稿、政策答复、工作部署、转载解读；这是你的建议值，最终由人工确认。',
  '4. validity 只能是以下之一：effective（现行有效）、pending_effective（尚未生效/征求意见稿）、amended（已修订）、repealed（已废止）、expired（已失效）；这是建议值，最终由人工确认。若无法判断，填 "" 并写 warnings。',
  '5. level 只能是 national / province / local；sourceType 只能是 official_original / official_repost / media_interpretation / manual_transcript。',
  '6. 发布日期、实施日期、失效日期、文号必须逐字来自原文；原文没有就留空，不得猜测。',
  '7. keyPoints 给 3–6 条，每条 { "label": "条款标题（4–10字）", "content": "忠实摘录或转述原文条款" }；summary 为 80–150 字客观摘要，不写评价性语言。',
  '8. evidence 必须为每个关键字段给出证据数组，元素为 { "quote": "逐字摘自原文的句子", "location": "正文第N段 / 条款标题 / 附件《xxx》第N页", "source": "page 或附件文件名" }。quote 必须与原文逐字一致，不得改写。关键字段：title、agency、docNumber、publishDate、effectiveDate、expiryDate、status、validity、summary、keyPoints。',
  '9. 原文是政策解读、新闻动态或附件表格时，按原文实际内容抽取，不得把解读当成正式文件条文；若原文不是政策文件正文，在 warnings 中明确指出。',
  '10. 只输出一个严格合法的 JSON 对象，不要输出 Markdown、代码块或任何解释文字。',
  '',
  '输出 JSON 字段（全部必须出现）：',
  '{',
  '  "title": "", "agency": "", "docNumber": "", "publishDate": "", "effectiveDate": "", "expiryDate": "",',
  '  "level": "", "province": "", "city": "", "regionLabel": "", "policyType": "",',
  '  "status": "", "validity": "", "summary": "", "keyPoints": [{"label":"","content":""}],',
  '  "tags": [], "sourceUrl": "", "attachments": [{"name":"","url":""}],',
  '  "sourceType": "", "verificationStatus": "pending",',
  '  "evidence": { "title": [{"quote":"","location":"","source":""}], "agency": [], "docNumber": [], "publishDate": [], "effectiveDate": [], "expiryDate": [], "status": [], "validity": [], "summary": [], "keyPoints": [] },',
  '  "warnings": []',
  '}'
].join('\n');

function buildUserPrompt(draft) {
  const p = draft.page || {};
  const src = draft.source || {};
  const body = String(p.bodyText || '').slice(0, 18000);
  const atts = (draft.attachments || []).map(function (a) {
    return { name: a.name, url: a.url, ext: a.ext, textStatus: a.textStatus, note: a.note || '', textExcerpt: a.textExcerpt || '' };
  });
  const payload = {
    source: {
      pageUrl: src.pageUrl, finalUrl: src.finalUrl, sourceName: src.sourceName,
      provinceHint: src.province, levelHint: src.level, agencyHint: src.agency || ''
    },
    pageHints: {
      title: p.title, publishDate: p.publishDate, publishDateSource: p.publishDateSource,
      agencyHint: p.agencyHint, docNumber: p.docNumber, bodyChars: p.bodyChars, bodyMethod: p.bodyMethod
    },
    listing: { title: draft.listing && draft.listing.title, keywords: draft.listing && draft.listing.keywords },
    pageText: body,
    pageTextTruncated: String(p.bodyText || '').length > body.length,
    attachments: atts,
    instructions: '请严格按系统规则从以上原文抽取，输出 JSON 对象。sourceUrl 填页面最终 URL；attachments 填原文列出的附件（名称 + 绝对 URL）。'
  };
  return JSON.stringify(payload, null, 1);
}

function sanitizeError(msg, key) {
  let s = String(msg || '');
  if (key) s = s.split(key).join('***');
  s = s.replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, 'Bearer ***');
  return s.slice(0, 300);
}

async function callDeepSeek(messages, opts) {
  const base = (opts.baseUrl || DEFAULT_BASE).replace(/\/+$/, '');
  const url = base + '/chat/completions';
  const controller = new AbortController();
  const timer = setTimeout(function () { controller.abort(); }, opts.timeoutMs || 120000);
  const t0 = Date.now();
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + opts.apiKey },
      body: JSON.stringify({
        model: opts.model, messages: messages, temperature: 0, max_tokens: 4096,
        response_format: { type: 'json_object' }, stream: false
      }),
      signal: controller.signal
    });
    const textBody = await res.text();
    const durationMs = Date.now() - t0;
    if (!res.ok) {
      let detail = textBody.slice(0, 200);
      try { const j = JSON.parse(textBody); detail = (j.error && (j.error.message || j.error.type)) || detail; } catch (e) { /* raw */ }
      return { ok: false, httpStatus: res.status, error: sanitizeError(detail, opts.apiKey), durationMs: durationMs };
    }
    let json;
    try { json = JSON.parse(textBody); } catch (e) { return { ok: false, httpStatus: res.status, error: 'API 返回非 JSON', durationMs: durationMs }; }
    const content = json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.content;
    if (!content) return { ok: false, httpStatus: res.status, error: 'API 返回缺少 choices[0].message.content', durationMs: durationMs };
    return { ok: true, httpStatus: res.status, content: content, usage: json.usage || null, model: json.model || opts.model, durationMs: durationMs };
  } catch (e) {
    const aborted = e && e.name === 'AbortError';
    return { ok: false, httpStatus: 0, error: aborted ? '请求超时（' + Math.round((opts.timeoutMs || 120000) / 1000) + 's）' : sanitizeError(e && e.message, opts.apiKey), durationMs: Date.now() - t0 };
  } finally {
    clearTimeout(timer);
  }
}

const REQUIRED_KEYS = ['title', 'agency', 'docNumber', 'publishDate', 'effectiveDate', 'expiryDate', 'level', 'province', 'city', 'regionLabel', 'policyType', 'status', 'validity', 'summary', 'keyPoints', 'tags', 'sourceUrl', 'attachments', 'sourceType', 'verificationStatus', 'evidence', 'warnings'];
const ALLOWED = {
  level: ['national', 'province', 'local'],
  status: ['正式文件', '征求意见稿', '政策答复', '工作部署', '转载解读'],
  validity: ['effective', 'pending_effective', 'amended', 'repealed', 'expired', ''],
  sourceType: ['official_original', 'official_repost', 'media_interpretation', 'manual_transcript']
};

function parseModelJson(content) {
  let s = String(content || '').trim();
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  try { return { ok: true, value: JSON.parse(s) }; } catch (e) { /* try substring */ }
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a >= 0 && b > a) {
    try { return { ok: true, value: JSON.parse(s.slice(a, b + 1)) }; } catch (e2) { /* fall through */ }
  }
  return { ok: false, error: '模型输出不是合法 JSON' };
}

function normalizeResult(obj, draft) {
  const warnings = Array.isArray(obj.warnings) ? obj.warnings.map(String) : [];
  const missing = REQUIRED_KEYS.filter(function (k) { return !(k in obj); });
  if (missing.length) return { ok: false, error: '模型输出缺少字段：' + missing.join(', '), missing: missing };

  const r = {
    title: String(obj.title || '').trim(),
    agency: String(obj.agency || '').trim(),
    docNumber: String(obj.docNumber || '').trim(),
    publishDate: String(obj.publishDate || '').trim(),
    effectiveDate: String(obj.effectiveDate || '').trim(),
    expiryDate: String(obj.expiryDate || '').trim(),
    level: String(obj.level || '').trim(),
    province: String(obj.province || '').trim(),
    city: String(obj.city || '').trim(),
    regionLabel: String(obj.regionLabel || '').trim(),
    policyType: String(obj.policyType || '').trim(),
    status: String(obj.status || '').trim(),
    validity: String(obj.validity || '').trim(),
    summary: String(obj.summary || '').trim(),
    keyPoints: Array.isArray(obj.keyPoints) ? obj.keyPoints.filter(function (x) { return x && typeof x === 'object'; }).map(function (x) { return { label: String(x.label || '').trim(), content: String(x.content || '').trim() }; }) : [],
    tags: Array.isArray(obj.tags) ? obj.tags.map(String).filter(Boolean) : [],
    sourceUrl: String(obj.sourceUrl || '').trim(),
    attachments: Array.isArray(obj.attachments) ? obj.attachments.filter(function (x) { return x && typeof x === 'object'; }).map(function (x) { return { name: String(x.name || '').trim(), url: String(x.url || '').trim() }; }) : [],
    sourceType: String(obj.sourceType || '').trim(),
    verificationStatus: 'pending',
    evidence: (obj.evidence && typeof obj.evidence === 'object' && !Array.isArray(obj.evidence)) ? obj.evidence : {},
    warnings: warnings
  };

  // 强制规则
  if (String(obj.verificationStatus || '') !== 'pending') {
    r.warnings.push('模型输出的 verificationStatus 为 "' + String(obj.verificationStatus || '') + '"，已强制改为 pending（禁止 AI 输出 verified）');
  }
  r.verificationStatus = 'pending';

  // 枚举校验：非法值清空并记 warning（不替模型改写为某个值）
  Object.keys(ALLOWED).forEach(function (k) {
    if (r[k] && ALLOWED[k].indexOf(r[k]) === -1) {
      r.warnings.push(k + ' 的取值 "' + r[k] + '" 不在允许范围，已清空，需人工核定');
      r[k] = '';
    }
  });
  if (!r.sourceUrl) r.sourceUrl = (draft.source && (draft.source.finalUrl || draft.source.pageUrl)) || '';
  if (r.sourceType === 'manual_transcript' || r.sourceType === 'demo') r.sourceType = r.sourceType === 'demo' ? '' : r.sourceType;
  if (r.sourceType === '') r.warnings.push('sourceType 为空或非法，需人工核定');
  if (r.status === '征求意见稿' && r.validity && r.validity !== 'pending_effective') {
    r.warnings.push('status=征求意见稿 但 validity=' + r.validity + ' 冲突，已按规则改为 pending_effective（待人工确认）');
    r.validity = 'pending_effective';
  }

  // 关键字段空值 → warnings
  const keyFields = ['title', 'agency', 'docNumber', 'publishDate', 'status', 'validity'];
  keyFields.forEach(function (k) {
    if (!r[k]) r.warnings.push('关键字段 ' + k + ' 为空，需人工核对原文补充');
    const ev = r.evidence[k];
    if (!Array.isArray(ev) || !ev.length) r.warnings.push('关键字段 ' + k + ' 缺少原文证据，需人工核对');
  });
  // 证据结构规范化
  const evNorm = {};
  Object.keys(r.evidence).forEach(function (k) {
    const arr = Array.isArray(r.evidence[k]) ? r.evidence[k] : [];
    evNorm[k] = arr.filter(function (e) { return e && typeof e === 'object'; }).map(function (e) {
      return { quote: String(e.quote || '').trim(), location: String(e.location || '').trim(), source: String(e.source || '').trim() };
    });
  });
  r.evidence = evNorm;

  if (!r.keyPoints.length) r.warnings.push('keyPoints 为空，需人工补充');
  return { ok: true, result: r };
}

function aiStatusFromHttp(httpStatus) {
  if (httpStatus === 401 || httpStatus === 403) return 'failed_auth';
  if (httpStatus === 402) return 'failed_quota';
  if (httpStatus === 429) return 'failed_rate_limit';
  if (httpStatus >= 500) return 'failed_server';
  return 'failed_request';
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  loadDotEnv();
  const apiKey = process.env.DEEPSEEK_API_KEY || '';
  const baseUrl = process.env.DEEPSEEK_BASE_URL || DEFAULT_BASE;
  const model = process.env.DEEPSEEK_MODEL || DEFAULT_MODEL;
  const host = (function () { try { return new URL(baseUrl).host; } catch (e) { return baseUrl; } })();

  const files = listDraftFiles(args.draftsDir);
  let drafts = files.map(function (f) { return { file: f, data: loadDraft(f) }; });
  if (args.ids.length) drafts = drafts.filter(function (x) { return args.ids.indexOf(x.data.candidateId) !== -1; });
  if (!args.all && !args.ids.length) {
    drafts = drafts.filter(function (x) {
      const ai = x.data.ai;
      return !ai || (ai.status !== 'ok' && ai.status !== 'skipped_body_too_short');
    });
  }
  drafts = drafts.slice(0, args.limit);

  if (!drafts.length) {
    console.log('没有需要 AI 抽取的草稿（可用 --all 重跑，或 --id 指定）');
    return;
  }

  console.log('DeepSeek 抽取：待处理草稿 ' + drafts.length + ' 份；模型 ' + model + '；接口 ' + host);
  if (!apiKey) {
    const at = nowStr();
    drafts.forEach(function (x) {
      const d = x.data;
      d.ai = {
        provider: 'deepseek', model: model, status: 'skipped_no_key',
        message: '未配置 DEEPSEEK_API_KEY：候选与草稿已保留，等待人工处理或配置 Key 后重新运行',
        attemptedAt: at, result: null, warnings: []
      };
      d.history = (d.history || []).concat([{ at: at, event: 'ai_skipped_no_key' }]);
      saveDraft(x.file, d);
    });
    console.log('未检测到 DEEPSEEK_API_KEY（环境变量或本地 .env），' + drafts.length + ' 份草稿已标记 skipped_no_key，候选保留。');
    console.log('配置方法：设置环境变量 DEEPSEEK_API_KEY，或在仓库根目录 .env 写入 DEEPSEEK_API_KEY=...（.env 已被 .gitignore 排除）');
    return;
  }

  let okN = 0, failN = 0;
  for (let i = 0; i < drafts.length; i++) {
    const x = drafts[i];
    const d = x.data;
    const at = nowStr();
    const bodyChars = (d.page && d.page.bodyChars) || 0;
    const attTextChars = (d.attachments || []).reduce(function (s, a) { return s + (a.textChars || 0); }, 0);
    if (bodyChars + attTextChars < 100) {
      d.ai = {
        provider: 'deepseek', model: model, status: 'skipped_body_too_short',
        message: '页面正文与附件可解析文本合计不足 100 字，无法抽取，需人工核验原文',
        attemptedAt: at, result: null, warnings: []
      };
      d.history = (d.history || []).concat([{ at: at, event: 'ai_skipped_body_too_short' }]);
      saveDraft(x.file, d);
      console.log('SKIP ' + d.candidateId + ' 正文过短（' + (bodyChars + attTextChars) + ' 字）');
      continue;
    }
    const messages = [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: buildUserPrompt(d) }
    ];
    const resp = await callDeepSeek(messages, { apiKey: apiKey, baseUrl: baseUrl, model: model, timeoutMs: 120000 });
    if (!resp.ok) {
      failN++;
      d.ai = {
        provider: 'deepseek', model: model, status: aiStatusFromHttp(resp.httpStatus),
        httpStatus: resp.httpStatus, error: resp.error, attemptedAt: at, durationMs: resp.durationMs, result: null, warnings: []
      };
      d.history = (d.history || []).concat([{ at: at, event: 'ai_failed', error: resp.error }]);
      saveDraft(x.file, d);
      console.log('FAIL ' + d.candidateId + ' [' + d.ai.status + '] ' + resp.error);
      continue;
    }
    const parsed = parseModelJson(resp.content);
    if (!parsed.ok) {
      failN++;
      d.ai = {
        provider: 'deepseek', model: resp.model || model, status: 'failed_json',
        error: parsed.error, rawExcerpt: String(resp.content || '').slice(0, 800), attemptedAt: at, durationMs: resp.durationMs, result: null, warnings: []
      };
      d.history = (d.history || []).concat([{ at: at, event: 'ai_failed_json' }]);
      saveDraft(x.file, d);
      console.log('FAIL ' + d.candidateId + ' [failed_json] ' + parsed.error);
      continue;
    }
    const norm = normalizeResult(parsed.value, d);
    if (!norm.ok) {
      failN++;
      d.ai = {
        provider: 'deepseek', model: resp.model || model, status: 'failed_schema',
        error: norm.error, rawExcerpt: String(resp.content || '').slice(0, 800), attemptedAt: at, durationMs: resp.durationMs, result: null, warnings: []
      };
      d.history = (d.history || []).concat([{ at: at, event: 'ai_failed_schema' }]);
      saveDraft(x.file, d);
      console.log('FAIL ' + d.candidateId + ' [failed_schema] ' + norm.error);
      continue;
    }
    okN++;
    d.ai = {
      provider: 'deepseek', model: resp.model || model, status: 'ok', attemptedAt: at, durationMs: resp.durationMs,
      usage: resp.usage || null,
      result: norm.result,
      warnings: norm.result.warnings.slice(),
      meta: {
        legalEffectNote: 'status / validity 为 AI 建议值，须人工核定；verificationStatus 强制为 pending，AI 不得设置为 verified',
        promptChars: messages[1].content.length
      }
    };
    d.status = 'ai_extracted';
    d.history = (d.history || []).concat([{ at: at, event: 'ai_extracted', model: resp.model || model }]);
    saveDraft(x.file, d);
    console.log('OK   ' + d.candidateId + ' 字段抽取完成，warnings ' + norm.result.warnings.length + ' 条' + (d.dedupe && d.dedupe.suspectedUpdate ? ' [疑似更新]' : ''));
  }
  console.log('\nAI 抽取完成：成功 ' + okN + ' / 失败 ' + failN + '；结果已写入草稿 ai 字段（不修改正式库）');
}

if (require.main === module) {
  main().catch(function (err) {
    console.error('AI 抽取流程失败：' + (err && err.message ? err.message : err));
    process.exitCode = 1;
  });
}

module.exports = { parseModelJson, normalizeResult, SYSTEM_PROMPT, buildUserPrompt };

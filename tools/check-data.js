#!/usr/bin/env node
/* =============================================================
   tools/check-data.js — 政策数据检查脚本（独立运行，无第三方依赖）

   用法：
     node tools/check-data.js                     检查 data/policies.json
     node tools/check-data.js --file 某文件.json   检查指定文件（跳过兜底文件同步检查）
     node tools/check-data.js --strict            警告也视为失败（退出码 1）

   退出码：0 通过；1 存在错误（或 --strict 下存在警告）

   检查项：
     1. 重复政策ID
     2. 缺少政策名称 / 文号 / 发布日期等必填项
     3. 官方原文链接为空或格式非法
     4. 缺少来源核验状态，或核验状态与来源类型矛盾
     5. 关联政策ID是否存在、是否自引用或重复
     6. 演示数据是否正确标记（isDemo / sourceType / verificationStatus / 链接域名）
     7. 枚举取值、日期格式、有效性—失效日期—修订记录的逻辑一致性
     8. data/policies.js 与 data/policies.json 是否同步
   ============================================================= */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');

/* ---------- 命令行参数 ---------- */
const argv = process.argv.slice(2);
const STRICT = argv.includes('--strict');
const fileIdx = argv.indexOf('--file');
const FILE_ARG = fileIdx !== -1 ? argv[fileIdx + 1] : null;

if (fileIdx !== -1 && !FILE_ARG) {
  console.error('用法错误：--file 后需要跟文件路径');
  process.exit(1);
}

const jsonPath = FILE_ARG ? path.resolve(process.cwd(), FILE_ARG) : path.join(ROOT, 'data', 'policies.json');
const displayPath = FILE_ARG ? FILE_ARG : 'data/policies.json';

/* ---------- 枚举定义（与 docs/字段说明.md 保持一致） ---------- */
const ENUM = {
  level: ['national', 'province', 'local'],
  status: ['正式文件', '征求意见稿', '政策答复', '工作部署', '转载解读'],
  validity: ['effective', 'pending_effective', 'amended', 'repealed', 'expired'],
  verificationStatus: ['pending', 'partial', 'verified', 'disputed'],
  sourceType: ['official_original', 'official_repost', 'media_interpretation', 'manual_transcript', 'demo']
};
const VALIDITY_CN = {
  effective: '现行有效',
  pending_effective: '尚未生效',
  amended: '已修订',
  repealed: '已废止',
  expired: '已失效'
};
const VERIFY_CN = {
  pending: '待核实',
  partial: '部分核实',
  verified: '已核实',
  disputed: '存疑'
};
const SOURCE_CN = {
  official_original: '官方原文',
  official_repost: '官方转载',
  media_interpretation: '媒体或机构解读',
  manual_transcript: '人工转录',
  demo: '演示占位'
};

/* ---------- 专题标签字典（可选字段 standardTopics 校验用） ---------- */
let TOPIC_CODES = null;
try {
  const topicPath = path.join(ROOT, 'data', 'topics.json');
  if (fs.existsSync(topicPath)) {
    const td = JSON.parse(fs.readFileSync(topicPath, 'utf8'));
    TOPIC_CODES = new Set();
    (td.groups || []).forEach(function (g) { (g.items || []).forEach(function (it) { if (it && it.code) TOPIC_CODES.add(it.code); }); });
  }
} catch (e) { TOPIC_CODES = null; }

/* ---------- 工具函数 ---------- */
function pad2(n) { return (n < 10 ? '0' : '') + n; }
function todayStr() {
  const d = new Date();
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}
const TODAY = todayStr();

function isNonEmptyString(v) { return typeof v === 'string' && v.trim() !== ''; }
function isPlainObject(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }

/** 严格日期校验：格式 YYYY-MM-DD 且为真实存在的日期 */
function isValidDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const parts = s.split('-').map(Number);
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return dt.getUTCFullYear() === parts[0] && dt.getUTCMonth() === parts[1] - 1 && dt.getUTCDate() === parts[2];
}

/* ---------- 问题收集 ---------- */
const issues = [];
function err(code, id, msg) { issues.push({ level: 'error', code: code, id: id || '-', msg: msg }); }
function warn(code, id, msg) { issues.push({ level: 'warn', code: code, id: id || '-', msg: msg }); }

/* ---------- 字段定义 ---------- */
// 必填且不能为空
const REQUIRED_TEXT = [
  ['id', '政策ID'],
  ['title', '政策名称'],
  ['agency', '发文机关'],
  ['docNumber', '文件文号'],
  ['publishDate', '发布日期'],
  ['level', '政策层级'],
  ['province', '省级地区'],
  ['regionLabel', '地区展示名'],
  ['policyType', '政策类型'],
  ['status', '文件状态'],
  ['validity', '政策有效性'],
  ['summary', '政策摘要'],
  ['sourceUrl', '官方原文链接'],
  ['sourceType', '来源类型'],
  ['verificationStatus', '来源核验状态'],
  ['collectedDate', '收录日期']
];
// 必填但允许为空字符串
const OPTIONAL_TEXT = [
  ['effectiveDate', '实施日期'],
  ['expiryDate', '失效日期'],
  ['city', '市县']
];
// 必填且必须是数组
const REQUIRED_ARRAYS = [
  ['keyPoints', '关键条款'],
  ['attachments', '附件'],
  ['tags', '标签'],
  ['relatedPolicyIds', '关联政策ID'],
  ['revisionHistory', '历史修订记录']
];

const PLACEHOLDER_RE = /【填写|__[A-Z][A-Z_]*__/;

/* ---------- 读取数据 ---------- */
function main() {
  if (!fs.existsSync(jsonPath)) {
    console.error('✗ 找不到数据文件：' + jsonPath);
    process.exit(1);
  }

  let data;
  try {
    data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  } catch (e) {
    console.error('✗ [E_JSON] 数据文件不是合法 JSON：' + e.message);
    process.exit(1);
  }

  if (!isPlainObject(data)) {
    console.error('✗ [E_JSON] 顶层应为对象，包含 meta 与 policies 两个字段');
    process.exit(1);
  }

  const list = Array.isArray(data.policies) ? data.policies : [];
  if (!Array.isArray(data.policies)) err('E_JSON', '-', 'policies 字段缺失或不是数组');

  /* ---------- meta 检查 ---------- */
  const meta = isPlainObject(data.meta) ? data.meta : null;
  if (!meta) {
    err('E_META', '-', '缺少 meta 对象');
  } else {
    if (meta.recordCount !== list.length) {
      err('E_META', '-', 'meta.recordCount 为 ' + meta.recordCount + '，与实际记录数 ' + list.length + ' 不一致');
    }
    if (typeof meta.isDemo !== 'boolean') warn('W_META', '-', 'meta.isDemo 建议显式填写 true 或 false');
    if (!isNonEmptyString(meta.version)) warn('W_META', '-', 'meta.version 为空');
    if (!isNonEmptyString(meta.updatedAt)) warn('W_META', '-', 'meta.updatedAt 为空');
    if (meta.isDemo === true) {
      list.forEach(function (p) {
        if (p && p.isDemo !== true) {
          err('E_DEMO', p.id || '-', 'meta.isDemo 为 true（演示数据集），但该记录未标记 isDemo=true');
        }
      });
    }
  }

  /* ---------- 第一遍：收集 ID，做单条记录检查 ---------- */
  const idIndex = new Map();   // id -> 第几条（从 1 开始）
  const docMap = new Map();    // docNumber -> [{id, status}]

  list.forEach(function (p, i) {
    const seq = i + 1;
    if (!isPlainObject(p)) {
      err('E_TYPE', '第' + seq + '条', '记录应为对象');
      return;
    }
    const id = isNonEmptyString(p.id) ? p.id : '第' + seq + '条';

    /* 1. 重复政策ID */
    if (isNonEmptyString(p.id)) {
      if (idIndex.has(p.id)) {
        err('E_DUP_ID', p.id, '政策ID重复：第 ' + idIndex.get(p.id) + ' 条与第 ' + seq + ' 条使用了同一个 id');
      } else {
        idIndex.set(p.id, seq);
      }
      if (p.isDemo !== true && !/^[a-z]{2,}(-[a-z]{2,})*-\d{4}-\d{1,3}$/.test(p.id)) {
        warn('W_ID_PATTERN', id, '非演示数据建议使用「层级-地区-年份-序号」格式，如 cn-2024-01 / zj-2024-01 / zj-hz-2025-01');
      }
    }

    /* 2. 必填文本字段（名称、文号、发布日期、原文链接等） */
    REQUIRED_TEXT.forEach(function (item) {
      const key = item[0], label = item[1];
      if (p[key] === undefined || p[key] === null) {
        err('E_REQ', id, '缺少必填字段 ' + key + '（' + label + '）');
      } else if (typeof p[key] !== 'string') {
        err('E_TYPE', id, '字段 ' + key + '（' + label + '）应为字符串');
      } else if (p[key].trim() === '') {
        err('E_REQ', id, label + '（' + key + '）为空');
      }
    });

    OPTIONAL_TEXT.forEach(function (item) {
      const key = item[0], label = item[1];
      if (p[key] === undefined || p[key] === null) {
        err('E_REQ', id, '缺少字段 ' + key + '（' + label + '），无内容时请填空字符串');
      } else if (typeof p[key] !== 'string') {
        err('E_TYPE', id, '字段 ' + key + '（' + label + '）应为字符串，无内容时请填空字符串');
      }
    });

    REQUIRED_ARRAYS.forEach(function (item) {
      const key = item[0], label = item[1];
      if (!Array.isArray(p[key])) {
        err('E_TYPE', id, '字段 ' + key + '（' + label + '）应为数组，无内容时请填空数组 []');
      }
    });

    if (typeof p.isDemo !== 'boolean') {
      err('E_TYPE', id, 'isDemo 应为 true 或 false，不能省略');
    }

    /* 3. 官方原文链接：非空 + http(s) 格式 */
    if (isNonEmptyString(p.sourceUrl) && !/^https?:\/\/\S+$/i.test(p.sourceUrl)) {
      err('E_URL', id, '官方原文链接（sourceUrl）应以 http:// 或 https:// 开头：' + p.sourceUrl);
    }
    if (Array.isArray(p.attachments)) {
      p.attachments.forEach(function (a, ai) {
        if (!isPlainObject(a)) { err('E_TYPE', id, 'attachments[' + ai + '] 应为对象'); return; }
        if (!isNonEmptyString(a.name)) err('E_REQ', id, 'attachments[' + ai + '].name（附件名称）为空');
        if (!isNonEmptyString(a.url)) err('E_REQ', id, 'attachments[' + ai + '].url（附件地址）为空');
        else if (!/^https?:\/\/\S+$/i.test(a.url)) err('E_URL', id, 'attachments[' + ai + '].url 应以 http:// 或 https:// 开头');
      });
    }

    /* 4. 枚举取值 */
    checkEnum(p, id, 'level', ENUM.level, '政策层级');
    checkEnum(p, id, 'status', ENUM.status, '文件状态');
    checkEnum(p, id, 'validity', ENUM.validity, '政策有效性');
    checkEnum(p, id, 'verificationStatus', ENUM.verificationStatus, '来源核验状态');
    checkEnum(p, id, 'sourceType', ENUM.sourceType, '来源类型');

    /* 5. 日期格式 */
    [['publishDate', '发布日期'], ['effectiveDate', '实施日期'], ['expiryDate', '失效日期'], ['collectedDate', '收录日期']].forEach(function (item) {
      const key = item[0], label = item[1];
      if (isNonEmptyString(p[key]) && !isValidDate(p[key])) {
        err('E_DATE', id, label + '（' + key + '）不是有效日期，应为 YYYY-MM-DD：' + p[key]);
      }
    });

    /* 6. 关键条款结构 */
    if (Array.isArray(p.keyPoints)) {
      if (p.keyPoints.length === 0) {
        err('E_KEYPOINTS', id, '关键条款（keyPoints）为空，至少填写 1 条');
      }
      p.keyPoints.forEach(function (k, ki) {
        if (!isPlainObject(k)) { err('E_TYPE', id, 'keyPoints[' + ki + '] 应为对象'); return; }
        if (!isNonEmptyString(k.label)) err('E_KEYPOINTS', id, 'keyPoints[' + ki + '].label（条款标题）为空');
        if (!isNonEmptyString(k.content)) err('E_KEYPOINTS', id, 'keyPoints[' + ki + '].content（条款内容）为空');
      });
    }

    /* 7. 关联政策ID：存在性、自引用、重复 */
    if (Array.isArray(p.relatedPolicyIds)) {
      const seen = new Set();
      p.relatedPolicyIds.forEach(function (rid, ri) {
        if (!isNonEmptyString(rid)) {
          err('E_TYPE', id, 'relatedPolicyIds[' + ri + '] 应为非空字符串');
          return;
        }
        if (rid === p.id) err('E_LINK_SELF', id, '关联政策ID不能指向自身（' + rid + '）');
        if (seen.has(rid)) err('E_LINK_DUP', id, '关联政策ID重复：' + rid);
        seen.add(rid);
      });
    }

    /* 8. 历史修订记录结构 */
    if (Array.isArray(p.revisionHistory)) {
      p.revisionHistory.forEach(function (r, ri) {
        const tag = 'revisionHistory[' + ri + ']';
        if (!isPlainObject(r)) { err('E_TYPE', id, tag + ' 应为对象'); return; }
        if (!isValidDate(r.date)) err('E_DATE', id, tag + '.date 不是有效日期，应为 YYYY-MM-DD');
        if (!isNonEmptyString(r.summary)) err('E_REQ', id, tag + '.summary（修订说明）为空');
        if (!isNonEmptyString(r.docNumber)) err('E_REQ', id, tag + '.docNumber（依据文号）为空');
        if (r.relatedId !== null && r.relatedId !== undefined && !isNonEmptyString(r.relatedId)) {
          err('E_TYPE', id, tag + '.relatedId 应为字符串或 null');
        }
      });
    }

    /* 9. 演示数据标记 */
    if (p.isDemo === true) {
      if (p.sourceType !== undefined && p.sourceType !== 'demo') {
        err('E_DEMO', id, '演示数据的来源类型（sourceType）必须为 demo，当前为「' + p.sourceType + '」');
      }
      if (p.verificationStatus !== undefined && p.verificationStatus !== 'pending') {
        err('E_DEMO', id, '演示数据的来源核验状态必须为 pending（待核实），不得标记为已核实');
      }
      if (isNonEmptyString(p.docNumber) && !/^演示/.test(p.docNumber)) {
        warn('W_DEMO_DOC', id, '演示数据的文号建议以「演示」开头，避免与真实文号混淆');
      }
      const urls = [p.sourceUrl].concat(Array.isArray(p.attachments) ? p.attachments.map(function (a) { return a && a.url; }) : []);
      const govUrls = urls.filter(function (u) { return typeof u === 'string' && /\.gov\.cn(\/|$|\?)/i.test(u); });
      if (govUrls.length) {
        err('E_DEMO', id, '演示数据不得使用政府域名链接（.gov.cn），避免被误认为真实来源');
      }
    } else if (p.isDemo === false) {
      if (p.sourceType === 'demo') err('E_DEMO', id, '非演示数据的来源类型（sourceType）不得为 demo');
      if (isNonEmptyString(p.docNumber) && /^演示/.test(p.docNumber)) {
        err('E_DEMO', id, '非演示数据的文号不应以「演示」开头，请填写真实文号或标记 isDemo=true');
      }
    }

    /* 10. 核验状态与来源类型的一致性 */
    if (p.verificationStatus === 'verified' && !['official_original', 'official_repost'].includes(p.sourceType)) {
      err('E_VERIFY', id, '来源核验状态为「已核实」时，来源类型必须为官方原文或官方转载');
    }

    /* 11. 有效性 / 失效日期 / 修订记录 的逻辑一致性
       规则（V1.2 修订）：
       - amended / repealed / expired：expiryDate 必填，且不得晚于今天（尚未失效就不该标失效）
       - pending_effective：expiryDate 必须为空
       - effective：expiryDate 可空；填写时表示「有效期至」，必须晚于今天；已到期应改为 expired */
    const needsExpiry = ['amended', 'repealed', 'expired'];
    if (needsExpiry.includes(p.validity)) {
      if (!isNonEmptyString(p.expiryDate)) {
        err('E_VALIDITY', id, '政策有效性为「' + VALIDITY_CN[p.validity] + '」时必须填写失效日期（expiryDate）');
      } else if (isValidDate(p.expiryDate) && p.expiryDate > TODAY) {
        err('E_VALIDITY', id, '失效日期（' + p.expiryDate + '）晚于今天（' + TODAY + '），文件尚未失效，政策有效性应保持 effective（现行有效），到期后再改为「' + VALIDITY_CN[p.validity] + '」');
      }
      if (p.validity === 'amended' && Array.isArray(p.revisionHistory) && p.revisionHistory.length === 0) {
        err('E_VALIDITY', id, '政策有效性为「已修订」时必须在 revisionHistory 中记录修订信息');
      }
    } else if (p.validity === 'pending_effective') {
      if (isNonEmptyString(p.expiryDate)) {
        err('E_VALIDITY', id, '政策有效性为「尚未生效」时，失效日期（expiryDate）必须为空');
      }
    } else if (p.validity === 'effective') {
      if (isNonEmptyString(p.expiryDate) && isValidDate(p.expiryDate) && p.expiryDate <= TODAY) {
        err('E_VALIDITY', id, '失效日期（' + p.expiryDate + '）已到或已过，请将政策有效性改为 expired（已失效）');
      }
    }
    if (p.status === '征求意见稿' && p.validity !== 'pending_effective') {
      err('E_VALIDITY', id, '文件状态为「征求意见稿」时，政策有效性必须为 pending_effective（尚未生效）');
    }
    if (Array.isArray(p.revisionHistory) && p.revisionHistory.length > 0 && p.validity === 'effective') {
      warn('W_REVISION', id, '存在修订记录但政策有效性仍为「现行有效」，请确认收录的是否为修订后的现行文本');
    }

    /* 12. 日期先后顺序 */
    if (isValidDate(p.publishDate) && isValidDate(p.effectiveDate) && p.effectiveDate < p.publishDate) {
      warn('W_DATE_ORDER', id, '实施日期（' + p.effectiveDate + '）早于发布日期（' + p.publishDate + '），请确认是否录入错误');
    }
    if (isValidDate(p.effectiveDate) && isValidDate(p.expiryDate) && p.expiryDate < p.effectiveDate) {
      err('E_DATE_ORDER', id, '失效日期（' + p.expiryDate + '）早于实施日期（' + p.effectiveDate + '）');
    } else if (isValidDate(p.publishDate) && isValidDate(p.expiryDate) && p.expiryDate < p.publishDate) {
      err('E_DATE_ORDER', id, '失效日期（' + p.expiryDate + '）早于发布日期（' + p.publishDate + '）');
    }

    /* 13. 日期与今天的关系 */
    if (isValidDate(p.publishDate) && p.publishDate > TODAY) {
      warn('W_FUTURE', id, '发布日期（' + p.publishDate + '）晚于今天（' + TODAY + '）');
    }
    if (isValidDate(p.collectedDate) && p.collectedDate > TODAY) {
      warn('W_FUTURE', id, '收录日期（' + p.collectedDate + '）晚于今天（' + TODAY + '）');
    }
    if (p.validity === 'effective' && isValidDate(p.effectiveDate) && p.effectiveDate > TODAY) {
      warn('W_PENDING', id, '实施日期（' + p.effectiveDate + '）尚未到达，政策有效性应改为 pending_effective（尚未生效）');
    }
    if (p.validity === 'pending_effective' && ['正式文件', '政策答复'].includes(p.status) && !isNonEmptyString(p.effectiveDate)) {
      warn('W_PENDING', id, '政策有效性为「尚未生效」，但文件状态为「' + p.status + '」且未填写实施日期，请确认有效性');
    }

    /* 14. 模板占位符残留 */
    const hit = findPlaceholder(p, '');
    if (hit) err('E_PLACEHOLDER', id, '字段 ' + hit + ' 仍含模板占位符，请替换为实际内容');

    /* 14b. 专题标签 standardTopics（可选字段）：必须来自统一字典且带条款证据 */
    if (p.standardTopics !== undefined) {
      if (!Array.isArray(p.standardTopics)) {
        err('E_TOPIC', id, 'standardTopics 应为数组（可为空数组）');
      } else {
        const seenCodes = new Set();
        p.standardTopics.forEach(function (t, ti) {
          const tag = 'standardTopics[' + ti + ']';
          if (!isPlainObject(t)) { err('E_TOPIC', id, tag + ' 应为 {code, ref, evidence} 对象'); return; }
          if (!isNonEmptyString(t.code)) { err('E_TOPIC', id, tag + '.code 不能为空'); return; }
          if (TOPIC_CODES && !TOPIC_CODES.has(t.code)) err('E_TOPIC', id, tag + '.code「' + t.code + '」不在 data/topics.json 字典中');
          if (seenCodes.has(t.code)) err('E_TOPIC', id, tag + '.code「' + t.code + '」重复');
          seenCodes.add(t.code);
          if (!isNonEmptyString(t.ref)) err('E_TOPIC', id, tag + '.ref 必须注明证据出处（关键条款标题或「政策摘要」）');
          if (!isNonEmptyString(t.evidence)) err('E_TOPIC', id, tag + '.evidence 不能为空（标签必须保留原文证据）');
        });
      }
    }

    /* 15. 文号收集（供重复文号检查） */
    if (isNonEmptyString(p.docNumber)) {
      if (!docMap.has(p.docNumber)) docMap.set(p.docNumber, []);
      docMap.get(p.docNumber).push({ id: id, status: p.status });
    }
  });

  /* ---------- 第二遍：关联政策ID 是否存在 ---------- */
  list.forEach(function (p) {
    if (!isPlainObject(p) || !Array.isArray(p.relatedPolicyIds)) return;
    const id = isNonEmptyString(p.id) ? p.id : '-';
    p.relatedPolicyIds.forEach(function (rid) {
      if (isNonEmptyString(rid) && rid !== p.id && !idIndex.has(rid)) {
        err('E_LINK', id, '关联政策ID「' + rid + '」在数据集中不存在');
      }
    });
    if (Array.isArray(p.revisionHistory)) {
      p.revisionHistory.forEach(function (r, ri) {
        if (r && isNonEmptyString(r.relatedId) && !idIndex.has(r.relatedId)) {
          err('E_LINK', id, 'revisionHistory[' + ri + '].relatedId「' + r.relatedId + '」在数据集中不存在');
        }
      });
    }
  });

  /* ---------- 第三遍：重复文号（转载解读沿用原文文号属正常，不告警） ---------- */
  docMap.forEach(function (arr, docNumber) {
    const primary = arr.filter(function (x) { return x.status !== '转载解读'; });
    if (primary.length > 1) {
      warn('W_DUP_DOC', '-', '文号重复：' + docNumber + ' → ' + primary.map(function (x) { return x.id; }).join('、'));
    }
  });

  /* ---------- 第四遍：兜底数据文件同步检查 ---------- */
  if (!FILE_ARG) {
    const jsPath = path.join(ROOT, 'data', 'policies.js');
    if (!fs.existsSync(jsPath)) {
      err('E_SYNC', '-', '缺少 data/policies.js，请运行 node tools/build-data.js');
    } else {
      try {
        const code = fs.readFileSync(jsPath, 'utf8');
        const sandbox = {};
        new Function('window', code)(sandbox);
        if (!sandbox.POLICIES) {
          err('E_SYNC', '-', 'data/policies.js 未导出 window.POLICIES');
        } else if (JSON.stringify(sandbox.POLICIES) !== JSON.stringify(data)) {
          err('E_SYNC', '-', 'data/policies.js 与 data/policies.json 不一致，请运行 node tools/build-data.js');
        }
      } catch (e) {
        err('E_SYNC', '-', 'data/policies.js 解析失败：' + e.message);
      }
    }
  }

  report(list, data);
}

function checkEnum(p, id, key, allowed, label) {
  if (!isNonEmptyString(p[key])) return; // 缺失或空值已由必填检查报告
  if (!allowed.includes(p[key])) {
    err('E_ENUM', id, label + '（' + key + '）取值「' + p[key] + '」不合法，允许值：' + allowed.join(' / '));
  }
}

/** 递归查找模板占位符，返回命中的字段路径 */
function findPlaceholder(value, pathStr) {
  if (typeof value === 'string') {
    return PLACEHOLDER_RE.test(value) ? (pathStr || '(根)') : null;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const hit = findPlaceholder(value[i], pathStr + '[' + i + ']');
      if (hit) return hit;
    }
    return null;
  }
  if (isPlainObject(value)) {
    for (const key of Object.keys(value)) {
      const hit = findPlaceholder(value[key], pathStr ? pathStr + '.' + key : key);
      if (hit) return hit;
    }
  }
  return null;
}

/* ---------- 输出报告 ---------- */
function report(list, data) {
  const errors = issues.filter(function (x) { return x.level === 'error'; });
  const warns = issues.filter(function (x) { return x.level === 'warn'; });

  console.log('');
  console.log('中国设施农业政策数据库 · 数据检查');
  console.log('数据文件：' + displayPath);
  console.log('记录数量：' + list.length);
  console.log('');

  function printGroup(title, arr, mark) {
    if (!arr.length) return;
    console.log(title + '（' + arr.length + ' 项）');
    arr.forEach(function (x) {
      console.log('  ' + mark + ' [' + x.code + '] ' + x.id + '：' + x.msg);
    });
    console.log('');
  }

  printGroup('错误', errors, '✗');
  printGroup('警告', warns, '!');

  if (!errors.length && !warns.length) {
    console.log('未发现错误或警告。');
    console.log('');
  }

  /* 数据分布概览 */
  const dist = function (field, cnMap) {
    const m = new Map();
    list.forEach(function (p) { if (p && p[field]) m.set(p[field], (m.get(p[field]) || 0) + 1); });
    return Array.from(m.entries())
      .map(function (e) { return (cnMap && cnMap[e[0]] ? cnMap[e[0]] : e[0]) + ' ' + e[1]; })
      .join(' · ');
  };

  if (list.length) {
    console.log('状态分布：' + dist('status'));
    console.log('有效性分布：' + dist('validity', VALIDITY_CN));
    console.log('核验状态：' + dist('verificationStatus', VERIFY_CN));
    console.log('来源类型：' + dist('sourceType', SOURCE_CN));
    const demoCount = list.filter(function (p) { return p && p.isDemo === true; }).length;
    console.log('演示数据：' + demoCount + ' / ' + list.length);
    console.log('');
  }

  const failed = errors.length > 0 || (STRICT && warns.length > 0);
  if (failed) {
    console.log('✗ 数据检查未通过：' + errors.length + ' 个错误，' + warns.length + ' 个警告' + (STRICT ? '（--strict 模式下警告视为失败）' : ''));
    console.log('  修正后请重新运行本脚本；字段与录入规则见 docs/字段说明.md、docs/录入规范.md');
    process.exit(1);
  } else {
    console.log('✓ 数据检查通过：0 个错误，' + warns.length + ' 个警告');
    process.exit(0);
  }
}

main();

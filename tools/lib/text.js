/* =============================================================
   tools/lib/text.js — HTML 解析、正文/元数据/附件抽取（无依赖）

   原则：只做规则抽取，不猜测。抽不到就留空并标明来源，
   由下游 AI / 人工补齐；绝不编造日期、文号、机关。
   ============================================================= */
'use strict';

const crypto = require('crypto');

const ENTITIES = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', mdash: '—', ndash: '–', hellip: '…', middot: '·', times: '×', ensp: ' ', emsp: ' ', zwnj: '', zwj: '' };

function decodeEntities(s) {
  return String(s || '').replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, function (m, code) {
    if (code[0] === '#') {
      const n = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      if (isFinite(n) && n > 0 && n < 0x110000) { try { return String.fromCodePoint(n); } catch (e) { return m; } }
      return m;
    }
    const key = code.toLowerCase();
    return ENTITIES[key] !== undefined ? ENTITIES[key] : m;
  });
}

function stripTags(fragment) {
  return decodeEntities(String(fragment || '').replace(/<[^>]*>/g, ' ')).replace(/\u00a0/g, ' ').replace(/[ \t\r\f\v]+/g, ' ').trim();
}

/** HTML → 行数组（保留段落/条款/表格行边界） */
function htmlToLines(html) {
  let s = String(html || '');
  s = s.replace(/<!--[\s\S]*?-->/g, ' ');
  s = s.replace(/<(script|style|noscript|iframe|svg|canvas|template|select|button)\b[\s\S]*?<\/\1>/gi, ' ');
  s = s.replace(/<(nav|header|footer|aside)\b[\s\S]*?<\/\1>/gi, ' ');
  // 表格单元格与行
  s = s.replace(/<\/(td|th)>/gi, ' | ');
  s = s.replace(/<\/(tr|p|div|li|h[1-6]|section|article|blockquote|dd|dt|pre|table|ul|ol|center)>/gi, '\n');
  s = s.replace(/<(br|hr)\b[^>]*>/gi, '\n');
  s = s.replace(/<[^>]*>/g, '');
  s = decodeEntities(s);
  return s.split(/\r?\n/).map(function (l) {
    return l.replace(/\u00a0/g, ' ').replace(/[ \t\f\v]+/g, ' ').replace(/\s*\|\s*$/, '').trim();
  }).filter(function (l) { return l.length > 0; });
}

/** 提取 a 标签：{text, url} */
function extractAnchors(html, baseUrl) {
  const out = [];
  const re = /<a\b[^>]*?href\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const href = (m[2] || '').trim();
    if (!href || /^(javascript:|#|mailto:|tel:)/i.test(href)) continue;
    let abs;
    try { abs = new URL(href, baseUrl).href; } catch (e) { continue; }
    if (!/^https?:/i.test(abs)) continue;
    const text = stripTags(m[3]);
    const titleAttr = /\btitle\s*=\s*(["'])(.*?)\1/i.exec(m[0]);
    out.push({ text: text, titleAttr: titleAttr ? decodeEntities(titleAttr[2]).trim() : '', url: abs });
  }
  return out;
}

function extractMeta(html) {
  const map = {};
  const re = /<meta\b[^>]*>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const tag = m[0];
    const nameM = /\b(?:name|property|http-equiv)\s*=\s*(["'])(.*?)\1/i.exec(tag);
    const contentM = /\bcontent\s*=\s*(["'])([\s\S]*?)\1/i.exec(tag);
    if (!nameM || !contentM) continue;
    const key = nameM[2].trim().toLowerCase();
    if (!map[key]) map[key] = decodeEntities(contentM[2]).replace(/\s+/g, ' ').trim();
  }
  return map;
}

function realDate(y, mo, d) {
  y = Number(y); mo = Number(mo); d = Number(d);
  if (y < 2010 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return '';
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return '';
  return y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0');
}

function dateFromString(s) {
  const m = /(20\d{2})\s*[-/年.]\s*(\d{1,2})\s*[-/月.]\s*(\d{1,2})/.exec(String(s || ''));
  return m ? realDate(m[1], m[2], m[3]) : '';
}

/** 清理 <title> 中的站点后缀 */
function cleanDocTitle(raw, siteHint) {
  let t = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!t) return '';
  const parts = t.split(/\s*[_|｜—–-]\s*/).filter(Boolean);
  if (parts.length > 1) {
    const sorted = parts.slice().sort(function (a, b) { return b.length - a.length; });
    // 选最长且不像站点名的片段；若首段本身较长也优先首段
    t = parts[0].length >= 8 ? parts[0] : sorted[0];
  }
  t = t.replace(/^(首页|网站首页)\s*[>»]\s*/, '').trim();
  if (siteHint && t === siteHint) return '';
  return t;
}

const ATTACH_EXT = /\.(pdf|docx?|wps|ofd|xlsx?|zip|rar)(?=$|[?#&])/i;
const TEXT_ATTACH_EXT = ['pdf', 'doc', 'docx', 'wps', 'ofd', 'xls', 'xlsx'];

function extOf(url) {
  const m = /\.([a-z0-9]{2,5})(?=$|[?#&])/i.exec(String(url || ''));
  return m ? m[1].toLowerCase() : '';
}

/** 从页面提取附件链接（PDF / DOC / DOCX / WPS / OFD / 表格） */
function extractAttachments(html, baseUrl, anchors) {
  const list = [];
  const seen = {};
  (anchors || extractAnchors(html, baseUrl)).forEach(function (a) {
    const ext = extOf(a.url);
    const isAttachExt = TEXT_ATTACH_EXT.indexOf(ext) !== -1 || ['zip', 'rar'].indexOf(ext) !== -1;
    const nameHint = (a.text || a.titleAttr || '').trim();
    const looksLikeAttach = /^附件|附件\s*\d|^附\s*件/.test(nameHint) || /附件/.test(a.titleAttr || '');
    if (!isAttachExt && !(looksLikeAttach && a.url.indexOf('.html') === -1)) return;
    if (seen[a.url]) return;
    seen[a.url] = 1;
    let name = nameHint && nameHint.length >= 2 && !/^(下载|点击下载|附件)$/.test(nameHint) ? nameHint : '';
    if (!name) {
      try { name = decodeURIComponent(a.url.split('/').pop().split('?')[0]); } catch (e) { name = a.url.split('/').pop(); }
    }
    list.push({
      name: name,
      url: a.url,
      ext: ext || (looksLikeAttach ? 'unknown' : ''),
      supported: ['pdf', 'docx'].indexOf(ext) !== -1,
      note: ext === 'doc' ? '旧版 .doc 二进制格式暂不解析，需人工核验' : (ext === 'pdf' || ext === 'docx' ? '' : (isAttachExt ? '该附件格式暂不自动解析，需人工核验' : '链接未标明扩展名，需人工确认'))
    });
  });
  return list;
}

/** 找出文本中所有文号（含被引用的上级文号） */
function findDocNumbers(text) {
  const out = [];
  const re = /([\u4e00-\u9fa5A-Za-z]{2,16})\s*[〔\[（(【]\s*((?:19|20)\d{2})\s*[〕\]）)】]\s*(?:第\s*)?(\d+)\s*号/g;
  let m;
  while ((m = re.exec(String(text || ''))) !== null) {
    const norm = (m[1] + '〔' + m[2] + '〕' + m[3] + '号').replace(/\s+/g, '');
    out.push({ raw: m[0].replace(/\s+/g, ''), norm: norm, prefix: m[1], year: m[2], index: m.index });
  }
  return out;
}

/** 选择本文件最可能的文号：优先发布年份一致、非国家部委/国务院前缀；找不到返回空串 */
function pickDocNumber(text, year) {
  const list = findDocNumbers(text);
  if (!list.length) return '';
  const NATIONAL = /^(自然资|国办|国发|国函|中办|中发|发改|财|农办|林办|国务院)/;
  let best = null;
  let bestScore = -1;
  list.forEach(function (d) {
    let score = 0;
    if (year && d.year === year) score += 2;
    if (!NATIONAL.test(d.prefix)) score += 1;
    if (d.index < 600) score += 0.5;
    if (score > bestScore) { bestScore = score; best = d; }
  });
  return best ? best.norm : '';
}

const STOP_LINE = /^(扫一扫在手机|扫一扫|分享到|分享：|【?\s*打印本页|【?\s*打印|【?\s*关闭|关闭窗口|相关链接|相关阅读|相关稿件|相关文章|上一篇|下一篇|附件下载|主办单位|承办单位|主办：|承办：|版权所有|网站地图|联系我们|政府网站找错|责任编辑|返回顶部|【字体：|字体：|大\s*中\s*小|来源[:：]\s*$|信息来源[:：]\s*$|点击量|访问量|浏览量)/;
const BOILER_LINE = /(政府网站找错|网站标识码|ICP备|公网安备|版权所有|主办单位|承办单位|技术支持|网站地图|无障碍|适老化|长者模式|简体\s*\|?\s*繁体|欢迎访问|Toggle navigation|首页\s*[>»])/;

function isCjk(ch) { return /[\u4e00-\u9fff]/.test(ch); }
function cjkCount(s) { let n = 0; for (let i = 0; i < s.length; i++) if (isCjk(s[i])) n++; return n; }

/** 截取从 startIdx 开始的成对标签内部 HTML（按同名标签深度配对） */
function sliceBalanced(html, startIdx, tagName) {
  const tokenRe = new RegExp('<\\/?' + tagName + '\\b[^>]*>', 'gi');
  tokenRe.lastIndex = startIdx;
  let depth = 0;
  let m;
  while ((m = tokenRe.exec(html)) !== null) {
    const tok = m[0];
    if (tok[1] === '/') {
      depth--;
      if (depth === 0) return html.slice(startIdx, m.index);
    } else if (!/\/>\s*$/.test(tok)) {
      depth++;
    }
  }
  return '';
}

const CONTENT_CONTAINER_RE = /<(div|article|section|td)\b[^>]*(?:class|id)\s*=\s*["'][^"']*(?:TRS_Editor|TRS_UEDITOR|trs_editor_view|article[-_]?content|contentpage_content|lfNewsDetail|news[-_]?detail|bt-content|pages_content|UCAP-CONTENT|zoom|zhengwen|article_con|detail_content|zw_content|content_box|main-content|art_content|wz_content|detail-?con)[^"']*["'][^>]*>/gi;

/** 按常见政府站正文容器抽取行；多个容器时取中文字符最多的一个 */
function extractContainerLines(html) {
  let best = null;
  let bestCjk = 0;
  let m;
  CONTENT_CONTAINER_RE.lastIndex = 0;
  while ((m = CONTENT_CONTAINER_RE.exec(html)) !== null) {
    const tag = m[1].toLowerCase();
    const inner = sliceBalanced(html, m.index, tag);
    if (!inner) continue;
    const lines = htmlToLines(inner);
    const score = cjkCount(lines.join(''));
    if (score > bestCjk) { bestCjk = score; best = lines; }
  }
  return best;
}

/**
 * 抽取文章主体
 * @returns {{title:string,titleSource:string,publishDate:string,publishDateSource:string,agencyHint:string,docNumber:string,lines:string[],bodyText:string,attachments:object[],htmlHash:string,wordCount:number}}
 */
function extractArticle(html, url) {
  const meta = extractMeta(html);
  const anchors = extractAnchors(html, url);
  const allLines = htmlToLines(html);
  const siteName = meta.sitename || meta['site_name'] || meta['og:site_name'] || '';

  // ---- 标题 ----
  let title = '';
  let titleSource = '';
  const og = meta['articletitle'] || meta['article_title'] || meta['og:title'] || meta['article:title'] || '';
  const h1m = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
  const h1 = h1m ? stripTags(h1m[1]) : '';
  const h2m = /<h2\b[^>]*>([\s\S]*?)<\/h2>/i.exec(html);
  const h2 = h2m ? stripTags(h2m[1]) : '';
  const titleTagM = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const titleTag = titleTagM ? cleanDocTitle(decodeEntities(titleTagM[1]), siteName) : '';
  const clsTitleM = /<(?:div|p|h2|h3)\b[^>]*class\s*=\s*["'][^"']*(?:article[-_]?title|art[-_]?title|title|biaoti|bt)[^"']*["'][^>]*>([\s\S]*?)<\/(?:div|p|h2|h3)>/i.exec(html);
  const clsTitle = clsTitleM ? stripTags(clsTitleM[1]) : '';
  const cands = [
    { v: cleanDocTitle(og, siteName), s: 'meta_article_title' },
    { v: h1, s: 'h1' },
    { v: h2, s: 'h2' },
    { v: clsTitle, s: 'class_title' },
    { v: titleTag, s: 'title_tag' }
  ];
  for (let i = 0; i < cands.length; i++) {
    const v = (cands[i].v || '').trim();
    if (v.length < 8 || v.length > 160) continue;
    if (/\.(docx?|pdf|wps|ofd|xlsx?)$/i.test(v)) continue; // 附件文件名不是标题
    title = v; titleSource = cands[i].s; break;
  }
  if (!title) {
    // 页面没有可用标题时，取正文第一行较长且不含站点名的行
    const first = allLines.filter(function (l) { return l.length >= 8 && l.length <= 120 && !BOILER_LINE.test(l); })[0];
    if (first) { title = first; titleSource = 'first_line'; }
  }

  // ---- 正文区间 ----
  // 优先：按常见政府站正文容器（TRS 编辑器 / contentpage_content / lfNewsDetail 等）定位
  const containerBody = extractContainerLines(html);
  let bodyLines = [];
  let bodyMethod = '';
  if (containerBody && cjkCount(containerBody.join('')) >= 60) {
    bodyLines = containerBody;
    bodyMethod = 'container';
  } else {
    // 兜底：按标题/长段落定位行窗口
    let start = -1;
    const normTitle = title.replace(/\s+/g, '');
    if (normTitle) {
      const probe = normTitle.slice(0, 12);
      let bestScore = -1;
      for (let i = 0; i < allLines.length; i++) {
        const ln = allLines[i].replace(/\s+/g, '');
        if (ln.indexOf(probe) === -1) continue;
        let sc = 0;
        for (let k = i; k < Math.min(allLines.length, i + 40); k++) {
          if (k > i && (STOP_LINE.test(allLines[k]) || BOILER_LINE.test(allLines[k]))) break;
          sc += cjkCount(allLines[k]);
        }
        if (sc > bestScore) { bestScore = sc; start = i; }
      }
    }
    if (start < 0) {
      for (let i = 0; i < allLines.length; i++) {
        if (BOILER_LINE.test(allLines[i])) continue;
        if (cjkCount(allLines[i]) >= 30) { start = Math.max(0, i - 2); break; }
      }
    }
    if (start < 0) start = 0;
    const body = [];
    for (let i = start; i < allLines.length; i++) {
      const ln = allLines[i];
      const isTitleLine = i === start && normTitle && ln.replace(/\s+/g, '').indexOf(normTitle.slice(0, 12)) !== -1;
      if (!isTitleLine && body.length >= 2 && (STOP_LINE.test(ln) || BOILER_LINE.test(ln))) break;
      if (ln.length > 400) {
        ln.split(/(?<=。)/).forEach(function (seg) { if (seg.trim()) body.push(seg.trim()); });
      } else {
        body.push(ln);
      }
      if (body.length > 1200) break;
    }
    bodyLines = body;
    bodyMethod = 'line_window';
  }
  bodyLines = bodyLines.filter(function (l) {
    if (!l) return false;
    if (/附件/.test(l)) return true;
    return !BOILER_LINE.test(l) && !/^(扫一扫|打开微信扫一扫|分享到|【?\s*打印|【?\s*关闭|关闭窗口|字体：|大\s*中\s*小|浏览次数|字号：)/.test(l);
  });
  const bodyText = bodyLines.join('\n');

  // ---- 发布日期 ----
  let publishDate = '';
  let publishDateSource = '';
  const dateMetaKeys = ['pubdate', 'publishdate', 'publish_date', 'publish_time', 'article:published_time', 'date', 'dc.date', 'contentdate', 'firstpublishedtime'];
  for (let i = 0; i < dateMetaKeys.length; i++) {
    const v = meta[dateMetaKeys[i]];
    if (v) { const d = dateFromString(v); if (d) { publishDate = d; publishDateSource = 'meta:' + dateMetaKeys[i]; break; } }
  }
  if (!publishDate) {
    const dateLabel = /(?:发布时间|发布日期|成文日期|发文日期|印发日期|公开日期|时间|日期)\s*[:：]\s*(20\d{2})\s*[-/年.]\s*(\d{1,2})\s*[-/月.]\s*(\d{1,2})/;
    for (let i = 0; i < Math.min(bodyLines.length, 25); i++) {
      const m = dateLabel.exec(bodyLines[i]);
      if (m) { const d = realDate(m[1], m[2], m[3]); if (d) { publishDate = d; publishDateSource = 'page_label'; break; } }
    }
  }
  if (!publishDate) {
    // 页面顶部（标题附近）出现的第一个日期
    for (let i = 0; i < Math.min(bodyLines.length, 8); i++) {
      const d = dateFromString(bodyLines[i]);
      if (d) { publishDate = d; publishDateSource = 'page_top_date'; break; }
    }
  }

  // ---- 文号 ----
  // 正文常引用上级文件文号（如「自然资规〔2019〕4号」），优先取与发布年份一致、且不是国家部委前缀的本文件文号
  const docNumber = pickDocNumber(bodyText, publishDate ? publishDate.slice(0, 4) : '');

  // ---- 发文机关线索（仅线索，不当作定论） ----
  let agencyHint = '';
  const agRe = /(?:发文机关|发文单位|发布机关|制定机关|来源单位)\s*[:：]\s*([^\s，,。;；|]{2,40})/;
  const agM = agRe.exec(bodyText);
  if (agM) agencyHint = agM[1].trim();
  if (!agencyHint) {
    const metaSrc = meta['contentsource'] || meta['source'] || meta['article:author'] || '';
    if (metaSrc && /^[\u4e00-\u9fa5]{2,30}(厅|局|委员会|人民政府|部|办公室|管理局|林业局|农业农村局|规划局)$/.test(metaSrc.trim())) {
      agencyHint = metaSrc.trim();
    }
  }
  if (!agencyHint) {
    // 正文末尾常见落款：单独一行的机关名
    for (let i = bodyLines.length - 1; i >= Math.max(0, bodyLines.length - 8); i--) {
      const ln = bodyLines[i].replace(/\s+/g, '');
      if (/^[\u4e00-\u9fa5]{4,30}(厅|局|委员会|人民政府|部|办公室|管理局|林业局|农业农村局|规划局)$/.test(ln) && !/自然资源部$/.test(ln)) {
        agencyHint = ln; break;
      }
    }
  }

  // ---- 附件 ----
  const attachments = extractAttachments(html, url, anchors);

  const htmlHash = crypto.createHash('sha256').update(String(html || ''), 'utf8').digest('hex');
  return {
    title: title,
    titleSource: titleSource,
    publishDate: publishDate,
    publishDateSource: publishDateSource,
    agencyHint: agencyHint,
    docNumber: docNumber,
    lines: bodyLines,
    bodyText: bodyText,
    attachments: attachments,
    htmlHash: htmlHash,
    wordCount: bodyText.replace(/\s+/g, '').length,
    bodyMethod: bodyMethod
  };
}

/** 规范化正文用于内容指纹（去空白） */
function normalizeForHash(text) {
  return String(text || '').replace(/\s+/g, '');
}

function contentHash(text) {
  return crypto.createHash('sha256').update(normalizeForHash(text), 'utf8').digest('hex');
}

module.exports = {
  decodeEntities, stripTags, htmlToLines, extractAnchors, extractMeta,
  extractArticle, extractAttachments, dateFromString, realDate,
  findDocNumbers, pickDocNumber,
  normalizeForHash, contentHash, cjkCount, extOf, TEXT_ATTACH_EXT
};

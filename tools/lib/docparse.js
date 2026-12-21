/* =============================================================
   tools/lib/docparse.js — DOCX / PDF 文本抽取（无 npm 依赖）

   - DOCX：纯 Node 解析 zip + word/document.xml
   - PDF ：先尝试纯 Node 文本流解析；中文 CID 字体常无法直接解码，
           如本机有 Python + PyMuPDF 则作为可选引擎兜底；
           仍失败（扫描件 / 图片 PDF / 加密）则返回 ok:false，
           由上游标记为人工核验，绝不凭文件名编造内容。
   ============================================================= */
'use strict';

const zlib = require('zlib');
const fs = require('fs');
const { spawnSync } = require('child_process');

// ---------- zip ----------
function readZipEntries(buf) {
  const entries = {};
  // 找 EOCD
  const minPos = Math.max(0, buf.length - 65557);
  let eocd = -1;
  for (let i = buf.length - 22; i >= minPos; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) return entries;
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let n = 0; n < count && p + 46 <= buf.length; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOffset = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nameLen).toString('utf8');
    p += 46 + nameLen + extraLen + commentLen;
    if (localOffset + 30 > buf.length || buf.readUInt32LE(localOffset) !== 0x04034b50) continue;
    const lNameLen = buf.readUInt16LE(localOffset + 26);
    const lExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const comp = buf.slice(dataStart, dataStart + compSize);
    try {
      if (method === 0) entries[name] = comp;
      else if (method === 8) entries[name] = zlib.inflateRawSync(comp);
    } catch (e) { /* 跳过损坏条目 */ }
  }
  return entries;
}

function decodeXml(s) {
  return String(s || '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, function (m, h) { try { return String.fromCodePoint(parseInt(h, 16)); } catch (e) { return ''; } })
    .replace(/&#(\d+);/g, function (m, d) { try { return String.fromCodePoint(Number(d)); } catch (e) { return ''; } })
    .replace(/&amp;/g, '&');
}

function docxXmlToText(xml) {
  let s = String(xml || '');
  s = s.replace(/<w:tab\b[^>]*\/>/g, '\t');
  s = s.replace(/<w:br\b[^>]*\/>/g, '\n');
  s = s.replace(/<\/w:p>/g, '\n');
  s = s.replace(/<\/w:tc>/g, ' | ');
  s = s.replace(/<\/w:tr>/g, '\n');
  // 只保留 w:t 内的文本
  const out = [];
  const re = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|(\n)|(\t)|( \| )/g;
  let m;
  while ((m = re.exec(s)) !== null) {
    if (m[1] !== undefined) out.push(decodeXml(m[1]));
    else if (m[2]) out.push('\n');
    else if (m[3]) out.push('\t');
    else if (m[4]) out.push(' | ');
  }
  return out.join('').split(/\r?\n/).map(function (l) {
    return l.replace(/[ \t]+/g, ' ').replace(/\s*\|\s*$/, '').trim();
  }).filter(Boolean).join('\n');
}

function parseDocxBuffer(buf) {
  const entries = readZipEntries(buf);
  const doc = entries['word/document.xml'];
  if (!doc) return { ok: false, reason: 'docx_invalid', text: '' };
  const text = docxXmlToText(doc.toString('utf8'));
  if (text.replace(/\s+/g, '').length < 10) return { ok: false, reason: 'docx_empty', text: text };
  return { ok: true, engine: 'node-docx', text: text };
}

// ---------- PDF（纯 Node 基础解析） ----------
function decodePdfLiteral(raw) {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    let c = raw[i];
    if (c === '\\') {
      i++;
      const n = raw[i];
      if (n === 'n') out += '\n';
      else if (n === 'r') out += '\r';
      else if (n === 't') out += '\t';
      else if (n === 'b') out += '\b';
      else if (n === 'f') out += '\f';
      else if (n === '(' || n === ')' || n === '\\') out += n;
      else if (n >= '0' && n <= '7') {
        let oct = n;
        while (oct.length < 3 && raw[i + 1] >= '0' && raw[i + 1] <= '7') { oct += raw[++i]; }
        out += String.fromCharCode(parseInt(oct, 8));
      } else if (n === '\r' || n === '\n') { /* 续行 */ }
      else out += n;
    } else out += c;
  }
  return out;
}

function bytesToText(str) {
  // 纯 Node 只能可靠处理 ASCII / Latin-1；UTF-16BE BOM 可解
  if (str.charCodeAt(0) === 0xFE && str.charCodeAt(1) === 0xFF) {
    let out = '';
    for (let i = 2; i + 1 < str.length; i += 2) {
      const code = (str.charCodeAt(i) << 8) | str.charCodeAt(i + 1);
      out += String.fromCharCode(code);
    }
    return out;
  }
  return str;
}

function pdfTextNode(buf) {
  const raw = buf.toString('latin1');
  const chunks = [];
  const streamRe = /stream\r?\n/g;
  let m;
  while ((m = streamRe.exec(raw)) !== null) {
    const start = m.index + m[0].length;
    const end = raw.indexOf('endstream', start);
    if (end < 0) break;
    const dictStart = raw.lastIndexOf('<<', m.index);
    const dict = dictStart >= 0 ? raw.slice(dictStart, m.index) : '';
    if (/\/Subtype\s*\/Image/.test(dict)) continue;
    let data = buf.slice(start, end);
    let content = '';
    if (/\/FlateDecode/.test(dict)) {
      try { content = zlib.inflateSync(data).toString('latin1'); } catch (e) {
        try { content = zlib.inflateRawSync(data).toString('latin1'); } catch (e2) { continue; }
      }
    } else if (!/\/Filter/.test(dict)) {
      content = data.toString('latin1');
    } else continue;

    // 文本操作符
    const tokRe = /\((?:\\.|[^\\()])*\)\s*(?:Tj|'|")|<([0-9A-Fa-f\s]+)>\s*Tj|\[((?:[^\][]|\\.)*)\]\s*TJ/g;
    let t;
    while ((t = tokRe.exec(content)) !== null) {
      if (t[0][0] === '(') {
        const lit = t[0].replace(/\)\s*(?:Tj|'|")$/, '').slice(1);
        chunks.push(bytesToText(decodePdfLiteral(lit)));
      } else if (t[1] !== undefined) {
        const hex = t[1].replace(/\s+/g, '');
        let s = '';
        for (let i = 0; i + 1 < hex.length; i += 2) s += String.fromCharCode(parseInt(hex.substr(i, 2), 16));
        chunks.push(bytesToText(s));
      } else if (t[2] !== undefined) {
        const arr = t[2];
        const litRe = /\((?:\\.|[^\\()])*\)/g;
        let l;
        while ((l = litRe.exec(arr)) !== null) chunks.push(bytesToText(decodePdfLiteral(l[0].slice(1, -1))));
      }
    }
  }
  return chunks.join(' ').replace(/\s+/g, ' ').trim();
}

function cjkCount(s) { let n = 0; for (let i = 0; i < s.length; i++) if (/[\u4e00-\u9fff]/.test(s[i])) n++; return n; }

function pdfViaPython(filePath) {
  const py = [
    'import sys',
    'try:',
    '    import pymupdf as fitz',
    'except Exception:',
    '    import fitz',
    'doc = fitz.open(sys.argv[1])',
    'if doc.needs_pass:',
    '    sys.exit(3)',
    'out = []',
    'for p in doc:',
    '    out.append(p.get_text("text"))',
    'sys.stdout.reconfigure(encoding="utf-8")',
    'print("\\n".join(out))'
  ].join('\n');
  const r = spawnSync('python', ['-c', py, filePath], { encoding: 'utf8', timeout: 40000, maxBuffer: 30 * 1024 * 1024 });
  if (r.error || r.status !== 0) return { ok: false, reason: r.status === 3 ? 'pdf_encrypted' : 'python_engine_failed' };
  const text = String(r.stdout || '').replace(/\r/g, '').split('\n').map(function (l) { return l.trim(); }).filter(Boolean).join('\n');
  return { ok: text.replace(/\s+/g, '').length >= 30, reason: 'pdf_no_text_layer', text: text, engine: 'python-pymupdf' };
}

function parsePdfBuffer(buf, filePath) {
  // 1) 纯 Node
  let nodeText = '';
  try { nodeText = pdfTextNode(buf); } catch (e) { nodeText = ''; }
  if (nodeText.replace(/\s+/g, '').length >= 60 && cjkCount(nodeText) >= 15) {
    return { ok: true, engine: 'node-pdf', text: nodeText };
  }
  // 2) 可选 Python 引擎（本机存在 PyMuPDF 时）
  if (filePath && fs.existsSync(filePath)) {
    const py = pdfViaPython(filePath);
    if (py.ok) return py;
    if (py.reason === 'pdf_encrypted') return { ok: false, reason: 'pdf_encrypted', text: '' };
  }
  // 3) 无法抽取 → 人工核验
  return { ok: false, reason: 'pdf_no_text_layer', text: '' };
}

function parseAttachmentFile(buf, ext, filePath) {
  const e = String(ext || '').toLowerCase();
  if (e === 'docx') return parseDocxBuffer(buf);
  if (e === 'pdf') return parsePdfBuffer(buf, filePath);
  if (e === 'doc') return { ok: false, reason: 'doc_legacy_format_unsupported', text: '' };
  if (e === 'wps' || e === 'ofd' || e === 'xls' || e === 'xlsx' || e === 'zip' || e === 'rar') {
    return { ok: false, reason: 'format_' + e + '_not_parsed', text: '' };
  }
  return { ok: false, reason: 'unsupported_format', text: '' };
}

module.exports = { readZipEntries, parseDocxBuffer, parsePdfBuffer, parseAttachmentFile, pdfViaPython };

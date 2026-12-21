/* =============================================================
   tools/lib/http.js — 统一 HTTP 抓取（系统 curl，无 npm 依赖）

   约定：
   - 只做只读 GET；不绕过验证码 / 登录 / 反爬
   - 403 / 429 记录为 blocked 并跳过，不重试、不换 UA 硬闯
   - 返回对象而不是抛异常，便于上层记录健康状态与失败原因
   ============================================================= */
'use strict';

const { execFile } = require('child_process');
const crypto = require('crypto');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const MARK = '\n__FAPD_META__';
const hostLast = new Map();

function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

/** 依据 meta charset 解码 HTML（政府站仍有 GBK 页面） */
function decodeBody(buf) {
  let enc = '';
  const head = buf.slice(0, 4096).toString('latin1');
  let m = /<meta[^>]*charset\s*=\s*["']?([\w-]+)/i.exec(head);
  if (!m) m = /charset\s*=\s*["']?([\w-]+)/i.exec(head);
  if (m) enc = m[1].toLowerCase();
  if (['gb2312', 'gbk', 'gb18030'].indexOf(enc) !== -1) {
    try { return new TextDecoder('gb18030').decode(buf); } catch (e) { /* fall through */ }
  }
  if (!enc || enc === 'utf-8' || enc === 'utf8') return buf.toString('utf8');
  try { return new TextDecoder(enc).decode(buf); } catch (e) { return buf.toString('utf8'); }
}

function classifyCurlError(err, stdout) {
  const msg = String((err && err.message) || '');
  const codeMatch = /curl: \((\d+)\)/.exec(msg);
  const code = codeMatch ? Number(codeMatch[1]) : (err && typeof err.code === 'number' ? err.code : 0);
  const text = Buffer.isBuffer(stdout) ? stdout.toString('utf8') : String(stdout || '');
  if (code === 28) return { type: 'timeout', message: '请求超时' };
  if (code === 6) return { type: 'dns_error', message: '域名无法解析' };
  if (code === 7) return { type: 'connect_error', message: '连接失败（CONNECT 隧道 / 拒绝连接）' };
  if ([35, 51, 53, 54, 58, 59, 60, 64, 66, 77, 80, 82, 83, 90, 91].indexOf(code) !== -1) {
    return { type: 'tls_error', message: 'TLS/证书错误（curl ' + code + '）' };
  }
  const cleaned = msg.replace(/\s+/g, ' ').slice(0, 160);
  return { type: 'network_error', message: cleaned || '网络错误（curl ' + code + '）' };
}

/**
 * 抓取一个 URL
 * @param {string} url
 * @param {object} [opts] { timeoutSec, retries, hostIntervalMs, maxBytes, method }
 * @returns {Promise<{ok:boolean,status:number,finalUrl:string,contentType:string,body:Buffer,errorType:string,errorMessage:string,durationMs:number,curlCode:number}>}
 */
async function fetchUrl(url, opts) {
  opts = opts || {};
  const timeoutSec = opts.timeoutSec || 25;
  const retries = opts.retries === undefined ? 1 : opts.retries;
  const hostIntervalMs = opts.hostIntervalMs === undefined ? 600 : opts.hostIntervalMs;
  const maxBuffer = opts.maxBytes || 40 * 1024 * 1024;

  let host = '';
  try { host = new URL(url).host; } catch (e) {
    return { ok: false, status: 0, finalUrl: url, contentType: '', body: Buffer.alloc(0), errorType: 'invalid_url', errorMessage: 'URL 无法解析', durationMs: 0, curlCode: 0 };
  }

  let last = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const wait = (hostLast.get(host) || 0) + hostIntervalMs - Date.now();
    if (wait > 0) await sleep(wait);
    hostLast.set(host, Date.now());
    last = await fetchOnce(url, timeoutSec, maxBuffer, opts.method);
    // 仅对网络类瞬时错误重试；HTTP 403/429/404 不重试
    if (last.ok || ['blocked', 'http_error', 'invalid_url'].indexOf(last.errorType) !== -1) break;
    if (attempt < retries) await sleep(1200);
  }
  return last;
}

function fetchOnce(url, timeoutSec, maxBuffer, method) {
  return new Promise(function (resolve) {
    const t0 = Date.now();
    const args = [
      '-sS', '-L', '--compressed', '--ssl-no-revoke',
      '--connect-timeout', String(Math.min(10, timeoutSec)),
      '--max-time', String(timeoutSec),
      '-A', UA,
      '-w', MARK + '%{http_code}__URL__%{url_effective}__TYPE__%{content_type}'
    ];
    if (method === 'HEAD') args.push('-I');
    args.push(url);
    execFile('curl', args, { encoding: 'buffer', maxBuffer: maxBuffer, timeout: (timeoutSec + 8) * 1000 }, function (err, stdout) {
      const durationMs = Date.now() - t0;
      const buf = Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout || '');
      const marker = Buffer.from(MARK);
      const idx = buf.lastIndexOf(marker);
      if (idx < 0) {
        const info = classifyCurlError(err || new Error('curl 无输出'), buf);
        return resolve({ ok: false, status: 0, finalUrl: url, contentType: '', body: Buffer.alloc(0), errorType: info.type, errorMessage: info.message, durationMs: durationMs, curlCode: 0 });
      }
      const meta = buf.slice(idx + marker.length).toString('utf8').trim();
      const mm = /^(\d+)__URL__([\s\S]*?)__TYPE__([\s\S]*)$/.exec(meta);
      const status = mm ? Number(mm[1]) : 0;
      const finalUrl = mm && mm[2] ? mm[2].trim() : url;
      const contentType = mm && mm[3] ? mm[3].trim() : '';
      const body = buf.slice(0, idx);
      if (status === 200) {
        return resolve({ ok: true, status: status, finalUrl: finalUrl, contentType: contentType, body: body, errorType: '', errorMessage: '', durationMs: durationMs, curlCode: 0 });
      }
      if (status === 403 || status === 429) {
        return resolve({ ok: false, status: status, finalUrl: finalUrl, contentType: contentType, body: body, errorType: 'blocked', errorMessage: 'HTTP ' + status + '（访问受限，已跳过，不绕过）', durationMs: durationMs, curlCode: 0 });
      }
      let errorType = 'http_error';
      let errorMessage = 'HTTP ' + status;
      if (status === 404) { errorType = 'http_error'; errorMessage = 'HTTP 404（页面不存在）'; }
      if (status === 0) {
        const info = classifyCurlError(err || new Error('curl failed'), body);
        errorType = info.type; errorMessage = info.message;
      }
      resolve({ ok: false, status: status, finalUrl: finalUrl, contentType: contentType, body: body, errorType: errorType, errorMessage: errorMessage, durationMs: durationMs, curlCode: 0 });
    });
  });
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

module.exports = { fetchUrl, decodeBody, sha256, sleep, UA };

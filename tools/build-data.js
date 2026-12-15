/* =============================================================
   tools/build-data.js
   作用：把 data/policies.json 转成 data/policies.js（浏览器脚本形式）

   为什么需要这一步：
   直接双击 index.html 时，浏览器以 file:// 协议打开页面，
   出于同源策略会禁止 fetch 本地 JSON 文件。为满足「无需后端、双击即用」，
   额外输出一份 window.POLICIES = [...] 的脚本文件作为兜底数据源。

   用法（修改 data/policies.json 后必须执行一次）：
       node tools/build-data.js
   ============================================================= */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const jsonPath = path.join(root, 'data', 'policies.json');
const jsPath = path.join(root, 'data', 'policies.js');

const raw = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
const count = Array.isArray(raw) ? raw.length : (raw.policies || []).length;

const banner = [
  '/* 本文件由 tools/build-data.js 自动生成，请勿手工编辑。',
  '   数据源：data/policies.json',
  '   用途：本地 file:// 直接打开页面时，浏览器禁止 fetch 本地 JSON，',
  '        通过脚本注入同一份数据，保证双击 index.html 即可运行。 */',
  ''
].join('\n');

const output = banner + 'window.POLICIES = ' + JSON.stringify(raw, null, 2) + ';\n';

fs.writeFileSync(jsPath, output, 'utf8');
console.log('[build-data] 已生成 data/policies.js，共 ' + count + ' 条记录');

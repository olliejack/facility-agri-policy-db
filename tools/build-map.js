/* 把 SVG 内容嵌入 JS 字符串，供 file:// 场景注入 DOM（fetch 本地 SVG 会被同源策略拦截） */
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const svg = fs.readFileSync(path.join(root, 'assets', 'china-provinces.svg'), 'utf8');
const out = '/* 由 tools/build-map.js 生成，勿手工编辑；源资产：assets/china-provinces.svg */\n' +
  'window.CHINA_MAP_SVG = ' + JSON.stringify(svg) + ';\n';
fs.writeFileSync(path.join(root, 'data', 'china-map.js'), out, 'utf8');
console.log('china-map.js written:', out.length, 'bytes');

const provinces = JSON.parse(fs.readFileSync(path.join(root, 'data', 'provinces.json'), 'utf8'));
const pout = '/* 由 tools/build-map.js 生成，勿手工编辑；源数据：data/provinces.json */\n' +
  'window.PROVINCES_DATA = ' + JSON.stringify(provinces) + ';\n';
fs.writeFileSync(path.join(root, 'data', 'provinces.js'), pout, 'utf8');
console.log('provinces.js written:', pout.length, 'bytes');

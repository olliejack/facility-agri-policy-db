#!/usr/bin/env node
/* =============================================================
   tools/tag-topics.js — 按统一标签字典为政策记录生成 standardTopics 证据标签

   用法：
     node tools/tag-topics.js            仅预览（不写文件）
     node tools/tag-topics.js --write    写回 data/policies.json 并生成 data/topics.js

   规则：
   - 标签字典：data/topics.json（唯一来源，禁止自由生成同义词）
   - 每条标签形如 { code, ref, evidence }：
       ref      证据出处（关键条款标题，或「政策摘要」）
       evidence 原文/条款中命中该标签的句子（逐字摘录，不改写）
   - 优先从 keyPoints 匹配，未命中再查 summary；均未命中则不打标签
   - 不修改除 standardTopics 与 meta 版本字段以外的任何内容

   作为模块使用（tools/promote-drafts.js 调用）：
     const { tagPolicy } = require('./tag-topics');
   ============================================================= */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const topicsPath = path.join(ROOT, 'data', 'topics.json');
const policiesPath = path.join(ROOT, 'data', 'policies.json');
const topicsJsPath = path.join(ROOT, 'data', 'topics.js');

function loadDefs() {
  const topics = JSON.parse(fs.readFileSync(topicsPath, 'utf8'));
  const defs = [];
  const seen = {};
  (topics.groups || []).forEach(function (g) {
    (g.items || []).forEach(function (it) {
      if (seen[it.code]) return;
      seen[it.code] = true;
      defs.push(it);
    });
  });
  return { topics: topics, defs: defs };
}

function excerpt(text, re) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  const m = re.exec(s);
  if (!m) return '';
  /* 按句切分，取包含命中的整句（含句末标点） */
  const sentences = s.match(/[^。；;]+[。；;]?/g) || [s];
  let pos = 0;
  for (let i = 0; i < sentences.length; i++) {
    const seg = sentences[i];
    if (m.index >= pos && m.index < pos + seg.length) {
      let out = seg.trim();
      if (out.length < 16 && sentences[i + 1]) out = (out + sentences[i + 1]).trim();
      return out.length > 160 ? out.slice(0, 160) + '…' : out;
    }
    pos += seg.length;
  }
  return s.length > 160 ? s.slice(0, 160) + '…' : s;
}

function makeTagger(defs) {
  return function tagPolicy(p) {
    const out = [];
    defs.forEach(function (def) {
      let re;
      try { re = new RegExp(def.patterns.join('|')); } catch (e) { return; }
      let hit = null;
      const kps = p.keyPoints || [];
      for (let i = 0; i < kps.length; i++) {
        const kp = kps[i];
        if (re.test(kp.label || '') || re.test(kp.content || '')) {
          const ev = excerpt(kp.content || kp.label || '', re);
          if (ev) { hit = { code: def.code, ref: kp.label || '关键条款', evidence: ev }; break; }
        }
      }
      if (!hit && p.summary && re.test(p.summary)) {
        const ev = excerpt(p.summary, re);
        if (ev) hit = { code: def.code, ref: '政策摘要', evidence: ev };
      }
      if (hit) out.push(hit);
    });
    return out;
  };
}

const _loaded = loadDefs();
const defs = _loaded.defs;
const tagPolicy = makeTagger(defs);

function main() {
  const WRITE = process.argv.includes('--write');
  const topics = _loaded.topics;
  const raw = JSON.parse(fs.readFileSync(policiesPath, 'utf8'));
  const list = raw.policies || [];

  /* 执行打标 */
  const stats = {};
  defs.forEach(function (d) { stats[d.code] = 0; });
  const untagged = [];
  list.forEach(function (p) {
    const tags = tagPolicy(p);
    p.standardTopics = tags;
    tags.forEach(function (t) { stats[t.code]++; });
    if (!tags.length) untagged.push(p.id);
  });

  console.log('记录数：' + list.length + '，标签种类：' + defs.length);
  defs.forEach(function (d) { console.log('  ' + d.code.padEnd(26) + d.label + '：' + stats[d.code] + ' 条'); });
  console.log('无标签记录：' + (untagged.length ? untagged.join(', ') : '无'));

  if (WRITE) {
    const today = new Date().toISOString().slice(0, 10);
    raw.meta = raw.meta || {};
    raw.meta.version = '3.1.0';
    raw.meta.schemaVersion = '1.3';
    raw.meta.updatedAt = today;
    fs.writeFileSync(policiesPath, JSON.stringify(raw, null, 2) + '\n', 'utf8');
    const banner = '/* 本文件由 tools/tag-topics.js 根据 data/topics.json 自动生成，请勿手工编辑。 */\n';
    fs.writeFileSync(topicsJsPath, banner + 'window.TOPIC_DICTIONARY = ' + JSON.stringify(topics, null, 2) + ';\n', 'utf8');
    console.log('\n已写入 data/policies.json（' + list.length + ' 条）与 data/topics.js');
  } else {
    console.log('\n预览模式：未写入文件。加 --write 执行写入。');
  }
}

if (require.main === module) main();

module.exports = { loadDefs, makeTagger, tagPolicy, defs };

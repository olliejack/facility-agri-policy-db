/* =============================================================
   province.js — V4.1 省份政策页
   分组口径：现行有效 / 征求意见稿·尚未生效 / 已修订·已废止·已失效
   核验状态独立提示，不改变有效性分组（待核验不再混入征求意见稿）
   ============================================================= */
(function () {
  'use strict';

  function esc(s) { return window.U.escapeHtml(s); }
  function fmt(s) { return s ? s.replace(/-/g, '.') : '—'; }

  var root = document.getElementById('prov-root');
  var params = new URLSearchParams(location.search);
  var code = params.get('code') || '';
  var meta = (window.PROVINCES_DATA && window.PROVINCES_DATA.provinces || []).find(function (x) { return x.adcode === code; });

  function attachmentsHtml(p) {
    return (p.attachments || []).map(function (a) {
      return '<a href="' + esc(a.url) + '" target="_blank" rel="noopener noreferrer">附件：' + esc(a.name) + ' ↓</a>';
    }).join('');
  }

  function item(p) {
    return '<article class="prov-item">' +
      '<div class="badge-row">' + window.U.badges(p, false) + '</div>' +
      '<h3><a href="detail.html?id=' + encodeURIComponent(p.id) + '">' + esc(p.title) + '</a></h3>' +
      '<div class="prov-meta">' +
        '<span>' + esc(p.agency) + '</span>' +
        '<span class="mono">' + esc(p.docNumber) + '</span>' +
        '<span>发布 ' + fmt(p.publishDate) + '</span>' +
        '<span>实施 ' + fmt(p.effectiveDate) + '</span>' +
        (p.expiryDate ? '<span>失效 ' + fmt(p.expiryDate) + '</span>' : '') +
        (p.sourceUrl ? '<a href="' + esc(p.sourceUrl) + '" target="_blank" rel="noopener noreferrer">官方原文 ↗</a>' : '') +
        attachmentsHtml(p) +
      '</div>' +
    '</article>';
  }

  function group(title, note, list) {
    if (!list.length) return '';
    return '<section class="prov-group">' +
      '<h2>' + title + ' <em>' + list.length + ' 条</em>' + (note ? '<small>' + note + '</small>' : '') + '</h2>' +
      '<div class="prov-list">' + list.map(item).join('') + '</div>' +
    '</section>';
  }

  function pendingBlock(list) {
    var html = '<section class="prov-group prov-verify-group">' +
      '<h2>待核实提示 <em>' + list.length + ' 条</em><small>独立提示，不改变上述有效性分组</small></h2>';
    if (!list.length) {
      html += '<p class="prov-note prov-note-ok">本地区全部记录均已完成官方来源核验。</p>';
    } else {
      html += '<p class="prov-note">以下记录的来源核验尚未完成（部分核实 / 待核实 / 存疑），其有效性仍按原文标注，不因核验状态改变；引用前请核对发文机关官网原文。</p>' +
        '<div class="prov-list">' + list.map(item).join('') + '</div>';
    }
    return html + '</section>';
  }

  function render(data) {
    if (!meta) {
      root.innerHTML = '<div class="prov-empty">未识别省份代码「' + esc(code) + '」。<a href="index.html">返回全国政策地图</a></div>';
      return;
    }
    var all = data.policies.filter(function (p) { return p.province === meta.name; });
    document.title = meta.name + '政策｜中国设施农业政策数据库';

    var effective = all.filter(function (p) { return p.validity === 'effective'; });
    var pending = all.filter(function (p) { return p.validity === 'pending_effective'; });
    var historical = all.filter(function (p) { return ['amended', 'repealed', 'expired'].indexOf(p.validity) >= 0; });
    var needsVerify = all.filter(function (p) { return p.verificationStatus && p.verificationStatus !== 'verified'; });

    var html = '<a class="prov-back" href="index.html">← 返回全国政策地图</a>' +
      '<div class="prov-head">' +
        '<h1>' + esc(meta.name) + '</h1>' +
        '<p>' + esc(meta.nameEn || '') + '</p>' +
        '<div class="prov-stats">' +
          '<span>共 <b>' + all.length + '</b> 条</span>' +
          '<span>现行有效 <b>' + effective.length + '</b></span>' +
          '<span>尚未生效 <b>' + pending.length + '</b></span>' +
          '<span>历史失效 <b>' + historical.length + '</b></span>' +
          '<span>待核验 <b>' + needsVerify.length + '</b></span>' +
        '</div>' +
        '<p class="prov-links"><a href="policies.html?province=' + encodeURIComponent(meta.name) + '">在政策查询中查看该地区 →</a></p>' +
      '</div>';

    if (!all.length) {
      html += '<p class="prov-empty">本站暂未收录该地区政策资料（不代表该地区没有相关政策）。<a href="policies.html">前往政策查询</a></p>';
    } else {
      html += group('现行有效政策', '', effective);
      html += group('征求意见稿 / 尚未生效', '尚未生效，不能作为审批或备案依据', pending);
      html += group('已修订 / 已废止 / 已失效', '仅供政策沿革参考，不能作为现行审批依据', historical);
      html += pendingBlock(needsVerify);
    }
    root.innerHTML = html;
    if (window.U && U.fillMetaUpdated) U.fillMetaUpdated(data.meta);
  }

  function renderError(err) {
    root.innerHTML = '<div class="prov-empty">政策数据加载失败：' + esc(err.message || '未知错误') +
      ' <button type="button" class="p-btn" id="prov-retry">重试</button></div>';
    var btn = document.getElementById('prov-retry');
    if (btn) btn.addEventListener('click', function () {
      root.innerHTML = '<p class="prov-empty">正在载入政策数据…</p>';
      load();
    });
  }

  function load() {
    window.PolicyData.load().then(render).catch(renderError);
  }

  document.addEventListener('DOMContentLoaded', load);
})();

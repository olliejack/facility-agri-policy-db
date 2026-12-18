/* =============================================================
   home.js — V4.0 首页数据与交互
   统计数字、最新动态、数据概览全部由 data/policies.json 实时计算
   ============================================================= */
(function () {
  'use strict';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmt(iso) { return iso ? iso.replace(/-/g, '.') : '—'; }
  function validityLabel(v) {
    return { effective: '现行有效', pending_effective: '尚未生效', expired: '已失效', repealed: '已废止', amended: '已修订' }[v] || v || '—';
  }
  function validityKey(v) {
    return { effective: 'effective', pending_effective: 'pending', expired: 'expired', repealed: 'repealed', amended: 'amended' }[v] || 'effective';
  }

  function renderStats(policies) {
    var el = document.getElementById('v4-stats');
    if (!el) return;
    var total = policies.length;
    var effective = policies.filter(function (p) { return p.validity === 'effective'; }).length;
    var covered = {};
    policies.forEach(function (p) { if (p.province && p.province !== '全国') covered[p.province] = 1; });
    var values = [total, effective, Object.keys(covered).length];
    var statEls = el.querySelectorAll('.v4-stat strong');
    statEls.forEach(function (s, i) { s.textContent = values[i]; });
    el.setAttribute('data-loaded', '1');
  }

  function renderLatest(policies) {
    var ul = document.getElementById('v4-latest');
    if (!ul) return;
    var latest = policies.slice().sort(function (a, b) {
      return String(b.publishDate || '').localeCompare(String(a.publishDate || ''));
    }).slice(0, 5);
    if (!latest.length) {
      ul.innerHTML = '<li class="v4-empty">暂无政策数据</li>';
      return;
    }
    ul.innerHTML = latest.map(function (p) {
      return '<li>' +
        '<time datetime="' + esc(p.publishDate) + '">' + fmt(p.publishDate) + '</time>' +
        '<div class="v4-latest-body">' +
          '<div class="v4-latest-meta"><span class="v4-latest-prov">' + esc(p.regionLabel || p.province) + '</span>' +
          '<span class="v4-latest-status v4-status-' + validityKey(p.validity) + '">' + esc(validityLabel(p.validity)) + '</span></div>' +
          '<a class="v4-latest-title" href="detail.html?id=' + encodeURIComponent(p.id) + '">' + esc(p.title) + '</a>' +
        '</div>' +
      '</li>';
    }).join('');
  }

  function renderOverview(policies, meta) {
    var box = document.getElementById('v4-overview-grid');
    if (!box) return;
    var levels = [
      { key: 'national', label: '国家级政策', desc: '部委发布的全国性政策' },
      { key: 'province', label: '省级政策', desc: '各省区市实施细则与保障政策' },
      { key: 'local', label: '市县政策', desc: '地市、区县层面的操作细则' }
    ];
    box.innerHTML = levels.map(function (l) {
      var n = policies.filter(function (p) { return p.level === l.key; }).length;
      return '<div class="v4-overview-card">' +
        '<strong>' + n + '</strong><span>' + l.label + '</span><small>' + l.desc + '</small>' +
      '</div>';
    }).join('');

    var up = document.getElementById('v4-updated');
    if (up && meta && meta.updatedAt) up.textContent = '最后更新：' + meta.updatedAt;
  }

  function renderError(err) {
    var msg = esc(err.message || '未知错误');
    var st = document.getElementById('v4-stats');
    if (st) st.innerHTML = '<p class="v4-error">统计加载失败：' + msg + '</p>';
    var ul = document.getElementById('v4-latest');
    if (ul) ul.innerHTML = '<li class="v4-error">政策数据加载失败：' + msg + '</li>';
    var box = document.getElementById('v4-overview-grid');
    if (box) box.innerHTML = '<p class="v4-error">数据概览加载失败：' + msg + '</p>';
  }

  document.addEventListener('DOMContentLoaded', function () {
    PolicyData.load()
      .then(function (data) {
        renderStats(data.policies);
        renderLatest(data.policies);
        renderOverview(data.policies, data.meta);
        if (window.MapView) window.MapView.init(data.policies);
      })
      .catch(renderError);
  });
})();

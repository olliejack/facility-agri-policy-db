/* =============================================================
   home.js — V4.1 首页数据与交互
   统计数字、最新动态、数据状态概览全部由 data/policies.json 经 PolicyStats 实时计算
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
  function pct(part, total) {
    if (!total) return '0%';
    return Math.round((part / total) * 100) + '%';
  }

  function renderStats(s) {
    var el = document.getElementById('v4-stats');
    if (!el) return;
    var values = [s.total, s.effective, s.coveredCount];
    var statEls = el.querySelectorAll('.v4-stat strong');
    statEls.forEach(function (node, i) { node.textContent = values[i]; });
    el.setAttribute('data-loaded', '1');
  }

  function renderLatest(policies) {
    var ul = document.getElementById('v4-latest');
    if (!ul) return;
    var latest = policies.filter(function (p) { return !!p.publishDate; })
      .sort(function (a, b) { return String(b.publishDate).localeCompare(String(a.publishDate)); })
      .slice(0, 5);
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

  function renderOverview(s) {
    var box = document.getElementById('v4-overview-grid');
    if (!box) return;
    var cards = [
      {
        n: s.total, label: '政策总数',
        desc: '国家级 ' + s.byLevel.national + ' · 省级 ' + s.byLevel.province + ' · 市县级 ' + s.byLevel.local
      },
      {
        n: s.effective, label: '现行有效',
        desc: '占全部记录 ' + pct(s.effective, s.total) + '，可作为现行政策检索'
      },
      {
        n: s.pending, label: '征求意见 / 尚未生效',
        desc: '草案阶段，不能作为审批或备案依据'
      },
      {
        n: s.historical, label: '历史失效',
        desc: '已修订 ' + s.amended + ' · 已废止 ' + s.repealed + ' · 已失效 ' + s.expired + '，仅供沿革参考'
      },
      {
        n: s.verified, label: '已核实',
        desc: '已核对发文机关官网原文或政府公报，占 ' + pct(s.verified, s.total)
      },
      {
        n: s.needsVerify, label: '待核验',
        desc: '部分核实 ' + s.partial + ' · 待核实 ' + s.pendingVerify + ' · 存疑 ' + s.disputed + '，引用前须自行核对'
      }
    ];
    box.innerHTML = cards.map(function (c) {
      return '<div class="v4-overview-card">' +
        '<strong>' + c.n + '</strong><span>' + esc(c.label) + '</span><small>' + esc(c.desc) + '</small>' +
      '</div>';
    }).join('');

    var notes = document.getElementById('v4-overview-notes');
    if (notes) {
      notes.innerHTML =
        '<span><b>地区覆盖：</b>' + s.coveredCount + ' / ' + s.mainlandTotal + ' 个大陆省级行政区（全国级政策不计入；省级政策涉及 ' + s.provincialLevelCount + ' 个省级地区）</span>' +
        '<span><b>统计口径：</b>政策层级、有效性、核验状态三套字段相互独立；核验状态不改变有效性归类</span>' +
        '<span><b>数据库更新时间：</b>' + esc(s.updatedAt || '—') + '（数据版本 ' + esc(s.dataVersion || '—') + '，不代表每条政策的核验日期）</span>';
    }
  }

  function renderError(err) {
    var msg = esc(err.message || '未知错误');
    var retry = '<button type="button" class="v4-retry" onclick="location.reload()">重新加载</button>';
    var st = document.getElementById('v4-stats');
    if (st) st.innerHTML = '<p class="v4-error">统计加载失败：' + msg + ' ' + retry + '</p>';
    var ul = document.getElementById('v4-latest');
    if (ul) ul.innerHTML = '<li class="v4-error">政策数据加载失败：' + msg + ' ' + retry + '</li>';
    var box = document.getElementById('v4-overview-grid');
    if (box) box.innerHTML = '<p class="v4-error">数据概览加载失败：' + msg + ' ' + retry + '</p>';
    var notes = document.getElementById('v4-overview-notes');
    if (notes) notes.innerHTML = '';
  }

  document.addEventListener('DOMContentLoaded', function () {
    PolicyData.load()
      .then(function (data) {
        var s = window.PolicyStats.compute(data.policies, data.meta);
        renderStats(s);
        renderLatest(data.policies);
        renderOverview(s);
        if (window.U && U.fillMetaUpdated) U.fillMetaUpdated(data.meta);
        if (window.MapView) window.MapView.init(data.policies);
      })
      .catch(renderError);
  });
})();

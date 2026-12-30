/* =============================================================
   home.js — V4.1 Sprint 2 首页数据与交互
   统计数字 / 数据状态概览 / 专题入口 / 最新动态三栏 / 地图
   全部由 data/policies.json + data/topics.json 实时计算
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

  var state = { policies: [], meta: {}, stats: null };

  /* ---------- Hero 统计 ---------- */
  function renderStats(s) {
    var el = document.getElementById('v4-stats');
    if (!el) return;
    var values = [s.total, s.effective, s.coveredCount];
    el.querySelectorAll('.v4-stat strong').forEach(function (node, i) { node.textContent = values[i]; });
    el.setAttribute('data-loaded', '1');
  }

  /* ---------- 专题检索入口（设施类型 / 土地属性 / 建设内容） ---------- */
  function renderTopics(dict) {
    var box = document.getElementById('v4-topic-groups');
    if (!box) return;
    var groups = (dict && dict.groups || []).filter(function (g) { return g.id !== 'management'; });
    if (!groups.length) {
      box.innerHTML = '<p class="v4-error">专题标签字典未加载。</p>';
      return;
    }
    box.innerHTML = groups.map(function (g) {
      return '<div class="v4-topic-group">' +
        '<h3 class="v4-topic-title">' + esc(g.label) + '</h3>' +
        '<div class="v4-topic-grid">' +
          g.items.map(function (it) {
            return '<a class="v4-topic-link" href="policies.html?q=' + encodeURIComponent(it.query || it.label) + '">' + esc(it.label) + '</a>';
          }).join('') +
        '</div>' +
      '</div>';
    }).join('');
  }

  /* ---------- 最新动态：最新发布 / 征求意见 / 政策变化 / 最近收录 ---------- */
  /* 政策变化：只列政策事件（修订、废止、失效），不含「本站收录」这类站点维护事件 */
  function eventList() {
    var events = [];
    state.policies.forEach(function (p) {
      (p.revisionHistory || []).forEach(function (r) {
        if (r && r.date) events.push({ date: r.date, type: '修订', cls: 'amended', id: p.id, region: p.regionLabel || p.province, title: p.title, desc: r.summary || '' });
      });
      if (['amended', 'repealed', 'expired'].indexOf(p.validity) >= 0 && p.expiryDate) {
        events.push({
          date: p.expiryDate, type: validityLabel(p.validity), cls: validityKey(p.validity), id: p.id,
          region: p.regionLabel || p.province, title: p.title,
          desc: '失效日期 ' + fmt(p.expiryDate) + '，仅供政策沿革参考'
        });
      }
    });
    events.sort(function (a, b) {
      return String(b.date).localeCompare(String(a.date)) || String(a.id).localeCompare(String(b.id));
    });
    return events;
  }

  /* 最近收录：只列「发布后 30 天内即被本站收录」的新发布政策，补录的旧文件不算 */
  function recentCollected() {
    var DAY = 86400000;
    function gapDays(p) {
      if (!p.collectedDate || !p.publishDate) return Infinity;
      var c = Date.parse(p.collectedDate + 'T00:00:00Z');
      var d = Date.parse(p.publishDate + 'T00:00:00Z');
      if (isNaN(c) || isNaN(d)) return Infinity;
      return Math.round((c - d) / DAY);
    }
    return state.policies.filter(function (p) {
      var g = gapDays(p);
      return g >= 0 && g <= 30;
    }).sort(function (a, b) {
      return String(b.collectedDate).localeCompare(String(a.collectedDate)) || String(b.publishDate).localeCompare(String(a.publishDate)) || String(a.id).localeCompare(String(b.id));
    });
  }

  function renderLatestTab(tab) {
    var box = document.getElementById('v4-latest-panel');
    var note = document.getElementById('v4-latest-note');
    if (!box) return;
    var html = '';

    if (tab === 'publish') {
      var latest = state.policies.filter(function (p) { return !!p.publishDate; })
        .sort(function (a, b) { return String(b.publishDate).localeCompare(String(a.publishDate)); })
        .slice(0, 5);
      html = latest.length ? latest.map(function (p) {
        return '<li>' +
          '<time datetime="' + esc(p.publishDate) + '">' + fmt(p.publishDate) + '</time>' +
          '<div class="v4-latest-body">' +
            '<div class="v4-latest-meta"><span class="v4-latest-prov">' + esc(p.regionLabel || p.province) + '</span>' +
            '<span class="v4-latest-status v4-status-' + validityKey(p.validity) + '">' + esc(validityLabel(p.validity)) + '</span></div>' +
            '<a class="v4-latest-title" href="detail.html?id=' + encodeURIComponent(p.id) + '">' + esc(p.title) + '</a>' +
          '</div>' +
        '</li>';
      }).join('') : '<li class="v4-empty">暂无政策数据</li>';
      if (note) note.textContent = '按文件发布日期倒序，仅展示有可靠发布日期的记录。';
    } else if (tab === 'draft') {
      var drafts = state.policies.filter(function (p) { return p.status === '征求意见稿' || p.validity === 'pending_effective'; })
        .sort(function (a, b) { return String(b.publishDate || '').localeCompare(String(a.publishDate || '')); });
      html = drafts.length ? drafts.map(function (p) {
        var deadline = p.commentDeadline
          ? '意见征集截止：' + fmt(p.commentDeadline)
          : '意见征集截止日期：数据库未收录，以官方公告为准';
        return '<li>' +
          '<time datetime="' + esc(p.publishDate) + '">' + fmt(p.publishDate) + '</time>' +
          '<div class="v4-latest-body">' +
            '<div class="v4-latest-meta"><span class="v4-latest-prov">' + esc(p.regionLabel || p.province) + '</span>' +
            '<span class="v4-latest-status v4-status-pending">征求意见稿 · 尚未生效</span></div>' +
            '<a class="v4-latest-title" href="detail.html?id=' + encodeURIComponent(p.id) + '">' + esc(p.title) + '</a>' +
            '<small class="v4-latest-extra">' + esc(deadline) + '</small>' +
          '</div>' +
        '</li>';
      }).join('') : '<li class="v4-empty">暂无征求意见稿</li>';
      if (note) note.textContent = '征求意见稿尚未生效，仅作政策趋势参考，不能作为审批或备案依据。';
    } else if (tab === 'collected') {
      var fresh = recentCollected().slice(0, 6);
      html = fresh.length ? fresh.map(function (p) {
        return '<li>' +
          '<time datetime="' + esc(p.collectedDate) + '">' + fmt(p.collectedDate) + '</time>' +
          '<div class="v4-latest-body">' +
            '<div class="v4-latest-meta"><span class="v4-latest-prov">' + esc(p.regionLabel || p.province) + '</span>' +
            '<span class="v4-latest-status v4-event-collected">发布 ' + fmt(p.publishDate) + '</span></div>' +
            '<a class="v4-latest-title" href="detail.html?id=' + encodeURIComponent(p.id) + '">' + esc(p.title) + '</a>' +
          '</div>' +
        '</li>';
      }).join('') : '<li class="v4-empty">近期暂无新发布政策被收录</li>';
      if (note) note.textContent = '左侧日期为本站收录日期；仅列发布日期与收录日期相差 30 天以内的新发布政策，补录的旧文件不在此展示。';
    } else {
      var events = eventList().slice(0, 6);
      html = events.length ? events.map(function (e) {
        return '<li>' +
          '<time datetime="' + esc(e.date) + '">' + fmt(e.date) + '</time>' +
          '<div class="v4-latest-body">' +
            '<div class="v4-latest-meta"><span class="v4-latest-prov">' + esc(e.region) + '</span>' +
            '<span class="v4-latest-status v4-event-' + esc(e.cls) + '">' + esc(e.type) + '</span></div>' +
            '<a class="v4-latest-title" href="detail.html?id=' + encodeURIComponent(e.id) + '">' + esc(e.title) + '</a>' +
            (e.desc ? '<small class="v4-latest-extra">' + esc(e.desc) + '</small>' : '') +
          '</div>' +
        '</li>';
      }).join('') : '<li class="v4-empty">暂无政策变化记录</li>';
      if (note) note.textContent = '仅列政策修订、废止与有效期届满/失效，按政策事件日期倒序；不含本站收录日期（收录日期见各政策详情页）。';
    }
    box.innerHTML = '<ul class="v4-latest-list">' + html + '</ul>';
  }

  function bindTabs() {
    var tabs = document.querySelectorAll('.v4-tab');
    Array.prototype.slice.call(tabs).forEach(function (btn) {
      btn.addEventListener('click', function () {
        Array.prototype.slice.call(tabs).forEach(function (b) {
          var on = b === btn;
          b.classList.toggle('is-active', on);
          b.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        renderLatestTab(btn.getAttribute('data-tab'));
      });
    });
  }

  /* ---------- 数据状态概览 ---------- */
  function renderOverview(s) {
    var box = document.getElementById('v4-overview-grid');
    if (!box) return;
    var cards = [
      { n: s.total, label: '政策总数', desc: '国家级 ' + s.byLevel.national + ' · 省级 ' + s.byLevel.province + ' · 市县级 ' + s.byLevel.local },
      { n: s.effective, label: '现行有效', desc: '占全部记录 ' + pct(s.effective, s.total) + '，可作为现行政策检索' },
      { n: s.pending, label: '征求意见 / 尚未生效', desc: '草案阶段，不能作为审批或备案依据' },
      { n: s.historical, label: '历史失效', desc: '已修订 ' + s.amended + ' · 已废止 ' + s.repealed + ' · 已失效 ' + s.expired + '，仅供沿革参考' },
      { n: s.verified, label: '已核实', desc: '已核对发文机关官网原文或政府公报，占 ' + pct(s.verified, s.total) },
      { n: s.needsVerify, label: '待核验', desc: '部分核实 ' + s.partial + ' · 待核实 ' + s.pendingVerify + ' · 存疑 ' + s.disputed + '，引用前须自行核对' }
    ];
    box.innerHTML = cards.map(function (c) {
      return '<div class="v4-overview-card">' +
        '<strong>' + c.n + '</strong><span>' + esc(c.label) + '</span><small>' + esc(c.desc) + '</small>' +
      '</div>';
    }).join('');

    var notes = document.getElementById('v4-overview-notes');
    if (notes) {
      notes.innerHTML =
        '<span><b>地区覆盖：</b>' + s.coveredCount + ' / ' + s.mainlandTotal + ' 个大陆省级行政区（全国级政策不计入；省级政策涉及 ' + s.provincialLevelCount + ' 个省级地区；港澳台不纳入大陆统计口径）</span>' +
        '<span><b>统计口径：</b>政策层级、有效性、核验状态三套字段相互独立；核验状态不改变有效性归类</span>' +
        '<span><b>数据库更新时间：</b>' + esc(s.updatedAt || '—') + '（数据版本 ' + esc(s.dataVersion || '—') + '，不代表每条政策的核验日期）</span>';
    }
  }

  function renderError(err) {
    var msg = esc(err.message || '未知错误');
    var retry = '<button type="button" class="v4-retry" onclick="location.reload()">重新加载</button>';
    var st = document.getElementById('v4-stats');
    if (st) st.innerHTML = '<p class="v4-error">统计加载失败：' + msg + ' ' + retry + '</p>';
    var panel = document.getElementById('v4-latest-panel');
    if (panel) panel.innerHTML = '<p class="v4-error">政策数据加载失败：' + msg + ' ' + retry + '</p>';
    var box = document.getElementById('v4-overview-grid');
    if (box) box.innerHTML = '<p class="v4-error">数据概览加载失败：' + msg + ' ' + retry + '</p>';
    var notes = document.getElementById('v4-overview-notes');
    if (notes) notes.innerHTML = '';
    var tg = document.getElementById('v4-topic-groups');
    if (tg) tg.innerHTML = '<p class="v4-error">专题入口加载失败：' + msg + '</p>';
  }

  /* 首页内容由 JS 异步渲染，锚点需在渲染后再滚一次，否则会停在页面中段 */
  function scrollToHash() {
    var hash = window.location.hash;
    if (!hash || hash.length < 2) return;
    var target = null;
    try { target = document.querySelector(hash); } catch (e) { return; }
    if (target) window.requestAnimationFrame(function () { target.scrollIntoView({ behavior: 'auto', block: 'start' }); });
  }

  document.addEventListener('DOMContentLoaded', function () {
    bindTabs();
    renderTopics(window.TOPIC_DICTIONARY);
    PolicyData.load()
      .then(function (data) {
        state.policies = data.policies;
        state.meta = data.meta;
        var s = window.PolicyStats.compute(data.policies, data.meta);
        state.stats = s;
        renderStats(s);
        renderLatestTab('publish');
        renderOverview(s);
        if (window.U && U.fillMetaUpdated) U.fillMetaUpdated(data.meta);
        if (window.MapView) window.MapView.init(data.policies);
        scrollToHash();
      })
      .catch(renderError);
  });
})();

/* =============================================================
   app.js — 首页：关键词检索、多维筛选、结果列表渲染
   V1.3：筛选与页码写回地址栏；列表分页（每页 PAGE_SIZE 条）
   V2.0：接入真实政策数据集（14 条国家/省级政策），文案口径改为正式数据版
   V2.1：数据集扩至 20 条（新增省级 3 条、市县级 3 条），市县层级首次有数据
   V2.2：不再收录已失效政策（8 条归档），现行政策 13 条；补录上海 2026-11-19 征求意见稿
   V3.0：扩展至全国 20 个省级行政区共 36 条，失效政策重新收录并明确标注；本地资料 + 网络检索补充
   ============================================================= */
(function () {
  'use strict';

  /* ---------- 状态 ---------- */
  var state = { q: '', level: '', province: '', type: '', year: '', status: '', validity: '', verify: '', page: 1 };

  var ALL = [];
  var els = {};

  /* 每页条数 */
  var PAGE_SIZE = 8;
  /* 需要同步到地址栏的检索与筛选参数（page 单独处理：仅大于 1 时写入） */
  var URL_KEYS = ['q', 'level', 'province', 'type', 'year', 'status', 'validity', 'verify'];
  /* 记录最近一次列表地址，供详情页「返回检索结果」还原筛选与页码 */
  var LIST_STORAGE_KEY = 'fapd:lastListUrl';

  /* 筛选项配置：key 对应 state 字段；labelOf 用于把枚举值显示为中文；order 固定排列顺序 */
  var FACETS = [
    { key: 'province', title: '政策地区', allLabel: '全部地区', valueOf: function (p) { return p.province; } },
    { key: 'type', title: '政策类型', allLabel: '全部类型', valueOf: function (p) { return p.policyType; } },
    { key: 'year', title: '发布时间', allLabel: '全部年份', valueOf: function (p) { return (p.publishDate || '').slice(0, 4); } },
    { key: 'status', title: '文件状态', allLabel: '全部状态', valueOf: function (p) { return p.status; } },
    {
      key: 'validity', title: '政策有效性', allLabel: '全部有效性',
      valueOf: function (p) { return p.validity; },
      labelOf: function (v) { return U.VALIDITY_LABEL[v] || v; },
      order: ['effective', 'pending_effective', 'amended', 'repealed', 'expired']
    },
    {
      key: 'verify', title: '来源核验', allLabel: '全部核验状态',
      valueOf: function (p) { return p.verificationStatus; },
      labelOf: function (v) { return U.VERIFY_LABEL[v] || v; },
      order: ['verified', 'partial', 'pending', 'disputed']
    }
  ];

  var FILTER_KEYS = ['level', 'province', 'type', 'year', 'status', 'validity', 'verify'];

  /* ---------- 启动 ---------- */
  document.addEventListener('DOMContentLoaded', function () {
    els.list = document.getElementById('policy-list');
    els.count = document.getElementById('result-count');
    els.title = document.getElementById('result-title');
    els.sub = document.getElementById('result-sub');
    els.facets = document.getElementById('facets');
    els.input = document.getElementById('search-input');
    els.form = document.getElementById('search-form');
    els.clear = document.getElementById('clear-filters');
    els.activeFilters = document.getElementById('active-filters');
    els.heroStats = document.getElementById('hero-stats');
    els.filterToggle = document.getElementById('filter-toggle');
    els.filterBadge = document.getElementById('filter-badge');
    els.filterNote = document.getElementById('filter-note');
    els.facetPanel = document.getElementById('facet-panel');
    els.pager = document.getElementById('pagination');

    readUrlParams();
    bindEvents();

    PolicyData.load()
      .then(function (data) {
        ALL = data.policies;
        fillMeta(data.meta);
        U.syncDemoNotice(data.meta);
        render();
      })
      .catch(function (err) {
        els.list.innerHTML =
          '<div class="error-box"><h3>数据加载失败</h3><p>' + U.escapeHtml(err.message) +
          '</p><p>请确认 <code>data/policies.js</code> 与本页面在同一项目目录下，或改用本地服务器方式运行（见 README）。</p></div>';
      });
  });

  /** 支持通过 URL 参数带入筛选条件与页码，例如 index.html?level=province&page=2 */
  function readUrlParams() {
    var params = new URLSearchParams(window.location.search);
    FILTER_KEYS.concat(['q']).forEach(function (key) {
      var value = params.get(key);
      if (value) state[key] = value;
    });
    var page = parseInt(params.get('page'), 10);
    if (page > 1) state.page = page;
    if (state.q && els.input) els.input.value = state.q;
  }

  /** 把当前检索、筛选与页码序列化为查询串；默认状态返回空串 */
  function buildQueryString() {
    var params = new URLSearchParams();
    URL_KEYS.forEach(function (key) {
      if (state[key]) params.set(key, state[key]);
    });
    if (state.page > 1) params.set('page', String(state.page));
    var qs = params.toString();
    return qs ? '?' + qs : '';
  }

  /** 把当前状态写回地址栏（replaceState，不产生浏览历史）；刷新或复制链接可还原同一视图 */
  function syncUrl() {
    var url = window.location.pathname + buildQueryString() + window.location.hash;
    try {
      window.history.replaceState(null, '', url);
    } catch (e) {
      // 少数浏览器在 file:// 下禁止改写地址：忽略即可，检索与筛选本身不受影响
    }
  }

  function rememberListUrl() {
    try {
      window.sessionStorage.setItem(LIST_STORAGE_KEY, 'index.html' + buildQueryString());
    } catch (e) { /* 隐私模式等场景下 sessionStorage 不可用，忽略 */ }
  }

  function fillMeta(meta) {
    var total = ALL.length;
    var provinces = {};
    ALL.forEach(function (p) { if (p.province && p.province !== '全国') provinces[p.province] = 1; });

    var newest = ALL.length ? U.formatDate(ALL[0].publishDate) : '—';
    els.heroStats.innerHTML =
      '已收录 <b>' + total + '</b> 条政策 · 覆盖 <b>' + Object.keys(provinces).length + '</b> 个省级行政区 · 最近更新 <b>' + U.escapeHtml(newest) + '</b>';

    var footerCount = document.getElementById('footer-count');
    var footerVersion = document.getElementById('footer-version');
    var footerUpdated = document.getElementById('footer-updated');
    var footerDemo = document.getElementById('footer-demo-note');
    if (footerCount) footerCount.textContent = total;
    if (footerVersion) footerVersion.textContent = meta.version || '—';
    if (footerUpdated) footerUpdated.textContent = meta.updatedAt || '—';
    if (footerDemo) footerDemo.textContent = meta.isDemo === true ? '（全部为演示数据）' : '（正式收录数据）';

    // 分类入口计数
    document.querySelectorAll('[data-count-level]').forEach(function (node) {
      var level = node.getAttribute('data-count-level');
      node.textContent = ALL.filter(function (p) { return p.level === level; }).length;
    });
  }

  /* ---------- 事件绑定 ---------- */
  function bindEvents() {
    els.form.addEventListener('submit', function (e) {
      e.preventDefault();
      state.q = els.input.value.trim();
      state.page = 1;
      render();
    });

    // 输入即检索（防抖 200ms）
    var timer = null;
    els.input.addEventListener('input', function () {
      clearTimeout(timer);
      timer = setTimeout(function () {
        state.q = els.input.value.trim();
        state.page = 1;
        render();
      }, 200);
    });

    // 常用检索词
    document.querySelectorAll('.chip-link').forEach(function (btn) {
      btn.addEventListener('click', function () {
        els.input.value = btn.getAttribute('data-q');
        state.q = els.input.value;
        state.page = 1;
        render();
        scrollToResults();
      });
    });

    // 分类入口
    document.querySelectorAll('.entry-card').forEach(function (card) {
      card.addEventListener('click', function () {
        var level = card.getAttribute('data-level');
        state.level = (state.level === level) ? '' : level;
        state.page = 1;
        render();
        scrollToResults();
      });
    });

    // 筛选面板（事件委托）
    els.facets.addEventListener('click', function (e) {
      var item = e.target.closest('.facet-item');
      if (!item) return;
      var key = item.getAttribute('data-facet');
      var value = item.getAttribute('data-value');
      state[key] = (state[key] === value) ? '' : value;
      state.page = 1;
      render();
    });

    // 已选条件标签
    els.activeFilters.addEventListener('click', function (e) {
      var chip = e.target.closest('.active-chip');
      if (!chip) return;
      var key = chip.getAttribute('data-facet');
      if (key === 'q') {
        state.q = '';
        els.input.value = '';
      } else {
        state[key] = '';
      }
      state.page = 1;
      render();
    });

    // 清除全部
    els.clear.addEventListener('click', resetAll);

    // 空结果中的清除按钮
    els.list.addEventListener('click', function (e) {
      if (e.target.closest('[data-clear]')) resetAll();
    });

    // 分页导航
    els.pager.addEventListener('click', function (e) {
      var btn = e.target.closest('.page-btn[data-page]');
      if (!btn || btn.disabled || btn.classList.contains('is-current')) return;
      var page = parseInt(btn.getAttribute('data-page'), 10);
      if (!page || page === state.page) return;
      state.page = page;
      render();
      scrollToResults();
    });

    // 移动端筛选开关
    els.filterToggle.addEventListener('click', function () {
      var open = els.facetPanel.classList.toggle('is-open');
      els.filterToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  }

  function resetAll() {
    state.q = ''; state.level = ''; state.province = ''; state.type = ''; state.year = ''; state.status = '';
    state.validity = ''; state.verify = ''; state.page = 1;
    els.input.value = '';
    render();
  }

  function scrollToResults() {
    var target = document.getElementById('results');
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* ---------- 筛选与渲染 ---------- */
  function getFiltered() {
    var terms = U.splitTerms(state.q);

    return ALL.filter(function (p) {
      if (state.level && p.level !== state.level) return false;
      if (state.province && p.province !== state.province) return false;
      if (state.type && p.policyType !== state.type) return false;
      if (state.year && String(p.publishDate || '').slice(0, 4) !== state.year) return false;
      if (state.status && p.status !== state.status) return false;
      if (state.validity && p.validity !== state.validity) return false;
      if (state.verify && p.verificationStatus !== state.verify) return false;
      if (terms.length && !terms.every(function (t) { return p._search.indexOf(t) !== -1; })) return false;
      return true;
    });
  }

  function activeCount() {
    var n = FILTER_KEYS.filter(function (k) { return state[k]; }).length;
    return n + (state.q ? 1 : 0);
  }

  function countBy(key, valueOf) {
    var map = {};
    ALL.forEach(function (p) {
      var v = valueOf(p);
      if (!v) return;
      map[v] = (map[v] || 0) + 1;
    });
    return map;
  }

  function facetGroupHtml(facet) {
    var map = countBy(facet.key, facet.valueOf);
    var values = Object.keys(map);

    if (facet.order) {
      // 固定枚举顺序：已知值按配置顺序，未知值排在最后
      values.sort(function (a, b) {
        var ia = facet.order.indexOf(a), ib = facet.order.indexOf(b);
        if (ia === -1) ia = 99;
        if (ib === -1) ib = 99;
        return ia - ib;
      });
    } else if (facet.key === 'year') {
      values.sort(function (a, b) { return b.localeCompare(a); });
    } else if (facet.key === 'province') {
      values.sort(function (a, b) {
        if (a === '全国') return -1;
        if (b === '全国') return 1;
        return map[b] - map[a];
      });
    } else {
      values.sort(function (a, b) { return map[b] - map[a]; });
    }

    var html = '<section class="facet-group">';
    html += '<h3 class="facet-title">' + U.escapeHtml(facet.title) + '</h3>';
    html += '<div class="facet-list">';
    html += '<button type="button" class="facet-item' + (state[facet.key] ? '' : ' is-active') +
      '" data-facet="' + facet.key + '" data-value="">' + U.escapeHtml(facet.allLabel) +
      '<span class="facet-count">' + ALL.length + '</span></button>';

    values.forEach(function (v) {
      var active = state[facet.key] === v ? ' is-active' : '';
      var label = facet.labelOf ? facet.labelOf(v) : v;
      html += '<button type="button" class="facet-item' + active + '" data-facet="' + facet.key +
        '" data-value="' + U.escapeHtml(v) + '">' + U.escapeHtml(label) +
        '<span class="facet-count">' + map[v] + '</span></button>';
    });

    html += '</div></section>';
    return html;
  }

  function chipHtml(key, label, value) {
    return '<button type="button" class="active-chip" data-facet="' + key + '" data-value="' + U.escapeHtml(value) +
      '">' + U.escapeHtml(label) + '<span aria-hidden="true">×</span></button>';
  }

  function activeChipsHtml() {
    var chips = [];
    if (state.q) chips.push(chipHtml('q', '关键词：' + state.q, state.q));
    if (state.level) chips.push(chipHtml('level', '层级：' + (U.LEVEL_LABEL[state.level] || state.level), state.level));
    if (state.province) chips.push(chipHtml('province', '地区：' + state.province, state.province));
    if (state.type) chips.push(chipHtml('type', '类型：' + state.type, state.type));
    if (state.year) chips.push(chipHtml('year', '年份：' + state.year, state.year));
    if (state.status) chips.push(chipHtml('status', '状态：' + state.status, state.status));
    if (state.validity) chips.push(chipHtml('validity', '有效性：' + (U.VALIDITY_LABEL[state.validity] || state.validity), state.validity));
    if (state.verify) chips.push(chipHtml('verify', '核验：' + (U.VERIFY_LABEL[state.verify] || state.verify), state.verify));
    return chips.join('');
  }

  function cardHtml(p, terms) {
    var tags = p.tags.slice(0, 4).map(function (t) {
      return '<span class="tag">' + U.escapeHtml(t) + '</span>';
    }).join('');
    tags += '<span class="tag tag-region">' + U.escapeHtml(p.regionLabel) + '</span>';

    return '' +
      '<article class="policy-card">' +
        '<div class="card-top">' +
          '<div class="badge-row">' + U.badges(p, false) + '</div>' +
          '<time class="card-date" datetime="' + U.escapeHtml(p.publishDate) + '">' + U.formatDate(p.publishDate) + '</time>' +
        '</div>' +
        '<h3 class="card-title"><a href="detail.html?id=' + encodeURIComponent(p.id) + '">' +
          U.highlight(p.title, terms) + '</a></h3>' +
        '<p class="card-meta">' + U.highlight(p.agency, terms) + ' · ' + U.highlight(p.docNumber, terms) + '</p>' +
        '<p class="card-summary">' + U.highlight(p.summary, terms) + '</p>' +
        '<div class="card-foot">' +
          '<div class="tag-row">' + tags + '</div>' +
          '<a class="card-link" href="detail.html?id=' + encodeURIComponent(p.id) + '">查看详情<span aria-hidden="true">→</span></a>' +
        '</div>' +
      '</article>';
  }

  function emptyHtml() {
    return '' +
      '<div class="empty-state">' +
        '<div class="empty-icon" aria-hidden="true">' +
          '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">' +
            '<circle cx="11" cy="11" r="7"></circle><path d="M20 20l-4.2-4.2"></path>' +
          '</svg>' +
        '</div>' +
        '<h3>未找到匹配的政策</h3>' +
        '<p>请尝试更换关键词，或减少筛选条件。</p>' +
        '<button type="button" class="btn btn-outline" data-clear>清除全部筛选</button>' +
      '</div>';
  }

  /** 页码序列：页数多时用省略号收拢中间页码 */
  function pageNumbers(totalPages, current) {
    if (totalPages <= 7) {
      var all = [];
      for (var i = 1; i <= totalPages; i++) all.push(i);
      return all;
    }
    var pages = [1];
    var left = Math.max(2, current - 1);
    var right = Math.min(totalPages - 1, current + 1);
    if (left > 2) pages.push('…');
    for (var j = left; j <= right; j++) pages.push(j);
    if (right < totalPages - 1) pages.push('…');
    pages.push(totalPages);
    return pages;
  }

  function paginationHtml(total, totalPages, start) {
    if (totalPages <= 1) return '';
    var cur = state.page;
    var end = Math.min(start + PAGE_SIZE, total);
    var range = (start + 1 === end) ? ('第 ' + end + ' 条') : ('第 ' + (start + 1) + '–' + end + ' 条');
    var html = '<p class="page-info">' + range + '，共 ' + total + ' 条 · 第 ' + cur + ' / ' + totalPages + ' 页</p>';
    html += '<div class="page-controls">';
    html += '<button type="button" class="page-btn page-nav" data-page="' + (cur - 1) + '"' + (cur <= 1 ? ' disabled' : '') + '>上一页</button>';
    pageNumbers(totalPages, cur).forEach(function (n) {
      if (n === '…') {
        html += '<span class="page-ellipsis" aria-hidden="true">…</span>';
      } else if (n === cur) {
        html += '<span class="page-btn is-current" aria-current="page" aria-label="第 ' + n + ' 页">' + n + '</span>';
      } else {
        html += '<button type="button" class="page-btn" data-page="' + n + '" aria-label="第 ' + n + ' 页">' + n + '</button>';
      }
    });
    html += '<button type="button" class="page-btn page-nav" data-page="' + (cur + 1) + '"' + (cur >= totalPages ? ' disabled' : '') + '>下一页</button>';
    html += '</div>';
    return html;
  }

  function render() {
    var terms = U.splitTerms(state.q);
    var list = getFiltered();
    var total = list.length;
    var count = activeCount();

    // 页码越界（如手动改地址栏）时收敛到有效范围
    var totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    if (state.page > totalPages) state.page = totalPages;
    if (state.page < 1) state.page = 1;
    var start = (state.page - 1) * PAGE_SIZE;
    var pageItems = list.slice(start, start + PAGE_SIZE);

    // 筛选项
    els.facets.innerHTML = FACETS.map(facetGroupHtml).join('');

    // 标题与计数
    var pageNote = totalPages > 1 ? '，第 ' + state.page + ' / ' + totalPages + ' 页' : '';
    els.title.textContent = count ? '检索结果' : '最新政策';
    els.sub.textContent = count
      ? '按发布时间倒序排列，共命中 ' + total + ' 条' + pageNote
      : '按发布时间倒序排列，展示全部已收录政策' + pageNote;
    els.count.textContent = '共 ' + total + ' 条';

    // 已选条件
    if (count) {
      els.activeFilters.hidden = false;
      els.activeFilters.innerHTML = activeChipsHtml();
    } else {
      els.activeFilters.hidden = true;
      els.activeFilters.innerHTML = '';
    }

    // 列表（分页）
    els.list.innerHTML = pageItems.length
      ? pageItems.map(function (p) { return cardHtml(p, terms); }).join('')
      : emptyHtml();

    // 分页导航
    els.pager.hidden = totalPages <= 1;
    els.pager.innerHTML = paginationHtml(total, totalPages, start);

    // 清除按钮 / 移动端角标
    els.clear.hidden = count === 0;
    els.filterBadge.hidden = count === 0;
    els.filterBadge.textContent = count;
    els.filterNote.textContent = '共 ' + total + ' 条' + (count ? ' · ' + count + ' 个筛选条件' : '');

    // 分类入口选中态
    document.querySelectorAll('.entry-card').forEach(function (card) {
      card.classList.toggle('is-active', card.getAttribute('data-level') === state.level);
    });

    // 地址栏同步 + 记住列表地址
    syncUrl();
    rememberListUrl();
  }
})();

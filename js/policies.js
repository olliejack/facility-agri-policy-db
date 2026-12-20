/* =============================================================
   policies.js — V4.1 政策查询页
   筛选：关键词 / 地区 / 市县 / 层级 / 类型 / 文件状态 / 有效性 / 核验状态 / 发布日期
   全部筛选条件写入 URL 参数（q, province, city, level, type, status, validity,
   verification, from, to, page），刷新或复制链接可还原；分页每页 8 条。
   ============================================================= */
(function () {
  'use strict';

  var PAGE_SIZE = 8;
  var PAGE_WINDOW = 7;
  var ALL = [];
  var cities = [];          // [{name, province}]
  var state = {};
  var els = {};

  var LEVEL_OPTIONS = [
    ['national', '国家级'],
    ['province', '省级'],
    ['local', '市县级']
  ];

  function esc(s) { return window.U.escapeHtml(s); }
  function fmt(s) { return s ? s.replace(/-/g, '.') : '—'; }
  function label(map, key) { return map[key] || key || '—'; }

  function readUrl() {
    var p = new URLSearchParams(location.search);
    return {
      q: p.get('q') || '',
      province: p.get('province') || '',
      city: p.get('city') || '',
      level: p.get('level') || '',
      type: p.get('type') || '',
      status: p.get('status') || '',
      validity: p.get('validity') || '',
      verification: p.get('verification') || p.get('verify') || '',
      from: p.get('from') || '',
      to: p.get('to') || '',
      page: Math.max(1, parseInt(p.get('page'), 10) || 1)
    };
  }

  function syncUrl() {
    var sp = new URLSearchParams();
    ['q', 'province', 'city', 'level', 'type', 'status', 'validity', 'verification', 'from', 'to'].forEach(function (k) {
      if (state[k]) sp.set(k, state[k]);
    });
    if (state.page > 1) sp.set('page', String(state.page));
    var qs = sp.toString();
    var url = 'policies.html' + (qs ? '?' + qs : '');
    try { history.replaceState(null, '', url); } catch (e) { /* file:// 下可能受限，忽略 */ }
  }

  function addOption(select, value, text) {
    var o = document.createElement('option');
    o.value = value;
    o.textContent = text;
    select.appendChild(o);
  }

  function fillStaticSelects() {
    LEVEL_OPTIONS.forEach(function (it) { addOption(els.level, it[0], it[1]); });
    Object.keys(window.U.VALIDITY_LABEL).forEach(function (k) {
      addOption(els.validity, k, window.U.VALIDITY_LABEL[k]);
    });
    ['verified', 'partial', 'pending', 'disputed'].forEach(function (k) {
      addOption(els.verification, k, window.U.VERIFY_LABEL[k]);
    });
  }

  function fillDynamicSelects() {
    var provinces = {}, types = {}, statuses = {}, cityMap = {};
    ALL.forEach(function (p) {
      if (p.province && p.province !== '全国') provinces[p.province] = 1;
      if (p.city && p.province) cityMap[p.city] = p.province;
      if (p.policyType) types[p.policyType] = 1;
      if (p.status) statuses[p.status] = 1;
    });
    var zh = function (a, b) { return a.localeCompare(b, 'zh-Hans-CN'); };

    addOption(els.province, '全国', '全国（国家级政策）');
    Object.keys(provinces).sort(zh).forEach(function (n) { addOption(els.province, n, n); });

    cities = Object.keys(cityMap).sort(zh).map(function (name) {
      return { name: name, province: cityMap[name] };
    });
    rebuildCitySelect('');

    Object.keys(types).sort(zh).forEach(function (n) { addOption(els.type, n, n); });
    Object.keys(statuses).sort(zh).forEach(function (n) { addOption(els.status, n, n); });
  }

  function rebuildCitySelect(keep) {
    var prov = els.province.value;
    els.city.innerHTML = '';
    addOption(els.city, '', '全部市县');
    cities.filter(function (c) { return !prov || prov === '全国' ? true : c.province === prov; })
      .forEach(function (c) { addOption(els.city, c.name, c.name); });
    if (keep && Array.prototype.some.call(els.city.options, function (o) { return o.value === keep; })) {
      els.city.value = keep;
    } else {
      els.city.value = '';
    }
  }

  function applyStateToInputs() {
    els.q.value = state.q;
    els.province.value = state.province;
    rebuildCitySelect(state.city);
    els.level.value = state.level;
    els.type.value = state.type;
    els.status.value = state.status;
    els.validity.value = state.validity;
    els.verification.value = state.verification;
    els.from.value = state.from;
    els.to.value = state.to;
  }

  function collectStateFromInputs() {
    state.q = els.q.value.trim();
    state.province = els.province.value;
    state.city = els.city.value;
    state.level = els.level.value;
    state.type = els.type.value;
    state.status = els.status.value;
    state.validity = els.validity.value;
    state.verification = els.verification.value;
    state.from = els.from.value;
    state.to = els.to.value;
    state.page = 1;
  }

  function searchHaystack(p) {
    return [
      p._search || '',
      window.U.LEVEL_LABEL[p.level] || '',
      window.U.VERIFY_LABEL[p.verificationStatus] || '',
      p.city || ''
    ].join(' ').toLowerCase();
  }

  function sortPolicies(list) {
    return list.sort(function (a, b) {
      var da = a.publishDate || '', db = b.publishDate || '';
      if (da && db) return db.localeCompare(da) || String(a.id).localeCompare(String(b.id));
      if (da) return -1;
      if (db) return 1;
      return String(a.id).localeCompare(String(b.id));
    });
  }

  function filterPolicies() {
    var terms = state.q ? window.U.splitTerms(state.q) : [];
    var rs = ALL.filter(function (p) {
      if (state.province && p.province !== state.province) return false;
      if (state.city && p.city !== state.city) return false;
      if (state.level && p.level !== state.level) return false;
      if (state.type && p.policyType !== state.type) return false;
      if (state.status && p.status !== state.status) return false;
      if (state.validity && p.validity !== state.validity) return false;
      if (state.verification && p.verificationStatus !== state.verification) return false;
      if (state.from || state.to) {
        if (!p.publishDate) return false;
        if (state.from && p.publishDate < state.from) return false;
        if (state.to && p.publishDate > state.to) return false;
      }
      if (terms.length) {
        var hay = searchHaystack(p);
        for (var i = 0; i < terms.length; i++) {
          if (hay.indexOf(terms[i]) < 0) return false;
        }
      }
      return true;
    });
    return sortPolicies(rs);
  }

  function chipHtml(key, text) {
    return '<button type="button" class="p-chip" data-clear="' + esc(key) + '">' +
      esc(text) + ' <span aria-hidden="true">×</span></button>';
  }

  function renderActiveChips() {
    var chips = [];
    if (state.q) chips.push(chipHtml('q', '关键词：' + state.q));
    if (state.province) chips.push(chipHtml('province', '地区：' + state.province));
    if (state.city) chips.push(chipHtml('city', '市县：' + state.city));
    if (state.level) chips.push(chipHtml('level', '层级：' + (label(mapBy(LEVEL_OPTIONS), state.level))));
    if (state.type) chips.push(chipHtml('type', '类型：' + state.type));
    if (state.status) chips.push(chipHtml('status', '文件状态：' + state.status));
    if (state.validity) chips.push(chipHtml('validity', '有效性：' + label(window.U.VALIDITY_LABEL, state.validity)));
    if (state.verification) chips.push(chipHtml('verification', '核验状态：' + label(window.U.VERIFY_LABEL, state.verification)));
    if (state.from) chips.push(chipHtml('from', '发布自：' + state.from));
    if (state.to) chips.push(chipHtml('to', '发布至：' + state.to));
    els.active.innerHTML = chips.join('');
    els.clear.hidden = !chips.length;
  }

  function mapBy(pairs) {
    var o = {};
    pairs.forEach(function (p) { o[p[0]] = p[1]; });
    return o;
  }

  function cardHtml(p, terms) {
    var verifyKey = window.U.VERIFY_KEY[p.verificationStatus] || 'pending';
    return '<a class="policy-card" href="detail.html?id=' + encodeURIComponent(p.id) + '">' +
      '<div class="badge-row">' + window.U.badges(p, false) + '</div>' +
      '<h3 class="policy-card-title">' + window.U.highlight(p.title, terms) + '</h3>' +
      '<div class="policy-card-meta">' +
        '<span>' + esc(p.regionLabel || p.province) + '</span>' +
        '<span class="mono">' + esc(p.docNumber) + '</span>' +
        '<span>' + esc(p.agency) + '</span>' +
        '<span>发布 ' + fmt(p.publishDate) + '</span>' +
        '<span class="sr-only">核验 ' + esc(window.U.VERIFY_LABEL[p.verificationStatus] || '') + '</span>' +
      '</div>' +
    '</a>';
  }

  function pagerHtml(totalPages) {
    if (totalPages <= 1) return '';
    var cur = state.page;
    var pages = [];
    if (totalPages <= PAGE_WINDOW) {
      for (var i = 1; i <= totalPages; i++) pages.push(i);
    } else {
      pages.push(1);
      var start = Math.max(2, cur - 2);
      var end = Math.min(totalPages - 1, cur + 2);
      if (start > 2) pages.push('…');
      for (var j = start; j <= end; j++) pages.push(j);
      if (end < totalPages - 1) pages.push('…');
      pages.push(totalPages);
    }
    var html = '<button type="button" class="p-page-btn" data-page="' + (cur - 1) + '"' + (cur <= 1 ? ' disabled' : '') + '>上一页</button>';
    pages.forEach(function (pg) {
      if (pg === '…') html += '<span class="p-page-gap">…</span>';
      else html += '<button type="button" class="p-page-btn' + (pg === cur ? ' is-current' : '') + '" data-page="' + pg + '"' +
        (pg === cur ? ' aria-current="page"' : '') + '>' + pg + '</button>';
    });
    html += '<button type="button" class="p-page-btn" data-page="' + (cur + 1) + '"' + (cur >= totalPages ? ' disabled' : '') + '>下一页</button>';
    return html;
  }

  function render() {
    var rs = filterPolicies();
    var total = rs.length;
    var totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    if (state.page > totalPages) state.page = totalPages;
    if (state.page < 1) state.page = 1;

    var startIdx = (state.page - 1) * PAGE_SIZE;
    var pageItems = rs.slice(startIdx, startIdx + PAGE_SIZE);
    var terms = state.q ? window.U.splitTerms(state.q) : [];

    els.count.textContent = total
      ? '共 ' + total + ' 条政策 · 第 ' + (startIdx + 1) + '–' + (startIdx + pageItems.length) + ' 条 · 第 ' + state.page + ' / ' + totalPages + ' 页'
      : '共 0 条政策';
    els.pager.innerHTML = pagerHtml(totalPages);

    if (!total) {
      els.list.innerHTML = '<div class="p-empty"><p>没有符合条件的政策。</p>' +
        '<p class="p-empty-sub">可尝试减少关键词、放宽日期范围或清除筛选条件。</p>' +
        '<button type="button" class="p-btn" id="p-empty-clear">清除全部筛选</button></div>';
      renderActiveChips();
      syncUrl();
      return;
    }

    els.list.innerHTML = pageItems.map(function (p) { return cardHtml(p, terms); }).join('');
    renderActiveChips();
    syncUrl();
  }

  function clearAll() {
    state = { q: '', province: '', city: '', level: '', type: '', status: '', validity: '', verification: '', from: '', to: '', page: 1 };
    applyStateToInputs();
    render();
  }

  function renderError(err) {
    els.count.textContent = '数据加载失败';
    els.list.innerHTML = '<div class="p-empty p-error"><p>政策数据加载失败：' + esc(err.message || '未知错误') + '</p>' +
      '<p class="p-empty-sub">请检查网络连接或 data/policies.js 是否存在。</p>' +
      '<button type="button" class="p-btn" id="p-retry">重试</button></div>';
    els.pager.innerHTML = '';
    els.active.innerHTML = '';
    var retry = document.getElementById('p-retry');
    if (retry) retry.addEventListener('click', function () {
      els.count.textContent = '正在载入政策数据…';
      loadData();
    });
  }

  function bindEvents() {
    els.q.addEventListener('input', function () { collectStateFromInputs(); render(); });
    ['level', 'type', 'status', 'validity', 'verification', 'from', 'to'].forEach(function (k) {
      els[k].addEventListener('change', function () { collectStateFromInputs(); render(); });
    });
    els.province.addEventListener('change', function () {
      var keepCity = state.city;
      var prov = els.province.value;
      var stillValid = keepCity && cities.some(function (c) { return c.name === keepCity && (!prov || prov === '全国' || c.province === prov); });
      rebuildCitySelect(stillValid ? keepCity : '');
      collectStateFromInputs();
      render();
    });
    els.city.addEventListener('change', function () {
      var c = cities.filter(function (x) { return x.name === els.city.value; })[0];
      if (c && els.province.value !== c.province) {
        els.province.value = c.province;
        rebuildCitySelect(c.name);
      }
      collectStateFromInputs();
      render();
    });
    els.clear.addEventListener('click', clearAll);

    els.active.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-clear]');
      if (!btn) return;
      var k = btn.getAttribute('data-clear');
      state[k] = '';
      if (k === 'province') { state.city = ''; }
      state.page = 1;
      applyStateToInputs();
      render();
    });

    els.pager.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-page]');
      if (!btn || btn.disabled) return;
      state.page = parseInt(btn.getAttribute('data-page'), 10) || 1;
      render();
      var top = document.querySelector('.p-toolbar');
      if (top) top.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    els.list.addEventListener('click', function (e) {
      var clearBtn = e.target.closest('#p-empty-clear');
      if (clearBtn) { clearAll(); return; }
      var card = e.target.closest('a.policy-card');
      if (card) {
        try { sessionStorage.setItem('fapd:lastListUrl', location.href); } catch (err) { /* ignore */ }
      }
    });
  }

  function loadData() {
    window.PolicyData.load().then(function (data) {
      ALL = data.policies || [];
      if (window.U && window.U.fillMetaUpdated) window.U.fillMetaUpdated(data.meta);
      fillDynamicSelects();
      applyStateToInputs();
      render();
    }).catch(renderError);
  }

  document.addEventListener('DOMContentLoaded', function () {
    els = {
      q: document.getElementById('f-q'),
      province: document.getElementById('f-province'),
      city: document.getElementById('f-city'),
      level: document.getElementById('f-level'),
      type: document.getElementById('f-type'),
      status: document.getElementById('f-status'),
      validity: document.getElementById('f-validity'),
      verification: document.getElementById('f-verification'),
      from: document.getElementById('f-from'),
      to: document.getElementById('f-to'),
      clear: document.getElementById('f-clear'),
      active: document.getElementById('p-active'),
      count: document.getElementById('p-count'),
      list: document.getElementById('p-list'),
      pager: document.getElementById('p-pager')
    };
    fillStaticSelects();
    state = readUrl();
    bindEvents();
    loadData();
  });
})();

/* =============================================================
   compare.js — V4.1 Sprint 2 省份政策横向比较（V1）
   选择 2–4 个省份 + 对比事项，按 standardTopics 证据标签并列展示条款摘要
   找不到时只写「本站暂未收录相关条款」，不推断「没有规定」或「允许建设」
   状态写入 URL：?provinces=上海市,山东省&topics=production,auxiliary
   ============================================================= */
(function () {
  'use strict';

  var MAX_PROVINCES = 4;
  var DEFAULT_TOPICS = ['production', 'auxiliary', 'scale', 'filing'];
  var VALIDITY_ORDER = { effective: 0, pending_effective: 1, amended: 2, repealed: 2, expired: 2 };

  var dict = null;
  var all = [];
  var provinces = [];
  var state = { provinces: [], topics: [] };
  var els = {};

  function esc(s) { return window.U.escapeHtml(s); }
  function fmt(s) { return s ? s.replace(/-/g, '.') : '—'; }

  function readUrl() {
    var sp = new URLSearchParams(location.search);
    var pv = (sp.get('provinces') || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    var tp = (sp.get('topics') || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    return { provinces: pv.slice(0, MAX_PROVINCES), topics: tp };
  }

  function syncUrl() {
    var sp = new URLSearchParams();
    if (state.provinces.length) sp.set('provinces', state.provinces.join(','));
    var isDefaultTopics = state.topics.length === DEFAULT_TOPICS.length && DEFAULT_TOPICS.every(function (t) { return state.topics.indexOf(t) >= 0; });
    if (state.topics.length && !isDefaultTopics) sp.set('topics', state.topics.join(','));
    var qs = sp.toString();
    try { history.replaceState(null, '', 'compare.html' + (qs ? '?' + qs : '')); } catch (e) { /* ignore */ }
  }

  function compareTopicById(id) {
    return (dict.compare || []).filter(function (t) { return t.id === id; })[0];
  }

  function renderProvincePicker() {
    els.provinces.innerHTML = provinces.map(function (name) {
      var on = state.provinces.indexOf(name) >= 0;
      var disabled = !on && state.provinces.length >= MAX_PROVINCES;
      return '<label class="cmp-chip' + (on ? ' is-on' : '') + (disabled ? ' is-disabled' : '') + '">' +
        '<input type="checkbox" value="' + esc(name) + '"' + (on ? ' checked' : '') + (disabled ? ' disabled' : '') + '>' +
        '<span>' + esc(name) + '</span></label>';
    }).join('');
    els.provCount.textContent = '已选 ' + state.provinces.length + ' / ' + MAX_PROVINCES + '（至少 2 个，最多 4 个）';
  }

  function renderTopicPicker() {
    els.topics.innerHTML = (dict.compare || []).map(function (t) {
      var on = state.topics.indexOf(t.id) >= 0;
      return '<label class="cmp-topic-chip' + (on ? ' is-on' : '') + '">' +
        '<input type="checkbox" value="' + esc(t.id) + '"' + (on ? ' checked' : '') + '>' +
        '<span>' + esc(t.label) + '</span></label>';
    }).join('');
  }

  function policiesOf(province) {
    return all.filter(function (p) { return p.province === province; })
      .sort(function (a, b) {
        var va = VALIDITY_ORDER[a.validity] === undefined ? 3 : VALIDITY_ORDER[a.validity];
        var vb = VALIDITY_ORDER[b.validity] === undefined ? 3 : VALIDITY_ORDER[b.validity];
        if (va !== vb) return va - vb;
        return String(b.publishDate || '').localeCompare(String(a.publishDate || ''));
      });
  }

  function cellHtml(province, topic) {
    var codes = topic.codes || [];
    var hits = [];
    policiesOf(province).forEach(function (p) {
      var matched = (p.standardTopics || []).filter(function (t) { return codes.indexOf(t.code) >= 0; });
      if (matched.length) hits.push({ p: p, tags: matched });
    });
    if (!hits.length) return '<div class="cmp-empty">本站暂未收录相关条款</div>';

    return hits.map(function (h) {
      var p = h.p;
      var vkey = window.U.VALIDITY_KEY[p.validity] || 'effective';
      var fkey = window.U.VERIFY_KEY[p.verificationStatus] || 'pending';
      var shown = h.tags.slice(0, 3);
      var more = h.tags.length - shown.length;
      return '<div class="cmp-policy">' +
        '<div class="badge-row">' +
          '<span class="badge badge-validity-' + vkey + '">' + esc(window.U.VALIDITY_LABEL[p.validity] || p.validity) + '</span>' +
          '<span class="badge badge-verify-' + fkey + '">' + esc(window.U.VERIFY_LABEL[p.verificationStatus] || p.verificationStatus) + '</span>' +
        '</div>' +
        '<a class="cmp-title" href="detail.html?id=' + encodeURIComponent(p.id) + '">' + esc(p.title) + '</a>' +
        '<div class="cmp-meta"><span class="mono">' + esc(p.docNumber) + '</span><span>' + esc(p.regionLabel || p.province) + '</span><span>发布 ' + fmt(p.publishDate) + '</span></div>' +
        '<ul class="cmp-evidence">' +
          shown.map(function (t) {
            var ref = t.ref === '政策摘要' ? '政策摘要' : '条款「' + t.ref + '」';
            return '<li><span class="cmp-ref">' + esc(ref) + '</span>' + esc(t.evidence) + '</li>';
          }).join('') +
        '</ul>' +
        (more > 0 ? '<div class="cmp-more">另有 ' + more + ' 条相关条款，见详情页</div>' : '') +
        '<a class="cmp-src" href="' + esc(p.sourceUrl) + '" target="_blank" rel="noopener noreferrer">查看官方原文 ↗</a>' +
      '</div>';
    }).join('');
  }

  function renderResult() {
    var provs = state.provinces;
    var topics = state.topics.map(compareTopicById).filter(Boolean);

    if (!provs.length) {
      els.result.innerHTML = '<div class="cmp-hint">请先在上方选择 2–4 个省份，并选择对比事项。</div>';
      return;
    }
    if (!topics.length) {
      els.result.innerHTML = '<div class="cmp-hint">请至少选择一个对比事项。</div>';
      return;
    }

    var html = '';
    if (provs.length < 2) {
      html += '<p class="cmp-warn">已选 ' + provs.length + ' 个省份；再选 1–4 个省份即可横向比较。</p>';
    }
    html += '<div class="cmp-table-wrap"><table class="cmp-table"><thead><tr>' +
      '<th scope="col" class="cmp-th-topic">对比事项</th>' +
      provs.map(function (name) {
        return '<th scope="col"><span class="cmp-prov-name">' + esc(name) + '</span>' +
          '<small>' + policiesOf(name).length + ' 条政策</small></th>';
      }).join('') +
      '</tr></thead><tbody>';

    topics.forEach(function (t) {
      html += '<tr><th scope="row" class="cmp-row-topic">' + esc(t.label) + '</th>' +
        provs.map(function (name) {
          return '<td data-province="' + esc(name) + '" data-topic="' + esc(t.id) + '">' + cellHtml(name, t) + '</td>';
        }).join('') +
        '</tr>';
    });
    html += '</tbody></table></div>';
    els.result.innerHTML = html;
  }

  function update(renderPickers) {
    if (renderPickers) { renderProvincePicker(); renderTopicPicker(); }
    syncUrl();
    renderResult();
  }

  function bindEvents() {
    els.provinces.addEventListener('change', function (e) {
      var cb = e.target.closest('input[type="checkbox"]');
      if (!cb) return;
      var name = cb.value;
      if (cb.checked) {
        if (state.provinces.length >= MAX_PROVINCES) { cb.checked = false; return; }
        if (state.provinces.indexOf(name) < 0) state.provinces.push(name);
      } else {
        state.provinces = state.provinces.filter(function (x) { return x !== name; });
      }
      update(true);
    });

    els.topics.addEventListener('change', function (e) {
      var cb = e.target.closest('input[type="checkbox"]');
      if (!cb) return;
      var id = cb.value;
      if (cb.checked) { if (state.topics.indexOf(id) < 0) state.topics.push(id); }
      else { state.topics = state.topics.filter(function (x) { return x !== id; }); }
      update(true);
    });

    els.clear.addEventListener('click', function () {
      state = { provinces: [], topics: DEFAULT_TOPICS.slice() };
      update(true);
    });
  }

  function renderError(err) {
    els.result.innerHTML = '<div class="cmp-hint cmp-error">政策数据加载失败：' + esc(err.message || '未知错误') +
      ' <button type="button" class="p-btn" id="cmp-retry">重试</button></div>';
    var btn = document.getElementById('cmp-retry');
    if (btn) btn.addEventListener('click', load);
  }

  function load() {
    els.result.innerHTML = '<div class="cmp-hint">正在载入政策数据…</div>';
    window.PolicyData.load().then(function (data) {
      all = data.policies || [];
      var seen = {};
      all.forEach(function (p) { if (p.province && p.province !== '全国') seen[p.province] = 1; });
      provinces = Object.keys(seen).sort(function (a, b) { return a.localeCompare(b, 'zh-Hans-CN'); });

      /* 过滤无效参数：不在数据中的省份、字典中不存在的对比事项 */
      state.provinces = state.provinces.filter(function (n) { return provinces.indexOf(n) >= 0; }).slice(0, MAX_PROVINCES);
      state.topics = state.topics.filter(function (id) { return !!compareTopicById(id); });

      renderProvincePicker();
      renderTopicPicker();
      renderResult();
      if (window.U && window.U.fillMetaUpdated) window.U.fillMetaUpdated(data.meta);
    }).catch(renderError);
  }

  document.addEventListener('DOMContentLoaded', function () {
    els = {
      provinces: document.getElementById('cmp-provinces'),
      provCount: document.getElementById('cmp-prov-count'),
      topics: document.getElementById('cmp-topics'),
      clear: document.getElementById('cmp-clear'),
      result: document.getElementById('cmp-result')
    };
    dict = window.TOPIC_DICTIONARY || { compare: [], groups: [] };
    state = readUrl();
    if (!state.topics.length) state.topics = DEFAULT_TOPICS.filter(function (id) { return !!compareTopicById(id); });
    bindEvents();
    syncUrl();
    load();
  });
})();

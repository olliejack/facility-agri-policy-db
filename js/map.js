/* =============================================================
   map.js — V4.0 首页中国地图交互

   数据原则：
   - 政策数据只来自 PolicyData（data/policies.json）
   - 省份名称/代码只来自 data/provinces.json 映射
   - 地图几何只来自 assets/china-provinces.svg
   三者分离，任何统计数字均由政策数据实时计算，不写死。

   交互：
   - 桌面 hover 显示信息卡；点击省份进入 province.html
   - 移动端点击省份显示信息卡，卡片内「查看全部」进入省份页
   - 支持缩放（按钮 + 滚轮），不改变地图数据
   ============================================================= */
(function () {
  'use strict';

  var mapEl, cardEl, wrapEl;
  var provinceMeta = {};        // adcode -> {name, shortName, nameEn}
  var byProvince = {};          // name -> {all, effective, latest, top2}
  var activeCode = null;
  var scale = 1;
  var isTouch = false;
  var NOT_COUNTED = { '710000': 1, '810000': 1, '820000': 1 }; // 港澳台：不纳入大陆省级政策统计口径

  /* ---------- 数据聚合：全部来自同一套政策 JSON（V4.1 统一用 PolicyStats 口径） ---------- */
  function aggregate(policies) {
    if (window.PolicyStats && window.PolicyStats.byProvince) {
      return window.PolicyStats.byProvince(policies);
    }
    var map = {};
    policies.forEach(function (p) {
      var name = p.province;
      if (!name || name === '全国') return;              // 全国政策不归入任何省份
      if (!map[name]) map[name] = { all: [], effective: 0, needsVerify: 0, latestPublish: '' };
      map[name].all.push(p);
      if (p.validity === 'effective') map[name].effective++;
      if (p.verificationStatus && p.verificationStatus !== 'verified') map[name].needsVerify++;
      var d = p.publishDate || '';
      if (d > map[name].latestPublish) map[name].latestPublish = d;
    });
    Object.keys(map).forEach(function (name) {
      map[name].top2 = map[name].all.slice(0, 2);
    });
    return map;
  }

  /* ---------- 加载省份映射 ---------- */
  function loadProvinceMeta() {
    return fetch('data/provinces.json', { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .catch(function () {
        return new Promise(function (resolve, reject) {
          var s = document.createElement('script');
          s.src = 'data/provinces.js';
          s.onload = function () { resolve(window.PROVINCES_DATA || { provinces: [] }); };
          s.onerror = function () { reject(new Error('无法加载省份映射')); };
          document.head.appendChild(s);
        });
      })
      .then(function (raw) {
        (raw.provinces || []).forEach(function (p) { provinceMeta[p.adcode] = p; });
      });
  }

  /* ---------- 加载 SVG 并注入 DOM（注入后才能绑定交互与 CSS） ---------- */
  function loadSvg() {
    return fetch('assets/china-provinces.svg', { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
      .catch(function () {
        if (window.CHINA_MAP_SVG) return window.CHINA_MAP_SVG;
        throw new Error('地图资源不可用');
      })
      .then(function (svg) {
        mapEl.innerHTML = svg;
        // 移除 XML 头（innerHTML 不需要）
        Array.prototype.slice.call(mapEl.childNodes).forEach(function (n) {
          if (n.nodeType === Node.TEXT_NODE && /<\?xml/.test(n.nodeValue)) n.remove();
        });
      });
  }

  function fmtDate(iso) { return iso ? iso.replace(/-/g, '.') : '—'; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ---------- 悬停卡片 ---------- */
  function showCard(path, evt) {
    var code = path.getAttribute('data-adcode');
    var meta = provinceMeta[code] || { name: path.getAttribute('data-name'), shortName: path.getAttribute('data-name'), nameEn: '' };
    var d = byProvince[meta.name];
    var html = '';

    html += '<div class="v4-card-head"><strong>' + esc(meta.shortName || meta.name) + '</strong>' +
      (meta.nameEn ? '<small>' + esc(meta.nameEn) + '</small>' : '') + '</div>';

    if (NOT_COUNTED[code]) {
      html += '<p class="v4-card-empty">港澳台地区不纳入当前大陆省级政策统计口径，本站暂未收录该地区设施农业用地政策。</p>' +
        '<a class="v4-card-link" href="province.html?code=' + encodeURIComponent(code) + '">查看该地区页面 →</a>';
    } else if (!d) {
      html += '<p class="v4-card-empty">本站暂未收录该地区政策资料（不代表该地区没有相关政策）</p>' +
        '<a class="v4-card-link" href="policies.html?province=' + encodeURIComponent(meta.name) + '">查看该地区政策 →</a>';
    } else {
      html += '<div class="v4-card-nums">' +
        '<span><b>' + d.all.length + '</b> 政策总数</span>' +
        '<span><b>' + d.effective + '</b> 现行有效</span>' +
        '<span><b>' + (d.needsVerify || 0) + '</b> 待核验（部分核实 / 待核实 / 存疑）</span>' +
        '<span>' + fmtDate(d.latestPublish || d.latest) + ' 最新发布</span>' +
        '<span>' + fmtDate(d.latestCollected) + ' 最新收录</span>' +
      '</div>';
      html += '<ul class="v4-card-titles">';
      d.top2.forEach(function (p) {
        html += '<li>' + esc(p.title.length > 22 ? p.title.slice(0, 22) + '…' : p.title) + '</li>';
      });
      html += '</ul>';
      html += '<a class="v4-card-link" href="province.html?code=' + encodeURIComponent(code) + '">查看全部政策 →</a>';
    }
    cardEl.innerHTML = html;
    cardEl.hidden = false;

    // 定位：优先跟随鼠标，移动端固定在地图底部
    var rect = wrapEl.getBoundingClientRect();
    if (isTouch || !evt) {
      cardEl.style.left = '50%';
      cardEl.style.top = 'auto';
      cardEl.style.bottom = '12px';
      cardEl.style.transform = 'translateX(-50%)';
    } else {
      var x = evt.clientX - rect.left + 16;
      var y = evt.clientY - rect.top + 16;
      if (x + 280 > rect.width) x = evt.clientX - rect.left - 296;
      if (y + 220 > rect.height) y = evt.clientY - rect.top - 230;
      cardEl.style.left = Math.max(8, x) + 'px';
      cardEl.style.top = Math.max(8, y) + 'px';
      cardEl.style.bottom = 'auto';
      cardEl.style.transform = 'none';
    }
  }

  function hideCard() {
    cardEl.hidden = true;
    activeCode = null;
  }

  /* ---------- 着色：有记录按数量分级 / 暂无收录 / 不纳入统计（港澳台） ---------- */
  function paintProvinces() {
    var paths = mapEl.querySelectorAll('path.province');
    Array.prototype.slice.call(paths).forEach(function (path) {
      var code = path.getAttribute('data-adcode');
      var meta = provinceMeta[code];
      var name = meta ? meta.name : path.getAttribute('data-name');
      var d = byProvince[name];
      path.setAttribute('tabindex', '0');
      path.setAttribute('role', 'button');
      if (NOT_COUNTED[code]) {
        path.classList.add('not-counted');
        path.setAttribute('aria-label', name + '，不纳入当前大陆政策统计口径');
        return;
      }
      if (d) {
        var n = d.all.length;
        path.classList.add('has-data', n >= 3 ? 'count-3' : (n === 2 ? 'count-2' : 'count-1'));
        path.setAttribute('aria-label', name + '，本站收录 ' + n + ' 条政策，现行有效 ' + d.effective + ' 条，待核验 ' + (d.needsVerify || 0) + ' 条');
      } else {
        path.classList.add('no-data');
        path.setAttribute('aria-label', name + '，本站暂未收录政策');
      }
    });
  }

  /* ---------- 事件绑定 ---------- */
  function bindEvents() {
    var paths = mapEl.querySelectorAll('path.province');

    Array.prototype.slice.call(paths).forEach(function (path) {
      path.addEventListener('mouseenter', function (e) { if (!isTouch) showCard(path, e); });
      path.addEventListener('mousemove', function (e) { if (!isTouch) showCard(path, e); });
      path.addEventListener('mouseleave', function () { if (!isTouch) hideCard(); });
      path.addEventListener('click', function (e) {
        var code = path.getAttribute('data-adcode');
        if (isTouch && activeCode !== code) {
          activeCode = code;
          showCard(path, e);
          e.preventDefault();
          return;
        }
        window.location.href = 'province.html?code=' + encodeURIComponent(code);
      });
      path.addEventListener('focus', function () { showCard(path, null); });
      path.addEventListener('blur', function () { hideCard(); });
      path.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          window.location.href = 'province.html?code=' + encodeURIComponent(path.getAttribute('data-adcode'));
        }
      });
    });

    mapEl.addEventListener('mouseleave', function () { if (!isTouch) hideCard(); });

    // 缩放
    var inner = mapEl.querySelector('svg');
    function applyScale() {
      if (inner) {
        inner.style.transform = 'scale(' + scale + ')';
        inner.style.transformOrigin = 'center center';
      }
    }
    document.getElementById('v4-zoom-in').addEventListener('click', function () {
      scale = Math.min(2.4, scale + 0.2); applyScale();
    });
    document.getElementById('v4-zoom-out').addEventListener('click', function () {
      scale = Math.max(0.8, scale - 0.2); applyScale();
    });
    mapEl.addEventListener('wheel', function (e) {
      if (!e.ctrlKey) return;               // 避免干扰页面滚动
      e.preventDefault();
      scale = Math.max(0.8, Math.min(2.4, scale + (e.deltaY < 0 ? 0.1 : -0.1)));
      applyScale();
    }, { passive: false });

    // 移动端：点击地图空白关闭卡片
    mapEl.addEventListener('click', function (e) {
      if (isTouch && !e.target.classList.contains('province')) hideCard();
    });
  }

  /* ---------- 错误态 ---------- */
  function showError(msg) {
    mapEl.innerHTML = '<div class="v4-map-error">地图加载失败：' + esc(msg) + '<br><small>请确认 assets/china-provinces.svg 与 data/provinces.json 存在。</small></div>';
  }

  function init(policies) {
    mapEl = document.getElementById('v4-map');
    cardEl = document.getElementById('v4-map-card');
    wrapEl = document.getElementById('v4-map-wrap');
    if (!mapEl || !cardEl || !wrapEl) return;
    isTouch = window.matchMedia('(hover: none)').matches;

    byProvince = aggregate(policies);

    Promise.all([loadProvinceMeta(), loadSvg()])
      .then(function () {
        paintProvinces();
        bindEvents();
      })
      .catch(function (err) { showError(err.message); });
  }

  window.MapView = { init: init, aggregate: aggregate };
})();

/* =============================================================
   data.js — 政策数据加载器
   数据源：data/policies.json（唯一数据源，手工维护）
   兜底：data/policies.js（由 tools/build-data.js 生成，内容为同一份 JSON）

   为什么要兜底：
   浏览器以 file:// 直接打开页面时，出于同源策略会禁止 fetch 本地 JSON，
   双击 index.html 会读不到数据。因此在 fetch 失败时改用 <script> 注入
   同一份数据，保证「无需服务器即可本地运行」。
   ============================================================= */
window.PolicyData = (function () {
  'use strict';

  var store = { meta: {}, policies: [] };
  var loading = null;

  /** 建立检索用的小写字符串，避免每次筛选重复拼接 */
  function buildSearchText(p) {
    var validityLabel = (window.U && U.VALIDITY_LABEL[p.validity]) || '';
    var parts = [
      p.title, p.agency, p.docNumber, p.summary, p.policyType, p.status, p.regionLabel, validityLabel,
      (p.tags || []).join(' '),
      (p.keyPoints || []).map(function (k) { return k.label + ' ' + k.content; }).join(' '),
      (p.revisionHistory || []).map(function (r) { return r.summary + ' ' + r.docNumber; }).join(' ')
    ];
    return parts.join(' ').toLowerCase();
  }

  function normalize(raw) {
    var meta = (raw && raw.meta) ? raw.meta : {};
    var list = Array.isArray(raw) ? raw : ((raw && raw.policies) || []);

    var policies = list.map(function (p) {
      var item = {};
      for (var key in p) {
        if (Object.prototype.hasOwnProperty.call(p, key)) item[key] = p[key];
      }
      item.keyPoints = item.keyPoints || [];
      item.tags = item.tags || [];
      item.attachments = item.attachments || [];
      item.relatedPolicyIds = item.relatedPolicyIds || [];
      item.revisionHistory = item.revisionHistory || [];
      item.expiryDate = item.expiryDate || '';
      item.effectiveDate = item.effectiveDate || '';
      item.sourceType = item.sourceType || '';
      item.verificationStatus = item.verificationStatus || '';
      item.collectedDate = item.collectedDate || '';
      item.validity = item.validity || 'effective';
      item._search = buildSearchText(item);
      return item;
    });

    // 默认按发布日期倒序，最新的在前
    policies.sort(function (a, b) {
      return String(b.publishDate || '').localeCompare(String(a.publishDate || ''));
    });

    return { meta: meta, policies: policies };
  }

  function loadViaScript() {
    return new Promise(function (resolve, reject) {
      var script = document.createElement('script');
      script.src = 'data/policies.js';
      script.onload = function () {
        if (window.POLICIES) resolve(window.POLICIES);
        else reject(new Error('data/policies.js 已加载但未包含数据'));
      };
      script.onerror = function () {
        reject(new Error('无法加载 data/policies.js'));
      };
      document.head.appendChild(script);
    });
  }

  function load() {
    if (loading) return loading;

    loading = (function () {
      var viaFetch = fetch('data/policies.json', { cache: 'no-store' }).then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      });

      return viaFetch
        .catch(function () {
          // file:// 场景：fetch 被浏览器拦截，改用脚本注入
          return loadViaScript();
        })
        .then(function (raw) {
          store = normalize(raw);
          return store;
        })
        .catch(function (err) {
          loading = null; // 允许重试
          throw new Error('政策数据加载失败：' + err.message);
        });
    })();

    return loading;
  }

  return {
    load: load,
    get meta() { return store.meta; },
    get all() { return store.policies; }
  };
})();

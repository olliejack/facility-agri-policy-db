/* =============================================================
   common.js — 公共常量与工具函数
   暴露全局对象 U，供 app.js / detail.js 使用
   ============================================================= */
window.U = (function () {
  'use strict';

  var LEVEL_LABEL = { national: '国家政策', province: '省级政策', local: '市县政策' };
  var LEVEL_SHORT = { national: '国家', province: '省级', local: '市县' };

  /* 文件状态（5 类，与 docs/字段说明.md 一致） */
  var STATUS_KEY = {
    '正式文件': 'formal',
    '征求意见稿': 'draft',
    '政策答复': 'reply',
    '工作部署': 'deploy',
    '转载解读': 'repost'
  };

  /* 政策有效性 */
  var VALIDITY_LABEL = {
    effective: '现行有效',
    pending_effective: '尚未生效',
    amended: '已修订',
    repealed: '已废止',
    expired: '已失效'
  };
  var VALIDITY_KEY = {
    effective: 'effective',
    pending_effective: 'pending',
    amended: 'amended',
    repealed: 'repealed',
    expired: 'expired'
  };

  /* 来源核验状态 */
  var VERIFY_LABEL = { pending: '待核实', partial: '部分核实', verified: '已核实', disputed: '存疑' };
  var VERIFY_KEY = { pending: 'pending', partial: 'partial', verified: 'verified', disputed: 'disputed' };

  /* 来源类型 */
  var SOURCE_LABEL = {
    official_original: '官方原文',
    official_repost: '官方转载',
    media_interpretation: '媒体或机构解读',
    manual_transcript: '人工转录',
    demo: '演示占位'
  };

  /** HTML 转义，所有写入 innerHTML 的数据都必须经过它 */
  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  /** 2024-06-18 → 2024.06.18，便于中文排版阅读 */
  function formatDate(iso) {
    if (!iso) return '—';
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    return m ? m[1] + '.' + m[2] + '.' + m[3] : iso;
  }

  /** 关键词拆分为数组：支持空格、逗号、顿号、分号分隔 */
  function splitTerms(query) {
    return String(query || '')
      .trim()
      .toLowerCase()
      .split(/[\s,，、;；]+/)
      .filter(Boolean);
  }

  function escapeRegExp(str) {
    return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  /**
   * 关键词高亮：先按原文切分，再对每段转义，避免破坏 HTML 结构
   * 返回已转义的 HTML 字符串
   */
  function highlight(text, terms) {
    var raw = String(text == null ? '' : text);
    if (!terms || !terms.length) return escapeHtml(raw);

    var pattern = terms.filter(Boolean).map(escapeRegExp).join('|');
    if (!pattern) return escapeHtml(raw);

    var re;
    try {
      re = new RegExp('(' + pattern + ')', 'gi');
    } catch (err) {
      return escapeHtml(raw);
    }

    var out = '';
    var last = 0;
    var match;
    while ((match = re.exec(raw)) !== null) {
      if (match[0] === '') { re.lastIndex += 1; continue; }
      out += escapeHtml(raw.slice(last, match.index)) + '<mark>' + escapeHtml(match[0]) + '</mark>';
      last = match.index + match[0].length;
    }
    out += escapeHtml(raw.slice(last));
    return out;
  }

  /**
   * 由数据生成徽标 HTML（V4.1：层级 / 文件状态 / 政策有效性 / 核验状态 四个独立标识）
   * 有效性与核验状态正交，列表卡片也始终显示，便于区分「文件有效」与「来源已核实」
   */
  function badges(p, full) {
    var html = '';
    if (p.isDemo) html += '<span class="badge badge-demo">演示数据</span>';
    html += '<span class="badge badge-level-' + escapeHtml(p.level) + '">' + escapeHtml(LEVEL_LABEL[p.level] || p.level) + '</span>';
    var sk = STATUS_KEY[p.status] || 'formal';
    html += '<span class="badge badge-status-' + sk + '">' + escapeHtml(p.status) + '</span>';

    if (p.validity) {
      var vkey = VALIDITY_KEY[p.validity] || 'effective';
      var vlabel = VALIDITY_LABEL[p.validity] || p.validity;
      html += '<span class="badge badge-validity-' + vkey + '">' + escapeHtml(vlabel) + '</span>';
    }

    if (p.verificationStatus && !p.isDemo) {
      var vfkey = VERIFY_KEY[p.verificationStatus] || 'pending';
      html += '<span class="badge badge-verify-' + vfkey + '">' + escapeHtml(VERIFY_LABEL[p.verificationStatus] || p.verificationStatus) + '</span>';
    }
    return html;
  }

  var SITE_VERSION = 'V4.1';

  /** 把 meta.updatedAt 写入所有 [data-meta-updated] 占位，明确是数据库更新时间而非逐条核验日期 */
  function fillMetaUpdated(meta) {
    var date = (meta && meta.updatedAt) ? meta.updatedAt : '—';
    var ver = (meta && meta.version) ? meta.version : '—';
    var shortNodes = document.querySelectorAll('[data-meta-updated-short]');
    Array.prototype.slice.call(shortNodes).forEach(function (n) { n.textContent = '数据更新：' + date; });
    var nodes = document.querySelectorAll('[data-meta-updated]');
    var text = '数据库更新时间：' + date + '（数据版本 ' + ver + '，非逐条核验日期）';
    Array.prototype.slice.call(nodes).forEach(function (n) { n.textContent = text; });
  }

  /** 构造政策查询页链接（统一带参数，避免详情页跳回旧首页） */
  function policiesUrl(params) {
    var sp = new URLSearchParams();
    Object.keys(params || {}).forEach(function (k) {
      var v = params[k];
      if (v !== undefined && v !== null && v !== '') sp.set(k, v);
    });
    var qs = sp.toString();
    return 'policies.html' + (qs ? '?' + qs : '');
  }

  /**
   * 全站顶部提示条随数据集标记切换：
   * meta.isDemo === false（正式数据）时隐藏提示条，避免干扰阅读；
   * meta.isDemo === true（演示数据）时写回演示警告文案，防止静态文案被误用。
   * 静态 HTML 默认展示正式数据声明，保证无脚本环境下也有明确口径。
   */
  var DEMO_BAR_HTML =
    '<div class="container demo-bar-inner">' +
      '<span class="demo-bar-tag">演示数据</span>' +
      '<span>当前载入的是<strong>虚构演示数据集</strong>（10 条示例），政策名称、文号与条款均非真实文件，来源核验状态均为「待核实」，请勿引用。</span>' +
    '</div>';

  function syncDemoNotice(meta) {
    var bar = document.querySelector('.demo-bar');
    if (!bar) return;
    if (meta && meta.isDemo === false) {
      bar.style.display = 'none';
      return;
    }
    if (meta && meta.isDemo === true) {
      bar.innerHTML = DEMO_BAR_HTML;
      bar.style.display = '';
    }
  }

  return {
    SITE_VERSION: SITE_VERSION,
    LEVEL_LABEL: LEVEL_LABEL,
    LEVEL_SHORT: LEVEL_SHORT,
    STATUS_KEY: STATUS_KEY,
    VALIDITY_LABEL: VALIDITY_LABEL,
    VALIDITY_KEY: VALIDITY_KEY,
    VERIFY_LABEL: VERIFY_LABEL,
    VERIFY_KEY: VERIFY_KEY,
    SOURCE_LABEL: SOURCE_LABEL,
    escapeHtml: escapeHtml,
    formatDate: formatDate,
    splitTerms: splitTerms,
    highlight: highlight,
    badges: badges,
    syncDemoNotice: syncDemoNotice,
    fillMetaUpdated: fillMetaUpdated,
    policiesUrl: policiesUrl
  };
})();

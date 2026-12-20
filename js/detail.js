/* =============================================================
   detail.js — 政策详情页：读取 ?id= 参数并渲染完整字段
   V1.1 新增：政策有效性 / 失效日期 / 来源类型 / 来源核验状态 /
             收录日期 / 关联政策 / 历史修订记录
   V1.3 新增：「返回检索结果」还原来源列表的筛选与页码
   V2.0 新增：来源链接卡片随来源类型切换（官方原文 / 官方转载 / 其他）；
             「部分核实」记录给出针对性的核验说明
   V2.1 新增：征求意见稿记录显示「尚未生效」声明
   V3.1 新增：「政策原文」区块——有逐字全文则折叠展示，无全文则提示并引导至官方链接
   ============================================================= */
(function () {
  'use strict';

  var root = document.getElementById('detail-root');
  var LIST_STORAGE_KEY = 'fapd:lastListUrl';

  /** 从首页进入时记住的列表地址（含筛选与页码）；直接打开详情页则保持默认链接 */
  function restoreBackLink() {
    var href = '';
    try {
      href = window.sessionStorage.getItem(LIST_STORAGE_KEY) || '';
    } catch (e) { return; }
    if (!href) return;
    var back = document.getElementById('back-to-list');
    if (back) back.setAttribute('href', href);
  }

  function errorHtml(title, message) {
    return '' +
      '<div class="error-box">' +
        '<h1>' + U.escapeHtml(title) + '</h1>' +
        '<p>' + U.escapeHtml(message) + '</p>' +
        '<a class="btn btn-primary" href="policies.html">返回政策查询</a>' +
      '</div>';
  }

  function effectiveText(p) {
    if (p.effectiveDate) return U.formatDate(p.effectiveDate);
    if (p.status === '征求意见稿') return '尚未生效（征求意见阶段）';
    if (p.validity === 'pending_effective') return '尚未生效';
    return '未标注';
  }

  function attachmentsHtml(p) {
    if (!p.attachments || !p.attachments.length) {
      return '<p class="results-sub">本文件未提供附件。</p>';
    }
    return p.attachments.map(function (file) {
      return '' +
        '<a class="link-card" href="' + U.escapeHtml(file.url) + '" target="_blank" rel="noopener noreferrer">' +
          '<span class="link-icon" aria-hidden="true">' +
            '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
              '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"></path>' +
              '<path d="M14 3v5h5"></path><path d="M12 11v6"></path><path d="M9.5 14.5L12 17l2.5-2.5"></path>' +
            '</svg>' +
          '</span>' +
          '<span class="link-text"><strong>附件下载</strong><small>' + U.escapeHtml(file.name) + '</small></span>' +
          '<span class="link-arrow" aria-hidden="true">↗</span>' +
        '</a>';
    }).join('');
  }

  /** 关联政策列表（依据 relatedPolicyIds） */
  function relatedHtml(p, list) {
    if (!p.relatedPolicyIds || !p.relatedPolicyIds.length) return '';
    var items = p.relatedPolicyIds.map(function (rid) {
      var target = list.find(function (x) { return x.id === rid; });
      if (!target) {
        return '<div class="related-item is-missing">' +
          '<span class="related-title">' + U.escapeHtml(rid) + '</span>' +
          '<span class="related-meta">未收录或已删除</span></div>';
      }
      var validity = U.VALIDITY_LABEL[target.validity] || '';
      return '<a class="related-item" href="detail.html?id=' + encodeURIComponent(target.id) + '">' +
        '<span class="related-body">' +
          '<span class="related-title">' + U.escapeHtml(target.title) + '</span>' +
          '<span class="related-meta">' + U.escapeHtml(target.agency) + ' · ' + U.escapeHtml(target.docNumber) +
            ' · ' + U.escapeHtml(target.status) + (validity ? ' · ' + U.escapeHtml(validity) : '') + '</span>' +
        '</span>' +
        '<span class="related-arrow" aria-hidden="true">→</span>' +
      '</a>';
    }).join('');

    return '<section class="detail-block">' +
      '<h2 class="block-title">关联政策</h2>' +
      '<div class="related-list">' + items + '</div>' +
    '</section>';
  }

  /** 历史修订记录（按日期倒序展示） */
  function revisionHtml(p) {
    if (!p.revisionHistory || !p.revisionHistory.length) return '';
    var rows = p.revisionHistory.slice().sort(function (a, b) {
      return String(b.date).localeCompare(String(a.date));
    });

    var items = rows.map(function (r) {
      var ref = '依据文件：' + U.escapeHtml(r.docNumber || '未标注');
      if (r.relatedId) {
        ref += '（<a href="detail.html?id=' + encodeURIComponent(r.relatedId) + '">查看该文件</a>）';
      }
      return '<li>' +
        '<time class="rev-date" datetime="' + U.escapeHtml(r.date) + '">' + U.formatDate(r.date) + '</time>' +
        '<div class="rev-body">' +
          '<p class="rev-summary">' + U.escapeHtml(r.summary) + '</p>' +
          '<p class="rev-meta">' + ref + '</p>' +
        '</div>' +
      '</li>';
    }).join('');

    return '<section class="detail-block">' +
      '<h2 class="block-title">历史修订记录</h2>' +
      '<ol class="revision-list">' + items + '</ol>' +
    '</section>';
  }

  /** 数据声明：演示数据 / 征求意见稿 / 未完成来源核验的非演示数据 */
  function noticeHtml(p) {
    if (p.isDemo) {
      return '<div class="callout callout-demo">' +
        '<strong>演示数据声明：</strong>本条记录为功能演示用的虚构数据，政策名称、文件文号、发文机关署名与条款内容均为示例，不对应任何真实发布的政策文件，请勿在正式场合引用。演示数据的来源核验状态统一为「待核实」。' +
      '</div>';
    }
    if (p.status === '征求意见稿') {
      return '<div class="callout callout-demo">' +
        '<strong>征求意见稿：</strong>本记录为公开征求意见阶段的草案，尚未生效，仅作政策趋势参考，不能作为用地审批或备案依据；正式文件发布后请以正式文本为准。' +
      '</div>';
    }
    if (p.verificationStatus && p.verificationStatus !== 'verified') {
      var label = U.VERIFY_LABEL[p.verificationStatus] || p.verificationStatus;
      var detail = p.verificationStatus === 'partial'
        ? '本记录已取得官方渠道转载的全文并完成文号、机关、日期与条款核对，但尚未与发文机关官网原文逐字比对，引用前请再核对官网或政府公报原文。'
        : (p.verificationStatus === 'disputed'
          ? '不同来源存在冲突或政策效力存疑，本记录不构成确定性结论，请向发文机关或项目所在地主管部门确认。'
          : '本记录尚未完成官方来源核验，引用前请核对发文机关官网或政府公报发布的原文。');
      return '<div class="callout callout-demo">' +
        '<strong>来源核验状态：' + U.escapeHtml(label) + '。</strong>' + detail +
      '</div>';
    }
    return '';
  }

  /** 核验状态说明：始终展示，明确「已核实 / 部分核实 / 待核实 / 存疑」含义，并提示核对官网原文 */
  function verifyHelpHtml(p) {
    var cur = p.verificationStatus || '';
    var curLabel = U.VERIFY_LABEL[cur] || '未标注';
    var curKey = U.VERIFY_KEY[cur] || 'pending';
    return '' +
      '<section class="detail-block">' +
        '<h2 class="block-title">核验状态说明</h2>' +
        '<p class="verify-current">当前记录核验状态：<span class="badge badge-verify-' + curKey + '">' + U.escapeHtml(curLabel) + '</span></p>' +
        '<ul class="verify-defs">' +
          '<li><b>已核实</b>：已核对发文机关官网原文或政府公报，文号、发文机关、日期与关键条款一致。</li>' +
          '<li><b>部分核实</b>：已取得官方渠道转载的全文并完成文号、机关、日期与条款核对，但尚未与发文机关官网原文逐字比对。</li>' +
          '<li><b>待核实</b>：尚未取得或核对官方原文，引用前须自行核对。</li>' +
          '<li><b>存疑</b>：不同来源存在冲突或政策效力待确认，需向主管部门核实。</li>' +
        '</ul>' +
        '<p class="results-sub">核验状态与政策有效性相互独立：文件可能现行有效但仅部分核实，也可能已失效但来源已核实。正式引用请以发文机关官网或政府公报原文为准。</p>' +
      '</section>';
  }

  /** 政策原文：有逐字全文则折叠展示；无全文则明确提示去官网，不把整理要点冒充原文 */
  function originalTextHtml(p) {
    var t = p.originalText || '';
    var src = p.originalTextSource || p.sourceUrl || '';
    if (t.length >= 120) {
      return '' +
        '<section class="detail-block">' +
          '<h2 class="block-title">政策原文</h2>' +
          '<p class="results-sub">以下为从官方网页提取的逐字正文，仅供阅读；正式引用请以发文机关官网原文为准。</p>' +
          '<details class="original-text">' +
            '<summary>展开阅读原文全文（约 ' + t.length + ' 字）</summary>' +
            '<div class="original-body">' + U.escapeHtml(t) + '</div>' +
          '</details>' +
          (src ? '<p class="results-sub"><a href="' + U.escapeHtml(src) + '" target="_blank" rel="noopener noreferrer">在官网查看原文 ↗</a></p>' : '') +
        '</section>';
    }
    return '' +
      '<section class="detail-block">' +
        '<h2 class="block-title">政策原文</h2>' +
        '<div class="callout callout-demo">' +
          '<strong>本站未收录该政策逐字全文。</strong>本页展示的是依据官方原文整理的摘要与关键条款，不能替代原文。请点击下方「原文与附件」中的官方链接查阅完整文本。' +
        '</div>' +
      '</section>';
  }

  function pagerHtml(p, label, dir) {
    if (!p) return '';
    return '' +
      '<a class="pager" href="detail.html?id=' + encodeURIComponent(p.id) + '">' +
        '<small>' + label + '</small>' +
        '<span>' + (dir === 'prev' ? '↑ ' : '↓ ') + U.escapeHtml(p.title) + '</span>' +
      '</a>';
  }

  function render(p, list) {
    var index = list.findIndex(function (x) { return x.id === p.id; });
    var prev = index > 0 ? list[index - 1] : null;                     // 更新的一条
    var next = (index > -1 && index < list.length - 1) ? list[index + 1] : null; // 更早的一条

    var levelLink = U.policiesUrl({ level: p.level });
    var regionLink = U.policiesUrl({ province: p.province });

    var validityLabel = U.VALIDITY_LABEL[p.validity] || '—';
    var verifyKey = U.VERIFY_KEY[p.verificationStatus] || 'pending';
    var verifyLabel = U.VERIFY_LABEL[p.verificationStatus] || '未标注';
    var sourceLabel = U.SOURCE_LABEL[p.sourceType] || '未标注';
    var revisionCount = (p.revisionHistory || []).length;

    /* 来源链接卡片文案随来源类型变化：官方原文 / 官方转载 / 其他 */
    var isRepost = p.sourceType === 'official_repost';
    var linkTitle = p.isDemo ? '官方原文链接'
      : (p.sourceType === 'official_original' ? '官方原文链接' : (isRepost ? '官方转载链接' : '来源链接'));
    var linkSub = p.isDemo ? '发布机关官方网站 · 演示链接不可访问'
      : (p.sourceType === 'official_original' ? '发布机关官方网站或政府公报'
        : (isRepost ? '官方渠道转载的全文页 · 原文以发文机关官网为准' : '非官方来源 · 仅供核对原文'));

    /* 字段表固定 14 项（偶数，两列布局不会出现半行）；按语义相邻配对排列 */
    var metaItems = [
      ['发文机关', U.escapeHtml(p.agency)],
      ['文件文号', '<span class="mono">' + U.escapeHtml(p.docNumber) + '</span>'],
      ['发布日期', '<span class="mono">' + U.formatDate(p.publishDate) + '</span>'],
      ['实施日期', '<span class="mono">' + U.escapeHtml(effectiveText(p)) + '</span>'],
      ['失效日期', '<span class="mono">' + (p.expiryDate ? U.formatDate(p.expiryDate) : '—') + '</span>'],
      ['政策有效性', '<a href="' + U.policiesUrl({ validity: p.validity }) + '"><span class="meta-validity meta-validity-' + (U.VALIDITY_KEY[p.validity] || 'effective') + '">' + U.escapeHtml(validityLabel) + '</span></a>'],
      ['政策地区', '<a href="' + regionLink + '">' + U.escapeHtml(p.regionLabel) + '</a>'],
      ['政策类型', '<a href="' + U.policiesUrl({ type: p.policyType }) + '">' + U.escapeHtml(p.policyType) + '</a>'],
      ['文件状态', U.escapeHtml(p.status)],
      ['来源类型', U.escapeHtml(sourceLabel)],
      ['来源核验状态', '<a href="' + U.policiesUrl({ verification: p.verificationStatus }) + '"><span class="badge badge-verify-' + verifyKey + '">' + U.escapeHtml(verifyLabel) + '</span></a>'],
      ['收录日期', '<span class="mono">' + U.formatDate(p.collectedDate) + '</span>'],
      ['历史修订', revisionCount ? (revisionCount + ' 次') : '无'],
      ['数据标识', p.isDemo
        ? '<span class="meta-demo">演示数据（虚构）</span>'
        : '<span class="meta-real">正式收录</span>']
    ];

    var keypointsHtml = p.keyPoints.map(function (k) {
      return '<li><span class="kp-body"><span class="kp-label">' + U.escapeHtml(k.label) + '</span>' +
        '<span class="kp-content">' + U.escapeHtml(k.content) + '</span></span></li>';
    }).join('');

    var tagsHtml = p.tags.map(function (t) { return '<span class="tag">' + U.escapeHtml(t) + '</span>'; }).join('');

    root.innerHTML = '' +
      '<nav class="breadcrumb" aria-label="面包屑导航">' +
        '<a href="index.html">首页</a><span class="sep">/</span>' +
        '<a href="policies.html">政策查询</a><span class="sep">/</span>' +
        '<a href="' + levelLink + '">' + U.escapeHtml(U.LEVEL_LABEL[p.level] || '政策') + '</a><span class="sep">/</span>' +
        '<span class="crumb-current">' + U.escapeHtml(p.title) + '</span>' +
      '</nav>' +

      '<article class="detail">' +
        '<header class="detail-head">' +
          '<div class="badge-row">' + U.badges(p, true) + '</div>' +
          '<h1 class="detail-title">' + U.escapeHtml(p.title) + '</h1>' +
          '<div class="meta-grid">' +
            metaItems.map(function (item) {
              return '<div class="meta-item"><span class="meta-label">' + item[0] + '</span>' +
                '<span class="meta-value">' + item[1] + '</span></div>';
            }).join('') +
          '</div>' +
        '</header>' +

        '<section class="detail-block">' +
          '<h2 class="block-title">政策摘要</h2>' +
          '<p class="summary-text">' + U.escapeHtml(p.summary) + '</p>' +
        '</section>' +

        '<section class="detail-block">' +
          '<h2 class="block-title">关键条款</h2>' +
          '<ol class="keypoints">' + keypointsHtml + '</ol>' +
        '</section>' +

        verifyHelpHtml(p) +

        originalTextHtml(p) +

        '<section class="detail-block">' +
          '<h2 class="block-title">原文与附件</h2>' +
          '<div class="link-cards">' +
            '<a class="link-card" href="' + U.escapeHtml(p.sourceUrl) + '" target="_blank" rel="noopener noreferrer">' +
              '<span class="link-icon" aria-hidden="true">' +
                '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
                  '<path d="M10 13a5 5 0 0 0 7 0l2-2a5 5 0 0 0-7-7l-1 1"></path>' +
                  '<path d="M14 11a5 5 0 0 0-7 0l-2 2a5 5 0 0 0 7 7l1-1"></path>' +
                '</svg>' +
              '</span>' +
              '<span class="link-text"><strong>' + linkTitle + '</strong><small>' + U.escapeHtml(linkSub) + '</small></span>' +
              '<span class="link-arrow" aria-hidden="true">↗</span>' +
            '</a>' +
            attachmentsHtml(p) +
          '</div>' +
          (isRepost && !p.isDemo ? '<p class="results-sub" style="margin-top:10px">本条来源为官方渠道转载的全文页；如需正式引用，请以原发文机关官网或政府公报发布的原文为准。</p>' : '') +
          (p.isDemo ? '<p class="results-sub" style="margin-top:10px">演示数据中的链接统一指向 example.com，仅用于展示链接字段，无法实际访问。</p>' : '') +
        '</section>' +

        relatedHtml(p, list) +
        revisionHtml(p) +

        noticeHtml(p) +

        '<div class="detail-block">' +
          '<h2 class="block-title">标签</h2>' +
          '<div class="tag-row">' + tagsHtml + '</div>' +
        '</div>' +

        '<nav class="detail-nav" aria-label="政策翻页">' +
          '<a class="btn btn-outline" id="back-to-list" href="policies.html">← 返回政策查询</a>' +
          '<div class="nav-links">' +
            pagerHtml(prev, '上一条（更新）', 'prev') +
            pagerHtml(next, '下一条（更早）', 'next') +
          '</div>' +
        '</nav>' +
      '</article>';
  }

  function init() {
    var params = new URLSearchParams(window.location.search);
    var id = params.get('id');

    if (!id) {
      root.innerHTML = errorHtml('缺少政策编号', '请在地址中提供政策编号，例如 detail.html?id=cn-2019-01。');
      return;
    }

    PolicyData.load()
      .then(function (data) {
        var list = data.policies;
        var policy = list.find(function (x) { return x.id === id; });

        if (!policy) {
          root.innerHTML = errorHtml('未找到该政策', '编号「' + id + '」不存在，可能已被删除或编号有误。');
          return;
        }

        document.title = policy.title + '｜中国设施农业政策数据库';
        var desc = document.querySelector('meta[name="description"]');
        if (desc) desc.setAttribute('content', policy.summary);

        U.syncDemoNotice(data.meta);
        if (U.fillMetaUpdated) U.fillMetaUpdated(data.meta);
        render(policy, list);
        restoreBackLink();
      })
      .catch(function (err) {
        root.innerHTML = errorHtml('数据加载失败', err.message + '。请确认 data/policies.js 与本页面在同一项目目录下。');
      });
  }

  document.addEventListener('DOMContentLoaded', init);
})();

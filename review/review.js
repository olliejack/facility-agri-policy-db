/* review.js — 本地审核台前端逻辑（无框架，仅本地服务下可用） */
(function () {
  'use strict';

  var state = { drafts: [], currentId: '', detail: null, validation: null, meta: null };

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function fetchJson(url, opts) {
    return fetch(url, opts).then(function (r) { return r.json(); });
  }
  function showLog(title, text) {
    $('log').hidden = false;
    $('log').querySelector('.rv-log-head span').textContent = title || '操作输出';
    $('log-body').textContent = text || '';
  }
  function hideLog() { $('log').hidden = true; }

  var VERIFY_LABEL = { pending: '待核实', partial: '部分核实', verified: '已核实', disputed: '存疑' };
  var REVIEW_LABEL = { pending_review: '待审核', approved: '已通过', rejected: '已拒绝' };

  function reviewBadge(status) {
    var key = status === 'approved' ? 'approved' : (status === 'rejected' ? 'rejected' : 'pending');
    return '<span class="rv-badge rv-badge-' + key + '">' + esc(REVIEW_LABEL[status] || status || '待审核') + '</span>';
  }
  function countBadges(v) {
    if (!v) return '<span class="rv-badge rv-badge-info">无校验报告</span>';
    var h = '';
    if (v.errors.length) h += '<span class="rv-badge rv-badge-err">错误 ' + v.errors.length + '</span>';
    if (v.warnings.length) h += '<span class="rv-badge rv-badge-warn">警告 ' + v.warnings.length + '</span>';
    if (v.manual.length) h += '<span class="rv-badge rv-badge-info">人工核对 ' + v.manual.length + '</span>';
    if (!h) h = '<span class="rv-badge rv-badge-ok">校验通过</span>';
    return h;
  }

  function load() {
    return fetchJson('/api/drafts').then(function (d) {
      state.drafts = d.drafts || [];
      state.meta = d;
      renderStats();
      renderList();
      if (state.currentId) {
        var exists = state.drafts.some(function (x) { return x.candidateId === state.currentId; });
        if (exists) select(state.currentId); else { state.currentId = ''; state.detail = null; renderDetailEmpty(); }
      }
    }).catch(function (e) { showLog('加载失败', String(e && e.message ? e.message : e)); });
  }

  function renderStats() {
    var ds = state.drafts;
    var pending = ds.filter(function (x) { return x.review.status === 'pending_review'; }).length;
    var approved = ds.filter(function (x) { return x.review.status === 'approved'; }).length;
    var rejected = ds.filter(function (x) { return x.review.status === 'rejected'; }).length;
    var promoted = ds.filter(function (x) { return x.review.promotedPolicyId; }).length;
    var m = state.meta || {};
    var reportNote = m.reportDate ? ('最近校验 ' + esc(m.reportDate)) : '尚无校验报告';
    if (m.isTestDir) reportNote += ' · 测试模式（禁止写入正式库）';
    $('stats').innerHTML =
      '<span class="rv-stat is-pending"><b>' + pending + '</b> 待审核</span>' +
      '<span class="rv-stat is-approved"><b>' + approved + '</b> 已通过</span>' +
      '<span class="rv-stat is-rejected"><b>' + rejected + '</b> 已拒绝</span>' +
      (promoted ? '<span class="rv-stat"><b>' + promoted + '</b> 已入库</span>' : '') +
      '<span class="rv-stat-sep"></span>' +
      '<span class="rv-muted">' + reportNote + '</span>' +
      '<span class="rv-promote"><button class="rv-btn" id="btn-promote"' + (approved ? '' : ' disabled') + '>写入正式库（' + approved + '）</button></span>';
    var b = $('btn-promote');
    if (b) b.addEventListener('click', onPromote);
  }

  function renderList() {
    var el = $('list');
    if (!state.drafts.length) { el.innerHTML = '<div class="rv-muted" style="padding:20px">没有草稿</div>'; return; }
    el.innerHTML = state.drafts.map(function (d) {
      var badges = reviewBadge(d.review.status) + countBadges(d.validation);
      if (d.dedupe.status === 'possible_duplicate') badges += '<span class="rv-badge rv-badge-warn">疑似重复</span>';
      if (d.dedupe.status === 'in_library') badges += '<span class="rv-badge rv-badge-info">库内已有</span>';
      if (d.dedupe.suspectedUpdate) badges += '<span class="rv-badge rv-badge-warn">疑似更新</span>';
      return '<button class="rv-card' + (d.candidateId === state.currentId ? ' is-active' : '') + '" data-id="' + esc(d.candidateId) + '">' +
        '<div class="rv-card-title">' + esc(d.title || '(无标题)') + '</div>' +
        '<div class="rv-card-meta">' + esc(d.province || d.sourceName || '') + ' · ' + esc(d.publishDate || '日期未知') + ' · ' + (d.bodyChars || 0) + ' 字</div>' +
        '<div class="rv-card-badges">' + badges + '</div>' +
        '</button>';
    }).join('');
    Array.prototype.forEach.call(el.querySelectorAll('.rv-card'), function (btn) {
      btn.addEventListener('click', function () { select(btn.getAttribute('data-id')); });
    });
  }

  function select(id) {
    state.currentId = id;
    renderList();
    fetchJson('/api/draft?id=' + encodeURIComponent(id)).then(function (r) {
      if (!r.ok) { showLog('读取草稿失败', r.error || ''); return; }
      state.detail = r.draft;
      state.validation = r.validation;
      renderDetail();
    });
  }

  function renderDetailEmpty() {
    $('detail').innerHTML = '<div class="rv-empty">从左侧选择一份草稿查看详情</div>';
  }

  function fmtList(arr, cls, codeKey) {
    if (!arr || !arr.length) return '';
    return '<div class="rv-issues">' + arr.map(function (x) {
      return '<div class="rv-issue ' + cls + '">' + (codeKey && x.code ? '<code>' + esc(x.code) + '</code>' : '') + esc(x.message || x) + '</div>';
    }).join('') + '</div>';
  }

  function renderDetail() {
    var d = state.detail, v = state.validation;
    if (!d) { renderDetailEmpty(); return; }
    var page = d.page || {}, src = d.source || {}, rv = d.review || {}, ai = d.ai || {};
    var url = src.finalUrl || src.pageUrl || (d.listing && d.listing.url) || '';
    var r = ai.result || null;

    var html = '';
    html += '<div class="rv-d-head"><h2 class="rv-d-title">' + esc(page.title || (d.listing && d.listing.title) || '(无标题)') + '</h2>' +
      (url ? '<a class="rv-btn" style="border-color:#cfd6cf;color:var(--green-700);background:#fff" href="' + esc(url) + '" target="_blank" rel="noopener">打开原文 ↗</a>' : '') + '</div>';

    var badges = reviewBadge(rv.status || d.reviewStatus || 'pending_review') + countBadges(v);
    if (d.dedupe && d.dedupe.status === 'possible_duplicate') badges += '<span class="rv-badge rv-badge-warn">疑似重复' + (d.dedupe.matchedPolicyIds && d.dedupe.matchedPolicyIds.length ? '：' + esc(d.dedupe.matchedPolicyIds.join(', ')) : '') + '</span>';
    if (d.dedupe && d.dedupe.status === 'in_library') badges += '<span class="rv-badge rv-badge-info">库内已有</span>';
    if (d.dedupe && d.dedupe.suspectedUpdate) badges += '<span class="rv-badge rv-badge-warn">疑似更新</span>';
    if (ai.status && ai.status !== 'ok') badges += '<span class="rv-badge rv-badge-info">字段未抽取（' + esc(ai.status) + '）</span>';
    html += '<div class="rv-d-badges">' + badges + '</div>';

    html += '<div class="rv-d-section"><h3>抓取信息</h3><dl class="rv-kv">' +
      '<dt>来源</dt><dd>' + esc(src.sourceName || '—') + '</dd>' +
      '<dt>省份 / 层级</dt><dd>' + esc(src.province || '—') + ' · ' + esc(src.level || '—') + '</dd>' +
      '<dt>发布时间（抓取）</dt><dd>' + esc(page.publishDate || '未识别') + '</dd>' +
      '<dt>文号（抓取）</dt><dd>' + esc(page.docNumber || '未识别') + '</dd>' +
      '<dt>发文机关（提示）</dt><dd>' + esc(page.agencyHint || '—') + '</dd>' +
      '<dt>正文长度</dt><dd>' + (page.bodyChars || 0) + ' 字</dd>' +
      '<dt>抓取时间</dt><dd>' + esc(d.fetchedAt || d.lastSeenAt || '—') + '</dd>' +
      (d.risks && d.risks.length ? '<dt>风险提示</dt><dd>' + d.risks.map(esc).join('<br>') + '</dd>' : '') +
      '</dl></div>';

    html += '<div class="rv-d-section"><h3>草稿校验</h3>';
    if (!v) html += '<div class="rv-muted">尚无校验报告，可点击顶部「重新校验草稿」。</div>';
    else {
      if (!v.errors.length && !v.warnings.length && !v.manual.length) html += '<div class="rv-issue">无错误、无警告、无人工核对项</div>';
      if (v.errors.length) html += '<div class="rv-muted" style="margin-bottom:4px">阻断错误（' + v.errors.length + '）</div>' + fmtList(v.errors, 'is-err', true);
      if (v.warnings.length) html += '<div class="rv-muted" style="margin:10px 0 4px">警告（' + v.warnings.length + '）</div>' + fmtList(v.warnings, 'is-warn', true);
      if (v.manual.length) html += '<div class="rv-muted" style="margin:10px 0 4px">人工核对项（' + v.manual.length + '）</div>' + fmtList(v.manual, 'is-manual', true);
    }
    html += '</div>';

    // 审核操作
    html += '<div class="rv-d-section"><h3>人工审核</h3><div class="rv-review-box">' +
      '<div class="rv-form-row"><label for="rv-reviewer">审核人</label><input type="text" id="rv-reviewer" value="' + esc(localStorage.getItem('rv-reviewer') || '头儿') + '"></div>' +
      '<div class="rv-form-row"><label for="rv-verify">核验状态</label><select id="rv-verify">' +
      ['pending', 'partial', 'verified', 'disputed'].map(function (k) {
        return '<option value="' + k + '"' + ((rv.verificationStatus || 'pending') === k ? ' selected' : '') + '>' + VERIFY_LABEL[k] + '（' + k + '）</option>';
      }).join('') + '</select></div>' +
      '<div class="rv-form-row"><label for="rv-comment">审核意见</label><textarea id="rv-comment" placeholder="通过时建议写明核对结论；拒绝时必填原因">' + esc(rv.comment || '') + '</textarea></div>' +
      '<div class="rv-checklist" id="rv-checklist" hidden>' +
      '<label><input type="checkbox" value="source"> 来源已核对</label>' +
      '<label><input type="checkbox" value="fields"> 字段已核对</label>' +
      '<label><input type="checkbox" value="evidence"> 证据已核对</label>' +
      '<label><input type="checkbox" value="status"> 效力已核对</label>' +
      '</div>' +
      '<div class="rv-btns">' +
      '<button class="rv-btn-approve" data-act="approve">通过</button>' +
      '<button class="rv-btn-reject" data-act="reject">拒绝</button>' +
      '<button class="rv-btn-reset" data-act="reset">重置审核</button>' +
      '</div>' +
      (rv.status && rv.status !== 'pending_review' ? '<div class="rv-cur-review">当前审核：' + esc(REVIEW_LABEL[rv.status] || rv.status) +
        (rv.reviewer ? ' · 审核人 ' + esc(rv.reviewer) : '') + (rv.reviewedAt ? ' · ' + esc(rv.reviewedAt) : '') +
        (rv.verificationStatus ? ' · 核验状态 ' + esc(VERIFY_LABEL[rv.verificationStatus] || rv.verificationStatus) : '') +
        (rv.promotedPolicyId ? ' · 已入库 ' + esc(rv.promotedPolicyId) : '') +
        (rv.comment ? '<br>意见：' + esc(rv.comment) : '') + '</div>' : '') +
      '<div class="rv-msg" id="rv-msg"></div>' +
      '</div></div>';

    // 抽取字段
    html += '<div class="rv-d-section"><h3>抽取字段</h3>';
    if (!r) {
      html += '<div class="rv-muted">该草稿尚未完成字段抽取（ai.status = ' + esc(ai.status || 'none') + '）。可先运行每日自动化任务，或按 <code>tools/apply-ai.js</code> 说明回填后再审核。</div>';
    } else {
      var rows = [
        ['标题', r.title], ['发文机关', r.agency], ['文号', r.docNumber], ['发布日期', r.publishDate],
        ['实施日期', r.effectiveDate || '—'], ['失效日期', r.expiryDate || '—'], ['层级', r.level], ['省份 / 地区', (r.province || '') + ' ' + (r.regionLabel || '')],
        ['政策类型', r.policyType], ['文件状态', r.status], ['有效性', r.validity], ['来源类型', r.sourceType],
        ['核验状态（AI 建议）', r.verificationStatus], ['摘要', r.summary]
      ];
      html += '<dl class="rv-kv">' + rows.map(function (x) { return '<dt>' + esc(x[0]) + '</dt><dd>' + esc(x[1] || '—') + '</dd>'; }).join('') + '</dl>';
      if (r.keyPoints && r.keyPoints.length) {
        html += '<div style="margin-top:12px"><div class="rv-muted" style="margin-bottom:4px">要点（' + r.keyPoints.length + '）</div><ul class="rv-points">' +
          r.keyPoints.map(function (k) { return '<li><b>' + esc(k.label) + '</b>：' + esc(k.content) + '</li>'; }).join('') + '</ul></div>';
      }
      var evKeys = r.evidence ? Object.keys(r.evidence) : [];
      if (evKeys.length) {
        html += '<div style="margin-top:12px"><div class="rv-muted" style="margin-bottom:4px">证据引文</div><ul class="rv-ev">';
        evKeys.forEach(function (k) {
          (r.evidence[k] || []).forEach(function (e) {
            html += '<li><b>' + esc(k) + '</b>：' + esc(e.quote) + '<span class="rv-ev-loc">' + esc(e.location || '') + (e.source ? ' · ' + esc(e.source) : '') + '</span></li>';
          });
        });
        html += '</ul></div>';
      }
      if (ai.warnings && ai.warnings.length) {
        html += '<div style="margin-top:12px"><div class="rv-muted" style="margin-bottom:4px">抽取警告（' + ai.warnings.length + '）</div><div class="rv-issues">' +
          ai.warnings.map(function (w) { return '<div class="rv-issue is-warn">' + esc(w) + '</div>'; }).join('') + '</div></div>';
      }
    }
    html += '</div>';

    // 原文
    var body = page.bodyText || page.bodyExcerpt || '';
    html += '<div class="rv-d-section"><h3>原文正文（' + (body.length || 0) + ' 字）</h3>' +
      (body ? '<pre class="rv-text">' + esc(body) + '</pre>' : '<div class="rv-muted">无正文文本（正文过短或抓取失败），请打开原文链接核对。</div>') + '</div>';

    $('detail').innerHTML = html;

    // 绑定事件
    var verifySel = $('rv-verify');
    var ck = $('rv-checklist');
    function syncChecklist() { ck.hidden = verifySel.value !== 'verified'; }
    verifySel.addEventListener('change', syncChecklist);
    syncChecklist();

    Array.prototype.forEach.call($('detail').querySelectorAll('.rv-btns button[data-act]'), function (btn) {
      btn.addEventListener('click', function () { submitReview(btn.getAttribute('data-act')); });
    });
  }

  function msg(text, isErr) {
    var el = $('rv-msg');
    if (!el) { showLog(isErr ? '操作失败' : '操作结果', text); return; }
    el.className = 'rv-msg ' + (isErr ? 'is-err' : 'is-ok');
    el.textContent = text;
  }

  function submitReview(action) {
    var reviewer = ($('rv-reviewer') && $('rv-reviewer').value || '').trim();
    if (!reviewer) { msg('请填写审核人', true); return; }
    localStorage.setItem('rv-reviewer', reviewer);
    var payload = {
      id: state.currentId, action: action, reviewer: reviewer,
      verification: $('rv-verify') ? $('rv-verify').value : '',
      comment: $('rv-comment') ? $('rv-comment').value.trim() : ''
    };
    if (action === 'approve' && payload.verification === 'verified') {
      var boxes = $('rv-checklist') ? $('rv-checklist').querySelectorAll('input[type=checkbox]:checked') : [];
      payload.checklist = Array.prototype.map.call(boxes, function (b) { return b.value; }).join(',');
    }
    if (action === 'reject' && !payload.comment) { msg('拒绝时必须填写原因', true); return; }
    fetchJson('/api/review', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }).then(function (r) {
      if (r.ok) {
        var text = (r.stdout || '').trim().split('\n').filter(function (x) { return x.indexOf('下一步') < 0; }).join('\n');
        showLog('审核已记录：' + action, text);
        load();
      } else {
        msg((r.error || (r.stdout || '') + (r.stderr || '') || '操作失败').trim(), true);
        showLog('审核失败', (r.error || '') + '\n' + (r.stdout || '') + '\n' + (r.stderr || ''));
      }
    }).catch(function (e) { msg('请求失败：' + (e && e.message ? e.message : e), true); });
  }

  function onPromote() {
    var approved = state.drafts.filter(function (x) { return x.review.status === 'approved'; }).length;
    if (!approved) return;
    if (!window.confirm('将把 ' + approved + ' 份已通过草稿写入正式库 data/policies.json（会运行校验，失败自动回滚）。写入后还需提交 PR 并合并才会发布到网站。继续？')) return;
    showLog('写入正式库', '正在执行 promote-drafts.js --apply ……');
    fetchJson('/api/promote', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).then(function (r) {
      showLog(r.ok ? '写入正式库成功' : '写入正式库失败', (r.stdout || '') + (r.stderr ? '\n' + r.stderr : '') + (r.error ? '\n' + r.error : ''));
      load();
    }).catch(function (e) { showLog('写入失败', String(e && e.message ? e.message : e)); });
  }

  function onValidate() {
    showLog('重新校验草稿', '正在运行 validate-drafts.js（需要联网检查来源链接，可能需要几十秒）……');
    fetchJson('/api/validate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).then(function (r) {
      showLog('校验完成', (r.stdout || '') + (r.stderr ? '\n' + r.stderr : ''));
      load();
    }).catch(function (e) { showLog('校验失败', String(e && e.message ? e.message : e)); });
  }

  document.addEventListener('DOMContentLoaded', function () {
    $('btn-refresh').addEventListener('click', function () { hideLog(); load(); });
    $('btn-validate').addEventListener('click', onValidate);
    $('log-close').addEventListener('click', hideLog);
    load();
  });
})();

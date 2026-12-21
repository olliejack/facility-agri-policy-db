/* =============================================================
   stats.js — 全站统一统计口径（浏览器 + Node 共用）
   浏览器：window.PolicyStats；Node：require('./js/stats.js')

   口径约定：
   - 政策层级 level、有效性 validity、核验状态 verificationStatus 三套字段相互独立
   - 地区覆盖只统计大陆省级行政区，排除「全国」记录
   - 待核验 = partial + pending + disputed（不改变有效性归类）
   ============================================================= */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PolicyStats = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var MAINLAND_TOTAL = 31;
  var LEVELS = ['national', 'province', 'local'];
  var VALIDITIES = ['effective', 'pending_effective', 'amended', 'repealed', 'expired'];
  var VERIFICATIONS = ['verified', 'partial', 'pending', 'disputed'];

  function emptyCounts(keys) {
    var o = {};
    keys.forEach(function (k) { o[k] = 0; });
    return o;
  }

  function sortedUnique(obj) {
    return Object.keys(obj).sort(function (a, b) { return a.localeCompare(b, 'zh-Hans-CN'); });
  }

  /** 全局统计：首页、数据概览、README 与校验脚本共用 */
  function compute(policies, meta) {
    policies = Array.isArray(policies) ? policies : [];

    var byLevel = emptyCounts(LEVELS);
    var byValidity = emptyCounts(VALIDITIES);
    var byVerification = emptyCounts(VERIFICATIONS);
    var byStatus = {};
    var covered = {};
    var provincialCovered = {};

    policies.forEach(function (p) {
      if (!p) return;
      if (byLevel[p.level] !== undefined) byLevel[p.level]++;
      if (byValidity[p.validity] !== undefined) byValidity[p.validity]++;
      if (byVerification[p.verificationStatus] !== undefined) byVerification[p.verificationStatus]++;
      if (p.status) byStatus[p.status] = (byStatus[p.status] || 0) + 1;

      if (p.province && p.province !== '全国') {
        covered[p.province] = 1;
        if (p.level === 'province') provincialCovered[p.province] = 1;
      }
    });

    var coveredProvinces = sortedUnique(covered);
    var provincialLevelProvinces = sortedUnique(provincialCovered);

    var needsVerify = byVerification.partial + byVerification.pending + byVerification.disputed;
    var historical = byValidity.amended + byValidity.repealed + byValidity.expired;

    return {
      total: policies.length,
      byLevel: byLevel,
      byValidity: byValidity,
      byVerification: byVerification,
      byStatus: byStatus,
      effective: byValidity.effective,
      pending: byValidity.pending_effective,
      amended: byValidity.amended,
      repealed: byValidity.repealed,
      expired: byValidity.expired,
      historical: historical,
      verified: byVerification.verified,
      partial: byVerification.partial,
      pendingVerify: byVerification.pending,
      disputed: byVerification.disputed,
      needsVerify: needsVerify,
      coveredProvinces: coveredProvinces,
      coveredCount: coveredProvinces.length,
      provincialLevelCount: provincialLevelProvinces.length,
      mainlandTotal: MAINLAND_TOTAL,
      updatedAt: (meta && meta.updatedAt) || '',
      dataVersion: (meta && meta.version) || '',
      schemaVersion: (meta && meta.schemaVersion) || ''
    };
  }

  /** 按省份聚合（地图卡片与省份页共用）；全国政策不归入任何省份 */
  function byProvince(policies) {
    var map = {};
    (policies || []).forEach(function (p) {
      var name = p.province;
      if (!name || name === '全国') return;
      if (!map[name]) {
        map[name] = {
          all: [], effective: 0, pending: 0, historical: 0, needsVerify: 0,
          latestPublish: '', latestCollected: '', verified: 0
        };
      }
      var d = map[name];
      d.all.push(p);
      if (p.validity === 'effective') d.effective++;
      else if (p.validity === 'pending_effective') d.pending++;
      else d.historical++;
      if (p.verificationStatus && p.verificationStatus !== 'verified') d.needsVerify++;
      else if (p.verificationStatus === 'verified') d.verified++;
      var pub = p.publishDate || '';
      if (pub > d.latestPublish) d.latestPublish = pub;
      var col = p.collectedDate || '';
      if (col > d.latestCollected) d.latestCollected = col;
    });
    Object.keys(map).forEach(function (name) {
      var d = map[name];
      d.all.sort(function (a, b) {
        return String(b.publishDate || '').localeCompare(String(a.publishDate || ''));
      });
      d.top2 = d.all.slice(0, 2);
    });
    return map;
  }

  return {
    MAINLAND_TOTAL: MAINLAND_TOTAL,
    LEVELS: LEVELS,
    VALIDITIES: VALIDITIES,
    VERIFICATIONS: VERIFICATIONS,
    compute: compute,
    byProvince: byProvince
  };
});

# 政策草稿校验报告（2026-12-30）

- 生成时间：2026-12-30 10:24:51
- 草稿数：7（技术校验通过 5 / 阻断 2 / 待人工审核 7）
- AI 状态：ok 6 · skipped_no_key 1
- 疑似政策更新：1 条；疑似重复：1 条
- 说明：本报告只做结构与技术校验。**法律效力、正式/征求意见状态、失效判断必须人工复核**；草稿不会自动写入 `data/policies.json`，也不会计入网站正式统计。

## 一、汇总

| 候选ID | 标题 | 来源 | AI | 阻断错误 | 警告 | 人工核对 | 疑似更新 | 结论 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1d81b9c22489 | 云南省自然资源厅 云南省农业农村厅关于进一步改进设施农业用地管理有关问题的通知 | 云南省 | ok | 0 | 7 | 7 | — | 通过技术校验，待人工审核 |
| 2b77f297df35 | 设施农业应对强降雪天气指导意见 | 内蒙古自治区 | ok | 0 | 6 | 4 | — | 通过技术校验，待人工审核 |
| 80c6840ea7f0 | 自然资源部相关司局负责人解读《关于完善设施农用地管理的通知》 | 陕西省 | skipped_no_key | 1 | 0 | 0 | — | 阻断 |
| a4ac37f60a2d | 《河南省自然资源厅 河南省农业农村厅 河南省林业局关于进一步做好设施种植业发展用 | 河南省 | ok | 1 | 7 | 4 | 是 | 阻断 |
| cd3ba6e2b27c | 《山东省设施农用地管理办法（征求意见稿）》意见征集及采纳情况说明 | 山东省 | ok | 0 | 6 | 5 | — | 通过技术校验，待人工审核 |
| d83db46d33d2 | 全省现代设施农业建设推进会召开 | 江苏省 | ok | 0 | 8 | 6 | — | 通过技术校验，待人工审核 |
| f9837f4e28c7 | 全省现代设施农业建设推进会召开 | 江苏省 | ok | 0 | 7 | 5 | — | 通过技术校验，待人工审核 |

## 二、逐条明细

### 1d81b9c22489 · 云南省自然资源厅 云南省农业农村厅关于进一步改进设施农业用地管理有关问题的通知

- 来源：https://dnr.yn.gov.cn/zwgk/zcwj/xzgfxwj/202009/t20200928_3658667.html（云南省自然资源厅 · 行政规范性文件，云南省）
- 草稿：`data/drafts/2026-12/candidate-1d81b9c22489.json`
- AI 建议：status=正式文件 · validity=空 · docNumber=无文号（原文字面有局部缺失，待全文核对） · publishDate=2020-09-28 · verificationStatus=pending
- 警告：
  - [AI_WARNING] 正文未载明文号；页面元数据中的“云国土资〔2016〕174号”系被废止旧文件文号，已忽略。本文件文号需人工核对原件。
  - [AI_WARNING] 正文未载明具体实施日期，effectiveDate 留空，expiryDate 无法确定，validity 留空；正文载明“本《通知》有效期为5年”，落款日期“2020年9月10日”，按此推算有效期约至2025年9月，可能已到期（expired），具体到期日与当前效力需人工确认后补填 expiryDate 并核定 validity。
  - [AI_WARNING] 2026-12-29 用户审核记录为“拒绝”（草稿 review.status=rejected）。本次仍按待审核列出以便复核；如需维持拒绝，请勿在回复中将本编号列为“通过”。
  - [AI_WARNING] 附件“下载文字版”（.doc 旧格式）与“下载图片版”（PDF 无文字层）无法自动解析文字，需人工核验；附件1-3（docx）文字已解析。
  - [AI_WARNING] 库内另有云南省现行文件 yunnan-2025-01（云自然资〔2025〕172号，2025-10-16，effective），本文件为2020年旧文件，未检出明确废止关系，需人工核对是否已被替代。
  - [AI_WARNING] evidence 中 status / validity 的引文仅间接证明正式通知性质与5年有效期，属推断性依据，需人工复核。
  - [AI_WARNING] 关键字段 docNumber 缺少原文证据，需人工核对
- 需人工核对：
  - [ATTACHMENT_TEXT_UNPARSED] 附件无法自动解析（doc_legacy_format_unsupported），需人工核验：下载文字版
  - [ATTACHMENT_TEXT_UNPARSED] 附件无法自动解析（pdf_no_text_layer），需人工核验：下载图片版
  - [EVIDENCE_MISSING] 字段 docNumber 缺少原文证据，需人工核对
  - [EVIDENCE_QUOTE_NOT_FOUND] 字段 publishDate 的证据引文未在已存正文中逐字命中（可能来自附件或经改写），需人工核对：2020年9月28日
  - [EVIDENCE_MISSING] 字段 effectiveDate 缺少原文证据，需人工核对
  - [DRAFT_RISK] 附件需人工核验：下载文字版（doc_legacy_format_unsupported）
  - [DRAFT_RISK] 附件需人工核验：下载图片版（pdf_no_text_layer）

### 2b77f297df35 · 设施农业应对强降雪天气指导意见

- 来源：https://nmt.nmg.gov.cn/xw/nmyw/202612/t20261207_2986971.html（内蒙古自治区农牧厅 · 首页，内蒙古自治区）
- 草稿：`data/drafts/2026-12/candidate-2b77f297df35.json`
- AI 建议：status=工作部署 · validity=空 · docNumber=无文号（技术指导意见） · publishDate=2026-12-05 · verificationStatus=pending
- 警告：
  - [AI_WARNING] 本文为设施农业防灾减灾技术指导意见（工作部署类），非设施农业用地政策文件，建议拒绝。
  - [AI_WARNING] 发布机关为内蒙古自治区农牧业技术推广中心（信息来源：内蒙古自治区农牧业技术推广中心经济作物技术处），页面发布栏目为内蒙古自治区农牧厅首页。
  - [AI_WARNING] 发布日期取自页面元数据（2026-12-05），正文未载明发布日期；正文未载明文号、实施日期、有效期，validity 无法从原文判定，留空。
  - [AI_WARNING] 本文为历史残留草稿（12月上旬抓取），本次未在当日候选清单中。
  - [AI_WARNING] 2026-12-29 用户审核记录为“拒绝”（草稿 review.status=rejected）。本次仍按待审核列出以便复核；如需维持拒绝，请勿在回复中将本编号列为“通过”。
  - [AI_WARNING] 关键字段 docNumber 缺少原文证据，需人工核对
- 需人工核对：
  - [EVIDENCE_MISSING] 字段 docNumber 缺少原文证据，需人工核对
  - [EVIDENCE_MISSING] 字段 effectiveDate 缺少原文证据，需人工核对
  - [EVIDENCE_MISSING] 字段 expiryDate 缺少原文证据，需人工核对
  - [DRAFT_RISK] 未从页面或附件中识别到文号，需人工核对原文

### 80c6840ea7f0 · 自然资源部相关司局负责人解读《关于完善设施农用地管理的通知》

- 来源：https://zrzyt.shaanxi.gov.cn/zcfg/zcjd/202611/t20261102_3709027.html（陕西省自然资源厅 · 政策文件，陕西省）
- 草稿：`data/drafts/2026-12/candidate-80c6840ea7f0.json`
- AI 状态：skipped_no_key（未配置 DEEPSEEK_API_KEY：候选与草稿已保留，等待人工处理或配置 Key 后重新运行）
- **阻断错误**：
  - [AI_NOT_READY] AI 抽取未完成（状态 skipped_no_key），草稿不得进入可发布队列：未配置 DEEPSEEK_API_KEY：候选与草稿已保留，等待人工处理或配置 Key 后重新运行

### a4ac37f60a2d · 《河南省自然资源厅 河南省农业农村厅 河南省林业局关于进一步做好设施种植业发展用地保障的通知（试行） 》政策解读

- 来源：https://dnr.henan.gov.cn/2025/11-13/3245103.html（河南省自然资源厅 · 法规文件，河南省）
- 草稿：`data/drafts/2026-12/candidate-a4ac37f60a2d.json`
- AI 建议：status=转载解读 · validity=effective · docNumber=无文号（政策解读，页面未载明文号） · publishDate=2025-11-12 · verificationStatus=pending
- **阻断错误**：
  - [DUPLICATE_IN_LIBRARY] 与正式库记录重复：henan-2025-01(similarTitle)、ha-2025-01(url)
- 警告：
  - [SUSPECTED_UPDATE] 正文 Hash 与库内记录或历史版本不一致，进入「疑似政策更新」队列，不自动覆盖旧记录
  - [AI_WARNING] 本文为政策解读，非正式文件条文；对应的正式文件 henan-2025-01（豫自然资规〔2025〕12号）已在库内，本页URL（3245103）与库内正式文件URL（3245100）不同。
  - [AI_WARNING] agency 取页面来源机关“河南省自然资源厅”（页面未署解读发布机关）；解读所涉三部门联合发文见正文第1段。
  - [AI_WARNING] 发布日期取自页面元数据（2025-11-12），正文未载明发布日期；页面URL路径日期为2025-11-13。
  - [AI_WARNING] 正文未载明文号、实施日期、有效期；validity 按现行有效文件对应的解读填 effective，需人工核对。
  - [AI_WARNING] 2026-12-29 用户审核记录为“拒绝”（草稿 review.status=rejected）。本次仍按待审核列出以便复核；如需维持拒绝，请勿在回复中将本编号列为“通过”。
  - [AI_WARNING] 关键字段 docNumber 缺少原文证据，需人工核对
- 需人工核对：
  - [EVIDENCE_MISSING] 字段 docNumber 缺少原文证据，需人工核对
  - [EVIDENCE_MISSING] 字段 effectiveDate 缺少原文证据，需人工核对
  - [EVIDENCE_MISSING] 字段 expiryDate 缺少原文证据，需人工核对
  - [DRAFT_RISK] 未从页面或附件中识别到文号，需人工核对原文

### cd3ba6e2b27c · 《山东省设施农用地管理办法（征求意见稿）》意见征集及采纳情况说明

- 来源：http://dnr.shandong.gov.cn/online_30077/yjzj/202611/t20261130_5041151.html（山东省自然资源厅 · 意见征集，山东省）
- 草稿：`data/drafts/2026-12/candidate-cd3ba6e2b27c.json`
- AI 建议：status=工作部署 · validity=空 · docNumber=无文号 · publishDate=2026-11-30 · verificationStatus=pending
- 警告：
  - [AI_WARNING] 本文为征求意见稿意见征集及采纳情况说明，非政策文件条文，建议拒绝。
  - [AI_WARNING] 无文号、无实施日期、无有效期，validity 留空；status 暂按“工作部署”归类。
  - [AI_WARNING] 2026-12-29 用户审核记录为“拒绝”（草稿 review.status=rejected）。本次仍按待审核列出以便复核；如需维持拒绝，请勿在回复中将本编号列为“通过”。
  - [AI_WARNING] 关键字段 docNumber 缺少原文证据，需人工核对
  - [AI_WARNING] 关键字段 validity 为空，需人工核对原文补充
  - [AI_WARNING] 关键字段 validity 缺少原文证据，需人工核对
- 需人工核对：
  - [EVIDENCE_MISSING] 字段 docNumber 缺少原文证据，需人工核对
  - [EVIDENCE_MISSING] 字段 effectiveDate 缺少原文证据，需人工核对
  - [EVIDENCE_MISSING] 字段 expiryDate 缺少原文证据，需人工核对
  - [EVIDENCE_MISSING] 字段 validity 缺少原文证据，需人工核对
  - [DRAFT_RISK] 未从页面或附件中识别到文号，需人工核对原文

### d83db46d33d2 · 全省现代设施农业建设推进会召开

- 来源：https://nynct.jiangsu.gov.cn/art/2026/12/15/art_12590_11874999.html（江苏省农业农村厅 · 首页，江苏省）
- 草稿：`data/drafts/2026-12/candidate-d83db46d33d2.json`
- AI 建议：status=工作部署 · validity=空 · docNumber=无文号 · publishDate=2026-12-15 · verificationStatus=pending
- 警告：
  - [AI_WARNING] 页面正文仅58字，未获取实质内容（可能为脚本渲染或视频页），未识别到任何政策条款，建议拒绝或人工浏览器核验原文。
  - [AI_WARNING] 标题为会议新闻，属工作动态类报道，建议拒绝。
  - [AI_WARNING] 与 f9837f4e28c7 同题（均为“全省现代设施农业建设推进会召开”），疑为同一会议的不同栏目转载，需人工比对。
  - [AI_WARNING] 无文号、无实施日期、无有效期，validity 留空；status 暂按“工作部署”归类。
  - [AI_WARNING] 2026-12-29 用户审核记录为“拒绝”（草稿 review.status=rejected）。本次仍按待审核列出以便复核；如需维持拒绝，请勿在回复中将本编号列为“通过”。
  - [AI_WARNING] 关键字段 docNumber 缺少原文证据，需人工核对
  - [AI_WARNING] 关键字段 validity 为空，需人工核对原文补充
  - [AI_WARNING] 关键字段 validity 缺少原文证据，需人工核对
- 需人工核对：
  - [EVIDENCE_MISSING] 字段 docNumber 缺少原文证据，需人工核对
  - [EVIDENCE_MISSING] 字段 effectiveDate 缺少原文证据，需人工核对
  - [EVIDENCE_MISSING] 字段 expiryDate 缺少原文证据，需人工核对
  - [EVIDENCE_MISSING] 字段 validity 缺少原文证据，需人工核对
  - [DRAFT_RISK] 页面正文抽取仅 58 字（可能为脚本渲染、视频页或正文位于附件），需人工核验原文
  - [DRAFT_RISK] 未从页面或附件中识别到文号，需人工核对原文

### f9837f4e28c7 · 全省现代设施农业建设推进会召开

- 来源：https://nynct.jiangsu.gov.cn/art/2026/12/11/art_12433_11873455.html（江苏省农业农村厅 · 首页，江苏省）
- 草稿：`data/drafts/2026-12/candidate-f9837f4e28c7.json`
- AI 建议：status=工作部署 · validity=空 · docNumber=无文号 · publishDate=2026-12-11 · verificationStatus=pending
- 警告：
  - [AI_WARNING] 本文为会议新闻（工作动态），非政策文件，建议拒绝。
  - [AI_WARNING] 会议日期为12月10日，页面发布日期为2026-12-11（meta:pubdate）；正文未载明文号、实施日期、有效期，validity 留空；status 暂按“工作部署”归类。
  - [AI_WARNING] 与 d83db46d33d2 同题（均为“全省现代设施农业建设推进会召开”），疑为同一会议的不同栏目发布，需人工比对。
  - [AI_WARNING] 2026-12-29 用户审核记录为“拒绝”（草稿 review.status=rejected）。本次仍按待审核列出以便复核；如需维持拒绝，请勿在回复中将本编号列为“通过”。
  - [AI_WARNING] 关键字段 docNumber 缺少原文证据，需人工核对
  - [AI_WARNING] 关键字段 validity 为空，需人工核对原文补充
  - [AI_WARNING] 关键字段 validity 缺少原文证据，需人工核对
- 需人工核对：
  - [EVIDENCE_MISSING] 字段 docNumber 缺少原文证据，需人工核对
  - [EVIDENCE_MISSING] 字段 effectiveDate 缺少原文证据，需人工核对
  - [EVIDENCE_MISSING] 字段 expiryDate 缺少原文证据，需人工核对
  - [EVIDENCE_MISSING] 字段 validity 缺少原文证据，需人工核对
  - [DRAFT_RISK] 未从页面或附件中识别到文号，需人工核对原文

## 三、疑似政策更新队列

- a4ac37f60a2d：《河南省自然资源厅 河南省农业农村厅 河南省林业局关于进一步做好设施种植业发展用地保障的通知（试行） 》政策解读（不自动覆盖旧记录，需人工比对原文）

## 四、疑似重复

- a4ac37f60a2d：henan-2025-01（similarTitle，0.96）、ha-2025-01（url，1）

## 五、人工审核清单（逐条确认）

- [ ] 文件性质：正式文件 / 征求意见稿 / 政策答复 / 工作部署 / 转载解读
- [ ] 文号、发文机关、发布日期、实施日期、失效日期与原文逐字核对
- [ ] 有效性（effective / pending_effective / amended / repealed / expired）及依据
- [ ] 摘要与关键条款是否忠实原文，是否把解读/新闻当成条文
- [ ] 来源核验等级（verified / partial / pending / disputed）由人工最终确定
- [ ] 审核通过后，手工写入 `data/policies.json` 并运行 `node tools/build-data.js`、`node tools/check-data.js --strict`、`node tools/check-readme.js`

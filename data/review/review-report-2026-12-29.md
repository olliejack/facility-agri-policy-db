# 政策草稿校验报告（2026-12-29）

- 生成时间：2026-12-29 13:13:45
- 草稿数：7（技术校验通过 1 / 阻断 6 / 待人工审核 7）
- AI 状态：skipped_no_key 6 · ok 1
- 疑似政策更新：0 条；疑似重复：0 条
- 说明：本报告只做结构与技术校验。**法律效力、正式/征求意见状态、失效判断必须人工复核**；草稿不会自动写入 `data/policies.json`，也不会计入网站正式统计。

## 一、汇总

| 候选ID | 标题 | 来源 | AI | 阻断错误 | 警告 | 人工核对 | 疑似更新 | 结论 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1d81b9c22489 | 云南省自然资源厅 云南省农业农村厅关于进一步改进设施农业用地管理有关问题的通知 | 云南省 | skipped_no_key | 1 | 0 | 0 | — | 阻断 |
| 2b77f297df35 | 设施农业应对强降雪天气指导意见 | 内蒙古自治区 | skipped_no_key | 1 | 0 | 0 | — | 阻断 |
| 80c6840ea7f0 | 自然资源部相关司局负责人解读《关于完善设施农用地管理的通知》 | 陕西省 | ok | 0 | 6 | 6 | — | 通过技术校验，待人工审核 |
| a4ac37f60a2d | 《河南省自然资源厅 河南省农业农村厅 河南省林业局关于进一步做好设施种植业发展用 | 河南省 | skipped_no_key | 1 | 0 | 0 | — | 阻断 |
| cd3ba6e2b27c | 《山东省设施农用地管理办法（征求意见稿）》意见征集及采纳情况说明 | 山东省 | skipped_no_key | 1 | 0 | 0 | — | 阻断 |
| d83db46d33d2 | 全省现代设施农业建设推进会召开 | 江苏省 | skipped_no_key | 1 | 0 | 0 | — | 阻断 |
| f9837f4e28c7 | 全省现代设施农业建设推进会召开 | 江苏省 | skipped_no_key | 1 | 0 | 0 | — | 阻断 |

## 二、逐条明细

### 1d81b9c22489 · 云南省自然资源厅 云南省农业农村厅关于进一步改进设施农业用地管理有关问题的通知

- 来源：https://dnr.yn.gov.cn/zwgk/zcwj/xzgfxwj/202009/t20200928_3658667.html（云南省自然资源厅 · 行政规范性文件，云南省）
- 草稿：`data/drafts/2026-12/candidate-1d81b9c22489.json`
- AI 状态：skipped_no_key（未配置 DEEPSEEK_API_KEY：候选与草稿已保留，等待人工处理或配置 Key 后重新运行）
- **阻断错误**：
  - [AI_NOT_READY] AI 抽取未完成（状态 skipped_no_key），草稿不得进入可发布队列：未配置 DEEPSEEK_API_KEY：候选与草稿已保留，等待人工处理或配置 Key 后重新运行

### 2b77f297df35 · 设施农业应对强降雪天气指导意见

- 来源：https://nmt.nmg.gov.cn/xw/nmyw/202612/t20261207_2986971.html（内蒙古自治区农牧厅 · 首页，内蒙古自治区）
- 草稿：`data/drafts/2026-12/candidate-2b77f297df35.json`
- AI 状态：skipped_no_key（未配置 DEEPSEEK_API_KEY：候选与草稿已保留，等待人工处理或配置 Key 后重新运行）
- **阻断错误**：
  - [AI_NOT_READY] AI 抽取未完成（状态 skipped_no_key），草稿不得进入可发布队列：未配置 DEEPSEEK_API_KEY：候选与草稿已保留，等待人工处理或配置 Key 后重新运行

### 80c6840ea7f0 · 自然资源部相关司局负责人解读《关于完善设施农用地管理的通知》

- 来源：https://zrzyt.shaanxi.gov.cn/zcfg/zcjd/202611/t20261102_3709027.html（陕西省自然资源厅 · 政策文件，陕西省）
- 草稿：`data/drafts/2026-12/candidate-80c6840ea7f0.json`
- AI 建议：status=转载解读 · validity=effective · docNumber=无文号（政策解读，2026-11-02 发布） · publishDate=2026-11-02 · verificationStatus=pending
- 警告：
  - [AI_WARNING] 本文为政策解读（司局负责人答记者问），非正式政策文件；对应的正式文件 cn-2026-01 已在库内。
  - [AI_WARNING] 无文号、无施行日期与有效期；docNumber 填写说明性文字，validity 按现行有效政策对应的解读填 effective，需人工核对。
  - [AI_WARNING] 发布日期取自页面元数据（2026-11-02），正文未载明发布日期。
  - [AI_WARNING] 关键字段 docNumber 缺少原文证据，需人工核对
  - [AI_WARNING] 关键字段 publishDate 缺少原文证据，需人工核对
  - [AI_WARNING] 关键字段 validity 缺少原文证据，需人工核对
- 需人工核对：
  - [EVIDENCE_MISSING] 字段 docNumber 缺少原文证据，需人工核对
  - [EVIDENCE_MISSING] 字段 publishDate 缺少原文证据，需人工核对
  - [EVIDENCE_MISSING] 字段 effectiveDate 缺少原文证据，需人工核对
  - [EVIDENCE_MISSING] 字段 expiryDate 缺少原文证据，需人工核对
  - [EVIDENCE_MISSING] 字段 validity 缺少原文证据，需人工核对
  - [DRAFT_RISK] 未从页面或附件中识别到文号，需人工核对原文

### a4ac37f60a2d · 《河南省自然资源厅 河南省农业农村厅 河南省林业局关于进一步做好设施种植业发展用地保障的通知（试行） 》政策解读

- 来源：http://dnr.henan.gov.cn/2025/11-13/3245103.html（河南省自然资源厅 · 法规文件，河南省）
- 草稿：`data/drafts/2026-12/candidate-a4ac37f60a2d.json`
- AI 状态：skipped_no_key（未配置 DEEPSEEK_API_KEY：候选与草稿已保留，等待人工处理或配置 Key 后重新运行）
- **阻断错误**：
  - [AI_NOT_READY] AI 抽取未完成（状态 skipped_no_key），草稿不得进入可发布队列：未配置 DEEPSEEK_API_KEY：候选与草稿已保留，等待人工处理或配置 Key 后重新运行

### cd3ba6e2b27c · 《山东省设施农用地管理办法（征求意见稿）》意见征集及采纳情况说明

- 来源：http://dnr.shandong.gov.cn/online_30077/yjzj/202611/t20261130_5041151.html（山东省自然资源厅 · 意见征集，山东省）
- 草稿：`data/drafts/2026-12/candidate-cd3ba6e2b27c.json`
- AI 状态：skipped_no_key（未配置 DEEPSEEK_API_KEY：候选与草稿已保留，等待人工处理或配置 Key 后重新运行）
- **阻断错误**：
  - [AI_NOT_READY] AI 抽取未完成（状态 skipped_no_key），草稿不得进入可发布队列：未配置 DEEPSEEK_API_KEY：候选与草稿已保留，等待人工处理或配置 Key 后重新运行

### d83db46d33d2 · 全省现代设施农业建设推进会召开

- 来源：https://nynct.jiangsu.gov.cn/art/2026/12/15/art_12590_11874999.html（江苏省农业农村厅 · 首页，江苏省）
- 草稿：`data/drafts/2026-12/candidate-d83db46d33d2.json`
- AI 状态：skipped_no_key（未配置 DEEPSEEK_API_KEY：候选与草稿已保留，等待人工处理或配置 Key 后重新运行）
- **阻断错误**：
  - [AI_NOT_READY] AI 抽取未完成（状态 skipped_no_key），草稿不得进入可发布队列：未配置 DEEPSEEK_API_KEY：候选与草稿已保留，等待人工处理或配置 Key 后重新运行

### f9837f4e28c7 · 全省现代设施农业建设推进会召开

- 来源：https://nynct.jiangsu.gov.cn/art/2026/12/11/art_12433_11873455.html（江苏省农业农村厅 · 首页，江苏省）
- 草稿：`data/drafts/2026-12/candidate-f9837f4e28c7.json`
- AI 状态：skipped_no_key（未配置 DEEPSEEK_API_KEY：候选与草稿已保留，等待人工处理或配置 Key 后重新运行）
- **阻断错误**：
  - [AI_NOT_READY] AI 抽取未完成（状态 skipped_no_key），草稿不得进入可发布队列：未配置 DEEPSEEK_API_KEY：候选与草稿已保留，等待人工处理或配置 Key 后重新运行

## 三、疑似政策更新队列

无。

## 四、疑似重复

无。

## 五、人工审核清单（逐条确认）

- [ ] 文件性质：正式文件 / 征求意见稿 / 政策答复 / 工作部署 / 转载解读
- [ ] 文号、发文机关、发布日期、实施日期、失效日期与原文逐字核对
- [ ] 有效性（effective / pending_effective / amended / repealed / expired）及依据
- [ ] 摘要与关键条款是否忠实原文，是否把解读/新闻当成条文
- [ ] 来源核验等级（verified / partial / pending / disputed）由人工最终确定
- [ ] 审核通过后，手工写入 `data/policies.json` 并运行 `node tools/build-data.js`、`node tools/check-data.js --strict`、`node tools/check-readme.js`

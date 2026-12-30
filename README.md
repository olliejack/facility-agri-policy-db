# 中国设施农业政策数据库 · 网站版本 V4.1 / 后台自动化版本 V5.0（全国政策地图版：交互式省级 SVG 地图 + 政策查询）

一个纯前端的设施农业用地政策检索站点，用于收集、整理和检索国家、省级、市县三级设施农业政策文件。

> 版本说明：网站版本 V4.1；后台自动化版本 V5.0（后台自动化处于验证阶段，尚未完成真实 AI 提取与审核入库的端到端验证，不宣称已实现完整自动更新系统）。

- **技术栈**：原生 HTML + CSS + JavaScript，无框架、无构建、无后端
- **数据格式**：JSON（`data/policies.json`，Schema 1.3，28 个字段；V4.1 Sprint 2 追加专题标签字段 `standardTopics` 与元数据版本号，V5.0 Sprint 3 自动检索链路只读不写正式库；2026-12-27 P0 修复补录 14 条官方原文并修正来源 / 有效性 / 核验口径，2026-12-29 将 8 条待确认政策统一标记为待核实；同日新增 1 条转载解读 `cn-2026-03`、按官方 PDF 原件核实 `neimenggu-2024-01`（402号）并新增 `neimenggu-2025-01`（81号，未找到正文来源），记录 49 条，数据版本 `3.3.0`）
- **运行方式**：双击 `index.html` 即可，或使用任意静态服务器
- **线上地址**：**https://olliejack.github.io/facility-agri-policy-db/**（GitHub Pages；`main` 通过 `pages-deploy` 工作流校验后部署，草稿分支不部署；无自有域名）

<!-- STATS:START -->
> 以下统计区块由 `node tools/update-readme-stats.js` 从 `data/policies.json` 自动生成，`node tools/check-readme.js` 校验；请勿手动修改数字。

- **版本信息**：网站版本 V4.1 · 后台自动化版本 V5.0 · 数据版本 `3.4.0` · Schema 版本 `1.3` · 数据库更新时间 2026-12-30
- **当前数据**：**50 条政策**（国家级 4 条、省级 43 条、市县级 3 条）
- **有效性**：现行有效 30 条 · 尚未生效 3 条 · 已修订 0 条 · 已废止 0 条 · 已失效 17 条（历史失效合计 17 条）
- **核验状态**：已核实 40 条 · 部分核实 0 条 · 待核实 10 条 · 存疑 0 条（待核验合计 10 条）
- **地区覆盖**：31 / 31 个大陆省级行政区有政策记录（不含「全国」记录，港澳台地图单元不纳入大陆覆盖统计）；省级政策涉及 30 个省级地区
- **统计口径**：政策层级、有效性、核验状态三套字段相互独立；全国级政策不计入省份覆盖数；待核验 = 部分核实 + 待核实 + 存疑，不改变有效性归类
<!-- STATS:END -->

- **V4.1 重点（Sprint 1）**：统一统计口径（`js/stats.js` 浏览器/Node 共用，首页、查询页、省份页、地图卡片、README 全部由 `data/policies.json` 计算）；有效性与核验状态分离展示（列表卡片固定显示层级 / 文件状态 / 有效性 / 核验状态四个标识，省份页「待核验」独立提示不再混入征求意见稿）；`policies.html` 重做（地区 / 市县 / 层级 / 类型 / 文件状态 / 有效性 / 核验状态 / 发布日期起止 + 关键词，全部写入 URL，分页每页 8 条）；详情页跳转统一指向 `policies.html` 并补充核验状态说明；删除页脚占位邮箱，统一页头页脚与版本号，展示 `meta.updatedAt` 并注明为数据库更新时间；README 统计区块由脚本自动生成并校验。
- **V4.1 重点（Sprint 2）**：① 首页新增「专题检索入口」（按设施类型 / 土地属性 / 建设内容 3 组 17 个专题，点击跳转查询页关键词检索）与「最新动态」三标签切换（最新发布 / 征求意见 / 政策变化，变化事件来自修订记录、失效日期与本站收录增量）；② 地图着色改为分级图例（暂无收录 / 1 条 / 2 条 / 3 条及以上 / 不纳入统计（港澳台）），并注明「颜色表示收录数量，不代表政策宽松程度或监管强度」；③ 新增 `compare.html` 省份政策横向比较页（2–4 个省份 × 最多 9 个对比事项，按 `standardTopics` 证据条款并列展示，找不到只写「本站暂未收录相关条款」，不推断「没有规定」或「允许建设」）；④ 新增标准化专题标签字典 `data/topics.json`（4 组 27 个 code）与抽取脚本 `tools/tag-topics.js`，45/47 条政策共 385 个标签，每条标签保留条款出处与证据摘要（evidence 多数来自要点摘要改写，并非逐字原文；2026-12-27 核查 385 个标签中仅 6 个 evidence 能在原文逐字命中，详见 `docs/V5.0-P0稳定性修复记录.md`）；⑤ 窄屏下比较表格改为按事项堆叠卡片，避免横向滚动看不全。
- **V5.0 重点（Sprint 3，本地运行、不推送 main）**：① 监测源配置升级到 v2.0（`id/name/province/agency/url/method/columnType/keywords/excludeKeywords/enabled/lastSuccessAt/lastError/checkInterval/priority`），启用 28 个源覆盖全国 + 17 个省级行政区，未配置的 14 个省级行政区逐条写明原因，不虚报全国覆盖；② 扫描脚本升级：关键词 + 栏目类型 + 政策标题特征 + 新闻特征综合判定，候选状态 `new / possible_duplicate / already_in_library / fetch_failed / needs_manual_check`，按 URL / 文号+机关 / 标题+机关+日期 / 内容 Hash / 相似标题去重（只标记不合并），失败源旧候选结转、成功源不足时保留上一批候选，健康状态写入 `data/source-health.json`；③ 新增 `tools/fetch-policy.js`：抓取正文与 PDF/DOC/DOCX 附件（原始文件仅存本机 `data/drafts/_raw/`，已 gitignore），纯 Node 解析 DOCX 与基础 PDF、可选 PyMuPDF 兜底，扫描件/旧版 doc 标记人工核验，生成正文 Hash 与「疑似政策更新」提示；④ 新增 `tools/extract-policy.js`：DeepSeek 严格 JSON 抽取字段 + 逐字证据，`verificationStatus` 强制 `pending`，未配置 `DEEPSEEK_API_KEY` 时跳过并保留候选；⑤ 新增 `tools/validate-drafts.js`：12 项门禁校验并输出 `data/review/review-report-YYYY-MM-DD.md`；⑥ `daily-update.js` 改为本地串联全流程，**不再提交或推送到 main**。详见 `docs/自动检索与草稿说明.md`。
- **V5.0 重点（Sprint 4，PR 审核与自动部署）**：① 新增 `tools/open-pr.js`：只把候选 / 健康状态 / 草稿 / 校验报告推送到 `bot/policy-drafts-YYYY-MM-DD` 分支并创建标题为「政策更新待审核｜YYYY-MM-DD｜N条候选」的 PR，PR 正文逐条列出原文、附件、AI 建议字段、证据、风险与审核步骤，从不提交 `data/policies.json`；② 新增 `tools/review-draft.js` 与 `tools/promote-drafts.js`：只有人工记录的 `approved` 草稿（含审核人、时间、核验状态）才能写入正式库，`verificationStatus=verified` 需人工勾选四项核对清单，校验失败整体回滚；③ 新增 `.github/workflows/policy-scan.yml`（2026-12-27 P0 起移除定时触发，仅保留手动 `workflow_dispatch` 应急扫描：只读权限、只出报告与 artifact，不推送分支、不建 PR）、`policy-validate.yml`（PR 校验门槛）、`pages-deploy.yml`（仅 main 通过校验后部署 `_site`），原有 `monitor.yml` 保留为正式数据校验与提醒；④ 新增 `tools/build-site.js`（只打包白名单站点文件，排除草稿/工具/密钥）、`tools/smoke-test.js`（脚本语法、页面引用、数据同步、统计与部署目录检查）；⑤ 本地 Windows 计划任务脚本 `tools/install-schedule.ps1` / `tools/run-daily.cmd`（可选备用，当前未注册；唯一采集调度者为本地 WorkBuddy 自动化，每天 09:00）。详见 `docs/自动发布与审核流程.md`。
- **V4.0 重点**：首页重做为「全国政策地图」——34 省级行政区交互式 SVG（含台湾、港澳、南海诸岛附图）、hover 政策信息卡、点击进省份页；新增 `province.html`（省份政策详情）、重做 `policies.html`（名称/文号/机关/类别/有效性检索）；`detail.html` 适配 V4 导航。地图着色、统计数字、最新动态、省份页、查询页全部由同一份 `data/policies.json` 实时计算，无硬编码。
- **V3.0 重点**：按用户要求将网站扩展为全国政策数据基础——① 读取本地政策资料文件夹（只读）提取 41 份 Word/Excel 文档文本；② 网络检索全部省级行政区政策原文并逐条核实（三组并行检索）；③ **失效政策重新收录并明确标注「已失效」**（用户口径变更），含有效期届满日期与失效依据；④ 政策覆盖从 7 个省级行政区扩展到 31 个（全国大陆省级行政区全覆盖）；⑤ 保留 V2.2 已补录的上海 2026-11-19 征求意见稿与 146 号文官方原文。不新增页面版式，不做自动采集。
- **V4.0 新增文件**：`assets/china-provinces.svg`（34 省级 + 南海附图）、`assets/greenhouse-bg.svg`、`data/provinces.json`（adcode↔名称映射）、`data/china-map.js` / `data/provinces.js`（file:// 兜底，由 `tools/build-map.js` 生成）、`css/v4.css`、`js/map.js`、`js/home.js`、`province.html`、`policies.html`。
- **保留能力（V1.1～V2.1）**：Schema 1.2 数据基础、数据校验脚本、录入规范、维护提醒脚本、有效性与核验筛选、筛选条件与页码写回地址栏、列表分页、详情页返回还原、GitHub Pages 线上发布、本地候选抓取脚本

> ⚠️ 数据口径：各状态数量以上方自动统计区块为准（禁止手动维护）。尚未生效的 3 条为征求意见稿（上海、山东、金华金东区），不能作为审批或备案依据；已失效记录明确标注失效日期，仅供沿革参考，不能作为现行审批依据。部分记录因官方原文未在官网检得，标为部分核实或待核实并注明来源性质。原演示数据见 `data/archive/policies-demo-v1.3.json`，不参与展示。正式引用请以发文机关官网原文为准。

---

## 一、目录结构

```
facility-agri-policy-db/
├── .github/
│   └── workflows/
│   ├── monitor.yml                云端每日正式数据校验 + 维护提醒（不抓取，见第十四节）
│   ├── policy-scan.yml            仅手动应急扫描（workflow_dispatch）：只读校验并上传报告 artifact，不推送、不建 PR（P0 起移除定时触发）
│   ├── policy-validate.yml        PR 门槛：草稿校验 + 审核一致性 + check-data --strict + 基础测试
│   └── pages-deploy.yml           仅 main 通过校验后构建 _site 并部署 GitHub Pages
├── .gitignore                         忽略临时探针 / 截图 / 日志 / .env / 原始抓取附件
├── .env.example                       本地 DeepSeek Key 配置示例（复制为 .env，.env 不入库）
├── .nojekyll                          告知 GitHub Pages 跳过 Jekyll 处理
├── index.html                        V4.1 首页：全国地图 + 统计 + 分类 + 最新动态 + 数据状态概览
├── detail.html                       政策详情页：V4 导航 + V3 正文结构（原文折叠区块保留）
├── province.html                     省份政策页：按 ?code= 分组展示现行/征求/失效，待核验独立提示
├── policies.html                     政策查询页：关键词 + 地区/市县/层级/类型/状态/有效性/核验/日期筛选 + 分页
├── compare.html                      V4.1 政策比较页：2–4 个省份 × 对比事项横向比较（证据条款并列）
├── assets/
│   ├── china-provinces.svg           34 省级行政区交互地图 + 南海诸岛附图（阿里云 DataV 源）
│   └── greenhouse-bg.svg             首页温室背景（纯 SVG）
├── css/
│   ├── v4.css                        V4.1 首页/省份页/查询页/详情页/比较页视觉（含徽标、筛选、分页、地图分级、专题入口、比较表格样式）
│   └── style.css                     V3 详情页正文样式（detail.html 两表叠加使用）
├── js/
│   ├── common.js                     公共工具：转义、日期、高亮、徽标、枚举中文名、更新时间填充
│   ├── stats.js                      统一统计口径（浏览器 + Node 共用；首页/地图/查询/省份/README 校验）
│   ├── data.js                       数据加载器（fetch + file:// 兜底）
│   ├── map.js                        地图交互：SVG 注入、hover 卡片、分级着色、缩放、移动端点击（港澳台不纳入大陆统计）
│   ├── home.js                       首页渲染：统计/专题入口/最新动态三标签/数据状态概览（全部由 JSON 计算）
│   ├── policies.js                   政策查询页逻辑：多维筛选、URL 同步、分页、空/错误态
│   ├── province.js                   省份页逻辑：有效性分组、待核验独立提示
│   ├── compare.js                   政策比较页逻辑：省份/事项选择、URL 同步、证据单元格渲染
│   ├── app.js                        V3 首页检索逻辑（保留，供回退参考）
│   └── detail.js                     详情页逻辑：字段渲染、原文折叠、关联政策、翻页
├── data/
│   ├── policies.json                 唯一数据源，手工维护（当前 47 条政策，含失效标注）
│   ├── policies.js                   由 tools/build-data.js 自动生成，勿手工编辑
│   ├── provinces.json                省份映射：adcode ↔ 中文名 ↔ 英文名（不含政策数据）
│   ├── provinces.js                  省份映射的 file:// 兜底（由 build-map.js 生成）
│   ├── china-map.js                  SVG 字符串的 file:// 兜底（由 build-map.js 生成）
│   ├── topics.json                   标准化专题标签字典（4 组 27 个 code + 9 个对比事项），手工维护
│   ├── topics.js                     字典的 file:// 兜底（由 tag-topics.js 生成，勿手工编辑）
│   ├── candidates.json               自动生成的政策候选（未核实，仅作线索；含 status / signals / 去重结果）
│   ├── source-health.json            监测源健康状态（成功 / 无新增 / 结构变化 / 超时 / HTTP 错误 / 受限）
│   ├── drafts/                       AI 抽取草稿（不进入网站正式统计）
│   │   ├── YYYY-MM/candidate-<id>.json  草稿：来源 / 正文 / 附件 / 去重 / AI 结果 / 证据 / 风险
│   │   └── _raw/                     原始正文与附件（仅本机，已 gitignore）
│   ├── review/                       草稿校验报告 review-report-YYYY-MM-DD.md / .json
│   └── archive/
│       ├── policies-demo-v1.3.json   V1.3 演示数据集归档（10 条虚构示例）
│       └── policies-expired-v2.1.json V2.2 历史归档（8 条，V3.0 失效政策已重新收录到正式库）
├── docs/
│   ├── 字段说明.md                    数据结构、字段定义、枚举取值、一致性规则
│   ├── 录入规范.md                    真实政策录入规范：五类文件状态、待核实原则、流程、清单
│   ├── 数据来源清单.md                 V3.0 起 47 条政策的出处、核验口径、失效依据与待补录线索
│   ├── 候选清单.md                    自动生成的待核验线索（含来源健康状态、按候选状态分组）
│   ├── 自动检索与草稿说明.md          V5.0 自动检索、AI 抽取、草稿校验、人工审核与运行说明
│   └── 自动发布与审核流程.md          V5.0 Sprint 4：bot 分支 / PR、人工审核门槛、CI 与 Pages 部署、回滚
├── templates/
│   └── policy-record.template.json   单条政策录入模板（含占位符，复制后逐项替换）
├── tools/
│   ├── check-data.js                 数据检查脚本（独立运行，无依赖；支持 --strict；含 standardTopics 校验 E_TOPIC）
│   ├── tag-topics.js                 专题标签抽取脚本：按 topics.json 从 keyPoints/summary 抽取 standardTopics（--write 写回并生成 topics.js）
│   ├── readme-stats.js               README 统计区块生成/校验公共库
│   ├── update-readme-stats.js        重新生成 README 统计区块（数字来自 policies.json）
│   ├── check-readme.js               校验 README 统计区块与 policies.json 一致
│   ├── remind.js                     数据维护提醒脚本：到期、转正、核验超期
│   ├── build-data.js                 JSON → JS 转换脚本
│   ├── build-map.js                  SVG/省份映射 → file:// 兜底 JS 生成脚本
│   ├── scan-sources.js               政策候选发现：多信号判定、去重、健康状态、阈值保护（--dry-run 可用）
│   ├── fetch-policy.js               候选正文与附件抓取：抽取正文/日期/文号线索/附件，解析 DOCX/PDF，生成草稿与正文 Hash
│   ├── extract-policy.js             DeepSeek 结构化抽取（强制 pending、逐字证据；无 Key 自动跳过）
│   ├── validate-drafts.js            草稿门禁校验：12 项检查，输出 data/review/ 报告
│   ├── daily-update.js               本地串联：扫描 → 抓取 → AI 抽取 → 草稿校验 → 正式库校验 → 运行报告（不推送 Git）
│   ├── review-draft.js               人工审核决定记录：--approve / --reject / --reset（只改草稿 review 字段）
│   ├── promote-drafts.js             仅审核通过的草稿写入正式库：--apply / --check / --list / --dry-run
│   ├── publish-approved.js           用户确认后一键发布：审核记录 → 入库 → 校验 → PR → 合并 → 部署 → 线上核验
│   ├── open-pr.js                    推送 bot 分支并创建/更新待审核 PR（不写 policies.json、不推 main；无 force push，目标分支已存在即中止）
│   ├── build-site.js                 生成仅含站点白名单文件的 _site（排除草稿/工具/密钥/报告）
│   ├── smoke-test.js                 基础测试：脚本语法、页面引用、数据同步、统计与部署目录
│   ├── run-daily.cmd                 本地 Windows 计划任务入口（daily-update + open-pr；可选备用，当前未注册）
│   ├── install-schedule.ps1          安装/删除本地 Windows 计划任务（可选备用；唯一采集调度者为本地 WorkBuddy 自动化每天 09:00）
│   ├── monitor-config.json           监测源配置 v2.0（27 启用源 + 1 停用源；未配置省份逐条说明）
│   └── lib/
│       ├── http.js                   系统 curl 封装：超时/重试/单主机限速，403/429 记录并跳过
│       ├── text.js                   HTML 正文/元数据/附件抽取（正文容器 + 行窗口兜底）
│       ├── docparse.js               DOCX（纯 Node zip+xml）与 PDF（Node 基础解析 + 可选 PyMuPDF）文本抽取
│       └── dedupe.js                 URL/标题/文号规范化、相似度与去重判定
└── README.md
```

---

## 二、本地运行

### 方式 A：直接双击打开（推荐，零依赖）

双击 `index.html`。页面先尝试 `fetch` 读取 `data/policies.json`；当浏览器以 `file://` 打开并拦截该请求时，自动改用 `<script>` 加载 `data/policies.js` 中的同一份数据。**无需服务器。**

### 方式 B：本地静态服务器（可选）

```bash
python -m http.server 8000
# 或 npx serve .
```

访问 `http://localhost:8000`。

**环境要求**：Chrome / Edge / Firefox / Safari 现代版本；校验与生成脚本需 Node.js 14 及以上（无第三方依赖）。

---

## 三、数据维护流程

```bash
# 1. 修改 data/policies.json（按 templates/ 模板新增记录，或编辑现有记录）
# 2. 同步兜底数据（必须，否则双击打开看到旧数据）
node tools/build-data.js
# 3. 运行数据检查（必须，0 错误才可交付）
node tools/check-data.js
# 4. 查看维护待办（建议每月一次，或录入后确认无新增待办）
node tools/remind.js
```

检查不通过时按输出逐条修正，再重复第 2、3 步。检查脚本会同时校验 `policies.js` 与 `policies.json` 是否一致。第 4 步的提醒脚本只提示、不改数据，退出码恒为 0（参数错误除外），不会阻断流程。

批量录入可先合并到临时文件单独检查，通过后再并入正式文件：

```bash
node tools/check-data.js --file data/import/batch-2026-12.json
```

### 演示数据 → 正式数据（V2.0 已完成）

V2.0 已按下列步骤完成切换，后续如需恢复演示数据可反向操作：

1. 演示记录 `demo-001` ～ `demo-010` 已从正式数据中移除，并归档到 `data/archive/policies-demo-v1.3.json`；
2. `meta.isDemo` 已改为 `false`，`meta.dataset` 改为「中国设施农业政策数据库（真实政策数据集）」，`meta.version` 升为 `2.0.0`，`meta.disclaimer` 改为正式免责说明；
3. 顶部提示条在载入正式数据时自动隐藏（`U.syncDemoNotice`），页脚标注自动变为「正式收录数据」；若载入 `isDemo: true` 的演示数据集，提示条会写回演示警告文案；
4. `index.html` 的「数据说明与使用边界」、Hero 简介、页脚概况与 `detail.html` 页脚文案已按真实数据口径改写；
5. 已执行 `node tools/build-data.js` 与 `node tools/check-data.js`（0 错误 0 警告）。
6. V2.1 数据扩充后：`meta.version = 2.1.0`、`meta.recordCount = 20`，Schema 1.2 未变；同样执行了 `build-data.js` 与 `check-data.js`（0 错误 0 警告）。
7. V2.2 改为只收录现行政策：`meta.version = 2.2.0`、`meta.recordCount = 13`；8 条失效记录移入 `data/archive/policies-expired-v2.1.json`；清理指向失效政策的 `relatedPolicyIds`；补录上海 2026-11-19 征求意见稿并升级 146 号文来源；执行 `build-data.js` 与 `check-data.js`（0 错误 0 警告）。

> 如需回退演示版：把 `data/archive/policies-demo-v1.3.json` 覆盖回 `data/policies.json`，再执行 `node tools/build-data.js`。此时页面顶部会自动出现「演示数据」提示条，页脚标注变回「全部为演示数据」，但 `index.html` 中的静态文案（数据说明、Hero 简介）需手工改回。
>
> 校验脚本会拦截「演示记录混入正式数据集」：`meta.isDemo = false` 时仍保留 `isDemo: true` 的记录本身不报错，但若把演示记录改成 `isDemo: false` 而文号仍以「演示」开头、来源仍为 `demo`，会直接报 `E_DEMO`。

---

## 四、数据结构（Schema 1.3）

完整定义见 **`docs/字段说明.md`**，此处只列概要。单条记录共 28 个字段：

| 分组 | 字段 |
| --- | --- |
| 标识与时间 | `id`、`publishDate`、`effectiveDate`、`expiryDate`、`collectedDate` |
| 基本信息 | `title`、`agency`、`docNumber` |
| 分类归属 | `level`、`province`、`city`、`regionLabel`、`policyType`、`status`、`validity` |
| 内容 | `summary`、`keyPoints`、`tags` |
| 来源核验 | `sourceUrl`、`attachments`、`sourceType`、`verificationStatus` |
| 关联修订 | `relatedPolicyIds`、`revisionHistory` |
| 原文与专题索引 | `originalText`、`originalTextSource`（V3.1 新增，可选）、`standardTopics`（V4.1 新增，可选） |
| 数据标识 | `isDemo` |

### V4.1 专题标签字段 `standardTopics`（Schema 1.3）

| 项 | 说明 |
| --- | --- |
| 结构 | 数组，元素为 `{ "code": "greenhouse", "ref": "条款标题或「政策摘要」", "evidence": "命中该标签的条款证据（≤160 字；当前多为要点摘要改写，非逐字原文）" }` |
| 字典 | `data/topics.json`：4 组 27 个 code（facility_type 设施类型 6 / land_type 土地属性 4 / construction 建设内容 7 / management 管理事项 10），另定义 `compare` 9 个对比事项 |
| 生成 | `node tools/tag-topics.js --write`：优先从 `keyPoints` 抽取（`ref` 为条款标题），再从 `summary` 抽取（`ref` 为「政策摘要」）；同时写出 `data/topics.js` 并更新 `meta.version` / `meta.schemaVersion` / `meta.updatedAt` |
| 校验 | `tools/check-data.js` 规则 14b：数组、`code` 在字典内、同条不重复、`ref` / `evidence` 非空，错误码 `E_TOPIC` |
| 口径 | 标签仅作检索与比较索引，不代表该设施在该类土地上「允许建设」；每条标签必须能在原文找到对应整句 |
| 当前覆盖 | 45 / 47 条有标签，共 385 个；无标签 2 条（`tianjin-2025-01`、`ningxia-2017-01`，正文未命中字典关键词） |

### 枚举取值

| 字段 | 允许值 |
| --- | --- |
| `level` 政策层级 | `national` 国家 / `province` 省级 / `local` 市县 |
| `status` 文件状态 | `正式文件` / `征求意见稿` / `政策答复` / `工作部署` / `转载解读` |
| `validity` 政策有效性 | `effective` 现行有效 / `pending_effective` 尚未生效 / `amended` 已修订 / `repealed` 已废止 / `expired` 已失效 |
| `verificationStatus` 来源核验状态 | `pending` 待核实 / `partial` 部分核实 / `verified` 已核实 / `disputed` 存疑 |
| `sourceType` 来源类型 | `official_original` 官方原文 / `official_repost` 官方转载 / `media_interpretation` 媒体或机构解读 / `manual_transcript` 人工转录 / `demo` 演示占位 |

### V1.1 新增的 7 个字段

| 字段 | 中文名 | 说明 |
| --- | --- | --- |
| `sourceType` | 来源类型 | 记录从什么渠道获得，决定可信度层级 |
| `verificationStatus` | 来源核验状态 | 默认 `pending`；未核实不得标 `verified` |
| `collectedDate` | 收录日期 | 录入当天日期 |
| `validity` | 政策有效性 | 反映当前能否作为依据，与 `status` 分开 |
| `expiryDate` | 失效日期 | `amended` / `repealed` / `expired` 时必填且不晚于今天；`effective` 可填未来日期（文件规定了「有效期至某日」）；`pending_effective` 必须为空 |
| `relatedPolicyIds` | 关联政策ID | 指向库内已有记录，详情页可点击跳转 |
| `revisionHistory` | 历史修订记录 | 修订 / 废止 / 替代的日期、说明、依据文号 |

演示数据集（已归档至 `data/archive/policies-demo-v1.3.json`）曾用于验证各状态展示：`demo-004` 已修订、`demo-006` 已废止（含 2 条修订记录）、`demo-003` / `demo-010` 尚未生效；当前正式数据集不含演示记录。

### V1.2 变更

| 变更 | 说明 |
| --- | --- |
| `expiryDate` 口径 | V1.1 要求「现行有效必须为空」，导致规定有效期的政策无法录入。V1.2 起允许 `effective` + 未来 `expiryDate`；已修订/已废止/已失效的 `expiryDate` 不得晚于今天；`effective` 的 `expiryDate` 已到期则报错，需改为 `expired` |
| 校验规则 11 | 按上述口径重写，错误代码仍为 `E_VALIDITY` |
| 元数据 | `meta.version = 1.2.0`，`meta.schemaVersion = 1.2`，`meta.updatedAt = 2026-12-15` |

### V2.0 数据版本（Schema 未变）

| 项 | 说明 |
| --- | --- |
| 数据集 | 14 条真实政策替换 10 条演示数据；`meta.version = 2.0.0`，`meta.schemaVersion = 1.2`（字段结构不变） |
| 分布 | 国家级 3 / 省级 11；现行有效 6 / 已失效 8；已核实 13 / 部分核实 1；官方原文 11 / 官方转载 3 |
| 覆盖省份 | 上海 3、山东 2、安徽 2、浙江 1、江苏 1、四川 1、内蒙古 1；市县层级 0 |
| 关联关系 | 2020 年省级文件通过 `relatedPolicyIds` 关联 `cn-2019-01`；`sh-2021-01` 关联 `sh-2020-01`；`ah-2026-01` 关联 `ah-2020-01` |
| 来源清单 | 逐条出处、核验依据与待补录事项见 `docs/数据来源清单.md` |

### V2.1 数据版本（Schema 未变）

| 项 | 说明 |
| --- | --- |
| 数据集 | 新增 6 条真实政策，总数 14 → 20；`meta.version = 2.1.0`，`meta.schemaVersion = 1.2`（字段结构不变），`meta.updatedAt = 2026-12-15` |
| 分布 | 国家级 3 / 省级 14 / 市县级 3；现行有效 10 / 已失效 8 / 尚未生效 2；正式文件 18 / 征求意见稿 2；已核实 19 / 部分核实 1；官方原文 17 / 官方转载 3 |
| 新增记录 | 省级 3 条：`sd-2026-01`（山东省设施农用地管理办法征求意见稿，尚未生效）、`zj-2024-01`（浙江现代设施农业实施意见，现行有效）、`js-2022-01`（江苏附属设施备案细化，现行有效）；市县级 3 条：`sh-pd-2022-01`（上海浦东新区使用管理通知，现行有效）、`zj-jh-2026-01`（金华金东区备案监管征求意见稿，尚未生效）、`sc-cd-2026-01`（成都农业生产设施所有权登记办法，现行有效） |
| 覆盖省份 | 上海 4（含浦东新区 1）、山东 3、安徽 2、浙江 3（含金东区 1）、江苏 2、四川 2（含成都 1）、内蒙古 1；市县层级 3 条（V2.0 为 0） |
| 关联关系 | `sd-2026-01` → `sd-2020-01`；`js-2022-01` → `js-2020-01`；`zj-jh-2026-01` → `zj-2020-01`；`sh-pd-2022-01` → `sh-2020-01`、`sh-2021-01`、`cn-2021-01`；`zj-2024-01`、`sc-cd-2026-01` 暂无关联 |
| 新增政策类型 | `确权登记`（`sc-cd-2026-01`）；`policyType` 不设枚举限制，筛选项按数据自动聚合 |
| 征求意见稿处理 | `status = 征求意见稿`、`validity = pending_effective`、`docNumber = 无文号（YYYY年M月征求意见稿）`、`effectiveDate` / `expiryDate` 留空；详情页单独提示「尚未生效」，不显示「未标注」实施日期 |
| 来源清单 | 逐条出处、核验依据与待补录事项见 `docs/数据来源清单.md` |

### V3.0 数据版本（Schema 未变，恢复收录失效政策）

| 项 | 说明 |
| --- | --- |
| 收录口径 | 按用户要求恢复收录已失效政策，但必须在 `validity=expired`、`expiryDate`、`revisionHistory` 与页面徽标中明确标注「已失效」；已失效文件不能作为现行审批依据 |
| 数据集 | 13 条 → 47 条（本地资料提取 + 网络检索补录 34 条）；`meta.version = 3.0.0`，`meta.schemaVersion = 1.2`，`meta.recordCount = 46`（V4 增录关联政策后为 47） |
| 分布 | 国家级 2 / 省级 41 / 市县级 3；现行有效 23 / 尚未生效 3 / 已失效 10；正式文件 33 / 征求意见稿 3；已核实 39 / 部分核实 5 / 待核实 2；官方原文 43 / 官方转载 3 |
| 覆盖地区 | 20 个省级行政区：北京、天津、河北、山西、内蒙古、辽宁、吉林、黑龙江、上海、江苏、浙江、安徽、福建、江西、山东、河南、湖北、湖南、广东、四川、云南，加全国层面 |
| 数据来源 | 本地政策资料文件夹（只读扫描，41 份 Word/Excel 文本提取）+ 网络检索（政府官网/公报原文），逐条核实文号、日期与有效性 |
| 失效政策 | 10 条：广东粤自然资规字〔2020〕7号、浙江浙自然资规〔2020〕10号、江苏苏自然资规发〔2020〕3号、安徽皖自然资规〔2020〕3号、山东鲁自然资规〔2020〕1号、湖北鄂自然资规〔2020〕4号、湖南湘自然资规〔2020〕3号、辽宁辽自然资规〔2020〕1号、吉林吉自然资规发〔2020〕1号、黑龙江黑自然资规〔2020〕1号 |
| 特殊状态 | 天津津规资发〔2020〕2号虽过有效期但官方明文「继续执行」；山西晋自然资发〔2020〕42号过有效期但省厅答复「仍参照执行」；广东2020年7号文过期但省府答复「新政策出台前仍执行现行政策」——均按官方口径标注 |

--- | --- |
| 收录口径 | `validity` 只允许 `effective` / `pending_effective`；**不再收录 `expired` / `repealed` / `amended`**，失效文件移入 `data/archive/policies-expired-v2.1.json` 归档 |
| 数据集 | 20 条 → 13 条（移除 8 条失效 + 补录 1 条上海征求意见稿）；`meta.version = 2.2.0`，`meta.schemaVersion = 1.2`，`meta.recordCount = 13` |
| 分布 | 国家级 2 / 省级 8 / 市县级 3；现行有效 10 / 尚未生效 3；正式文件 10 / 征求意见稿 3；已核实 13；官方原文 13；官方转载 0、部分核实 0 |
| 补录记录 | `sh-2026-01` 上海市规划和自然资源局《关于完善设施农业用地管理 促进农业现代化发展的通知（征求意见稿）》，2026-11-19 公告（反馈截止 12-03），9 项关键条款，附征求意见稿 PDF 与《上海市设施农业使用土地指南》PDF；正文明确沪规划资源乡〔2025〕171号将同时废止 |
| 来源升级 | `cn-2026-01`（自然资发〔2026〕146号）由官方转载升级为中国政府网官方原文，并补入附件《设施农业使用土地指南》 |
| 关联清理 | 5 条现行政策的 `relatedPolicyIds` 移除指向失效政策的引用：`sh-pd-2022-01`、`sd-2026-01`、`ah-2026-01`、`zj-jh-2026-01`、`js-2022-01`；`sh-pd-2022-01` 保留有效关联 `cn-2021-01` |
| 监测源 | 由 11 个扩展到 16 个，新增上海市农业农村委（调查征集 + 首页）、浙江省农业农村厅、江苏省农业农村厅、四川省农业农村厅、内蒙古自治区农牧厅；农业农村网站与自然资源网站双线监测 |

---

## 五、数据校验脚本 `tools/check-data.js`

独立 Node 脚本，不依赖任何第三方库。

```bash
node tools/check-data.js                 # 检查 data/policies.json（含兜底同步检查）
node tools/check-data.js --file 某文件    # 检查指定文件（跳过同步检查）
node tools/check-data.js --strict        # 警告也视为失败
```

**退出码**：`0` 通过；`1` 存在错误（或 `--strict` 下存在警告）。

### 检查项

| 检查内容 | 规则代码 | 级别 |
| --- | --- | --- |
| 政策ID重复 | `E_DUP_ID` | 错误 |
| 缺少政策名称、文号、发布日期等必填字段或为空 | `E_REQ` | 错误 |
| 官方原文链接为空 | `E_REQ` | 错误 |
| 官方原文链接 / 附件地址格式非法 | `E_URL` | 错误 |
| 缺少来源核验状态 | `E_REQ` | 错误 |
| 核验状态为「已核实」但来源不是官方原文/官方转载 | `E_VERIFY` | 错误 |
| 关联政策ID不存在 / 自引用 / 重复 | `E_LINK` / `E_LINK_SELF` / `E_LINK_DUP` | 错误 |
| 演示数据标记：`isDemo=true` 时来源必须为 `demo`、核验必须为 `pending`、不得用 `.gov.cn` 链接 | `E_DEMO` | 错误 |
| 非演示数据误用 `demo` 来源、文号以「演示」开头 | `E_DEMO` | 错误 |
| 枚举取值非法 | `E_ENUM` | 错误 |
| 日期格式非法 | `E_DATE` | 错误 |
| 征求意见稿未标「尚未生效」、废止/修订/失效缺失效日期或失效日期晚于今天、现行有效填了已到期的失效日期、已修订无修订记录 | `E_VALIDITY` | 错误 |
| 失效日期早于实施日期或发布日期 | `E_DATE_ORDER` | 错误 |
| 关键条款为空或结构不完整 | `E_KEYPOINTS` | 错误 |
| 模板占位符残留（`【填写`、`__XXX__`） | `E_PLACEHOLDER` | 错误 |
| `meta.recordCount` 与实际记录数不一致、`meta.isDemo` 与记录冲突 | `E_META` / `E_DEMO` | 错误 |
| `data/policies.js` 与 `data/policies.json` 不同步 | `E_SYNC` | 错误 |
| 发布日期或收录日期晚于今天、实施日期早于发布日期 | `W_FUTURE` / `W_DATE_ORDER` | 警告 |
| 有效性为现行有效但实施日期未到、尚未生效却无实施日期 | `W_PENDING` | 警告 |
| 有修订记录但有效性仍为现行有效 | `W_REVISION` | 警告 |
| 文号重复（转载解读除外） | `W_DUP_DOC` | 警告 |
| 非演示数据 ID 不符合建议格式 | `W_ID_PATTERN` | 警告 |
| 演示数据文号未以「演示」开头 | `W_DEMO_DOC` | 警告 |

脚本运行后会输出错误、警告明细，以及状态、有效性、核验状态、来源类型的分布统计，便于人工复核。

---

## 六、数据维护提醒脚本 `tools/remind.js`

数据入库后不会自动「变旧」：实施日期到了还标着「尚未生效」、有效期过了还标着「现行有效」、征求意见稿挂了半年没转正、收录一个月还没核实——这些问题校验脚本查不出来（因为字段之间并不矛盾），只能靠日期扫描发现。`remind.js` 就是干这个的。

```bash
node tools/remind.js                       # 按今天日期扫描 data/policies.json
node tools/remind.js --today 2027-06-01    # 按指定日期模拟
node tools/remind.js --skip-demo           # 跳过演示数据（演示数据集已归档，当前无需使用）
node tools/remind.js --expiry-days 30      # 临近到期提醒阈值，默认 90 天
node tools/remind.js --draft-days 365      # 征求意见稿超期阈值，默认 180 天
node tools/remind.js --verify-days 60      # 待核实超期阈值，默认 30 天
node tools/remind.js --file 某文件          # 扫描指定文件
```

**五类提醒**

| 检查段 | 触发条件 | 建议动作 |
| --- | --- | --- |
| 生效状态 | 实施日已到仍为 `pending_effective`；`effective` 且距 `expiryDate` ≤ 阈值；`expiryDate` 已过仍为 `effective` | 前者改 `effective`；后者改 `expired` 并补 `revisionHistory`（如因续期，新增续期文件并关联） |
| 征求意见稿 | 发布超过阈值天数仍为征求意见稿 | 核查是否已转正、废止或撤回，按生命周期表更新 |
| 核验进度 | 收录超过阈值天数仍为 `pending` / `partial` | 安排核验，补齐后提升 `verificationStatus` |
| 关联修订 | `revisionHistory` 中 `relatedId` 为 `null` | 把依据文件入库后回填 `relatedId` |
| 信息完整性 | 现行有效的正式文件 / 政策答复缺 `effectiveDate` | 回原文核对实施日期，确无则保持为空并在核验备注说明 |

**退出码**：恒为 `0`（它是待办清单，不是门禁）；仅参数错误返回 `1`。在 V3.0 真实数据集（基准日期 2026-12-15）上输出待办：

- **征求意见稿 1 项**：`zj-jh-2026-01` 已发布 203 天（2026-05-26），超过 180 天阈值，需核实是否已正式发布、废止或撤回；`sd-2026-01` 发布于 2026-10-12，未超阈值；
- **信息完整性 6 项**：`cn-2021-01`、`cn-2026-01`、`sh-2024-01`、`sd-2024-01`、`js-2022-01`、`nmg-2024-01` 标记为现行有效但未填写实施日期。已逐条回原文核对，这 6 份文件正文均未单列施行 / 实施日期（`js-2022-01` 在省厅公开页面标注「时效：长期」），按规范留空；
- 其余三段（生效状态、核验进度、关联修订）当前均无待办。`--skip-demo` 不再必要（保留参数以兼容演示数据集）。

---

## 七、真实政策录入规范

完整规范见 **`docs/录入规范.md`**，要点如下：

### 7.1 五类文件状态

| 状态 | 定义 | 有效性默认值 | 能否直接作为依据 |
| --- | --- | --- | --- |
| 正式文件 | 发文机关正式印发、有正式文号、对外发生效力 | `effective`（未到实施日则 `pending_effective`） | 可以 |
| 征求意见稿 | 公开征求意见的草案 | 固定 `pending_effective` | 不可以，仅作趋势参考 |
| 政策答复 | 对具体问题的答复、复函、统一口径 | `effective` | 作参考口径 |
| 工作部署 | 会议纪要、任务分工、年度计划等部署性文件 | `effective` / `pending_effective` | 作工作依据，不作审批依据 |
| 转载解读 | 媒体、机构、平台对政策的转载或解读 | 与被转载原文一致 | 不可以，仅辅助理解 |

判定顺序与边界情形（通知是正式文件还是工作部署、转载解读怎么录、征求意见稿转正怎么处理）见规范第二节。

### 7.2 待核实原则

- 所有未经核实的政策信息，`verificationStatus` 必须为 `pending`（待核实）；
- 仅当：来源为官方原文/官方转载、标题文号机关日期逐字核对一致、摘要与条款能在原文找到对应、链接指向文件正文——四项同时满足，才可标 `verified`；
- 演示数据一律 `sourceType = demo`、`verificationStatus = pending`，校验脚本强制。

### 7.3 录入模板

`templates/policy-record.template.json` 是单条记录的完整骨架（25 个字段，带 `【填写：…】` 占位符）。复制后逐项替换，再追加到 `data/policies.json` 的 `policies` 数组。未替换的占位符会被校验脚本直接拦截。

---

## 八、页面展示（保持 V1.0 版式，仅补充字段与筛选项）

- **首页文案（V3.1）**：Hero 介绍简化为一行核心数字（共 46 条 / 现行有效 27 条 / 已失效 16 条（V3.1 口径，V4 增录后为 47 / 28 / 16））；原「数据说明与使用边界」改为面向浏览者的三条「阅读说明」（看有效性、看原文、正式引用），移除内部 JSON / 脚本维护流程
- **列表卡片**：徽标为「层级 + 文件状态」；政策有效性非「现行有效」时追加有效性徽标（已修订 / 已废止 / 已失效 / 尚未生效）；非演示且未核实的记录追加核验徽标（待核实 / 部分核实 / 存疑）；演示记录追加「演示数据」徽标。当前数据集中 3 条征求意见稿（`sh-2026-01`、`sd-2026-01`、`zj-jh-2026-01`）带「征求意见稿 + 尚未生效」徽标；不再收录失效政策，无「已失效 / 部分核实」徽标
- **详情页字段表**：由 8 项扩展为 14 项，新增 失效日期、政策有效性、来源类型、来源核验状态、收录日期、历史修订
- **详情页新增区块**：「关联政策」（可点击跳转）、「历史修订记录」（时间线，按日期倒序）
- **政策原文区块（V3.1）**：新增可选字段 `originalText`（官方网页逐字正文）与 `originalTextSource`。有全文时在「关键条款」后显示可折叠的「政策原文」区块（`details/summary`，展开后滚动阅读，附官网查看链接）；无全文时显示提示框，明确说明本页仅为整理摘要与条款、不能替代原文，并引导点击「原文与附件」中的官方链接。当前 47 条中 31 条收录逐字全文，16 条仅有摘要与要点。绝不把整理要点、征求意见公告或政策解读冒充政策原文——征求意见稿的正文取自公告所附 PDF / docx 附件（上海、山东、金华已如此处理）。
- **数据声明**：演示记录显示演示声明；征求意见稿记录显示「本记录为公开征求意见阶段的草案，尚未生效，仅作政策趋势参考，不能作为用地审批或备案依据；正式文件发布后请以正式文本为准」；非演示且未核实的记录显示核验提示——`partial` 说明「已取得官方渠道转载全文并完成文号、机关、日期与条款核对，但尚未与官网原文逐字比对」，`pending` 提示尚未完成官方来源核验。征求意见稿的「实施日期」显示「尚未生效（征求意见阶段）」而非「未标注」
- **来源链接卡片**：`official_original` 显示「官方原文链接 / 发布机关官方网站或政府公报」；`official_repost` 显示「官方转载链接 / 官方渠道转载的全文页 · 原文以发文机关官网为准」，并在卡片下方提示正式引用以原发文机关官网为准；其他来源显示「来源链接」
- **顶部提示条自动切换**：`meta.isDemo` 为 `false` 时隐藏顶部提示条，页脚标注为「正式收录数据」；载入 `isDemo: true` 的演示数据集时写回演示警告文案。静态 HTML 默认展示「正式收录」声明，无脚本环境下口径也正确
- **检索**：有效性中文名与修订说明已纳入关键词检索范围（如搜「已废止」可命中）
- **侧栏筛选**：V1.2 起为 6 组——地区、类型、发布时间、文件状态、**政策有效性**、**来源核验**；筛选面板桌面端 sticky + 超出一屏内部滚动，移动端展开后完整显示
- **详情页跳转**：政策有效性、来源核验状态在详情页为链接，点击回到首页并带入对应筛选（`?validity=` / `?verify=`）
- **列表分页**：每页 8 条，结果列表下方显示「第 a–b 条，共 N 条 · 第 x / y 页」与页码按钮；页数超过 7 页时中间页码用省略号收拢；筛选或搜索变化自动回到第 1 页
- **地址栏同步**：检索词、全部筛选条件与页码实时写入 URL（`?q=&level=&province=&type=&year=&status=&validity=&verify=&page=`），默认状态恢复为干净地址；刷新或复制链接给他人可还原同一视图
- **详情页返回**：从列表进入详情页后，底部「返回检索结果」会回到进入前带筛选与页码的列表（同一标签页内有效，依赖 `sessionStorage`）

V1.0 的搜索、分类入口、详情页、上/下一条、移动端布局全部保持不变；筛选由四维扩展为六维，交互方式不变。

---

## 九、功能实现

### 首页

| 功能 | 实现说明 |
| --- | --- |
| 网站名称与简介 | Hero 区 |
| 关键词搜索 | 覆盖政策名称、发文机关、文号、摘要、关键条款、标签、有效性；多词按「与」匹配；输入即检索（200ms 防抖）；命中词高亮 |
| 分类入口 | 国家 / 省级 / 市县三张卡片，显示条数，点击筛选，再点取消 |
| 最新政策列表 | 默认视图，按发布日期倒序；筛选后切换为「检索结果」 |
| 地区筛选 | 全国 + 各省级行政区，带条数 |
| 类型筛选 | 按政策类型聚合 |
| 发布时间筛选 | 按年份聚合，倒序 |
| 文件状态筛选 | 按 `status` 自动聚合（接入真实数据后自动出现「工作部署」「转载解读」） |
| 政策有效性筛选 | 按 `validity` 聚合，固定顺序：现行有效 → 尚未生效 → 已修订 → 已废止 → 已失效（只显示有记录的状态） |
| 来源核验筛选 | 按 `verificationStatus` 聚合，固定顺序：已核实 → 部分核实 → 待核实 → 存疑 |
| 筛选叠加与清除 | 各维度按「与」叠加，同项再点取消；已选条件标签可单点移除（有效性、核验标签前缀分别为「有效性：」「核验：」） |
| 筛选写回地址栏 | 每次检索、筛选、翻页后用 `history.replaceState` 把当前状态写入 URL（不产生浏览历史）；清空全部条件后地址恢复为 `index.html`；`file://` 与 `http://` 均可用 |
| 列表分页 | 每页 8 条（`js/app.js` 顶部 `PAGE_SIZE` 常量）；分页条显示区间、总数与「第 x / y 页」，含上一页 / 页码 / 下一页；页数 > 7 时省略号收拢中间页；`?page=` 越界自动收敛到有效页并回写地址；筛选或搜索变化回到第 1 页 |
| 进入详情 | 点击标题或「查看详情」进入 `detail.html?id=xxx`；同时把当前列表地址记入 `sessionStorage`（`fapd:lastListUrl`） |
| URL 参数带入 | `?q=`、`?level=`、`?province=`、`?type=`、`?year=`、`?status=`、`?validity=`、`?verify=`、`?page=` |

### 详情页

发文机关、文件文号、发布日期、实施日期、失效日期、政策地区、政策类型、文件状态、政策有效性、来源类型、来源核验状态、收录日期、历史修订、数据标识（14 项字段表）；政策摘要；关键条款；来源链接（官方原文 / 官方转载，随来源类型切换文案）与附件；关联政策；历史修订记录；演示或核验声明；标签；上/下一条；返回检索结果（优先回到带筛选与页码的来源列表，直接打开详情页时回退为按层级筛选）。编号不存在或参数缺失时显示友好错误页。

---

## 十、尚未实现 / 后续版本建议

1. **数据覆盖面**：当前收录 47 条政策（国家级 3、省级 41、市县级 3），覆盖 31 / 31 个大陆省级行政区（港澳台不纳入统计）；但 21 个省级行政区仅有 1 条政策记录（多为 2020 年前后文件，部分已失效），上海、山东、浙江各 3 条为最多，市县层级仅 3 条，深度不足，待后续补充。详见 `docs/数据来源清单.md`。
2. **相关性排序**：结果固定按发布日期倒序，关键词命中位置与频次不参与排序；数据量增大后建议增加「按相关度」排序项。
3. **JSON Schema**：目前校验规则集中在 `check-data.js`，尚未输出标准 JSON Schema 供编辑器自动补全。
4. **提醒推送渠道**：已接入本地 WorkBuddy 自动化每日采集（候选 / 草稿 / PR）与 GitHub Actions 每日正式数据校验与维护提醒（`monitor.yml`，见第十四节）；尚未接入邮件或微信推送，需到仓库 Actions 页面、候选清单或 PR 查看。
5. **附件本地化、导出（CSV/PDF）、后台录入界面**：均未实现；政策横向比较已由 V4.1 `compare.html` 提供基础版本（按标签证据并列，不含逐条条文对照与差异标注）。

---

## 十一、已知限制

1. **数据覆盖面与有效性**：47 条记录中现行有效 28 条、尚未生效 3 条（征求意见稿）、已失效 16 条；部分省份文件有效期届满但官方明示「继续执行/参照执行」，已按官方口径在摘要中标注；部分记录来源为下级政府转引，标为部分核实或待核实。数据仅作检索参考，不构成法律或行政审批依据。
2. **双数据文件需同步**：`data/policies.json` 是数据源，`data/policies.js` 是 `file://` 兜底副本；修改 JSON 后必须执行 `node tools/build-data.js`，否则校验会报 `E_SYNC`，双击打开也会看到旧数据。
3. **搜索为字符串包含匹配**：不做分词、纠错、同义扩展。
4. **排序固定**：仅按发布日期倒序。
5. **地区筛选维度为省级**：市县记录按所属省份归并。
6. **校验脚本是唯一规则源**：`docs/字段说明.md` 与脚本需人工保持同步，修改枚举时两处都要改。
7. **提醒阈值是经验值**：征求意见稿 180 天、待核实 30 天、临近到期 90 天，均为默认参数，可按实际需要调整或通过命令行覆盖。
8. **`remind.js` 只扫描不修改**：它不会自动把到期的 `effective` 改为 `expired`，也不会写 `revisionHistory`——政策沿革必须人工确认后录入。
9. **每页条数固定为 8**：未提供「每页 N 条」切换；如需调整，改 `js/app.js` 中的 `PAGE_SIZE` 即可。
10. **地址栏用 `replaceState` 更新**：翻页与筛选不会写入浏览历史，浏览器「后退」直接回到上一个页面而非上一个筛选状态；需要分享或收藏当前视图时请复制地址栏链接。
11. **详情页返回依赖同一标签页的 `sessionStorage`**：新开标签页直接打开详情页时，返回链接回退为 `index.html?level=...`；隐私模式下存储不可用时不报错，同样回退。
12. **`file://` 下极少数浏览器可能禁止 `replaceState`**：代码已做异常兜底，筛选与分页照常工作，仅地址栏不同步。
13. **来源链接指向外部官网**：政策原文与附件均未本地化，链接可能因政府网站改版或迁移失效；如遇失效，请按 `docs/数据来源清单.md` 中的文件名称与文号重新检索。
14. **`official_repost` 记录以转载页为来源**：`cn-2019-01`、`cn-2026-01`、`sh-2020-01` 的来源链接为官方渠道转载的全文页（原发文机关页面未能直接访问）；正式引用请以原发文机关官网原文为准。

---

## 十二、V4.0 地图与数据联动说明

- **单一数据源**：`data/policies.json` 是唯一政策数据。首页统计（总数/现行/覆盖省份）、地图着色、hover 卡片、最新动态、省份页、查询页均由 `PolicyData.load()` 实时计算，不在前端写死任何数字。加载失败时显示明确错误提示，不展示虚假统计。
- **地图与数据分离**：地图几何在 `assets/china-provinces.svg`，省份名称/代码映射在 `data/provinces.json`（只含 adcode / 中文名 / 英文名 / 中心点，不含任何政策数据），政策在 `data/policies.json`。三者通过 `province` 中文名关联，不重复维护政策信息。
- **地图来源与合规**：阿里云 DataV.GeoAtlas 中国省级行政区（`https://geo.datav.aliyun.com/areas_v3/bound/100000_full.json`），34 个省级行政区（含台湾省、香港、澳门）+ 南海断续线附图，均为独立可交互 SVG path。使用国内数据源，未使用 Google / OSM / Mapbox 等境外底图。
- **地图交互**：桌面 hover 显示政策信息卡（省份名、政策总数、现行有效数、最新发布日期、最多 2 条政策名、查看入口）；点击省份进入 `province.html?code=<adcode>`；移动端点击显示卡片再进入；按钮与 Ctrl+滚轮缩放；键盘 Tab/Enter 可操作。
- **已修复的数据缺陷**：源 GeoJSON 中内蒙古 Polygon 外环仅 2 点、1913 点在内环，初版转换只取外环导致内蒙古缺失；已改为遍历全部 ring，34 省完整。
- **file:// 兼容**：`data/china-map.js` 与 `data/provinces.js` 是 SVG / 映射的脚本兜底，双击 `index.html` 也能显示地图；线上用 fetch 加载 SVG 与 JSON。修改地图或省份映射后须运行 `node tools/build-map.js` 重新生成兜底文件。

---
## 十三、自检结论（V3.0 数据与交互）

已在 Chrome（`file://` 直接打开）与 Node.js 22 下实测：

**数据与校验**

- `node tools/check-data.js`：46 条记录，0 错误 0 警告；状态分布 正式文件 33 · 征求意见稿 3；有效性 现行有效 23 · 尚未生效 3 · 已失效 10；核验 已核实 30 · 部分核实 4 · 待核实 2；来源 官方原文 34 · 官方转载 2
- `data/policies.json` 与 `data/policies.js` 同步（46 条），数据版本 `3.0.0`
- `node tools/remind.js` 扫描现行政策，提示征求意见稿超期与信息完整性待办
- `node --check` 全部 JS（页面脚本 + 工具脚本）通过

**首页（重点场景）**

- 默认视图：8 张卡片，计数「共 46 条」，分页条「第 1–8 条，共 46 条 · 第 1 / 5 页」；Hero「已收录 46 条政策 · 覆盖 31 个省级行政区」；分类入口 国家 2 / 省级 31 / 市县 3
- 侧栏 6 组：地区覆盖 31 个省级行政区 + 全国；类型 用地管理 29 / 发展规划 3 / 备案管理 2 / 确权登记 1 / 财政补贴 1；有效性 现行有效 23 / 尚未生效 3 / 已失效 10；核验 已核实 39 / 部分核实 5 / 待核实 2
- **失效政策**：`?validity=expired` 命中 10 条，卡片带「已失效」徽标，点击可查看详情中的失效日期与依据；`?q=已失效` 同样命中 10 条
- **未明确 / 待核实**：`?verify=pending` 命中 2 条、`?verify=partial` 命中 4 条，均有核验状态说明；`?validity=pending_effective` 命中 3 条征求意见稿
- **政策缺失**：未收录的省份在该地区筛选中不出现；搜索无结果时显示空状态与「清除全部筛选」
- 具体场景：`?province=河南省` 1 条、`?province=辽宁省` 1 条、`?province=福建省` 2 条、`?province=湖南省` 2 条、`?q=30亩` 11 条

**详情页（重点场景）**

- 失效政策（如 `guangdong-2020-01`）显示「已失效」徽标、失效日期与有效期说明，摘要明确不能作为现行审批依据
- 天津 `tianjin-2020-01` 显示官方「继续执行」口径；山西 `shanxi-2020-02` 显示省厅「仍参照执行」口径
- 部分核实 / 待核实记录显示针对性的核验说明，提示引用前核对官方原文
- 征求意见稿显示「不能作为用地审批或备案依据」提示

**视觉**

- 桌面版式与 V2.2 一致，失效徽标与核验徽标显示正常，无重叠或截断

---
## 十四、线上发布与自动更新

### 线上发布

| 项 | 说明 |
| --- | --- |
| 平台 | GitHub Pages（分支部署），仓库 `olliejack/facility-agri-policy-db`，`main` 分支根目录 |
| 地址 | **https://olliejack.github.io/facility-agri-policy-db/**（无自有域名，使用 GitHub 提供的二级路径） |
| 发布流程 | 改数据或代码 → 本地 `node tools/build-data.js`、`node tools/check-data.js` → 推送 / 合并到 `main` → `pages-deploy.yml` 校验通过后自动重建 `_site` 并部署，无需手工上传 |
| 实测 | V4.1 已合并 main 并由 `pages-deploy.yml` 部署；2026-12-27 P0 修复合并后自动重建 `_site`（含 favicon 与移动端溢出修复） |

### 自动化调度架构（2026-12-27 P0 起，唯一调度口径）

| 组件 | 角色 | 触发 | 权限与行为 |
| --- | --- | --- | --- |
| 本地 WorkBuddy 自动化 | **唯一采集调度者** | 每天 09:00（本机） | `daily-update.js` → WorkBuddy 抽取字段 → `apply-ai.js --all` → `validate-drafts.js --no-fail` → 输出编号「待审核清单」；不写 `data/policies.json`、不建 PR、不推分支。用户回复确认后，由 WorkBuddy 运行 `publish-approved.js` 一键完成审核记录、入库、PR、合并与部署 |
| `.github/workflows/policy-scan.yml` | 手动应急扫描（不再是调度者） | 仅 `workflow_dispatch` | `contents: read`；只出报告并上传 artifact，不推送分支、不建 PR；定时 cron 已删除 |
| `.github/workflows/monitor.yml` | 正式数据校验与维护提醒 | 每日定时 + 手动 | 只读：校验正式库并生成提醒，不抓取、不推送、不发布 |
| `.github/workflows/policy-validate.yml` | PR 校验门槛 | PR 事件 | 校验草稿与正式库；失败阻断合并 |
| `.github/workflows/pages-deploy.yml` | 线上部署 | `main` 分支 | 仅 `main` 通过校验后构建 `_site` 并部署 GitHub Pages |

详细说明见 `docs/自动化调度架构.md`。

### 自动检索与草稿流程（V5.0 Sprint 3，本地运行）

1. **一键运行**：在本机网络环境执行 `node tools/daily-update.js`，依次完成：扫描监测源 → 抓取候选正文与附件 → DeepSeek 抽取 → 草稿校验 → 正式库校验与维护提醒 → 写运行报告 `logs/run-<时间>.json`。**脚本不提交、不推送、不修改 `data/policies.json`**；可用 Windows 计划任务每日运行。**不要放到 GitHub Actions 抓取**：海外节点访问中国政府站点会 DNS 失败或超时，云端只做校验与提醒。
2. **候选输出**：`data/candidates.json`（含状态、判定信号、去重结果）+ `data/source-health.json` + `docs/候选清单.md`（来源健康状态表 + 按状态分组候选）。
3. **正文与附件**：`data/drafts/YYYY-MM/candidate-<id>.json` 记录来源 URL、最终 URL、HTTP 状态、标题、日期、文号、正文、附件抓取/解析状态、内容 Hash、去重结果、风险提示；原始正文与附件只存本机 `data/drafts/_raw/`（已 gitignore）。
4. **AI 抽取**：配置 `DEEPSEEK_API_KEY`（系统环境变量或本地 `.env`，见 `.env.example`）后运行 `node tools/extract-policy.js`；未配置时草稿标记 `skipped_no_key`，候选保留。AI 只给建议值，`verificationStatus` 强制 `pending`。
5. **草稿校验**：`node tools/validate-drafts.js` 输出 `data/review/review-report-YYYY-MM-DD.md`，列出阻断错误、警告、需人工核对项、疑似政策更新队列与疑似重复。
6. **人工审核入库**：按报告逐条核对原文 → 按 `docs/录入规范.md` 手工写入 `data/policies.json` → `node tools/build-data.js` → `node tools/check-data.js --strict` → `node tools/update-readme-stats.js` → `node tools/check-readme.js` → 提交推送，Pages 自动更新。**草稿与候选未核实前不得作为用地审批或备案依据，也不计入网站统计。**
7. **状态维护**：到期转失效、征求意见稿转正等由 `remind.js` 每日提示，仍需人工确认后修改 `validity`、`effectiveDate`、`revisionHistory` 等字段。

详细字段、去重规则、异常分支、暂停与日志查看见 **`docs/自动检索与草稿说明.md`**。

**本地每日自动运行（可选）**

```powershell
# 可选备用（当前未注册）：安装每天 08:00 的本地计划任务（扫描 + 抓取 + 抽取 + 校验 + 推送 bot 分支/PR）
# 注意：唯一采集调度者为本地 WorkBuddy 自动化（每天 09:00），本脚本仅在需要脱离 WorkBuddy 时使用
powershell -File tools\install-schedule.ps1 -Time 08:00
# 暂停
powershell -File tools\install-schedule.ps1 -Uninstall
```

本地节点生成候选后，用 `node tools/open-pr.js` 推送 bot 分支并创建/更新待审核 PR（不会推送 main；不使用 force push，本地或远端目标分支已存在时直接中止，避免覆盖已有成果）；`node tools/open-pr.js --dry-run` 只生成 PR 正文。GitHub Actions 的 `policy-scan.yml` 自 2026-12-27 起仅保留手动 `workflow_dispatch` 应急扫描（只读权限，只出报告并上传 artifact，不推送分支、不建 PR；不再定时触发）。日志：`logs/run-*.json`、`logs/run-daily.log`、`logs/pr-body-*.md`。

### 当前监测范围（截至 2026-12-20 实测）

- **启用 28 个源，覆盖全国 + 17 个省级行政区**：全国（自然资源部通知公告、农业农村部通知公告、国家林草局意见征集）；上海（规资局首页、浦东新区政策文件、农业农村委调查征集与首页）、山东（省厅意见征集与首页）、安徽（省厅首页与通知公告）、浙江（省农业农村厅首页）、江苏（省自然资源厅首页、省农业农村厅首页）、四川（省自然资源厅首页、省农业农村厅首页）、内蒙古（自然资源厅首页 zrzy.nmg.gov.cn、农牧厅首页）、河南（省厅法规文件）、湖北（省厅政策文件）、湖南（省厅政策法规）、海南（省厅政策文件）、云南（省厅行政规范性文件）、陕西（省厅政策文件）、宁夏（省厅政策文件）、黑龙江（省厅规范性文件）、辽宁（省厅规范性文件）、福建（省厅政策法规）。
- **未配置 14 个省级行政区**：北京、天津、河北、山西、吉林、江西、广东、广西、重庆、贵州、西藏、甘肃、青海、新疆；原因逐条记录在 `tools/monitor-config.json` 的 `coverage.provincesNotYetConfigured`（多为栏目页脚本渲染、跳转页、HTTP 412 受限或栏目以矿业权为主）。**未配置不等于当地没有政策，也不声称已监测。**
- **扩展方式**：在 `sources` 中追加一条（`id` / `name` / `province` / `agency` / `level` / `url` / `method` / `columnType` / `keywords` / `excludeKeywords` / `enabled` / `priority`），先 `node tools/scan-sources.js --dry-run` 验证真实输出，再启用；页面地区筛选按 `data/policies.json` 自动聚合，无需改前端代码。

### 局限

- 抓取依赖本机网络；部分政府站点存在 TLS 证书吊销检查、代理 502 或域名失效，已用 `--ssl-no-revoke` 处理证书吊销类问题，其余失败如实记录在 `data/source-health.json`。
- 部分政府栏目页由 JavaScript 渲染或返回跳转页，静态抓取拿不到列表，对应省份列入未配置清单；后续需针对具体站点写解析规则。
- 候选只覆盖各源栏目页近期链接，不等于全量政策库；关键文件仍建议用官网站内搜索人工复查。
- PDF 中文文本抽取依赖可选的本机 Python + PyMuPDF 兜底；扫描件、加密 PDF、旧版 `.doc`、`.wps`、`.ofd` 与表格附件不自动解析，标记为需人工核验。
- DeepSeek 抽取需自备 API Key；未配置时只完成候选发现与正文/附件抓取，不生成 AI 字段。
- 自动化只创建 bot 分支和 PR，不推送 main；草稿必须经人工逐条批准后才可入库，未批准草稿留在草稿区、不计入正式统计。

---

## 十五、V4.1 Sprint 2：专题入口、地图分级与政策比较

### 15.1 首页专题检索入口

- 由 `data/topics.json` 驱动（`js/home.js` 的 `renderTopics`），展示设施类型 / 土地属性 / 建设内容 3 组 17 个专题（管理事项组不进入首页入口，仅用于标签与比较）。
- 每个专题链接到 `policies.html?q=<关键词>`（字典中 `query` 字段），复用查询页既有检索，不新增页面。
- 页面固定提示：**专题分类仅作检索入口，不代表该设施在该类土地上当然允许建设；是否允许以政策原文和项目所在地主管部门意见为准。**

### 15.2 首页最新动态四标签

| 标签 | 数据来源 | 说明 |
| --- | --- | --- |
| 最新发布 | `publishDate` 倒序前 5 条 | 与地图、统计同源 |
| 征求意见 | `status = 征求意见稿` | 显示意见征集截止日期；数据库未收录时写明「以官方公告为准」，不编造 |
| 政策变化 | `revisionHistory` 修订、`amended` / `repealed` / `expired` 的失效日期 | 只列政策事件，不含「本站收录」等站点维护事件；`collectedDate` 不进入政策时间线（见各政策详情页「收录日期」） |
| 最近收录 | `collectedDate` 与 `publishDate` 相差 0–30 天的记录，按收录日期倒序前 6 条 | 只展示发布后 30 天内即被本站收录的新发布政策；补录的旧文件（如 2025 年发布、2026 年才收录）不在此展示，避免把补录误读为政策变化 |

### 15.3 地图分级图例

- 着色分级：暂无收录（`no-data`）/ 1 条（`count-1`）/ 2 条（`count-2`）/ 3 条及以上（`count-3`）/ 不纳入统计（港澳台，`not-counted`）；路径与 hover 卡片的 `aria-label` 同步写明条数。
- 图例固定注明：**颜色表示本站收录数量，不代表政策宽松程度或监管强度。**
- 港澳台卡片写明「港澳台地区不纳入当前大陆省级政策统计口径」；无数据省份写「本站暂未收录……（不代表该地区没有相关政策）」。

### 15.4 政策比较页 `compare.html`

| 项 | 说明 |
| --- | --- |
| 入口 | 全站导航「政策比较」；首页专题区「省份横向比较 →」 |
| 选择范围 | 2–4 个省级行政区（31 个，满 4 个后其余禁用）；对比事项来自 `topics.json` 的 `compare`（9 项：生产设施、辅助设施、比例 / 规模、备案、土地性质、建设审批、退出复垦、设施类型、管理事项） |
| 展示方式 | 行为对比事项、列为省份；单元格列出该省命中的每条政策（有效性 / 核验徽标、标题链详情、文号、地区、发布日期、最多 3 条证据「条款『ref』+ 条款证据摘要（多为要点摘要，非逐字原文）」、另有 N 条提示、官方原文链接） |
| 空结果口径 | 只写「本站暂未收录相关条款」，不推断「没有规定」「允许建设」；页首固定展示使用边界声明 |
| 排序 | 现行有效 → 尚未生效 → 已修订 / 已废止 / 已失效，同组按发布日期倒序 |
| URL 参数 | `compare.html?provinces=上海市,山东省&topics=production,auxiliary`；默认事项（production, auxiliary, scale, filing）不写入 URL；非法省份 / 事项参数自动过滤 |
| 窄屏适配 | ≤680px 时表格改为按事项堆叠卡片，每个省份块前显示省名，无横向滚动 |

### 15.5 专题标签抽取脚本 `tools/tag-topics.js`

```bash
node tools/tag-topics.js            # 只预览统计，不写文件
node tools/tag-topics.js --write    # 写入 standardTopics、更新 meta 并生成 data/topics.js
```

- 规则：优先在 `keyPoints` 的 `content` 中按字典 `patterns` 匹配（`ref` 为条款 `label`），再从 `summary` 匹配（`ref` 为「政策摘要」）；`evidence` 取命中整句（≤160 字）；同一条政策同一 `code` 只记一次。
- 不修改 `title` / `summary` / `keyPoints` / `validity` / `verificationStatus` 等任何原有字段，也不改动任何政策的有效性或核验结论。

---

## 十六、V5.0 Sprint 4：PR 审核与自动部署

| 环节 | 入口 | 门禁 |
| --- | --- | --- |
| 本地采集（唯一调度者） | 本地 WorkBuddy 自动化（每天 09:00）：`tools/daily-update.js` → `tools/open-pr.js` | 只推 bot 分支、只提交候选/草稿/报告，不写 `data/policies.json`；无 force push，分支已存在即中止 |
| 手动应急扫描 | `.github/workflows/policy-scan.yml`（仅 `workflow_dispatch`） | 只读权限，只出报告与 artifact，不推送分支、不建 PR；不再定时触发 |
| 人工审核与一键发布 | 对话式确认编号 + `tools/publish-approved.js`（推荐）；本地审核台 `tools/review-server.js`、分步 `review-draft.js` / `promote-drafts.js` 保留备用 | 用户只确认最新草稿；确认后脚本自动完成审核记录、入库、校验、PR、合并、Pages 部署与线上核验；审核人 / 时间 / 核验状态齐全，`verified` 需四项核对清单；失败整体回滚 |
| PR 校验 | `.github/workflows/policy-validate.yml` | `promote-drafts.js --check` + `check-data --strict` + `check-readme` + 兜底数据同步 + 站点基础测试 |
| 部署 | `.github/workflows/pages-deploy.yml` | 仅 `main` 通过校验后构建 `_site` 并部署；草稿分支不部署 |
| 回滚 | `git revert <合并提交>` | 禁止用旧 JSON 直接覆盖历史；部署随 main 自动回滚 |

完整操作步骤、权限设置、审核字段、告警与回滚说明见 **`docs/自动发布与审核流程.md`**。当前状态：采集调度统一为本地 WorkBuddy 自动化（唯一采集调度者），用户只需对最新草稿确认，确认后由 `publish-approved.js` 一键完成入库到上线；GitHub Actions 仅承担校验、PR 门槛、部署与手动应急扫描。

© 2026 中国设施农业政策数据库 · 网站版本 V4.1 · 后台自动化版本 V5.0（全国政策地图版）

### 后续增录（2026-12-18）

- `cn-2026-02` 自然资发〔2026〕122号《关于优化自然资源配置 推动旅游业规范有序发展的指导意见》（2026-07-23，三部门联合发文），作为**关联政策**收录：该文件主题为旅游业用地，全文未直接规定设施农业用地，但"按原地类管理""存量空间5年过渡期"等管理逻辑常被设施农业与文旅融合项目参照。已明确标注适用性边界，不得作为设施农业用地审批直接依据。原文逐字收录（1722 字），来源为自然资源部政府信息公开页。

## 本次变更

<!-- 说明改了什么、为什么改；引用相关记录 ID / 政策原文链接。 -->

## 审核清单

- [ ] 未修改 `data/policies.json` 中与此无关的记录；47 条基线数据未被破坏
- [ ] 新增/修订政策均附官方原文链接，字段与原文逐字可核对
- [ ] 核验状态与有效性分开判断；未核实记录未标为「已核实」
- [ ] 征求意见稿的 `validity = pending_effective`
- [ ] 新增/更新的 `standardTopics` 均有条款出处与原文证据
- [ ] 已运行 `node tools/build-data.js`
- [ ] 已运行 `node tools/check-data.js --strict` 与 `node tools/check-readme.js`
- [ ] 已运行 `node tools/smoke-test.js --site _site`（若涉及页面/脚本）

<!-- 自动化候选 PR 由 tools/open-pr.js 生成独立正文；本模板用于人工 PR。 -->

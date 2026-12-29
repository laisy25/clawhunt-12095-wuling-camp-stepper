# 参考成品：雾岭自然教育 · 营员报名

这是题目包的参考实现：一个可直接在静态服务器上运行的营员报名向导，核心是**加权进度环 + 分支步骤条**。零运行时依赖，没有构建步骤；不需要 npm install。

## 启动

```bash
cd reference
npm start                       # http://127.0.0.1:4173/
# 或
python -m http.server 4173 -d .
```

`npm start` 只做一件事：用 Node 标准库起一个本地静态服务器（`tools/serve.mjs`），不会编译或修改文件。也可以把整个 `reference/` 交给任意静态服务器。

页面只请求本地 `./data/content.json`、样式、脚本与模块，没有外部请求；打开 `index.html` 的 `file://` 方式会因浏览器限制无法 fetch 内容数据，请用静态服务器。

## 测试

```bash
npm test                        # Node 内置测试：26 个用例
```

覆盖：

- `inputs/content.json` 与 `reference/data/content.json` 一致；
- 17 个 `inputs/expected-progress.json` 场景的 `percent`、`validFields`、`totalFields`、`activeSteps`、`weightTotal`；
- 分支启用/禁用、条件字段、年龄/姓名/手机/邮箱/队伍重名、最远步骤修复、草稿清洗；
- 回执 XML、手机掩码、邮箱/健康说明省略、特殊字符转义、无脚本/外链。

浏览器验收（可选，需 Python + Playwright）从项目根目录执行：

```bash
python qa/browser_check.py --url http://127.0.0.1:4173/
python qa/browser_check.py --url http://127.0.0.1:4173/ --browser firefox --output qa/qa-results-firefox.json
python qa/browser_check.py --url http://127.0.0.1:4173/ --browser webkit --output qa/qa-results-webkit.json
```

结果、截图与回执在 `qa/`。本次三引擎各 127/127 通过；详见 `qa/QA-REPORT.md`。

## 文件

```
reference/
├── index.html            语义骨架、SVG 进度环、静态容器
├── styles.css            设计令牌、响应式、动效、减少动态、错误/焦点样式
├── src/
│   ├── model.js          纯状态模型（无 DOM）
│   ├── app.js            DOM、草稿、历史、表单、回执下载
│   └── receipt.js        独立 SVG 回执
├── data/content.json     与 inputs/content.json 一致的运行副本
├── tests/
│   ├── model.test.mjs
│   └── receipt.test.mjs
├── tools/serve.mjs       零依赖静态服务器
└── package.json          仅脚本；无 dependencies
```

## 步骤、权重与必填项

| 步骤 id | 标题 | 权重 | 启用 | 当前必填项 |
| --- | --- | ---: | --- | --- |
| `session` | 选择营期 | 18 | 始终 | 营期、报名方式（2） |
| `camper` | 营员信息 | 20 | 始终 | 姓名、年龄（2） |
| `guardian` | 监护人信息 | 22 | 始终 | 姓名、关系、手机、邮箱（4） |
| `health` | 健康与装备 | 14 | 始终 | 租借选择、饮食；租借时+尺码（2 或 3） |
| `team` | 队伍成员 | 14 | `registrationType === "group"` | 队伍名、人数、其他成员（2 + (n−1)） |
| `confirm` | 确认提交 | 12 | 始终 | 两项确认（2） |

启用权重：个人 86，集体 100。必填项总数：个人 12（租借装备 13）；集体 14（队伍未选人数）/ 16（3 人队）等，随条件变化。

### 进度公式

```
步骤完成度 = 该步骤有效必填项数 / 该步骤当前必填项总数
整页进度 = round(100 × Σ(步骤权重 × 步骤完成度) / Σ启用步骤权重)
```

- 无效值不计入“有效项”（如 7 岁、手机号 123、重名成员）。
- 部分填写按比例计入；`Math.round` 是唯一取整点，.5 向上。
- “必填项”中的选填字段（健康说明）不入分母。
- 所有数字来自 `data/content.json` 的权重与 `model.js` 的规则，没有写死在页面。

## 行为

- **分支**：集体报名在健康与装备和确认之间插入队伍成员；切回个人报名时移除。切换时按原 `order` 回退“最远到达”步骤，确认页在未重新到达前不可点。
- **导航**：下一步只校验当前步骤；上一步/已完成步骤可回看；向前点已到达步骤会先校验中间步骤；步骤条的方向键只在可用按钮间移动焦点。切换后焦点到步骤标题。
- **校验**：姓名、年龄、关系、手机、邮箱、租借/尺码、饮食、队伍、成员唯一性、两项确认。失败时错误摘要 + 行内错误 + 首个坏字段焦点；摘要不重复播报同一消息；修正后在原地清除。
- **草稿**：`localStorage` 键 `wuling-camp-draft-v1`，schema `{version, answers, currentStepId, maxReachedId, savedAt}`。输入停止 300ms 后保存，导航时立即保存，`pagehide` 时补写。恢复时按 `version`、当前分支、选项范围与长度清洗。
- **历史**：每次导航 `pushState` 到 `#step-id`；`popstate/hashchange` 只接受已启用且已到达的步骤。刷新优先使用可用的 hash，否则用草稿当前步骤。
- **完成**：提交时再校验全部启用步骤；成功后生成 `WL-XXXXXX`（去除易混字符），清除草稿，`#complete`，禁用步骤按钮，显示完成页与回执下载。
- **回执**：`buildReceiptSvg` 只从当前答案生成独立 SVG，手机号掩码，省略邮箱与健康说明，不包含脚本/图片/外链。下载用 Blob + `<a download>`，文件名 `wuling-camp-receipt-WL-XXXXXX.svg`。
- **重置**：“清空草稿”两次点击确认，超时 4 秒恢复；完成页“开始新的报名”重置并清除草稿。
- **无障碍**：跳过链接、语义标题/fieldset/label、`progressbar` 角色与值、`aria-current`、`aria-invalid`/`aria-describedby`、`role="alert"` 错误摘要、live region 播报；`prefers-reduced-motion` 关闭计数、脉冲、进场与对勾动画；当前/错误/完成均不只靠颜色。
- **响应式**：≥721px 横向步骤条，≤720px 纵向；≤820px 营期卡单列；≤560px 报名方式卡单列；390 宽按钮/输入可用，无整页横向滚动。

## 设计说明与取舍

- 用原生 ES 模块和 CSS 而不是框架：这个题型的核心是状态、SVG 几何、焦点与回执；没有构建依赖可以让“干净环境启动”和“只读源码复核”更直接。
- 进度环用 SVG `<circle>` + `stroke-dashoffset`，数字用 `requestAnimationFrame` 做 340ms  eased 计数，ARIA 值立即更新为目标值；减少动态时直接跳到终值。
- 步骤条用有序列表 + 真实 `<button>`；未到达步骤 `disabled`，当前步骤 `aria-current="step"`。连接线是 CSS 伪元素，随前一步完成状态换色。
- 选择卡用真实 radio/checkbox + label（视觉隐藏输入、保留键盘焦点与焦点环），所以键盘、读屏与表单语义不需要额外模拟。
- 错误摘要与行内错误由同一份 `validateStep` 结果生成；成员重名是跨字段依赖，输入时原地刷新相关错误，不重绘整段表单。
- 回执单独放在 `receipt.js`，不依赖 DOM；Node 测试可以直接验证 XML 字符串，浏览器测试再验证下载。

## 边界

- 不接后端：提交不会创建真实报名、发送邮件、扣款或写服务器数据库；页面与完成页都明示这一点。也不做服务端校验、登录、权限或并发。
- 草稿与提交数据仅在本机浏览器；健康说明会写进本机 `localStorage`（已提示），但不会进入回执。请勿在演示页输入真实敏感信息。
- 内容/步骤/权重可以按 `data/content.json` 改；**新增/删除步骤或字段需要同时改 `model.js` 的字段规则与 `app.js` 的渲染**，因为当前范围冻结在题目定义的 6 个步骤内。直接改 `data/content.json` 的 `id`/字段语义不会自动生成新界面。
- 浏览器验证使用 Playwright 管理的 Chromium（系统 Chrome）/Firefox/WebKit；未验证真实 macOS/iOS Safari、真实读屏软件、打印输出与真实移动设备。
- WebKit 默认 Tab 顺序跳过链接（Safari 的用户设置），链接的焦点、视觉与激活已单独验证；Chromium/Firefox 可用 Tab 首焦点到达。

## 许可与来源

代码 MIT；文档/数据/视觉 CC BY 4.0。详见项目根目录 `LICENSE`、`NOTICE.md` 与 `provenance/`。本实现为原创合成，AI 制作，无真实客户/人类署名。

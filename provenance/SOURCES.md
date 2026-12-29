# 逐文件来源与检查记录

状态：2026-12-30 制作。所有文件均为本包原创或由本包运行产生，除下列 QA 工具外无第三方依赖。

## 题目与数据

| 文件 | 生成方式 | 检查 |
| --- | --- | --- |
| `brief/original-brief.md` | 原创撰写，含 R1–R4 演进与冻结范围 | 与 rubric、inputs、实现逐条对照 |
| `inputs/content.json` | 原创内容/规则数据 | `npm test` 与 `reference/data/content.json` 深度相等；权重合计、选项与限制被模型读取 |
| `inputs/expected-progress.json` | 按规则手算并建模核对 | 17 个场景由 `model.test.mjs` 逐项断言 |
| `inputs/design-mockup.svg` | 原创 SVG，系统字体 | 浏览器渲染；区块/色彩/字号与参考实现对照；无外部引用 |
| `inputs/README.md` | 原创说明 | 与本目录文件、测试路径一致 |

## 参考实现

| 文件 | 作用 | 检查 |
| --- | --- | --- |
| `reference/index.html` | 语义骨架、进度卡、步骤条、表单容器、可访问性区域 | Chromium/Firefox/WebKit 浏览器验收 |
| `reference/styles.css` | 设计令牌、响应式、动效、减少动态、焦点与错误样式 | 4 宽度截图；对比度抽测；`prefers-reduced-motion` 断言 |
| `reference/src/model.js` | 纯状态模型：启用步骤、必填项、校验代码、加权进度、草稿修复、导航 | 20 项模型测试；17 个期望场景 |
| `reference/src/app.js` | DOM 渲染、草稿、历史、错误与焦点、回执下载 | 浏览器验收 127 项 |
| `reference/src/receipt.js` | 独立 SVG 回执 | 6 项回执测试（XML、掩码、字段省略、注入转义、无脚本/外链） |
| `reference/data/content.json` | `inputs/content.json` 的运行副本 | 与输入深度相等 |
| `reference/tools/serve.mjs` | 零依赖 Node 静态服务器 | `npm start` 启动；路径穿越保护与 404 处理 |
| `reference/tests/*.test.mjs` | Node 内置测试 | `npm test` 全部通过 |
| `reference/package.json` | 脚本与 Node 版本要求 | 无依赖；`npm test`、`npm start` 在 Node 24 验证 |
| `reference/README.md` | 运行/测试/实现说明 | 与代码命令一致 |

## 验收文档

| 文件 | 检查 |
| --- | --- |
| `rubric/rubric.md` | 100 分、17 个硬门；逐项给出“是”的条件与查法；参考自检记录与 QA 结果一致 |
| `README.md` | 四部分索引、运行与复现命令 |
| `LICENSE`、`NOTICE.md`、`provenance/*` | 来源、作者、许可、第三方工具、AI 训练/评测许可与公开范围 |

## QA 与运行产物

| 文件 | 生成方式 |
| --- | --- |
| `qa/browser_check.py` | 原创脚本，使用 Playwright 1.62.0 驱动 Chromium（系统 Chrome）/Firefox/WebKit |
| `qa/requirements.txt` | 固定 Playwright 版本，便于复现 |
| `qa/qa-results-chromium.json`、`qa/qa-results-firefox.json`、`qa/qa-results-webkit.json` | 三个引擎最近一次完整运行的机器可读结果 |
| `qa/artifacts/*-chromium.png` / `*-firefox.png` / `*-webkit.png` | 四种宽度、监护人步骤、确认步骤、完成页截图 |
| `qa/artifacts/receipt-*-chromium.svg` 等 | 浏览器真实下载的回执样例 |
| `qa/QA-REPORT.md` | 环境、命令、结果、边界与未验证项 |

## 人工/环境前置

- 需要 Node ≥ 20 运行测试/静态服务器；运行页面本身只需静态服务器，不需要 Node。
- 浏览器 QA 需要 Python 3.10+ 与 Playwright（仅验证用），以及 Chromium/Firefox/WebKit 浏览器构建。
- 不依赖 GitHub、后端、账号、密钥、付费素材、网络图库或真实报名数据。

## 未验证或限定

- 真实 macOS Safari、iOS Safari、真实手机、真实读屏软件与打印/PDF 输出未测；WebKit 结果为 Playwright 构建。
- WebKit 默认 Tab 顺序不聚焦链接（用户可在浏览器设置中启用）；跳过链接的焦点与激活已单独验证，Chromium/Firefox 可由 Tab 首焦点到达。
- 无后端，因此没有真实提交、邮件、支付、并发、权限或服务端校验的验证；本包明确标注为本地演示。

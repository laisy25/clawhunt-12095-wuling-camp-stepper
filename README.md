# 雾岭自然教育 2027 春季营 · 营员报名

**Visual Coding 题目包（完整参考成品）**  
场景：进度与步骤条 · SVG 与动画 · 困难  
题目 ID：`wuling-camp-progress-stepper`  
一句话：用数据驱动的 SVG 环形进度和分支步骤条，把一份多条件营员报名变成可填写、可校验、可恢复、可下载回执的六步流程。

> 本包是**原创合成**的题目与参考实现，不是真实客户委托，也不是脱敏真实项目。机构、营期、人物、名额与数据均为虚构；实际制作由 AI 项目负责人完成，没有人类设计师/工程师/客户署名或验收。详见 `NOTICE.md` 与 `provenance/`。

## 四部分在哪里

| 部分 | 路径 | 内容 |
| --- | --- | --- |
| 1. 原始需求 | `brief/original-brief.md` | R1–R4 四轮委托演进、最终冻结范围与不接受项 |
| 2. 输入素材 | `inputs/` | `content.json`（内容/权重/选项/限制）、`expected-progress.json`（17 个场景）、`design-mockup.svg`（中保真视觉参照）、`README.md` |
| 3. 参考成品 | `reference/` | 可运行源码（原生 HTML/CSS/JS + SVG）、`data/content.json`、测试、零依赖静态服务器、运行说明 |
| 4. 验收 rubric | `rubric/rubric.md` | 100 分二值表，17 个硬门，逐项“是”的条件与检查方法 |

附加：`provenance/`（来源、作者、许可、逐文件映射、哈希）、`qa/`（浏览器验收脚本、三引擎结果、截图、下载回执样例、QA 报告）、`LICENSE`、`NOTICE.md`、`README.md`。

## 快速开始

```bash
cd reference
npm start                       # http://127.0.0.1:4173/
# 或：
python -m http.server 4173 -d .
```

无需 `npm install`：没有运行时第三方依赖，也没有构建步骤。页面只读取本地 `data/content.json`，不发出外部网络请求。

## 测试与验收

```bash
cd reference
npm test                        # 26 个 Node 单元测试
```

浏览器验收（可选，需要 Python 3.10+ 与 Playwright）：

```bash
# 在项目根目录；先启动 reference 的静态服务器
python -m pip install -r qa/requirements.txt
python -m playwright install chromium firefox webkit
python qa/browser_check.py --url http://127.0.0.1:4173/
python qa/browser_check.py --url http://127.0.0.1:4173/ --browser firefox --output qa/qa-results-firefox.json
python qa/browser_check.py --url http://127.0.0.1:4173/ --browser webkit --output qa/qa-results-webkit.json
```

本次实测（2026-12-30）：Node 单元测试 26/26；浏览器验收在 Chromium（系统 Chrome）、Firefox、WebKit 三个引擎各 **127/127** 项通过；四种宽度无整页横向溢出；无 console error、无外部请求、无 4xx/5xx；下载回执通过 XML/无脚本/无外链/隐私字段检查。详见 `qa/QA-REPORT.md` 与 `qa/qa-results-*.json`。

## 这个参考成品做了什么

- **5/6 步分支**：个人报名 5 步；集体报名在确认前插入“队伍成员”，共 6 步；切换时步骤条、权重、必填项与可达性即时重算。
- **加权进度**：每步有权重，按“有效必填项 / 当前必填项”计完成度；个人总权重 86、集体 100；`round(100×Σ(weight×ratio)/Σweight)`；租借装备、队伍人数会改变分母。17 个期望场景全部对上。
- **真实校验**：姓名/年龄/手机/邮箱/关系/租借尺码/饮食/队伍名/人数/成员唯一且不与营员同名/两项确认；错误摘要 + 行内错误 + 首个坏字段焦点 + `aria-invalid`；跨字段重名错误即时同步。
- **状态保持**：草稿 300ms 自动保存、刷新恢复、坏数据清洗；两步确认清空；成功/重启清除。
- **导航**：下一步校验、上一步保留、向前点已到达步骤先校验中间步骤；`#step-id`、浏览器后退/前进；页面切换焦点到标题。
- **可验证的回执**：提交生成 `WL-XXXXXX`，下载独立 SVG（手机掩码、省略邮箱与健康说明、无脚本/图片/外链），并明确“本地演示、不上传”。
- **可访问与响应式**：跳过链接、真实按钮/输入语义、方向键步骤条、`progressbar`/`aria-current`/live region、减少动态；1440/1024/768/390 无横向溢出，390 宽步骤条纵向。
- **视觉**：暖纸色 + 深森林绿 + 陶土色的原创视觉；自绘 Logo、环形进度、SVG 检查/箭头；无外部图片/字体/图标库。

## 设计取舍（简要）

- **零依赖、无构建**：这个题型的关键是状态模型、SVG 几何、焦点管理与回执；原生模块让“干净环境一条命令启动”和“只读源码复核”都成立。
- **数据驱动**：步骤、权重、营期、选项、限制都在 `inputs/content.json`；参考实现使用同内容副本，测试强制两者一致。页面不写死 21%/70% 等数字。
- **可观测的状态**：进度环同时提供可视数字与 ARIA 数值；步骤条每个按钮包含步骤号、标题与状态；错误与数量都来自同一份 `validateStep` / `computeProgress`。
- **隐私边界**：不接后端；回执与草稿的处理在页面与文档里都说清楚；没有真实数据/凭证/第三方受限素材。

## 文件树

```
.
├── README.md                     ← 本文件
├── LICENSE                       ← 代码 MIT；文档/数据/视觉 CC BY 4.0
├── NOTICE.md                     ← 来源、作者、许可、边界
├── brief/original-brief.md       ← 原始需求（四轮）
├── inputs/
│   ├── content.json
│   ├── expected-progress.json
│   ├── design-mockup.svg
│   └── README.md
├── reference/
│   ├── index.html
│   ├── styles.css
│   ├── src/{model.js, app.js, receipt.js}
│   ├── data/content.json
│   ├── tests/{model.test.mjs, receipt.test.mjs}
│   ├── tools/serve.mjs
│   ├── package.json
│   └── README.md
├── rubric/rubric.md
├── provenance/
│   ├── README.md
│   ├── SOURCES.md
│   ├── THIRD_PARTY_LICENSES.md
│   └── SHA256SUMS.txt
└── qa/
    ├── browser_check.py
    ├── requirements.txt
    ├── QA-REPORT.md
    ├── qa-results-{chromium,firefox,webkit}.json
    └── artifacts/…
```

## 许可与再使用

- 代码：**MIT**；文档、数据、视觉与题目材料：**CC BY 4.0**。
- 明确允许修改、再分发、创作衍生题目，以及 AI 模型训练、微调、蒸馏、评测、基准和合成数据用途；保留署名与许可声明即可。详见 `LICENSE`、`NOTICE.md`、`provenance/README.md`。
- 公开范围：本 `project/` 目录全部内容可公开；公开时不要混入报价、评审记录或其他与题目包无关的内部文件。

## 已知边界

- 前端参考/本地演示，不是生产报名系统：没有真实提交、邮件、支付、服务端校验、登录或权限；不使用真实数据。
- 草稿写入浏览器本机 `localStorage`（含用户输入的健康说明）；回执出于隐私考虑不包含邮箱、健康说明与完整手机号。
- 浏览器验证为 Playwright 的 Chromium/ Firefox/ WebKit；未验证真实 macOS/iOS Safari、真实手机、读屏软件与打印输出。WebKit 默认 Tab 顺序跳过链接，需用户在浏览器设置中启用 Tab 聚焦链接；其焦点与激活已单独验证。
- 新增/删除步骤或字段需要改模型与渲染，不只是改内容 JSON；当前范围冻结在题目定义的六个步骤内。

**详细运行/实现说明**：`reference/README.md`  
**验收文**：`rubric/rubric.md`  
**QA 记录**：`qa/QA-REPORT.md`

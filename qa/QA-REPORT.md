# QA 记录

**日期**：2026-12-30（Asia/Shanghai）  
**被测物**：`reference/`（静态文件原样提供，无构建、无运行时依赖）  
**服务方式**：`node tools/serve.mjs --port 4210`（本次 4210；包默认 4173。4173 被本机其他进程占用）  
**测试 URL**：`http://127.0.0.1:4210/`  
**环境**：Microsoft Windows 11 家庭版 中文版 10.0.26300；Node v24.14.0 / npm 11.9.0；Node 20.20.2 与 22.24.0（npx 复核）；Python 3.14.0；Playwright 1.62.0；Google Chrome 159.0.8154.113（系统 Chrome）；Firefox 153.0（Playwright build）；WebKit 26.5（Playwright build）。

## 结果

| 运行 | 结果 | 耗时（本次） |
| --- | ---: | ---: |
| `npm test`（Node 24.14.0） | **26 / 26** | 0.2s |
| Node 20.20.2 复跑单元测试 | **26 / 26** | 0.2s |
| Node 22.24.0 复跑单元测试 | **26 / 26** | 0.2s |
| Chromium（系统 Chrome 159） | **127 / 127** | 39.45s |
| Firefox 153 | **127 / 127** | 42.86s |
| WebKit 26.5 | **127 / 127** | 59.28s |
| 浏览器检查合计 | **381 / 381** | — |

三个引擎的运行都满足：

- 无 console error、无 pageerror；
- 无外部网络请求（只加载本地页面、样式、模块与 `data/content.json`）；
- 无 4xx/5xx 响应；
- 1440 / 1024 / 768 / 390 四个宽度均无整页横向滚动，也没有可见元素越出视口；
- 1440/1024/768 步骤条横向，390 步骤条纵向；
- 1440 宽无 console/no-pageerror 等全局检查通过。

机器可读结果：`qa/qa-results-chromium.json`、`qa/qa-results-firefox.json`、`qa/qa-results-webkit.json`（每个 127 条，含 id / 标题 / 通过 / 细节 / 耗时）。  
截图与回执：`qa/artifacts/`，包括四宽度首屏、监护人步骤、确认步骤、个人/集体完成页截图，以及三引擎实际下载的个人/集体回执 SVG。`design-mockup-1440.png` 是参照稿的额外渲染图，不参与 `browser_check.py` 计数。

## 自动检查覆盖

`qa/browser_check.py` 共 127 项，按用例分组：

1. **首屏与校验**：标题、5 个默认步骤、初始 0%、0/12 必填项、`aria-current`、未到达步骤 disabled、1440 无溢出、progressbar ARIA；空表单下一步被拦截、摘要 2 项、焦点到 `sessionId`；只选营期为 10%，加个人报名为 21%；下一步到第 2 步、焦点到标题、live region 播报；无效姓名/年龄不计分；行内错误、摘要、焦点、`aria-invalid`；修正后错误原地清除、进度到 33%/44%。
2. **个人完整提交**：监护人 4 项到 70%；下拉箭头尺寸；无效手机号拦截；租借装备显示尺码字段；13 个必填项、11/13 = 86%；健康说明计数器；确认页汇总；未确认时提交拦截；勾两项到 93%/100%；完成页；回执下载与 XML 解析；无脚本/图片/外链、手机掩码、无邮箱/健康说明；重启回第 1 步。
3. **集体分支**：6 步；健康后进入队伍；人数 3 生成 2 个成员输入；重名不计分（81%）且两个字段都报错；修正一个后两个错误同步清除；补齐到 88%；确认页 14/16；勾两项 94%/100%；集体回执含队伍与成员、不含邮箱；完成页 6 步全完成。
4. **草稿与历史**：输入后显示“已保存 HH:MM”；草稿含 current/max 步骤与答案；刷新恢复第 2 步、姓名与“已恢复草稿”；浏览器后退/前进保留数据；清空草稿二次确认、回到第 1 步、清空 localStorage。
5. **分支切换**：集体到队伍 → 步骤条回到营期 → 改个人 → 剩 5 步、确认不可达；点击健康步骤先校验中间步骤再进入，hash 为 `#health`。
6. **键盘与 ARIA**：Chromium/Firefox 下 Tab 首焦点为跳过链接，WebKit 用 `focus()` 验证；跳过链接激活后焦点到 `main` 且 URL 仍为 `#session`；Enter 触发下一步；步骤条方向键移动焦点、Enter 返回；无效提交后焦点到第一个坏字段；required、label、describedby、步骤按钮可读名称。
7. **减少动态**：`prefers-reduced-motion: reduce` 下百分比立即到 21%；步骤进场动画计算值为 0.00001s；脉冲动画为 `none`。
8. **响应式**：四个宽度无溢出、无元素越界、步骤条方向正确；四宽度截图。

此外，`npm test` 覆盖：

- 内容副本逐字节一致；
- 17 个 `expected-progress.json` 场景（`percent` / `validFields` / `totalFields` / `activeSteps` / `weightTotal`）；
- 个人/集体时间线、条件字段、队伍人数与重名/同名、无效值不计分、`.5` 进位（84.5→85、90.5→91）、边界校验、分支与最远步骤修复、草稿清洗；
- 回执：合法 XML、编号、手机掩码、邮箱/健康说明省略、特殊字符转义、无脚本/图片/外链/`href`/`src`、文件名清洗。

## 复现命令

```bash
# 1) 单元测试
cd reference
npm test
# Node 20/22 复核（可选）
npx -y -p node@20 node --test tests/model.test.mjs tests/receipt.test.mjs
npx -y -p node@22 node --test tests/model.test.mjs tests/receipt.test.mjs

# 2) 静态服务器
npm start                       # 或 npm start -- --port 4210

# 3) 另一个终端：浏览器验收
python -m pip install -r qa/requirements.txt
python -m playwright install chromium firefox webkit   # 若缺少浏览器
python qa/browser_check.py --url http://127.0.0.1:4173/
python qa/browser_check.py --url http://127.0.0.1:4173/ --browser firefox --output qa/qa-results-firefox.json
python qa/browser_check.py --url http://127.0.0.1:4173/ --browser webkit --output qa/qa-results-webkit.json
```

`chromium` 模式优先使用系统 Chrome；没有时退回 Playwright bundled Chromium。Firefox/WebKit 使用 Playwright 对应构建。`--artifacts` 可指定截图/回执目录，默认 `qa/artifacts/`。

## QA 期间发现并修正的问题

- 自绘 `<select>` 背景箭头缺少 `background-size`，在 Chrome 中一度显示为巨大箭头；已固定为 12×8 像素并加入回归检查。
- 队伍成员姓名互为条件（重名），修改一个成员时另一个成员的错误原本不会即时清除；改为原地刷新成员错误，不重绘整段表单、不丢焦点。
- 跳过链接原本会改变 hash 为 `#main`，导致步骤 URL 丢失；改为拦截点击、聚焦 `main`，步骤 URL 保持不变。
- 390 宽主标题“一起去认识雾岭。”曾多折出一行单字；已缩小移动端标题字号，当前两行完整显示。
- 期望进度表中 14/16 = 90.5 曾写成 90；模型测试核对为 `Math.round(90.5) = 91` 并已修正。

这些改动后有影响的检查全部重跑；A2/A3 的全局项跨三引擎仍为 127/127。

## 未验证 / 限定

- 真实 macOS Safari、iOS Safari、真实手机、真实屏幕阅读器（NVDA / VoiceOver）、键盘 Tab 的系统设置、打印/PDF 输出未验证。WebKit 为 Playwright 构建，不等同于 Safari 实机。
- WebKit 的默认 Tab 顺序不聚焦链接（Safari 的用户设置）；本 QA 对 WebKit 用 `focus()` 验证跳过链接的视觉与激活，Chromium/Firefox 用 Tab 验证。此差异已写入 NOTICE、README 与 rubric 的参考自检记录。
- 不接后端：未验证真实提交、邮件、支付、并发、权限、服务端校验、数据留存、CSRF 或隐私合规；页面明确标注本地演示。
- 草稿只写本机 `localStorage`（包含用户输入的健康说明）；下载回执不包含邮箱、健康说明和完整手机号。这属于设计边界，不是服务端安全承诺。
- 没有测试真实用户操作（可用性、文案偏好、真实营期业务规则）；所有业务规则与人物均为虚构。
- 没有验证超大数据量、超长队伍名单（界面固定 2–5 人 / 最多 4 位其他成员）或国际化多语言切换。

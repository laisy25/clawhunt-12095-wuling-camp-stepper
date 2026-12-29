# 第三方组件与工具许可

## 运行时

参考实现没有运行时第三方依赖，也没有随包分发任何第三方代码、图片、图标、字体、模板或数据。浏览器页面只加载本目录的 `index.html`、`styles.css`、`src/*.js` 与 `data/content.json`，不发出外部请求。Node 脚本只用 Node 标准库。

## 仅用于验证（不随包分发）

| 工具 | 版本 | 许可 | 用途 |
| --- | --- | --- | --- |
| Playwright for Python | 1.62.0 | Apache-2.0 | 可选浏览器验收驱动；由验证者用 `pip install -r qa/requirements.txt` 安装 |
| Google Chrome / Chromium | 系统安装版本 | 各自许可证 | Chromium 验收使用系统 Chrome；不随包分发 |
| Firefox（Playwright build） | Playwright 1.62.0 对应构建 | MPL-2.0 | Firefox 验收；不随包分发 |
| WebKit（Playwright build） | Playwright 1.62.0 对应构建 | LGPL-2.1 / BSD-3-Clause 等 | WebKit 验收；不随包分发 |
| Node.js | ≥ 20（验证时 24.14.0） | MIT-style | 运行单元测试与本地静态服务器；不随包分发 |

验收脚本不把这些工具的代码复制进本包；验证者应按其各自许可证安装与使用。Playwright 的许可证文本见其官方仓库（https://github.com/microsoft/playwright/blob/main/LICENSE）。

## 字体

页面不加载 web font，不随包分发字体文件；标题与正文使用运行环境已有的 `Iowan Old Style`、`Palatino Linotype`、`Georgia`、`Songti SC`、`STSong`、`SimSun` 与系统 UI 字体。字体本身的许可证由操作系统/浏览器提供者负责。

## 许可提醒

若二次分发本包，请保留 `LICENSE`、`NOTICE.md`、`provenance/` 与 `provenance/SHA256SUMS.txt`。如果替换/新增第三方素材，请同时补充其名称、版本、来源、许可证与是否允许训练/改写。

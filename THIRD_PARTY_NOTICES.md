# Third-Party Notices

MindVault（拾思库）1.0.5 公测版使用了以下开源组件。各组件版权归其作者所有，并按各自许可证授权使用。

## 随应用分发的运行时组件

| 组件 | 版本 | 用途 | 许可证 |
|---|---|---|---|
| Electron | 28.3.3 | 桌面应用运行时（内含 Chromium、Node.js） | MIT |
| Vue | 3.5.x | 前端框架 | MIT |
| Pinia | 2.3.1 | 状态管理 | MIT |
| Quill | 1.3.7 | 富文本编辑器 | BSD-3-Clause |
| parchment | 1.1.4 | Quill 文档模型（传递依赖） | BSD-3-Clause |
| tesseract.js | 5.1.1 | OCR 识别库 | Apache-2.0 |
| tesseract.js-core | 5.1.1 | OCR WASM 引擎（传递依赖） | Apache-2.0 |
| better-sqlite3 | 9.6.0 | SQLite 数据库绑定（SQLite 本身为公有领域） | MIT |
| node-html-parser | 6.1.13 | HTML 解析 | MIT |
| uuid | 9.0.1 | ID 生成 | MIT |

### OCR 语言模型

公测版未内置 OCR 语言模型。首次使用 OCR 时，tesseract.js 会从 CDN 下载 `@tesseract.js-data/chi_sim`（版本 4.0.0_best_int）到本机缓存：

- npm 包元数据声明许可证：MIT
- 模型文件上游来源：`tesseract-ocr/tessdata_best`，其数据采用 **Apache-2.0** 许可证

如重新分发或内置该语言模型，请附带 Apache-2.0 许可证副本并保留相关声明。

## 直接依赖的传递依赖

项目通过 npm 依赖自动引入的传递依赖（详见 `package-lock.json`）许可证为 MIT、ISC、BSD-2-Clause、BSD-3-Clause、Apache-2.0 或上述许可证的组合，不包含 GPL / LGPL / AGPL / MPL / SSPL 等 copyleft 许可证。

## 构建与开发工具（不随应用功能分发）

| 组件 | 许可证 |
|---|---|
| Vite、@vitejs/plugin-vue | MIT |
| Tailwind CSS、PostCSS、Autoprefixer | MIT |
| TypeScript | Apache-2.0 |
| electron-builder、electron-rebuild | MIT |
| concurrently、cross-env、wait-on | MIT |

## Electron 附带声明

Electron 及其内置 Chromium 的完整第三方许可声明随安装包分发，位于安装目录的：

- `LICENSE.electron.txt`
- `LICENSES.chromium.html`

在重新打包或分发应用时请保留以上文件。完整许可证文本亦可参考各 npm 包目录下的 `LICENSE` 文件。

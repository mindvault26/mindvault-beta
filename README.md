# MindVault（拾思库）1.0.5 公测版

> Windows 端轻量化、本地离线的个人灵感素材管理工具。无需账号、无云端同步、无订阅。

这是 MindVault（拾思库）1.0.5 **公测版**的源码仓库。界面标题与侧栏带有“公测版”徽标，数据目录与正式版隔离。

> 说明：1.0 版本的原始源码未单独保存，本仓库是在 1.0.5 安装包（`app.asar`）基础上逆向重建、整理并做了安全加固的等价源码工程，功能行为对齐 1.0.5。

## 功能

- **文字笔记**：富文本编辑（Quill），支持标题、分段、简单格式
- **图片素材**：本地上传、拖拽、截图粘贴，单条素材可包含多张图片
- **音频素材**：mp3 / wav / m4a 等音频导入与内置播放器
- **网页收藏**：抓取网页标题、描述、封面与正文，正文支持分段折叠
- **OCR 识别**：基于 tesseract.js 的本地中文 OCR（语言模型说明见下）
- **自动标签**：本地词典规则生成标签，可手动增删改
- **素材管理**：多级文件夹、拖拽移动、搜索、收藏、回收站、批量导出
- **基础设置**：明暗主题、存储路径切换与迁移、缓存清理
- **全程本地**：素材与数据库保存在本机

## 技术栈

- Electron 28 + Vue 3 + Pinia + TypeScript + Vite
- Tailwind CSS
- Quill 富文本编辑器
- better-sqlite3（SQLite）
- tesseract.js（OCR）
- node-html-parser（网页正文解析）

## 环境要求

- Windows 10 / 11（x64）
- Node.js 20 及以上
- npm
- 首次安装依赖会执行 `electron-rebuild`（为 Electron 重新编译 better-sqlite3），需要本机具备可用的 C++ 构建环境或预编译包

## 快速开始

```bash
# 安装依赖
npm install

# 启动开发模式（Vite + Electron 窗口）
npm run dev
```

国内网络安装依赖较慢时，可先设置 Electron 镜像：

```powershell
$env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
npm install
```

## 构建与打包

```bash
# 类型编译 + 渲染进程构建
npm run build

# 直接运行已构建产物
npm start

# 使用 electron-builder 打包 Windows 安装包（先退出已运行的实例）
npm run electron:build
```

## 数据存储位置

- 公测版默认数据目录：`%APPDATA%\Roaming\mindvault-public-beta`
  - `mindvault.db`：SQLite 数据库
  - `files/`：图片、音频等素材文件
  - `exports/`：默认导出目录
- 与正式版默认目录 `%APPDATA%\Roaming\mindvault` **相互独立**，互不影响
- 可在“设置”中修改存储路径并执行数据迁移
- 可通过环境变量 `MINDVAULT_USER_DATA_DIR` 指定独立数据目录（用于测试或多实例）

## OCR 说明

公测版**未内置** OCR 语言模型（`chi_sim`）。首次使用 OCR 时，tesseract.js 会从 CDN（`cdn.jsdelivr.net` 上的 `@tesseract.js-data/chi_sim` 包）下载中文模型（约 20 MB）并缓存到本地；**首次识别需要联网**，缓存完成后可离线使用。断网环境下首次 OCR 会失败。

在“设置”中清除 OCR 缓存后，下次使用需要重新联网下载。

## 已知限制

- 仅支持 Windows 桌面端
- 本工程基于 **Electron 28.3.3**，该大版本已停止官方安全维护（EOL）。本项目仅作为 1.0 公测版归档与体验使用，请勿用于处理不受信任的文件或打开不可信链接
- 网页收藏需要联网，仅支持 `http/https` 公网地址；`localhost`、内网 IP 与内网域名会被拒绝
- OCR 首次使用需联网下载语言模型（见上）
- 公测版本可能存在功能缺陷，数据格式后续版本可能调整，重要素材请自行备份
- 暂无自动测试与端到端测试

## 安全设计

- Electron 渲染进程：`contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`
- 页面启用 CSP，限制脚本、对象、frame 等来源
- 渲染进程不直接执行任意 SQL，主进程按业务提供固定 SQL 的专用 IPC 接口
- 文件读取、删除、导出、OCR 均限制在存储目录 `files/` 内，并对上传类型与大小做校验
- 编辑器富文本写入前经过 HTML 白名单清洗
- 拦截窗口导航与新开窗口，外部链接仅允许通过系统浏览器打开 `http/https`
- 网页抓取限制为公网 `http/https` 地址，限制响应体积与重定向次数

## 项目结构

```text
electron/          Electron 主进程
  main.ts          窗口、协议、IPC 注册
  preload.ts       contextBridge 暴露 electronAPI
  database/        数据库初始化与迁移
  dataApi/         按业务封装的固定 SQL IPC 接口
  fileManager/     素材文件存储与路径校验
  ocr/             tesseract.js OCR
  webScraper/      网页抓取
  export/          素材导出
  settings/        设置与存储路径迁移
src/               渲染进程（Vue 3）
  components/      页面组件
  stores/          Pinia 状态管理
  utils/           清洗、搜索、标签、OCR 等工具
  types/           类型定义
```

## 许可证

本项目基于 [MIT License](./LICENSE) 开源。

安装包在安装界面展示 MIT 许可协议；安装目录的 `resources/` 下随包附带 `LICENSE` 与 `THIRD_PARTY_NOTICES.md`。

第三方开源组件的许可信息见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。

## 致谢

感谢 Electron、Vue、Pinia、Quill、tesseract.js、better-sqlite3、Vite、Tailwind CSS 等开源项目。

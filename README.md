# Readable Captions（可读字幕）

> 帮助你在 Bilibili 长信息视频中**快速获取结论、读懂过程**，需要画面或核对细节时回到对应片段。

一个免费的 Chrome 浏览器扩展，在 Bilibili 视频页面显示可阅读、跳转和导出的字幕，并可选用你自备 API Key 的 AI 生成结构化内容。

## 截图

<!-- TODO: 添加截图 -->

## 安装

1. 克隆仓库并安装依赖：
   ```bash
   git clone https://github.com/lzmeng02/readable-captions.git
   cd readable-captions
   npm ci
   ```

2. 构建扩展：
   ```bash
   npm run build
   ```

3. 打开 Chrome，进入 `chrome://extensions/`，开启「开发者模式」，点击「加载已解压的扩展程序」，选择 `dist/` 目录。

4. 原文阅读和导出无需 API Key。新安装默认关闭 AI；如需生成总结、阅读稿或 Markdown Note，在选项页阅读数据发送说明后，配置官方 OpenAI 或 DeepSeek API Key、开启 AI 并保存。两个 endpoint 固定，不支持自定义 base URL。

## 免费使用与隐私

扩展本身免费；AI 调用使用你自己的服务商账户，可能产生 OpenAI 或 DeepSeek API 费用，扩展不提供免费 AI 额度。升级会保留已经明确保存的 AI 开关选择。

设置与各服务商的 Key 保存在当前 Chrome 的本地扩展存储中，开发者没有数据接收后台或分析埋点。AI 开启后，进入生成视图或导出 Markdown Note 会按需把完整字幕及时间戳、视频标题、完整 URL、字幕来源、可用的 `aid`/`cid` 和相关补充要求直接发给所选服务商；按关注点总结还会发送本次提交的关注点。将 AI 视图设为默认后，打开视频也可能触发生成。关闭 AI 并保存可停止后续生成请求。

详情见[隐私政策](static/privacy.html)。Chrome Web Store 的文案、权限解释和提交准备见[发布说明](docs/store-listing.md)；当前安装步骤为本地加载方式，不表示已经在商店上架。反馈请使用[项目 Issues](https://github.com/lzmeng02/readable-captions/issues)，不要贴 API Key、Cookie 或个人信息。

## 功能

| Tab | 用途 |
|-----|------|
| **总结 (Summary)** | 默认总结整个视频；也可按你提供的关键词或问题整理相关结论、依据和时间戳 |
| **阅读稿 (Reading)** | 去掉口水话，连贯保留论证、步骤、重要例子和条件，按章节时间戳回看 |
| **原文 (Original)** | 带时间戳的原文字幕，可点击跳转、复制、下载和查证 |

总结适合快速获取结论，阅读稿适合理解过程，原文用于核对。阅读稿只依据字幕；依赖画面、图表或演示而信息不足时，会说明缺失并引导回看，不保证文字完整替代观看。

- **Markdown Note 导出** — 将 AI 整理的内容导出为 Markdown，适合保存到 Obsidian、Notion 或项目文档
- **可选关注点** — 在“你想重点了解什么？”中填写关键词或自然语言，例如“只关注部署成本和踩坑”，点击按钮提交；留空生成普通总结。编辑不会发请求，重新提交会替换当前总结
- **TL;DR 在前** — 先用 1-3 句话给出核心结论，再按内容自然组织要点和依据，保留必要例子、限制条件与回看时间戳
- **实时 AI 流式生成** — SSE 增量内容按 animation frame 合并渲染，不必等待完整响应

关注点最多 2000 字符，只在当前面板会话中保留；切换视频或成功切换字幕语言后清空。长期的语言、详略等总结偏好可在设置页保存。关注点用于指导阅读完整字幕；字幕没有涉及的问题会明确说明，不从字幕之外补答案。

## 技术栈

| 层 | 技术 |
|----|------|
| 框架 | Chrome Extension Manifest V3 |
| UI | [Lit](https://lit.dev/) + Shadow DOM 隔离 |
| 构建 | TypeScript + Vite（3 入口） |
| AI | OpenAI / DeepSeek 官方 API，strict SSE streaming |
| 渲染 | marked + DOMPurify |

## 架构概览

```
┌─ Content Script (IIFE) ──────────────────────────┐
│  Shadow DOM Panel                                 │
│  ├─ 总结 / 阅读稿 / 原文 三 Tab                    │
│  ├─ Lit 渲染 + marked 排版                         │
│  └─ settings watcher 实时响应配置变化               │
├───────────────────────────────────────────────────┤
│  Route Watcher (800ms poll, Bilibili SPA 适配)     │
│  Bilibili Platform Adapter (字幕获取)              │
├───────────────────────────────────────────────────┤
│  chrome.runtime.connect()                         │
│  → "readable-captions-generation-stream" port     │
└───────────────────────────────────────────────────┘
                        ↓
┌─ Background Service Worker (ES Module) ───────────┐
│  Strict SSE + delta proxy → OpenAI / DeepSeek API │
│  API keys from chrome.storage.local               │
└───────────────────────────────────────────────────┘
```

详见 [`docs/architecture.md`](docs/architecture.md)。

## 开发

```bash
npm test        # 完整 Vitest 测试套件
npm run build   # tsc 类型检查 → 3 个 Vite 构建 → 复制 manifest 和静态资源
npm run dev     # 先完整构建，再监视 content；重建时保留其他产物
npm run package # 完整构建 → 发布 ZIP 与 SHA-256 校验文件（packages/）
```

构建产物位于 `dist/` 目录：

| 文件 | 来源 |
|------|------|
| `dist/content.js` (IIFE) | `src/content.ts` |
| `dist/background.js` (ES) | `src/background.ts` |
| `dist/options.html` + `options.js` | `options.html` + `src/options/` |
| `dist/manifest.json` | `manifest.json` |
| `dist/privacy.html` | `static/privacy.html`（可离线阅读的隐私政策） |
| `dist/icons/` | `static/icons/`（四种尺寸的 PNG 扩展图标） |
| `dist/THIRD_PARTY_NOTICES.txt` | 浏览器运行时库的许可证与版权声明 |

测试、调试位置和 Chrome smoke matrix 见 [`docs/development.md`](docs/development.md)；运行时协议见 [`docs/architecture.md`](docs/architecture.md)。

### 目录结构

```
src/
├── content.ts / background.ts      # 扩展入口
├── content/                        # 编排层：路由监听、DOM 挂载、渲染调度
├── panel/                          # Lit UI 面板（Shadow DOM）、挂载逻辑、导出工具
├── options/                        # Lit 选项页
├── settings/                       # chrome.storage.local 封装
├── platforms/                      # 平台适配器（目前仅 bilibili）
├── generation/                     # LLM 流式生成（协议、API、provider）
└── transcript/                     # TranscriptLine 模型
```

## 设计原则

- **能不看就不看，必须看就只看重点** — 产品核心目标
- **一键默认，自适应输出** — 不暴露模式选择器、模板选择器或 AI 内部分类
- **面板轻量** — 3 个 Tab，不多不少
- **不引入外部 UI 库** — CSS 模仿 Bilibili 原生设计

详见 [`docs/product-direction.md`](docs/product-direction.md)。

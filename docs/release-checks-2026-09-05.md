# 0.1.0 发布候选检查记录

基线：`cf6457c`（远程 `fix/chrome-frontend-runtime`），工作分支：`codex/release-readiness`。本文件记录 2026-09-05 的实际执行结果；代码和发布候选 ZIP 已准备，尚未在 Chrome Web Store 提交或发布。

后续变更：2026-09-06 已加入默认总结与关注点交互，并重新生成同名候选包。下方大小与 SHA-256 仅对应本日历史构建；当前包与验证结果见 [`release-checks-2026-09-06.md`](release-checks-2026-09-06.md)。

## 本地与远程

拉取远程引用后确认：原本地 `fix/code-review-bugs` 停在 `0905849`，比同名远程分支多 1 个提交；远程最新开发分支 `fix/chrome-frontend-runtime` 的 `cf6457c` 比原本地多 39 个提交，包含原本地提交。本次直接以该最新版建立收尾分支，保留旧分支和已有 worktree。

## 修复与变更

- 设置连接失败时继续禁用依赖设置的操作，但保留已完成的总览、精读、Note 和最后有效配置标识；同配置恢复不重复生成。进行中的任务取消并丢弃 partial，需要用户主动重试。配置变化、明确关闭 AI、reset/dispose 仍清理结果。
- Markdown 保持 marked → DOMPurify → unsafeHTML，使用文本、列表、表格、代码和链接允许列表；不自动加载模型输出的外部图片、媒体、SVG、iframe 或样式资源。字幕来源使用中性标签。
- 新安装默认关闭 AI，保留已有明确开关迁移。Options 披露接收方、外发字段、自动请求条件、Key 用途与 API 费用，并链接离线隐私政策。
- 增加图标、宣传图、商店文案、第三方许可证与权限/数据申报说明；移除冗余字幕 host。新增允许清单打包命令与 SHA-256 校验。
- marked 18.0.0 → 18.0.11、DOMPurify 3.3.3 → 3.4.14；按现有兼容范围修复构建/测试依赖审计问题，包括 Vite 7.3.6；新增开发依赖 fflate 0.8.3 用于打包。

## 自动化与构建

| 检查 | 结果 |
|---|---|
| Panel focused suite | 4 files / 65 tests passed |
| 安全渲染、Options、迁移 focused suite | 6 files / 62 tests passed |
| 构建与发布包 focused suite | 2 files / 6 tests passed |
| 最终 npm test | 31 files / 263 tests passed |
| 独立 strict TypeScript 检查 | 通过 |
| npm run build / npm run package | 通过 |
| npm audit（官方 registry，含 devDependencies） | 0 vulnerabilities |
| git diff --check | 通过 |
| ZIP 内容 | manifest、三个 JS、Options HTML、privacy.html、第三方许可证、四个图标，共 11 文件；无源码、tests/data 或 node_modules |

候选包：`packages/readable-captions-0.1.0.zip`，86,533 bytes。

SHA-256：`bdd41f9e8e7c7729282c5407da94d599fc2da98b73515f35a0fdee765084e133`。

用户的 `tests/data/` 两份样本未修改或打包。未访问真实 API Key，未执行真实 AI 请求，没有模型费用。修复尚未提交到 Git 或推送远程。

## 浏览器页面验收

使用本机 Chrome `152.0.7977.66` 的独立无头测试会话，加载真实构建的 Options 和真实 Panel 源码，storage/runtime port 使用模拟实现。页面使用测试路由 `http://127.0.0.1:45231`，外部请求全部拦截。该测试不加载扩展、不访问扩展管理页或商店后台，不代表真实 Bilibili、worker 或 provider 验收。

已确认新安装 AI 关闭、点击启用并保存成功、披露及离线隐私页可见、原文/总览/折叠菜单可渲染与命中。同配置断连恢复后生成调用数仍为 1；外链图片被移除。测试无 page error、无外部请求。

预览在 `build/release-preview/`：`options.png`、`options-ai.png`、`privacy.png`、`original.png`、`overview.png`、`collapsed-menu.png`。字幕/AI 文本为明确标注的合成样例，不是来自真实视频的商店截图。

## 真实扩展 smoke matrix

以下逐行记录未完成的真实环境验收。Browser Use 明确拒绝 `chrome://extensions/`；访问商店开发者后台返回 `Not allowed`，本次没有绕过工具限制。

| Area | 本次真实扩展状态与原因 |
|---|---|
| Subtitle URLs | 未验证；未在加载新包的 Chrome 中测试 BV/av/query/watchlater |
| Multipart | 未验证；未读取真实 p=1/p=2 字幕 |
| Errors | 未验证；未在真实扩展注入离线/API 业务错误 |
| SPA | 未验证；未执行真实 Bilibili 视频/非视频导航 |
| Host recovery | 未验证；未在真实 Bilibili DOM 删除并恢复 host |
| Languages | 未验证；未执行真实多语言切换及失败回滚 |
| Provider profiles | 未验证；DOM 回归不证明真实扩展存储 |
| Credential DOM | 未验证；未使用真实 Chrome autofill/password manager |
| Options persistence | 未验证真实存储；模拟 storage 的控件保存已执行 |
| Options lifecycle | 未验证真实多 Options 页；自动化故障/并发回归通过 |
| Panel settings | 未验证真实 background；模拟 readiness 和恢复通过 |
| MV3 reconnect | 未验证真实 worker 空闲退出；模拟断连重连通过 |
| Reconnect cache | 未验证真实 worker/provider；模拟同配置恢复不重复生成已确认 |
| Privacy/defaults | 未验证真实安装/升级；迁移测试和 Chrome 页面检查通过 |
| Markdown resources | 未验证真实 Bilibili CSP；Chrome 页面测试无自动外部资源请求 |
| Release assets | 未验证真实扩展安装；ZIP/图标/离线政策和入口已检查 |
| Generation disabled | 未验证真实 provider 请求；自动化覆盖关闭后无外部调用 |
| Providers | 未验证；没有使用获授权的真实 OpenAI/DeepSeek 凭据 |
| Streaming | 未验证真实 provider SSE；协议自动化通过 |
| Options | 未验证真实扩展设置页；独立 Chrome 页面启用/保存已执行 |
| More menu | 未验证真实 Bilibili 多面板；DOM 交互回归通过 |
| Collapsed More | 未验证 Bilibili 祖先裁剪；独立 Chrome 布局 hit-test 通过 |
| Export activation | 未验证真实剪贴板权限/下载用户激活 |
| Dev | 未启动真实 watcher 修改循环；构建顺序与保留 sibling 的集成测试通过 |
| Titles | 未验证真实视频导出；自动化标题/导出回归通过 |
| Security | 未检查真实扩展消息、worker console 或页面；安全边界测试通过 |

## 正式提交前剩余事项

1. 在实际 Chrome 加载候选包，补完真实验收，尤其字幕、两家 provider 认证和 MV3 空闲恢复。
2. 拍摄真实扩展商店截图。
3. 将 `static/privacy.html` 公开托管，验证可匿名访问并填写政策 URL；当前未启用 GitHub Pages。
4. 确认开发者账号、注册费用与后台可用，使用 `docs/store-listing.md` 填写申报并提交审核。

图标、宣传图、隐私正文、申报文案和候选 ZIP 已具备；未完成的真实验收和后台提交没有被标记为通过。

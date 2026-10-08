# 设置连接短暂断开修复验证（2026-09-23）

## 范围与结论

修复 ready 后 public-settings port 短暂断开就立即替换正文为设置错误的问题。Panel 在断开时立即关闭设置相关操作，但保留已完成正文、滚动容器、关注点输入/选择范围及 Note；1500 ms 内收到有效设置即恢复，超时或明确读取失败才显示错误。没有增加后台保活，也没有修改设置存储或生成传输协议。

代码路径与用户描述吻合，尚未在用户的真实页面确认触发原因。Chrome 的正常 MV3 空闲休眠可以触发这个路径，参见 [Chrome service worker lifecycle](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle)。

## 自动化验证

- Focused：public-client、mount-settings-readiness、mount-summary-focus，47 项通过。
- 完整 `npm test`：34 个文件，332 项通过（包含调整为实际滚动容器的断言）。
- `npm exec tsc -- --noEmit --pretty false`：通过。
- `npm run build`：通过；生成 content、background、options 和 manifest。
- 五个 build artifact 存在，manifest 的 content/background/options_ui 入口及 Options script wiring 检查通过。
- `git diff --check`：通过。
- 回归覆盖短暂恢复、超时、重试不延长等待、旧/无效消息、明确读取失败、销毁清理、正文节点/滚动/输入焦点保留、所有生成和导出操作的禁用、进行中任务取消，以及恢复时配置变化/关闭生成的缓存失效。

## Chrome smoke matrix

真实浏览器验证未完成。浏览器工具发现 Chrome 中有扩展管理页和 Bilibili 搜索页，没有已打开的视频页；浏览器接口不能读取扩展管理页。随后原生 Computer Use 因无法可靠确认当前浏览器 URL 被安全检查停止，因此停止进一步 UI 操作。没有重载扩展、修改设置、读取凭据或发起 provider 请求。

以下逐行对应 `development.md` 的 smoke matrix；所有行均未在本次执行真实 Chrome 验证。“范围外”表示本次补丁没有修改该功能，也不代表它已通过真实浏览器验收。

| Area | 结果 / 原因 |
|---|---|
| Subtitle URLs | 未验证；范围外，且浏览器检查受阻 |
| Multipart | 未验证；范围外，且浏览器检查受阻 |
| Errors | 未验证；范围外，且浏览器检查受阻 |
| SPA | 未验证；浏览器检查受阻，未切换真实视频路由 |
| Host recovery | 未验证；浏览器检查受阻，未移除真实 host |
| Languages | 未验证；范围外，且浏览器检查受阻 |
| Provider profiles | 未验证；范围外，未修改凭据/配置 |
| Credential DOM | 未验证；范围外，未读取凭据控件 |
| Options persistence | 未验证；范围外，未修改配置 |
| Options lifecycle | 未验证；范围外，未修改 Options/storage |
| Panel settings | 未验证；浏览器检查受阻，初始失败的自动化回归通过 |
| MV3 reconnect | 未验证；浏览器检查受阻，未观察真实后台休眠和恢复 |
| Reconnect cache | 未验证；浏览器检查受阻，DOM/焦点/滚动状态由 jsdom 回归验证 |
| Privacy/defaults | 未验证；范围外，未模拟安装/迁移 |
| Markdown resources | 未验证；范围外，未触发真实生成 |
| Release assets | 未验证；范围外，本次仅构建未打包发布 |
| Generation disabled | 未验证；浏览器检查受阻，自动化禁用/恢复回归通过 |
| Providers | 未验证；没有发起 OpenAI 或 DeepSeek 请求 |
| Streaming | 未验证；没有发起真实生成，取消/迟到回调的自动化回归通过 |
| Summary defaults | 未验证；范围外，未比较真实生成内容 |
| Reading content | 未验证；范围外，未比较真实生成内容 |
| Summary focus | 未验证；浏览器检查受阻，输入保留和提交禁用由自动化回归验证 |
| Focus lifecycle | 未验证；浏览器检查受阻，重连时焦点/草稿保留由自动化回归验证 |
| Focus limits/privacy | 未验证；范围外，未触发真实生成 |
| Options | 未验证；范围外，未修改 Options |
| More menu | 未验证；浏览器检查受阻，未检查真实 hit-testing |
| Collapsed More | 未验证；浏览器检查受阻，未检查真实几何布局 |
| Export activation | 未验证；浏览器检查受阻，未触发真实 clipboard/download |
| Dev | 未验证；未启动常驻 watcher，构建集成测试通过 |

使用本地构建时，需在 Chrome 扩展管理页重新加载扩展，再刷新 Bilibili 视频页；现有 content script 不会自动被新 bundle 替换。

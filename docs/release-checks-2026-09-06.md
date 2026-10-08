# 总结、关注点与界面改版：2026-09-06 检查记录

本页是历史快照；最新阅读稿改动、测试结果和候选包校验见 [2026-09-07 检查记录](release-checks-2026-09-07.md)。

基线仍为远程开发分支的 `cf6457c`，当前工作分支 `codex/release-readiness`。本轮在此前发布修复上继续实现用户确认的“默认总结 + 可选关注点”，没有重建项目。所有修改尚未提交或推送，Chrome Web Store 尚未提交或上架。

## 界面改版与最终验证（最新）

面板与 Options 共用白底、浅灰分区和 Bilibili 蓝色主题，统一圆角、标题、控件与键盘焦点样式。总结完成后收起关注点编辑框，保留当前范围、修改和重新生成操作；正在编辑或尚未提交的草稿不会被自动收起。移除了总结正文上重复的标题。生成 Markdown 的时间戳成为经净化后插入的原生按钮，只有点击这些按钮才跳转，正文可正常选择。原文保留字幕行跳转。

Options 保留四个分类，改用原生导航按钮；AI 页面分为服务商与凭据、长期阅读偏好。窄窗口使用横向分类与单列表单。数据接收方、API 费用和自动请求说明保持直接可见，详细隐私内容可展开。修正页面默认外边距，并让 AI 开关位置说明不再误导已启用的用户。

| 最终检查 | 结果 |
|---|---|
| Panel / Options focused | 10 files / 126 tests passed；焦点修复后另跑 13 项，Options 文案调整后另跑 33 项，均通过 |
| npm test | 34 files / 313 tests passed |
| npm exec tsc -- --noEmit --pretty false | 通过 |
| npm run package（包含 npm run build） | 通过 |
| git diff --check | 通过 |
| ZIP 校验 | 11 文件逐项与 dist 相同，SHA-256 sidecar 相符 |

最新候选包：`packages/readable-captions-0.1.0.zip`，90,470 bytes。

SHA-256：`d5cbe27ff93cff48115a62c65f12322e427d340d1ab41ee191baa38a5368da70`。

同名 ZIP 已替换当日总结功能阶段的候选包。下文 301 项测试、旧大小和 hash 属于界面改版前的历史记录。

### 本地浏览器 UI 验收

使用 Codex 内置浏览器访问仅监听 `127.0.0.1` 的开发预览，Panel 使用当前源码，Options 使用本次构建；合成字幕、模拟生成结果和内存 storage/runtime 明确标注。CSP 的 `connect-src 'none'` 阻止外部连接，未使用真实密钥或调用服务商。预览脚本为 `build/ui-preview/server.mjs`，不进入发布包。

- 检查 420 px / 340 px 总结面板、关注点输入与完成收起、当前关注点摘要，以及原文视图。
- 输入关注点时请求数不变，提交后增加一次；点击正文不跳转，时间戳 Enter/Space 可触发一次跳转。
- 浏览器实际发现禁用提交按钮会丢失焦点，已修复并复验：提交前焦点移至“收起”，完成后移至“修改”；重新生成前移至“修改”，避免落回宿主页面。
- 检查桌面通用/AI 设置与约 390 px 的四个分类、长期偏好输入和键盘导航。鼠标启用 AI、选择默认总结、保存及长期偏好保存均显示成功；使用的是模拟存储，不证明真实扩展持久化。
- 原生 checkbox 的自动定位点击超时，检查后用可见开关正常点击成功；这是隐藏 input 的自动化定位限制，没有绕过禁用状态。

本地预览不等于真实 Bilibili/MV3 验收。下方逐行保留真实环境的未验证项；新增四项 UI smoke 同样未宣称真实扩展通过。

## 本轮实现

- 用户界面改为“总结 / Summary”；内部 task、默认视图、模型和补充要求字段继续使用 `overview`，保留已有设置。
- 默认总结按字幕自然组织结论、依据和必要例子/限制，保留有用时间戳，不强制三个标题或条数。未配置关注点时仍总结整段视频。
- 面板支持最多 2000 字符的关键词或自然语言关注点。编辑只改本地草稿；显式提交才发送，并继续附带完整字幕。新提交取消旧总结，迟到回调无效；相同关注点生成中不重复请求。
- 显示当前结果所用关注点和草稿尚未提交的提示。失败重试沿用上次提交值。精读/Note 不接收关注点；总结下载后缀改为 summary。
- 草稿与已提交值仅在当前面板会话保留；同配置断连恢复、切 tab 等保留，切视频、reset/dispose 和成功切字幕语言清空，字幕切换失败保留。
- 文本输入键盘事件不向页面冒泡，保留默认输入和 IME；焦点与光标在流式重渲染时保持。关注点以普通文本显示，模型 Markdown 仍走原有净化路径。
- 同步 Options 长期总结偏好、隐私政策、商店文案及产品/架构/开发文档。动态卡片和两阶段 planner 暂缓。

## 验证结果

| 检查 | 结果 |
|---|---|
| Generation / background focused | 11 files / 78 tests passed |
| Panel focused（首次） | 4 files / 65 tests passed |
| 输入隔离补充后 focused | 2 files / 18 tests passed |
| Options focused | 3 files / 32 tests passed |
| 最终 npm test | 33 files / 301 tests passed |
| npm exec tsc -- --noEmit --pretty false | 通过 |
| npm run package（含完整 npm run build） | 通过 |
| git diff --check | 通过 |
| ZIP 内容及校验 | 11 文件，逐项与 dist 相同，SHA-256 校验相符 |

依赖本轮未更改；此前 2026-09-05 官方 registry 全依赖审计为 0 vulnerabilities，本轮没有冒充执行新审计。用户的 `tests/data/` 未读取、修改或打包，没有使用真实 API Key 或发起收费模型请求。

界面改版前候选包：`packages/readable-captions-0.1.0.zip`，87,524 bytes。

SHA-256：`51e1247ad92ce854da9562aa550c6ab6ad296ab7977b5bae7715ddc6ddd5f8dd`。

同名 ZIP 已替换 9 月 5 日候选包；旧报告中的大小与 hash 是历史快照。

## 独立 Chrome 页面验收

Chrome `152.0.7977.66`，隔离无头会话，使用真实 Panel/生成客户端源码及模拟 runtime ports，全部外部请求被拦截。共 13 项交互检查通过，无 page error、无外部请求。验证了普通总结、显式提交、全文/focus 传输、重复请求阻止、取消/迟到结果、流式输入光标、键盘事件隔离、同配置重连、空白恢复普通总结、换视频清空和 340 px 英文面板无横向溢出。

另外在本轮构建上重跑了 Options/隐私页和折叠菜单页面脚本：新安装 AI 关闭、启用保存、长期总结偏好与外发披露、离线隐私页、面板渲染/外链资源过滤、同配置重连、折叠菜单 hit-test 均通过。storage/runtime 为模拟实现，同样无 page error 或外部请求；脚本及截图在 `build/summary-preview/verify-options.mjs` 和 `build/summary-preview/options-check/`。

首次浏览器脚本因语言菜单定位写成 English 而超时；修正为页面实际“语言：中文”后全部通过，这是测试选择器问题。

预览使用明确标注的合成字幕和模拟 AI 文本，不代表真实模型输出质量，也不是商店的真实 B站截图：

- [默认总结](../build/summary-preview/summary-default.png)
- [按关注点总结](../build/summary-preview/summary-focused.png)
- [窄面板英文布局](../build/summary-preview/summary-narrow-en.png)
- 测试脚本和结果：`build/summary-preview/verify.mjs`、`results.json`（本地生成目录，不进入仓库或发布包）。

## 真实扩展 smoke matrix

当前工具此前已拒绝访问扩展管理页和商店后台，本轮没有绕过或再次尝试这些入口。独立页面测试没有加载真实扩展，不验证真实 Bilibili、MV3 worker、服务商认证或总结准确性。逐行未验证状态如下：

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
| Summary defaults | 未验证真实视频或模型输出质量；自然总结 payload 回归及独立 Chrome 默认生成流程通过 |
| Summary focus | 未验证真实 Bilibili 快捷键、系统中文输入法或 provider；独立 Chrome 确认输入不发请求、键盘不冒泡、光标保持、提交替换/取消与全文传输 |
| Focus lifecycle | 未验证真实页面导航和 worker；DOM 覆盖字幕成功/失败、reset/dispose、实例隔离与 retry，独立 Chrome 验证重连及新视频清空 |
| Focus limits/privacy | 未用真实 provider/存储验收；协议及 DOM 校验 2000 字符限制，双 provider payload 回归通过，Options/隐私披露已更新 |
| Summary compact UI | 未验证真实 Bilibili；本地浏览器验证编辑、收起、重新生成和键盘焦点恢复，DOM 回归覆盖草稿与生命周期 |
| Markdown timestamp UI | 未验证真实播放器快捷键；本地浏览器确认正文点击不跳转、时间按钮支持 Enter/Space，净化与跳转范围测试通过 |
| Panel visual layout | 未验证 Bilibili 祖先布局/裁剪；本地 420/340 px 面板已检查，Shadow DOM 与滚动契约回归通过 |
| Options responsive UI | 未验证真实扩展环境；桌面及 390 px 四分类、键盘导航与模拟保存已检查，真实存储、autofill 和系统中文输入法仍未验证 |

## 后续发布工作

实际 Chrome 加载候选包后，补完真实 Bilibili/双 provider/worker 验收，尤其用熟悉的视频比较普通总结与按关注点总结的事实准确性和有用程度；再制作真实截图、公开托管隐私政策并在开发者后台提交。发布材料和候选包已更新，这些尚未执行的步骤没有标记为完成。

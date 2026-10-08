# 阅读稿：2026-09-07 检查记录

在 `codex/release-readiness` 上继续收尾，把用户可见的“精读 / Intensive”改为“阅读稿 / Reading”。基线仍为 `cf6457c`；此前总结、关注点和 UI 改动全部保留。本轮没有提交、推送或上架。

## 实现范围

- 阅读稿整理成连贯文章，保留主要展开顺序、论证、操作步骤、重要例子、具体信息和限制；删除口水话和重复表达，不压缩成只有结论的摘要。
- 按主题自然分节，章节起点或需要回看的位置使用字幕时间戳。字幕不足以说明画面、图表或演示时，要求标注信息缺失并提示回看，不补充外部知识或猜测画面。
- 界面改名并用“去掉口水话，保留过程与细节”替代重复标题；沿用现有白/灰/蓝主题与重新生成操作，没有新增输入或模式。
- Options 的默认视图、模型、长期偏好、披露和关于页同步改名；隐私政策、商店文案及 canonical docs 同步更新。
- 内部 `intensive` 任务、模型和补充要求字段不变，已有配置继续生效；总结关注点不会进入阅读稿。下载文件后缀改为 `_reading.md`，总结仍为 `_summary.md`，Note 仍为独立导出动作。

## 自动化与产物

| 检查 | 结果 |
|---|---|
| Generation payload focused | 1 file / 10 tests passed；覆盖两个 provider 的已有阅读稿模型/偏好路由、完整字幕与总结关注点隔离 |
| Panel / Options focused | 10 files / 128 tests passed；包含阅读稿、总结下载文件名 |
| npm test | 34 files / 317 tests passed |
| npm exec tsc -- --noEmit --pretty false | 通过 |
| npm run package（含完整 npm run build） | 通过 |
| git diff --check | 通过 |
| ZIP 检查 | 11 文件逐项与 dist 相同，SHA-256 sidecar 相符 |

当前候选包：`packages/readable-captions-0.1.0.zip`，90,944 bytes。

SHA-256：`ecfc71dc1c8631ce022ec84e535db39d60245b9eb5cc4496adb602f12717a62e`。

同名 ZIP 已替换 9 月 6 日候选包。依赖本轮未更改，没有重新执行依赖审计。`tests/data/` 未读取、修改或打包；没有读取真实 API Key 或发起模型请求。

## 本地浏览器验收

通过 Codex 内置浏览器访问仅监听 `127.0.0.1` 的开发预览，Panel 使用当前源码，Options 使用本次构建。字幕、阅读稿与总结均为明确标注的合成示例，runtime/storage 为内存模拟，CSP `connect-src 'none'` 阻止外部连接。脚本位于 `build/ui-preview/server.mjs`，不进入发布包。

- 首次进入“阅读稿”显示新加载文案并只增加一个模拟请求；完成后展示连贯段落、章节时间戳和重新生成操作，无关注点输入框。
- 检查 340 px 中文和英文阅读稿布局，说明与操作按钮均可见；章节时间戳按 Enter 后跳转计数增加一次。
- 总结与阅读稿间往返后保留各自结果，模拟请求计数不增加。
- Options 默认视图可选择“阅读稿”，模拟保存显示成功；阅读稿模型、长期偏好和数据使用文案均使用新名称。

这些检查验证界面与请求契约，不能证明实际模型已生成忠实、完整且明显区别于总结的阅读稿。真实视频输出质量仍需单独比较。

## 真实扩展 smoke matrix

此前工具拒绝扩展管理页和商店后台；本轮没有绕过或再次尝试。没有加载真实 Chrome 扩展，也没有使用获授权的 provider 凭据。以下逐行保留全部未验证项：

| Area | 真实环境状态与原因 |
|---|---|
| Subtitle URLs | 未验证；未在加载新包的 Chrome 中测试 BV/av/query/watchlater |
| Multipart | 未验证；未读取真实 p=1/p=2 字幕 |
| Errors | 未验证；未在真实扩展注入离线/API 业务错误 |
| SPA | 未验证；未执行真实 Bilibili 视频/非视频导航 |
| Host recovery | 未验证；未在真实 Bilibili DOM 删除并恢复 host |
| Languages | 未验证；未执行真实字幕切换和失败回滚 |
| Provider profiles | 未验证真实存储；自动化覆盖 profile 隔离 |
| Credential DOM | 未验证；未实测真实浏览器 autofill/password manager |
| Options persistence | 未验证真实扩展持久化；本地模拟保存已执行 |
| Options lifecycle | 未验证真实多 Options 页；自动化故障/并发回归通过 |
| Panel settings | 未验证真实 background；模拟 readiness 回归通过 |
| MV3 reconnect | 未验证；未实测 worker 空闲退出和恢复 |
| Reconnect cache | 未验证真实 worker/provider；模拟回归通过 |
| Privacy/defaults | 未验证真实安装/升级；默认值与迁移回归通过 |
| Markdown resources | 未验证真实 Bilibili CSP；净化与外部资源过滤回归通过 |
| Release assets | 未验证真实扩展安装；ZIP 入口、图标和离线政策已打包检查 |
| Generation disabled | 未验证真实 provider 请求；关闭后无外部调用的自动化通过 |
| Providers | 未验证；没有使用真实 OpenAI/DeepSeek 凭据 |
| Streaming | 未验证真实 provider SSE；协议自动化通过 |
| Summary defaults | 未验证真实模型质量；默认总结 payload 回归通过 |
| Summary focus | 未验证真实播放器快捷键、系统输入法或 provider；自动化回归通过 |
| Focus lifecycle | 未验证真实页面导航和 worker；草稿、取消、重试与清理回归通过 |
| Focus limits/privacy | 未验证真实 provider/存储；边界与 payload 回归通过 |
| Options | 未验证真实扩展设置页；本地模拟默认阅读稿保存已执行 |
| More menu | 未验证真实 Bilibili 多面板；DOM 回归通过 |
| Collapsed More | 未验证 Bilibili 祖先裁剪和真实 hit-testing |
| Export activation | 未验证真实剪贴板权限及下载激活；阅读稿文件名自动化通过 |
| Dev | 未启动真实 watcher 修改循环；构建顺序和产物保留集成测试通过 |
| Titles | 未验证真实视频导出；标题和文件名回归通过 |
| Security | 未检查真实扩展消息/worker；安全边界回归通过 |
| Summary compact UI | 未验证真实 Bilibili；草稿与焦点 DOM 回归通过 |
| Markdown timestamp UI | 未验证真实播放器；本地阅读稿章节按钮 Enter 跳转通过 |
| Panel visual layout | 未验证 Bilibili 祖先布局；340 px 中文/英文阅读稿预览通过 |
| Options responsive UI | 未验证真实扩展窗口；本地新文案与模拟保存已执行，响应式回归通过 |
| Reading content | 未验证真实课程/教程/访谈和图表演示；未比较阅读稿与总结的信息保留、忠实性和画面缺失提示，模拟文本不代表模型效果 |

## 发布前剩余工作

在真实扩展中完成 Bilibili、MV3 与两家服务商验收；用熟悉的视频比较总结和阅读稿，检查阅读稿是否保留过程、重要细节和限制。随后制作真实商店截图、公开托管一致的隐私政策并提交商店审核。当前安装包是候选包，尚未上架。

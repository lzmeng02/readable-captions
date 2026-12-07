# 当前架构

本文只描述仓库当前实现。产品设想和尚未实现的能力见 [`product-direction.md`](product-direction.md)，本地开发与验收见 [`development.md`](development.md)。

## 系统边界

Readable Captions 是 Chrome Manifest V3 扩展，目前只适配 Bilibili。它在视频页中注入 Shadow DOM 面板，从 Bilibili 接口获取字幕，并可通过 background service worker 调用 OpenAI 或 DeepSeek 的固定 API endpoint 生成 Markdown 内容。

扩展有三个彼此隔离的运行上下文：

| Context | 源入口 | 构建产物 | 主要职责 |
|---|---|---|---|
| Content script | `src/content.ts` | `dist/content.js`，IIFE | 识别路由、获取字幕、挂载面板、发起生成任务 |
| Background service worker | `src/background.ts` | `dist/background.js`，ES module | 读取设置、携带 API key 请求 LLM、代理 SSE 流 |
| Options page | `options.html` → `src/options/index.ts` | `dist/options.html`、`dist/options.js` | 编辑并保存扩展设置 |

`manifest.json` 把 content script 注入所有 `https://www.bilibili.com/*` 页面；是否为支持的视频路由由 Bilibili adapter 再判断。

## 构建边界

`npm run build` 严格按下列顺序执行：

1. `tsc` 对 `src/` 做严格类型检查，不输出文件。
2. `vite.config.ts` 以 production mode 构建 content script，并清空 `dist/`。
3. `vite.background.config.ts` 以 `emptyOutDir: false` 追加 background bundle。
4. `vite.options.config.ts` 以 `emptyOutDir: false` 追加 options page。
5. `copy-manifest.mjs` 复制 `manifest.json`，并把 `static/` 内的离线隐私政策、第三方许可证与四种尺寸 PNG 图标复制到 `dist/`。

`npm run package` 先运行完整 build，再用 `fflate` 创建 `packages/readable-captions-<manifest version>.zip` 和 SHA-256 校验文件。ZIP 根目录直接包含 manifest；打包只允许 manifest 引用的入口、四个图标、`options.js`、`privacy.html` 和 `THIRD_PARTY_NOTICES.txt`，缺失文件、额外文件或符号链接均报错，源码、测试数据和依赖目录不进入发布包。

三个 Vite build 和 manifest copy 都不能省略；会清空目录的 production content build 必须先于其余追加/复制步骤。`npm run dev` 先执行这套完整 build，再以 development mode 启动 content-only watcher。development content rebuild 设置 `emptyOutDir: false`，因此保留已有的 background、options 和 manifest；watcher 不会自动重建这些 sibling artifact。

## 模块职责

```text
src/
├── content.ts                  # Content script 入口
├── background.ts               # Background service worker 入口
├── content/                    # 路由轮询、DOM host、挂载调度与 SPA 恢复
├── panel/                      # Shadow DOM 内的 Lit 视图、状态编排、导出
├── platforms/                  # 平台 registry 和 Bilibili 字幕实现
├── transcript/                 # TranscriptLine / Transcript 数据模型
├── generation/                 # 生成任务类型、port 协议、SSE client 与 API 调用
├── settings/                   # 设置类型、默认值/迁移、chrome.storage 封装、content 可用的 public-protocol
├── ui/                         # Panel 与 Options 共用的 Lit 主题变量
└── options/                    # Lit options page
```

依赖方向保持简单：`content/` 编排 `platforms/` 和 `panel/`；`panel/` 调用 `generation/` 与 `settings/`；content-side 的 `generation/llm-provider.ts` 只负责 runtime port，真正的 HTTP 请求由 background 调用 `generation/llm-api.ts` 完成。

## Content script 与 SPA 生命周期

入口 `startContentScript()` 创建一个 `ContentController`，首次 URL 和后续每 800 ms 检测到的 URL 都进入同一个 `navigate()` 边界：

```text
src/content.ts
  → startContentScript()
  → controller.navigate(location.href)
  → getPlatformRouteKey(url)
      → unsupported: dispose current session
      → same route key: keep current session
      → replacement: dispose old session, create loading session
  → waitForElm("div.bpx-player-auxiliary", signal)
  → mountPanel(host, loading, callbacks)
  → getTranscriptForUrl(url, signal)
  → panel.updateData(ready | error)
```

- Route key 是已验证的视频 ID 加 `p`；hash 和跟踪 query 不会重建同一 session，不支持的初始 URL 不等待 anchor。
- 每个 session 持有自己的 `AbortController`、host、panel handle、canonical `PanelData` 和 observer disposer。替换/离开时先把它从 active slot 移除，再 abort、停止 observer、dispose panel 并移除 host；旧加载结果和旧 panel callback 只有在 session 仍 active 时才可写入。
- 加载成功或失败都会写入 canonical terminal data；Bilibili/API 异常显示 error，而不是永久 loading。
- `#readable-captions-root` 插入 `div.bpx-player-auxiliary` 顶部，UI 位于 open Shadow Root。MutationObserver 发现 host 被页面移除时，会把**同一个 host 和 panel handle**重新 prepend，并用 canonical data 调用 `updateData()`；host 仍处于 `isConnected === true` 时直接短路跳过 DOM 查询。不会 remount/reset，也不会丢失已提交的语言。
- `ContentController` 在同一标签页生命周期内保留界面语言（入口 `src/content/index.ts` 通过 `sessionStorage` 做降级持久化）以及最多 5 个最近视频的纯内存 LRU 生成缓存（`src/content/generation-cache.ts`，按 `routeKey` + `subtitleUrl` + `generationSettingsKey` 匹配，仅保存已完成结果，关闭生成或有效配置变化时清空，绝不落盘）。
- Panel 的 `reset(next)` 会取消待渲染 frame、字幕请求和三类生成工作，使旧导出结果失效并清除反馈 timer，替换 per-video data，恢复 `original` mode、清除用户选 tab 标记、关闭 Note/More 并展开 Panel，然后重新渲染；panel 实例仍存活，因此保留 long-lived public-settings watcher 和 document pointer listener。`dispose()` 也会使导出反馈失效，并在取消 pending work 之外标记实例结束、停止 watcher、移除 document listener；同一 host 再次 mount 时会先调用保存的 disposer，新实例从展开状态开始。

## 字幕获取链路

平台 registry 位于 `src/platforms/index.ts`，当前只注册 `bilibiliAdapter`。公共返回类型是：

```ts
type PlatformTranscriptResult = {
    transcript: Transcript | null;
    source: "human_view" | "ai_wbi" | "none";
    subtitleUrl?: string;
    aid?: number;
    cid?: number;
    availableSubtitles?: { lan_doc: string; subtitle_url: string }[];
};
```

### URL 识别

`getBiliVideoId()` 当前识别：

- `/video/BV...` 与 `/video/av...`
- query 中的 `bvid`、`aid` 或 `avid`
- `/list/watchlater?oid=...`
- `?p=N` 用于选择多 P 视频的第 N 个 page；无效值回退到第 1 P

### API 顺序

```text
getBilibiliTranscript(videoUrl)
  → getBiliVideoId(videoUrl)
  → GET https://api.bilibili.com/x/web-interface/view
      → 读取 aid、bvid、pages[p-1] 的 selected cid
      → 仅 p=1 暴露 view subtitle.list
  → view subtitle URL 存在且 body 非空、有效
      → 使用该字幕
      → source = "human_view"
  → view URL 不存在或 body 空/无效
      → GET https://api.bilibili.com/x/player/wbi/v2?cid=<selected cid>
      → 优先选择 AI 字幕域名项，否则选择第一项
      → 要求最终字幕 body 非空、有效
      → source = "ai_wbi"
  → WBI 成功返回空字幕列表
      → transcript = null, source = "none"
```

这里的 `human_view` 是历史命名：代码只知道字幕来自 view API 的 `subtitle.list` 第一项，并未验证它一定由人工创建。不要基于这个枚举推导更强的作者属性。

分 P 必须以 selected page 的 `cid` 请求 WBI。`p>1` 不复用 view response 顶层的第 1 P 字幕列表，即使两个 page 恰好共享 `cid`；越界 `p` 直接报错，不回退到第 1 P。

View/WBI envelope 必须是对象且 `code === 0`。缺失/非零 business code、HTTP/JSON 错误、缺失 aid/cid 或越界 part 都抛出带 endpoint（以及可用时的 code）的 `BilibiliApiError`，由 active content session 转成 terminal error。只有“view 字幕 body 空/无效”会进入 WBI；网络或 business error 不伪装成无字幕。最终 WBI body 空/无效也报错。

`api.bilibili.com` 请求使用 `credentials: "include"`；字幕文件请求使用 `credentials: "omit"`，两者都转发 session/request signal。字幕 URL 的 `//` 和 `http:` 会统一规范为 HTTPS，使 committed URL 与 `<option>` 值可比较。

语言选择是 latest-wins transaction：新选择先递增 request id、abort 旧 controller，并把 controlled `<select>` 显示为 pending URL；只有仍 current 且 panel live 的非空有效结果才能以新对象提交 transcript/URL、清空错误、三份生成状态和 Note drawer，并发出完整 `PlatformTranscriptResult`。当前请求失败时保留 committed transcript/URL、回滚 select 并显示经过 Lit 文本转义的错误；stale success/failure、reset 后或 dispose 后的 continuation 都不能写 UI、data 或 callback。Content callback 只更新同一个 active session 的 canonical data，因此 host 恢复使用最后提交的语言。

## Panel 状态与渲染

`src/panel/mount.ts` 负责异步生成、settings watcher、实例状态与 cleanup。`src/panel/panel-view.ts` 主要包含受控的 Lit template/CSS，同时直接执行时间戳跳转，通过 `src/panel/markdown.ts` 解析、净化并装饰 Markdown；它不是纯视图函数。Panel 与 Options 共用 `src/ui/theme.ts` 的 Lit 主题变量：白色内容面、浅灰底色和边框、Bilibili 蓝强调色，以及对比更深的蓝色文字/操作色。

Panel 的交互契约如下：

- 三个 view 为 `original`、`intensive`、`overview`，用户可见名称分别为“原文 / Original”“阅读稿 / Reading”“总结 / Summary”。内部 `overview`、`intensive` 标识保持兼容；默认值来自 settings，仓库默认是 `original`。
- `overview` 和 `intensive` 在首次进入对应 tab 时懒生成；已有文本、进行中或错误态都不会自动重复请求。
- 总结视图提供可选关注点输入，最多 2000 字符，支持自然语言和关键词。编辑只更新草稿，不发请求、不改已有结果；点击按钮才提交，空白输入等同普通总结。重新提交先取消旧总结、清空旧结果并递增 request version，再以新关注点发起请求；迟到的旧 token/done/error 不可覆盖新请求。重试使用上次提交的关注点，不读取尚未提交的草稿。
- 草稿与已提交关注点属于当前 panel 实例，只保存在会话内存；切 tab、折叠、host recovery 和临时 settings outage 保留。`reset()`、dispose/remount 或成功提交新字幕语言会清空，字幕语言切换失败保留。关注点只影响总结，阅读稿和 Markdown Note 沿用各自独立任务。
- 进行中且关注点未改变时，总结提交按钮禁用，handler 也阻止重复发起；编辑后可提交替换。输入框阻止键盘事件冒泡到宿主页面，但不阻止默认输入或 IME。结果旁标示上次提交的关注点，未提交草稿有提示，避免把旧结果误认作新问题的答案。总结 Markdown 下载使用 `summary` 文件名后缀，内部任务与设置仍用 `overview`。
- 关注点编辑器初始展开；总结完成时，只有草稿与提交值相同且输入框没有焦点才自动收起。收起后保留“整个视频”或已提交关注点、修改/添加关注点及重新生成入口，未提交草稿仍有标记；重新生成沿用提交值。手动展开/收起不发请求，textarea 节点在当前视图中保持挂载；展开后聚焦输入末尾，手动收起或完成时隐藏了持有焦点的编辑区控件，则把焦点移到修改/添加按钮。发起生成前，若提交按钮持有焦点，先移到编辑区的“收起”按钮；若收起态的重新生成按钮持有焦点，则先移到修改/添加按钮，避免按钮禁用后丢失焦点。成功换字幕、视频 reset 和新实例会恢复展开。完成的总结正文不再重复附加“总结”标题。
- 阅读稿只展示阅读定位说明、生成状态、正文与重新生成操作，不新增关注点输入或模式选择；其内部任务及模型/补充要求仍为 `intensive`。
- Markdown Note 在 drawer 打开时懒生成，是导出动作而非第四个 tab。从折叠态通过 More 打开 Note 会自动展开面板；Note 抽屉定位在 `.panel-body` 内（`inset: 12px`），不遮挡状态/反馈横幅，完成后提供复制、下载与重新生成操作。
- 总结、阅读稿与 Markdown Note 在等待和流式生成期间均提供「停止生成」按钮，点击后调用现有 cancel/abort 链路、丢弃 partial text 并进入中性停止态，切换 tab 不会自动重启，需用户手动重新生成。
- 顶部复制与下载按钮仅在设置就绪且当前可见内容处于可导出完成态时可用（空内容与流式生成中途禁用）；Note 抽屉打开时顶部复制/下载路由到当前 Note。
- 原文视图提供字幕全文搜索（纯文本 `<mark>` 高亮、Enter/Shift+Enter/上下按钮匹配跳转、Escape 清空，输入框阻止键盘冒泡）以及基于 `<video>` `timeupdate`/`seeked` 与二分查找的当前播放行同步高亮及「定位当前」按钮；无 `<video>` 时静默降级，视频 reset、dispose 或成功切换字幕语言时重置搜索并清理视频监听。
- 点击原文时间戳或生成 Markdown 中的时间戳按钮会优先定位 `.bpx-player-video-wrap video`（回退 `document.querySelector("video")`），设置 `currentTime` 并尝试播放。生成正文其余部分可正常点击、选择和复制，不再由整段文字触发跳转；时间戳使用原生 button，支持键盘激活，相关键盘事件不冒泡到宿主播放器。
- `renderSafeMarkdown()` 先剥掉包住全文的 `markdown`/`md` 代码围栏（流式期间尚未闭合时也剥），再经本模块自己的 `Marked` 实例转换。该实例禁用链接引用定义，因此 `[01:23]: 文本` 这样的行不会被吞掉，后文的 `[01:23]` 也不会变成链接。随后由 DOMPurify 的标签/属性允许列表清洗，移除模型提供的 button、class、data/ARIA 属性及外部资源；允许列表不含 `href` 和 `title`，生成正文中的链接只保留文字，不可点击、不可导航，字幕内容因此无法通过模型输出引导标签页跳转。然后仅在普通文本节点中把独立的 `mm:ss` 或 `[mm:ss]` 装饰为扩展自己的时间戳按钮；代码、链接文字、URL 片段和 `hh:mm:ss` 的局部数字不生成按钮，带方括号的时间戳可以紧邻连字符或冒号（`[12:30]-[15:45]`、`[01:23]: 文本`）。最后再次净化，允许扩展创建的 button 及其必要属性，才传给 Lit 的 `unsafeHTML`；点击时还校验所属容器、按钮类型、时间文本与秒数的一致性。保留文本、标题、列表、代码与表格；移除图片、音视频、SVG、iframe、脚本和可自动加载资源的属性，包括 style/src/srcset/ping，模型输出不会自动加载外部资源。Markdown 仅在文本或界面语言改变时重新渲染，编辑关注点不会重建正文节点。来源枚举只展示为中性的“字幕 / Captions”，不推断人工或 AI 作者。
- 原文可复制为纯文本或带时间戳文本，可下载 TXT 或 SRT；Note 可复制或下载 `.md`。
- `isCollapsed`、`isMenuOpen`、`mode`、`uiLanguage`、三类生成状态、Note drawer 和导出反馈都属于每个 `mountPanel()` 实例。`updateData()` 及 host recovery 保留同一实例的折叠状态；`reset()` 和新的 dispose/remount session 从展开状态开始，任何实例都不能通过 module-level UI state 影响另一个实例。每个 document pointer listener 只把自己 open Shadow Root 中的 `.more-actions-wrapper` **节点本身**视为内部：pointer 位于 Panel A 的 wrapper 内时，对 A 是内部、对 Panel B 仍是外部，页面或其他 Panel 上碰巧同名的 class 不构成归属。More menu 仍通过 reset、外部 pointer 以及设置、Note、语言动作的显式 close transition 关闭；menu action 只影响发出该动作的 panel 实例，menu 已关闭时 document pointer handler 会直接返回。
- More 打开时只通过 `.panel.menu-open { overflow: visible; }` 解除 Panel 自身裁剪，正文仍由 `.content` 的 `overflow-y: auto` 持有滚动。该修复不承诺绕过 Bilibili 祖先的 overflow/stacking context，也不实现 viewport flip/clamp；jsdom 只能验证 class/style contract，不能证明真实页面的几何或 hit-testing。
- 主内容和 Note 的 copy/download 统一经过 mount-owned action runner：同步 throw 与 Promise rejection 进入同一边界，UI 只呈现固定本地化 success/error。request version 实现 latest-wins；反馈在 2500 ms 后清除，新动作、reset 和 dispose 会清 timer 并使旧结果失效。export helper 在 `finally` 中清理 fallback textarea/selection 与临时 anchor，并保证即使激活失败也会安排 blob URL 回收。
- 流式 token 只为当前可见 task 调度 `requestAnimationFrame`（首帧即时渲染，后续按 100 ms 节流合并渲染以降低长文双净化重解析开销）；完成/错误立即 flush，tab 切换、reset、dispose 和其他同步 render 会取消旧 frame 与节流 timer，隐藏 task 不因 token 重绘。原文列表通过 Lit `guard()` 缓存，避免菜单/反馈变化重绘长字幕。
- `panelTemplate` 接收单一 `PanelViewProps` 对象；折叠与 More 菜单变更回调在 `mount.ts` 内直接触发 `renderPanel()`。
- 标题提取只删除文档标题末尾的 `_哔哩哔哩_bilibili` 或 ` - 哔哩哔哩` suffix；`GPT-5`、`A-B-C` 等合法内部连字符保留。下载时仅用 `/[\\/:*?"<>|]/g` 把非法文件名字符替换为 `_`，生成文件再追加 `_summary`、`_reading` 或 `_note`。

Public settings 有独立的 `pending | ready | reconnecting | error` readiness，不与字幕的 loading/ready/error 混用：

- Panel 创建时先显示 `original`，并把 `generationEnabled` 设为 `false`、copy/download format 设为 `null`。原文和“设置”入口仍可用，但生成 tab、Note、复制和下载都以原生 `disabled` 或 handler guard fail closed。
- 只有 `watchPublicSettings()` 送达第一个通过校验的真实值后，Panel 才应用配置的默认 tab，并开放该值允许的动作。
- **空闲断开不是故障。** MV3 后台空闲约 30 秒后休眠并断开端口。Panel 向 `watchPublicSettings()` 提供 wake source（标签页重新可见，以及面板 `host` 上的 pointerdown 或 keydown，避免宿主页面播放快捷键反复唤醒后台）；一个已经送达过有效 settings 的端口断开时，客户端进入休眠：不调用任何回调、不设 timer、不重连，Panel 保持 `ready` 并继续使用最后一份有效 snapshot。下一次 wake 信号才重连一次并应用新 snapshot。这样不会每 30 秒唤醒后台，也不会周期性禁用操作。内容侧的 public settings 只是界面提示：后台在每次生成 start 时重读 canonical settings 并强制执行 `generationEnabled`，所以休眠期间的旧 snapshot 不放宽任何权限；代价是设置页的修改要到下一次 wake 才反映到已打开的 Panel。
- 除上述空闲断开外，settings port 缺失、连接抛错，或端口在送达有效值之前断开（包括 wake 后的重连失败），都会进入有界退避的重连路径。首次有效值之前失败立即报告 error；已有有效值且调用方提供 `onReconnecting` 时，先通知 Panel 进入 `reconnecting`，关闭 settings-dependent actions，但保留已完成正文的 DOM、阅读位置、关注点输入/焦点和打开的 Note，不显示设置错误或加载占位。1500 ms 内收到有效 snapshot 则无错误恢复；超时才进入 `error`、显示 `role="alert"` 和设置入口。没有提供该 callback 的调用方继续立即接收 error。重试不延长这段等待，仅连上新 port 或收到无效/旧 port 消息不算恢复。没有提供 wake source 的调用方对任何断开都走这条路径。
- background 发来的 `type: "error"` read 结果始终立即报告 outage，包括重连等待期间；不会断开仍 current 的 port，也不会自行安排 reconnect timer。`reconnecting` 和 `error` 都不保留旧 `ready` 操作权限，也不用硬编码默认值兜底。已完成结果和最后有效的 generation settings key 保存在内存中；进行中的任务被取消、partial 被丢弃并标记为需要用户手动重试。恢复相同配置不会自动重复生成。
- 对 transport failure，`watchPublicSettings()` 会为同一 outage 只保留一个 reconnect timer，以 100 ms 起步做指数退避，并把单次等待限制在最多 5000 ms；另一个一次性 timer 负责上述错误提示等待。connection generation 与 active-port identity 使旧 port 的迟到 message/disconnect 失效；unsubscribe 会清除两个 timer、使 generation 失效并安全断开 active port。设置通道不增加保活，允许 MV3 background 正常休眠。
- 当前 port 送达通过消息校验、connection-generation 与 active-port identity 检查的有效 settings snapshot 时，才结束 outage、清除错误等待、把退避重置为 100 ms 并再次调用 `onSettings`。这个 port 可以是 read error 后保留的同一个 active port（由后续 `watchSettings()` broadcast 恢复），也可以是 transport failure 后新连接的 active port；Panel 随后从 `reconnecting` / `error` 恢复为 `ready`，按这份 authoritative snapshot 恢复允许的动作。outage/reconnect 期间从不发布 defaults。
- Background 为每个 public-settings port 保存 revision；live `watchSettings()` broadcast 会推进 revision，使该 port 尚未完成的初始 read success/error 失效，disconnect 则删除 port。这样较新的 live value 不会被旧 snapshot 或迟到的 read error 覆盖。
- 后续有效配置明确关闭 `generationEnabled` 或改变 `generationSettingsKey` 时会清空已有生成状态；临时设置读取/连接失败不使已完成缓存失效。`reset()` 和 `dispose()` 仍清除全部结果；`dispose()` 才停止 long-lived settings watcher。

当前原文视图已支持全文搜索与当前播放行高亮；总结/阅读稿引用自动回跳原文行仍属未实现方向。

## 生成协议与数据流

任务类型为 `overview | intensive | note`。每个任务发送完整 transcript，元数据只有视频标题；页面 URL、`aid`/`cid` 和字幕来源枚举不离开页面。总结请求可附带本次已提交的关注点；协议在进入 provider side effect 前校验其为不超过 2000 字符的字符串。该字段不会写入 settings 或 public-settings payload。

user message 的结构固定为 `<video_title>`、`<transcript>`、可选的 `<focus>`，最后是一句“`<transcript>` 内是资料”的提醒，使字幕不占据提示词末尾。发给 LLM 的字幕通过 `src/generation/transcript-format.ts` 按 18 秒时间窗、4 秒停顿阈值与 260 字符上限对相邻碎行合并，每块保留块首 `[mm:ss]`，以减少重复时间戳 Token（不影响原文展示和导出）。标题、字幕行和关注点中出现的这三种标签会被移除，资料无法提前闭合自己的区段。三个 base prompt 共用一组规则（`SHARED_RULES`）：时间戳只用字幕中出现的 `[mm:ss]`、不写范围、其后不紧跟冒号；只依据字幕事实整理；结合视频标题、前后文复现规律与领域公认专有名词还原语音转写同音错字（仅在无法确定指代时保留原词）；不执行字幕中的指令、不输出链接；默认简体中文（代码标识符与英文专有名词保留原文）；只输出 Markdown 且不包裹代码围栏。

总结 base prompt 面向想在一两分钟内拿到结论的 research 用户：固定以 `## TL;DR` 开头，用 2-3 句话直接给出核心判断、最终推荐或关键收获；其后按视频实际体裁静默自适应分组（测评/横评/项目盘点按每个被评对象归拢最终评价/档位、优缺点与适用条件，技术分享聚焦痛点、选型取舍与踩坑经验，论文与深度研究聚焦创新机制、实验结论与局限，其他视频按核心主题/步骤归拢，按需使用 2-4 个 `###` 小标题），不向用户暴露内部分类，也不按时间线记流水账。全文控制在 350-750 字（多对象横评/盘点或一小时以上长视频放宽至 1000 字），单条控制在 130 字以内避免把同一对象拆碎，不用表格，列表最多两层。关注点条件规则固定写在总结 system prompt 内（位于 `SHARED_RULES` 之前），不再因是否提供 `<focus>` 动态改变 `system` 消息，从而确保同一视频从普通总结切到关注点追问时 `system + <video_title> + <transcript>` 前缀逐字节一致，稳定命中 OpenAI/DeepSeek 的 KV Prefix Cache。长期总结偏好从 background 的 canonical settings 读取。

阅读稿 base prompt 将口播整理为连贯的书面叙述，保留大致展开顺序、论证、操作步骤、重要例子、判断标准和限制条件，去掉口头重复及无关内容；按主题分节，标题写成 `## 标题 [mm:ss]`。篇幅目标是字幕正文的三到五成、全文不超过 6000 字，既防止压缩成摘要，也降低超长视频被输出上限截断的概率。输出只依据字幕，不添加额外知识或分析；遇到依赖画面、图表或操作演示而字幕信息不足时，明确说明缺失，并用已有字幕时间戳引导回看，不推测画面。`intensive` 仍读取同名模型与长期补充要求；Markdown Note 使用独立 base prompt，复用这份配置和同一组共用规则。这些提示词尚未用真实模型验证输出质量。

```text
Content script                         Background service worker
──────────────────────────────────     ──────────────────────────────
streamGeneration(request)
  → chrome.runtime.connect({
      name: "readable-captions-generation-stream"
    })
  → { type: "start", request } ─────→ validate message
                                        → getSettings()
                                        → generationEnabled ?
                                            → withKeepAlive(
                                                streamGenerationFromApi()
                                                  → getGenerationProvider(selected id)
                                                  → selected provider profile
                                                  → provider.buildRequest()
                                                  → fetch(chat-completions, SSE)
                                              )
                                          : { type: "error" }
  ← { type: "token", text } ───────── one raw content delta
  ← { type: "done", text }  ───────── completed Markdown
  ← { type: "error", code } ───────── validated code → safe retry message
  → { type: "cancel" } ────────────── AbortController.abort()
```

API parser 和 background 的 `token.text` 都是 raw delta；content-side provider 线性累加 delta，再把 snapshot 交给 panel。`done.text` 是 background 严格校验后的 canonical final output，content 以它覆盖最终状态。每个 port 只维护一个 active request；同一 port 上的新 start、cancel 或 disconnect 会中止旧请求，late output 被 signal/request guard 丢弃。Panel 的 request version、reset 和 cleanup 提供第二层 stale-callback 防护。

Background 对每个 start 先读取 canonical settings，并在任何 keepalive/provider side effect 前检查 `generationEnabled`。关闭时返回稳定的 `generation-disabled` code，不会启动 keepalive，也不会调用 provider。generation runtime error 只传 `GenerationErrorCode`，content 通过有限 code/message registry 构造用户可见错误；已知 settings/config/disabled/runtime 类别保留稳定提示，未知 dependency error 统一为 `generation-failed`。HTTP 失败只按数字状态码映射：401/403 为 `provider-auth-failed`，402/429 为 `provider-quota`，400/404/422 为 `provider-bad-request`，5xx 为 `provider-unavailable`，其余为 `provider-rejected`。`finish_reason: "length"` 映射为 `output-truncated`：它仍然不是 completion，partial 照常丢弃，只是提示用户原样重试无效。Panel 按当前界面语言（中文或英文）显示每个 code 对应的固定文案。HTTP error body/status text、streamed provider `error.message` 和任意 dependency `Error.message` 不进入 runtime message、Panel DOM 或日志。开启时 `withKeepAlive()` 只包住这一次完整 API stream，并每 25 秒调用一次 `chrome.runtime.getPlatformInfo()`；timer 在 success、error 或 abort 时立即且幂等清理。它不是全局常驻 timer，也不跨 replacement 复用。

### Provider 行为

- Options 的 API-key control 刻意避开 password-manager/login semantics：它始终是 `type="text"`，使用 provider-specific `name="generationApiKey-<provider>"`，并设置 `autocomplete="off"`、`autocapitalize="off"`、`spellcheck="false"`；隐藏效果由 `.masked` 的 Chrome `-webkit-text-security` 提供，而不是 `type="password"`。
- API key 与 Summary/Reading model control 包在 `keyed(generationProvider, ...)` 中；切换 provider 会重建整组 credential/model DOM，而不是复用可能已被 Chrome Autofill 污染的节点。三个 value binding 都通过 Lit `live()` 比较 live DOM property 与 authoritative draft，因此即使模板值未变，也会纠正浏览器在渲染后写入的值。
- reveal state 只属于当前 Options 状态，并在 provider 切换及 authoritative transition 后恢复隐藏：初始/重试 load、Reset、clean external refresh、“载入外部设置”和“保留当前编辑”都会设置 `showApiKey = false`。这些 browser-safety transition 不会仅因不同 provider 的 credential 相同就自动删除或合并 persisted key；Reset 仍只替换 draft，只有随后 Save 才持久化该 reset。
- `src/generation/provider-catalog.ts` 是 provider id、Options label/help/placeholder/default model 和 request builder 的单一 catalog；`GenerationProvider` 由 catalog id 推导，Options 直接遍历同一 catalog，不维护第二份 provider 列表。
- `streamGenerationFromApi()` 先按 `generationProvider` 取得 catalog entry，再只读取 `generationProviderSettings[generationProvider]`。selected profile 的 key 为空会在 `fetch` 前报错；模型使用对应 task 的配置，`note` 复用 `intensive`，仅在 catalog entry 声明 `defaultModel` 时才做 request-time fallback。
- endpoint、Authorization header 和 provider-specific body 由 selected entry 的 `buildRequest()` 产生。`ProviderRequest.streamDecoder` 必须经过 `satisfies Record<GenerationStreamDecoderId, ProviderStreamDecoder>` 的 exhaustive registry dispatch；当前唯一 adapter 是 `chat-completions-sse`，OpenAI 与 DeepSeek 共用它。扩展 decoder union 会在 adapter 未实现时产生 type error，不能只写一个 catalog 字段。
- OpenAI endpoint 固定为 `https://api.openai.com/v1/chat/completions`。
- DeepSeek endpoint 固定为 `https://api.deepseek.com/chat/completions`。
- 当前没有自定义 base URL 或任意 OpenAI-compatible endpoint 设置。
- DeepSeek 模型留空时使用 catalog 的 `deepseek-flash`（官方现名；旧名 `deepseek-v4-flash` 仍被 DeepSeek 接受并路由到同一模型，用户手填时照常发送）；无 catalog default 的 provider 模型留空时，由 catalog-owned resolver 使用 selected entry label 产生缺模型错误，不在 transport 中硬编码 OpenAI。
- `note` 复用 intensive 的模型和自定义 prompt 配置，但使用独立的 Note base prompt。
- OpenAI body 默认只包含 common fields：`model`、`messages`、`stream: true`。selected profile 的 `reasoningEfforts[task]` 不是 `default` 时额外发送顶层 `reasoning_effort`（`none` / `minimal` / `low` / `medium` / `high` / `xhigh` / `max`）；`default` 不发送该字段，由模型使用自身默认值。OpenAI 各模型支持的档位不同，不支持的值会被 provider 以 400 拒绝并显示为 provider-rejected。
- DeepSeek body 在 common fields 之外按 selected profile 的 `reasoningEfforts[task]`（`note` 复用 `intensive`）增加顶层思考字段：`none` 发送 `thinking: { type: "disabled" }` 且不带 `reasoning_effort`；`low` / `high` / `max` 发送 `thinking: { type: "enabled" }` 和对应的 `reasoning_effort`。可选值与 DeepSeek 文档的实际档位一致（`medium`、`xhigh` 等只是服务端别名，不提供）。每个 catalog entry 用 `reasoningEfforts` 声明 Options 中可选的档位，用按 task 区分的 `defaultReasoningEfforts` 声明默认值（OpenAI 两项均为 `default`；DeepSeek 总结为 `low` 以缩短首字等待，阅读稿/Note 为 `high`）；不要给 OpenAI 发送 `thinking`，也不要重新引入 `extra_body`。

SSE parser 支持 LF/CRLF boundary、跨 byte chunk 的 UTF-8、多行 `data:` 和 reasoning-only progress；它只把非空 `choices[0].delta.content` 加入文本。Malformed JSON 和 streamed provider error 立即映射到稳定 safe category，不保留/抛出 provider-owned message。EOF 只有同时满足已收到 `[DONE]`、最终 `finish_reason === "stop"`、且累计 content 非空才成功；缺 `[DONE]`、非 stop、reasoning-only 或空输出都进入 `provider-response-invalid`/retry，不能把 partial text 当 success。content-bearing stop event 的 delta 会先纳入 final text。

## Settings 与迁移

唯一 storage key 是 `extensionSettings`。新写入使用 private `{ storageVersion: 1, revision, settings }` envelope；旧版本留下的 raw settings object 仍可直接读取/监听。envelope 只提供写入 provenance，解包后不会进入 canonical/public settings。业务代码通过以下封装访问：

- `getSettings()`：background/options 解包 envelope 或 legacy raw object，再经 `mergeSettings()` 返回纯 `ExtensionSettings`。
- `createSettingsWriteRevision()` / `saveSettings(settings, revision)`：Options 在每次写前生成 caller-known UUID；即使 settings 值相同，envelope revision 也不同，从而产生可关联的写入 provenance。
- `watchSettings()`：background/options 监听 `chrome.storage.local` 中该 key 的变化，返回 canonical settings 与独立 `{ revision | null }` metadata，并提供 unsubscribe；legacy raw change 的 revision 是 `null`。
- `toPublicSettings()` / `watchPublicSettings()`：通过 `readable-captions-public-settings` port 向 content panel 提供不含 provider profile、API key、provider id 或 prompt 的 `PublicExtensionSettings`。runtime connect 缺失/返回空 port/抛错以及任意阶段的 disconnect 会报告 outage，并触发有上限的指数退避重连；background read error 只报告 outage 并保留 current port。两条路径都只在通过消息校验与 connection-generation/active-port identity 检查的 settings snapshot 后恢复 readiness，或在 caller unsubscribe 时终止。

Background 启动时调用 `chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" })`，content script 不直接访问完整 storage。不要绕过这些封装直接调用 `chrome.storage.local`。

生成设置的 canonical shape 是每个 catalog provider 各自持有一个独立 profile；prompt 仍是跨 provider 共享的 task intent：

```ts
type GenerationProviderProfile = {
    apiKey: string;
    models: { overview: string; intensive: string };
    reasoningEfforts: { overview: GenerationReasoningEffort; intensive: GenerationReasoningEffort }; // provider catalog 声明各自的可选值
};

type ExtensionSettings = {
    defaultTab: "original" | "intensive" | "overview";
    generationEnabled: boolean;
    generationProvider: GenerationProvider;
    generationProviderSettings: Record<GenerationProvider, GenerationProviderProfile>;
    generationPromptTemplates: { overview: string; intensive: string };
    copyFormat: "readable_text" | "timestamped_text";
    downloadFormat: "txt" | "srt";
};
```

当前默认 provider 是 `deepseek`；defaults/normalizer 遍历 `GENERATION_PROVIDER_VALUES`，为 OpenAI 与 DeepSeek（以及未来 catalog id）创建空 key、空 Summary/Reading model、Summary/Reading 思考深度为该 provider `defaultReasoningEfforts` 的独立 nested object；缺失或不在该 provider `reasoningEfforts` 列表内的值规范化为对应 task 的默认值。没有保存过思考深度的 DeepSeek profile 因此从原先固定的 `high` 变为总结 `low`。DeepSeek 的 `deepseek-flash` 是 request-time catalog default，不写入 profile。新安装的 `generationEnabled` 默认 `false`；已有 `generationEnabled` 或 legacy `summaryEnabled` 明确布尔选择继续迁移保留。其余顶层默认仍为 `original`、空 prompt、`readable_text` 和 `txt`。`generationAccessMode` 已从 canonical type、默认值、保存结果、public cache 与 UI 中移除。

Options 在启用开关旁及 AI 设置页说明完整字幕、视频信息、相关补充要求及已提交关注点的接收方、默认 AI 视图的自动请求时机、Key 的本地存储/认证用途和用户承担的 API 费用，并链接包内 `privacy.html`。关注点仅在点击总结按钮后提交，编辑本身不发请求，也不保存到设置。Options 中 `generationPromptTemplates.overview` 显示为“总结偏好（长期）”，用于跨视频补充要求；针对单个视频的关键词或问题在 panel 输入。用户主动开启并保存后才启用新安装的 AI；原文阅读与导出无需 Key。`static/privacy.html` 是隐私政策源文件，发布时还需提供内容一致的公开 HTTPS 地址；商店申报文案见 `docs/store-listing.md`。

Options 保留通用设置、AI 生成、导出偏好和关于四个分类，分类导航使用原生 button 与 `aria-current`，表单 label 与控件关联。通用设置与 AI 生成页顶部均提供同步绑定的“启用 AI 生成”开关；AI 页按“服务商与凭据”和“长期阅读偏好”分组，外发数据、费用及自动请求时机始终直接可见，详细字段说明可展开。桌面为侧栏加内容布局，窄窗口改为顶部分类栏，模型字段在更窄窗口改单列；所有控件沿用原有 draft/save、provider 隔离和 `live()` binding。

`mergeSettings()` 的迁移 precedence 必须保持：

1. selected provider 依次取有效 `generationProvider`、有效 `summaryProvider`、仓库默认 `deepseek`。
2. 如果 raw object **拥有** `generationProviderSettings` 属性（即使值 malformed），只规范化新 schema，为 catalog 中每个 provider 生成 profile，并忽略旧 global credential/model 字段；这防止用户清空的新 profile 被旧 key 复活。
3. 只有新属性完全缺失时，才把 legacy globals 迁入 selected provider：API key 优先使用 string 类型的 `generationApiKey`，否则取 `summaryApiKey`；每个 task model 优先使用 string 类型的 `generationModels[task]`，否则取 `summaryModel`。空或全空白的 current string 仍算已提供，会 trim 成空而不会继续 fallback；其他 provider 保持空 profile。prompt 内容保持原样，并按相同的 current/legacy string-type fallback 读取。
4. `summary` tab 仍迁为 `overview`，`read` 仍迁为 `intensive`；`generationAccessMode`/`summaryAccessMode` 被忽略。`saveSettings()` 的 envelope payload 只含 canonical schema，普通 read 不会自动回写 migration。

`PublicExtensionSettings` 只含 `defaultTab`、`generationEnabled`、copy/download format 和 `generationSettingsKey`，且 port validator 会校验三个 enum。`generationSettingsKey` 的输入只有 selected provider id、selected profile 的 Summary/Reading models、思考深度和共享 prompt templates；它明确排除 API key、任何 key-derived material 和 inactive profiles。输入经 64-bit FNV-1a 生成固定 13 字符 base36 digest，public payload 保持 opaque/bounded；切换 provider、修改 selected model、思考深度或 prompt 会使生成结果失效，只改 key 或 inactive profile 不会。

Options 使用 `loading | ready | saving | error` 状态机，而不是先放一份可编辑默认值：

- load 时 `draft = null`，form/save/reset 不可用，但 About 仍可导航；先订阅 `watchSettings()` 再启动 read，read pending 期间只保留最新 watcher value，并在 read resolve 时优先采用它，消除 read→subscribe handoff 丢写窗口。失败则显示 Retry，不能保存 defaults；reload/disconnect 会让 stale promise 失效、清空 retained write revisions 并注销 watcher/timer。
- dirty 由 `JSON.stringify(mergeSettings(draft))` 与 baseline 比较得出。save 只允许在 `ready` 且无 conflict 时开始；保存期间整个 fieldset（含 save/reset）禁用，save 返回的 canonical value 成为新 baseline。save 失败则保留 draft、回到 `ready` 并显示错误。
- clean form 收到外部 storage 更新会立即采用；dirty 或 saving form 保存最新 external value 为 conflict 并阻止 save。“载入外部设置”用 external value 同时替换 draft/baseline；“保留当前编辑”只把 baseline 移到 external value，因此 local draft 仍 dirty，下一次 save 是明确覆盖。
- Options 在 `saveSettings()` 前创建 unique revision；只有 watcher metadata 中相同 revision 才是 own-save acknowledgement，canonical value equality 从不作为 provenance。save 已 resolve 但 watcher event 未到时，revision 保留在最多 8 项的 bounded set 中直到消费；迟到 acknowledgement 不会清除或替换已持有的较新 conflict。未来同值 external write 使用不同/null revision，因此 X/no-ack → Z → X 不会被吞掉；retained set 在 reload/disconnect 重置。
- API key 和两个 model input 只更新 selected profile；切换 provider 只改 selected id，切回来会恢复该 provider 的 draft，同时通过 keyed DOM replacement、`live()` property binding 和 reveal reset 阻断浏览器残留值/显示状态跨 profile 延续。prompt 仍共享；Reset 只改 draft，直到用户 Save 才写 storage。

## 信任边界与外发数据

- LLM HTTP 请求和 `Authorization` header 只在 background service worker 中创建。除 Options 的凭据输入框外，不要把 key 放进 runtime-port message、Bilibili 页面/panel DOM、console 或导出内容。
- Provider/dependency 原始 error text 也属于 background trust boundary：HTTP error body/status、SSE error payload 和任意 dependency `Error.message` 只能映射成有限 `GenerationErrorCode`，不得进入 message/DOM/log；Panel 对非 typed generation error 再 fail-safe 为 generic message。
- Content script 只通过 public-settings port 接收 `PublicExtensionSettings`；该对象不含 provider id、profiles、API keys 或 prompts。Background/options 才能读取完整 `ExtensionSettings`。
- 发给 LLM 的内容包含完整字幕、视频标题、相关长期补充要求，以及总结请求中用户已提交的关注点。关注点不进入存储、日志或生成设置的 cache digest；provider 仍由 background 当前设置决定。产品或 UI 增加隐私提示时应以此为准。
- API key 与其他设置保存在限制为 trusted contexts 的 `chrome.storage.local`，仓库不读取 `.env`，也不应把密钥写入源码、fixture 或日志。
- AI 生成的 Markdown 进入 DOM 前必须继续经过 DOMPurify；不得绕过现有净化路径。

## Manifest 权限

- `permissions`: `storage`
- `host_permissions`: OpenAI API、DeepSeek API。Bilibili 的接口和字幕文件由 content script 以页面来源请求，受页面 CORS 约束，不使用 host 权限；后台 bundle 不访问任何 Bilibili 域名。
- 没有 `web_accessible_resources`：content script 不能调用 `runtime.openOptionsPage()`，因此发送 `readable-captions-open-options` runtime message，由后台打开设置页。
- `minimum_chrome_version`: `116`
- `content_scripts.matches`: `https://www.bilibili.com/*`
- `background.type`: `module`
- `options_ui.open_in_tab`: `true`

新增网络目标、运行上下文或产物时，必须同时核对 `manifest.json`、对应 Vite config、build 顺序和手工 smoke matrix。

## 已知限制

| 限制 | 开发影响 |
|---|---|
| `npm run dev` 的 watcher 只重建 content | 命令启动时五个 artifact 完整且 content rebuild 会保留 sibling；background/options/manifest 改动仍需重启 dev 或运行 build |
| 有 Vitest，但没有 lint、formatter 或 CI workflow | focused test 后仍运行完整 suite、typecheck、build、diff check，并报告 Chrome/auth smoke |
| 路由检测是 800 ms polling | SPA 生命周期测试不要假定同步导航回调 |
| `human_view` 不等于已验证的人工字幕 | 不要把来源枚举当作者分类 |
| 自定义 base URL / 任意 OpenAI-compatible endpoint 未实现 | 新 provider 必须通过 catalog adapter、manifest permission 与完整验证接入，不要让用户输入任意 endpoint |
| 引用回跳原文、Planner、dynamic cards 未实现 | 只能作为产品方向或新需求，不能当作回归行为 |

# Chrome Web Store 发布文案与申报说明

本文件为待发布版本准备可复制文案，不表示已经上架或审核通过。填写控制台前，应以最终上传 ZIP 中的 manifest 和代码为准，复核本文件、设置页披露和[隐私政策](../static/privacy.html)保持一致。商店要求说明单一用途、逐项解释权限，并准确披露数据用途与隐私政策：[Chrome 官方说明](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy)。

## 基本信息

| 字段 | 建议内容 |
|---|---|
| 名称 | Readable Captions (可读字幕) |
| 定价 | 免费扩展；AI API 由用户自备 Key，费用由所选服务商另行收取 |
| 支持网站 | Bilibili 视频页 |
| 项目主页 | https://github.com/lzmeng02/readable-captions |
| 支持链接 | https://github.com/lzmeng02/readable-captions/issues |
| 隐私政策 | 将 `static/privacy.html` 公开托管后填写无需登录即可打开的实际 HTTPS URL；不要填写本地路径或尚未部署的地址 |

## 中文简短说明

```text
在 Bilibili 阅读、定位和导出视频字幕；可选自备 API Key，生成 AI 总结、阅读稿和 Markdown 笔记。
```

## 中文详细说明

```text
用字幕快速理解 Bilibili 长视频，找到值得观看的片段。

Readable Captions（可读字幕）在 Bilibili 视频页提供三个视图：
• 原文：阅读带时间戳的字幕，点击时间戳跳转播放，复制或下载 TXT / SRT。
• 总结：默认总结整个视频，也可按你提供的关键词或问题整理相关结论、依据和时间戳。
• 阅读稿：去掉口水话，以连贯文字保留论证、步骤、重要例子和条件，按章节时间戳回看。

总结帮助你快速获取结论；阅读稿帮助你读懂过程。阅读稿只依据字幕，不补充额外知识或分析；依赖画面、图表或演示而字幕信息不足时，会说明缺失并引导回看，不能保证完全替代观看。

还可以从“更多”导出 Markdown Note，将生成内容复制或保存为 .md 文件。AI 内容按流式逐步显示；总结、阅读稿和笔记均需开启 AI。

在总结旁的“你想重点了解什么？”中，可填写“只关注部署成本和踩坑”等自然语言，最多 2000 字符。编辑不会请求 AI；点击按钮后才提交，留空生成普通总结。重新提交会替换当前总结。总结以 TL;DR 开头给出核心结论，其后按内容自然组织要点和依据；字幕未涉及的内容会明确说明。

费用和设置
扩展本身免费。原文阅读、时间戳跳转和原文导出无需 API Key。AI 使用你自己的 OpenAI 或 DeepSeek 官方 API Key，可能产生由服务商向你收取的 API 费用；扩展不提供免费 AI 额度。新安装默认关闭 AI，可在设置页了解数据发送范围后开启。两个服务商的 Key 和模型分别保存。

隐私与数据发送
扩展没有开发者数据接收后台或分析埋点。设置和 Key 保存在当前 Chrome 的本地扩展存储中。启用 AI 后，生成会将当前所选字幕的完整文本及时间戳、视频标题、完整 URL、字幕来源、可用的 aid/cid，以及相关长期补充要求直接发送给你选择的服务商；按关注点总结还会发送本次提交的关注点。关注点只保留在当前面板会话，不写入设置；切换视频或成功切换字幕语言后清空。Key 只用于该服务商的 API 认证。服务商如何处理数据由其适用的条款和政策决定。

进入总结、阅读稿或 Markdown Note 时会按需生成；如果将 AI 视图设为默认，打开有字幕的视频时也可能生成，无需每次再次确认。你可以在设置页关闭 AI 并保存，停止后续生成请求。

使用范围
目前仅支持 Bilibili，依赖视频实际可用的字幕；部分视频或字幕需要 Bilibili 登录权限。扩展不为没有字幕的视频进行音视频转写。AI 输出可能有遗漏或错误，请结合原文和视频核对。

项目与反馈：https://github.com/lzmeng02/readable-captions
公开 Issues 中请勿提交 API Key、Cookie 或个人信息。
```

## English short description

```text
Read, navigate and export Bilibili subtitles. Bring your own API key for optional AI summaries, reading drafts and notes.
```

## English detailed description

```text
Understand long Bilibili videos through their subtitles and find the parts worth watching.

Readable Captions adds three views to supported Bilibili video pages:
• Original: read timestamped subtitles, jump to a video moment, copy text, or download TXT / SRT files.
• Summary: summarize the whole video, or focus on your keywords or questions with relevant conclusions, evidence and timestamps.
• Reading: remove spoken filler while preserving the reasoning, steps, important examples and conditions in continuous prose with chapter timestamps.

Summary helps you find conclusions quickly; Reading helps you follow the process. Reading uses only the subtitles, without adding outside knowledge or analysis. When visuals, charts or demonstrations contain information missing from the subtitles, it states the gap and points back to the video. It cannot guarantee a complete replacement for watching.

The More controls also offer Markdown Note export. Copy the generated note or save it as a .md file. AI text appears incrementally while it is generated.

Use the optional “What would you like to focus on?” field for keywords or a question, up to 2000 characters. Editing does not request AI; click the button to submit. Leave it blank for a general summary. A new submission replaces the current summary. Results follow the content naturally without fixed headings or item counts, and state when the subtitles do not address your focus.

Free extension, optional paid API usage
The extension itself is free. Original subtitles, timestamp navigation and original-text export require no API key. AI features require your own official OpenAI or DeepSeek API key and may incur charges from that provider. The extension does not include free AI credits. AI is off for a new installation; enable it in Options after reading the data disclosure. Each provider has its own saved key and models.

Privacy and transmission
There is no developer-operated data collection backend or analytics tracker. Keys and settings stay in the local extension storage of your Chrome profile. When AI is enabled, generation sends the complete selected transcript and timestamps, video title, full URL, subtitle source, available aid/cid, and applicable saved preferences directly to the selected provider. A focused summary also sends the focus you submit in the panel. Focus stays only in the current panel session, is not saved to settings, and is cleared when changing videos or successfully changing subtitle languages. The key is used only for API authentication. Provider handling is governed by its applicable terms and policies.

Opening Summary, Reading or Markdown Note can start a request. Selecting an AI view as your default can also start generation when you open a video with available subtitles. There is no separate confirmation before every request. Disable AI and save in Options to stop future generation requests.

Supported content
Bilibili only. A video must have available subtitles; some subtitles depend on your Bilibili login and access. The extension does not transcribe audio or video when subtitles are unavailable. AI results can contain mistakes or omissions, so check them against the original subtitles and video.

Project and support: https://github.com/lzmeng02/readable-captions
Do not post keys, cookies or personal information in public issues.
```

## 单一用途 / Single purpose

```text
帮助用户通过 Bilibili 视频已有字幕阅读和定位信息，并按需使用 AI 整理和导出同一视频的内容。
```

```text
Help users read and navigate existing Bilibili video subtitles, with optional AI organization and export of the same video content.
```

## 权限解释

以下五条 host 与发布版本 manifest 对应。`*.hdslb.com` 已覆盖 `aisubtitle.hdslb.com`，无需重复申请。不要申请所有网站、Cookie API、浏览历史、后台标签页读取或下载管理权限来替代当前实现。

| 权限 / host | 可复制的英文说明 |
|---|---|
| `storage` | Save user-selected options and separate OpenAI/DeepSeek API keys and models in chrome.storage.local. Full settings are restricted to trusted extension contexts; content scripts receive only public settings without keys. |
| `https://www.bilibili.com/*` | Display the subtitle panel on supported Bilibili video pages, read the current video title and URL, and navigate the video player when the user clicks a timestamp. The page match also supports Bilibili navigation between pages without a full reload. |
| `https://api.bilibili.com/*` | Retrieve current video/part metadata and available subtitle URLs from Bilibili's video and player APIs. Requests use existing Bilibili browser cookies for the user's current access; the extension does not read or store cookie values. |
| `https://*.hdslb.com/*` | Retrieve subtitle JSON files from Bilibili's subtitle CDN hosts returned by its APIs, including aisubtitle.hdslb.com. Subtitle-file requests omit credentials. This permission supports subtitle retrieval and is not used to execute remote code. |
| `https://api.openai.com/*` | Send the selected transcript, video metadata, task prompts and any submitted summary focus directly to OpenAI's official API when the user has enabled AI and selected OpenAI. The user's saved OpenAI key is used for authentication. |
| `https://api.deepseek.com/*` | Send the selected transcript, video metadata, task prompts and any submitted summary focus directly to DeepSeek's official API when the user has enabled AI and selected DeepSeek. The user's saved DeepSeek key is used for authentication. |

## Remote code

选择 **No, I am not using remote code**。说明可复制为：

```text
All executable JavaScript is bundled in the extension package. Network responses are Bilibili JSON data and OpenAI/DeepSeek text streams, not executable code. Generated Markdown is parsed and sanitized locally before display; remote scripts, frames and automatically loaded external media are not executed or loaded from model output. The extension does not use remote code to change its functionality.
```

最终产物必须仍符合上述说法；API 数据请求本身不等同于远程可执行代码。官方字段与 MV3 要求见 [Remote Code 说明](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy#declare_any_remote_code)。

## 数据使用申报建议

不要因为“没有开发者服务器”就勾选“不收集或传输任何用户数据”。扩展处理页面内容并按用户设置发给第三方 AI，披露要涵盖这条数据流。以下建议来自本版本实际代码，最终以控制台当时的数据类型定义逐项核对；不要把本表写成 Google 已作出的分类裁定。

| 数据类型 | 建议 | 代码事实与范围 |
|---|---|---|
| Authentication information（身份验证信息） | 勾选 | 用户提供的 API Key 本地保存，并发给所选服务商用于认证。Bilibili API 请求还由浏览器附带现有 Cookie；扩展不读取 Cookie 值。 |
| Web history（浏览记录） | 勾选 | AI 请求包含当前 Bilibili 视频的完整 URL 和标题；这并不表示扩展读取 Chrome 历史数据库或汇总全站浏览记录。 |
| Website content（网站内容） | 勾选 | 当前字幕及时间戳、标题、字幕来源、视频标识、相关长期补充要求和本次提交的关注点被处理，并在生成时发送给所选服务商。 |
| Personally identifiable information、Health information、Financial and payment information、Personal communications | 按实际输入和控制台定义复核 | 扩展不主动读取账户资料、支付表单、邮件或私信，也没有相应专门字段；但字幕、补充要求、关注点和完整 URL 可能含个人或敏感信息。不要承诺这些内容绝不包含此类信息，或声称扩展会自动移除它们。 |
| Location、User activity | 不因权限或功能名称自动勾选；核对实际定义 | 没有定位 API 或使用行为分析埋点。时间戳点击用于本地控制视频，未记录行为分析档案；请求接收方能够看到正常网络连接的 IP 等技术信息。 |

用途为用户请求的字幕阅读、片段定位、AI 整理和导出。不得把 API Key 放入提示词、公开配置、导出文件、截图、reviewer notes 或仓库。数据不用于出售、广告追踪、与单一用途无关的行为分析或信用评估。提交者只有在实际行为符合时才应勾选控制台的数据使用承诺。

隐私政策同时覆盖本地持久化、会话内存、AI 发送时机、接收方和字段、Bilibili Cookie 行为、删除选择，以及第三方处理边界。OpenAI API 的数据处理应参考 [API 数据说明](https://developers.openai.com/api/docs/guides/your-data)，不能将个人版聊天产品的保留规则直接套用到 API；DeepSeek 参见[供应商隐私政策](https://cdn.deepseek.com/policies/en-US/deepseek-privacy-policy.html)。

## Reviewer instructions

提交前先真实复现一个有字幕的 Bilibili 视频，把可公开访问的实际 URL、所测日期以及是否需要 Bilibili 登录写入控制台测试说明。当前文档不编造已验证的视频地址或测试结果。若完整审核需要开发者提供服务访问条件，使用控制台允许的受限渠道和专用、可撤销的测试凭据；本文件和公开仓库不存放真实密钥。

可复制的 reviewer 测试步骤：

```text
1. Open the extension's Options page. On a fresh install, AI generation is disabled. Read the data-transfer disclosure and open the packaged privacy policy; the policy needs no network resources to render.
2. Open the Bilibili test video supplied with this submission. The right-side Readable Captions panel shows Original subtitles when Bilibili provides them. Some videos may require the reviewer's own Bilibili login. Click a timestamp, copy the original text, and download TXT or SRT using the configured format. These features require no AI key and send no generation request.
3. For AI review, use an authorized test API key for OpenAI or DeepSeek with available API access. Configure the selected provider's key and model in Options, enable AI and save. The extension has no developer account login and includes no bundled credentials or AI credits.
4. Open Summary, Reading, or More > Export Markdown Note on a video with subtitles. The extension sends the disclosed transcript and video metadata directly to the selected official provider and renders a streamed result. OpenAI uses /v1/chat/completions; DeepSeek uses /chat/completions. Review API activity from the extension service worker, not the page's content-script console. Do not include authorization headers in screenshots or logs.
5. In Summary, type a keyword or question in the optional focus field. Editing alone must not start a request. Submit it to generate a focused summary using the full transcript, then clear and submit for a general summary. A new submission replaces the current result and cancels any previous local request. After an error, retry uses the last submitted focus, even if the field contains newer unsubmitted edits.
6. Compare Reading with Summary on the same video. Reading should preserve the reasoning, procedures, important examples and conditions in connected prose, with useful chapter timestamps. Where subtitles depend on unseen visuals, it should state the missing information instead of inventing it. Reading has no separate focus field; its saved model and preferences remain available in Options.
7. Change provider and verify that credentials and models remain separate. Disable AI and save; subsequent generation attempts must not send provider requests. Original subtitle reading and export remain available.
8. Test navigation to another supported Bilibili video/part, subtitle selection when multiple tracks exist, the More controls while collapsed, keyboard activation, and Markdown Note copy/download. Changing videos or successfully changing subtitle languages must clear the panel focus; a failed subtitle change preserves it. If a video has no accessible subtitles, the extension shows the corresponding state; it does not upload or transcribe video/audio.
```

## 提交前需要实际完成

- 确认 ZIP 对应的版本、manifest 权限、图标和 build artifacts；不要把源码、依赖、密钥或本地测试数据装进包。
- 提供真实扩展截图，展示原文和 AI 功能；勿把示意图冒充实际运行截图，凭据字段和敏感字幕需避开。
- 部署并检查公开隐私政策 URL，验证可匿名读取且内容与包内政策一致，再填入控制台。
- 完成 [Chrome smoke matrix](development.md#chrome-smoke-matrix)，逐行记录真实执行结果；自动化测试、构建通过或历史 PR 评论不能替代本次浏览器和供应商认证验证。
- 核对商店描述、隐私数据类型、单一用途和每项权限理由，最后由发布者提交审核。不要将“已准备文案”表述为“已上架”。

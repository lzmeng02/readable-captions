import { css, html, nothing } from "lit";
import { unsafeHTML } from "lit/directives/unsafe-html.js";
import { live } from "lit/directives/live.js";
import { guard } from "lit/directives/guard.js";
import type { PanelData, SubtitleSelectionUiState } from "./types";
import { MAX_GENERATION_FOCUS_LENGTH } from "../generation/types";
import { getTimestampSeconds, renderSafeMarkdown } from "./markdown";
import { sharedTheme } from "../ui/theme";

export type Mode = "overview" | "intensive" | "original";
export type PublicSettingsStatus = "pending" | "ready" | "reconnecting" | "error";
export type PanelAction = "copy" | "download";
export type ActionFeedback =
    | { action: PanelAction; status: "success" | "error" }
    | null;

export type GenerationUiState = {
    isGenerating: boolean;
    text: string | null;
    error: string | null;
    onRetry: () => void;
};

export type SummaryFocusUiState = {
    draft: string;
    submitted: string;
    isOpen: boolean;
    onChange: (value: string) => void;
    onSubmit: () => void;
    onOpenChange: (isOpen: boolean) => void;
};

export type NoteUiState = GenerationUiState & {
    isOpen: boolean;
    onOpen: () => void;
    onClose: () => void;
    onCopy: () => void | Promise<void>;
    onDownload: () => void | Promise<void>;
};

export type PanelUiOptions = {
    generationEnabled: boolean;
    settingsStatus: PublicSettingsStatus;
    settingsError: string | null;
    actionFeedback: ActionFeedback;
    isCollapsed: boolean;
    onCollapsedChange: (isCollapsed: boolean) => void;
    isMenuOpen: boolean;
    onMenuOpenChange: (isOpen: boolean) => void;
};

export function panelTemplate(
    mode: Mode,
    setMode: (m: Mode, userSelected?: boolean) => void,
    data: PanelData,
    onSettingsClick: () => void,
    currentLang: "zh" | "en" = "zh",
    onLangClick?: () => void,
    generationState?: GenerationUiState,
    onCopy?: () => void | Promise<void>,
    onDownload?: () => void | Promise<void>,
    onSubtitleLanguageChange?: (url: string) => void,
    subtitleSelectionState: SubtitleSelectionUiState = {
        pendingSubtitleUrl: null,
        subtitleError: null,
    },
    uiOptions: PanelUiOptions = {
        generationEnabled: false,
        settingsStatus: "pending",
        settingsError: null,
        actionFeedback: null,
        isCollapsed: false,
        onCollapsedChange: () => undefined,
        isMenuOpen: false,
        onMenuOpenChange: () => undefined,
    },
    noteState?: NoteUiState,
    summaryFocus?: SummaryFocusUiState,
) {
    const generationEnabled = uiOptions.generationEnabled;
    const settingsReady = uiOptions.settingsStatus === "ready";
    const settingsReadable = settingsReady || uiOptions.settingsStatus === "reconnecting";
    const isCollapsed = uiOptions.isCollapsed;
    const isMenuOpen = uiOptions.isMenuOpen;
    const panelVisibleName = currentLang === "zh"
        ? "可读字幕 Readable Captions"
        : "Readable Captions";
    const collapseAction = isCollapsed
        ? (currentLang === "zh" ? "展开面板" : "Expand panel")
        : (currentLang === "zh" ? "收起面板" : "Collapse panel");
    const collapseLabel = currentLang === "zh"
        ? `${panelVisibleName}，${collapseAction}`
        : `${panelVisibleName}, ${collapseAction}`;

    const toggleCollapse = () => {
        uiOptions.onCollapsedChange(!isCollapsed);
        setMode(mode);
    };

    const toggleMenu = (event: Event) => {
        event.stopPropagation();
        uiOptions.onMenuOpenChange(!isMenuOpen);
        setMode(mode);
    };

    const closeMenu = (event: Event) => {
        event.stopPropagation();
        uiOptions.onMenuOpenChange(false);
        setMode(mode);
    };

    const handleSettingsClick = (event: Event) => {
        event.stopPropagation();
        uiOptions.onMenuOpenChange(false);
        setMode(mode);
        onSettingsClick();
    };

    const handleLangClick = (event: Event) => {
        event.stopPropagation();
        uiOptions.onMenuOpenChange(false);
        setMode(mode);
        onLangClick?.();
    };

    const handleNoteClick = (event: Event) => {
        event.stopPropagation();
        if (!settingsReady) {
            return;
        }
        uiOptions.onMenuOpenChange(false);
        noteState?.onOpen();
    };

    const invokeAction = (event: Event, action?: () => void | Promise<void>) => {
        event.preventDefault();
        event.stopPropagation();
        action?.();
    };

    const tab = (id: Mode, label: string) => {
        const active = mode === id;
        const disabled = id !== "original" && !settingsReady;
        return html`
            <button
                class="tab ${active ? "active" : ""}"
                ?disabled=${disabled}
                @click=${() => setMode(id, true)}
            >
                ${label}
            </button>
        `;
    };

    const fmt = (sec: number) => {
        const s = Math.max(0, Math.floor(sec));
        const mm = String(Math.floor(s / 60)).padStart(2, "0");
        const ss = String(s % 60).padStart(2, "0");
        return `${mm}:${ss}`;
    };

    const jump = (sec: number) => {
        const video = document.querySelector("video") as HTMLVideoElement | null;
        if (!video) return;
        video.currentTime = sec;
        video.play().catch(() => { });
    };

    const handleMarkdownClick = (event: Event) => {
        const seconds = getTimestampSeconds(event.target, event.currentTarget);
        if (seconds !== null) {
            event.preventDefault();
            event.stopPropagation();
            jump(seconds);
        }
    };

    const handleMarkdownKey = (event: KeyboardEvent) => {
        if (getTimestampSeconds(event.target, event.currentTarget) !== null) event.stopPropagation();
    };

    const renderMarkdown = (text: string) => guard([text, currentLang], () => unsafeHTML(renderSafeMarkdown(text, currentLang)));

    const emptyState = () => {
        if (data.status === "loading") {
            return html`
                <div class="empty-state">
                    <div class="bili-loading">
                        <svg class="circular" viewBox="25 25 50 50">
                            <circle class="path" cx="50" cy="50" r="20" fill="none" stroke-width="4" stroke-miterlimit="10"></circle>
                        </svg>
                        <p>${currentLang === "zh" ? "正在加载字幕..." : "Loading captions..."}</p>
                    </div>
                </div>
            `;
        }

        if (data.status === "error") {
            return html`
                <div class="empty-state error-state">
                    <svg viewBox="0 0 24 24" width="32" height="32" stroke="#ff6666" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
                    <p class="error-copy">${data.errorMessage ?? (currentLang === "zh" ? "加载字幕失败" : "Failed to load captions")}</p>
                </div>
            `;
        }

        if (data.source !== "none") {
            return html``;
        }

        return html`
            <div class="empty-state">
                <svg viewBox="0 0 48 48" width="64" height="64" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M10 8H38C39.1046 8 40 8.89543 40 10V38C40 39.1046 39.1046 40 38 40H10C8.89543 40 8 39.1046 8 38V10C8 8.89543 8.89543 8 10 8Z" fill="#F4F5F7" stroke="#E3E5E7" stroke-width="2"/>
                    <path d="M16 20H32" stroke="#C9CCD0" stroke-width="2" stroke-linecap="round"/>
                    <path d="M16 28H26" stroke="#C9CCD0" stroke-width="2" stroke-linecap="round"/>
                </svg>
                <p>${currentLang === "zh" ? "当前视频没有可用字幕" : "No captions available for this video"}</p>
            </div>
        `;
    };

    const renderMetaBar = () => {
        const transcript = data.transcript;
        const count = transcript ? transcript.length : 0;

        let sourceLabel = "未知";
        if (currentLang === "zh") {
            sourceLabel = data.source === "none" ? "未知" : "字幕";
        } else {
            sourceLabel = data.source === "none" ? "Unknown" : "Captions";
        }

        const hasSubtitles = data.availableSubtitles && data.availableSubtitles.length > 0;
        const selectedSubtitleUrl = subtitleSelectionState.pendingSubtitleUrl ?? data.subtitleUrl ?? "";

        return html`
            <div class="meta-bar">
                <div class="meta-info">
                    ${currentLang === "zh" ? "来源：" : "Source: "}${sourceLabel}
                    <span class="meta-divider">|</span>
                    ${currentLang === "zh" ? "共" : "Total"} ${count} ${currentLang === "zh" ? "条" : "lines"}
                </div>

                ${hasSubtitles ? html`
                    <div class="lang-selector">
                        <select
                            class="lang-select"
                            title="${currentLang === "zh" ? "切换语言" : "Switch Language"}"
                            .value=${selectedSubtitleUrl}
                            @change=${(event: Event) => {
                                const target = event.target as HTMLSelectElement;
                                onSubtitleLanguageChange?.(target.value);
                            }}
                        >
                            ${data.availableSubtitles!.map((subtitle) => html`
                                <option
                                    .value=${subtitle.subtitle_url}
                                    .selected=${subtitle.subtitle_url === selectedSubtitleUrl}
                                >
                                    ${subtitle.lan_doc}
                                </option>
                            `)}
                        </select>
                        <svg class="lang-arrow" viewBox="0 0 24 24" width="12" height="12" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round">
                            <polyline points="6 9 12 15 18 9"></polyline>
                        </svg>
                    </div>
                    ${subtitleSelectionState.subtitleError ? html`
                        <span class="subtitle-error" role="status">${subtitleSelectionState.subtitleError}</span>
                    ` : nothing}
                ` : ""}
            </div>
        `;
    };

    const renderTranscriptList = () => {
        const transcript = data.transcript;
        if (data.status !== "ready" || !transcript || transcript.length === 0) return emptyState();

        return html`
            ${renderMetaBar()}
            <div class="list">
                ${transcript.map((line) => html`
                    <button class="line" @click=${() => jump(line.from)}>
                        <span class="t">${fmt(line.from)}</span>
                        <span class="c">${line.content}</span>
                    </button>
                `)}
            </div>
        `;
    };

    const renderDisabledGeneration = () => html`
        <div class="empty-state">
            <p>${currentLang === "zh" ? "AI 生成已关闭" : "AI generation is disabled"}</p>
            <button class="retry-btn" @click=${onSettingsClick}>
                ${currentLang === "zh" ? "打开设置" : "Open Settings"}
            </button>
        </div>
    `;

    const renderUnavailableSettings = () => html`
        <div class="empty-state">
            <p>${uiOptions.settingsStatus === "error"
                ? (currentLang === "zh" ? "扩展设置暂时不可用" : "Extension settings are unavailable.")
                : (currentLang === "zh" ? "正在加载扩展设置…" : "Loading extension settings...")}</p>
            ${uiOptions.settingsStatus === "error" ? html`
                <button class="retry-btn" @click=${onSettingsClick}>
                    ${currentLang === "zh" ? "打开设置" : "Open Settings"}
                </button>
            ` : nothing}
        </div>
    `;

    const renderGenerationView = (loadingText: string, description?: string) => {
        if (!settingsReadable) {
            return renderUnavailableSettings();
        }

        if (data.status !== "ready") {
            return emptyState();
        }

        if (!generationEnabled) {
            return renderDisabledGeneration();
        }

        if (!data.transcript || data.transcript.length === 0) {
            return emptyState();
        }

        if (generationState?.isGenerating && generationState.text) {
            return html`
                <div class="generation-container">
                    <div class="generation-header">
                        ${description ? html`<p class="generation-description">${description}</p>` : nothing}
                        <span class="streaming-indicator">
                            <span class="streaming-dot"></span>
                            ${currentLang === "zh" ? "生成中" : "Generating"}
                        </span>
                    </div>
                    <div class="generation-desc markdown-body" @click=${handleMarkdownClick} @keydown=${handleMarkdownKey} @keyup=${handleMarkdownKey}>
                        ${renderMarkdown(generationState.text)}
                    </div>
                </div>
            `;
        }

        if (generationState?.isGenerating) {
            return html`
                <div class="generation-container loading-state">
                    <div class="bili-loading">
                        <svg class="circular" viewBox="25 25 50 50">
                            <circle class="path" cx="50" cy="50" r="20" fill="none" stroke-width="4" stroke-miterlimit="10"></circle>
                        </svg>
                        <p>${loadingText}</p>
                    </div>
                </div>
            `;
        }

        if (generationState?.error) {
            return html`
                <div class="generation-container error-state">
                    <svg viewBox="0 0 24 24" width="32" height="32" stroke="#ff6666" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round" style="margin-bottom: 8px;"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
                    <p class="error-copy">${generationState.error}</p>
                    <button class="retry-btn" ?disabled=${!settingsReady} @click=${generationState.onRetry}>
                        ${currentLang === "zh" ? "重试" : "Retry"}
                    </button>
                </div>
            `;
        }

        if (generationState?.text) {
            return html`
                <div class="generation-container">
                    ${description ? html`<div class="generation-header">
                        <p class="generation-description">${description}</p>
                        <button class="regenerate-btn" ?disabled=${!settingsReady} @click=${generationState.onRetry} title="${currentLang === "zh" ? "基于当前字幕重新生成" : "Regenerate with current captions"}">
                            <svg viewBox="0 0 24 24" width="12" height="12" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M21 2v6h-6"></path><path d="M3 12a9 9 0 0 1 15-6.7L21 8"></path><path d="M3 22v-6h6"></path><path d="M21 12a9 9 0 0 1-15 6.7L3 16"></path></svg>
                            ${currentLang === "zh" ? "重新生成" : "Regenerate"}
                        </button>
                    </div>` : nothing}
                    <div class="generation-desc markdown-body" @click=${handleMarkdownClick} @keydown=${handleMarkdownKey} @keyup=${handleMarkdownKey}>
                        ${renderMarkdown(generationState.text)}
                    </div>
                </div>
            `;
        }

        return emptyState();
    };

    const renderSummaryFocus = () => {
        if (!summaryFocus || !settingsReadable || !generationEnabled || data.status !== "ready" || !data.transcript?.length) {
            return nothing;
        }
        const overLimit = summaryFocus.draft.length > MAX_GENERATION_FOCUS_LENGTH;
        const hasFocus = summaryFocus.draft.trim().length > 0;
        const hasResult = generationState?.isGenerating || generationState?.text || generationState?.error;
        const changed = hasResult && summaryFocus.draft.trim() !== summaryFocus.submitted;
        return html`
            <div class="summary-focus-bar" ?hidden=${summaryFocus.isOpen}>
                <span class="summary-context" title=${summaryFocus.submitted}>${summaryFocus.submitted
                    ? (currentLang === "zh" ? `关注：${summaryFocus.submitted}` : `Focus: ${summaryFocus.submitted}`)
                    : (currentLang === "zh" ? "整个视频" : "Whole video")}</span>
                ${changed ? html`<span class="draft-indicator" title=${currentLang === "zh" ? "有未提交的关注点修改" : "Unsubmitted focus changes"}>•</span>` : nothing}
                <button type="button" class="summary-focus-toggle text-action" aria-expanded="false" aria-controls="summary-focus-editor"
                    @click=${() => summaryFocus.onOpenChange(true)}>${currentLang === "zh" ? (summaryFocus.submitted ? "修改" : "添加关注点") : (summaryFocus.submitted ? "Edit" : "Add focus")}</button>
                <button type="button" class="icon-btn summary-refresh" ?disabled=${!settingsReady || generationState?.isGenerating}
                    @click=${generationState?.onRetry} title=${currentLang === "zh" ? "重新生成总结" : "Regenerate summary"}
                    aria-label=${currentLang === "zh" ? "重新生成总结" : "Regenerate summary"}>
                    <svg aria-hidden="true" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 7v5h-5M4 17v-5h5"/><path d="M6.2 6.2A8 8 0 0 1 20 12M4 12a8 8 0 0 0 13.8 5.8"/></svg>
                </button>
            </div>
            <form id="summary-focus-editor" class="summary-focus" ?hidden=${!summaryFocus.isOpen} @submit=${(event: Event) => {
                event.preventDefault();
                event.stopPropagation();
                summaryFocus.onSubmit();
            }}>
                <div class="summary-focus-label">
                    <label for="summary-focus-input">${currentLang === "zh" ? "你想重点了解什么？（选填）" : "What would you like to focus on? (optional)"}</label>
                    <button type="button" class="text-action" aria-expanded="true" aria-controls="summary-focus-editor"
                        @click=${() => summaryFocus.onOpenChange(false)}>${currentLang === "zh" ? "收起" : "Hide"}</button>
                </div>
                <div class="focus-composer">
                <textarea id="summary-focus-input" rows="2" maxlength=${MAX_GENERATION_FOCUS_LENGTH}
                    .value=${live(summaryFocus.draft)} aria-describedby="summary-focus-hint" aria-invalid=${overLimit ? "true" : "false"}
                    placeholder=${currentLang === "zh" ? "留空总结整个视频，或输入问题 / 关键词" : "Leave blank for the whole video, or enter a question"}
                    @keydown=${(event: KeyboardEvent) => event.stopPropagation()}
                    @keyup=${(event: KeyboardEvent) => event.stopPropagation()}
                    @keypress=${(event: KeyboardEvent) => event.stopPropagation()}
                    @input=${(event: Event) => summaryFocus.onChange((event.target as HTMLTextAreaElement).value)}></textarea>
                    <button type="submit" class="summary-submit" aria-label=${hasFocus
                        ? (currentLang === "zh" ? "按关注点总结" : "Summarize focus")
                        : (currentLang === "zh" ? "总结视频" : "Summarize video")}
                        ?disabled=${!settingsReady || overLimit || (generationState?.isGenerating && !changed)}>${currentLang === "zh" ? "总结" : "Summarize"}</button>
                </div>
                <span id="summary-focus-hint" class=${overLimit ? "focus-error" : "sr-only"}>${overLimit
                        ? (currentLang === "zh" ? `最多 ${MAX_GENERATION_FOCUS_LENGTH} 个字符` : `Maximum ${MAX_GENERATION_FOCUS_LENGTH} characters`)
                        : (currentLang === "zh" ? "留空总结整个视频，关注点仅用于当前视频。" : "Leave blank for the whole video. Focus applies only to this video.")}</span>
                ${changed ? html`<p class="summary-draft-hint">${currentLang === "zh" ? "关注点已修改，点击按钮后生效。" : "Focus changed. Submit to update the summary."}
                    <span class="editing-summary-context">${currentLang === "zh" ? "当前结果：" : "Current result: "}${summaryFocus.submitted || (currentLang === "zh" ? "整个视频" : "Whole video")}</span>
                </p>` : nothing}
            </form>
        `;
    };

    const renderOverviewView = () => html`
        ${renderSummaryFocus()}
        ${renderGenerationView(
            currentLang === "zh" ? "正在整理视频中的重要信息..." : "Summarizing the video...",
        )}
    `;

    const renderIntensiveView = () => renderGenerationView(
        currentLang === "zh" ? "正在整理阅读稿..." : "Preparing the reading version...",
        currentLang === "zh" ? "去掉口水话，保留过程与细节" : "Remove spoken filler; keep the reasoning and details",
    );

    const renderNoteDrawer = () => {
        if (!noteState?.isOpen) {
            return "";
        }

        const noteBody = () => {
            if (!settingsReadable) {
                return renderUnavailableSettings();
            }

            if (!generationEnabled) {
                return renderDisabledGeneration();
            }

            if (noteState.isGenerating && noteState.text) {
                return html`
                    <div class="note-status-row">
                        <span class="streaming-indicator"><span class="streaming-dot"></span>${currentLang === "zh" ? "生成中" : "Generating"}</span>
                    </div>
                    <div class="note-preview markdown-body" @click=${handleMarkdownClick} @keydown=${handleMarkdownKey} @keyup=${handleMarkdownKey}>${renderMarkdown(noteState.text)}</div>
                `;
            }

            if (noteState.isGenerating) {
                return html`
                    <div class="note-loading">
                        <div class="bili-loading">
                            <svg class="circular" viewBox="25 25 50 50">
                                <circle class="path" cx="50" cy="50" r="20" fill="none" stroke-width="4" stroke-miterlimit="10"></circle>
                            </svg>
                            <p>${currentLang === "zh" ? "正在生成 Markdown Note..." : "Generating Markdown Note..."}</p>
                        </div>
                    </div>
                `;
            }

            if (noteState.error) {
                return html`
                    <div class="note-loading">
                        <p class="error-copy">${noteState.error}</p>
                        <button class="retry-btn" ?disabled=${!settingsReady} @click=${noteState.onRetry}>${currentLang === "zh" ? "重试" : "Retry"}</button>
                    </div>
                `;
            }

            if (noteState.text) {
                return html`
                    <div class="note-actions">
                        <button class="note-action-btn primary" ?disabled=${!settingsReady} @click=${(event: Event) => invokeAction(event, noteState.onCopy)}>${currentLang === "zh" ? "复制 Markdown" : "Copy Markdown"}</button>
                        <button class="note-action-btn" ?disabled=${!settingsReady} @click=${(event: Event) => invokeAction(event, noteState.onDownload)}>${currentLang === "zh" ? "下载 .md" : "Download .md"}</button>
                    </div>
                    <div class="note-preview markdown-body" @click=${handleMarkdownClick} @keydown=${handleMarkdownKey} @keyup=${handleMarkdownKey}>${renderMarkdown(noteState.text)}</div>
                `;
            }

            return html`
                <div class="note-loading">
                    <button class="retry-btn" ?disabled=${!settingsReady} @click=${noteState.onRetry}>${currentLang === "zh" ? "生成 Note" : "Generate Note"}</button>
                </div>
            `;
        };

        return html`
            <section class="note-drawer">
                <div class="note-header">
                    <h3>${currentLang === "zh" ? "Markdown Note" : "Markdown Note"}</h3>
                    <button
                        type="button"
                        class="note-close"
                        @click=${noteState.onClose}
                        title="${currentLang === "zh" ? "关闭 Markdown Note" : "Close Markdown Note"}"
                        aria-label="${currentLang === "zh" ? "关闭 Markdown Note" : "Close Markdown Note"}"
                    >
                        <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                    </button>
                </div>
                ${noteBody()}
            </section>
        `;
    };

    const content = () => {
        switch (mode) {
            case "overview": return renderOverviewView();
            case "intensive": return renderIntensiveView();
            case "original": return renderTranscriptList();
        }
    };

    const renderSettingsStatus = () => {
        if (uiOptions.settingsStatus === "pending") {
            return html`
                <div class="settings-status pending" role="status">
                    ${currentLang === "zh" ? "正在加载扩展设置…" : "Loading extension settings..."}
                </div>
            `;
        }

        if (uiOptions.settingsStatus === "error") {
            return html`
                <div class="settings-status error" role="alert">
                    ${uiOptions.settingsError
                        || (currentLang === "zh" ? "扩展设置暂时不可用" : "Extension settings are unavailable.")}
                </div>
            `;
        }

        return nothing;
    };

    const renderActionFeedback = () => {
        const feedback = uiOptions.actionFeedback;
        if (!feedback) return nothing;
        const message = feedback.action === "copy"
            ? (feedback.status === "success"
                ? (currentLang === "zh" ? "已复制" : "Copied")
                : (currentLang === "zh" ? "复制失败，请重试" : "Copy failed. Please try again."))
            : (feedback.status === "success"
                ? (currentLang === "zh" ? "已开始下载" : "Download started")
                : (currentLang === "zh" ? "下载失败，请重试" : "Download failed. Please try again."));

        return html`
            <div
                class="action-feedback ${feedback.status}"
                role=${feedback.status === "error" ? "alert" : "status"}
            >${message}</div>
        `;
    };

    return html`
        <div class="panel ${isCollapsed ? "collapsed" : ""} ${isMenuOpen ? "menu-open" : ""}">
            <header class="header">
                <button
                    type="button"
                    class="title-area"
                    title=${collapseLabel}
                    aria-label=${collapseLabel}
                    aria-expanded=${String(!isCollapsed)}
                    @click=${toggleCollapse}
                >
                    <span class="title">${currentLang === "zh" ? "可读字幕" : "Readable Captions"}</span>
                    <span class="sub-title">${currentLang === "zh" ? "Readable Captions" : ""}</span>
                </button>

                <div class="actions">
                    <button type="button" class="icon-btn" ?disabled=${!settingsReady} title="${currentLang === "zh" ? "下载当前内容" : "Download current content"}" aria-label="${currentLang === "zh" ? "下载当前内容" : "Download current content"}" @click=${(event: Event) => invokeAction(event, onDownload)}>
                        <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
                    </button>
                    <button type="button" class="icon-btn" ?disabled=${!settingsReady} title="${currentLang === "zh" ? "复制当前内容" : "Copy current content"}" aria-label="${currentLang === "zh" ? "复制当前内容" : "Copy current content"}" @click=${(event: Event) => invokeAction(event, onCopy)}>
                        <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
                    </button>

                    <div class="more-actions-wrapper">
                        <button type="button" class="icon-btn ${isMenuOpen ? "active" : ""}" title="${currentLang === "zh" ? "更多" : "More"}" aria-label="${currentLang === "zh" ? "更多" : "More"}" aria-expanded=${String(isMenuOpen)} aria-controls="rc-overflow-menu" @click=${toggleMenu}>
                            <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="1"></circle><circle cx="19" cy="12" r="1"></circle><circle cx="5" cy="12" r="1"></circle></svg>
                        </button>

                        ${isMenuOpen ? html`
                            <div class="menu-overlay" @click=${closeMenu}></div>
                            <div id="rc-overflow-menu" class="overflow-menu">
                                <button type="button" class="overflow-item" ?disabled=${!settingsReady} @click=${handleNoteClick}>
                                    <svg class="overflow-item-icon" viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><line x1="10" y1="9" x2="8" y2="9"></line></svg>
                                    <span class="overflow-item-label">${currentLang === "zh" ? "导出 Markdown Note" : "Export Markdown Note"}</span>
                                </button>
                                <button type="button" class="overflow-item" @click=${handleSettingsClick}>
                                    <svg class="overflow-item-icon" viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>
                                    <span class="overflow-item-label">${currentLang === "zh" ? "设置" : "Settings"}</span>
                                </button>
                                <button type="button" class="overflow-item" @click=${handleLangClick}>
                                    <svg class="overflow-item-icon" viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="2" y1="12" x2="22" y2="12"></line><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path></svg>
                                    <span class="overflow-item-label">${currentLang === "zh" ? "语言：中文" : "Lang: English"}</span>
                                </button>
                            </div>
                        ` : ""}
                    </div>
                </div>
            </header>

            ${renderSettingsStatus()}
            ${renderActionFeedback()}

            ${!isCollapsed ? html`
                <nav class="bili-tabs">
                    ${tab("original", currentLang === "zh" ? "原文" : "Original")}
                    ${tab("intensive", currentLang === "zh" ? "阅读稿" : "Reading")}
                    ${tab("overview", currentLang === "zh" ? "总结" : "Summary")}
                </nav>

                <main class="content">${content()}</main>
                ${renderNoteDrawer()}
            ` : ""}
        </div>
    `;
}

export const panelStyles = css`
    ${sharedTheme}

    :host {
        all: initial;
        font-family: -apple-system, BlinkMacSystemFont, "Helvetica Neue", Helvetica, Arial, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
        display: block;
        box-sizing: border-box;
    }

    * {
        box-sizing: border-box;
    }

    button {
        font-family: inherit;
    }

    button:disabled {
        cursor: not-allowed;
        opacity: 0.5;
    }

    .panel {
        height: 540px;
        max-height: 85vh;
        display: flex;
        flex-direction: column;
        border-radius: var(--rc-radius);
        background: var(--rc-surface);
        border: 1px solid var(--rc-line);
        overflow: hidden;
        color: var(--rc-text);
        position: relative;
        box-shadow: 0 2px 8px rgb(24 25 28 / 3%);
    }

    .panel.menu-open {
        overflow: visible;
    }

    .panel.collapsed {
        height: auto;
    }

    .header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 0 16px;
        height: 46px;
        flex-shrink: 0;
    }

    .settings-status {
        flex-shrink: 0;
        padding: 6px 16px;
        border-top: 1px solid #f1f2f3;
        border-bottom: 1px solid #f1f2f3;
        background: var(--rc-surface-muted);
        color: var(--rc-muted);
        font-size: 12px;
        line-height: 1.4;
    }

    .settings-status.error {
        border-color: #ffd7d7;
        background: #fff3f3;
        color: #d03030;
    }

    .action-feedback {
        flex-shrink: 0;
        padding: 6px 16px;
        border-top: 1px solid #d9f0de;
        border-bottom: 1px solid #d9f0de;
        background: #f1fbf3;
        color: #2b7a3d;
        font-size: 12px;
        line-height: 1.4;
    }

    .action-feedback.error {
        border-color: #ffd7d7;
        background: #fff3f3;
        color: #d03030;
    }

    .title-area {
        cursor: pointer;
        user-select: none;
        display: flex;
        align-items: baseline;
        gap: 8px;
        flex: 1;
        border: none;
        padding: 0;
        background: transparent;
        color: inherit;
        font: inherit;
        text-align: left;
    }

    .title-area:focus-visible {
        outline: 2px solid var(--rc-accent-strong);
        outline-offset: 2px;
        border-radius: 4px;
    }

    .title {
        font-size: 15px;
        font-weight: 600;
        color: var(--rc-text);
    }

    .sub-title {
        font-size: 12px;
        color: #bcc0c5;
        font-weight: 400;
    }

    .actions {
        display: flex;
        align-items: center;
        gap: 4px;
        position: relative;
    }

    .icon-btn {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 28px;
        height: 28px;
        border-radius: 4px;
        border: none;
        background: transparent;
        color: var(--rc-subtle);
        cursor: pointer;
        transition: all 0.2s;
    }

    .icon-btn:hover {
        background: var(--rc-surface-muted);
        color: var(--rc-text);
    }

    .icon-btn.active {
        background: var(--rc-line);
        color: var(--rc-text);
    }

    .more-actions-wrapper {
        position: relative;
    }

    .menu-overlay {
        position: fixed;
        top: 0;
        left: 0;
        width: 100vw;
        height: 100vh;
        z-index: 90;
        cursor: default;
    }

    .overflow-menu {
        position: absolute;
        top: calc(100% + 6px);
        right: 0;
        width: 190px;
        padding: 6px;
        border: 1px solid var(--rc-line);
        border-radius: 8px;
        background: var(--rc-surface);
        box-shadow: 0 6px 20px rgba(0, 0, 0, 0.06);
        z-index: 100;
        display: flex;
        flex-direction: column;
        gap: 2px;
    }

    .overflow-item {
        display: flex;
        align-items: center;
        gap: 8px;
        width: 100%;
        border: none;
        border-radius: 6px;
        background: transparent;
        color: var(--rc-text);
        cursor: pointer;
        font-size: 13px;
        line-height: 1.4;
        min-height: 34px;
        padding: 6px 10px;
        text-align: left;
        transition: background-color 0.2s, color 0.2s;
    }

    .overflow-item-icon {
        flex: 0 0 auto;
        color: var(--rc-subtle);
        transition: color 0.2s;
    }

    .overflow-item-label {
        flex: 1 1 auto;
        white-space: nowrap;
    }

    .overflow-item:hover,
    .overflow-item:focus-visible {
        background: var(--rc-surface-muted);
        color: var(--rc-accent);
        outline: none;
    }

    .overflow-item:hover .overflow-item-icon,
    .overflow-item:focus-visible .overflow-item-icon {
        color: var(--rc-accent);
    }

    .bili-tabs {
        display: flex;
        padding: 0 8px;
        border-bottom: 1px solid var(--rc-line);
        flex-shrink: 0;
    }

    .bili-tabs .tab {
        flex: 1;
        text-align: center;
        background: transparent;
        border: none;
        padding: 10px 0;
        font-size: 14px;
        font-family: inherit;
        white-space: nowrap;
        color: var(--rc-muted);
        cursor: pointer;
        position: relative;
        border-radius: 4px 4px 0 0;
        transition: color 0.2s, background-color 0.2s;
    }

    .bili-tabs .tab:hover {
        color: var(--rc-text);
        background: var(--rc-surface-muted);
    }

    .bili-tabs .tab.active {
        color: var(--rc-accent-strong);
        font-weight: 500;
    }

    .bili-tabs .tab.active::after {
        content: "";
        position: absolute;
        bottom: -1px;
        left: 50%;
        transform: translateX(-50%);
        width: 28px;
        height: 2px;
        background: var(--rc-accent);
        border-radius: 2px;
        transition: width 0.3s ease;
    }

    .content {
        padding: 14px 16px 18px;
        overflow-y: auto;
        flex: 1;
        display: flex;
        flex-direction: column;
    }

    .content::-webkit-scrollbar,
    .note-preview::-webkit-scrollbar {
        width: 6px;
    }

    .content::-webkit-scrollbar-track,
    .note-preview::-webkit-scrollbar-track {
        background: transparent;
    }

    .content::-webkit-scrollbar-thumb,
    .note-preview::-webkit-scrollbar-thumb {
        background: var(--rc-line);
        border-radius: 3px;
    }

    .meta-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 4px 4px 10px 4px;
        margin-bottom: 8px;
        border-bottom: 1px solid #f1f2f3;
        gap: 10px;
    }

    .meta-info {
        font-size: 11px;
        color: var(--rc-subtle);
        opacity: 0.8;
    }

    .meta-divider {
        margin: 0 6px;
        color: var(--rc-line);
    }

    .lang-selector {
        position: relative;
        display: flex;
        align-items: center;
    }

    .lang-select {
        appearance: none;
        -webkit-appearance: none;
        background: transparent;
        border: 1px solid var(--rc-line);
        border-radius: 4px;
        padding: 2px 20px 2px 8px;
        font-size: 12px;
        font-family: inherit;
        color: var(--rc-muted);
        cursor: pointer;
        outline: none;
        transition: all 0.2s;
    }

    .lang-select:hover {
        border-color: var(--rc-accent);
        color: var(--rc-accent);
    }

    .lang-arrow {
        position: absolute;
        right: 6px;
        pointer-events: none;
        color: var(--rc-subtle);
    }

    .list {
        display: flex;
        flex-direction: column;
        gap: 2px;
    }

    .line {
        text-align: left;
        border: none;
        border-radius: 4px;
        padding: 10px 12px;
        background: transparent;
        cursor: pointer;
        display: flex;
        gap: 16px;
        align-items: baseline;
        transition: background-color 0.2s;
    }

    .line:hover {
        background: var(--rc-surface-muted);
    }

    .t {
        display: inline-block;
        min-width: 38px;
        font-size: 11px;
        font-weight: 400;
        color: var(--rc-subtle);
        font-variant-numeric: tabular-nums;
        flex: 0 0 auto;
        transition: color 0.2s;
    }

    .line:hover .t {
        color: var(--rc-accent);
    }

    .c {
        flex: 1 1 auto;
        color: var(--rc-text);
        font-size: 14px;
        line-height: 1.8;
    }

    .generation-container {
        display: flex;
        flex-direction: column;
        gap: 12px;
        padding: 0;
        min-width: 0;
    }

    .summary-focus {
        display: flex;
        flex-direction: column;
        gap: 8px;
        margin: 0 0 16px;
        font-size: 12px;
        color: var(--rc-muted);
    }

    .summary-focus label {
        color: var(--rc-text);
        font-weight: 500;
    }

    .summary-focus[hidden],
    .summary-focus-bar[hidden] { display: none; }

    .summary-focus-label,
    .summary-focus-bar {
        display: flex;
        align-items: center;
        gap: 8px;
    }

    .summary-focus-label { justify-content: space-between; }

    .summary-focus-bar {
        padding-bottom: 10px;
        margin-bottom: 16px;
        border-bottom: 1px solid var(--rc-line);
    }

    .text-action {
        flex-shrink: 0;
        border: 0;
        border-radius: 4px;
        background: transparent;
        color: var(--rc-accent-strong);
        font: inherit;
        font-size: 12px;
        padding: 4px;
        cursor: pointer;
    }

    .text-action:hover { background: var(--rc-accent-soft); }
    .draft-indicator { color: #a16600; }

    .focus-composer {
        display: flex;
        align-items: flex-end;
        border: 1px solid var(--rc-line);
        border-radius: var(--rc-radius);
        background: var(--rc-surface-muted);
    }

    .focus-composer:focus-within {
        border-color: var(--rc-accent);
        background: var(--rc-surface);
    }

    .summary-focus textarea {
        box-sizing: border-box;
        width: 0;
        flex: 1 1 auto;
        min-width: 0;
        min-height: 60px;
        max-height: 144px;
        resize: vertical;
        border: 0;
        border-radius: var(--rc-radius);
        padding: 10px;
        font: inherit;
        font-size: 13px;
        line-height: 1.6;
        color: var(--rc-text);
        background: transparent;
    }

    .summary-focus textarea:focus-visible { outline: none; }

    .text-action:focus-visible,
    .icon-btn:focus-visible,
    .summary-submit:focus-visible,
    .timestamp-link:focus-visible {
        outline: 2px solid var(--rc-accent-strong);
        outline-offset: 2px;
    }

    .summary-submit {
        flex: 0 0 auto;
        border: 1px solid transparent;
        border-radius: 6px;
        padding: 7px 12px;
        margin: 8px;
        background: var(--rc-accent-soft);
        color: var(--rc-accent-strong);
        font: inherit;
        font-weight: 500;
        cursor: pointer;
    }

    .summary-submit:hover:not(:disabled) { border-color: var(--rc-accent); }

    .summary-submit:disabled {
        opacity: 0.5;
        cursor: not-allowed;
    }

    .summary-focus .focus-error { color: #c52b2b; }
    .summary-draft-hint { margin: 0; }
    .editing-summary-context { display: block; overflow-wrap: anywhere; }

    .sr-only {
        position: absolute;
        width: 1px;
        height: 1px;
        padding: 0;
        margin: -1px;
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
    }

    .summary-context {
        margin: 0;
        flex: 1;
        min-width: 0;
        color: var(--rc-muted);
        font-size: 12px;
        line-height: 1.5;
        overflow-wrap: anywhere;
        display: -webkit-box;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 1;
        overflow: hidden;
    }

    .generation-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        margin-bottom: 12px;
    }

    .generation-description {
        margin: 0;
        font-size: 12px;
        line-height: 1.6;
        color: var(--rc-muted);
    }

    .generation-desc {
        color: var(--rc-text);
        font-size: 14px;
        line-height: 1.8;
    }

    .markdown-body { overflow-wrap: anywhere; }

    .markdown-body h1,
    .markdown-body h2,
    .markdown-body h3,
    .markdown-body h4 {
        margin: 20px 0 10px;
        font-weight: 600;
        font-size: 14px;
        color: var(--rc-text);
    }

    .markdown-body h1 { font-size: 16px; }
    .markdown-body h2 { font-size: 15px; }

    .markdown-body h1:first-child,
    .markdown-body h2:first-child,
    .markdown-body h3:first-child,
    .markdown-body h4:first-child {
        margin-top: 0;
    }

    .markdown-body p {
        margin: 0 0 12px;
        font-size: 14px;
        line-height: 1.8;
    }

    .markdown-body p:last-child {
        margin-bottom: 0;
    }

    .markdown-body ul,
    .markdown-body ol {
        margin: 0 0 16px;
        padding-left: 20px;
    }

    .markdown-body li {
        margin-bottom: 8px;
    }

    .markdown-body strong {
        font-weight: 600;
        color: var(--rc-text);
    }

    .markdown-body blockquote {
        margin: 0 0 12px;
        padding-left: 12px;
        border-left: 4px solid var(--rc-line);
        color: var(--rc-muted);
    }

    .markdown-body code {
        font-family: monospace;
        background-color: var(--rc-surface-muted);
        padding: 2px 4px;
        border-radius: 4px;
        font-size: 12px;
    }

    .markdown-body a,
    .markdown-body a:visited {
        color: var(--rc-accent-strong);
        text-decoration: underline;
        text-underline-offset: 3px;
    }

    .markdown-body pre {
        overflow-x: auto;
        padding: 12px;
        background: var(--rc-surface-muted);
        border-radius: 6px;
    }

    .markdown-body pre code { padding: 0; background: transparent; }
    .markdown-body table { display: block; max-width: 100%; overflow-x: auto; border-collapse: collapse; }
    .markdown-body th, .markdown-body td { padding: 6px 10px; border: 1px solid var(--rc-line); }

    .timestamp-link {
        display: inline-flex;
        align-items: center;
        vertical-align: baseline;
        padding: 1px 5px;
        margin: 0 2px;
        border: 1px solid transparent;
        border-radius: 4px;
        color: var(--rc-accent-strong);
        background: var(--rc-accent-soft);
        font: inherit;
        font-size: 12px;
        line-height: 1.6;
        font-weight: 500;
        font-variant-numeric: tabular-nums;
        cursor: pointer;
    }

    .timestamp-link:hover { border-color: var(--rc-accent); }

    .empty-state {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        color: var(--rc-subtle);
        font-size: 13px;
        padding: 60px 0;
        gap: 12px;
        text-align: center;
    }

    .loading-state,
    .error-state {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        padding: 0 16px;
        color: var(--rc-subtle);
        font-size: 13px;
        flex: 1;
        min-height: 260px;
    }

    .bili-loading {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 12px;
    }

    .bili-loading .circular {
        width: 36px;
        height: 36px;
        animation: rotate 2s linear infinite;
    }

    .bili-loading .path {
        stroke: var(--rc-accent);
        stroke-dasharray: 1, 200;
        stroke-dashoffset: 0;
        animation: dash 1.5s ease-in-out infinite;
        stroke-linecap: round;
    }

    @keyframes rotate {
        100% { transform: rotate(360deg); }
    }

    @keyframes dash {
        0% { stroke-dasharray: 1, 200; stroke-dashoffset: 0; }
        50% { stroke-dasharray: 89, 200; stroke-dashoffset: -35px; }
        100% { stroke-dasharray: 89, 200; stroke-dashoffset: -124px; }
    }

    .retry-btn {
        background: var(--rc-accent-strong);
        color: #fff;
        border: none;
        border-radius: 4px;
        padding: 6px 16px;
        font-size: 13px;
        cursor: pointer;
        transition: background 0.2s;
    }

    .retry-btn:hover {
        background: #00658b;
    }

    .regenerate-btn {
        display: flex;
        align-items: center;
        gap: 4px;
        background: transparent;
        color: var(--rc-subtle);
        border: none;
        border-radius: 4px;
        padding: 4px 8px;
        font-size: 12px;
        cursor: pointer;
        transition: all 0.2s;
        flex: 0 0 auto;
    }

    .regenerate-btn:hover {
        background: var(--rc-surface-muted);
        color: var(--rc-accent);
    }

    .streaming-indicator {
        display: flex;
        align-items: center;
        gap: 6px;
        font-size: 12px;
        color: var(--rc-accent);
        user-select: none;
        flex: 0 0 auto;
    }

    .streaming-dot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: var(--rc-accent);
        animation: pulse 1.2s ease-in-out infinite;
    }

    @keyframes pulse {
        0%, 100% { opacity: 0.3; transform: scale(0.8); }
        50% { opacity: 1; transform: scale(1.2); }
    }

    .error-copy {
        text-align: center;
        margin: 0 0 16px 0;
        color: var(--rc-text);
        font-size: 13px;
        line-height: 1.5;
    }

    .note-drawer {
        position: absolute;
        top: 92px;
        right: 12px;
        bottom: 12px;
        left: 12px;
        z-index: 80;
        display: flex;
        flex-direction: column;
        border: 1px solid var(--rc-line);
        border-radius: 8px;
        background: var(--rc-surface);
        box-shadow: 0 6px 20px rgba(0, 0, 0, 0.06);
        overflow: hidden;
    }

    .note-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        height: 44px;
        padding: 0 12px 0 14px;
        border-bottom: 1px solid var(--rc-line);
        flex: 0 0 auto;
    }

    .note-header h3 {
        margin: 0;
        font-size: 14px;
        font-weight: 600;
        color: var(--rc-text);
    }

    .note-close {
        width: 28px;
        height: 28px;
        display: flex;
        align-items: center;
        justify-content: center;
        border: none;
        border-radius: 4px;
        background: transparent;
        color: var(--rc-subtle);
        cursor: pointer;
    }

    .note-close:hover {
        background: var(--rc-surface-muted);
        color: var(--rc-text);
    }

    .note-actions {
        display: flex;
        gap: 8px;
        padding: 12px 14px;
        border-bottom: 1px solid #f0f1f3;
        flex: 0 0 auto;
    }

    .note-action-btn {
        border: 1px solid var(--rc-line);
        border-radius: 4px;
        background: var(--rc-surface);
        color: var(--rc-muted);
        cursor: pointer;
        font-size: 13px;
        padding: 6px 12px;
    }

    .note-action-btn.primary {
        border-color: var(--rc-accent-strong);
        background: var(--rc-accent-strong);
        color: var(--rc-surface);
    }

    .note-action-btn:hover {
        border-color: var(--rc-accent);
        color: var(--rc-accent);
    }

    .note-action-btn.primary:hover {
        background: #00658b;
        color: var(--rc-surface);
    }

    .note-preview {
        padding: 14px;
        overflow-y: auto;
        font-size: 14px;
        line-height: 1.8;
        flex: 1;
    }

    .note-loading {
        flex: 1;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        padding: 24px;
        color: var(--rc-subtle);
        font-size: 13px;
    }

    .note-status-row {
        padding: 10px 14px;
        border-bottom: 1px solid #f0f1f3;
    }
`;

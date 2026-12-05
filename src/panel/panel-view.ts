import { css, html, nothing } from "lit";
import { unsafeHTML } from "lit/directives/unsafe-html.js";
import { live } from "lit/directives/live.js";
import { guard } from "lit/directives/guard.js";
import type { PanelData, SubtitleSelectionUiState } from "./types";
import { MAX_GENERATION_FOCUS_LENGTH } from "../generation/types";
import { getTimestampSeconds, renderSafeMarkdown } from "./markdown";
import { findPlayerVideo } from "./video-sync";
import { sharedTheme } from "../ui/theme";

export type Mode = "overview" | "intensive" | "original";
export type PublicSettingsStatus = "pending" | "ready" | "reconnecting" | "error";
export type PanelAction = "copy" | "download";
export type ActionFeedback =
    | { action: PanelAction; status: "success" | "error" }
    | null;

export type GenerationUiState = {
    isGenerating: boolean;
    isCancelled?: boolean;
    text: string | null;
    error: string | null;
    onRetry: () => void;
    onCancel?: () => void;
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

export type OriginalToolsUiState = {
    searchQuery: string;
    matchCount: number;
    activeMatchPosition: number;
    activeMatchLineIndex: number;
    activeLineIndex: number;
    onSearchChange: (value: string) => void;
    onSearchStep: (delta: -1 | 1) => void;
    onSearchClear: () => void;
    onLocateActive: () => void;
};

export type PanelViewProps = {
    mode: Mode;
    setMode: (mode: Mode, userSelected?: boolean) => void;
    data: PanelData;
    onSettingsClick: () => void;
    currentLang?: "zh" | "en";
    onLangClick?: () => void;
    generationState?: GenerationUiState;
    onCopy?: () => void | Promise<void>;
    onDownload?: () => void | Promise<void>;
    onSubtitleLanguageChange?: (url: string) => void;
    subtitleSelectionState?: SubtitleSelectionUiState;
    uiOptions?: PanelUiOptions;
    noteState?: NoteUiState;
    summaryFocus?: SummaryFocusUiState;
    originalTools?: OriginalToolsUiState;
};

const DEFAULT_SUBTITLE_SELECTION_STATE: SubtitleSelectionUiState = {
    pendingSubtitleUrl: null,
    subtitleError: null,
};

const DEFAULT_PANEL_UI_OPTIONS: PanelUiOptions = {
    generationEnabled: false,
    settingsStatus: "pending",
    settingsError: null,
    actionFeedback: null,
    isCollapsed: false,
    onCollapsedChange: () => undefined,
    isMenuOpen: false,
    onMenuOpenChange: () => undefined,
};

export function panelTemplate(props: PanelViewProps) {
    const {
        mode,
        setMode,
        data,
        onSettingsClick,
        currentLang = "zh",
        onLangClick,
        generationState,
        onCopy,
        onDownload,
        onSubtitleLanguageChange,
        subtitleSelectionState = DEFAULT_SUBTITLE_SELECTION_STATE,
        uiOptions = DEFAULT_PANEL_UI_OPTIONS,
        noteState,
        summaryFocus,
        originalTools,
    } = props;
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
    };

    const toggleMenu = (event: Event) => {
        event.stopPropagation();
        uiOptions.onMenuOpenChange(!isMenuOpen);
    };

    const closeMenu = (event: Event) => {
        event.stopPropagation();
        uiOptions.onMenuOpenChange(false);
    };

    const handleSettingsClick = (event: Event) => {
        event.stopPropagation();
        uiOptions.onMenuOpenChange(false);
        onSettingsClick();
    };

    const handleLangClick = (event: Event) => {
        event.stopPropagation();
        uiOptions.onMenuOpenChange(false);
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
        const video = findPlayerVideo();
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

    const renderHighlightedText = (content: string, normalizedQuery: string) => {
        if (!normalizedQuery) return content;
        const lower = content.toLowerCase();
        const parts: Array<string | ReturnType<typeof html>> = [];
        let start = 0;
        let matchAt = lower.indexOf(normalizedQuery, start);
        while (matchAt !== -1) {
            if (matchAt > start) {
                parts.push(content.slice(start, matchAt));
            }
            parts.push(html`<mark class="search-mark">${content.slice(matchAt, matchAt + normalizedQuery.length)}</mark>`);
            start = matchAt + normalizedQuery.length;
            matchAt = lower.indexOf(normalizedQuery, start);
        }
        if (start < content.length) {
            parts.push(content.slice(start));
        }
        return parts;
    };

    const renderOriginalToolbar = () => {
        if (!originalTools) return nothing;
        const hasQuery = originalTools.searchQuery.trim().length > 0;
        const countLabel = originalTools.matchCount > 0
            ? `${originalTools.activeMatchPosition + 1}/${originalTools.matchCount}`
            : (currentLang === "zh" ? "0 条" : "0");

        return html`
            <div class="transcript-toolbar">
                <div class="search-box">
                    <svg class="search-icon" aria-hidden="true" viewBox="0 0 24 24" width="13" height="13" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                    <input
                        type="search"
                        class="transcript-search-input"
                        .value=${live(originalTools.searchQuery)}
                        placeholder=${currentLang === "zh" ? "搜索字幕..." : "Search captions..."}
                        aria-label=${currentLang === "zh" ? "搜索字幕" : "Search captions"}
                        @input=${(event: Event) => originalTools.onSearchChange((event.target as HTMLInputElement).value)}
                        @keydown=${(event: KeyboardEvent) => {
                            event.stopPropagation();
                            if (event.key === "Enter" && hasQuery) {
                                event.preventDefault();
                                originalTools.onSearchStep(event.shiftKey ? -1 : 1);
                            } else if (event.key === "Escape" && originalTools.searchQuery) {
                                event.preventDefault();
                                originalTools.onSearchClear();
                            }
                        }}
                        @keyup=${(event: KeyboardEvent) => event.stopPropagation()}
                        @keypress=${(event: KeyboardEvent) => event.stopPropagation()}
                    />
                    ${hasQuery ? html`
                        <span class="search-count" role="status">${countLabel}</span>
                        <button
                            type="button"
                            class="toolbar-btn search-prev"
                            ?disabled=${originalTools.matchCount === 0}
                            title=${currentLang === "zh" ? "上一处匹配" : "Previous match"}
                            aria-label=${currentLang === "zh" ? "上一处匹配" : "Previous match"}
                            @click=${() => originalTools.onSearchStep(-1)}
                        >↑</button>
                        <button
                            type="button"
                            class="toolbar-btn search-next"
                            ?disabled=${originalTools.matchCount === 0}
                            title=${currentLang === "zh" ? "下一处匹配" : "Next match"}
                            aria-label=${currentLang === "zh" ? "下一处匹配" : "Next match"}
                            @click=${() => originalTools.onSearchStep(1)}
                        >↓</button>
                        <button
                            type="button"
                            class="toolbar-btn search-clear"
                            title=${currentLang === "zh" ? "清空搜索" : "Clear search"}
                            aria-label=${currentLang === "zh" ? "清空搜索" : "Clear search"}
                            @click=${originalTools.onSearchClear}
                        >×</button>
                    ` : nothing}
                </div>
                ${originalTools.activeLineIndex >= 0 ? html`
                    <button
                        type="button"
                        class="toolbar-btn locate-active-btn"
                        title=${currentLang === "zh" ? "定位到当前播放字幕" : "Jump to current caption"}
                        @click=${originalTools.onLocateActive}
                    >${currentLang === "zh" ? "定位当前" : "Current"}</button>
                ` : nothing}
            </div>
        `;
    };

    const renderTranscriptList = () => {
        const transcript = data.transcript;
        if (data.status !== "ready" || !transcript || transcript.length === 0) return emptyState();

        const normalizedQuery = originalTools?.searchQuery.trim().toLowerCase() ?? "";
        const activeMatchLineIndex = originalTools?.activeMatchLineIndex ?? -1;
        const activeLineIndex = originalTools?.activeLineIndex ?? -1;

        return html`
            ${renderMetaBar()}
            ${renderOriginalToolbar()}
            ${guard([transcript, normalizedQuery, activeMatchLineIndex, activeLineIndex], () => html`
                <div class="list">
                    ${transcript.map((line, index) => html`
                        <button
                            type="button"
                            class="line ${index === activeLineIndex ? "playing" : ""} ${index === activeMatchLineIndex ? "search-current" : ""}"
                            data-line-index=${index}
                            aria-current=${index === activeLineIndex ? "true" : nothing}
                            @click=${() => jump(line.from)}
                        >
                            <span class="t">${fmt(line.from)}</span>
                            <span class="c">${renderHighlightedText(line.content, normalizedQuery)}</span>
                        </button>
                    `)}
                </div>
            `)}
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
                        <div class="generation-status-actions">
                            <span class="streaming-indicator">
                                <span class="streaming-dot"></span>
                                ${currentLang === "zh" ? "生成中" : "Generating"}
                            </span>
                            ${generationState.onCancel ? html`
                                <button type="button" class="cancel-btn" @click=${generationState.onCancel}>
                                    ${currentLang === "zh" ? "停止" : "Stop"}
                                </button>
                            ` : nothing}
                        </div>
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
                        ${generationState.onCancel ? html`
                            <button type="button" class="cancel-btn" @click=${generationState.onCancel}>
                                ${currentLang === "zh" ? "停止生成" : "Stop generating"}
                            </button>
                        ` : nothing}
                    </div>
                </div>
            `;
        }

        if (generationState?.isCancelled) {
            return html`
                <div class="generation-container cancelled-state">
                    <p class="cancelled-copy">${currentLang === "zh" ? "已停止生成" : "Generation stopped"}</p>
                    <button type="button" class="retry-btn" ?disabled=${!settingsReady} @click=${generationState.onRetry}>
                        ${currentLang === "zh" ? "重新生成" : "Regenerate"}
                    </button>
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
                        ${noteState.onCancel ? html`
                            <button type="button" class="cancel-btn" @click=${noteState.onCancel}>
                                ${currentLang === "zh" ? "停止" : "Stop"}
                            </button>
                        ` : nothing}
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
                            ${noteState.onCancel ? html`
                                <button type="button" class="cancel-btn" @click=${noteState.onCancel}>
                                    ${currentLang === "zh" ? "停止生成" : "Stop generating"}
                                </button>
                            ` : nothing}
                        </div>
                    </div>
                `;
            }

            if (noteState.isCancelled) {
                return html`
                    <div class="note-loading">
                        <p class="cancelled-copy">${currentLang === "zh" ? "已停止生成" : "Generation stopped"}</p>
                        <button type="button" class="retry-btn" ?disabled=${!settingsReady} @click=${noteState.onRetry}>${currentLang === "zh" ? "重新生成" : "Regenerate"}</button>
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
                        <button type="button" class="note-action-btn primary" ?disabled=${!settingsReady} @click=${(event: Event) => invokeAction(event, noteState.onCopy)}>${currentLang === "zh" ? "复制 Markdown" : "Copy Markdown"}</button>
                        <button type="button" class="note-action-btn" ?disabled=${!settingsReady} @click=${(event: Event) => invokeAction(event, noteState.onDownload)}>${currentLang === "zh" ? "下载 .md" : "Download .md"}</button>
                        <button type="button" class="note-action-btn" ?disabled=${!settingsReady} @click=${noteState.onRetry}>${currentLang === "zh" ? "重新生成" : "Regenerate"}</button>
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

    const canExportCurrent = (() => {
        if (!settingsReady) return false;
        if (noteState?.isOpen) {
            return !noteState.isGenerating && Boolean(noteState.text);
        }
        if (mode === "original") {
            return data.status === "ready" && Boolean(data.transcript && data.transcript.length > 0);
        }
        return !generationState?.isGenerating && Boolean(generationState?.text);
    })();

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
                    <svg class="collapse-chevron ${isCollapsed ? "collapsed" : ""}" aria-hidden="true" viewBox="0 0 16 16" width="14" height="14" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 6 8 10 12 6"></polyline></svg>
                </button>

                <div class="actions">
                    <button type="button" class="icon-btn" ?disabled=${!canExportCurrent} title="${currentLang === "zh" ? "下载当前内容" : "Download current content"}" aria-label="${currentLang === "zh" ? "下载当前内容" : "Download current content"}" @click=${(event: Event) => invokeAction(event, onDownload)}>
                        <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
                    </button>
                    <button type="button" class="icon-btn" ?disabled=${!canExportCurrent} title="${currentLang === "zh" ? "复制当前内容" : "Copy current content"}" aria-label="${currentLang === "zh" ? "复制当前内容" : "Copy current content"}" @click=${(event: Event) => invokeAction(event, onCopy)}>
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
                                    <svg class="overflow-item-icon" aria-hidden="true" viewBox="0 0 24 24" width="15" height="15" stroke="currentColor" stroke-width="1.85" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><line x1="10" y1="9" x2="8" y2="9"></line></svg>
                                    <span class="overflow-item-label">${currentLang === "zh" ? "导出 Markdown Note" : "Export Markdown Note"}</span>
                                </button>
                                <div class="overflow-divider" role="separator"></div>
                                <button type="button" class="overflow-item" @click=${handleSettingsClick}>
                                    <svg class="overflow-item-icon" aria-hidden="true" viewBox="0 0 24 24" width="15" height="15" stroke="currentColor" stroke-width="1.85" fill="none" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>
                                    <span class="overflow-item-label">${currentLang === "zh" ? "设置" : "Settings"}</span>
                                </button>
                                <button type="button" class="overflow-item" @click=${handleLangClick}>
                                    <svg class="overflow-item-icon" aria-hidden="true" viewBox="0 0 24 24" width="15" height="15" stroke="currentColor" stroke-width="1.85" fill="none" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="2" y1="12" x2="22" y2="12"></line><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path></svg>
                                    <span class="overflow-item-label">${currentLang === "zh" ? "界面语言" : "Language"}</span>
                                    <span class="overflow-item-badge">${currentLang === "zh" ? "中文" : "EN"}</span>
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

                <div class="panel-body">
                    <main class="content">${content()}</main>
                    ${renderNoteDrawer()}
                </div>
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
        display: inline-flex;
        align-items: center;
        gap: 6px;
        flex: 1;
        min-width: 0;
        border: none;
        padding: 4px 2px;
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
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .collapse-chevron {
        flex-shrink: 0;
        color: var(--rc-subtle);
        transition: transform 0.2s ease, color 0.15s ease;
    }

    .title-area:hover .collapse-chevron {
        color: var(--rc-text);
    }

    .collapse-chevron.collapsed {
        transform: rotate(-90deg);
    }

    .actions {
        display: flex;
        align-items: center;
        gap: 4px;
        position: relative;
        flex-shrink: 0;
    }

    .icon-btn {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 28px;
        height: 28px;
        border-radius: 6px;
        border: none;
        background: transparent;
        color: var(--rc-subtle);
        cursor: pointer;
        transition: background-color 0.15s ease, color 0.15s ease;
    }

    .icon-btn:hover:not(:disabled) {
        background: var(--rc-surface-muted);
        color: var(--rc-text);
    }

    .icon-btn.active {
        background: var(--rc-accent-soft);
        color: var(--rc-accent-strong);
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

    @keyframes rc-menu-pop {
        from {
            opacity: 0;
            transform: translateY(-4px) scale(0.98);
        }
        to {
            opacity: 1;
            transform: translateY(0) scale(1);
        }
    }

    .overflow-menu {
        position: absolute;
        top: calc(100% + 6px);
        right: 0;
        min-width: 184px;
        width: max-content;
        max-width: 240px;
        padding: 5px;
        border: 1px solid rgba(24, 25, 28, 0.09);
        border-radius: 10px;
        background: var(--rc-surface);
        box-shadow: 0 4px 12px rgba(24, 25, 28, 0.08), 0 12px 28px rgba(24, 25, 28, 0.1);
        z-index: 100;
        display: flex;
        flex-direction: column;
        gap: 2px;
        transform-origin: top right;
        animation: rc-menu-pop 0.14s cubic-bezier(0.16, 1, 0.3, 1);
    }

    .overflow-divider {
        height: 1px;
        background: #f0f1f3;
        margin: 4px 6px;
    }

    .overflow-item {
        display: flex;
        align-items: center;
        gap: 9px;
        width: 100%;
        border: none;
        border-radius: 6px;
        background: transparent;
        color: var(--rc-text);
        cursor: pointer;
        font-size: 13px;
        font-weight: 450;
        line-height: 1.4;
        min-height: 32px;
        padding: 6px 10px;
        text-align: left;
        transition: background-color 0.15s ease, color 0.15s ease;
    }

    .overflow-item-icon {
        flex: 0 0 auto;
        color: var(--rc-subtle);
        transition: color 0.15s ease;
    }

    .overflow-item-label {
        flex: 1 1 auto;
        white-space: nowrap;
    }

    .overflow-item-badge {
        flex: 0 0 auto;
        font-size: 11px;
        font-weight: 500;
        line-height: 1;
        padding: 3px 6px;
        border-radius: 4px;
        background: var(--rc-surface-muted);
        color: var(--rc-muted);
        transition: background-color 0.15s ease, color 0.15s ease;
    }

    .overflow-item:hover:not(:disabled),
    .overflow-item:focus-visible {
        background: #f3f4f6;
        color: var(--rc-text);
        outline: none;
    }

    .overflow-item:focus-visible {
        box-shadow: inset 0 0 0 1.5px var(--rc-accent-strong);
    }

    .overflow-item:hover:not(:disabled) .overflow-item-icon,
    .overflow-item:focus-visible .overflow-item-icon {
        color: var(--rc-accent-strong);
    }

    .overflow-item:hover:not(:disabled) .overflow-item-badge,
    .overflow-item:focus-visible .overflow-item-badge {
        background: var(--rc-accent-soft);
        color: var(--rc-accent-strong);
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

    .panel-body {
        position: relative;
        flex: 1;
        min-height: 0;
        display: flex;
        flex-direction: column;
    }

    .content {
        padding: 10px 14px 16px;
        overflow-y: auto;
        flex: 1;
        min-height: 0;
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
        padding: 0 2px 7px;
        margin-bottom: 7px;
        border-bottom: 1px solid #f1f2f3;
        gap: 8px;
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
        border-radius: 6px;
        padding: 7px 10px;
        background: transparent;
        cursor: pointer;
        display: flex;
        gap: 12px;
        align-items: baseline;
        transition: background-color 0.15s ease;
    }

    .line:hover {
        background: var(--rc-surface-muted);
    }

    .line.playing {
        background: var(--rc-accent-soft);
    }

    .line.playing .t {
        color: var(--rc-accent-strong);
        font-weight: 600;
    }

    .line.search-current {
        box-shadow: inset 2px 0 0 var(--rc-accent-strong);
    }

    .transcript-toolbar {
        display: flex;
        align-items: center;
        gap: 6px;
        margin-bottom: 8px;
        flex-shrink: 0;
    }

    .search-box {
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: 5px;
        border: 1px solid var(--rc-line);
        border-radius: 6px;
        background: var(--rc-surface-muted);
        padding: 3px 7px;
        transition: border-color 0.15s ease, background-color 0.15s ease, box-shadow 0.15s ease;
    }

    .search-box:focus-within {
        border-color: var(--rc-accent);
        background: var(--rc-surface);
        box-shadow: 0 0 0 2px rgba(0, 174, 236, 0.1);
    }

    .search-icon {
        flex: 0 0 auto;
        color: var(--rc-subtle);
    }

    .search-box:focus-within .search-icon {
        color: var(--rc-accent-strong);
    }

    .transcript-search-input {
        flex: 1;
        min-width: 0;
        border: none;
        background: transparent;
        color: var(--rc-text);
        font: inherit;
        font-size: 12px;
        line-height: 1.5;
        padding: 2px 4px;
    }

    .transcript-search-input:focus {
        outline: none;
    }

    .search-count {
        font-size: 11px;
        color: var(--rc-subtle);
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
        padding: 0 2px;
    }

    .toolbar-btn {
        border: 1px solid var(--rc-line);
        border-radius: 4px;
        background: var(--rc-surface);
        color: var(--rc-muted);
        cursor: pointer;
        font: inherit;
        font-size: 12px;
        line-height: 1.2;
        padding: 3px 6px;
        flex-shrink: 0;
        transition: border-color 0.2s, color 0.2s, background-color 0.2s;
    }

    .toolbar-btn:hover:not(:disabled) {
        border-color: var(--rc-accent);
        color: var(--rc-accent-strong);
    }

    .toolbar-btn:focus-visible {
        outline: 2px solid var(--rc-accent-strong);
        outline-offset: 2px;
    }

    .locate-active-btn {
        padding: 5px 9px;
        white-space: nowrap;
        border-color: transparent;
        background: var(--rc-accent-soft);
        color: var(--rc-accent-strong);
        font-weight: 500;
    }

    .locate-active-btn:hover:not(:disabled) {
        border-color: var(--rc-accent);
        background: var(--rc-accent-soft);
    }

    .search-mark {
        background: #ffe58f;
        color: inherit;
        border-radius: 2px;
        padding: 0 1px;
    }

    .t {
        display: inline-block;
        min-width: 38px;
        font-size: 11px;
        font-weight: 400;
        color: var(--rc-subtle);
        font-variant-numeric: tabular-nums;
        flex: 0 0 auto;
        transition: color 0.15s ease;
    }

    .line:hover .t {
        color: var(--rc-accent);
    }

    .c {
        flex: 1 1 auto;
        color: var(--rc-text);
        font-size: 13.5px;
        line-height: 1.65;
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
    .error-state,
    .cancelled-state {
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

    .generation-status-actions {
        display: flex;
        align-items: center;
        gap: 8px;
        flex: 0 0 auto;
        margin-left: auto;
    }

    .cancel-btn {
        border: 1px solid var(--rc-line);
        border-radius: 4px;
        background: var(--rc-surface);
        color: var(--rc-muted);
        cursor: pointer;
        font-size: 12px;
        padding: 4px 10px;
        transition: border-color 0.2s, color 0.2s, background-color 0.2s;
    }

    .cancel-btn:hover {
        border-color: var(--rc-accent);
        color: var(--rc-accent-strong);
        background: var(--rc-surface-muted);
    }

    .cancel-btn:focus-visible,
    .retry-btn:focus-visible,
    .regenerate-btn:focus-visible,
    .note-action-btn:focus-visible,
    .note-close:focus-visible {
        outline: 2px solid var(--rc-accent-strong);
        outline-offset: 2px;
    }

    .cancelled-copy {
        text-align: center;
        margin: 0 0 16px 0;
        color: var(--rc-muted);
        font-size: 13px;
        line-height: 1.5;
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
        inset: 12px;
        z-index: 80;
        display: flex;
        flex-direction: column;
        border: 1px solid rgba(24, 25, 28, 0.09);
        border-radius: 10px;
        background: var(--rc-surface);
        box-shadow: 0 4px 12px rgba(24, 25, 28, 0.08), 0 12px 28px rgba(24, 25, 28, 0.1);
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
        flex-wrap: wrap;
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
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 10px 14px;
        border-bottom: 1px solid #f0f1f3;
    }

    @media (prefers-reduced-motion: reduce) {
        .overflow-menu {
            animation: none;
        }
        .collapse-chevron {
            transition: none;
        }
    }
`;

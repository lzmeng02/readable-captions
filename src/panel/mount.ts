import { render } from "lit";
import { panelTemplate, panelStyles } from "./panel-view";
import type { ActionFeedback, Mode, PanelAction, PublicSettingsStatus } from "./panel-view";
import { streamGeneration } from "../generation/llm-provider";
import { getSafeGenerationErrorMessage } from "../generation/errors";
import type { GenerationMetadata, GenerationTask } from "../generation/types";
import { MAX_GENERATION_FOCUS_LENGTH } from "../generation/types";
import { watchPublicSettings } from "../settings/public-client";
import { OPEN_OPTIONS_MESSAGE } from "../settings/public-protocol";
import type { PublicExtensionSettings } from "../settings/types";
import {
    copyMarkdownNote,
    copyMarkdownText,
    copyTranscript,
    downloadMarkdownNote,
    downloadMarkdownText,
    downloadTranscript,
} from "./export-utils";
import { fetchBilibiliSubtitleBody } from "../platforms/bilibili/api";
import { normalizeBilibiliTranscript } from "../platforms/bilibili/normalize";
import type { PanelCallbacks, PanelData, PanelHandle } from "./types";
import { createRenderScheduler } from "./render-scheduler";
import { extractVideoTitle } from "./title-utils";
import {
    attachVideoTimeSync,
    findActiveTranscriptIndex,
    findTranscriptMatchIndices,
} from "./video-sync";

const cleanupKey = Symbol("rcPanelCleanup");
const ACTION_FEEDBACK_DURATION_MS = 2500;

type HostWithCleanup = HTMLElement & {
    [cleanupKey]?: () => void;
};

type GenerationState = {
    text: string | null;
    isGenerating: boolean;
    isCancelled: boolean;
    error: string | null;
    activeAbort: AbortController | null;
    requestVersion: number;
};

// Content scripts cannot call runtime.openOptionsPage(); the background worker opens it,
// so options.html does not have to be web-accessible to the host page.
async function openExtensionOptionsPage(): Promise<void> {
    try {
        await (globalThis as any).chrome?.runtime?.sendMessage?.({ type: OPEN_OPTIONS_MESSAGE });
    } catch {
        // The extension context may have been invalidated; the panel already reports that state.
    }
}

function resolveInitialMode(defaultTab: PublicExtensionSettings["defaultTab"]): Mode {
    return defaultTab;
}

function createGenerationState(): GenerationState {
    return {
        text: null,
        isGenerating: false,
        isCancelled: false,
        error: null,
        activeAbort: null,
        requestVersion: 0,
    };
}

function isPanelGenerationMode(mode: Mode): mode is Exclude<GenerationTask, "note"> {
    return mode === "overview" || mode === "intensive";
}

function buildGenerationMetadata(): GenerationMetadata {
    return { title: extractVideoTitle(document.title) };
}

function getGenerationFileSuffix(mode: Exclude<Mode, "original">): string {
    return mode === "overview" ? "summary" : "reading";
}

export function mountPanel(
    host: HTMLElement,
    initialData: PanelData,
    callbacks: PanelCallbacks = {},
): PanelHandle {
    const managedHost = host as HostWithCleanup;
    managedHost[cleanupKey]?.();

    let data = initialData;

    const shadow = host.shadowRoot ?? host.attachShadow({ mode: "open" });

    if (!shadow.querySelector("style[data-rc]")) {
        const styleTag = document.createElement("style");
        styleTag.setAttribute("data-rc", "1");
        styleTag.textContent = String(panelStyles);
        shadow.appendChild(styleTag);
    }

    let mode: Mode = "original";
    let settingsStatus: PublicSettingsStatus = "pending";
    let settingsError: string | null = null;
    let actionFeedback: ActionFeedback = null;
    let actionRequestVersion = 0;
    let actionFeedbackTimer: ReturnType<typeof window.setTimeout> | null = null;
    let generationEnabled = false;
    let generationSettingsKey = "";
    let hasUserSelectedMode = false;
    let uiLanguage: "zh" | "en" = callbacks.initialUiLanguage ?? "zh";
    let isDisposed = false;
    let isNoteOpen = false;
    let isMenuOpen = false;
    let isCollapsed = false;
    let hasLoadedSettings = false;
    let copyFormat: PublicExtensionSettings["copyFormat"] | null = null;
    let downloadFormat: PublicExtensionSettings["downloadFormat"] | null = null;
    let subtitleRequestId = 0;
    let subtitleController: AbortController | null = null;
    let pendingSubtitleUrl: string | null = null;
    let subtitleError: string | null = null;
    let overviewFocusDraft = "";
    let overviewFocus = "";
    let isSummaryFocusOpen = true;
    let searchQuery = "";
    let searchMatches: number[] = [];
    let activeMatchPosition = 0;
    let activeLineIndex = -1;
    let isSyncingSilently = false;

    const generationStates: Record<GenerationTask, GenerationState> = {
        overview: createGenerationState(),
        intensive: createGenerationState(),
        note: createGenerationState(),
    };
    let stopWatchingSettings: (() => void) | null = null;

    const isGenerationTaskVisible = (task: GenerationTask): boolean =>
        isNoteOpen ? task === "note" : task !== "note" && mode === task;

    const invalidateSubtitleRequest = (): number => {
        subtitleRequestId += 1;
        const activeController = subtitleController;
        subtitleController = null;
        activeController?.abort();
        pendingSubtitleUrl = null;
        subtitleError = null;
        return subtitleRequestId;
    };

    const clearGenerationState = (task: GenerationTask): void => {
        const state = generationStates[task];
        state.requestVersion += 1;
        const activeAbort = state.activeAbort;
        state.activeAbort = null;
        activeAbort?.abort();
        state.text = null;
        state.isGenerating = false;
        state.isCancelled = false;
        state.error = null;
    };

    const clearAllGenerationStates = (): void => {
        clearGenerationState("overview");
        clearGenerationState("intensive");
        clearGenerationState("note");
    };

    const clearOverviewFocus = (): void => {
        overviewFocusDraft = "";
        overviewFocus = "";
        isSummaryFocusOpen = true;
    };

    const resetOriginalSearch = (): void => {
        searchQuery = "";
        searchMatches = [];
        activeMatchPosition = 0;
    };

    const recomputeSearchMatches = (): void => {
        searchMatches = findTranscriptMatchIndices(data.transcript, searchQuery);
        activeMatchPosition = searchMatches.length > 0
            ? Math.min(activeMatchPosition, searchMatches.length - 1)
            : 0;
    };

    const scrollTranscriptLine = (lineIndex: number): void => {
        if (lineIndex < 0) return;
        const row = shadow.querySelector<HTMLButtonElement>(`button.line[data-line-index="${lineIndex}"]`);
        row?.scrollIntoView?.({ block: "nearest" });
    };

    const handleSearchChange = (value: string): void => {
        if (isDisposed) return;
        searchQuery = value;
        activeMatchPosition = 0;
        recomputeSearchMatches();
        renderPanel();
        if (searchMatches.length > 0) {
            scrollTranscriptLine(searchMatches[0]!);
        }
    };

    const handleSearchStep = (delta: -1 | 1): void => {
        if (isDisposed || searchMatches.length === 0) return;
        activeMatchPosition = (activeMatchPosition + delta + searchMatches.length) % searchMatches.length;
        renderPanel();
        scrollTranscriptLine(searchMatches[activeMatchPosition]!);
    };

    const handleSearchClear = (): void => {
        if (isDisposed) return;
        resetOriginalSearch();
        renderPanel();
    };

    const clearActionFeedback = (invalidate = true): void => {
        if (invalidate) actionRequestVersion += 1;
        if (actionFeedbackTimer !== null) {
            window.clearTimeout(actionFeedbackTimer);
            actionFeedbackTimer = null;
        }
        actionFeedback = null;
    };

    const generate = (task: GenerationTask): void => {
        if (settingsStatus !== "ready" || !generationEnabled || isDisposed || data.status !== "ready") {
            return;
        }

        const state = generationStates[task];

        if (!data.transcript || data.transcript.length === 0) {
            state.error = uiLanguage === "zh" ? "没有字幕数据可供生成" : "No transcript data available for generation.";
            renderPanel();
            return;
        }

        state.requestVersion += 1;
        const requestVersion = state.requestVersion;
        const activeAbort = state.activeAbort;
        state.activeAbort = null;
        activeAbort?.abort();
        state.isGenerating = true;
        state.isCancelled = false;
        state.text = null;
        state.error = null;
        renderPanel();

        const isCurrentRequest = (): boolean => !isDisposed && state.requestVersion === requestVersion;
        const controller = streamGeneration({
            request: {
                transcript: data.transcript,
                task,
                metadata: buildGenerationMetadata(),
                ...(task === "overview" && overviewFocus ? { focus: overviewFocus } : {}),
            },
            onToken: (partialText: string) => {
                if (!isCurrentRequest()) return;
                state.text = partialText;
                if (isGenerationTaskVisible(task)) {
                    generationRenderScheduler.schedule();
                }
            },
            onDone: (fullText: string) => {
                if (!isCurrentRequest()) return;
                const closeFocusEditor = task === "overview"
                    && overviewFocusDraft.trim() === overviewFocus
                    && shadow.activeElement?.id !== "summary-focus-input";
                const restoreFocus = closeFocusEditor && !!shadow.activeElement?.closest(".summary-focus");
                if (closeFocusEditor) isSummaryFocusOpen = false;
                state.requestVersion += 1;
                state.text = fullText;
                state.isGenerating = false;
                state.activeAbort = null;
                if (generationSettingsKey) {
                    callbacks.onGenerationComplete?.(
                        data.subtitleUrl ?? "",
                        generationSettingsKey,
                        task,
                        fullText,
                        task === "overview" ? overviewFocus : undefined,
                    );
                }
                if (isGenerationTaskVisible(task)) {
                    generationRenderScheduler.flush();
                    if (restoreFocus) shadow.querySelector<HTMLButtonElement>(".summary-focus-toggle")?.focus({ preventScroll: true });
                }
            },
            onError: (err: Error) => {
                if (!isCurrentRequest()) return;
                state.requestVersion += 1;
                state.text = null;
                state.error = getSafeGenerationErrorMessage(err, uiLanguage);
                state.isGenerating = false;
                state.activeAbort = null;
                if (isGenerationTaskVisible(task)) {
                    generationRenderScheduler.flush();
                }
            },
        });

        if (isCurrentRequest()) {
            state.activeAbort = controller;
        } else {
            controller.abort();
        }
    };

    const hydrateCachedGenerations = (): void => {
        if (
            settingsStatus !== "ready"
            || !generationEnabled
            || !generationSettingsKey
            || data.status !== "ready"
            || !data.transcript?.length
        ) {
            return;
        }

        const cached = callbacks.getCachedGeneration?.(data.subtitleUrl ?? "", generationSettingsKey);
        if (!cached) {
            return;
        }

        if (cached.overview) {
            const state = generationStates.overview;
            if (!state.text && !state.isGenerating && !state.error && !state.isCancelled) {
                state.text = cached.overview.text;
                overviewFocus = cached.overview.focus;
                overviewFocusDraft = cached.overview.focus;
                if (shadow.activeElement?.id !== "summary-focus-input") {
                    isSummaryFocusOpen = false;
                }
            }
        }

        if (cached.intensive) {
            const state = generationStates.intensive;
            if (!state.text && !state.isGenerating && !state.error && !state.isCancelled) {
                state.text = cached.intensive.text;
            }
        }

        if (cached.note) {
            const state = generationStates.note;
            if (!state.text && !state.isGenerating && !state.error && !state.isCancelled) {
                state.text = cached.note.text;
            }
        }
    };

    const maybeGenerateForMode = (): boolean => {
        if (
            settingsStatus !== "ready"
            || data.status !== "ready"
            || !isPanelGenerationMode(mode)
            || !generationEnabled
            || !data.transcript
            || data.transcript.length === 0
        ) {
            return false;
        }

        const state = generationStates[mode];
        if (!state.text && !state.isGenerating && !state.error && !state.isCancelled) {
            generate(mode);
            return true;
        }

        return false;
    };

    const handleCancelGeneration = (task: GenerationTask): void => {
        if (isDisposed || !generationStates[task].isGenerating) {
            return;
        }

        const hadCancelFocus = Boolean(shadow.activeElement?.matches(".cancel-btn"));
        clearGenerationState(task);
        generationStates[task].isCancelled = true;
        renderPanel();
        if (hadCancelFocus && isGenerationTaskVisible(task)) {
            const retrySelector = task === "note" ? ".note-drawer .retry-btn" : ".content .retry-btn";
            shadow.querySelector<HTMLButtonElement>(retrySelector)?.focus({ preventScroll: true });
        }
    };

    const handleCancelActiveGeneration = (): void => {
        if (!isPanelGenerationMode(mode)) {
            return;
        }
        handleCancelGeneration(mode);
    };

    const handleRetryGeneration = (): void => {
        if (settingsStatus !== "ready" || !isPanelGenerationMode(mode)) {
            return;
        }

        if (mode === "overview" && shadow.activeElement?.matches(".summary-refresh")) {
            shadow.querySelector<HTMLButtonElement>(".summary-focus-toggle")?.focus({ preventScroll: true });
        }
        clearGenerationState(mode);
        generate(mode);
    };

    const handleOverviewFocusChange = (value: string): void => {
        if (isDisposed) return;
        overviewFocusDraft = value;
        renderPanel();
    };

    const handleSummaryFocusOpenChange = (isOpen: boolean): void => {
        if (isDisposed) return;
        isSummaryFocusOpen = isOpen;
        renderPanel();
        if (isOpen) {
            const input = shadow.querySelector<HTMLTextAreaElement>("#summary-focus-input");
            input?.focus({ preventScroll: true });
            input?.setSelectionRange(input.value.length, input.value.length);
        } else {
            shadow.querySelector<HTMLButtonElement>(".summary-focus-toggle")?.focus({ preventScroll: true });
        }
    };

    const handleSubmitOverview = (): void => {
        if (
            isDisposed || mode !== "overview" || settingsStatus !== "ready"
            || !generationEnabled || data.status !== "ready" || !data.transcript?.length
            || overviewFocusDraft.length > MAX_GENERATION_FOCUS_LENGTH
        ) return;
        const nextFocus = overviewFocusDraft.trim();
        if (generationStates.overview.isGenerating && nextFocus === overviewFocus) return;
        if (shadow.activeElement?.matches(".summary-submit")) {
            shadow.querySelector<HTMLButtonElement>('.summary-focus button[aria-expanded="true"]')?.focus({ preventScroll: true });
        }
        overviewFocus = nextFocus;
        clearActionFeedback();
        generate("overview");
    };

    const handleOpenNote = (): void => {
        if (settingsStatus !== "ready") {
            return;
        }

        isCollapsed = false;
        isNoteOpen = true;
        const state = generationStates.note;
        if (generationEnabled && !state.text && !state.isGenerating && !state.error && !state.isCancelled) {
            generate("note");
            return;
        }
        renderPanel();
    };

    const handleRetryNote = (): void => {
        if (settingsStatus !== "ready") {
            return;
        }

        isCollapsed = false;
        isNoteOpen = true;
        clearGenerationState("note");
        generate("note");
    };

    const handleCancelNote = (): void => {
        handleCancelGeneration("note");
    };

    const handleCloseNote = (): void => {
        isNoteOpen = false;
        renderPanel();
    };

    const handleCopyNote = async (): Promise<boolean> => {
        if (settingsStatus !== "ready") return false;
        const noteState = generationStates.note;
        if (noteState.isGenerating || !noteState.text) return false;
        await copyMarkdownNote(noteState.text);
        return true;
    };

    const handleDownloadNote = (): boolean => {
        if (settingsStatus !== "ready") return false;
        const noteState = generationStates.note;
        if (noteState.isGenerating || !noteState.text) return false;
        downloadMarkdownNote(noteState.text, extractVideoTitle(document.title));
        return true;
    };

    const handleCopy = async (): Promise<boolean> => {
        if (settingsStatus !== "ready") return false;
        if (isNoteOpen) {
            return handleCopyNote();
        }

        if (isPanelGenerationMode(mode)) {
            const state = generationStates[mode];
            if (state.isGenerating || !state.text) return false;
            await copyMarkdownText(state.text);
            return true;
        }

        if (!copyFormat || !data.transcript || data.transcript.length === 0) return false;
        await copyTranscript(data.transcript, copyFormat);
        return true;
    };

    const handleDownload = (): boolean => {
        if (settingsStatus !== "ready") return false;
        if (isNoteOpen) {
            return handleDownloadNote();
        }

        if (isPanelGenerationMode(mode)) {
            const state = generationStates[mode];
            if (state.isGenerating || !state.text) return false;
            downloadMarkdownText(state.text, extractVideoTitle(document.title), getGenerationFileSuffix(mode));
            return true;
        }

        if (!downloadFormat || !data.transcript || data.transcript.length === 0) return false;
        downloadTranscript(data.transcript, downloadFormat, extractVideoTitle(document.title));
        return true;
    };

    const handleSubtitleLanguageChange = async (newUrl: string): Promise<void> => {
        if (!newUrl || isDisposed) return;

        const requestId = invalidateSubtitleRequest();
        if (newUrl === data.subtitleUrl) {
            renderPanel();
            return;
        }

        const controller = new AbortController();
        subtitleController = controller;
        pendingSubtitleUrl = newUrl;
        renderPanel();

        try {
            const { body } = await fetchBilibiliSubtitleBody(newUrl, controller.signal);
            const transcript = normalizeBilibiliTranscript(body);
            if (!transcript || transcript.length === 0) throw new Error("Invalid subtitle body.");
            if (requestId !== subtitleRequestId || isDisposed) return;

            data = {
                ...data,
                transcript,
                subtitleUrl: newUrl,
                status: "ready",
            };
            subtitleController = null;
            pendingSubtitleUrl = null;
            subtitleError = null;
            clearAllGenerationStates();
            clearOverviewFocus();
            resetOriginalSearch();
            syncActiveLineSilently();
            isNoteOpen = false;
            callbacks.onTranscriptChange?.({
                transcript,
                source: data.source,
                subtitleUrl: newUrl,
                aid: data.aid,
                cid: data.cid,
                availableSubtitles: data.availableSubtitles,
            });

            hydrateCachedGenerations();
            if (!maybeGenerateForMode()) {
                renderPanel();
            }
        } catch (err) {
            if (requestId !== subtitleRequestId || isDisposed) return;
            subtitleController = null;
            pendingSubtitleUrl = null;
            subtitleError = err instanceof Error && err.message
                ? err.message
                : "Failed to load subtitles.";
            renderPanel();
        }
    };

    const toggleLang = (): void => {
        uiLanguage = uiLanguage === "zh" ? "en" : "zh";
        callbacks.onUiLanguageChange?.(uiLanguage);
        renderPanel();
    };

    const runAction = (
        action: PanelAction,
        operation: () => boolean | void | Promise<boolean | void>,
    ): void => {
        const requestVersion = ++actionRequestVersion;
        const hadActionFeedback = actionFeedback !== null;
        clearActionFeedback(false);
        if (hadActionFeedback) renderPanel();

        void (async () => {
            try {
                const performed = await operation();
                if (
                    performed === false
                    || isDisposed
                    || actionRequestVersion !== requestVersion
                ) return;
                actionFeedback = { action, status: "success" };
            } catch (error) {
                if (isDisposed || actionRequestVersion !== requestVersion) return;
                console.error(`Readable Captions ${action} failed`, error);
                actionFeedback = { action, status: "error" };
            }
            renderPanel();
            actionFeedbackTimer = window.setTimeout(() => {
                if (isDisposed || actionRequestVersion !== requestVersion) return;
                actionFeedbackTimer = null;
                actionFeedback = null;
                renderPanel();
            }, ACTION_FEEDBACK_DURATION_MS);
        })();
    };

    const handleCopyAction = (): void => runAction("copy", handleCopy);
    const handleDownloadAction = (): void => runAction("download", handleDownload);
    const handleCopyNoteAction = (): void => runAction("copy", handleCopyNote);
    const handleDownloadNoteAction = (): void => runAction("download", handleDownloadNote);

    const renderPanelNow = (): void => {
        if (isDisposed) {
            return;
        }

        const activeGenerationState = isPanelGenerationMode(mode)
            ? generationStates[mode]
            : generationStates.overview;
        const noteGenerationState = generationStates.note;

        render(panelTemplate({
            mode,
            setMode,
            data,
            onSettingsClick: openExtensionOptionsPage,
            currentLang: uiLanguage,
            onLangClick: toggleLang,
            generationState: {
                isGenerating: activeGenerationState.isGenerating,
                isCancelled: activeGenerationState.isCancelled,
                text: activeGenerationState.text,
                error: activeGenerationState.error,
                onRetry: handleRetryGeneration,
                onCancel: handleCancelActiveGeneration,
            },
            onCopy: handleCopyAction,
            onDownload: handleDownloadAction,
            onSubtitleLanguageChange: handleSubtitleLanguageChange,
            subtitleSelectionState: { pendingSubtitleUrl, subtitleError },
            uiOptions: {
                generationEnabled,
                settingsStatus,
                settingsError,
                actionFeedback,
                isCollapsed,
                onCollapsedChange: (nextIsCollapsed) => {
                    if (isCollapsed === nextIsCollapsed) return;
                    isCollapsed = nextIsCollapsed;
                    renderPanel();
                },
                isMenuOpen,
                onMenuOpenChange: (nextIsMenuOpen) => {
                    if (isMenuOpen === nextIsMenuOpen) return;
                    isMenuOpen = nextIsMenuOpen;
                    renderPanel();
                },
            },
            noteState: {
                isOpen: isNoteOpen,
                isGenerating: noteGenerationState.isGenerating,
                isCancelled: noteGenerationState.isCancelled,
                text: noteGenerationState.text,
                error: noteGenerationState.error,
                onRetry: handleRetryNote,
                onCancel: handleCancelNote,
                onOpen: handleOpenNote,
                onClose: handleCloseNote,
                onCopy: handleCopyNoteAction,
                onDownload: handleDownloadNoteAction,
            },
            summaryFocus: {
                draft: overviewFocusDraft,
                submitted: overviewFocus,
                isOpen: isSummaryFocusOpen,
                onChange: handleOverviewFocusChange,
                onSubmit: handleSubmitOverview,
                onOpenChange: handleSummaryFocusOpenChange,
            },
            originalTools: {
                searchQuery,
                matchCount: searchMatches.length,
                activeMatchPosition,
                activeMatchLineIndex: searchMatches[activeMatchPosition] ?? -1,
                activeLineIndex,
                onSearchChange: handleSearchChange,
                onSearchStep: handleSearchStep,
                onSearchClear: handleSearchClear,
                onLocateActive: () => handleLocateActiveLine(),
            },
        }), shadow);
    };

    const generationRenderScheduler = createRenderScheduler(renderPanelNow, undefined, undefined, {
        minIntervalMs: 100,
    });

    const renderPanel = (): void => {
        generationRenderScheduler.cancel();
        renderPanelNow();
    };

    const setMode = (nextMode: Mode, userSelected = false): void => {
        if (
            settingsStatus !== "ready"
            && isPanelGenerationMode(nextMode)
            && (userSelected || nextMode !== mode)
        ) {
            return;
        }

        if (userSelected && nextMode !== mode) {
            hasUserSelectedMode = true;
        }

        mode = nextMode;
        if (mode === "original") {
            syncActiveLineSilently();
        }
        if (maybeGenerateForMode()) {
            return;
        }
        renderPanel();
    };

    const applyPanelSettings = (settings: PublicExtensionSettings): void => {
        if (isDisposed) {
            return;
        }

        const wasEnabled = generationEnabled;
        const nextGenerationSettingsKey = settings.generationSettingsKey;
        const generationSettingsChanged = hasLoadedSettings && generationSettingsKey !== nextGenerationSettingsKey;
        const nextDefaultMode = resolveInitialMode(settings.defaultTab);

        settingsStatus = "ready";
        settingsError = null;
        generationEnabled = settings.generationEnabled;
        generationSettingsKey = nextGenerationSettingsKey;
        copyFormat = settings.copyFormat;
        downloadFormat = settings.downloadFormat;

        if (!hasLoadedSettings) {
            hasLoadedSettings = true;
            hasUserSelectedMode = false;
            mode = nextDefaultMode;
        } else if (!hasUserSelectedMode) {
            mode = nextDefaultMode;
        }

        if (!generationEnabled) {
            clearAllGenerationStates();
            callbacks.onGenerationCacheClear?.();
        } else if (generationSettingsChanged) {
            clearAllGenerationStates();
            callbacks.onGenerationCacheClear?.();
            if (!maybeGenerateForMode()) {
                renderPanel();
            }
            return;
        } else {
            hydrateCachedGenerations();
            if (!wasEnabled) {
                if (!maybeGenerateForMode()) {
                    renderPanel();
                }
                return;
            }
            if (maybeGenerateForMode()) {
                return;
            }
        }

        renderPanel();
    };

    const handlePanelSettingsUnavailable = (status: "reconnecting" | "error", error?: Error): void => {
        if (isDisposed) {
            return;
        }

        settingsStatus = status;
        settingsError = error?.message ?? null;
        copyFormat = null;
        downloadFormat = null;
        if (status === "error") {
            generationEnabled = false;
            isNoteOpen = false;
        }
        for (const task of ["overview", "intensive", "note"] as const) {
            if (!generationStates[task].isGenerating) continue;
            clearGenerationState(task);
            generationStates[task].error = uiLanguage === "zh"
                ? "设置连接中断，生成已停止。请重试。"
                : "Generation stopped because the settings connection was interrupted. Please retry.";
        }
        renderPanel();
    };

    const handlePointerDown = (event: PointerEvent): void => {
        if (!isMenuOpen) return;
        const ownWrapper = shadow.querySelector(".more-actions-wrapper");
        const isInside = ownWrapper !== null && event.composedPath().includes(ownWrapper);
        if (!isInside) {
            isMenuOpen = false;
            renderPanel();
        }
    };

    const videoSync = attachVideoTimeSync((currentTime) => {
        if (isDisposed) return;
        const nextIndex = data.status === "ready"
            ? findActiveTranscriptIndex(data.transcript, currentTime)
            : -1;
        if (nextIndex === activeLineIndex) return;
        activeLineIndex = nextIndex;
        if (!isSyncingSilently && mode === "original" && !isNoteOpen && !isCollapsed) {
            renderPanel();
        }
    });

    const syncActiveLineSilently = (): void => {
        isSyncingSilently = true;
        try {
            videoSync.syncNow();
        } finally {
            isSyncingSilently = false;
        }
    };

    const handleLocateActiveLine = (): void => {
        if (isDisposed) return;
        videoSync.syncNow();
        scrollTranscriptLine(activeLineIndex);
    };

    const dispose = (): void => {
        if (isDisposed) return;
        isDisposed = true;
        clearActionFeedback();
        generationRenderScheduler.cancel();
        invalidateSubtitleRequest();
        clearAllGenerationStates();
        clearOverviewFocus();
        resetOriginalSearch();
        activeLineIndex = -1;
        videoSync.dispose();
        stopWatchingSettings?.();
        stopWatchingSettings = null;
        document.removeEventListener("pointerdown", handlePointerDown, true);
    };

    const handle: PanelHandle = {
        updateData(next) {
            if (isDisposed) return;
            if (!next.transcript?.length) {
                clearActionFeedback();
            }
            data = next;
            recomputeSearchMatches();
            syncActiveLineSilently();
            hydrateCachedGenerations();
            if (!maybeGenerateForMode()) renderPanel();
        },
        reset(next) {
            if (isDisposed) return;
            generationRenderScheduler.cancel();
            clearActionFeedback();
            invalidateSubtitleRequest();
            clearAllGenerationStates();
            clearOverviewFocus();
            resetOriginalSearch();
            activeLineIndex = -1;
            data = next;
            syncActiveLineSilently();
            mode = "original";
            hasUserSelectedMode = false;
            isNoteOpen = false;
            isMenuOpen = false;
            isCollapsed = false;
            renderPanel();
        },
        dispose,
    };

    managedHost[cleanupKey] = dispose;
    document.addEventListener("pointerdown", handlePointerDown, true);
    stopWatchingSettings = watchPublicSettings(
        applyPanelSettings,
        (error) => handlePanelSettingsUnavailable("error", error),
        () => handlePanelSettingsUnavailable("reconnecting"),
        (wake) => {
            const onVisible = (): void => {
                if (document.visibilityState === "visible") wake();
            };
            document.addEventListener("visibilitychange", onVisible);
            host.addEventListener("pointerdown", wake, true);
            host.addEventListener("keydown", wake, true);
            return () => {
                document.removeEventListener("visibilitychange", onVisible);
                host.removeEventListener("pointerdown", wake, true);
                host.removeEventListener("keydown", wake, true);
            };
        },
    );

    syncActiveLineSilently();
    renderPanel();
    return handle;
}

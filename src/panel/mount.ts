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

const cleanupKey = Symbol("rcPanelCleanup");
const ACTION_FEEDBACK_DURATION_MS = 2500;

type HostWithCleanup = HTMLElement & {
    [cleanupKey]?: () => void;
};

type GenerationState = {
    text: string | null;
    isGenerating: boolean;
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
    let uiLanguage: "zh" | "en" = "zh";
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
        if (!state.text && !state.isGenerating && !state.error) {
            generate(mode);
            return true;
        }

        return false;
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

        isNoteOpen = true;
        const state = generationStates.note;
        if (generationEnabled && !state.text && !state.isGenerating && !state.error) {
            generate("note");
            return;
        }
        renderPanel();
    };

    const handleRetryNote = (): void => {
        if (settingsStatus !== "ready") {
            return;
        }

        isNoteOpen = true;
        clearGenerationState("note");
        generate("note");
    };

    const handleCloseNote = (): void => {
        isNoteOpen = false;
        renderPanel();
    };

    const handleCopyNote = async (): Promise<boolean> => {
        if (settingsStatus !== "ready") return false;
        const note = generationStates.note.text;
        if (!note) return false;
        await copyMarkdownNote(note);
        return true;
    };

    const handleDownloadNote = (): boolean => {
        if (settingsStatus !== "ready") return false;
        const note = generationStates.note.text;
        if (!note) return false;
        downloadMarkdownNote(note, extractVideoTitle(document.title));
        return true;
    };

    const handleCopy = async (): Promise<boolean> => {
        if (settingsStatus !== "ready") return false;

        if (isPanelGenerationMode(mode)) {
            const text = generationStates[mode].text;
            if (!text) return false;
            await copyMarkdownText(text);
            return true;
        }

        if (!copyFormat || !data.transcript || data.transcript.length === 0) return false;
        await copyTranscript(data.transcript, copyFormat);
        return true;
    };

    const handleDownload = (): boolean => {
        if (settingsStatus !== "ready") return false;

        if (isPanelGenerationMode(mode)) {
            const text = generationStates[mode].text;
            if (!text) return false;
            downloadMarkdownText(text, extractVideoTitle(document.title), getGenerationFileSuffix(mode));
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
            isNoteOpen = false;
            callbacks.onTranscriptChange?.({
                transcript,
                source: data.source,
                subtitleUrl: newUrl,
                aid: data.aid,
                cid: data.cid,
                availableSubtitles: data.availableSubtitles,
            });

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

        render(panelTemplate(
            mode,
            setMode,
            data,
            openExtensionOptionsPage,
            uiLanguage,
            toggleLang,
            {
                isGenerating: activeGenerationState.isGenerating,
                text: activeGenerationState.text,
                error: activeGenerationState.error,
                onRetry: handleRetryGeneration,
            },
            handleCopyAction,
            handleDownloadAction,
            handleSubtitleLanguageChange,
            { pendingSubtitleUrl, subtitleError },
            {
                generationEnabled,
                settingsStatus,
                settingsError,
                actionFeedback,
                isCollapsed,
                onCollapsedChange: (nextIsCollapsed) => {
                    isCollapsed = nextIsCollapsed;
                },
                isMenuOpen,
                onMenuOpenChange: (nextIsMenuOpen) => {
                    isMenuOpen = nextIsMenuOpen;
                },
            },
            {
                isOpen: isNoteOpen,
                isGenerating: noteGenerationState.isGenerating,
                text: noteGenerationState.text,
                error: noteGenerationState.error,
                onRetry: handleRetryNote,
                onOpen: handleOpenNote,
                onClose: handleCloseNote,
                onCopy: handleCopyNoteAction,
                onDownload: handleDownloadNoteAction,
            },
            {
                draft: overviewFocusDraft,
                submitted: overviewFocus,
                isOpen: isSummaryFocusOpen,
                onChange: handleOverviewFocusChange,
                onSubmit: handleSubmitOverview,
                onOpenChange: handleSummaryFocusOpenChange,
            },
        ), shadow);
    };

    const generationRenderScheduler = createRenderScheduler(renderPanelNow);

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
        } else if (generationSettingsChanged) {
            clearAllGenerationStates();
            if (!maybeGenerateForMode()) {
                renderPanel();
            }
            return;
        } else if (!wasEnabled) {
            if (!maybeGenerateForMode()) {
                renderPanel();
            }
            return;
        } else if (maybeGenerateForMode()) {
            return;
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

    const dispose = (): void => {
        if (isDisposed) return;
        isDisposed = true;
        clearActionFeedback();
        generationRenderScheduler.cancel();
        invalidateSubtitleRequest();
        clearAllGenerationStates();
        clearOverviewFocus();
        stopWatchingSettings?.();
        stopWatchingSettings = null;
        document.removeEventListener("pointerdown", handlePointerDown, true);
    };

    const handle: PanelHandle = {
        updateData(next) {
            if (isDisposed) return;
            data = next;
            if (!maybeGenerateForMode()) renderPanel();
        },
        reset(next) {
            if (isDisposed) return;
            generationRenderScheduler.cancel();
            clearActionFeedback();
            invalidateSubtitleRequest();
            clearAllGenerationStates();
            clearOverviewFocus();
            data = next;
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
            document.addEventListener("pointerdown", wake, true);
            document.addEventListener("keydown", wake, true);
            return () => {
                document.removeEventListener("visibilitychange", onVisible);
                document.removeEventListener("pointerdown", wake, true);
                document.removeEventListener("keydown", wake, true);
            };
        },
    );

    renderPanel();
    return handle;
}

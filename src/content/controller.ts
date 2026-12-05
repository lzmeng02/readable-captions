import type { PanelCallbacks, PanelData, PanelHandle, PanelUiLanguage } from "../panel/types";
import type { PlatformTranscriptResult } from "../platforms/types";
import { createGenerationSessionCache } from "./generation-cache";

export type ContentController = {
    navigate(url: string): Promise<void>;
    recoverHost(): void;
    dispose(): void;
};

export type ContentControllerDeps = {
    routeKeyForUrl(url: string): string | null;
    waitForAnchor(signal: AbortSignal): Promise<Element>;
    getAnchor(): Element | null;
    ensureHost(anchor: Element): HTMLElement;
    loadTranscript(url: string, signal: AbortSignal): Promise<PlatformTranscriptResult>;
    mountPanel(host: HTMLElement, data: PanelData, callbacks: PanelCallbacks): PanelHandle;
    observeDom(listener: () => void): () => void;
    initialUiLanguage?: PanelUiLanguage;
    onUiLanguageChange?(language: PanelUiLanguage): void;
};

type ContentSession = {
    routeKey: string;
    abort: AbortController;
    host: HTMLElement | null;
    panel: PanelHandle | null;
    data: PanelData;
    stopObserving: (() => void) | null;
};

function loadingData(): PanelData {
    return { transcript: null, source: "none", status: "loading" };
}

function errorData(error: unknown): PanelData {
    const errorMessage = error instanceof Error && error.message
        ? error.message
        : typeof error === "string" && error
            ? error
            : "Failed to load transcript.";
    return { transcript: null, source: "none", status: "error", errorMessage };
}

export function createContentController(deps: ContentControllerDeps): ContentController {
    let session: ContentSession | null = null;
    let uiLanguage: PanelUiLanguage = deps.initialUiLanguage ?? "zh";
    const generationCache = createGenerationSessionCache();

    const isActive = (candidate: ContentSession): boolean => (
        session === candidate && !candidate.abort.signal.aborted
    );

    const dispose = (): void => {
        const current = session;
        if (!current) return;

        session = null;
        current.abort.abort();
        current.stopObserving?.();
        current.stopObserving = null;
        current.panel?.dispose();
        current.panel = null;
        current.host?.remove();
        current.host = null;
    };

    const recoverHost = (): void => {
        const current = session;
        if (!current?.host || !current.panel) return;
        if (current.host.isConnected === true) return;

        const anchor = deps.getAnchor();
        if (!anchor || anchor.contains(current.host)) return;

        anchor.prepend(current.host);
        current.panel.updateData(current.data);
    };

    const navigate = async (url: string): Promise<void> => {
        const routeKey = deps.routeKeyForUrl(url);
        if (routeKey === null) {
            dispose();
            return;
        }
        if (session?.routeKey === routeKey) return;

        dispose();
        const next: ContentSession = {
            routeKey,
            abort: new AbortController(),
            host: null,
            panel: null,
            data: loadingData(),
            stopObserving: null,
        };
        session = next;

        let anchor: Element;
        try {
            anchor = await deps.waitForAnchor(next.abort.signal);
        } catch (error) {
            if (isActive(next)) next.data = errorData(error);
            return;
        }
        if (!isActive(next)) return;

        next.host = deps.ensureHost(anchor);
        next.panel = deps.mountPanel(next.host, next.data, {
            initialUiLanguage: uiLanguage,
            onUiLanguageChange(nextLanguage) {
                if (!isActive(next)) return;
                uiLanguage = nextLanguage;
                deps.onUiLanguageChange?.(nextLanguage);
            },
            onTranscriptChange(result) {
                if (isActive(next)) next.data = { ...result, status: "ready" };
            },
            getCachedGeneration(subtitleUrl, generationSettingsKey) {
                if (!isActive(next)) return null;
                return generationCache.get(next.routeKey, subtitleUrl, generationSettingsKey);
            },
            onGenerationComplete(subtitleUrl, generationSettingsKey, task, text, focus) {
                if (!isActive(next)) return;
                generationCache.setTaskResult(
                    next.routeKey,
                    subtitleUrl,
                    generationSettingsKey,
                    task,
                    text,
                    focus,
                );
            },
            onGenerationCacheClear() {
                if (!isActive(next)) return;
                generationCache.clear();
            },
        });
        next.stopObserving = deps.observeDom(recoverHost);

        try {
            const result = await deps.loadTranscript(url, next.abort.signal);
            if (!isActive(next)) return;
            next.data = { ...result, status: "ready" };
        } catch (error) {
            if (!isActive(next)) return;
            next.data = errorData(error);
        }

        next.panel.updateData(next.data);
    };

    return { navigate, recoverHost, dispose };
}

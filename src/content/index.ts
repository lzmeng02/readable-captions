import { mountPanel } from "../panel/mount";
import type { PanelUiLanguage } from "../panel/types";
import { getPlatformRouteKey, getTranscriptForUrl } from "../platforms";
import { createContentController } from "./controller";
import { ensureHostInside, waitForElm } from "./dom";
import { watchRouteChange } from "./route-watcher";

const ANCHOR_SELECTOR = "div.bpx-player-auxiliary";
const UI_LANGUAGE_STORAGE_KEY = "readable-captions:ui-language";

function readStoredUiLanguage(): PanelUiLanguage {
    try {
        return window.sessionStorage?.getItem(UI_LANGUAGE_STORAGE_KEY) === "en" ? "en" : "zh";
    } catch {
        return "zh";
    }
}

function saveStoredUiLanguage(language: PanelUiLanguage): void {
    try {
        window.sessionStorage?.setItem(UI_LANGUAGE_STORAGE_KEY, language);
    } catch {
        // Ignore restricted storage environments.
    }
}

export function startContentScript(): void {
    const controller = createContentController({
        routeKeyForUrl: getPlatformRouteKey,
        waitForAnchor(signal) {
            return waitForElm(ANCHOR_SELECTOR, { signal });
        },
        getAnchor() {
            return document.querySelector(ANCHOR_SELECTOR);
        },
        ensureHost: ensureHostInside,
        loadTranscript: getTranscriptForUrl,
        mountPanel,
        observeDom(listener) {
            const observer = new MutationObserver(() => listener());
            observer.observe(document.documentElement, { childList: true, subtree: true });
            return () => observer.disconnect();
        },
        initialUiLanguage: readStoredUiLanguage(),
        onUiLanguageChange: saveStoredUiLanguage,
    });

    void controller.navigate(location.href);
    watchRouteChange((url) => {
        void controller.navigate(url);
    });
}

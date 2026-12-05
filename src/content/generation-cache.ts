import type { GenerationTask } from "../generation/types";
import type { PanelCachedResults } from "../panel/types";

export const DEFAULT_GENERATION_CACHE_LIMIT = 5;

type StoredRouteCache = {
    subtitleUrl: string;
    generationSettingsKey: string;
    results: PanelCachedResults;
};

export type GenerationSessionCache = {
    get(routeKey: string, subtitleUrl: string, generationSettingsKey: string): PanelCachedResults | null;
    setTaskResult(
        routeKey: string,
        subtitleUrl: string,
        generationSettingsKey: string,
        task: GenerationTask,
        text: string,
        focus?: string,
    ): void;
    clear(): void;
};

function cloneResults(results: PanelCachedResults): PanelCachedResults {
    return {
        ...(results.overview ? { overview: { ...results.overview } } : {}),
        ...(results.intensive ? { intensive: { ...results.intensive } } : {}),
        ...(results.note ? { note: { ...results.note } } : {}),
    };
}

export function createGenerationSessionCache(
    maxEntries = DEFAULT_GENERATION_CACHE_LIMIT,
): GenerationSessionCache {
    const entries = new Map<string, StoredRouteCache>();

    return {
        get(routeKey, subtitleUrl, generationSettingsKey) {
            const entry = entries.get(routeKey);
            if (!entry) return null;
            if (
                entry.subtitleUrl !== subtitleUrl
                || entry.generationSettingsKey !== generationSettingsKey
            ) {
                entries.delete(routeKey);
                return null;
            }
            // Refresh LRU order.
            entries.delete(routeKey);
            entries.set(routeKey, entry);
            return cloneResults(entry.results);
        },

        setTaskResult(routeKey, subtitleUrl, generationSettingsKey, task, text, focus = "") {
            if (!routeKey || !generationSettingsKey || !text) return;

            const existing = entries.get(routeKey);
            const results: PanelCachedResults = existing
                && existing.subtitleUrl === subtitleUrl
                && existing.generationSettingsKey === generationSettingsKey
                ? cloneResults(existing.results)
                : {};

            if (task === "overview") {
                results.overview = { text, focus };
            } else if (task === "intensive") {
                results.intensive = { text };
            } else {
                results.note = { text };
            }

            entries.delete(routeKey);
            entries.set(routeKey, { subtitleUrl, generationSettingsKey, results });

            while (entries.size > maxEntries) {
                const oldestKey = entries.keys().next().value;
                if (oldestKey === undefined) break;
                entries.delete(oldestKey);
            }
        },

        clear() {
            entries.clear();
        },
    };
}

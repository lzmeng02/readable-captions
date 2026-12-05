import type { GenerationTask } from "../generation/types";
import type { PlatformTranscriptResult } from "../platforms/types";

export type PanelStatus = "loading" | "ready" | "error";
export type PanelUiLanguage = "zh" | "en";

export type PanelData = PlatformTranscriptResult & {
    status: PanelStatus;
    errorMessage?: string;
};

export type PanelCachedResults = {
    overview?: { text: string; focus: string };
    intensive?: { text: string };
    note?: { text: string };
};

export type PanelCallbacks = {
    onTranscriptChange?(result: PlatformTranscriptResult): void;
    initialUiLanguage?: PanelUiLanguage;
    onUiLanguageChange?(language: PanelUiLanguage): void;
    getCachedGeneration?(subtitleUrl: string, generationSettingsKey: string): PanelCachedResults | null;
    onGenerationComplete?(
        subtitleUrl: string,
        generationSettingsKey: string,
        task: GenerationTask,
        text: string,
        focus?: string,
    ): void;
    onGenerationCacheClear?(): void;
};

export type SubtitleSelectionUiState = {
    pendingSubtitleUrl: string | null;
    subtitleError: string | null;
};

export type PanelHandle = {
    updateData(next: PanelData): void;
    reset(next: PanelData): void;
    dispose(): void;
};

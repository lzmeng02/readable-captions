import type { Transcript } from "../transcript/model";

export type GenerationTask = "overview" | "intensive" | "note";

export const MAX_GENERATION_FOCUS_LENGTH = 2000;

// Only the title leaves the page: it anchors proper-noun spelling. URLs and ids add nothing for the model.
export type GenerationMetadata = {
    title: string;
};

export type GenerationRequest = {
    transcript: Transcript;
    task: GenerationTask;
    focus?: string;
    metadata?: GenerationMetadata;
};

import { MAX_GENERATION_FOCUS_LENGTH, type GenerationRequest, type GenerationTask } from "./types";
import { isGenerationErrorCode, type GenerationErrorCode } from "./errors";

export const GENERATION_STREAM_PORT = "readable-captions-generation-stream";

export type GenerationStreamClientMessage =
    | {
        type: "start";
        request: GenerationRequest;
    }
    | {
        type: "cancel";
    };

export type GenerationStreamBackgroundMessage =
    | {
        type: "token";
        /** One incremental content delta, not a cumulative snapshot. */
        text: string;
    }
    | {
        type: "done";
        text: string;
    }
    | {
        type: "error";
        code: GenerationErrorCode;
    };

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null;
}

function isGenerationTask(value: unknown): value is GenerationTask {
    return value === "overview" || value === "intensive" || value === "note";
}

export function isGenerationStartMessage(
    message: unknown,
): message is Extract<GenerationStreamClientMessage, { type: "start" }> {
    if (!isRecord(message) || message.type !== "start" || !isRecord(message.request)) {
        return false;
    }

    const request = message.request;
    if (!Array.isArray(request.transcript) || !isGenerationTask(request.task)) {
        return false;
    }

    if ("focus" in request) {
        return request.task === "overview"
            && typeof request.focus === "string"
            && request.focus.length <= MAX_GENERATION_FOCUS_LENGTH;
    }

    return true;
}

export function isGenerationCancelMessage(
    message: unknown,
): message is Extract<GenerationStreamClientMessage, { type: "cancel" }> {
    return isRecord(message) && message.type === "cancel";
}

export function isGenerationBackgroundMessage(message: unknown): message is GenerationStreamBackgroundMessage {
    if (!isRecord(message) || typeof message.type !== "string") {
        return false;
    }

    if (message.type === "token" || message.type === "done") {
        return typeof message.text === "string";
    }

    if (message.type === "error") {
        return isGenerationErrorCode(message.code);
    }

    return false;
}

import { describe, expect, it } from "vitest";
import { isGenerationStartMessage } from "../../../src/generation/protocol";
import { MAX_GENERATION_FOCUS_LENGTH } from "../../../src/generation/types";
import { generationRequest } from "../../helpers/generation";

describe("generation focus protocol", () => {
    it.each(["overview", "intensive", "note"])("accepts existing %s requests without focus", (task) => {
        expect(isGenerationStartMessage({
            type: "start",
            request: { ...generationRequest, task },
        })).toBe(true);
    });

    it.each([
        { label: "empty", focus: "" },
        { label: "whitespace", focus: " \n " },
        { label: "topic", focus: "部署成本" },
        { label: "maximum length", focus: "字".repeat(MAX_GENERATION_FOCUS_LENGTH) },
    ])("accepts $label focus for overview", ({ focus }) => {
        expect(isGenerationStartMessage({
            type: "start",
            request: { ...generationRequest, focus },
        })).toBe(true);
    });

    it.each([
        { label: "too long", focus: "字".repeat(MAX_GENERATION_FOCUS_LENGTH + 1) },
        { label: "padded beyond the limit", focus: `${" ".repeat(MAX_GENERATION_FOCUS_LENGTH)}a` },
        { label: "undefined", focus: undefined },
        { label: "null", focus: null },
        { label: "number", focus: 123 },
        { label: "object", focus: { prompt: "deployment" } },
        { label: "array", focus: ["deployment"] },
    ])("rejects $label focus", ({ focus }) => {
        expect(isGenerationStartMessage({
            type: "start",
            request: { ...generationRequest, focus },
        })).toBe(false);
    });

    it.each(["intensive", "note"])("rejects focus on %s even when blank", (task) => {
        for (const focus of ["部署成本", ""]) {
            expect(isGenerationStartMessage({
                type: "start",
                request: { ...generationRequest, task, focus },
            })).toBe(false);
        }
    });
});

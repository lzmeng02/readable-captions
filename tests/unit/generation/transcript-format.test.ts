import { describe, expect, it } from "vitest";
import {
    formatTranscriptForGeneration,
    MAX_COMPACT_BLOCK_CHARS,
    MAX_COMPACT_BLOCK_SECONDS,
    MAX_COMPACT_GAP_SECONDS,
} from "../../../src/generation/transcript-format";

describe("formatTranscriptForGeneration", () => {
    it("merges consecutive short ASR lines within the 18s window into one timestamped block", () => {
        const formatted = formatTranscriptForGeneration([
            { from: 0, to: 3, content: "大家好" },
            { from: 3, to: 7, content: "今天聊聊本地部署" },
            { from: 7, to: 12, content: "首先是成本问题" },
            { from: MAX_COMPACT_BLOCK_SECONDS, to: 22, content: "接下来看维护成本" },
        ]);

        expect(formatted).toBe(
            "[00:00] 大家好 今天聊聊本地部署 首先是成本问题\n"
            + "[00:18] 接下来看维护成本",
        );
    });

    it("starts a new block when there is a pause longer than the gap threshold", () => {
        const formatted = formatTranscriptForGeneration([
            { from: 0, to: 3, content: "第一段话" },
            { from: 3 + MAX_COMPACT_GAP_SECONDS + 1, to: 11, content: "停顿后的新话题" },
        ]);

        expect(formatted).toBe(
            "[00:00] 第一段话\n"
            + "[00:08] 停顿后的新话题",
        );
    });

    it("starts a new block when merging would exceed the character cap", () => {
        const longChunk = "测".repeat(MAX_COMPACT_BLOCK_CHARS - 20);
        const formatted = formatTranscriptForGeneration([
            { from: 10, to: 14, content: longChunk },
            { from: 14, to: 18, content: "补".repeat(30) },
        ]);

        expect(formatted).toBe(
            `[00:10] ${longChunk}\n`
            + `[00:14] ${"补".repeat(30)}`,
        );
    });

    it("skips empty or sanitizer-cleared lines and preserves non-monotonic boundaries", () => {
        const formatted = formatTranscriptForGeneration(
            [
                { from: 5, to: 6, content: "   " },
                { from: 10, to: 12, content: "<transcript>" },
                { from: 12, to: 15, content: "有效内容" },
                { from: 8, to: 10, content: "时间回退片段" },
            ],
            (value) => value.replace(/<\/?transcript>/gi, ""),
        );

        expect(formatted).toBe(
            "[00:12] 有效内容\n"
            + "[00:08] 时间回退片段",
        );
    });
});

// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
    attachVideoTimeSync,
    findActiveTranscriptIndex,
    findPlayerVideo,
    findTranscriptMatchIndices,
} from "../../../src/panel/video-sync";

afterEach(() => {
    document.body.replaceChildren();
});

describe("findActiveTranscriptIndex", () => {
    const transcript = [
        { from: 2, to: 5, content: "first" },
        { from: 6, to: 10, content: "second" },
        { from: 15, to: 15, content: "zero-length" },
        { from: 20, to: 25, content: "last" },
    ];

    it("returns -1 for empty, negative, NaN, or pre-first-line times", () => {
        expect(findActiveTranscriptIndex(null, 5)).toBe(-1);
        expect(findActiveTranscriptIndex([], 5)).toBe(-1);
        expect(findActiveTranscriptIndex(transcript, -1)).toBe(-1);
        expect(findActiveTranscriptIndex(transcript, Number.NaN)).toBe(-1);
        expect(findActiveTranscriptIndex(transcript, 1.5)).toBe(-1);
    });

    it("locates active lines and returns -1 during silent gaps", () => {
        expect(findActiveTranscriptIndex(transcript, 2)).toBe(0);
        expect(findActiveTranscriptIndex(transcript, 4.9)).toBe(0);
        expect(findActiveTranscriptIndex(transcript, 5.5)).toBe(-1);
        expect(findActiveTranscriptIndex(transcript, 8)).toBe(1);
        expect(findActiveTranscriptIndex(transcript, 12)).toBe(-1);
        expect(findActiveTranscriptIndex(transcript, 16)).toBe(2);
        expect(findActiveTranscriptIndex(transcript, 22)).toBe(3);
        expect(findActiveTranscriptIndex(transcript, 26)).toBe(-1);
    });

    it("handles large transcripts efficiently via binary search", () => {
        const longTranscript = Array.from({ length: 3000 }, (_, index) => ({
            from: index * 2,
            to: index * 2 + 1.8,
            content: `line ${index}`,
        }));

        expect(findActiveTranscriptIndex(longTranscript, 0)).toBe(0);
        expect(findActiveTranscriptIndex(longTranscript, 2468.5)).toBe(1234);
        expect(findActiveTranscriptIndex(longTranscript, 5999)).toBe(2999);
    });
});

describe("findTranscriptMatchIndices", () => {
    it("matches case-insensitively and ignores blank queries", () => {
        const transcript = [
            { from: 0, to: 2, content: "Deploy with Docker" },
            { from: 2, to: 4, content: "Monitor costs" },
            { from: 4, to: 6, content: "docker compose setup" },
        ];

        expect(findTranscriptMatchIndices(transcript, "   ")).toEqual([]);
        expect(findTranscriptMatchIndices(transcript, "DOCKER")).toEqual([0, 2]);
        expect(findTranscriptMatchIndices(transcript, "missing")).toEqual([]);
    });
});

describe("findPlayerVideo and attachVideoTimeSync", () => {
    it("prefers the Bilibili player wrapper video over stray videos", () => {
        const stray = document.createElement("video");
        const wrapper = document.createElement("div");
        wrapper.className = "bpx-player-video-wrap";
        const player = document.createElement("video");
        wrapper.append(player);
        document.body.append(stray, wrapper);

        expect(findPlayerVideo(document)).toBe(player);
    });

    it("tracks timeupdate/seeked events, reattaches when video is replaced, and cleans up on dispose", () => {
        const first = document.createElement("video");
        document.body.append(first);
        const onTimeChange = vi.fn();

        const sync = attachVideoTimeSync(onTimeChange, document);
        first.currentTime = 12;
        first.dispatchEvent(new Event("timeupdate"));
        expect(onTimeChange).toHaveBeenCalledWith(12);

        first.remove();
        const second = document.createElement("video");
        document.body.append(second);
        second.currentTime = 45;
        sync.syncNow();
        expect(onTimeChange).toHaveBeenLastCalledWith(45);

        second.currentTime = 50;
        second.dispatchEvent(new Event("seeked"));
        expect(onTimeChange).toHaveBeenLastCalledWith(50);

        sync.dispose();
        second.currentTime = 60;
        second.dispatchEvent(new Event("timeupdate"));
        expect(onTimeChange).toHaveBeenCalledTimes(3);
    });

    it("degrades silently when no video element exists", () => {
        const onTimeChange = vi.fn();
        const sync = attachVideoTimeSync(onTimeChange, document);
        sync.syncNow();
        sync.dispose();
        expect(onTimeChange).not.toHaveBeenCalled();
    });
});

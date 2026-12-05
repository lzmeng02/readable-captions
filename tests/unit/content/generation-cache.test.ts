import { describe, expect, it } from "vitest";
import { createGenerationSessionCache } from "../../../src/content/generation-cache";

describe("createGenerationSessionCache", () => {
    it("stores and restores completed results per route, subtitle, and settings key", () => {
        const cache = createGenerationSessionCache(3);
        cache.setTaskResult("bilibili:BV1a:p=1", "https://sub/a.json", "key-1", "overview", "# Summary", "成本");
        cache.setTaskResult("bilibili:BV1a:p=1", "https://sub/a.json", "key-1", "intensive", "# Reading");
        cache.setTaskResult("bilibili:BV1a:p=1", "https://sub/a.json", "key-1", "note", "# Note");

        expect(cache.get("bilibili:BV1a:p=1", "https://sub/a.json", "key-1")).toEqual({
            overview: { text: "# Summary", focus: "成本" },
            intensive: { text: "# Reading" },
            note: { text: "# Note" },
        });
    });

    it("invalidates a cached route when subtitleUrl or generationSettingsKey changes", () => {
        const cache = createGenerationSessionCache(3);
        cache.setTaskResult("bilibili:BV1a:p=1", "https://sub/a.json", "key-1", "overview", "# Summary");

        expect(cache.get("bilibili:BV1a:p=1", "https://sub/b.json", "key-1")).toBeNull();
        cache.setTaskResult("bilibili:BV1a:p=1", "https://sub/a.json", "key-1", "overview", "# Summary");
        expect(cache.get("bilibili:BV1a:p=1", "https://sub/a.json", "key-2")).toBeNull();
    });

    it("evicts the least-recently-used video beyond the entry limit", () => {
        const cache = createGenerationSessionCache(2);
        cache.setTaskResult("bilibili:BV1a:p=1", "https://sub/a.json", "key-1", "overview", "A");
        cache.setTaskResult("bilibili:BV1b:p=1", "https://sub/b.json", "key-1", "overview", "B");

        // Touch A so B becomes the oldest entry.
        expect(cache.get("bilibili:BV1a:p=1", "https://sub/a.json", "key-1")?.overview?.text).toBe("A");

        cache.setTaskResult("bilibili:BV1c:p=1", "https://sub/c.json", "key-1", "overview", "C");

        expect(cache.get("bilibili:BV1b:p=1", "https://sub/b.json", "key-1")).toBeNull();
        expect(cache.get("bilibili:BV1a:p=1", "https://sub/a.json", "key-1")?.overview?.text).toBe("A");
        expect(cache.get("bilibili:BV1c:p=1", "https://sub/c.json", "key-1")?.overview?.text).toBe("C");
    });

    it("clears all cached videos on clear()", () => {
        const cache = createGenerationSessionCache(5);
        cache.setTaskResult("bilibili:BV1a:p=1", "https://sub/a.json", "key-1", "overview", "A");
        cache.clear();
        expect(cache.get("bilibili:BV1a:p=1", "https://sub/a.json", "key-1")).toBeNull();
    });
});

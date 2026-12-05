// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountPanel } from "../../../src/panel/mount";
import type { PanelData, PanelHandle } from "../../../src/panel/types";

const mocks = vi.hoisted(() => ({
    stopSettings: vi.fn(),
    fetchSubtitleBody: vi.fn(),
}));

vi.mock("../../../src/settings/public-client", async () => {
    const { DEFAULT_PUBLIC_SETTINGS } = await import("../../../src/settings/public");
    return {
        watchPublicSettings(listener: (settings: typeof DEFAULT_PUBLIC_SETTINGS) => void) {
            listener({ ...DEFAULT_PUBLIC_SETTINGS, generationEnabled: false });
            return mocks.stopSettings;
        },
    };
});

vi.mock("../../../src/platforms/bilibili/api", () => ({
    fetchBilibiliSubtitleBody: mocks.fetchSubtitleBody,
}));

const handles: PanelHandle[] = [];

const sampleData: PanelData = {
    status: "ready",
    source: "human_view",
    subtitleUrl: "https://subtitle.example/a.json",
    availableSubtitles: [
        { lan_doc: "中文", subtitle_url: "https://subtitle.example/a.json" },
        { lan_doc: "English", subtitle_url: "https://subtitle.example/b.json" },
    ],
    transcript: [
        { from: 0, to: 4, content: "介绍本地部署与成本" },
        { from: 5, to: 10, content: "使用 Docker 跑服务" },
        { from: 12, to: 18, content: "控制部署后的维护成本" },
    ],
};

function mountOriginalPanel(data: PanelData = sampleData): { host: HTMLElement; handle: PanelHandle } {
    const host = document.createElement("section");
    document.body.append(host);
    const handle = mountPanel(host, data);
    handles.push(handle);
    return { host, handle };
}

function searchInput(host: HTMLElement): HTMLInputElement {
    const input = host.shadowRoot?.querySelector<HTMLInputElement>(".transcript-search-input");
    if (!input) throw new Error("Missing transcript search input");
    return input;
}

function typeSearch(host: HTMLElement, value: string): void {
    const input = searchInput(host);
    input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
}

async function flushPromises(): Promise<void> {
    for (let index = 0; index < 4; index += 1) {
        await Promise.resolve();
    }
}

beforeEach(() => {
    document.body.replaceChildren();
    vi.clearAllMocks();
});

afterEach(() => {
    for (const handle of handles.splice(0)) handle.dispose();
    document.body.replaceChildren();
});

describe("Original tab search and playback highlight", () => {
    it("highlights matches safely, steps through results, and stops keyboard propagation", () => {
        const { host } = mountOriginalPanel();
        const pageKeydown = vi.fn();
        document.addEventListener("keydown", pageKeydown);

        try {
            typeSearch(host, "成本");
            expect.soft(host.shadowRoot?.querySelector(".search-count")?.textContent?.trim()).toBe("1/2");
            expect.soft(host.shadowRoot?.querySelectorAll("mark.search-mark")).toHaveLength(2);
            expect.soft(host.shadowRoot?.querySelector("button.line.search-current")?.getAttribute("data-line-index"))
                .toBe("0");

            const enterEvent = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, composed: true, cancelable: true });
            searchInput(host).dispatchEvent(enterEvent);
            expect.soft(pageKeydown).not.toHaveBeenCalled();
            expect.soft(host.shadowRoot?.querySelector(".search-count")?.textContent?.trim()).toBe("2/2");
            expect.soft(host.shadowRoot?.querySelector("button.line.search-current")?.getAttribute("data-line-index"))
                .toBe("2");

            host.shadowRoot?.querySelector<HTMLButtonElement>(".search-prev")?.click();
            expect.soft(host.shadowRoot?.querySelector(".search-count")?.textContent?.trim()).toBe("1/2");

            const escapeEvent = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true, cancelable: true });
            searchInput(host).dispatchEvent(escapeEvent);
            expect.soft(searchInput(host).value).toBe("");
            expect(host.shadowRoot?.querySelectorAll("mark.search-mark")).toHaveLength(0);
        } finally {
            document.removeEventListener("keydown", pageKeydown);
        }
    });

    it("highlights the currently playing caption line and cleans up video listeners on dispose", () => {
        const video = document.createElement("video");
        document.body.append(video);
        const { host, handle } = mountOriginalPanel();

        video.currentTime = 7;
        video.dispatchEvent(new Event("timeupdate"));

        const active = host.shadowRoot?.querySelector<HTMLButtonElement>("button.line.playing");
        expect.soft(active?.getAttribute("data-line-index")).toBe("1");
        expect.soft(active?.getAttribute("aria-current")).toBe("true");
        expect.soft(host.shadowRoot?.querySelector(".locate-active-btn")).not.toBeNull();

        handle.dispose();
        video.currentTime = 15;
        video.dispatchEvent(new Event("timeupdate"));
        expect(host.shadowRoot?.querySelector<HTMLButtonElement>("button.line.playing")?.getAttribute("data-line-index"))
            .toBe("1");
    });

    it("resets search state on successful language switch and video reset", async () => {
        mocks.fetchSubtitleBody.mockResolvedValueOnce({
            subtitleUrl: "https://subtitle.example/b.json",
            body: [{ from: 0, to: 5, content: "English captions" }],
        });
        const { host, handle } = mountOriginalPanel();

        typeSearch(host, "成本");
        expect(searchInput(host).value).toBe("成本");

        const select = host.shadowRoot!.querySelector<HTMLSelectElement>("select.lang-select")!;
        select.value = "https://subtitle.example/b.json";
        select.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
        await flushPromises();

        expect.soft(searchInput(host).value).toBe("");
        expect.soft(host.shadowRoot?.querySelectorAll("mark.search-mark")).toHaveLength(0);

        typeSearch(host, "English");
        expect(host.shadowRoot?.querySelector(".search-count")?.textContent?.trim()).toBe("1/1");

        handle.reset({ ...sampleData, cid: 99 });
        expect(searchInput(host).value).toBe("");
    });
});

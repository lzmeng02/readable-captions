// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "lit";
import { panelTemplate, type Mode, type PanelUiOptions } from "../../../src/panel/panel-view";
import type { PanelData } from "../../../src/panel/types";

const readyOptions: PanelUiOptions = {
    generationEnabled: true,
    settingsStatus: "ready",
    settingsError: null,
    actionFeedback: null,
    isCollapsed: false,
    onCollapsedChange: () => undefined,
    isMenuOpen: false,
    onMenuOpenChange: () => undefined,
};

function renderPanel(
    task: Mode | "note",
    text: string,
    options: { streaming?: boolean; source?: PanelData["source"]; language?: "zh" | "en" } = {},
): ShadowRoot {
    const host = document.createElement("section");
    document.body.append(host);
    const shadow = host.attachShadow({ mode: "open" });
    const generation = {
        text,
        isGenerating: options.streaming ?? false,
        error: null,
        onRetry: vi.fn(),
    };
    render(panelTemplate(
        task === "note" ? "original" : task,
        vi.fn(),
        {
            status: "ready",
            source: options.source ?? "human_view",
            transcript: [{ from: 0, to: 1, content: "Source captions" }],
        },
        vi.fn(),
        options.language ?? "zh",
        undefined,
        generation,
        undefined,
        undefined,
        undefined,
        undefined,
        readyOptions,
        task === "note" ? {
            ...generation,
            isOpen: true,
            onOpen: vi.fn(),
            onClose: vi.fn(),
            onCopy: vi.fn(),
            onDownload: vi.fn(),
        } : undefined,
    ), shadow);
    return shadow;
}

afterEach(() => document.body.replaceChildren());

describe("generated Markdown trust boundary", () => {
    it.each(["overview", "intensive", "note"] as const)(
        "removes automatic external resources from streaming and completed %s previews",
        (task) => {
            const text = `![beacon](https://example.invalid/pixel?video=private-id)

<p style="background-image: url(https://example.invalid/css)">Readable text</p>
<picture><source srcset="https://example.invalid/picture"><img src="https://example.invalid/image"></picture>
<audio src="https://example.invalid/audio"><source src="https://example.invalid/source"></audio>
<video src="https://example.invalid/video" poster="https://example.invalid/poster"></video>
<svg><image href="https://example.invalid/svg"></image><use href="https://example.invalid/symbol#icon"></use></svg>
<iframe src="https://example.invalid/frame"></iframe>
<object data="https://example.invalid/object"></object><embed src="https://example.invalid/embed">
<link rel="stylesheet" href="https://example.invalid/style">
<style>@import url(https://example.invalid/import);</style>
<a href="https://example.invalid/reference" ping="https://example.invalid/ping">Reference</a>`;

            for (const streaming of [true, false]) {
                const preview = renderPanel(task, text, { streaming }).querySelector(".markdown-body")!;
                expect(preview.textContent).toContain("Readable text");
                expect(preview.querySelector("img, picture, source, audio, video, svg, iframe, object, embed, link, style")).toBeNull();
                expect(preview.querySelector("[src], [srcset], [style], [poster], [data], [ping]")).toBeNull();
                expect(preview.querySelector("a")?.getAttribute("href")).toBe("https://example.invalid/reference");
            }
        },
    );

    it("removes scripts, event handlers and javascript links", () => {
        const preview = renderPanel("overview", `<script>alert('unsafe')</script>
<p onclick="alert('unsafe')">Safe paragraph</p>
<a href="javascript:alert('unsafe')" onmouseover="alert('unsafe')">Unsafe link</a>
<form action="https://example.invalid"><input autofocus onfocus="alert('unsafe')"></form>`)
            .querySelector(".markdown-body")!;

        expect(preview.textContent).toContain("Safe paragraph");
        expect(preview.querySelector("script, form, input")).toBeNull();
        expect(preview.querySelector("a")?.hasAttribute("href")).toBe(false);
        for (const element of preview.querySelectorAll("*")) {
            expect([...element.attributes].some((attribute) => attribute.name.startsWith("on"))).toBe(false);
        }
    });

    it("preserves ordinary Markdown, manually followed links and timestamp seeking", () => {
        const video = document.createElement("video");
        document.body.append(video);
        const play = vi.spyOn(video, "play").mockResolvedValue(undefined);
        const preview = renderPanel("intensive", `# Main point

**[01:23]** Read *carefully* and ~~skip repetition~~.

> Supporting evidence

1. First step
2. Second step

| Topic | Detail |
| --- | --- |
| One | Two |

\`\`\`typescript
const value = "<safe>";
\`\`\`

[Reference](https://example.invalid/reference "Source")`)
            .querySelector(".markdown-body")!;

        expect(preview.querySelector("h1")?.textContent).toBe("Main point");
        expect(preview.querySelector("em")?.textContent).toBe("carefully");
        expect(preview.querySelector("del")?.textContent).toBe("skip repetition");
        expect(preview.querySelectorAll("ol li")).toHaveLength(2);
        expect(preview.querySelector("blockquote")?.textContent).toContain("Supporting evidence");
        expect(preview.querySelectorAll("table td")).toHaveLength(2);
        expect(preview.querySelector("pre code")?.textContent).toContain('const value = "<safe>";');
        expect(preview.querySelector("a")?.getAttribute("href")).toBe("https://example.invalid/reference");
        expect(preview.querySelector("a")?.getAttribute("title")).toBe("Source");

        preview.querySelector<HTMLElement>("strong")!.click();
        expect(video.currentTime).toBe(0);
        expect(play).not.toHaveBeenCalled();
        preview.querySelector<HTMLButtonElement>("button.timestamp-link")!.click();
        expect(video.currentTime).toBe(83);
        expect(play).toHaveBeenCalledOnce();
    });

    it.each(["human_view", "ai_wbi"] as const)("does not infer caption authorship from %s", (source) => {
        const chinese = renderPanel("original", "", { source }).querySelector(".meta-info")!;
        expect(chinese.textContent).toContain("来源：字幕");
        expect(chinese.textContent).not.toMatch(/人工|AI/);
        const english = renderPanel("original", "", { source, language: "en" }).querySelector(".meta-info")!;
        expect(english.textContent).toContain("Source: Captions");
        expect(english.textContent).not.toMatch(/Human|AI/);
    });
});

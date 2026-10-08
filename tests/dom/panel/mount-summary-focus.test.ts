// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountPanel } from "../../../src/panel/mount";
import type { PanelData, PanelHandle } from "../../../src/panel/types";
import type { StreamingGenerationOptions } from "../../../src/generation/llm-provider";
import { MAX_GENERATION_FOCUS_LENGTH } from "../../../src/generation/types";
import { DEFAULT_PUBLIC_SETTINGS } from "../../../src/settings/public";
import type { PublicExtensionSettings } from "../../../src/settings/types";

const mocks = vi.hoisted(() => ({
    settings: [] as Array<{
        next: (settings: PublicExtensionSettings) => void;
        error: (error: Error) => void;
    }>,
    requests: [] as Array<{ options: StreamingGenerationOptions; controller: AbortController }>,
    fetchSubtitle: vi.fn(),
}));

vi.mock("../../../src/settings/public-client", () => ({
    watchPublicSettings(next: (settings: PublicExtensionSettings) => void, error: (error: Error) => void) {
        mocks.settings.push({ next, error });
        return vi.fn();
    },
}));
vi.mock("../../../src/generation/llm-provider", () => ({
    streamGeneration(options: StreamingGenerationOptions) {
        const controller = new AbortController();
        mocks.requests.push({ options, controller });
        return controller;
    },
}));
vi.mock("../../../src/platforms/bilibili/api", () => ({ fetchBilibiliSubtitleBody: mocks.fetchSubtitle }));

const settings: PublicExtensionSettings = {
    ...DEFAULT_PUBLIC_SETTINGS,
    defaultTab: "overview",
    generationEnabled: true,
    generationSettingsKey: "stable-test-settings",
};
const initialData: PanelData = {
    status: "ready",
    source: "human_view",
    transcript: [{ from: 0, to: 8, content: "Complete video context" }, { from: 8, to: 15, content: "Setup costs" }],
    subtitleUrl: "https://subtitle.example/a.json",
    availableSubtitles: [
        { lan_doc: "A", subtitle_url: "https://subtitle.example/a.json" },
        { lan_doc: "B", subtitle_url: "https://subtitle.example/b.json" },
    ],
};
const handles: PanelHandle[] = [];

function mount() {
    const host = document.createElement("section");
    document.body.append(host);
    const handle = mountPanel(host, initialData);
    handles.push(handle);
    mocks.settings.at(-1)!.next(settings);
    return { host, handle };
}

function input(host: HTMLElement): HTMLTextAreaElement {
    const field = host.shadowRoot?.querySelector<HTMLTextAreaElement>("#summary-focus-input");
    if (!field) throw new Error("Missing summary focus field");
    return field;
}

function edit(host: HTMLElement, value: string): void {
    if (host.shadowRoot?.querySelector<HTMLFormElement>(".summary-focus")?.hidden) {
        host.shadowRoot.querySelector<HTMLButtonElement>(".summary-focus-toggle")!.click();
    }
    const field = input(host);
    field.value = value;
    field.dispatchEvent(new Event("input", { bubbles: true }));
}

function submit(host: HTMLElement): void {
    const button = host.shadowRoot?.querySelector<HTMLButtonElement>(".summary-submit");
    if (!button) throw new Error("Missing summary submit button");
    button.click();
}

function tab(host: HTMLElement, label: string): void {
    const button = [...host.shadowRoot!.querySelectorAll<HTMLButtonElement>(".tab")]
        .find((element) => element.textContent?.trim() === label);
    if (!button) throw new Error(`Missing tab ${label}`);
    button.click();
}

function changeSubtitle(host: HTMLElement): void {
    tab(host, "原文");
    const select = host.shadowRoot!.querySelector<HTMLSelectElement>(".lang-select")!;
    select.value = "https://subtitle.example/b.json";
    select.dispatchEvent(new Event("change", { bubbles: true }));
}

async function flush(): Promise<void> {
    for (let index = 0; index < 4; index += 1) await Promise.resolve();
}

beforeEach(() => {
    document.body.replaceChildren();
    mocks.settings.length = 0;
    mocks.requests.length = 0;
    vi.clearAllMocks();
});

afterEach(() => {
    for (const handle of handles.splice(0)) handle.dispose();
    document.body.replaceChildren();
});

describe("summary focus lifecycle", () => {
    it("folds the editor after completion, restores keyboard focus, and reopens without a request", () => {
        const { host } = mount();
        edit(host, "部署成本");
        const button = host.shadowRoot!.querySelector<HTMLButtonElement>(".summary-submit")!;
        button.focus();
        submit(host);
        expect(host.shadowRoot!.activeElement).toBe(host.shadowRoot!.querySelector('.summary-focus button[aria-expanded="true"]'));
        mocks.requests.at(-1)!.options.onDone("Final summary [00:08]");
        const editor = host.shadowRoot!.querySelector<HTMLFormElement>(".summary-focus")!;
        const toggle = host.shadowRoot!.querySelector<HTMLButtonElement>(".summary-focus-toggle")!;
        expect(editor.hidden).toBe(true);
        expect(host.shadowRoot!.activeElement).toBe(toggle);
        expect(host.shadowRoot!.querySelector(".generation-title")).toBeNull();
        expect(host.shadowRoot!.querySelector(".summary-context")?.textContent).toContain("部署成本");
        const count = mocks.requests.length;
        toggle.click();
        expect(editor.hidden).toBe(false);
        expect(input(host).value).toBe("部署成本");
        expect(host.shadowRoot!.activeElement).toBe(input(host));
        expect(mocks.requests).toHaveLength(count);
    });

    it("keeps an actively edited focus open when a generation completes", () => {
        const { host } = mount();
        input(host).focus();
        mocks.requests[0]!.options.onDone("Complete default summary");
        expect(host.shadowRoot!.querySelector<HTMLFormElement>(".summary-focus")!.hidden).toBe(false);
        expect(host.shadowRoot!.activeElement).toBe(input(host));
    });

    it("keeps collapsed drafts local and regenerates only the submitted focus", () => {
        const { host, handle } = mount();
        edit(host, "submitted focus");
        submit(host);
        mocks.requests.at(-1)!.options.onDone("Complete");
        edit(host, "draft only");
        host.shadowRoot!.querySelector<HTMLButtonElement>('.summary-focus button[aria-expanded="true"]')!.click();
        expect(host.shadowRoot!.querySelector<HTMLFormElement>(".summary-focus")!.hidden).toBe(true);
        expect(host.shadowRoot!.querySelector(".draft-indicator")).not.toBeNull();
        tab(host, "原文");
        tab(host, "总结");
        expect(host.shadowRoot!.querySelector<HTMLFormElement>(".summary-focus")!.hidden).toBe(true);
        const refresh = host.shadowRoot!.querySelector<HTMLButtonElement>(".summary-refresh")!;
        refresh.focus();
        refresh.click();
        expect(host.shadowRoot!.activeElement).toBe(host.shadowRoot!.querySelector(".summary-focus-toggle"));
        expect(mocks.requests.at(-1)!.options.request.focus).toBe("submitted focus");
        expect(input(host).value).toBe("draft only");
        handle.reset({ ...initialData, cid: 222 });
        tab(host, "总结");
        expect(host.shadowRoot!.querySelector<HTMLFormElement>(".summary-focus")!.hidden).toBe(false);
        expect(input(host).value).toBe("");
    });

    it("generates a default summary and keeps edits local until explicit submission", () => {
        const { host } = mount();
        const original = mocks.requests[0]!;
        expect(original.options.request).not.toHaveProperty("focus");
        const field = input(host);
        field.focus();
        edit(host, "  部署成本和踩坑  ");
        field.setSelectionRange(3, 3);
        original.options.onDone("Default summary");
        expect(mocks.requests).toHaveLength(1);
        expect(input(host)).toBe(field);
        expect(field.selectionStart).toBe(3);
        expect(field.value).toBe("  部署成本和踩坑  ");
        expect(host.shadowRoot?.querySelector(".summary-context")?.textContent).toContain("整个视频");
        expect(host.shadowRoot?.querySelector(".summary-draft-hint")?.textContent).toContain("点击按钮");

        submit(host);
        expect(mocks.requests).toHaveLength(2);
        expect(mocks.requests[1]!.options.request.focus).toBe("部署成本和踩坑");
        expect(mocks.requests[1]!.options.request.transcript).toEqual(initialData.transcript);
        expect(host.shadowRoot?.querySelector(".summary-context")?.textContent).toContain("部署成本和踩坑");
    });

    it("cancels superseded generation and ignores its late tokens, completion and error", () => {
        const { host } = mount();
        edit(host, "成本");
        submit(host);
        const first = mocks.requests.at(-1)!;
        const count = mocks.requests.length;
        submit(host);
        expect(mocks.requests).toHaveLength(count);
        edit(host, "作者为什么反对这个方案");
        submit(host);
        expect(first.controller.signal.aborted).toBe(true);
        const latest = mocks.requests.at(-1)!;
        latest.options.onDone("Current answer");
        first.options.onToken("Stale partial");
        first.options.onDone("Stale answer");
        first.options.onError(new Error("Stale failure"));
        expect(host.shadowRoot?.querySelector(".markdown-body")?.textContent).toContain("Current answer");
        expect(host.shadowRoot?.textContent).not.toContain("Stale");
        expect(mocks.requests[0]!.controller.signal.aborted).toBe(true);
    });

    it("retries the submitted focus without silently sending a newer draft", () => {
        const { host } = mount();
        edit(host, "部署成本");
        submit(host);
        mocks.requests.at(-1)!.options.onError(new Error("Request failed"));
        edit(host, "尚未提交的新问题");
        host.shadowRoot!.querySelector<HTMLButtonElement>(".retry-btn")!.click();
        expect(mocks.requests.at(-1)!.options.request.focus).toBe("部署成本");
        expect(input(host).value).toBe("尚未提交的新问题");
        expect(host.shadowRoot?.querySelector(".summary-context")?.textContent).toContain("部署成本");
    });

    it("returns to a whole-video summary on blank submission and isolates other tasks", () => {
        const { host } = mount();
        edit(host, "部署成本");
        submit(host);
        mocks.requests.at(-1)!.options.onDone("Focused answer");
        tab(host, "阅读稿");
        expect(mocks.requests.at(-1)!.options.request.task).toBe("intensive");
        expect(mocks.requests.at(-1)!.options.request).not.toHaveProperty("focus");
        host.shadowRoot!.querySelector<HTMLButtonElement>('button[title="更多"]')!.click();
        host.shadowRoot!.querySelector<HTMLButtonElement>("button.overflow-item")!.click();
        expect(mocks.requests.at(-1)!.options.request.task).toBe("note");
        expect(mocks.requests.at(-1)!.options.request).not.toHaveProperty("focus");
        host.shadowRoot!.querySelector<HTMLButtonElement>(".note-close")!.click();
        tab(host, "总结");
        expect(input(host).value).toBe("部署成本");
        edit(host, " \n ");
        submit(host);
        expect(mocks.requests.at(-1)!.options.request).not.toHaveProperty("focus");
    });

    it("keeps focus isolated per panel and clears it on video reset and disposal", () => {
        const first = mount();
        edit(first.host, "first video focus");
        submit(first.host);
        const oldRequest = mocks.requests.at(-1)!;
        const second = mount();
        expect(input(second.host).value).toBe("");
        first.handle.reset({ ...initialData, cid: 200 });
        tab(first.host, "总结");
        expect(input(first.host).value).toBe("");
        expect(mocks.requests.at(-1)!.options.request).not.toHaveProperty("focus");
        expect(oldRequest.controller.signal.aborted).toBe(true);
        oldRequest.options.onDone("Wrong video");
        expect(first.host.shadowRoot?.textContent).not.toContain("Wrong video");

        const disposedRequest = mocks.requests.at(-1)!;
        first.handle.dispose();
        const count = mocks.requests.length;
        edit(first.host, "post-dispose edit");
        submit(first.host);
        disposedRequest.options.onDone("Disposed answer");
        expect(mocks.requests).toHaveLength(count);
        expect(disposedRequest.controller.signal.aborted).toBe(true);
        expect(first.host.shadowRoot?.textContent).not.toContain("Disposed answer");
    });

    it("retains committed focus and draft after failed language changes, clearing both only on success", async () => {
        const { host } = mount();
        edit(host, "submitted focus");
        submit(host);
        mocks.requests.at(-1)!.options.onDone("Committed answer");
        edit(host, "unsent draft");
        mocks.fetchSubtitle.mockRejectedValueOnce(new Error("Subtitle unavailable"));
        changeSubtitle(host);
        await flush();
        tab(host, "总结");
        expect(input(host).value).toBe("unsent draft");
        expect(host.shadowRoot?.querySelector(".summary-context")?.textContent).toContain("submitted focus");
        expect(host.shadowRoot?.querySelector(".markdown-body")?.textContent).toContain("Committed answer");

        mocks.fetchSubtitle.mockResolvedValueOnce({ body: [{ from: 0, to: 3, content: "Other language" }] });
        changeSubtitle(host);
        await flush();
        tab(host, "总结");
        expect(input(host).value).toBe("");
        expect(mocks.requests.at(-1)!.options.request).not.toHaveProperty("focus");
        expect(mocks.requests.at(-1)!.options.request.transcript?.[0]?.content).toBe("Other language");
    });

    it("preserves completed focused results and draft across same-settings reconnect without new requests", () => {
        const { host } = mount();
        edit(host, "submitted focus");
        submit(host);
        mocks.requests.at(-1)!.options.onDone("Saved answer");
        edit(host, "unsent draft");
        const count = mocks.requests.length;
        mocks.settings[0]!.error(new Error("Disconnected"));
        expect(host.shadowRoot?.querySelector(".summary-submit")).toBeNull();
        mocks.settings[0]!.next(settings);
        expect(mocks.requests).toHaveLength(count);
        expect(input(host).value).toBe("unsent draft");
        expect(host.shadowRoot?.querySelector(".summary-context")?.textContent).toContain("submitted focus");
        expect(host.shadowRoot?.querySelector(".markdown-body")?.textContent).toContain("Saved answer");
    });

    it("does not expose focus controls when generation is disabled and rejects oversized input", () => {
        const { host } = mount();
        edit(host, "x".repeat(MAX_GENERATION_FOCUS_LENGTH + 1));
        const form = host.shadowRoot!.querySelector<HTMLFormElement>(".summary-focus")!;
        expect(host.shadowRoot!.querySelector<HTMLButtonElement>(".summary-submit")!.disabled).toBe(true);
        form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
        expect(mocks.requests).toHaveLength(1);
        mocks.settings[0]!.next({ ...settings, generationEnabled: false });
        expect(host.shadowRoot?.querySelector(".summary-focus")).toBeNull();
        form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
        expect(mocks.requests).toHaveLength(1);
    });

    it("renders submitted focus as plain text rather than executable Markdown or HTML", () => {
        const { host } = mount();
        const focus = '<img src="https://example.invalid/pixel" onerror="alert(1)"> **costs**';
        edit(host, focus);
        submit(host);
        expect(host.shadowRoot?.querySelector(".summary-context")?.textContent).toContain(focus);
        expect(host.shadowRoot?.querySelector("img")).toBeNull();
        expect(host.shadowRoot?.querySelector(".summary-context strong")).toBeNull();
    });

    it("keeps typing and IME key events from bubbling into the host page without cancelling input", () => {
        const { host } = mount();
        const pageShortcut = vi.fn();
        for (const name of ["keydown", "keyup", "keypress"]) {
            document.addEventListener(name, pageShortcut);
            try {
                const event = new KeyboardEvent(name, {
                    key: " ", bubbles: true, composed: true, cancelable: true, isComposing: true,
                });
                input(host).dispatchEvent(event);
                expect(event.defaultPrevented).toBe(false);
                expect(pageShortcut).not.toHaveBeenCalled();
            } finally {
                document.removeEventListener(name, pageShortcut);
            }
        }
    });
});

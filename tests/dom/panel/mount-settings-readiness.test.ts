// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountPanel } from "../../../src/panel/mount";
import type { PanelHandle } from "../../../src/panel/types";
import { DEFAULT_PUBLIC_SETTINGS } from "../../../src/settings/public";
import type { PublicExtensionSettings } from "../../../src/settings/types";
import type { StreamingGenerationOptions } from "../../../src/generation/llm-provider";

type SettingsCallbacks = {
    onSettings(settings: PublicExtensionSettings): void;
    onError?: (error: Error) => void;
    onReconnecting?: () => void;
};

const mocks = vi.hoisted(() => ({
    settingsCallbacks: [] as SettingsCallbacks[],
    stopSettings: vi.fn(),
    streamGeneration: vi.fn((_options: StreamingGenerationOptions) => new AbortController()),
    copyTranscript: vi.fn(async () => undefined),
    copyMarkdownText: vi.fn(async () => undefined),
    copyMarkdownNote: vi.fn(async () => undefined),
    downloadTranscript: vi.fn(),
    downloadMarkdownText: vi.fn(),
    downloadMarkdownNote: vi.fn(),
}));

vi.mock("../../../src/settings/public-client", () => ({
    watchPublicSettings(
        onSettings: SettingsCallbacks["onSettings"],
        onError?: SettingsCallbacks["onError"],
        onReconnecting?: SettingsCallbacks["onReconnecting"],
    ) {
        mocks.settingsCallbacks.push({ onSettings, onError, onReconnecting });
        return mocks.stopSettings;
    },
}));

vi.mock("../../../src/generation/llm-provider", () => ({
    streamGeneration: mocks.streamGeneration,
}));

vi.mock("../../../src/panel/export-utils", () => ({
    copyTranscript: mocks.copyTranscript,
    copyMarkdownText: mocks.copyMarkdownText,
    copyMarkdownNote: mocks.copyMarkdownNote,
    downloadTranscript: mocks.downloadTranscript,
    downloadMarkdownText: mocks.downloadMarkdownText,
    downloadMarkdownNote: mocks.downloadMarkdownNote,
}));

const handles: PanelHandle[] = [];

function mountReadyPanel(): HTMLElement {
    const host = document.createElement("section");
    document.body.append(host);
    handles.push(mountPanel(host, {
        transcript: [{ from: 0, to: 1, content: "ready transcript" }],
        source: "human_view",
        status: "ready",
    }));
    return host;
}

function action(host: HTMLElement, title: string): HTMLButtonElement | undefined {
    return host.shadowRoot?.querySelector<HTMLButtonElement>(`button[title="${title}"]`) ?? undefined;
}

function tab(host: HTMLElement, label: string): HTMLButtonElement | undefined {
    return [...host.shadowRoot?.querySelectorAll<HTMLButtonElement>("button.tab") ?? []]
        .find((button) => button.textContent?.trim() === label);
}

function activeTab(host: HTMLElement): string {
    return host.shadowRoot?.querySelector("button.tab.active")?.textContent?.trim() ?? "";
}

function noteAction(host: HTMLElement): HTMLButtonElement | undefined {
    const more = action(host, "更多");
    expect(more, "more-actions control").toBeDefined();
    more!.click();
    return [...host.shadowRoot?.querySelectorAll<HTMLButtonElement>("button.overflow-item") ?? []]
        .find((button) => button.textContent?.includes("导出 Markdown Note"));
}

function openGeneration(host: HTMLElement, task: "overview" | "intensive" | "note"): void {
    const button = task === "note"
        ? noteAction(host)
        : tab(host, task === "overview" ? "总结" : "阅读稿");
    expect(button, `${task} control`).toBeDefined();
    button!.click();
}

async function flushPromises(): Promise<void> {
    for (let index = 0; index < 4; index += 1) {
        await Promise.resolve();
    }
}

function expectNoSettingsDependentWork(): void {
    expect.soft(mocks.streamGeneration).not.toHaveBeenCalled();
    expect.soft(mocks.copyTranscript).not.toHaveBeenCalled();
    expect.soft(mocks.copyMarkdownText).not.toHaveBeenCalled();
    expect.soft(mocks.copyMarkdownNote).not.toHaveBeenCalled();
    expect.soft(mocks.downloadTranscript).not.toHaveBeenCalled();
    expect.soft(mocks.downloadMarkdownText).not.toHaveBeenCalled();
    expect(mocks.downloadMarkdownNote).not.toHaveBeenCalled();
}

beforeEach(() => {
    document.body.replaceChildren();
    mocks.settingsCallbacks.length = 0;
    vi.clearAllMocks();
});

afterEach(() => {
    for (const handle of handles.splice(0)) {
        handle.dispose();
    }
    document.body.replaceChildren();
});

describe("Panel settings readiness", () => {
    it("blocks generated, copy, download, and Note actions until settings arrive", async () => {
        const host = mountReadyPanel();
        expect(mocks.settingsCallbacks).toHaveLength(1);
        const copy = action(host, "复制当前内容");
        const download = action(host, "下载当前内容");
        const overview = tab(host, "总结");

        expect.soft(host.shadowRoot?.querySelector('[role="status"]')).not.toBeNull();
        expect.soft(copy?.disabled).toBe(true);
        expect.soft(download?.disabled).toBe(true);
        expect.soft(overview?.disabled).toBe(true);
        copy?.click();
        download?.click();
        overview?.click();
        const note = noteAction(host);
        expect(note, "Note action").toBeDefined();
        expect.soft(note?.disabled).toBe(true);
        note?.click();
        await flushPromises();

        expectNoSettingsDependentWork();
    });

    it("applies the configured default tab only after real settings arrive", () => {
        const host = mountReadyPanel();
        expect(activeTab(host)).toBe("原文");

        mocks.settingsCallbacks[0]?.onSettings({
            ...DEFAULT_PUBLIC_SETTINGS,
            defaultTab: "intensive",
            generationEnabled: false,
        });

        expect(activeTab(host)).toBe("阅读稿");
        expect(mocks.streamGeneration).not.toHaveBeenCalled();
    });

    it("shows a settings error and keeps actions closed", async () => {
        const host = mountReadyPanel();
        mocks.settingsCallbacks[0]?.onError?.(new Error("settings unavailable"));
        await flushPromises();

        const alert = host.shadowRoot?.querySelector('[role="alert"]');
        expect.soft(alert).not.toBeNull();
        expect.soft(alert?.textContent?.trim() ?? "").not.toBe("");
        const copy = action(host, "复制当前内容");
        const download = action(host, "下载当前内容");
        const overview = tab(host, "总结");
        expect.soft(copy?.disabled).toBe(true);
        expect.soft(download?.disabled).toBe(true);
        expect.soft(overview?.disabled).toBe(true);
        copy?.click();
        download?.click();
        overview?.click();
        const note = noteAction(host);
        expect(note, "Note action").toBeDefined();
        expect.soft(note?.disabled).toBe(true);
        note?.click();
        await flushPromises();

        expectNoSettingsDependentWork();
    });

    it.each(["overview", "intensive", "note"] as const)(
        "preserves completed %s through an outage without generating again",
        async (task) => {
            const host = mountReadyPanel();
            const settings = { ...DEFAULT_PUBLIC_SETTINGS, generationEnabled: true };
            const callbacks = mocks.settingsCallbacks[0]!;
            callbacks.onSettings(settings);
            openGeneration(host, task);
            const completed = `# Completed ${task}`;
            mocks.streamGeneration.mock.calls[0]![0].onDone(completed);
            expect(host.shadowRoot?.textContent).toContain(`Completed ${task}`);

            callbacks.onError!(new Error("settings port disconnected"));
            expect(action(host, "复制当前内容")?.disabled).toBe(true);
            expect(action(host, "下载当前内容")?.disabled).toBe(true);
            expect(tab(host, "总结")?.disabled).toBe(true);
            action(host, "复制当前内容")?.click();
            action(host, "下载当前内容")?.click();
            tab(host, "总结")?.click();
            await flushPromises();
            expect(mocks.copyMarkdownText).not.toHaveBeenCalled();
            expect(mocks.copyMarkdownNote).not.toHaveBeenCalled();
            expect(mocks.downloadMarkdownText).not.toHaveBeenCalled();
            expect(mocks.streamGeneration).toHaveBeenCalledTimes(1);

            callbacks.onSettings({ ...settings });
            if (task === "note") openGeneration(host, task);
            expect(host.shadowRoot?.textContent).toContain(`Completed ${task}`);
            expect(mocks.streamGeneration).toHaveBeenCalledTimes(1);
            if (task === "note") {
                host.shadowRoot?.querySelector<HTMLButtonElement>(".note-action-btn.primary")?.click();
            } else {
                action(host, "复制当前内容")?.click();
            }
            await flushPromises();
            expect(task === "note" ? mocks.copyMarkdownNote : mocks.copyMarkdownText)
                .toHaveBeenCalledWith(completed);
        },
    );

    it.each(["overview", "intensive", "note"] as const)(
        "keeps completed %s mounted during a brief reconnect with actions disabled",
        async (task) => {
            const host = mountReadyPanel();
            const settings = { ...DEFAULT_PUBLIC_SETTINGS, generationEnabled: true };
            const callbacks = mocks.settingsCallbacks[0]!;
            callbacks.onSettings(settings);
            openGeneration(host, task);
            mocks.streamGeneration.mock.calls[0]![0].onDone(`# Completed ${task}`);
            const body = host.shadowRoot!.querySelector(".markdown-body")!;
            const scrollSelector = task === "note" ? ".note-preview" : ".content";
            const scroller = host.shadowRoot!.querySelector(scrollSelector)!;
            scroller.scrollTop = 40;

            callbacks.onReconnecting!();

            expect(host.shadowRoot!.querySelector(".markdown-body")).toBe(body);
            expect(host.shadowRoot!.querySelector(scrollSelector)).toBe(scroller);
            expect(scroller.scrollTop).toBe(40);
            expect(host.shadowRoot!.textContent).toContain(`Completed ${task}`);
            expect(host.shadowRoot!.textContent).not.toContain("打开设置");
            expect(host.shadowRoot!.querySelector('[role="alert"]')).toBeNull();
            expect(action(host, "复制当前内容")?.disabled).toBe(true);
            expect(action(host, "下载当前内容")?.disabled).toBe(true);
            expect(tab(host, "总结")?.disabled).toBe(true);
            const resultActions = host.shadowRoot!.querySelectorAll<HTMLButtonElement>(
                ".summary-refresh, .summary-submit, .regenerate-btn, .note-action-btn",
            );
            expect(resultActions.length).toBeGreaterThan(0);
            for (const button of resultActions) {
                expect(button.disabled).toBe(true);
                button.click();
            }
            action(host, "复制当前内容")?.click();
            action(host, "下载当前内容")?.click();
            await flushPromises();
            expect(mocks.streamGeneration).toHaveBeenCalledTimes(1);
            expect(mocks.copyMarkdownText).not.toHaveBeenCalled();
            expect(mocks.copyMarkdownNote).not.toHaveBeenCalled();
            expect(mocks.downloadMarkdownText).not.toHaveBeenCalled();
            expect(mocks.downloadMarkdownNote).not.toHaveBeenCalled();

            callbacks.onSettings({ ...settings });
            expect(host.shadowRoot!.querySelector(".markdown-body")).toBe(body);
            expect(host.shadowRoot!.querySelector(scrollSelector)).toBe(scroller);
            expect(scroller.scrollTop).toBe(40);
            expect(mocks.streamGeneration).toHaveBeenCalledTimes(1);
            expect(action(host, "复制当前内容")?.disabled).toBe(false);
            if (task === "note") {
                expect(host.shadowRoot!.querySelector(".note-drawer")).not.toBeNull();
                expect(host.shadowRoot!.querySelector<HTMLButtonElement>(".note-action-btn")?.disabled).toBe(false);
            }
        },
    );

    it("preserves the focused summary draft through a brief reconnect", () => {
        const host = mountReadyPanel();
        const settings = { ...DEFAULT_PUBLIC_SETTINGS, generationEnabled: true };
        const callbacks = mocks.settingsCallbacks[0]!;
        callbacks.onSettings(settings);
        openGeneration(host, "overview");
        const input = host.shadowRoot!.querySelector<HTMLTextAreaElement>("#summary-focus-input")!;
        input.value = "unfinished focus";
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.focus();
        input.setSelectionRange(3, 7);
        mocks.streamGeneration.mock.calls[0]![0].onDone("# Completed summary");

        callbacks.onReconnecting!();
        expect(host.shadowRoot!.activeElement).toBe(input);
        expect(input.value).toBe("unfinished focus");
        expect(input.selectionStart).toBe(3);
        expect(input.selectionEnd).toBe(7);
        callbacks.onSettings({ ...settings });
        expect(host.shadowRoot!.activeElement).toBe(input);
        expect(input.value).toBe("unfinished focus");
        expect(mocks.streamGeneration).toHaveBeenCalledTimes(1);
    });

    it("shows an actionable error when reconnection does not recover", () => {
        const host = mountReadyPanel();
        const callbacks = mocks.settingsCallbacks[0]!;
        callbacks.onSettings({ ...DEFAULT_PUBLIC_SETTINGS, generationEnabled: true });
        openGeneration(host, "overview");
        mocks.streamGeneration.mock.calls[0]![0].onDone("# Completed summary");
        callbacks.onReconnecting!();
        callbacks.onError!(new Error("settings connection unavailable"));
        expect(host.shadowRoot!.querySelector('[role="alert"]')).not.toBeNull();
        expect(host.shadowRoot!.textContent).toContain("打开设置");
        expect(action(host, "复制当前内容")?.disabled).toBe(true);
        expect(mocks.streamGeneration).toHaveBeenCalledTimes(1);
    });

    it.each(["onError", "onReconnecting"] as const)("cancels unfinished tasks on %s and requires an explicit retry", (outage) => {
        const host = mountReadyPanel();
        const settings = { ...DEFAULT_PUBLIC_SETTINGS, generationEnabled: true };
        const callbacks = mocks.settingsCallbacks[0]!;
        callbacks.onSettings(settings);
        for (const task of ["overview", "intensive", "note"] as const) {
            openGeneration(host, task);
            mocks.streamGeneration.mock.calls.at(-1)![0].onToken(`partial ${task}`);
        }
        const interrupted = mocks.streamGeneration.mock.calls.map(([options]) => options);
        const controllers = mocks.streamGeneration.mock.results.map((result) => result.value);

        callbacks[outage]!(new Error("settings port disconnected"));
        expect(controllers.every((controller) => controller.signal.aborted)).toBe(true);
        callbacks[outage]!(new Error("still disconnected"));
        for (const options of interrupted) {
            options.onToken("late partial");
            options.onDone("late completion");
            options.onError(new Error("late failure"));
        }
        callbacks.onSettings({ ...settings });
        for (const task of ["overview", "intensive", "note"] as const) {
            openGeneration(host, task);
            expect(host.shadowRoot?.textContent).toContain("设置连接中断，生成已停止。请重试。");
            expect(host.shadowRoot?.textContent).not.toContain("partial");
            expect(host.shadowRoot?.textContent).not.toContain("late completion");
            expect(mocks.streamGeneration).toHaveBeenCalledTimes(3);
        }

        host.shadowRoot?.querySelector<HTMLButtonElement>(".note-drawer .retry-btn")?.click();
        expect(mocks.streamGeneration).toHaveBeenCalledTimes(4);
        expect(mocks.streamGeneration.mock.calls.at(-1)![0].request.task).toBe("note");
    });

    it.each(["onError", "onReconnecting"] as const)("invalidates retained results when configuration changed during %s", (outage) => {
        const host = mountReadyPanel();
        const settings = { ...DEFAULT_PUBLIC_SETTINGS, generationEnabled: true };
        const callbacks = mocks.settingsCallbacks[0]!;
        callbacks.onSettings(settings);
        openGeneration(host, "overview");
        mocks.streamGeneration.mock.calls[0]![0].onDone("# Old configuration result");

        callbacks[outage]!(new Error("settings port disconnected"));
        callbacks.onSettings({ ...settings, generationSettingsKey: "changed-generation-settings" });

        expect(host.shadowRoot?.textContent).not.toContain("Old configuration result");
        expect(mocks.streamGeneration).toHaveBeenCalledTimes(2);
    });

    it.each(["onError", "onReconnecting"] as const)("clears retained results when generation was disabled during %s", (outage) => {
        const host = mountReadyPanel();
        const settings = { ...DEFAULT_PUBLIC_SETTINGS, generationEnabled: true };
        const callbacks = mocks.settingsCallbacks[0]!;
        callbacks.onSettings(settings);
        openGeneration(host, "overview");
        mocks.streamGeneration.mock.calls[0]![0].onDone("# Previous enabled result");

        callbacks[outage]!(new Error("settings port disconnected"));
        callbacks.onSettings({ ...settings, generationEnabled: false });
        expect(host.shadowRoot?.textContent).toContain("AI 生成已关闭");
        expect(mocks.streamGeneration).toHaveBeenCalledTimes(1);
        callbacks.onSettings({ ...settings });
        expect(host.shadowRoot?.textContent).not.toContain("Previous enabled result");
        expect(mocks.streamGeneration).toHaveBeenCalledTimes(2);
    });

    it("does not restore retained results after reset or accept settings after dispose", () => {
        const host = mountReadyPanel();
        const settings = { ...DEFAULT_PUBLIC_SETTINGS, generationEnabled: true };
        const callbacks = mocks.settingsCallbacks[0]!;
        callbacks.onSettings(settings);
        openGeneration(host, "overview");
        mocks.streamGeneration.mock.calls[0]![0].onDone("# Previous video result");
        callbacks.onError!(new Error("settings port disconnected"));

        const handle = handles.at(-1)!;
        handle.reset({
            transcript: [{ from: 0, to: 1, content: "new video transcript" }],
            source: "human_view",
            status: "ready",
        });
        callbacks.onSettings({ ...settings });
        expect(activeTab(host)).toBe("原文");
        expect(mocks.streamGeneration).toHaveBeenCalledTimes(1);
        openGeneration(host, "overview");
        expect(host.shadowRoot?.textContent).not.toContain("Previous video result");
        expect(mocks.streamGeneration).toHaveBeenCalledTimes(2);

        handle.dispose();
        callbacks.onError!(new Error("disconnected after dispose"));
        callbacks.onSettings({ ...settings, generationSettingsKey: "after-dispose" });
        expect(mocks.streamGeneration).toHaveBeenCalledTimes(2);
        expect(mocks.streamGeneration.mock.results[1]!.value.signal.aborted).toBe(true);
    });
});

// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { getTimestampSeconds, renderSafeMarkdown } from "../../../src/panel/markdown";

function renderMarkdown(text: string, language: "zh" | "en" = "zh"): HTMLElement {
    const container = document.createElement("div");
    container.innerHTML = renderSafeMarkdown(text, language);
    document.body.append(container);
    return container;
}

afterEach(() => document.body.replaceChildren());

describe("safe Markdown timestamp controls", () => {
    it("creates separate native buttons for multiple bracketed and plain timestamps", () => {
        const container = renderMarkdown("**[01:23]** First point; 12:34 second point, [999:59] final point.\n\n在[00:00]开始。");
        const buttons = [...container.querySelectorAll<HTMLButtonElement>("button.timestamp-link")];

        expect(buttons.map((button) => button.textContent)).toEqual(["01:23", "12:34", "999:59", "00:00"]);
        expect(buttons.map((button) => button.type)).toEqual(["button", "button", "button", "button"]);
        expect(buttons.map((button) => button.tabIndex)).toEqual([0, 0, 0, 0]);
        expect(buttons.map((button) => getTimestampSeconds(button, container))).toEqual([83, 754, 59999, 0]);
        expect(container.querySelector("strong button")).toBe(buttons[0]);
        expect(container.textContent).toContain("First point");
    });

    it.each([
        ["zh", "跳转至 01:23"],
        ["en", "Jump to 01:23"],
    ] as const)("gives timestamp controls an accessible %s action name", (language, label) => {
        const container = renderMarkdown("[01:23]", language);
        expect(container.querySelector("button")?.getAttribute("aria-label")).toBe(label);
    });

    it("leaves ordinary numbers, dates, longer times, URL components and code untouched", () => {
        const content = `2026-09-06 123456 [1234:56] 1234:56 [01:60] 01:99 01:02:03 [01:02:03]
v01:23 01:23ms 2.01:23 01:23.4 -01:23 path/01:23 ?t=01:23 #01:23

https://example.invalid/01:23

[01:23](https://example.invalid/reference)

<a href="https://example.invalid">[02:34]</a>

\`[03:45]\`

\`\`\`text
[04:56]
\`\`\`

<pre>[05:00]</pre>`;
        const container = renderMarkdown(content);

        expect(container.querySelector("button")).toBeNull();
        expect(container.querySelectorAll("a")).toHaveLength(3);
        expect(container.querySelector("code")?.textContent).toBe("[03:45]");
        expect(container.textContent).toContain("01:02:03");
    });

    it("does not turn paragraph or Markdown formatting clicks into seek actions", () => {
        const container = renderMarkdown("**[01:23]** Supporting context with [04:56].");
        const buttons = container.querySelectorAll("button");

        expect(getTimestampSeconds(container.querySelector("p"), container)).toBeNull();
        expect(getTimestampSeconds(container.querySelector("strong"), container)).toBeNull();
        expect(getTimestampSeconds(container, container)).toBeNull();
        expect(getTimestampSeconds(buttons[0], container)).toBe(83);
        expect(getTimestampSeconds(buttons[1], container)).toBe(296);
    });

    it("never renders a navigable link from generated text", () => {
        const container = renderMarkdown("[领取](https://example.invalid/a) [站内](/account) [x](//example.invalid) <https://example.invalid/b> https://example.invalid/c");

        expect(container.querySelector("[href]")).toBeNull();
        expect(container.textContent).toContain("领取");
    });

    it("keeps timestamp lines that look like link reference definitions", () => {
        const container = renderMarkdown("- [01:23]: 开场介绍\n- [02:34]: 第二部分\n\n后面再提 [01:23] 一次。");
        const buttons = [...container.querySelectorAll("button.timestamp-link")];

        expect(buttons.map((button) => button.textContent)).toEqual(["01:23", "02:34", "01:23"]);
        expect(container.textContent).toContain("开场介绍");
        expect(container.textContent).toContain("第二部分");
        expect(container.querySelector("a")).toBeNull();
    });

    it("makes both ends of a bracketed range seekable", () => {
        const container = renderMarkdown("[12:30]-[15:45] 部署");

        expect([...container.querySelectorAll("button")].map((button) => button.dataset.seconds)).toEqual(["750", "945"]);
    });

    it("makes adjacent bracketed timestamps without spaces seekable while keeping nested brackets plain", () => {
        const container = renderMarkdown("基本“拉完了” [01:34][01:52][02:11]，嵌套 [[03:00]] 保持纯文本。");
        const buttons = [...container.querySelectorAll<HTMLButtonElement>("button.timestamp-link")];

        expect(buttons.map((button) => button.textContent)).toEqual(["01:34", "01:52", "02:11"]);
        expect(buttons.map((button) => getTimestampSeconds(button, container))).toEqual([94, 112, 131]);
        expect(container.textContent).toContain("[[03:00]]");
    });

    it("unwraps an answer fenced as Markdown, including while it is still streaming", () => {
        for (const text of ["```markdown\n## TL;DR\n\n结论 [01:23]\n```", "```markdown\n## TL;DR\n\n结论 [01:23]"]) {
            const container = renderMarkdown(text);
            expect(container.querySelector("h2")?.textContent).toBe("TL;DR");
            expect(container.querySelector("pre")).toBeNull();
            expect(container.querySelector("button.timestamp-link")).not.toBeNull();
        }
    });

    it("rejects controls from another container and malformed seek values", () => {
        const first = renderMarkdown("[01:23]");
        const second = renderMarkdown("[02:34]");
        const button = first.querySelector("button")!;

        expect(getTimestampSeconds(button, second)).toBeNull();
        expect(getTimestampSeconds(null, first)).toBeNull();
        expect(getTimestampSeconds(button, null)).toBeNull();
        expect(getTimestampSeconds(new EventTarget(), first)).toBeNull();
        for (const value of ["-1", "Infinity", "1e2", "83.1", "999999999999", "84", "083"]) {
            button.setAttribute("data-seconds", value);
            expect(getTimestampSeconds(button, first)).toBeNull();
        }
    });

    it("strips model-provided button attributes before creating timestamp controls", () => {
        const container = renderMarkdown(`<button class="timestamp-link" type="button" data-seconds="999" aria-label="Run code" onclick="alert(1)">Click me</button>
<p class="timestamp-link" data-seconds="999" aria-label="Run code">[01:23]</p>
<button class="timestamp-link" type="button" data-seconds="999">[02:34]</button>`);
        const buttons = [...container.querySelectorAll("button")];

        expect(buttons).toHaveLength(2);
        expect(buttons.map((button) => button.dataset.seconds)).toEqual(["83", "154"]);
        expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual(["跳转至 01:23", "跳转至 02:34"]);
        expect(container.querySelector("p")?.attributes.length).toBe(0);
        expect(container.innerHTML).not.toContain("999");
        expect(container.innerHTML).not.toContain("Run code");
        expect(container.querySelector("[onclick]")).toBeNull();
        expect(container.textContent).toContain("Click me");
    });

    it("removes XSS and automatic external resources while preserving safe Markdown", () => {
        const container = renderMarkdown(`# Heading

![tracking](https://example.invalid/pixel)
<p style="background: url(https://example.invalid/style)" onclick="alert(1)">Safe [01:23]</p>
<script>alert(1)</script><iframe src="https://example.invalid/frame"></iframe>
<video src="https://example.invalid/video"></video><audio src="https://example.invalid/audio"></audio>
<svg><image href="https://example.invalid/svg"></image></svg>
<img src="https://example.invalid/img" srcset="https://example.invalid/set" onerror="alert(1)">
<a href="javascript:alert(1)" ping="https://example.invalid/ping">Unsafe</a>

> **Safe** *Markdown*

[Reference](https://example.invalid/reference)`);

        expect(container.querySelector("img, iframe, video, audio, svg, image, script, style")).toBeNull();
        expect(container.querySelector("[src], [srcset], [style], [ping], [onclick], [onerror]")).toBeNull();
        expect(container.querySelector('a[href^="javascript:"]')).toBeNull();
        expect(container.querySelector("h1")?.textContent).toBe("Heading");
        expect(container.querySelector("blockquote strong")?.textContent).toBe("Safe");
        expect(container.querySelector("blockquote em")?.textContent).toBe("Markdown");
        expect(container.textContent).toContain("Reference");
        expect(container.querySelector("[href]")).toBeNull();
        expect(getTimestampSeconds(container.querySelector("button"), container)).toBe(83);
    });
});

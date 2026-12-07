import { Marked } from "marked";
import DOMPurify from "dompurify";

const MARKDOWN_SANITIZE_OPTIONS = {
    ALLOWED_TAGS: [
        "p", "br", "h1", "h2", "h3", "h4", "h5", "h6", "strong", "em", "del",
        "blockquote", "ul", "ol", "li", "pre", "code", "hr", "a",
        "table", "thead", "tbody", "tfoot", "tr", "th", "td",
    ],
    // No href: generated text never becomes a navigable link, so caption content cannot steer the tab.
    ALLOWED_ATTR: ["start", "colspan", "rowspan", "align"],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
};

// Reference definitions would swallow lines such as "[01:23]: intro" and turn later
// "[01:23]" mentions into links, so they are not part of the supported syntax.
const markdown = new Marked({
    tokenizer: {
        def() {
            return undefined;
        },
    },
});

// Models sometimes wrap the whole answer in a Markdown fence despite instructions.
function stripOuterMarkdownFence(text: string): string {
    const opened = text.match(/^\s*```(?:markdown|md)[^\S\n]*\n/i);
    if (!opened) return text;
    return text.slice(opened[0].length).replace(/\n```\s*$/, "");
}

function isStandaloneTimestamp(text: string, index: number, value: string): boolean {
    const before = text[index - 1] ?? "";
    const after = text[index + value.length] ?? "";
    // Do not turn a component of a URL, longer number, or hh:mm:ss into a seek action.
    // Brackets delimit the value themselves, so a range hyphen, trailing colon, or an adjacent
    // bracketed timestamp like "[01:34][01:52]" may touch them, while nested "[[01:34]]" stays plain.
    if (value.startsWith("[")) {
        if (/[\p{N}_/\\?=#%+@]/u.test(before) || /[\p{N}_/\\?=#%+@]/u.test(after)) {
            return false;
        }
        if (before === "[" || after === "]") {
            return false;
        }
    } else if (/[\p{N}_:/\\?=#%+@\[\]-]/u.test(before) || /[\p{N}_:/\\?=#%+@\[\]-]/u.test(after)) {
        return false;
    }
    if (before === "." || /^\.\d/.test(text.slice(index + value.length))) {
        return false;
    }
    // Brackets explicitly mark a timestamp, including within a Chinese sentence.
    return value.startsWith("[") || !/[\p{L}]/u.test(before + after);
}

export function renderSafeMarkdown(text: string, language: "zh" | "en"): string {
    const rawHtml = markdown.parse(stripOuterMarkdownFence(text)) as string;
    // Model-provided buttons, classes and data attributes are removed before decoration.
    const fragment = DOMPurify.sanitize(rawHtml, {
        ...MARKDOWN_SANITIZE_OPTIONS,
        RETURN_DOM_FRAGMENT: true,
    });
    const document = fragment.ownerDocument;
    const wrapper = document.createElement("div");
    wrapper.append(fragment);
    const walker = document.createTreeWalker(wrapper, NodeFilter.SHOW_TEXT);
    const textNodes: Text[] = [];
    while (walker.nextNode()) {
        const node = walker.currentNode as Text;
        if (!node.parentElement?.closest("pre, code, a, button")) {
            textNodes.push(node);
        }
    }

    for (const node of textNodes) {
        const source = node.data;
        const replacement = document.createDocumentFragment();
        const timestamps = /\[(\d{1,3}):([0-5]\d)\]|(\d{1,3}):([0-5]\d)/g;
        let lastIndex = 0;
        for (const match of source.matchAll(timestamps)) {
            const index = match.index;
            if (!isStandaloneTimestamp(source, index, match[0])) {
                continue;
            }
            const minutes = match[1] ?? match[3];
            const seconds = match[2] ?? match[4];
            const timestamp = `${minutes}:${seconds}`;
            const button = document.createElement("button");
            button.type = "button";
            button.className = "timestamp-link";
            button.dataset.seconds = String(Number(minutes) * 60 + Number(seconds));
            button.setAttribute("aria-label", language === "zh"
                ? `跳转至 ${timestamp}`
                : `Jump to ${timestamp}`);
            button.textContent = timestamp;
            replacement.append(document.createTextNode(source.slice(lastIndex, index)), button);
            lastIndex = index + match[0].length;
        }
        if (lastIndex > 0) {
            replacement.append(document.createTextNode(source.slice(lastIndex)));
            node.replaceWith(replacement);
        }
    }

    return DOMPurify.sanitize(wrapper.innerHTML, {
        ...MARKDOWN_SANITIZE_OPTIONS,
        ALLOWED_TAGS: [...MARKDOWN_SANITIZE_OPTIONS.ALLOWED_TAGS, "button"],
        ALLOWED_ATTR: [
            ...MARKDOWN_SANITIZE_OPTIONS.ALLOWED_ATTR,
            "type", "class", "data-seconds", "aria-label",
        ],
    });
}

export function getTimestampSeconds(target: EventTarget | null, container: EventTarget | null): number | null {
    if (!(target instanceof Element)
        || !(container instanceof Element || container instanceof DocumentFragment)) {
        return null;
    }
    const button = target.closest("button.timestamp-link");
    if (!button || !container.contains(button) || button.getAttribute("type") !== "button") {
        return null;
    }
    const timestamp = button.textContent?.match(/^(\d{1,3}):([0-5]\d)$/);
    const value = button.getAttribute("data-seconds");
    if (!timestamp || !value || !/^(0|[1-9]\d{0,4})$/.test(value)) {
        return null;
    }
    const seconds = Number(timestamp[1]) * 60 + Number(timestamp[2]);
    return Number(value) === seconds ? seconds : null;
}

import type { Transcript } from "../transcript/model";

export const MAX_COMPACT_BLOCK_SECONDS = 18;
export const MAX_COMPACT_GAP_SECONDS = 4;
export const MAX_COMPACT_BLOCK_CHARS = 260;

function formatTimestamp(seconds: number): string {
    const s = Math.max(0, Math.floor(seconds));
    const mins = Math.floor(s / 60);
    const secs = Math.floor(s % 60);
    return `[${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}]`;
}

export function formatTranscriptForGeneration(
    transcript: Transcript,
    sanitizeText: (text: string) => string = (value) => value,
): string {
    const blocks: Array<{ start: number; end: number; text: string }> = [];

    for (const line of transcript) {
        const text = sanitizeText(line.content).trim();
        if (!text) continue;

        const from = Number.isFinite(line.from) ? Math.max(0, line.from) : 0;
        const to = Number.isFinite(line.to) && line.to >= from ? line.to : from;
        const previous = blocks.at(-1);

        if (previous) {
            const spanSeconds = from - previous.start;
            const gapSeconds = from - previous.end;
            const mergedText = `${previous.text} ${text}`;
            if (
                spanSeconds >= 0
                && spanSeconds < MAX_COMPACT_BLOCK_SECONDS
                && gapSeconds <= MAX_COMPACT_GAP_SECONDS
                && mergedText.length <= MAX_COMPACT_BLOCK_CHARS
            ) {
                previous.text = mergedText;
                previous.end = Math.max(previous.end, to);
                continue;
            }
        }

        blocks.push({ start: from, end: to, text });
    }

    return blocks
        .map((block) => `${formatTimestamp(block.start)} ${block.text}`)
        .join("\n");
}

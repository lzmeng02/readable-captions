import type { Transcript } from "../transcript/model";

export function findPlayerVideo(doc: Document = document): HTMLVideoElement | null {
    return doc.querySelector<HTMLVideoElement>(".bpx-player-video-wrap video")
        ?? doc.querySelector<HTMLVideoElement>("video");
}

export function findActiveTranscriptIndex(
    transcript: Transcript | null,
    currentTime: number,
): number {
    if (!transcript || transcript.length === 0 || !Number.isFinite(currentTime) || currentTime < 0) {
        return -1;
    }

    if (currentTime < transcript[0]!.from) {
        return -1;
    }

    let low = 0;
    let high = transcript.length - 1;
    let candidate = -1;

    while (low <= high) {
        const mid = (low + high) >>> 1;
        if (transcript[mid]!.from <= currentTime) {
            candidate = mid;
            low = mid + 1;
        } else {
            high = mid - 1;
        }
    }

    if (candidate < 0) return -1;

    const line = transcript[candidate]!;
    const end = line.to > line.from
        ? line.to
        : (transcript[candidate + 1]?.from ?? line.from + 2);
    return currentTime <= end ? candidate : -1;
}

export function findTranscriptMatchIndices(
    transcript: Transcript | null,
    query: string,
): number[] {
    const normalized = query.trim().toLowerCase();
    if (!transcript || transcript.length === 0 || !normalized) {
        return [];
    }

    const matches: number[] = [];
    for (let index = 0; index < transcript.length; index += 1) {
        if (transcript[index]!.content.toLowerCase().includes(normalized)) {
            matches.push(index);
        }
    }
    return matches;
}

export type VideoTimeSyncHandle = {
    syncNow(): void;
    dispose(): void;
};

export function attachVideoTimeSync(
    onTimeChange: (currentTime: number) => void,
    doc: Document = document,
): VideoTimeSyncHandle {
    let video: HTMLVideoElement | null = null;
    let disposed = false;

    const handleTimeEvent = (): void => {
        if (disposed || !video) return;
        onTimeChange(video.currentTime);
    };

    const detach = (): void => {
        if (!video) return;
        video.removeEventListener("timeupdate", handleTimeEvent);
        video.removeEventListener("seeked", handleTimeEvent);
        video = null;
    };

    const ensureAttached = (): HTMLVideoElement | null => {
        if (disposed) return null;
        if (video && video.isConnected) return video;

        const nextVideo = findPlayerVideo(doc);
        if (nextVideo === video) return video;

        detach();
        if (!nextVideo) return null;

        video = nextVideo;
        video.addEventListener("timeupdate", handleTimeEvent);
        video.addEventListener("seeked", handleTimeEvent);
        return video;
    };

    const syncNow = (): void => {
        const activeVideo = ensureAttached();
        if (activeVideo) {
            onTimeChange(activeVideo.currentTime);
        }
    };

    ensureAttached();

    return {
        syncNow,
        dispose(): void {
            if (disposed) return;
            disposed = true;
            detach();
        },
    };
}

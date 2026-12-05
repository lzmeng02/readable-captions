export type RenderScheduler = {
    schedule(): void;
    flush(): void;
    cancel(): void;
};

export type RenderSchedulerOptions = {
    minIntervalMs?: number;
    now?: () => number;
    setTimeout?: (callback: () => void, delayMs: number) => ReturnType<typeof globalThis.setTimeout>;
    clearTimeout?: (handle: ReturnType<typeof globalThis.setTimeout>) => void;
};

const requestBrowserFrame: typeof requestAnimationFrame = (callback) =>
    globalThis.requestAnimationFrame(callback);

const cancelBrowserFrame: typeof cancelAnimationFrame = (handle) =>
    globalThis.cancelAnimationFrame(handle);

export function createRenderScheduler(
    renderNow: () => void,
    requestFrame: typeof requestAnimationFrame = requestBrowserFrame,
    cancelFrame: typeof cancelBrowserFrame = cancelBrowserFrame,
    options: RenderSchedulerOptions = {},
): RenderScheduler {
    const minIntervalMs = Math.max(0, options.minIntervalMs ?? 0);
    const now = options.now ?? (() => Date.now());
    const setTimer = options.setTimeout ?? ((callback, delayMs) => globalThis.setTimeout(callback, delayMs));
    const clearTimer = options.clearTimeout ?? ((handle) => globalThis.clearTimeout(handle));

    let pendingFrame: number | null = null;
    let pendingTimer: ReturnType<typeof globalThis.setTimeout> | null = null;
    let lastRenderAt: number | null = null;

    const requestNextFrame = (): void => {
        if (pendingFrame !== null) return;
        pendingFrame = requestFrame(() => {
            pendingFrame = null;
            lastRenderAt = now();
            renderNow();
        });
    };

    const cancel = (): void => {
        if (pendingTimer !== null) {
            clearTimer(pendingTimer);
            pendingTimer = null;
        }
        if (pendingFrame !== null) {
            cancelFrame(pendingFrame);
            pendingFrame = null;
        }
    };

    return {
        schedule(): void {
            if (pendingFrame !== null || pendingTimer !== null) return;
            if (minIntervalMs > 0 && lastRenderAt !== null) {
                const elapsed = now() - lastRenderAt;
                if (elapsed < minIntervalMs) {
                    pendingTimer = setTimer(() => {
                        pendingTimer = null;
                        requestNextFrame();
                    }, minIntervalMs - elapsed);
                    return;
                }
            }
            requestNextFrame();
        },
        flush(): void {
            cancel();
            lastRenderAt = now();
            renderNow();
        },
        cancel,
    };
}

import {
    isPublicSettingsPortMessage,
    PUBLIC_SETTINGS_PORT,
} from "./public-protocol";
import type { PublicExtensionSettings } from "./types";

type RuntimePort = {
    postMessage(message: unknown): void;
    disconnect(): void;
    onMessage: {
        addListener(listener: (message: unknown) => void): void;
    };
    onDisconnect: {
        addListener(listener: () => void): void;
    };
};

type ExtensionChrome = {
    runtime?: {
        connect?(connectInfo: { name: string }): RuntimePort;
    };
};

function getExtensionChrome(): ExtensionChrome | null {
    return (globalThis as typeof globalThis & { chrome?: ExtensionChrome }).chrome ?? null;
}

function toError(errorValue: unknown): Error {
    if (errorValue instanceof Error) {
        return errorValue;
    }

    return new Error(typeof errorValue === "string"
        ? errorValue
        : "Failed to connect public settings port.");
}

const RECONNECT_BASE_DELAY_MS = 100;
const RECONNECT_MAX_DELAY_MS = 5000;
const RECONNECT_GRACE_MS = 1500;

/** Subscribes to "the user is back" signals; returns an unsubscribe function. */
export type PublicSettingsWakeSource = (wake: () => void) => () => void;

export function watchPublicSettings(
    onSettings: (settings: PublicExtensionSettings) => void,
    onError: (error: Error) => void,
    onReconnecting?: () => void,
    subscribeWake?: PublicSettingsWakeSource,
): () => void {
    let activePort: RuntimePort | null = null;
    let connectionGeneration = 0;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let outageTimer: ReturnType<typeof setTimeout> | null = null;
    let reconnectDelayMs = RECONNECT_BASE_DELAY_MS;
    let hasReceivedSettings = false;
    let reconnectingReported = false;
    let outageReported = false;
    let stopped = false;
    // A healthy port that drops after delivering settings is the MV3 worker going idle.
    // With a wake source we keep the last snapshot and reconnect on the next user signal
    // instead of waking the worker in a loop.
    let dormant = false;
    let unsubscribeWake: (() => void) | null = null;

    const clearOutageTimer = (): void => {
        if (outageTimer !== null) {
            clearTimeout(outageTimer);
            outageTimer = null;
        }
    };

    const reportOutage = (error: Error): void => {
        if (stopped || outageReported) {
            return;
        }

        clearOutageTimer();
        outageReported = true;
        onError(error);
    };

    const handleTransportOutage = (error: Error): void => {
        if (stopped || outageReported || reconnectingReported) {
            return;
        }

        if (!hasReceivedSettings || !onReconnecting) {
            reportOutage(error);
            return;
        }

        reconnectingReported = true;
        onReconnecting();
        if (stopped) {
            return;
        }
        outageTimer = setTimeout(() => {
            outageTimer = null;
            reportOutage(error);
        }, RECONNECT_GRACE_MS);
    };

    const scheduleReconnect = (error: Error): void => {
        if (stopped) {
            return;
        }

        handleTransportOutage(error);
        if (stopped || reconnectTimer !== null) {
            return;
        }

        const delayMs = reconnectDelayMs;
        reconnectDelayMs = Math.min(reconnectDelayMs * 2, RECONNECT_MAX_DELAY_MS);
        reconnectTimer = setTimeout(() => {
            reconnectTimer = null;
            connect();
        }, delayMs);
    };

    const connect = (): void => {
        if (stopped) {
            return;
        }

        const generation = ++connectionGeneration;
        let port: RuntimePort | null = null;
        try {
            port = getExtensionChrome()?.runtime?.connect?.({ name: PUBLIC_SETTINGS_PORT }) ?? null;
        } catch (errorValue) {
            scheduleReconnect(toError(errorValue));
            return;
        }

        if (!port) {
            scheduleReconnect(new Error("Public settings port is unavailable; attempting to reconnect."));
            return;
        }

        if (stopped || generation !== connectionGeneration) {
            try {
                port.disconnect();
            } catch {
                // The port may already be closed.
            }
            return;
        }

        activePort = port;
        let deliveredSettings = false;
        const isActiveConnection = (): boolean => !stopped
            && generation === connectionGeneration
            && activePort === port;

        port.onMessage.addListener((message) => {
            if (!isActiveConnection() || !isPublicSettingsPortMessage(message)) {
                return;
            }

            if (message.type === "settings") {
                clearOutageTimer();
                deliveredSettings = true;
                hasReceivedSettings = true;
                reconnectingReported = false;
                outageReported = false;
                reconnectDelayMs = RECONNECT_BASE_DELAY_MS;
                onSettings(message.settings);
            } else {
                reportOutage(new Error(message.message));
            }
        });

        port.onDisconnect.addListener(() => {
            if (!isActiveConnection()) {
                return;
            }

            activePort = null;
            if (subscribeWake && deliveredSettings && !reconnectingReported && !outageReported) {
                dormant = true;
                return;
            }
            scheduleReconnect(new Error("Public settings port disconnected; attempting to reconnect."));
        });
    };

    connect();
    unsubscribeWake = subscribeWake?.(() => {
        if (stopped || !dormant) {
            return;
        }
        dormant = false;
        connect();
    }) ?? null;

    return () => {
        if (stopped) {
            return;
        }

        stopped = true;
        dormant = false;
        unsubscribeWake?.();
        unsubscribeWake = null;
        connectionGeneration += 1;
        clearOutageTimer();
        if (reconnectTimer !== null) {
            clearTimeout(reconnectTimer);
            reconnectTimer = null;
        }

        const port = activePort;
        activePort = null;
        try {
            port?.disconnect();
        } catch {
            // The port may already be closed.
        }
    };
}

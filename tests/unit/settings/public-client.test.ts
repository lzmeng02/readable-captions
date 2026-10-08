import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_PUBLIC_SETTINGS, PUBLIC_SETTINGS_PORT } from "../../../src/settings/public";
import { watchPublicSettings } from "../../../src/settings/public-client";
import { createFakeRuntimePort } from "../../helpers/runtime-port";

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

describe("watchPublicSettings", () => {
    it("reports a missing runtime port instead of publishing defaults", async () => {
        vi.stubGlobal("chrome", { runtime: {} });
        const onSettings = vi.fn();
        const onError = vi.fn();

        const stop = watchPublicSettings(onSettings, onError);
        await Promise.resolve();

        expect(onSettings).not.toHaveBeenCalled();
        expect(onError).toHaveBeenCalledWith(expect.any(Error));
        stop();
    });

    it("recovers on the retained port after a background read failure", async () => {
        vi.useFakeTimers();
        const fake = createFakeRuntimePort(PUBLIC_SETTINGS_PORT);
        const connect = vi.fn(() => fake.port);
        vi.stubGlobal("chrome", { runtime: { connect } });
        const onSettings = vi.fn();
        const onError = vi.fn();
        const stop = watchPublicSettings(onSettings, onError);

        try {
            fake.emitMessage({ type: "error", message: "settings unavailable" });

            expect(onSettings).not.toHaveBeenCalled();
            expect(onError).toHaveBeenCalledOnce();
            expect(onError).toHaveBeenLastCalledWith(expect.objectContaining({
                message: "settings unavailable",
            }));
            expect.soft(connect).toHaveBeenCalledOnce();
            expect(vi.getTimerCount()).toBe(0);

            await vi.advanceTimersByTimeAsync(5000);
            expect(connect).toHaveBeenCalledOnce();

            const recovered = { ...DEFAULT_PUBLIC_SETTINGS, generationEnabled: false };
            fake.emitMessage({ type: "settings", settings: recovered });
            expect(onSettings).toHaveBeenCalledOnce();
            expect(onSettings).toHaveBeenLastCalledWith(recovered);

            fake.emitMessage({ type: "error", message: "settings unavailable again" });
            expect(onError).toHaveBeenCalledTimes(2);
            expect(onError).toHaveBeenLastCalledWith(expect.objectContaining({
                message: "settings unavailable again",
            }));
            expect.soft(connect).toHaveBeenCalledOnce();
            expect(vi.getTimerCount()).toBe(0);
        } finally {
            stop();
        }
    });

    it("publishes valid settings messages", () => {
        const fake = createFakeRuntimePort(PUBLIC_SETTINGS_PORT);
        vi.stubGlobal("chrome", { runtime: { connect: vi.fn(() => fake.port) } });
        const onSettings = vi.fn();
        const onError = vi.fn();

        watchPublicSettings(onSettings, onError);
        const settings = { ...DEFAULT_PUBLIC_SETTINGS, defaultTab: "intensive" as const };
        fake.emitMessage({ type: "settings", settings });

        expect(onSettings).toHaveBeenCalledOnce();
        expect(onSettings).toHaveBeenCalledWith(settings);
        expect(onError).not.toHaveBeenCalled();
    });

    it("reports a disconnect before the first settings value", () => {
        const fake = createFakeRuntimePort(PUBLIC_SETTINGS_PORT);
        vi.stubGlobal("chrome", { runtime: { connect: vi.fn(() => fake.port) } });
        const onSettings = vi.fn();
        const onError = vi.fn();

        const stop = watchPublicSettings(onSettings, onError);
        fake.emitDisconnect();

        expect(onSettings).not.toHaveBeenCalled();
        expect(onError).toHaveBeenCalledWith(expect.any(Error));
        stop();
    });

    it("fails closed, reconnects, and recovers after a post-ready disconnect", async () => {
        vi.useFakeTimers();
        const first = createFakeRuntimePort(PUBLIC_SETTINGS_PORT);
        const second = createFakeRuntimePort(PUBLIC_SETTINGS_PORT);
        const connect = vi.fn()
            .mockReturnValueOnce(first.port)
            .mockReturnValueOnce(second.port);
        vi.stubGlobal("chrome", { runtime: { connect } });
        const onSettings = vi.fn();
        const onError = vi.fn();

        const stop = watchPublicSettings(onSettings, onError);
        first.emitMessage({ type: "settings", settings: DEFAULT_PUBLIC_SETTINGS });
        first.emitDisconnect();

        expect(onError).toHaveBeenCalledWith(expect.objectContaining({
            message: expect.stringContaining("reconnect"),
        }));
        await vi.runOnlyPendingTimersAsync();
        expect(connect).toHaveBeenCalledTimes(2);

        const stale = { ...DEFAULT_PUBLIC_SETTINGS, defaultTab: "intensive" as const };
        first.emitMessage({ type: "settings", settings: stale });
        expect(onSettings).toHaveBeenCalledOnce();

        const recovered = { ...DEFAULT_PUBLIC_SETTINGS, generationEnabled: false };
        second.emitMessage({ type: "settings", settings: recovered });
        expect(onSettings).toHaveBeenLastCalledWith(recovered);
        stop();
    });

    it("reports initial connection failures immediately even with a reconnecting callback", () => {
        vi.useFakeTimers();
        vi.stubGlobal("chrome", { runtime: {} });
        const onError = vi.fn();
        const onReconnecting = vi.fn();
        const stop = watchPublicSettings(vi.fn(), onError, onReconnecting);

        expect(onError).toHaveBeenCalledOnce();
        expect(onReconnecting).not.toHaveBeenCalled();
        stop();
    });

    it("recovers from a brief post-ready disconnect without reporting an error", async () => {
        vi.useFakeTimers();
        const first = createFakeRuntimePort(PUBLIC_SETTINGS_PORT);
        const second = createFakeRuntimePort(PUBLIC_SETTINGS_PORT);
        const connect = vi.fn()
            .mockReturnValueOnce(first.port)
            .mockReturnValueOnce(second.port);
        vi.stubGlobal("chrome", { runtime: { connect } });
        const onSettings = vi.fn();
        const onError = vi.fn();
        const onReconnecting = vi.fn();
        const stop = watchPublicSettings(onSettings, onError, onReconnecting);

        first.emitMessage({ type: "settings", settings: DEFAULT_PUBLIC_SETTINGS });
        first.emitDisconnect();
        expect(onReconnecting).toHaveBeenCalledOnce();
        expect(onError).not.toHaveBeenCalled();

        await vi.advanceTimersByTimeAsync(100);
        second.emitMessage({ type: "settings", settings: DEFAULT_PUBLIC_SETTINGS });
        await vi.advanceTimersByTimeAsync(1500);

        expect(onSettings).toHaveBeenCalledTimes(2);
        expect(onError).not.toHaveBeenCalled();
        expect(vi.getTimerCount()).toBe(0);
        stop();
    });

    it("reports an error after the grace period if a new port never delivers valid settings", async () => {
        vi.useFakeTimers();
        const first = createFakeRuntimePort(PUBLIC_SETTINGS_PORT);
        const second = createFakeRuntimePort(PUBLIC_SETTINGS_PORT);
        const connect = vi.fn()
            .mockReturnValueOnce(first.port)
            .mockReturnValueOnce(second.port);
        vi.stubGlobal("chrome", { runtime: { connect } });
        const onSettings = vi.fn();
        const onError = vi.fn();
        const onReconnecting = vi.fn();
        const stop = watchPublicSettings(onSettings, onError, onReconnecting);

        first.emitMessage({ type: "settings", settings: DEFAULT_PUBLIC_SETTINGS });
        first.emitDisconnect();
        await vi.advanceTimersByTimeAsync(100);
        first.emitMessage({ type: "settings", settings: DEFAULT_PUBLIC_SETTINGS });
        second.emitMessage({ type: "settings", settings: { defaultTab: "invalid" } });
        await vi.advanceTimersByTimeAsync(1399);
        expect(onError).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);

        expect(onError).toHaveBeenCalledOnce();
        expect(onReconnecting).toHaveBeenCalledOnce();
        expect(onSettings).toHaveBeenCalledOnce();
        expect(connect).toHaveBeenCalledTimes(2);
        second.emitMessage({ type: "settings", settings: DEFAULT_PUBLIC_SETTINGS });
        expect(onSettings).toHaveBeenCalledTimes(2);
        stop();
    });

    it("does not extend the grace period across failed reconnect attempts", async () => {
        vi.useFakeTimers();
        const first = createFakeRuntimePort(PUBLIC_SETTINGS_PORT);
        const connect = vi.fn()
            .mockReturnValueOnce(first.port)
            .mockImplementation(() => {
                throw new Error("Extension context invalidated");
            });
        vi.stubGlobal("chrome", { runtime: { connect } });
        const onError = vi.fn();
        const onReconnecting = vi.fn();
        const stop = watchPublicSettings(vi.fn(), onError, onReconnecting);

        first.emitMessage({ type: "settings", settings: DEFAULT_PUBLIC_SETTINGS });
        first.emitDisconnect();
        await vi.advanceTimersByTimeAsync(1499);
        expect(connect).toHaveBeenCalledTimes(4);
        expect(onError).not.toHaveBeenCalled();
        expect(onReconnecting).toHaveBeenCalledOnce();
        await vi.advanceTimersByTimeAsync(1);
        expect(onError).toHaveBeenCalledOnce();
        await vi.advanceTimersByTimeAsync(5000);
        expect(onError).toHaveBeenCalledOnce();
        expect(onReconnecting).toHaveBeenCalledOnce();
        stop();
    });

    it("starts a new grace period and resets backoff after a valid recovery", async () => {
        vi.useFakeTimers();
        const first = createFakeRuntimePort(PUBLIC_SETTINGS_PORT);
        const second = createFakeRuntimePort(PUBLIC_SETTINGS_PORT);
        const third = createFakeRuntimePort(PUBLIC_SETTINGS_PORT);
        const connect = vi.fn()
            .mockReturnValueOnce(first.port)
            .mockReturnValueOnce(undefined)
            .mockReturnValueOnce(second.port)
            .mockReturnValueOnce(third.port);
        vi.stubGlobal("chrome", { runtime: { connect } });
        const onError = vi.fn();
        const onReconnecting = vi.fn();
        const stop = watchPublicSettings(vi.fn(), onError, onReconnecting);

        first.emitMessage({ type: "settings", settings: DEFAULT_PUBLIC_SETTINGS });
        first.emitDisconnect();
        await vi.advanceTimersByTimeAsync(300);
        second.emitMessage({ type: "settings", settings: DEFAULT_PUBLIC_SETTINGS });
        second.emitDisconnect();
        expect(onReconnecting).toHaveBeenCalledTimes(2);
        await vi.advanceTimersByTimeAsync(99);
        expect(connect).toHaveBeenCalledTimes(3);
        await vi.advanceTimersByTimeAsync(1);
        expect(connect).toHaveBeenCalledTimes(4);
        await vi.advanceTimersByTimeAsync(1399);
        expect(onError).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        expect(onError).toHaveBeenCalledOnce();
        stop();
    });

    it("reports an explicit background read failure immediately during reconnection", async () => {
        vi.useFakeTimers();
        const first = createFakeRuntimePort(PUBLIC_SETTINGS_PORT);
        const second = createFakeRuntimePort(PUBLIC_SETTINGS_PORT);
        const connect = vi.fn()
            .mockReturnValueOnce(first.port)
            .mockReturnValueOnce(second.port);
        vi.stubGlobal("chrome", { runtime: { connect } });
        const onError = vi.fn();
        const stop = watchPublicSettings(vi.fn(), onError, vi.fn());

        first.emitMessage({ type: "settings", settings: DEFAULT_PUBLIC_SETTINGS });
        first.emitDisconnect();
        await vi.advanceTimersByTimeAsync(100);
        second.emitMessage({ type: "error", message: "settings unavailable" });

        expect(onError).toHaveBeenCalledOnce();
        expect(onError).toHaveBeenLastCalledWith(expect.objectContaining({
            message: "settings unavailable",
        }));
        expect(vi.getTimerCount()).toBe(0);
        await vi.advanceTimersByTimeAsync(1500);
        expect(onError).toHaveBeenCalledOnce();
        stop();
    });

    it("cancels both reconnect and grace timers when unsubscribed", async () => {
        vi.useFakeTimers();
        const first = createFakeRuntimePort(PUBLIC_SETTINGS_PORT);
        const connect = vi.fn(() => first.port);
        vi.stubGlobal("chrome", { runtime: { connect } });
        const onSettings = vi.fn();
        const onError = vi.fn();
        const stop = watchPublicSettings(onSettings, onError, vi.fn());

        first.emitMessage({ type: "settings", settings: DEFAULT_PUBLIC_SETTINGS });
        first.emitDisconnect();
        expect(vi.getTimerCount()).toBe(2);
        stop();
        expect(vi.getTimerCount()).toBe(0);
        first.emitMessage({ type: "settings", settings: DEFAULT_PUBLIC_SETTINGS });
        await vi.advanceTimersByTimeAsync(5000);

        expect(connect).toHaveBeenCalledOnce();
        expect(onSettings).toHaveBeenCalledOnce();
        expect(onError).not.toHaveBeenCalled();
    });

    it("cancels a scheduled reconnect when unsubscribed", async () => {
        vi.useFakeTimers();
        const first = createFakeRuntimePort(PUBLIC_SETTINGS_PORT);
        const connect = vi.fn(() => first.port);
        vi.stubGlobal("chrome", { runtime: { connect } });

        const stop = watchPublicSettings(vi.fn(), vi.fn());
        first.emitDisconnect();
        stop();
        await vi.runOnlyPendingTimersAsync();

        expect(connect).toHaveBeenCalledOnce();
    });

    it("disconnects the active port and ignores its callbacks when unsubscribed", () => {
        const fake = createFakeRuntimePort(PUBLIC_SETTINGS_PORT);
        const disconnect = vi.spyOn(fake.port, "disconnect");
        vi.stubGlobal("chrome", { runtime: { connect: vi.fn(() => fake.port) } });
        const onSettings = vi.fn();
        const onError = vi.fn();

        const stop = watchPublicSettings(onSettings, onError);
        stop();
        stop();
        fake.emitMessage({ type: "settings", settings: DEFAULT_PUBLIC_SETTINGS });

        expect(disconnect).toHaveBeenCalledOnce();
        expect(onSettings).not.toHaveBeenCalled();
        expect(onError).not.toHaveBeenCalled();
    });

    it("reports one error per outage across missing and throwing reconnect attempts", async () => {
        vi.useFakeTimers();
        const first = createFakeRuntimePort(PUBLIC_SETTINGS_PORT);
        const recoveredPort = createFakeRuntimePort(PUBLIC_SETTINGS_PORT);
        const connect = vi.fn()
            .mockReturnValueOnce(first.port)
            .mockReturnValueOnce(undefined)
            .mockImplementationOnce(() => {
                throw new Error("Extension context invalidated");
            })
            .mockReturnValueOnce(recoveredPort.port);
        vi.stubGlobal("chrome", { runtime: { connect } });
        const onSettings = vi.fn();
        const onError = vi.fn();

        const stop = watchPublicSettings(onSettings, onError);
        first.emitMessage({ type: "settings", settings: DEFAULT_PUBLIC_SETTINGS });
        first.emitDisconnect();
        expect(onError).toHaveBeenCalledOnce();

        await vi.advanceTimersByTimeAsync(100);
        expect(connect).toHaveBeenCalledTimes(2);
        expect(onError).toHaveBeenCalledOnce();

        await vi.advanceTimersByTimeAsync(200);
        expect(connect).toHaveBeenCalledTimes(3);
        expect(onError).toHaveBeenCalledOnce();

        await vi.advanceTimersByTimeAsync(400);
        expect(connect).toHaveBeenCalledTimes(4);
        const recovered = { ...DEFAULT_PUBLIC_SETTINGS, generationEnabled: false };
        recoveredPort.emitMessage({ type: "settings", settings: recovered });
        expect(onSettings).toHaveBeenLastCalledWith(recovered);
        expect(onError).toHaveBeenCalledOnce();

        recoveredPort.emitDisconnect();
        expect(onError).toHaveBeenCalledTimes(2);
        await vi.advanceTimersByTimeAsync(99);
        expect(connect).toHaveBeenCalledTimes(4);
        await vi.advanceTimersByTimeAsync(1);
        expect(connect).toHaveBeenCalledTimes(5);
        expect(onError).toHaveBeenCalledTimes(2);
        stop();
    });

    it("uses bounded exponential backoff and never publishes defaults while unavailable", async () => {
        vi.useFakeTimers();
        const connect = vi.fn(() => undefined);
        vi.stubGlobal("chrome", { runtime: { connect } });
        const onSettings = vi.fn();
        const onError = vi.fn();

        const stop = watchPublicSettings(onSettings, onError);
        await Promise.resolve();
        expect(connect).toHaveBeenCalledOnce();

        const delays = [100, 200, 400, 800, 1600, 3200, 5000, 5000];
        for (const [index, delay] of delays.entries()) {
            await vi.advanceTimersByTimeAsync(delay - 1);
            expect(connect).toHaveBeenCalledTimes(index + 1);
            await vi.advanceTimersByTimeAsync(1);
            expect(connect).toHaveBeenCalledTimes(index + 2);
        }

        expect(onSettings).not.toHaveBeenCalled();
        expect(onError).toHaveBeenCalledOnce();
        stop();
    });
});

describe("watchPublicSettings with a wake source", () => {
    function setup() {
        vi.useFakeTimers();
        const ports = [createFakeRuntimePort(PUBLIC_SETTINGS_PORT), createFakeRuntimePort(PUBLIC_SETTINGS_PORT)];
        const connect = vi.fn()
            .mockReturnValueOnce(ports[0]!.port)
            .mockReturnValueOnce(ports[1]!.port);
        vi.stubGlobal("chrome", { runtime: { connect } });
        const onSettings = vi.fn();
        const onError = vi.fn();
        const onReconnecting = vi.fn();
        let wake: () => void = () => undefined;
        const unsubscribeWake = vi.fn();
        const stop = watchPublicSettings(onSettings, onError, onReconnecting, (listener) => {
            wake = listener;
            return unsubscribeWake;
        });
        return { ports, connect, onSettings, onError, onReconnecting, wake: () => wake(), unsubscribeWake, stop };
    }

    it("stays ready and does not wake the worker when an idle port drops", async () => {
        const t = setup();
        t.ports[0]!.emitMessage({ type: "settings", settings: DEFAULT_PUBLIC_SETTINGS });
        t.ports[0]!.emitDisconnect();

        await vi.advanceTimersByTimeAsync(60_000);
        expect(t.connect).toHaveBeenCalledOnce();
        expect(t.onReconnecting).not.toHaveBeenCalled();
        expect(t.onError).not.toHaveBeenCalled();
        expect(vi.getTimerCount()).toBe(0);
        t.stop();
    });

    it("reconnects once on the next wake signal and publishes the fresh snapshot", () => {
        const t = setup();
        t.ports[0]!.emitMessage({ type: "settings", settings: DEFAULT_PUBLIC_SETTINGS });
        t.wake();
        expect(t.connect).toHaveBeenCalledOnce();

        t.ports[0]!.emitDisconnect();
        t.wake();
        t.wake();
        expect(t.connect).toHaveBeenCalledTimes(2);

        const fresh = { ...DEFAULT_PUBLIC_SETTINGS, generationEnabled: true };
        t.ports[1]!.emitMessage({ type: "settings", settings: fresh });
        expect(t.onSettings).toHaveBeenLastCalledWith(fresh);
        expect(t.onReconnecting).not.toHaveBeenCalled();
        expect(t.onError).not.toHaveBeenCalled();
        t.stop();
    });

    it("still fails closed when the port drops before delivering settings", () => {
        const t = setup();
        t.ports[0]!.emitMessage({ type: "settings", settings: DEFAULT_PUBLIC_SETTINGS });
        t.ports[0]!.emitDisconnect();
        t.wake();
        t.ports[1]!.emitDisconnect();

        expect(t.onReconnecting).toHaveBeenCalledOnce();
        t.stop();
    });

    it("unsubscribes the wake source and ignores later signals after stop", () => {
        const t = setup();
        t.ports[0]!.emitMessage({ type: "settings", settings: DEFAULT_PUBLIC_SETTINGS });
        t.ports[0]!.emitDisconnect();
        t.stop();
        t.wake();

        expect(t.unsubscribeWake).toHaveBeenCalledOnce();
        expect(t.connect).toHaveBeenCalledOnce();
    });
});

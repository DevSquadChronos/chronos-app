import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const consumeIdleWatchSignal = vi.fn();
const startIdleSidecar = vi.fn();
const stopIdleSidecar = vi.fn();
const getTracking = vi.fn();
const stop = vi.fn();
const getSnapshot = vi.fn();
const requestAttention = vi.fn();

vi.mock('@/main/services/idle-sidecar', () => ({
    consumeIdleWatchSignal: () => consumeIdleWatchSignal(),
    startIdleSidecar: () => startIdleSidecar(),
    stopIdleSidecar: () => stopIdleSidecar()
}));

vi.mock('@/main/services/tracking', () => ({
    getTracking: (...args: unknown[]) => getTracking(...args),
    getSnapshot: (...args: unknown[]) => getSnapshot(...args)
}));

const POLL_MS = 5_000;
const DEFAULT_THRESHOLD_MS = 5 * 60_000;
const RESPONSE_WINDOW_MS = 60_000;

function trackingSession(overrides: Record<string, unknown> = {}) {
    return {
        clientSessionId: '0d6d7f8e-1a2b-4c3d-9e0f-112233445566',
        organizationSlug: 'atlas-labs',
        taskId: 501,
        taskTitle: 'Offline sync',
        projectName: 'Mobile App',
        status: 'running',
        ...overrides
    };
}

function createWindow() {
    return { isDestroyed: () => false, webContents: { send: vi.fn() } };
}

function sentPrompts(win: ReturnType<typeof createWindow>) {
    return win.webContents.send.mock.calls
        .filter(([channel]) => channel === 'idle:on-prompt-changed')
        .map(([, prompt]) => prompt);
}

async function loadService(win: ReturnType<typeof createWindow>) {
    vi.resetModules();

    const service = await import('@/main/services/idle');

    service.setIdleTransitions({ stop });
    service.setIdleWindowProvider(() => win as never);
    service.setIdleAttentionHandler(requestAttention);

    return service;
}

function idleFor(seconds: number, ticks = 1) {
    signalFor(seconds, seconds, ticks);
}

function signalFor(mouseSeconds: number, keyboardSeconds: number, ticks = 1) {
    consumeIdleWatchSignal.mockReturnValue({
        mouseIdleMs: mouseSeconds * 1000,
        keyboardIdleMs: keyboardSeconds * 1000,
        source: 'sidecar'
    });
    for (let tick = 0; tick < ticks; tick += 1) vi.advanceTimersByTime(POLL_MS);
}

describe('idle service', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-09-04T13:00:00.000Z'));
        consumeIdleWatchSignal.mockReset();
        startIdleSidecar.mockReset();
        stopIdleSidecar.mockReset();
        getTracking.mockReset();
        getSnapshot.mockReset();
        stop.mockReset();
        requestAttention.mockReset();
        getTracking.mockReturnValue(trackingSession());
        getSnapshot.mockReturnValue(null);
        stop.mockReturnValue({ ok: true, tracking: null });
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it('keeps the clock running while it waits for an answer', async () => {
        const win = createWindow();
        const service = await loadService(win);

        service.startIdleWatch();
        idleFor(300);

        expect(service.getPendingPrompt()).not.toBeNull();
        expect(stop).not.toHaveBeenCalled();
    });

    it('raises a prompt describing the stretch it took out', async () => {
        const win = createWindow();
        const service = await loadService(win);

        service.startIdleWatch();
        idleFor(300);

        const prompt = service.getPendingPrompt();

        expect(prompt).toEqual({
            episodeId: expect.any(String),
            idleStartedAt: new Date(Date.now() - 300_000).toISOString(),
            idleMs: 300_000,
            expiresAt: Date.now() + RESPONSE_WINDOW_MS,
            responseWindowMs: RESPONSE_WINDOW_MS,
            task: { id: 501, title: 'Offline sync', projectName: 'Mobile App' }
        });
        expect(sentPrompts(win)).toEqual([prompt]);
    });

    it('waits for the whole threshold before stopping anything', async () => {
        const win = createWindow();
        const service = await loadService(win);

        service.startIdleWatch();
        idleFor(DEFAULT_THRESHOLD_MS / 1000 - 10, 5);

        expect(service.getPendingPrompt()).toBeNull();
        expect(stop).not.toHaveBeenCalled();
    });

    it('raises one episode per stretch, however long the member stays away', async () => {
        const win = createWindow();
        const service = await loadService(win);

        service.startIdleWatch();
        idleFor(300);
        idleFor(600, 10);

        expect(sentPrompts(win)).toHaveLength(1);
    });

    it('leaves a paused session alone', async () => {
        const win = createWindow();
        const service = await loadService(win);

        getTracking.mockReturnValue(trackingSession({ status: 'paused' }));

        service.startIdleWatch();
        idleFor(600);

        expect(service.getPendingPrompt()).toBeNull();
    });

    it('does nothing when no session is open', async () => {
        const win = createWindow();
        const service = await loadService(win);

        getTracking.mockReturnValue(null);

        service.startIdleWatch();
        idleFor(600);

        expect(service.getPendingPrompt()).toBeNull();
    });

    it('stops watching when told to', async () => {
        const win = createWindow();
        const service = await loadService(win);

        service.startIdleWatch();
        service.stopIdleWatch();
        idleFor(600);

        expect(service.getPendingPrompt()).toBeNull();
    });

    it('stops the tracker when nobody answers', async () => {
        const win = createWindow();
        const service = await loadService(win);

        service.startIdleWatch();
        idleFor(300);

        vi.advanceTimersByTime(RESPONSE_WINDOW_MS);

        expect(service.getPendingPrompt()).toBeNull();
        expect(sentPrompts(win).at(-1)).toBeNull();
        expect(stop).toHaveBeenCalledTimes(1);
    });

    it('pulls the app to the front when it raises a prompt', async () => {
        const win = createWindow();
        const service = await loadService(win);

        service.startIdleWatch();

        expect(requestAttention).not.toHaveBeenCalled();

        idleFor(300);

        expect(requestAttention).toHaveBeenCalledTimes(1);
    });

    it('clears a pending prompt when the member acts on the session by hand', async () => {
        const win = createWindow();
        const service = await loadService(win);

        service.startIdleWatch();
        idleFor(300);
        service.clearIdleEpisode();

        expect(service.getPendingPrompt()).toBeNull();
        expect(sentPrompts(win).at(-1)).toBeNull();
        expect(stop).not.toHaveBeenCalled();
    });

    it('drops a pending prompt when the watch stops', async () => {
        const win = createWindow();
        const service = await loadService(win);

        service.startIdleWatch();
        idleFor(300);
        service.stopIdleWatch();

        expect(service.getPendingPrompt()).toBeNull();
        expect(sentPrompts(win).at(-1)).toBeNull();
    });

    it('detects at the threshold the organization configured', async () => {
        const win = createWindow();
        const service = await loadService(win);

        service.setIdleThresholdMinutes(3);
        service.startIdleWatch();
        idleFor(180);

        expect(service.getPendingPrompt()).not.toBeNull();
    });

    it.each([0, -5, Number.NaN, Number.POSITIVE_INFINITY])(
        'ignores %s as a threshold and keeps the one in force',
        async (value) => {
            const win = createWindow();
            const service = await loadService(win);

            service.setIdleThresholdMinutes(value);
            service.startIdleWatch();
            idleFor(290);

            expect(service.getPendingPrompt()).toBeNull();

            idleFor(300);

            expect(service.getPendingPrompt()).not.toBeNull();
        }
    );

    it('starts and stops the idle sidecar alongside the watch', async () => {
        const win = createWindow();
        const service = await loadService(win);

        service.startIdleWatch();
        expect(startIdleSidecar).toHaveBeenCalledTimes(1);

        stopIdleSidecar.mockClear();
        service.stopIdleWatch();
        expect(stopIdleSidecar).toHaveBeenCalledTimes(1);
    });

    it('does not raise a prompt when only the mouse has been idle past the threshold', async () => {
        const win = createWindow();
        const service = await loadService(win);

        service.startIdleWatch();
        signalFor(400, 10);

        expect(service.getPendingPrompt()).toBeNull();
    });

    it('does not raise a prompt when only the keyboard has been idle past the threshold', async () => {
        const win = createWindow();
        const service = await loadService(win);

        service.startIdleWatch();
        signalFor(10, 400);

        expect(service.getPendingPrompt()).toBeNull();
    });

    it('raises a prompt using the smaller of the two idle values once both cross the threshold', async () => {
        const win = createWindow();
        const service = await loadService(win);

        service.startIdleWatch();
        signalFor(400, 310);

        expect(service.getPendingPrompt()).toMatchObject({
            idleMs: 310_000,
            idleStartedAt: new Date(Date.now() - 310_000).toISOString()
        });
    });
    describe('answering the prompt', () => {
        async function raisePrompt(win: ReturnType<typeof createWindow>) {
            const service = await loadService(win);

            service.startIdleWatch();
            idleFor(300);

            const prompt = service.getPendingPrompt();

            if (!prompt) throw new Error('expected a pending prompt');

            return { service, prompt };
        }

        it('leaves the clock alone when the member says they were working', async () => {
            const win = createWindow();
            const { service, prompt } = await raisePrompt(win);

            getSnapshot.mockReturnValue({ sessionId: 'session-1' });

            const result = service.markWorking(prompt.episodeId);

            expect(stop).not.toHaveBeenCalled();
            expect(result).toEqual({ ok: true, tracking: { sessionId: 'session-1' } });
        });

        it('leaves the tracker stopped when the member says they were not working', async () => {
            const win = createWindow();
            const { service, prompt } = await raisePrompt(win);

            stop.mockReturnValue({ ok: true, tracking: { sessionId: 'session-1' } });

            const result = service.markNotWorking(prompt.episodeId);

            expect(stop).toHaveBeenCalledTimes(1);
            expect(result).toEqual({ ok: true, tracking: { sessionId: 'session-1' } });
        });

        it.each(['markWorking', 'markNotWorking'] as const)(
            '%s closes the prompt it answered',
            async (command) => {
                const win = createWindow();
                const { service, prompt } = await raisePrompt(win);

                service[command](prompt.episodeId);

                expect(service.getPendingPrompt()).toBeNull();
                expect(sentPrompts(win).at(-1)).toBeNull();
            }
        );

        it.each(['markWorking', 'markNotWorking'] as const)(
            '%s refuses an episode that is not the one waiting',
            async (command) => {
                const win = createWindow();
                const { service, prompt } = await raisePrompt(win);

                expect(service[command]('11111111-2222-4333-8444-555555555555')).toEqual({
                    ok: false,
                    error: { code: 'stale_episode' }
                });
                expect(stop).not.toHaveBeenCalled();
                expect(service.getPendingPrompt()).toEqual(prompt);
            }
        );

        it.each(['markWorking', 'markNotWorking'] as const)(
            '%s reports there is nothing waiting once the window has closed',
            async (command) => {
                const win = createWindow();
                const { service, prompt } = await raisePrompt(win);

                vi.advanceTimersByTime(RESPONSE_WINDOW_MS);

                expect(service[command](prompt.episodeId)).toEqual({
                    ok: false,
                    error: { code: 'no_pending_prompt' }
                });
            }
        );

        it('answers only once, even if the same episode is sent twice', async () => {
            const win = createWindow();
            const { service, prompt } = await raisePrompt(win);

            service.markNotWorking(prompt.episodeId);

            expect(service.markNotWorking(prompt.episodeId)).toEqual({
                ok: false,
                error: { code: 'no_pending_prompt' }
            });
            expect(stop).toHaveBeenCalledTimes(1);
        });

        it('passes an expired session through as a sign-out, not a silent failure', async () => {
            const win = createWindow();
            const { service, prompt } = await raisePrompt(win);

            stop.mockReturnValue({ ok: false, error: { code: 'session_expired' } });

            expect(service.markNotWorking(prompt.episodeId)).toEqual({
                ok: false,
                error: { code: 'session_expired' }
            });
        });

        it('reports any other refusal as an unknown error', async () => {
            const win = createWindow();
            const { service, prompt } = await raisePrompt(win);

            stop.mockReturnValue({ ok: false, error: { code: 'not_tracking' } });

            expect(service.markNotWorking(prompt.episodeId)).toEqual({
                ok: false,
                error: { code: 'unknown_error' }
            });
        });

        it('watches again for the next stretch once an answer is given', async () => {
            const win = createWindow();
            const { service, prompt } = await raisePrompt(win);

            service.markWorking(prompt.episodeId);
            idleFor(300);

            expect(service.getPendingPrompt()).not.toBeNull();
            expect(sentPrompts(win)).toHaveLength(3);
        });
    });
});

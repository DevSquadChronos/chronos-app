import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const DB_DIR = '/tmp/chronos-app-test-idle';
const DB_PATH = join(DB_DIR, 'chronos.sqlite3');

vi.mock('electron', () => ({
    app: { getPath: vi.fn().mockReturnValue(DB_DIR) }
}));

const consumeIdleWatchSignal = vi.fn();
const isInMeeting = vi.fn();
const startIdleSidecar = vi.fn();
const stopIdleSidecar = vi.fn();
const getTracking = vi.fn();
const pauseAt = vi.fn();
const excludeIdleSpan = vi.fn();
const getSnapshot = vi.fn();
const trimRestoredSession = vi.fn();
const requestAttention = vi.fn();
const startSuspiciousActivityWatch = vi.fn();
const stopSuspiciousActivityWatch = vi.fn();

vi.mock('@/main/services/idle-sidecar', () => ({
    consumeIdleWatchSignal: () => consumeIdleWatchSignal(),
    isInMeeting: () => isInMeeting(),
    startIdleSidecar: () => startIdleSidecar(),
    stopIdleSidecar: () => stopIdleSidecar()
}));

vi.mock('@/main/services/suspicious-activity', () => ({
    startSuspiciousActivityWatch: () => startSuspiciousActivityWatch(),
    stopSuspiciousActivityWatch: () => stopSuspiciousActivityWatch()
}));

vi.mock('@/main/services/tracking', () => ({
    getTracking: (...args: unknown[]) => getTracking(...args),
    getSnapshot: (...args: unknown[]) => getSnapshot(...args),
    trimRestoredSession: (...args: unknown[]) => trimRestoredSession(...args)
}));

const POLL_MS = 5_000;
const DEFAULT_THRESHOLD_MS = 5 * 60_000;
const SESSION_ID = '0d6d7f8e-1a2b-4c3d-9e0f-112233445566';

function removeDbFiles() {
    for (const suffix of ['', '-wal', '-shm']) {
        rmSync(`${DB_PATH}${suffix}`, { force: true });
    }
}

async function persistedEpisodes() {
    const { getDb } = await import('@/main/services/db');

    return getDb().prepare('SELECT * FROM idle_episodes').all();
}

function trackingSession(overrides: Record<string, unknown> = {}) {
    return {
        clientSessionId: SESSION_ID,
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

    service.setIdleTransitions({ pauseAt, excludeIdleSpan });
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

    for (let tick = 0; tick < ticks; tick += 1) {
        vi.advanceTimersByTime(POLL_MS);
    }
}

describe('idle service', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-09-04T13:00:00.000Z'));
        mkdirSync(DB_DIR, { recursive: true });
        removeDbFiles();
        consumeIdleWatchSignal.mockReset();
        isInMeeting.mockReset();
        isInMeeting.mockReturnValue(false);
        startIdleSidecar.mockReset();
        stopIdleSidecar.mockReset();
        getTracking.mockReset();
        getSnapshot.mockReset();
        pauseAt.mockReset();
        excludeIdleSpan.mockReset();
        trimRestoredSession.mockReset();
        requestAttention.mockReset();
        getTracking.mockReturnValue(trackingSession());
        getSnapshot.mockReturnValue(null);
        pauseAt.mockReturnValue({ ok: true, tracking: null });
        excludeIdleSpan.mockReturnValue({ ok: true, tracking: null });
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        vi.spyOn(console, 'info').mockImplementation(() => undefined);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
        removeDbFiles();
    });

    it('keeps the clock running while it waits for an answer', async () => {
        const win = createWindow();
        const service = await loadService(win);

        service.startIdleWatch();
        idleFor(300);

        expect(service.getPendingPrompt()).not.toBeNull();
        expect(pauseAt).not.toHaveBeenCalled();
        expect(excludeIdleSpan).not.toHaveBeenCalled();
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
        expect(pauseAt).not.toHaveBeenCalled();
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

    it('runs the suspicious activity watch exactly while the idle watch runs', async () => {
        const win = createWindow();
        const service = await loadService(win);
        startSuspiciousActivityWatch.mockClear();
        stopSuspiciousActivityWatch.mockClear();

        service.startIdleWatch();

        expect(startSuspiciousActivityWatch).toHaveBeenCalledOnce();
        expect(stopSuspiciousActivityWatch).toHaveBeenCalledOnce();

        service.stopIdleWatch();

        expect(stopSuspiciousActivityWatch).toHaveBeenCalledTimes(2);
    });

    it('keeps the prompt open however long nobody answers', async () => {
        const win = createWindow();
        const service = await loadService(win);

        service.startIdleWatch();
        idleFor(300);

        const prompt = service.getPendingPrompt();

        vi.advanceTimersByTime(2 * 60 * 60_000);

        expect(service.getPendingPrompt()).toEqual(prompt);
        expect(sentPrompts(win)).toEqual([prompt]);
        expect(pauseAt).not.toHaveBeenCalled();
        expect(excludeIdleSpan).not.toHaveBeenCalled();
    });

    it('persists the open episode so a hard exit can still discard it', async () => {
        const win = createWindow();
        const service = await loadService(win);

        service.startIdleWatch();
        idleFor(300);

        expect(await persistedEpisodes()).toEqual([
            {
                client_session_id: SESSION_ID,
                episode_id: service.getPendingPrompt()?.episodeId,
                idle_started_at: '2026-09-04T12:55:05.000Z',
                created_at: '2026-09-04T13:00:05.000Z'
            }
        ]);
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
        expect(pauseAt).not.toHaveBeenCalled();
        expect(await persistedEpisodes()).toEqual([]);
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
    describe('while a call is open', () => {
        it('raises nothing however long the member sits without input', async () => {
            const win = createWindow();
            const service = await loadService(win);

            isInMeeting.mockReturnValue(true);
            service.startIdleWatch();
            idleFor(1800, 360);

            expect(service.getPendingPrompt()).toBeNull();
            expect(sentPrompts(win)).toEqual([]);
        });

        it('measures idleness from the end of the call rather than from the last input', async () => {
            const win = createWindow();
            const service = await loadService(win);

            isInMeeting.mockReturnValue(true);
            service.startIdleWatch();
            idleFor(1800, 360);

            isInMeeting.mockReturnValue(false);
            idleFor(1805);

            expect(service.getPendingPrompt()).toBeNull();

            idleFor(1805 + 295, 59);

            expect(service.getPendingPrompt()).toEqual(
                expect.objectContaining({ idleMs: DEFAULT_THRESHOLD_MS })
            );
        });

        it('still raises a prompt for idleness that had nothing to do with a call', async () => {
            const win = createWindow();
            const service = await loadService(win);

            service.startIdleWatch();
            idleFor(300);

            expect(service.getPendingPrompt()).not.toBeNull();
        });
    });

    describe('answering the prompt', () => {
        async function raisePrompt(win: ReturnType<typeof createWindow>) {
            const service = await loadService(win);

            service.startIdleWatch();
            idleFor(300);

            const prompt = service.getPendingPrompt();

            if (!prompt) {
                throw new Error('expected a pending prompt');
            }

            return { service, prompt };
        }

        it('leaves the clock alone when the member says they were working', async () => {
            const win = createWindow();
            const { service, prompt } = await raisePrompt(win);

            getSnapshot.mockReturnValue({ sessionId: 'session-1' });

            const result = service.markWorking(prompt.episodeId);

            expect(pauseAt).not.toHaveBeenCalled();
            expect(excludeIdleSpan).not.toHaveBeenCalled();
            expect(result).toEqual({ ok: true, tracking: { sessionId: 'session-1' } });
        });

        it('pauses back at the last input when the member says they were not working', async () => {
            const win = createWindow();
            const { service, prompt } = await raisePrompt(win);
            const idleStartedMono = performance.now() - 300_000;

            pauseAt.mockReturnValue({ ok: true, tracking: { sessionId: 'session-1' } });
            vi.advanceTimersByTime(20 * 60_000);

            const result = service.markNotWorking(prompt.episodeId);

            expect(pauseAt).toHaveBeenCalledWith({
                iso: prompt.idleStartedAt,
                mono: idleStartedMono
            });
            expect(result).toEqual({ ok: true, tracking: { sessionId: 'session-1' } });
        });

        it('cuts the idle stretch out but keeps the clock running when the member dismisses', async () => {
            const win = createWindow();
            const { service, prompt } = await raisePrompt(win);
            const idleStartedMono = performance.now() - 300_000;

            excludeIdleSpan.mockReturnValue({ ok: true, tracking: { sessionId: 'session-1' } });

            const result = service.dismiss(prompt.episodeId);

            expect(excludeIdleSpan).toHaveBeenCalledWith({
                iso: prompt.idleStartedAt,
                mono: idleStartedMono
            });
            expect(pauseAt).not.toHaveBeenCalled();
            expect(result).toEqual({ ok: true, tracking: { sessionId: 'session-1' } });
        });

        it.each(['markWorking', 'markNotWorking', 'dismiss'] as const)(
            '%s closes the prompt it answered and forgets the persisted episode',
            async (command) => {
                const win = createWindow();
                const { service, prompt } = await raisePrompt(win);

                service[command](prompt.episodeId);

                expect(service.getPendingPrompt()).toBeNull();
                expect(sentPrompts(win).at(-1)).toBeNull();
                expect(await persistedEpisodes()).toEqual([]);
            }
        );

        it.each(['markWorking', 'markNotWorking', 'dismiss'] as const)(
            '%s refuses an episode that is not the one waiting',
            async (command) => {
                const win = createWindow();
                const { service, prompt } = await raisePrompt(win);

                expect(service[command]('11111111-2222-4333-8444-555555555555')).toEqual({
                    ok: false,
                    error: { code: 'stale_episode' }
                });
                expect(pauseAt).not.toHaveBeenCalled();
                expect(excludeIdleSpan).not.toHaveBeenCalled();
                expect(service.getPendingPrompt()).toEqual(prompt);
            }
        );

        it.each(['markWorking', 'markNotWorking', 'dismiss'] as const)(
            '%s reports there is nothing waiting once the prompt is gone',
            async (command) => {
                const win = createWindow();
                const { service, prompt } = await raisePrompt(win);

                service.clearIdleEpisode();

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
            expect(pauseAt).toHaveBeenCalledTimes(1);
        });

        it.each([
            ['markNotWorking', pauseAt],
            ['dismiss', excludeIdleSpan]
        ] as const)(
            '%s passes an expired session through as a sign-out, not a silent failure',
            async (command, transition) => {
                const win = createWindow();
                const { service, prompt } = await raisePrompt(win);

                transition.mockReturnValue({ ok: false, error: { code: 'session_expired' } });

                expect(service[command](prompt.episodeId)).toEqual({
                    ok: false,
                    error: { code: 'session_expired' }
                });
            }
        );

        it('reports any other refusal as an unknown error', async () => {
            const win = createWindow();
            const { service, prompt } = await raisePrompt(win);

            pauseAt.mockReturnValue({ ok: false, error: { code: 'not_tracking' } });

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
    describe('settling an open prompt outside the dialog', () => {
        it('hands back the idle start and closes the prompt', async () => {
            const win = createWindow();
            const service = await loadService(win);

            service.startIdleWatch();
            idleFor(300);

            const prompt = service.getPendingPrompt();
            const idleStartedMono = performance.now() - 300_000;

            vi.advanceTimersByTime(60_000);

            expect(service.takePendingIdleInstant()).toEqual({
                iso: prompt?.idleStartedAt,
                mono: idleStartedMono
            });
            expect(service.getPendingPrompt()).toBeNull();
            expect(sentPrompts(win).at(-1)).toBeNull();
            expect(await persistedEpisodes()).toEqual([]);
            expect(pauseAt).not.toHaveBeenCalled();
            expect(excludeIdleSpan).not.toHaveBeenCalled();
        });

        it('hands back nothing when no prompt is open', async () => {
            const service = await loadService(createWindow());

            expect(service.takePendingIdleInstant()).toBeNull();
        });
    });

    describe('applying an episode left open by a hard exit', () => {
        it('trims the restored session back to the persisted idle start', async () => {
            const service = await loadService(createWindow());

            service.startIdleWatch();
            idleFor(300);

            const restarted = await loadService(createWindow());

            restarted.applyPersistedIdleEpisode();

            expect(trimRestoredSession).toHaveBeenCalledWith(
                SESSION_ID,
                '2026-09-04T12:55:05.000Z'
            );
            expect(await persistedEpisodes()).toEqual([]);
        });

        it('drops an episode that belongs to a session no longer current', async () => {
            const service = await loadService(createWindow());

            service.startIdleWatch();
            idleFor(300);

            const restarted = await loadService(createWindow());

            getTracking.mockReturnValue(trackingSession({ clientSessionId: 'another' }));
            restarted.applyPersistedIdleEpisode();

            expect(trimRestoredSession).not.toHaveBeenCalled();
            expect(await persistedEpisodes()).toEqual([]);
        });

        it('does nothing when no episode was left open', async () => {
            const service = await loadService(createWindow());

            service.applyPersistedIdleEpisode();

            expect(trimRestoredSession).not.toHaveBeenCalled();
        });
    });
});

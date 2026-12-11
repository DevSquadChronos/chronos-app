import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const originalPlatform = process.platform;

const getSnapshot = vi.fn();
const getTracking = vi.fn();
const pauseTrackedSession = vi.fn();
const resumeTrackedSession = vi.fn();
const applyTrackingSwitch = vi.fn();
const listOrganizationTasks = vi.fn();
const readSession = vi.fn();

class FakeTray {
    static instances: FakeTray[] = [];
    image: unknown;
    title = '';
    tooltip = '';
    listeners: Record<string, () => void> = {};
    destroyed = false;

    constructor(image: unknown) {
        this.image = image;
        FakeTray.instances.push(this);
    }

    setImage(image: unknown): void {
        this.image = image;
    }

    setTitle(title: string): void {
        this.title = title;
    }

    setToolTip(tooltip: string): void {
        this.tooltip = tooltip;
    }

    on(event: string, callback: () => void): void {
        this.listeners[event] = callback;
    }

    popUpContextMenu(): void {}

    destroy(): void {
        this.destroyed = true;
    }
}

vi.mock('electron', () => ({
    Tray: FakeTray,
    Menu: { buildFromTemplate: vi.fn((template: unknown) => ({ template })) },
    nativeImage: {
        createFromPath: vi.fn((path: string) => ({ path, setTemplateImage: vi.fn() }))
    }
}));

vi.mock('@/main/services/tracking', () => ({
    getSnapshot: (...args: unknown[]) => getSnapshot(...args),
    getTracking: (...args: unknown[]) => getTracking(...args)
}));

vi.mock('@/main/ipc/tracking', () => ({
    pauseTrackedSession: (...args: unknown[]) => pauseTrackedSession(...args),
    resumeTrackedSession: (...args: unknown[]) => resumeTrackedSession(...args),
    applyTrackingSwitch: (...args: unknown[]) => applyTrackingSwitch(...args)
}));

vi.mock('@/main/services/storage', () => ({
    readSession: (...args: unknown[]) => readSession(...args),
    clearSession: vi.fn()
}));

vi.mock('@/main/services/workspace', () => ({
    listOrganizationTasks: (...args: unknown[]) => listOrganizationTasks(...args)
}));

function snapshot(overrides: Record<string, unknown> = {}) {
    return {
        sessionId: 'session-1',
        organizationSlug: 'atlas-labs',
        task: { id: 501, title: 'Offline sync', projectName: 'Mobile App' },
        status: 'running',
        startedAt: '2026-09-04T13:00:00.000Z',
        durationMs: 0,
        runningSince: Date.now(),
        syncState: 'pending',
        ...overrides
    };
}

describe('tray display', () => {
    afterEach(() => {
        Object.defineProperty(process, 'platform', { value: originalPlatform });
    });

    beforeEach(() => {
        Object.defineProperty(process, 'platform', { value: 'linux' });
        vi.resetModules();
        vi.useRealTimers();
        FakeTray.instances = [];
        getSnapshot.mockReset();
        getTracking.mockReset();
        pauseTrackedSession.mockReset();
        resumeTrackedSession.mockReset();
        applyTrackingSwitch.mockReset();
        readSession.mockReset();
        listOrganizationTasks.mockReset();
    });

    it('shows the idle icon and an empty title when nothing is tracked', async () => {
        getSnapshot.mockReturnValue(null);

        const { initTray } = await import('@/main/native/tray');
        initTray(
            () => null,
            () => {}
        );

        const tray = FakeTray.instances[0];

        expect((tray.image as { path: string }).path).toContain('idleTemplate.png');
        expect(tray.title).toBe('');
    });

    it('shows the task name and a ticking elapsed time while running', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-09-04T13:00:00.000Z'));
        getSnapshot.mockReturnValue(snapshot({ runningSince: Date.now() }));

        const { initTray } = await import('@/main/native/tray');
        initTray(
            () => null,
            () => {}
        );

        const tray = FakeTray.instances[0];

        expect(tray.title).toBe('Offline sync · 00:00');

        vi.advanceTimersByTime(3000);

        expect(tray.title).toBe('Offline sync · 00:03');

        vi.useRealTimers();
    });

    it('ticks aligned to the session start, not a fixed offset from when the tray happened to init', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-09-04T13:00:00.400Z'));
        getSnapshot.mockReturnValue(snapshot({ runningSince: Date.now() - 400 }));

        const { initTray } = await import('@/main/native/tray');
        initTray(
            () => null,
            () => {}
        );

        const tray = FakeTray.instances[0];

        expect(tray.title).toBe('Offline sync · 00:00');

        vi.advanceTimersByTime(600);
        expect(tray.title).toBe('Offline sync · 00:01');

        vi.advanceTimersByTime(1000);
        expect(tray.title).toBe('Offline sync · 00:02');

        vi.useRealTimers();
    });

    it('shows a distinct icon and a static title while paused', async () => {
        getSnapshot.mockReturnValue(
            snapshot({ status: 'paused', runningSince: null, durationMs: 65_000 })
        );

        const { initTray } = await import('@/main/native/tray');
        initTray(
            () => null,
            () => {}
        );

        const tray = FakeTray.instances[0];

        expect((tray.image as { path: string }).path).toContain('pausedTemplate.png');
        expect(tray.title).toBe('Offline sync · 01:05\u2002\u23F8\uFE0E');
    });

    it('stops the elapsed-time ticker on destroy', async () => {
        vi.useFakeTimers();
        getSnapshot.mockReturnValue(snapshot({ status: 'running', runningSince: Date.now() }));

        const { initTray, destroyTray } = await import('@/main/native/tray');
        initTray(
            () => null,
            () => {}
        );

        expect(vi.getTimerCount()).toBeGreaterThan(0);

        destroyTray();

        expect(vi.getTimerCount()).toBe(0);
        expect(FakeTray.instances[0].destroyed).toBe(true);

        vi.useRealTimers();
    });

    it('shows the task day total right after a restored session, without opening the menu', async () => {
        readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });
        listOrganizationTasks.mockResolvedValue({
            ok: true,
            value: [
                {
                    id: 501,
                    title: 'Offline sync',
                    project: { id: 2, name: 'Mobile App' },
                    trackedSecondsToday: 270
                }
            ]
        });

        getSnapshot.mockReturnValue(
            snapshot({ status: 'paused', runningSince: null, durationMs: 78_000 })
        );

        const { initTray } = await import('@/main/native/tray');
        initTray(
            () => null,
            () => {}
        );

        const tray = FakeTray.instances[0];

        expect(tray.title).toBe('Offline sync · 01:18\u2002\u23F8\uFE0E');

        await vi.waitFor(() => expect(tray.title).toBe('Offline sync · 04:30\u2002\u23F8\uFE0E'));
    });

    describe('refreshing the day total after a live time change (DTT-164)', () => {
        const TASK = {
            id: 501,
            title: 'Offline sync',
            project: { id: 2, name: 'Mobile App' }
        };

        function createWindow() {
            return { isDestroyed: () => false, webContents: { send: vi.fn() } };
        }

        async function startPaused(win = createWindow()) {
            readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });
            listOrganizationTasks.mockResolvedValue({
                ok: true,
                value: [{ ...TASK, trackedSecondsToday: 270 }]
            });
            getSnapshot.mockReturnValue(
                snapshot({ status: 'paused', runningSince: null, durationMs: 78_000 })
            );

            const tray = await import('@/main/native/tray');
            tray.initTray(
                () => win as never,
                () => {}
            );

            const fakeTray = FakeTray.instances[0];

            await vi.waitFor(() =>
                expect(fakeTray.title).toBe('Offline sync · 04:30\u2002\u23F8\uFE0E')
            );
            win.webContents.send.mockClear();
            listOrganizationTasks.mockClear();

            return { tray, fakeTray, win };
        }

        it('recomputes the day total from fresh task data and pushes the new snapshot', async () => {
            const { tray, fakeTray, win } = await startPaused();
            listOrganizationTasks.mockResolvedValue({
                ok: true,
                value: [{ ...TASK, trackedSecondsToday: 150 }]
            });

            tray.refreshDailyBaseline('atlas-labs');

            await vi.waitFor(() =>
                expect(fakeTray.title).toBe('Offline sync · 02:30\u2002\u23F8\uFE0E')
            );
            expect(listOrganizationTasks).toHaveBeenCalledTimes(1);
            expect(win.webContents.send).toHaveBeenCalledWith(
                'tracking:on-state-changed',
                expect.anything()
            );
        });

        it('refreshes for a change that is not tied to an organization', async () => {
            const { tray, fakeTray } = await startPaused();
            listOrganizationTasks.mockResolvedValue({
                ok: true,
                value: [{ ...TASK, trackedSecondsToday: 150 }]
            });

            tray.refreshDailyBaseline(null);

            await vi.waitFor(() =>
                expect(fakeTray.title).toBe('Offline sync · 02:30\u2002\u23F8\uFE0E')
            );
        });

        it('skips the cached task list so an edit made seconds ago is not hidden', async () => {
            const { tray } = await startPaused();

            tray.refreshDailyBaseline('atlas-labs');

            await vi.waitFor(() => expect(listOrganizationTasks).toHaveBeenCalledTimes(1));
        });

        it('ignores a change for an organization that is not being tracked', async () => {
            const { tray, fakeTray, win } = await startPaused();

            tray.refreshDailyBaseline('other-org');
            await Promise.resolve();

            expect(listOrganizationTasks).not.toHaveBeenCalled();
            expect(fakeTray.title).toBe('Offline sync · 04:30\u2002\u23F8\uFE0E');
            expect(win.webContents.send).not.toHaveBeenCalled();
        });

        it('does nothing when nothing is being tracked', async () => {
            getSnapshot.mockReturnValue(null);
            const tray = await import('@/main/native/tray');
            tray.initTray(
                () => null,
                () => {}
            );

            tray.refreshDailyBaseline('atlas-labs');
            await Promise.resolve();

            expect(listOrganizationTasks).not.toHaveBeenCalled();
        });

        it('keeps the previous day total when the fresh task list cannot be loaded', async () => {
            const { tray, fakeTray, win } = await startPaused();
            vi.spyOn(console, 'error').mockImplementation(() => {});
            listOrganizationTasks.mockResolvedValue({
                ok: false,
                error: { code: 'network_error' }
            });

            tray.refreshDailyBaseline('atlas-labs');
            await vi.waitFor(() => expect(listOrganizationTasks).toHaveBeenCalledTimes(1));
            await Promise.resolve();

            expect(fakeTray.title).toBe('Offline sync · 04:30\u2002\u23F8\uFE0E');
            expect(win.webContents.send).not.toHaveBeenCalled();
            vi.restoreAllMocks();
        });
    });

    it('does not retry the day total on every tick when the backend refuses it', async () => {
        vi.useFakeTimers();
        readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });
        listOrganizationTasks.mockResolvedValue({ ok: false, error: { code: 'unknown_error' } });

        getSnapshot.mockReturnValue(
            snapshot({ status: 'running', runningSince: Date.now(), durationMs: 0 })
        );

        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const { initTray } = await import('@/main/native/tray');
        initTray(
            () => null,
            () => {}
        );

        await vi.advanceTimersByTimeAsync(5000);

        expect(listOrganizationTasks).toHaveBeenCalledTimes(1);

        errorSpy.mockRestore();
        vi.useRealTimers();
    });

    it('retries the day total once connectivity comes back, instead of staying stuck forever (DTT-179)', async () => {
        readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });
        listOrganizationTasks
            .mockResolvedValueOnce({ ok: false, error: { code: 'network_error' } })
            .mockResolvedValueOnce({
                ok: true,
                value: [
                    {
                        id: 501,
                        title: 'Offline sync',
                        project: { id: 2, name: 'Mobile App' },
                        trackedSecondsToday: 270
                    }
                ]
            });

        getSnapshot.mockReturnValue(
            snapshot({ status: 'paused', runningSince: null, durationMs: 78_000 })
        );

        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const { notifySyncStateChanged } = await import('@/main/services/sync/events');
        const { initTray } = await import('@/main/native/tray');
        initTray(
            () => null,
            () => {}
        );

        await vi.waitFor(() => expect(listOrganizationTasks).toHaveBeenCalledTimes(1));
        await new Promise((resolve) => setTimeout(resolve, 10));

        const tray = FakeTray.instances[0];
        expect(tray.title).toBe('Offline sync · 01:18\u2002\u23F8\uFE0E');

        notifySyncStateChanged();

        await vi.waitFor(() => expect(listOrganizationTasks).toHaveBeenCalledTimes(2));
        await vi.waitFor(() => expect(tray.title).toBe('Offline sync · 04:30\u2002\u23F8\uFE0E'));

        errorSpy.mockRestore();
    });

    it('clears the menu bar and forgets the day totals when the session ends', async () => {
        readSession.mockReturnValue({ token: 'token-123', userId: 'member-1' });
        listOrganizationTasks.mockResolvedValue({
            ok: true,
            value: [
                {
                    id: 501,
                    title: 'Offline sync',
                    project: { id: 2, name: 'Mobile App' },
                    trackedSecondsToday: 270
                }
            ]
        });

        getSnapshot.mockReturnValue(
            snapshot({ status: 'paused', runningSince: null, durationMs: 78_000 })
        );

        const { emitTrackingStateChanged } = await import('@/main/ipc/tracking-events');
        const { initTray } = await import('@/main/native/tray');
        initTray(
            () => null,
            () => {}
        );

        const tray = FakeTray.instances[0];

        await vi.waitFor(() => expect(tray.title).toBe('Offline sync · 04:30\u2002\u23F8\uFE0E'));

        // Signing out abandons the session: the menu bar must go back to idle.
        readSession.mockReturnValue(null);
        getSnapshot.mockReturnValue(null);
        emitTrackingStateChanged(null, null);

        expect(tray.title).toBe('');
        expect((tray.image as { path: string }).path).toContain('idleTemplate.png');

        // The next member starts from their own totals, not the previous one's.
        readSession.mockReturnValue({ token: 'token-456', userId: 'member-2' });
        listOrganizationTasks.mockResolvedValue({
            ok: true,
            value: [
                {
                    id: 501,
                    title: 'Offline sync',
                    project: { id: 2, name: 'Mobile App' },
                    trackedSecondsToday: 0
                }
            ]
        });
        getSnapshot.mockReturnValue(
            snapshot({
                sessionId: 'session-2',
                status: 'paused',
                runningSince: null,
                durationMs: 0
            })
        );
        emitTrackingStateChanged(null, getSnapshot());

        await vi.waitFor(() => expect(listOrganizationTasks).toHaveBeenCalledTimes(2));

        expect(tray.title).toBe('Offline sync · 00:00\u2002\u23F8\uFE0E');
    });

    it('truncates a task title that is too long for the menu bar', async () => {
        getSnapshot.mockReturnValue(
            snapshot({
                task: {
                    id: 501,
                    title: 'A task title so long it would never fit in the menu bar',
                    projectName: 'Mobile App'
                },
                durationMs: 0,
                runningSince: Date.now()
            })
        );

        const { initTray } = await import('@/main/native/tray');
        initTray(
            () => null,
            () => {}
        );

        const tray = FakeTray.instances[0];

        expect(tray.title).toBe('A task title so lon… · 00:00');
        expect(tray.title.length).toBeLessThan(35);
    });

    it('continues from where it left off after switching away and back to the same task', async () => {
        const { emitTrackingStateChanged } = await import('@/main/ipc/tracking-events');

        getSnapshot.mockReturnValue(
            snapshot({
                sessionId: 'session-a1',
                task: { id: 501, title: 'Offline sync', projectName: 'Mobile App' },
                status: 'paused',
                runningSince: null,
                durationMs: 5_000
            })
        );

        const { initTray } = await import('@/main/native/tray');
        initTray(
            () => null,
            () => {}
        );

        const tray = FakeTray.instances[0];

        expect(tray.title).toBe('Offline sync · 00:05\u2002\u23F8\uFE0E');

        // Switch away to a different task — its own session starts fresh at 0.
        getSnapshot.mockReturnValue(
            snapshot({
                sessionId: 'session-b1',
                task: { id: 777, title: 'Different task', projectName: 'Mobile App' },
                status: 'running',
                runningSince: Date.now(),
                durationMs: 0
            })
        );
        emitTrackingStateChanged(null, getSnapshot());

        expect(tray.title).toBe('Different task · 00:00');

        // Switch back to the original task: its own session is fresh (durationMs: 0)
        // too, but the tray should still show the 5s tallied before the switch away.
        getSnapshot.mockReturnValue(
            snapshot({
                sessionId: 'session-a2',
                task: { id: 501, title: 'Offline sync', projectName: 'Mobile App' },
                status: 'running',
                runningSince: Date.now(),
                durationMs: 0
            })
        );
        emitTrackingStateChanged(null, getSnapshot());

        expect(tray.title).toBe('Offline sync · 00:05');
    });

    it('reflects an already-restored session immediately at launch, before any tick', async () => {
        getSnapshot.mockReturnValue(
            snapshot({ status: 'paused', runningSince: null, durationMs: 30_000 })
        );

        const { initTray } = await import('@/main/native/tray');
        initTray(
            () => null,
            () => {}
        );

        expect(FakeTray.instances[0].title).toBe('Offline sync · 00:30\u2002\u23F8\uFE0E');
    });
});

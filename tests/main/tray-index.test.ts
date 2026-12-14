import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ANSI_RESET, COUNTDOWN_COLOR, LOGO_GAP } from '@/main/native/tray/title';

const originalPlatform = process.platform;

const getSnapshot = vi.fn();
const getTracking = vi.fn();
const readSession = vi.fn();
const buildTrayMenuState = vi.fn();
const registerTrayHandlers = vi.fn();
const unregisterTrayHandlers = vi.fn();
const createPopup = vi.fn();
const destroyPopup = vi.fn();
const dismissedByBlurRecently = vi.fn();
const isPopupVisible = vi.fn();
const hidePopup = vi.fn();
const dismissPopup = vi.fn();
const pushPopupState = vi.fn();
const showPopup = vi.fn();
const setPopupHeight = vi.fn();
const getActiveOrganizationSlug = vi.fn();
const getPopupWebContents = vi.fn();
const popUpContextMenu = vi.fn();
const quit = vi.fn();
const listOrganizationTasks = vi.fn();
const noteSessionChange = vi.fn();
const timeboxCountdown = vi.fn();
const trayImages: Array<{ path: string; template: boolean }> = [];
const trayTitles: string[] = [];

const trayBounds = { x: 700, y: 0, width: 24, height: 24 };
const menuState = { signedIn: true, status: 'running', today: [], recent: [], tasks: [] };

class FakeTray {
    static instances: FakeTray[] = [];
    listeners: Record<string, () => void | Promise<void>> = {};
    titles: string[] = [];

    constructor(image: { path: string; template: boolean }) {
        trayImages.push({ ...image });
        FakeTray.instances.push(this);
    }

    setImage(image: { path: string; template: boolean }): void {
        trayImages.push({ ...image });
    }
    setTitle(title: string): void {
        trayTitles.push(title);
        this.titles.push(title);
    }
    setToolTip(): void {}
    getBounds() {
        return trayBounds;
    }
    on(event: string, callback: () => void): void {
        this.listeners[event] = callback;
    }
    popUpContextMenu(...args: unknown[]): void {
        popUpContextMenu(...args);
    }
    destroy(): void {}
}

vi.mock('electron', () => ({
    app: { quit: (...args: unknown[]) => quit(...args) },
    ipcMain: { handle: vi.fn(), removeHandler: vi.fn() },
    Tray: FakeTray,
    Menu: { buildFromTemplate: vi.fn((template: unknown) => ({ template })) },
    nativeImage: {
        createFromPath: vi.fn((path: string) => ({
            path,
            template: false,
            setTemplateImage(value: boolean) {
                this.template = value;
            }
        }))
    }
}));

vi.mock('@/main/services/tracking', () => ({
    getSnapshot: (...args: unknown[]) => getSnapshot(...args),
    getTracking: (...args: unknown[]) => getTracking(...args)
}));

vi.mock('@/main/ipc/tracking', () => ({
    pauseTrackedSession: vi.fn(),
    resumeTrackedSession: vi.fn(),
    applyTrackingSwitch: vi.fn()
}));

vi.mock('@/main/services/storage', () => ({
    readSession: (...args: unknown[]) => readSession(...args),
    clearSession: vi.fn()
}));

vi.mock('@/main/services/workspace', () => ({
    listOrganizationTasks: (...args: unknown[]) => listOrganizationTasks(...args)
}));

vi.mock('@/main/services/tracking/daily-elapsed', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@/main/services/tracking/daily-elapsed')>();

    return {
        ...actual,
        noteSessionChange: (...args: unknown[]) => {
            noteSessionChange(...args);

            return actual.noteSessionChange(
                ...(args as Parameters<typeof actual.noteSessionChange>)
            );
        }
    };
});

vi.mock('@/main/services/timebox/countdown', () => ({
    timeboxCountdown: (...args: unknown[]) => timeboxCountdown(...args)
}));

vi.mock('@/main/services/active-organization', () => ({
    getActiveOrganizationSlug: () => getActiveOrganizationSlug()
}));

vi.mock('@/main/native/tray/menu-state', () => ({
    buildTrayMenuState: (...args: unknown[]) => buildTrayMenuState(...args)
}));

vi.mock('@/main/ipc/tray', () => ({
    registerTrayHandlers: (...args: unknown[]) => registerTrayHandlers(...args),
    unregisterTrayHandlers: (...args: unknown[]) => unregisterTrayHandlers(...args)
}));

vi.mock('@/main/native/tray/popup', () => ({
    createPopup: (...args: unknown[]) => createPopup(...args),
    destroyPopup: (...args: unknown[]) => destroyPopup(...args),
    dismissedByBlurRecently: (...args: unknown[]) => dismissedByBlurRecently(...args),
    getPopupWebContents: (...args: unknown[]) => getPopupWebContents(...args),
    hidePopup: (...args: unknown[]) => hidePopup(...args),
    dismissPopup: (...args: unknown[]) => dismissPopup(...args),
    isPopupVisible: (...args: unknown[]) => isPopupVisible(...args),
    pushPopupState: (...args: unknown[]) => pushPopupState(...args),
    setPopupHeight: (...args: unknown[]) => setPopupHeight(...args),
    showPopup: (...args: unknown[]) => showPopup(...args)
}));

function snapshot(overrides: Record<string, unknown> = {}) {
    return {
        sessionId: 'session-1',
        organizationSlug: 'atlas-labs',
        task: { id: 501, title: 'Offline sync', projectName: 'Mobile App' },
        status: 'running',
        startedAt: '2026-10-05T10:00:00.000Z',
        durationMs: 0,
        runningSince: Date.now(),
        syncState: 'pending',
        ...overrides
    };
}

function workspaceTask(id: number, trackedSecondsToday: number) {
    return {
        id,
        title: `Task ${id}`,
        project: { id: 2, name: 'Mobile App' },
        trackedSecondsToday,
        lastTrackedAt: null,
        requestedBy: null
    };
}

async function setup(platform: 'darwin' | 'linux' | 'win32', openWindow: () => void = () => {}) {
    Object.defineProperty(process, 'platform', { value: platform });

    const module = await import('@/main/native/tray');
    module.initTray(() => null, openWindow);

    return { ...module, tray: FakeTray.instances[0] };
}

describe('tray index on macOS (DTT-191)', () => {
    beforeEach(() => {
        vi.resetModules();
        vi.useRealTimers();
        FakeTray.instances = [];

        for (const fn of [
            getSnapshot,
            getTracking,
            readSession,
            buildTrayMenuState,
            registerTrayHandlers,
            unregisterTrayHandlers,
            createPopup,
            destroyPopup,
            dismissedByBlurRecently,
            isPopupVisible,
            hidePopup,
            dismissPopup,
            pushPopupState,
            showPopup,
            setPopupHeight,
            getActiveOrganizationSlug,
            getPopupWebContents,
            popUpContextMenu,
            quit,
            listOrganizationTasks,
            noteSessionChange,
            timeboxCountdown
        ]) {
            fn.mockReset();
        }

        trayImages.length = 0;
        trayTitles.length = 0;
        getSnapshot.mockReturnValue(snapshot());
        readSession.mockReturnValue({ token: 't', userId: 'u' });
        buildTrayMenuState.mockResolvedValue(menuState);
        isPopupVisible.mockReturnValue(false);
        dismissedByBlurRecently.mockReturnValue(false);
        listOrganizationTasks.mockResolvedValue({ ok: true, value: [] });
        getActiveOrganizationSlug.mockReturnValue(null);
        timeboxCountdown.mockReturnValue(null);
    });

    afterEach(() => {
        Object.defineProperty(process, 'platform', { value: originalPlatform });
    });

    it('creates the popup and registers the tray handlers with the tray capabilities', async () => {
        await setup('darwin');

        expect(createPopup).toHaveBeenCalledTimes(1);
        expect(registerTrayHandlers).toHaveBeenCalledTimes(1);

        const deps = registerTrayHandlers.mock.calls[0][1];

        expect(Object.keys(deps).sort()).toEqual([
            'buildState',
            'dismissPopup',
            'getPopupWebContents',
            'hidePopup',
            'openWindow',
            'quit',
            'setHeight',
            'signOut'
        ]);

        deps.quit();
        expect(quit).toHaveBeenCalled();
    });

    it('opens the main window through the openWindow dependency', async () => {
        const openWindow = vi.fn();
        await setup('darwin', openWindow);

        registerTrayHandlers.mock.calls[0][1].openWindow();

        expect(openWindow).toHaveBeenCalledTimes(1);
    });

    it('opens the popup under the icon on click instead of the native menu', async () => {
        const { tray } = await setup('darwin');

        await tray.listeners.click();

        expect(showPopup).toHaveBeenCalledWith(trayBounds, menuState);
        expect(popUpContextMenu).not.toHaveBeenCalled();
    });

    it('opens the app instead of the popup when there is no login session', async () => {
        const openWindow = vi.fn();
        readSession.mockReturnValue(null);
        const { tray } = await setup('darwin', openWindow);

        await tray.listeners.click();

        expect(openWindow).toHaveBeenCalledTimes(1);
        expect(showPopup).not.toHaveBeenCalled();
    });

    it('builds the state from the live snapshot and session', async () => {
        const { tray } = await setup('darwin');
        const live = snapshot({ status: 'paused', runningSince: null });
        getSnapshot.mockReturnValue(live);

        await tray.listeners.click();

        expect(buildTrayMenuState).toHaveBeenLastCalledWith(live, expect.any(Function), true);
    });

    it('closes the popup when the icon is clicked while it is open', async () => {
        const { tray } = await setup('darwin');
        isPopupVisible.mockReturnValue(true);

        await tray.listeners.click();

        expect(dismissPopup).toHaveBeenCalled();
        expect(showPopup).not.toHaveBeenCalled();
    });

    it('does not reopen right after a blur dismissal caused by the same click', async () => {
        const { tray } = await setup('darwin');
        dismissedByBlurRecently.mockReturnValue(true);

        await tray.listeners.click();

        expect(showPopup).not.toHaveBeenCalled();
    });

    it('pushes fresh state when tracking changes while the popup is open', async () => {
        const { emitTrackingStateChanged } = await import('@/main/ipc/tracking-events');
        await setup('darwin');
        isPopupVisible.mockReturnValue(true);

        emitTrackingStateChanged(null, getSnapshot());

        await vi.waitFor(() => expect(pushPopupState).toHaveBeenCalledWith(menuState));
    });

    it('does not build or push state when tracking changes while the popup is closed', async () => {
        const { emitTrackingStateChanged } = await import('@/main/ipc/tracking-events');
        await setup('darwin');
        buildTrayMenuState.mockClear();

        emitTrackingStateChanged(null, getSnapshot());
        await Promise.resolve();

        expect(buildTrayMenuState).not.toHaveBeenCalled();
        expect(pushPopupState).not.toHaveBeenCalled();
    });

    it('never pushes from the one-second ticker', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-10-05T10:00:00.000Z'));
        getSnapshot.mockReturnValue(snapshot({ runningSince: Date.now() }));
        await setup('darwin');
        await vi.advanceTimersByTimeAsync(0);
        isPopupVisible.mockReturnValue(true);
        buildTrayMenuState.mockClear();

        await vi.advanceTimersByTimeAsync(5_000);

        expect(buildTrayMenuState).not.toHaveBeenCalled();
        expect(pushPopupState).not.toHaveBeenCalled();
    });

    it('pushes after the daily baseline refresh finishes while the popup is open', async () => {
        const { refreshDailyBaseline } = await import('@/main/native/tray');
        await setup('darwin');
        isPopupVisible.mockReturnValue(true);

        refreshDailyBaseline(null);

        await vi.waitFor(() => expect(pushPopupState).toHaveBeenCalled());
    });

    it.each([
        ['idle', null, /^$/],
        ['running', snapshot(), new RegExp(`^${LOGO_GAP}Offline sync · \\d{2}:\\d{2}$`)],
        [
            'paused',
            snapshot({ status: 'paused', runningSince: null }),
            new RegExp(`^${LOGO_GAP}Offline sync · \\d{2}:\\d{2}\\u2002\\u23F8\\uFE0E$`)
        ]
    ])(
        'shows the logo icon with the running-time title while %s',
        async (_state, current, title) => {
            getSnapshot.mockReturnValue(current);

            await setup('darwin');

            expect(trayImages.length).toBeGreaterThan(0);

            for (const image of trayImages) {
                expect(image.path).toMatch(/logo\.png$/);
            }

            expect(trayImages.every((image) => image.template)).toBe(true);
            expect(trayTitles.at(-1)).toMatch(title);
        }
    );

    it('keeps the title ticking once per second beside the logo while running', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-10-05T10:00:00.000Z'));
        getSnapshot.mockReturnValue(snapshot({ runningSince: Date.now() }));
        await setup('darwin');
        noteSessionChange.mockClear();
        trayTitles.length = 0;

        await vi.advanceTimersByTimeAsync(3_000);

        expect(noteSessionChange.mock.calls.length).toBeGreaterThanOrEqual(3);
        expect(trayTitles.at(-1)).toBe(`${LOGO_GAP}Offline sync · 00:03`);
        expect(new Set(trayTitles).size).toBeGreaterThanOrEqual(3);
    });

    it('appends the timebox countdown of the current session after the timer (DTT-260)', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-10-05T10:00:00.000Z'));
        const current = snapshot({ runningSince: Date.now() });
        getSnapshot.mockReturnValue(current);
        timeboxCountdown.mockReturnValue({ remainingSeconds: 2_700, onLimit: 'notify' });

        await setup('darwin');

        expect(timeboxCountdown).toHaveBeenCalledWith(current);
        expect(trayTitles.at(-1)).toBe(
            `${LOGO_GAP}Offline sync · 00:00 ${COUNTDOWN_COLOR}45:00${ANSI_RESET}`
        );
    });

    it('keeps the title without a countdown when the task has no timebox (DTT-260)', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-10-05T10:00:00.000Z'));
        getSnapshot.mockReturnValue(snapshot({ runningSince: Date.now() }));

        await setup('darwin');

        expect(trayTitles.at(-1)).toBe(`${LOGO_GAP}Offline sync · 00:00`);
    });

    it('re-renders the countdown on demand while paused (DTT-260)', async () => {
        getSnapshot.mockReturnValue(snapshot({ status: 'paused', runningSince: null }));
        timeboxCountdown.mockReturnValue({ remainingSeconds: 2_700, onLimit: 'notify' });
        const { refreshTrayTitle } = await setup('darwin');

        expect(trayTitles.at(-1)).toContain(`${COUNTDOWN_COLOR}45:00${ANSI_RESET}`);

        timeboxCountdown.mockReturnValue({ remainingSeconds: 6_300, onLimit: 'notify' });
        refreshTrayTitle();

        expect(trayTitles.at(-1)).toContain(`${COUNTDOWN_COLOR}1:45:00${ANSI_RESET}`);

        timeboxCountdown.mockReturnValue(null);
        refreshTrayTitle();

        expect(trayTitles.at(-1)).not.toContain(COUNTDOWN_COLOR);
    });

    it('ignores a title refresh once the tray is destroyed (DTT-260)', async () => {
        const { refreshTrayTitle, destroyTray } = await setup('darwin');
        destroyTray();
        const count = trayTitles.length;

        refreshTrayTitle();

        expect(trayTitles).toHaveLength(count);
    });

    it('keeps the daily totals when tracking stops while signed in', async () => {
        const { emitTrackingStateChanged } = await import('@/main/ipc/tracking-events');
        await setup('darwin');
        const daily = await import('@/main/services/tracking/daily-elapsed');
        daily.seedDailyMs([workspaceTask(502, 120)], null);
        getSnapshot.mockReturnValue(null);

        emitTrackingStateChanged(null, null);

        expect(daily.getDailyBaselineMs(502)).toBe(120_000);
    });

    it('forgets the daily totals once signed out', async () => {
        const { emitTrackingStateChanged } = await import('@/main/ipc/tracking-events');
        await setup('darwin');
        const daily = await import('@/main/services/tracking/daily-elapsed');
        daily.seedDailyMs([workspaceTask(502, 120)], null);
        getSnapshot.mockReturnValue(null);
        readSession.mockReturnValue(null);

        emitTrackingStateChanged(null, null);

        expect(daily.getDailyBaselineMs(502)).toBe(0);
    });

    it('reseeds the daily totals from the active organization while stopped', async () => {
        getSnapshot.mockReturnValue(null);
        getActiveOrganizationSlug.mockReturnValue('orbit-works');
        listOrganizationTasks.mockResolvedValue({ ok: true, value: [workspaceTask(502, 90)] });
        const { refreshDailyBaseline } = await setup('darwin');
        const daily = await import('@/main/services/tracking/daily-elapsed');

        refreshDailyBaseline('orbit-works');

        await vi.waitFor(() => expect(daily.getDailyBaselineMs(502)).toBe(90_000));
        expect(listOrganizationTasks).toHaveBeenCalledWith('t', 'orbit-works');
    });

    it('drops the daily totals and reseeds them when the timezone changes', async () => {
        getSnapshot.mockReturnValue(null);
        getActiveOrganizationSlug.mockReturnValue('orbit-works');
        listOrganizationTasks.mockResolvedValue({ ok: true, value: [workspaceTask(502, 90)] });
        const { handleTimezoneChange } = await setup('darwin');
        const daily = await import('@/main/services/tracking/daily-elapsed');

        daily.seedDailyMs([workspaceTask(777, 500) as never], null);
        handleTimezoneChange();

        expect(daily.getDailyBaselineMs(777)).toBe(0);
        await vi.waitFor(() => expect(daily.getDailyBaselineMs(502)).toBe(90_000));
    });

    it('skips the reseed when the refreshed organization is not the active one', async () => {
        getSnapshot.mockReturnValue(null);
        getActiveOrganizationSlug.mockReturnValue('orbit-works');
        const { refreshDailyBaseline } = await setup('darwin');

        refreshDailyBaseline('atlas-labs');
        await Promise.resolve();

        expect(listOrganizationTasks).not.toHaveBeenCalled();
    });

    it('drops the daily totals and the task cache when the local date changes', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date(2026, 9, 13, 23, 59, 0));
        getSnapshot.mockReturnValue(null);
        const { tray } = await setup('darwin');
        const daily = await import('@/main/services/tracking/daily-elapsed');
        const { loadTasks } = await import('@/main/native/tray/tasks');
        daily.seedDailyMs([workspaceTask(502, 120)], null);
        await loadTasks(() => null, 'atlas-labs');
        await loadTasks(() => null, 'atlas-labs');
        expect(listOrganizationTasks).toHaveBeenCalledTimes(1);

        vi.setSystemTime(new Date(2026, 9, 14, 0, 0, 30));
        await tray.listeners.click();
        await loadTasks(() => null, 'atlas-labs');

        expect(daily.getDailyBaselineMs(502)).toBe(0);
        expect(listOrganizationTasks).toHaveBeenCalledTimes(2);
    });

    it('pushes fresh tracking state once the running ticker crosses local midnight, even offline (DTT-226)', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date(2026, 9, 13, 23, 59, 50));
        getSnapshot.mockReturnValue(snapshot({ runningSince: Date.now() }));
        await setup('darwin');
        await vi.advanceTimersByTimeAsync(0);
        listOrganizationTasks.mockResolvedValue({ ok: false, error: { code: 'network_error' } });
        isPopupVisible.mockReturnValue(true);
        buildTrayMenuState.mockClear();

        await vi.advanceTimersByTimeAsync(5_000);

        expect(buildTrayMenuState).not.toHaveBeenCalled();

        await vi.advanceTimersByTimeAsync(10_000);

        expect(buildTrayMenuState).toHaveBeenCalled();
        expect(pushPopupState).toHaveBeenCalledWith(menuState);
    });

    it('rolls the day over for a paused session with no ticker, so yesterday drops from the title and baseline (DTT-226)', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date(2026, 9, 13, 23, 59, 30));
        getSnapshot.mockReturnValue(snapshot({ status: 'paused', runningSince: null }));
        listOrganizationTasks.mockResolvedValue({ ok: false, error: { code: 'network_error' } });
        const daily = await import('@/main/services/tracking/daily-elapsed');
        daily.resetDailyElapsed();
        daily.reseedDailyMs([workspaceTask(501, 30 * 60)], null);
        const { tray, destroyTray } = await setup('darwin');
        await vi.advanceTimersByTimeAsync(0);

        expect(tray.titles.at(-1)).toContain('· 30:00');

        await vi.advanceTimersByTimeAsync(60_000);

        expect(daily.getDailyBaselineMs(501)).toBe(0);
        expect(tray.titles.at(-1)).toContain('· 00:00');

        destroyTray();
        const titleCount = tray.titles.length;
        await vi.advanceTimersByTimeAsync(120_000);

        expect(tray.titles).toHaveLength(titleCount);
    });

    it('destroys the popup and unregisters the handlers on destroy', async () => {
        const { destroyTray } = await setup('darwin');

        destroyTray();

        expect(destroyPopup).toHaveBeenCalledTimes(1);
        expect(unregisterTrayHandlers).toHaveBeenCalledTimes(1);
    });
});

describe('tray index on other platforms (DTT-191)', () => {
    beforeEach(() => {
        vi.resetModules();
        FakeTray.instances = [];

        for (const fn of [
            createPopup,
            registerTrayHandlers,
            showPopup,
            popUpContextMenu,
            destroyPopup,
            unregisterTrayHandlers
        ]) {
            fn.mockReset();
        }

        getSnapshot.mockReset();
        getSnapshot.mockReturnValue(null);
        timeboxCountdown.mockReset();
        timeboxCountdown.mockReturnValue(null);
        readSession.mockReset();
        readSession.mockReturnValue(null);
        trayImages.length = 0;
        trayTitles.length = 0;
    });

    afterEach(() => {
        Object.defineProperty(process, 'platform', { value: originalPlatform });
    });

    it('keeps the native menu and never creates the popup', async () => {
        const { tray } = await setup('linux');

        await tray.listeners.click();

        expect(createPopup).not.toHaveBeenCalled();
        expect(registerTrayHandlers).not.toHaveBeenCalled();
        expect(showPopup).not.toHaveBeenCalled();
        await vi.waitFor(() => expect(popUpContextMenu).toHaveBeenCalledTimes(1));
    });

    it.each(['linux', 'win32'] as const)(
        'keeps the per-state icon and title on %s',
        async (platform) => {
            getSnapshot.mockReturnValue(snapshot());

            await setup(platform);

            expect(trayImages.at(-1)?.path).toMatch(/runningTemplate\.png$/);
            expect(trayTitles.at(-1)).toContain('Offline sync');
        }
    );

    it('keeps the title without a logo gap on other platforms', async () => {
        getSnapshot.mockReturnValue(snapshot());

        await setup('linux');

        expect(trayTitles.at(-1)).toMatch(/^Offline sync · \d{2}:\d{2}$/);
    });

    it('does not touch the popup on destroy', async () => {
        const { destroyTray } = await setup('linux');

        destroyTray();

        expect(destroyPopup).not.toHaveBeenCalled();
        expect(unregisterTrayHandlers).not.toHaveBeenCalled();
    });
});

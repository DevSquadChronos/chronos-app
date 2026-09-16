import { beforeEach, describe, expect, it, vi } from 'vitest';

const getSnapshot = vi.fn();
const getTracking = vi.fn();
const pauseTrackedSession = vi.fn();
const resumeTrackedSession = vi.fn();
const applyTrackingSwitch = vi.fn();
const listOrganizationTasks = vi.fn();
const readSession = vi.fn();

interface MenuItem {
    label: string;
    enabled?: boolean;
    click?: () => void;
    submenu?: MenuItem[];
}

let lastTemplate: MenuItem[] = [];

class FakeTray {
    static instances: FakeTray[] = [];
    image: unknown;
    title = '';
    listeners: Record<string, () => Promise<void> | void> = {};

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

    setToolTip(): void {}

    on(event: string, callback: () => Promise<void> | void): void {
        this.listeners[event] = callback;
    }

    popUpContextMenu(): void {}

    destroy(): void {}
}

vi.mock('electron', () => ({
    Tray: FakeTray,
    Menu: {
        buildFromTemplate: vi.fn((template: MenuItem[]) => {
            lastTemplate = template;
            return { template };
        })
    },
    nativeImage: {
        createFromPath: vi.fn((path: string) => ({ path, setTemplateImage: vi.fn() }))
    }
}));

vi.mock('../../src/main/services/tracking', () => ({
    getSnapshot: (...args: unknown[]) => getSnapshot(...args),
    getTracking: (...args: unknown[]) => getTracking(...args)
}));

vi.mock('../../src/main/ipc/tracking', () => ({
    pauseTrackedSession: (...args: unknown[]) => pauseTrackedSession(...args),
    resumeTrackedSession: (...args: unknown[]) => resumeTrackedSession(...args),
    applyTrackingSwitch: (...args: unknown[]) => applyTrackingSwitch(...args)
}));

vi.mock('../../src/main/services/storage', () => ({
    readSession: (...args: unknown[]) => readSession(...args),
    clearSession: vi.fn()
}));

vi.mock('../../src/main/services/workspace', () => ({
    listOrganizationTasks: (...args: unknown[]) => listOrganizationTasks(...args)
}));

function snapshot(overrides: Record<string, unknown> = {}) {
    return {
        sessionId: 'session-1',
        organizationSlug: 'atlas-labs',
        task: { id: 501, title: 'Offline sync', projectName: 'Mobile App' },
        status: 'running',
        startedAt: '2026-09-04T13:00:00.000Z',
        accumulatedMs: 0,
        runningSince: Date.now(),
        syncState: 'pending',
        ...overrides
    };
}

async function openTrayMenu(): Promise<FakeTray> {
    const { initTray } = await import('../../src/main/native/tray');
    initTray(
        () => null,
        () => {}
    );

    const tray = FakeTray.instances[0];
    await tray.listeners.click?.();

    return tray;
}

function findItem(label: string): MenuItem {
    const item = lastTemplate.find((entry) => entry.label === label);
    if (!item) throw new Error(`menu item "${label}" not found`);
    return item;
}

describe('tray quick controls', () => {
    beforeEach(() => {
        vi.resetModules();
        lastTemplate = [];
        FakeTray.instances = [];
        getSnapshot.mockReset();
        getTracking.mockReset();
        pauseTrackedSession.mockReset();
        resumeTrackedSession.mockReset();
        applyTrackingSwitch.mockReset();
        readSession.mockReset();
        listOrganizationTasks.mockReset();

        readSession.mockReturnValue({ token: 'token-123', memberId: 'member-1' });
        listOrganizationTasks.mockResolvedValue({ ok: true, value: [] });
        pauseTrackedSession.mockReturnValue({ ok: true, tracking: null });
        resumeTrackedSession.mockReturnValue({ ok: true, tracking: null });
    });

    it('offers Pause while running, taking the capture timer and idle watch down with it', async () => {
        getSnapshot.mockReturnValue(snapshot({ status: 'running' }));

        await openTrayMenu();
        findItem('Pause').click?.();

        expect(pauseTrackedSession).toHaveBeenCalledWith(expect.any(Function));
        expect(resumeTrackedSession).not.toHaveBeenCalled();
    });

    it('offers Resume while paused, bringing the capture timer and idle watch back up', async () => {
        getSnapshot.mockReturnValue(snapshot({ status: 'paused', runningSince: null }));

        await openTrayMenu();
        findItem('Resume').click?.();

        expect(resumeTrackedSession).toHaveBeenCalledWith(expect.any(Function));
        expect(pauseTrackedSession).not.toHaveBeenCalled();
    });

    it('never offers a Stop action', async () => {
        getSnapshot.mockReturnValue(snapshot({ status: 'running' }));

        await openTrayMenu();

        expect(lastTemplate.some((item) => item.label === 'Stop')).toBe(false);
    });

    it('logs only the error code — never the raw error — when a transition fails', async () => {
        getSnapshot.mockReturnValue(snapshot({ status: 'running' }));
        pauseTrackedSession.mockReturnValue({ ok: false, error: { code: 'not_running' } });
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        await openTrayMenu();
        findItem('Pause').click?.();

        expect(errorSpy).toHaveBeenCalledWith('[tray] transition failed', 'not_running');
        errorSpy.mockRestore();
    });

    it('brings the main window back from the tray', async () => {
        const openWindow = vi.fn();
        getSnapshot.mockReturnValue(null);

        const { initTray } = await import('../../src/main/native/tray');
        initTray(() => null, openWindow);

        await FakeTray.instances[0].listeners.click?.();
        findItem('Open Chronos').click?.();

        expect(openWindow).toHaveBeenCalledTimes(1);
    });

    it('offers only a way back to the window when there is no active session', async () => {
        getSnapshot.mockReturnValue(null);

        await openTrayMenu();

        expect(lastTemplate).toEqual([
            { label: 'No active session', enabled: false },
            { type: 'separator' },
            { label: 'Open Chronos', click: expect.any(Function) }
        ]);
    });
});
